// The show state machine, driven with a fake clock and seeded randomness over the real analysis data.
import { START_SPECS } from '../engine/src/plan/starts.ts';
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { Show } from '../engine/src/show/show.ts';
import { planTransition, type PlanRequest, type SignatureSource } from '../engine/src/plan/planner.ts';
import type { Effect, EffectOf, EffectType } from '../engine/src/show/show.ts';
import { AUTO_SOUNDS_DEFAULT, VOLUME_DEFAULTS, checkCommand, drumOrder, firstPlaySec, makeCommand, replayJournal, volumeDb } from '@quina/protocol';
import type { Command, EventOf, GameSettings, PhaseName, ShowEvent, ShowEventType, SoundName } from '@quina/protocol';
import { HOLD, ENGINE, FLOW, PACE, REPEAT } from '../engine/src/config.ts';
import { LOOKAHEAD_SEC } from '../engine/src/plan/planner.ts';
import { deckTimeline } from '../engine/src/plan/timeline.ts';
import { seededRandom } from '../engine/src/rng.ts';
import { describePlan, PHASE_RANK } from '../engine/src/game/phase.ts';
import { standingCourse } from '../engine/src/game/cards.ts';

import { setup, analyses, songs, allCards, type Harness, forceNewRound } from './support/harness.ts';

const types = (effects: readonly Effect[]) => effects.map((e) => e.type);
const find = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.find((e): e is EffectOf<T> => e.type === type);
/** `find`, for an effect the test cannot go on without. */
function get<T extends EffectType>(effects: readonly Effect[], type: T): EffectOf<T> {
  const effect = find(effects, type);
  assert.ok(effect, `no ${type} in ${JSON.stringify(types(effects))}`);
  return effect;
}
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);
const isEventOf = <T extends ShowEventType>(event: ShowEvent, type: T): event is EventOf<T> => event.type === type;
/** The emitted events of one type. */
const emitted = <T extends ShowEventType>(effects: readonly Effect[], type: T) =>
  effects.flatMap((e) => (e.type === 'emit' && isEventOf(e.message, type) ? [e.message] : []));
/** The landing time of the last song that landed. */
function lastLandedAt(effects: readonly Effect[]): number {
  const T = effects.filter((e) => e.type === 'landed').map((e) => e.plan.T).at(-1);
  assert.ok(T != null, 'nothing landed');
  return T;
}
/** When the automatic Next will press, which the test expects to be scheduled. */
function autoAt(show: Show): number {
  const at = show.timers.autoAt;
  assert.ok(at != null, 'no automatic Next scheduled');
  return at;
}

/**
 * Where the scheduled automatic Next aims to land, after the last landing at `landedAt`, and how that
 * moment sits in the playing song's phrases (counted from the hook it landed on).
 */
function autoLanding(show: Show, landedAt: number): { offset: number; phrase: string } {
  const cur = show.current;
  assert.ok(cur, 'a song is playing');
  const analysis = analyses.get(cur.songId);
  assert.ok(analysis);
  const landAt = autoAt(show) + LOOKAHEAD_SEC + Math.min(show.spin().dTarget, PACE.alignedSpinMaxSec);
  const tl = deckTimeline(analysis, cur, cur.landedDownbeatIndex);
  const downbeat = tl.downbeatsBetween(landAt - 1e-6, landAt + 1e-6)[0];
  return { offset: landAt - landedAt, phrase: downbeat ? tl.phraseClass(downbeat.index) : 'off the grid' };
}

function startAndLand(h: Harness) {
  h.send('unlock');
  const out = h.send('next');
  const start = find(out, 'startTransition');
  assert.ok(start, `no transition: ${JSON.stringify(rejected(out))}`);
  h.until(() => h.show.status === 'playing');
  return start;
}

test('locked until unlocked; invalid commands are rejected, never thrown', () => {
  const h = setup();
  assert.deepEqual(rejected(h.send('next')), ['locked']);
  h.send('unlock');
  assert.equal(h.show.status, 'idle');
  assert.deepEqual(rejected(h.show.command({ type: 'cmd', cmd: 'next', reqId: 'x' })), ['invalid']); // no version
  assert.deepEqual(rejected(h.show.command({ ...makeCommand('setPace'), pace: 'fast' })), ['invalid']);
  assert.deepEqual(rejected(h.show.command({ ...makeCommand('next'), cmd: 'dance' })), ['invalid']);
  assert.deepEqual(rejected(h.show.command(null)), ['invalid']);
  // The protocol only accepts known sound names, so a made-up one never reaches the engine.
  assert.deepEqual(rejected(h.dispatch({ ...makeCommand('sfx', { name: 'boom' }), name: '../../etc/passwd' })), ['invalid']);
});

test('Next lands the first song of the Queue; a second Next during the Spin is ignored', () => {
  const h = setup();
  h.send('unlock');
  const out = h.send('next');
  const start = get(out, 'startTransition');
  assert.equal(start.drum.removeId, null);
  assert.equal(start.drum.targetId, h.show.queue[0]);
  assert.equal(h.show.status, 'transition');
  assert.deepEqual(rejected(h.send('next')), ['busy']);
  const landed = h.until(() => h.show.status === 'playing');
  assert.ok(find(landed, 'landed'));
  assert.equal(h.show.position, 0);
  assert.equal(h.show.current?.songId, h.show.queue[0]);
  assert.ok(autoAt(h.show) > h.clock.t);
});

test('a storm of Nexts (double taps, the Wii and the tablet together) lands one song per Spin, each heard for seconds', () => {
  // In 2025 three songs landed within 10 ms and two 0.3 s apart, counted unheard. Here every landing needs its
  // own Spin, and a Next during one is refused `busy`.
  const h = setup({ seed: 5, settings: { autoAdvance: false } });
  h.send('unlock');
  const landings: { at: number; position: number }[] = [];
  let busy = 0;
  for (let step = 0; step < 120 / 0.05; step++) {
    for (let press = 0; press < 2; press++) busy += h.send('next').filter((e) => e.type === 'reject' && e.reason === 'busy').length;
    for (const e of h.advance(0.05)) if (e.type === 'landed') landings.push({ at: h.clock.t, position: h.show.position });
  }
  assert.ok(landings.length >= 8, `${landings.length} landings in 2 minutes`);
  assert.ok(busy > 1000, 'the extra presses were refused');
  for (let i = 1; i < landings.length; i++) {
    assert.equal(landings[i].position, landings[i - 1].position + 1, 'no song skipped');
    assert.ok(landings[i].at - landings[i - 1].at >= 4, `landings ${i - 1} and ${i} only ${(landings[i].at - landings[i - 1].at).toFixed(2)} s apart`);
  }
});

test("auto-advance lands on the phrases near each song's own slot: a first play 18 s, a repeat the Pace, 14 s (D174, D672)", () => {
  // The same Queue every round: round 2 starts with round 1's seven songs, then new ones.
  const h = setup({ seed: 8, fixedQueue: songs.map((s) => s.id) });
  h.send('unlock');
  assert.equal(h.show.game.pace, PACE.defaultSec);
  const roundGaps = (from: number, to: number) => {
    h.send('next');
    for (let k = 1; k <= to; k++) h.until(() => h.show.position === k && h.show.status === 'playing', 80);
    const plans = h.log.flatMap((e) => (e.type === 'landed' ? [e.plan] : [])).slice(from);
    for (const p of plans.slice(1)) assert.notEqual(p.phraseClass, 'bar', `${p.id} lands mid-phrase`);
    return plans.slice(1).map((p, i) => p.T - plans[i].T);
  };
  // Each landing goes on the outgoing song's phrase boundary nearest its slot (×0.75–1.4, a little wider when a slow
  // song's 4 bars straddle it), so a gap is a whole number of phrases rather than the slot itself.
  const near = (gaps: number[], slot: number, what: string) => {
    for (const g of gaps) assert.ok(g > PACE.phraseSlotRangeWide[0] * slot && g < PACE.phraseSlotRangeWide[1] * slot, `${what}: gap ${g.toFixed(2)} vs slot ${slot}`);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    assert.ok(Math.abs(mean - slot) < 0.15 * slot, `${what}: mean gap ${mean.toFixed(2)} vs slot ${slot}`);
  };
  const first = firstPlaySec(PACE.defaultSec);
  assert.equal(first, 18);
  near(roundGaps(0, 6), first, 'round 1, every song new');
  assert.equal(h.show.snapshot().current?.firstPlay, true);
  assert.deepEqual(h.show.snapshot().pace.firstPlaySec, 18);
  forceNewRound(h, { number: 2 });
  h.advance(FLOW.shuffleSec + 0.1); // the Shuffle's animation: nothing lands before it ends
  assert.deepEqual(h.show.playedBefore, h.show.queue.slice(0, 7), "round 1's counted songs");
  const gaps = roundGaps(7, 22);
  assert.equal(h.show.snapshot().current?.firstPlay, true, 'song 23 is new');
  near(gaps.slice(0, 7), PACE.defaultSec, 'round 2, the repeats');
  near(gaps.slice(7), first, 'round 2, the new songs');
});

test('Hold ducks the song, a long Parlem keeps it (U205), and releasing moves on', () => {
  const h = setup();
  startAndLand(h);
  const out = h.send('hold');
  assert.equal(h.show.status, 'hold');
  assert.deepEqual(find(out, 'duck'), { type: 'duck', db: volumeDb(VOLUME_DEFAULTS.songsParlem), seconds: HOLD.duckSec }, 'the songsParlem slider');
  assert.equal(h.show.timers.autoAt, null);
  const long = h.advance(60);
  assert.equal(find(long, 'songToHoldMusic'), undefined, 'Parlem never hands over by itself');
  assert.ok(h.show.current, 'the song plays on, ducked');
  const position = h.show.position;
  const off = h.send('hold', { on: false });
  assert.equal(get(off, 'duck').db, 0);
  assert.equal(h.show.status, 'playing');
  assert.equal(h.show.position, position);
  // Parlem with nothing playing (D366, the user): Parlem only, the silence stays, as after Panic.
  const p = setup();
  p.send('unlock');
  const quiet = p.send('hold', { on: true });
  assert.equal(p.show.status, 'hold');
  assert.ok(!find(quiet, 'holdMusic') && !find(quiet, 'pausaMusic') && !find(quiet, 'introMusic'));
});

test('releasing a short Hold un-ducks the song and auto-advance resumes after a breather', () => {
  const h = setup();
  startAndLand(h);
  h.send('hold');
  h.advance(5);
  const out = h.send('hold', { on: false });
  assert.deepEqual(find(out, 'duck'), { type: 'duck', db: 0, seconds: HOLD.releaseSec });
  assert.equal(h.show.status, 'playing');
  assert.ok(autoAt(h.show) >= h.clock.t + 4 - 1e-9);
  assert.deepEqual(rejected(h.send('hold', { on: false })), ['notHolding']);
});

test('Back undoes the last landing: the song becomes next again, the drum turns back, the previous song plays again from its hook, ducked (D345)', () => {
  const h = setup();
  startAndLand(h);
  h.until(() => h.show.position === 1, 60);
  h.until(() => h.show.status === 'playing');
  const [first, second] = h.show.queue;
  const queueBefore = [...h.show.queue];
  const out = h.send('back');
  assert.ok(find(out, 'rewind'));
  // The first song comes back at its own place in the round's drum order (D237), with every song still to play.
  assert.deepEqual(find(out, 'drumBack'), { type: 'drumBack', insertId: first, selectId: first, ids: drumOrder(queueBefore, h.show.drumSeed) });
  assert.equal(find(out, 'holdMusic'), undefined, 'no Hold music, no fail music');
  const replay = get(out, 'replaySong');
  assert.equal(replay.songId, first, 'the previous song comes back');
  const landedHook = [...h.show.history].reverse().find((m) => m.songId === first)?.hookId;
  assert.equal(replay.hookId, landedHook, 'from the hook it landed on');
  assert.ok(Math.abs(replay.at - (h.clock.t + HOLD.rewindSec)) < 1e-9, 'as the rewind ends');
  const duck = out.filter((e) => e.type === 'duck').at(-1);
  assert.ok(duck?.type === 'duck' && duck.db === volumeDb(VOLUME_DEFAULTS.songsParlem) && duck.at != null && duck.at <= replay.at, 'ducked as in Parlem');
  assert.equal(h.show.position, 0);
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.hold?.reason, 'back');
  assert.equal(h.show.current?.songId, first);
  // It loops near its end until Next.
  const endAt = h.show.current?.endCtx ?? 0;
  const later = h.until(() => h.clock.t > endAt + 30, 600);
  assert.equal(find(later, 'songToHoldMusic'), undefined);
  assert.ok(h.show.loop?.purpose === 'stay' && h.show.current?.songId === first, 'it loops');
  assert.deepEqual(h.show.queue, queueBefore, 'the Queue order never changes');
  assert.ok(h.show.landings.find((l) => l.songId === second)?.undone);
  const [undone] = emitted(h.log, 'landing.undone');
  assert.equal(undone?.songId, second);
  // Back again: the round's first landing goes, and what played before it comes back (never the fail music).
  const again = h.send('back');
  assert.ok(find(again, 'rewind'));
  assert.equal(find(again, 'replaySong'), undefined);
  assert.notEqual(find(again, 'holdMusic')?.mood, 'error');
  assert.equal(h.show.position, -1);
  assert.equal(h.show.current, null);
  assert.deepEqual(rejected(h.send('back')), ['nothingToUndo']);
  // Next lands the first song again (out of what played before it: here nothing).
  const start = get(h.send('next'), 'startTransition');
  assert.equal(start.drum.targetId, first);
});

test('Back during a Spin cancels it; the outgoing song stays if its exit had not started', () => {
  const h = setup({ settings: { pace: 22 } });
  startAndLand(h);
  h.send('next');
  const t = h.show.transition;
  assert.ok(t && t.aExitStart != null && t.aExitStart > h.clock.t + 0.3, 'a long Spin rides the outgoing song first');
  const out = h.send('back');
  const cancel = get(out, 'cancelTransition');
  assert.ok(cancel.keepOutgoing);
  assert.equal(cancel.drum.insertId, h.show.queue[0]);
  assert.equal(h.show.position, 0, 'nothing landed, nothing to undo');
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.current?.songId, h.show.queue[0]);
  assert.ok(find(out, 'duck'));
  assert.ok(!find(out, 'holdMusic'));
});

test('Back late in a Spin (exit under way) brings the outgoing song back, ducked (U205); within 0.15 s of the landing it undoes right after', () => {
  const h = setup();
  startAndLand(h);
  const a = h.show.current;
  h.send('next');
  const t = h.show.transition;
  assert.ok(t && t.aExitStart != null, 'the Spin rides the outgoing song');
  h.advance(t.aExitStart - h.clock.t + 0.1);
  const out = h.send('back');
  assert.equal(get(out, 'cancelTransition').keepOutgoing, true);
  assert.ok(get(out, 'cancelTransition').recueA);
  assert.equal(h.show.holdMusic, false);
  assert.equal(h.show.current?.songId, a?.songId);
  assert.equal(h.show.hold?.reason, 'back');

  const h2 = setup({ seed: 3 });
  startAndLand(h2);
  h2.send('next');
  const t2 = h2.show.transition;
  assert.ok(t2);
  h2.advance(t2.T - h2.clock.t - 0.1);
  const late = h2.send('back');
  assert.ok(!find(late, 'cancelTransition'));
  assert.equal(h2.show.status, 'transition');
  const after = h2.advance(0.2);
  assert.ok(find(after, 'landed') && find(after, 'rewind'), 'lands, then Back undoes it');
  assert.equal(h2.show.position, 0);
  assert.equal(h2.show.status, 'hold');
});

test('Hold during a Spin cancels it too (no new song lands)', () => {
  const h = setup({ settings: { pace: 22 } });
  startAndLand(h);
  h.send('next');
  const out = h.send('hold');
  assert.ok(find(out, 'cancelTransition'));
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.position, 0);
});

test('final phase: auto-advance stays as the presenters set it (D387); a song left playing with it off loops instead of handing over (D239)', () => {
  const on = setup();
  on.show.phaseName = () => 'final';
  startAndLand(on);
  assert.equal(on.show.phaseName(), 'final');
  assert.notEqual(on.show.timers.autoAt, null, 'the final Phase no longer turns auto-advance off by itself');
  const h = setup({ settings: { autoAdvance: false } });
  h.show.phaseName = () => 'final';
  startAndLand(h);
  assert.equal(h.show.timers.autoAt, null);
  const endAt = h.show.current!.endCtx;
  const out = h.until(() => h.clock.t > endAt + 30, 600);
  assert.equal(find(out, 'songToHoldMusic'), undefined, JSON.stringify(types(out)));
  assert.deepEqual([h.show.status, h.show.holdMusic, h.show.loop?.purpose], ['playing', false, 'stay']);
  // Auto-advance in final: the slot stretches (late/final timing) and the landing goes on a phrase boundary near it.
  const k = setup({ seed: 5, settings: { pace: 14 } });
  k.show.phaseName = () => 'final';
  startAndLand(k);
  // A first play: 22 s, stretched ×1.25.
  const { offset, phrase } = autoLanding(k.show, lastLandedAt(k.log));
  assert.ok(offset >= PACE.phraseSlotRange[0] * 27.5 && offset <= PACE.phraseSlotRange[1] * 27.5, `lands ${offset.toFixed(2)} s after`);
  assert.notEqual(phrase, 'bar');
});

test('cards in play drive the Phase; the landing that completes a card stretches its slot by 50%; Line confirmed resets', () => {
  const h = setup({ seed: 21, cards: allCards, cardsInPlay: '1-200', settings: { pace: 14 } });
  h.send('unlock');
  const snap0 = h.show.snapshot();
  assert.equal(snap0.cards.phaseSource, 'cards');
  assert.equal(snap0.cards.validCount, 200);
  const plan = h.show.phaseModel.plan;
  assert.ok(plan, 'a Phase plan from the cards in play');
  const { winAt } = describePlan(plan);
  assert.ok(winAt != null && winAt > 5 && winAt < 40, `first Line at ${winAt}`);
  h.send('next');
  h.until(() => h.show.position === winAt && h.show.status === 'playing', 60 * 30);
  const step = h.show.phaseStep(winAt);
  assert.ok(step, 'a Phase step for the winning song');
  assert.equal(step.phase, 'final', 'the winning song always lands in final');
  assert.ok(step.completes > 0);
  const winners = h.show.snapshot().possibleWinners.line;
  assert.ok(winners.length >= step.completes && winners.every((w) => w.completedBy === h.show.queue[winAt]));
  // The stretched slot is a minimum: the landing goes on the first phrase boundary at or after it that fits (a first
  // play's 18 s × 1.5).
  const { offset, phrase } = autoLanding(h.show, lastLandedAt(h.log));
  assert.ok(offset >= 27 - 1e-6 && offset <= PACE.phraseSlotRangeWide[1] * 27, `slot ${offset.toFixed(2)}`);
  assert.notEqual(phrase, 'bar');
  // The presenters check the claim and confirm the Line: the Phase starts again towards the Bingo.
  h.send('hold');
  h.send('confirmLine');
  assert.equal(h.show.phaseModel.kind, 'bingo');
  assert.equal(h.show.phaseName(), 'early');
  assert.equal(h.show.snapshot().cards.climbingTo, 'bingo');
  // Bad ranges are rejected; an empty list leaves no Phase plan: early, no Heat (D335).
  assert.deepEqual(rejected(h.send('setCardsInPlay', { ranges: 'lots of cards' })), ['invalid']);
  h.send('setCardsInPlay', { ranges: '' });
  const none = h.show.snapshot();
  assert.deepEqual([none.cards.phaseSource, none.phase, none.heat], ['none', 'early', null]);
});

test('D335: without valid cards in play the Phase stays early and the Heat null, song after song; auto-advance runs as in early', () => {
  // No cards, and cards of the wrong type only (the especial cards in a normal round): no guess either way.
  for (const cardsInPlay of ['', '400-450']) {
    const h = setup({ seed: 3, cards: allCards, cardsInPlay, settings: { pace: 14 } });
    startAndLand(h);
    for (let k = 0; k < 30; k++) {
      const snap = h.show.snapshot();
      const where = `cards «${cardsInPlay}», song ${k + 1}`;
      assert.deepEqual([snap.phase, snap.heat, snap.cards.phaseSource, snap.cards.validCount], ['early', null, 'none', 0], where);
      assert.ok(h.show.timers.autoAt != null, `${where}: auto-advance is on, as in early`);
      assert.equal(h.show.heatSample, null, `${where}: no Heat for the phones`);
      const at = h.show.position;
      h.until(() => h.show.position === at + 1 && h.show.status === 'playing', 120);
    }
    assert.ok(h.log.every((e) => e.type !== 'startTransition' || e.plan.phase === 'early'), 'every Spin planned early');
    assert.ok(!('songsUntilWinner' in h.show.snapshot().game), 'no guess in the settings');
    assert.ok(!('phaseOverride' in h.show.snapshot().game));
  }
  // setGame no longer takes it.
  assert.ok(!checkCommand({ v: 1, type: 'cmd', cmd: 'setGame', songsUntilWinner: 3 }).ok);
});

test("D335: a journal from before, with the old «songs until a winner» guess, still restores; the guess is dropped", () => {
  const h = setup({ seed: 6 });
  startAndLand(h);
  const record = replayJournal(h.log.flatMap((e) => (e.type === 'journal' ? [e.entry] : [])));
  assert.ok(record.round && record.settings);
  const settings = { ...record.settings, songsUntilWinner: 1 };
  const resumed = setup({ seed: 6, restore: { ...record, settings } });
  assert.ok(!('songsUntilWinner' in resumed.show.game), 'read and dropped');
  assert.ok(!('songsUntilWinner' in resumed.show.journalSettings()), 'never written again');
  assert.equal(resumed.show.phaseName(), 'early', 'a guess of 1 would have been final');
});

test('D387: a journal from before, whose settings carry the old autoAdvanceFinal, still replays and restores; the switch is dropped and never written again', () => {
  const h = setup({ seed: 6 });
  startAndLand(h);
  h.send('setGame', { autoAdvance: false });
  const entries = h.log.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
  assert.ok(entries.every((e) => !('settings' in e) || !('autoAdvanceFinal' in e.settings)), 'this engine journals no autoAdvanceFinal');
  assert.ok(!('autoAdvanceFinal' in h.show.snapshot().game), 'nor sends it');
  // The same journal as an engine from before D387 wrote it: the switch in every entry's settings.
  const old = entries.map((e) => ('settings' in e ? { ...e, settings: { ...e.settings, autoAdvanceFinal: false } } : e));
  assert.equal(old.filter((e) => 'settings' in e).length, 2, 'the round start and the setGame');
  const record = replayJournal(old);
  assert.ok(record.round && record.settings);
  assert.equal(record.settings.autoAdvanceFinal, false, 'the replay keeps what the journal says');
  assert.equal(record.settings.autoAdvance, false);
  const resumed = setup({ seed: 6, restore: record });
  assert.equal(resumed.show.game.autoAdvance, false, 'the settings come back');
  assert.ok(!('autoAdvanceFinal' in resumed.show.game), 'read and dropped');
  assert.ok(!('autoAdvanceFinal' in resumed.show.snapshot().game), 'never in the state');
  resumed.send('unlock');
  resumed.send('setGame', { autoAdvance: true });
  const written = resumed.log.flatMap((e) => (e.type === 'journal' && e.entry.kind === 'settings.changed' ? [e.entry.settings] : []));
  assert.equal(written.length, 1);
  assert.ok(!('autoAdvanceFinal' in (written[0] ?? {})), 'never written again');
  // setGame no longer takes it.
  assert.ok(!checkCommand({ v: 1, type: 'cmd', cmd: 'setGame', autoAdvanceFinal: true }).ok);
});

test('the special round only counts special cards in play', () => {
  const h = setup({ seed: 4, cards: allCards, cardsInPlay: '1-150, 400-450' });
  h.send('unlock');
  assert.equal(h.show.snapshot().cards.validCount, 150);
  forceNewRound(h, { number: 3, kind: 'special' });
  assert.equal(h.show.snapshot().cards.validCount, 51);
  assert.ok(h.show.phaseModel.valid.every((c) => c.type === 'especial'));
});

test('a song still decoding waits; a decode failure is rejected and covered by Hold music', () => {
  let ready = false;
  const h = setup({ decoded: () => ready });
  h.send('unlock');
  const out = h.send('next');
  assert.ok(!find(out, 'startTransition'));
  assert.ok(h.show.pending);
  assert.deepEqual(rejected(h.send('next')), ['busy']);
  ready = true;
  const go = h.show.decoded(h.show.queue[0]);
  assert.ok(find(go, 'startTransition'));

  const f = setup({ decoded: () => false });
  f.send('unlock');
  f.send('next');
  const failed = f.show.decodeFailed(f.show.queue[0], 'boom');
  assert.deepEqual(rejected(failed), ['decodeFailed']);
  // The safety net (D366): nothing landed yet, so the round's intro; the consoles' alert names the song.
  assert.ok(find(failed, 'introMusic') && !find(failed, 'holdMusic'));
  assert.equal(f.show.snapshot().musicAlert?.kind, 'loadFailed');
  assert.equal(f.show.snapshot().musicAlert?.song?.songId, f.show.queue[0]);
  // Off: no music back, the alert still shows.
  const g = setup({ decoded: () => false, settings: { safetyNet: false } });
  g.send('unlock');
  g.send('next');
  const quiet = g.show.decodeFailed(g.show.queue[0], 'boom');
  assert.ok(!find(quiet, 'introMusic') && !find(quiet, 'replaySong') && !find(quiet, 'holdMusic'));
  assert.equal(g.show.snapshot().musicAlert?.kind, 'loadFailed');
});

test('Pace changes the Spin; a Pace picked by hand stops Drift nudges', () => {
  const h = setup({ settings: { pace: 11 } });
  startAndLand(h);
  h.send('setPace', { pace: 30 });
  assert.equal(h.show.game.pace, 30);
  h.send('setPace', { delta: -2 });
  assert.equal(h.show.game.pace, 28);
  assert.equal(h.show.game.paceLocked, true, 'by hand (Q35)');
  assert.equal(h.show.nudge, 1);
  // A manual Next: the Spin aims at the Pace's length, unless a phrase boundary is in reach elsewhere.
  const start = get(h.send('next'), 'startTransition');
  assert.ok(start.plan.window.dTarget > 8, `target ${start.plan.window.dTarget}`);
  assert.ok(start.plan.D > 8 || start.plan.phraseClass !== 'bar', `D ${start.plan.D} on a ${start.plan.phraseClass}`);
  h.send('setPace', { pace: 1 });
  assert.equal(h.show.game.pace, 8, 'clamped to the limits');
});

test('Panic stops everything; the same seed gives the same show', () => {
  const run = (seed: number) => {
    const h = setup({ seed });
    startAndLand(h);
    h.until(() => h.show.position === 3, 200);
    return h.log.filter((e) => e.type === 'startTransition').map((e) => [e.plan.recipe, e.plan.hook.id, e.plan.T.toFixed(4)]);
  };
  assert.deepEqual(run(11), run(11));
  const h = setup();
  startAndLand(h);
  const out = h.send('panic');
  assert.ok(find(out, 'stopAll'));
  assert.equal(h.show.status, 'idle');
});

test('fuzz: random commands at random times never break the invariants (the music never stops by accident)', () => {
  const cmds: (() => Command)[] = [
    () => makeCommand('next'), () => makeCommand('next'), () => makeCommand('next'), () => makeCommand('back'), () => makeCommand('hold'),
    () => makeCommand('hold', { on: false }), () => makeCommand('pause'), () => makeCommand('setPace', { delta: 3 }),
    () => makeCommand('setPace', { delta: -3 }), () => makeCommand('setGame', { autoAdvance: false }), () => makeCommand('setGame', { autoAdvance: true }),
  ];
  for (let seed = 1; seed <= 12; seed++) {
    const rnd = seededRandom(1000 + seed);
    const h = setup({ seed });
    h.send('unlock');
    for (let step = 0; step < 250; step++) {
      const command = cmds[Math.floor(rnd() * cmds.length)]();
      h.dispatch(command);
      h.advance(rnd() * 6);
      const s = h.show;
      const where = `seed ${seed} step ${step} after ${command.cmd}: ${s.status}`;
      assert.ok(['idle', 'playing', 'transition', 'hold'].includes(s.status), where);
      assert.ok(s.position >= -1 && s.position < s.queue.length, where);
      if (s.status === 'playing') assert.ok(s.current, `${where}: playing without a song`);
      // Hold music is only ever the fail songs (D366); a Hold with nothing playing keeps the silence (Parlem on nothing).
      assert.ok(!h.log.some((e) => e.type === 'holdMusic' && e.mood !== 'error'), `${where}: no other Hold music`);
      if (s.status === 'transition') assert.ok(s.transition, where);
      else assert.equal(s.transition, null, where);
      const live = s.landings.filter((l) => !l.undone).map((l) => l.position);
      assert.deepEqual(live, [...Array(s.position + 1).keys()], `${where}: counted landings ≠ queue prefix`);
    }
  }
});

/** The Phase of each Spin and the stingers sent with it, in order, from a test's log. */
function stingerSteps(h: Harness): [PhaseName, SoundName[]][] {
  const steps: [PhaseName, SoundName[]][] = [];
  for (const e of h.log) {
    if (e.type === 'startTransition') steps.push([e.plan.phase, []]);
    else if (e.type === 'sfx' && steps.length) steps[steps.length - 1][1].push(e.name);
  }
  return steps;
}
/** The indexes of the Spins (from the round's first) that played the "final lap" fanfare. */
const stingerSpins = (h: Harness) => stingerSteps(h).flatMap(([, s], i) => (s.includes(ENGINE.finalLapStinger) ? [i] : []));
/** Land `count` more songs by hand (no auto-advance). */
function landMore(h: Harness, count: number) {
  for (let i = 0; i < count; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing', 60);
  }
}

test('a "final lap" stinger plays once per climb, as the Phase first reaches the configured phase past the minimum; it can be switched off', () => {
  const min = ENGINE.finalLapMinSongs;
  assert.ok(min >= 1);
  // Supply the computed phase sequence for these transitions.
  const run = (phases: PhaseName[], settings: Partial<GameSettings> = {}) => {
    const h = setup({ seed: 8, settings: { autoAdvance: false, ...settings } });
    h.show.phaseName = () => phases[0];
    startAndLand(h);
    for (let k = 1; k < phases.length; k++) {
      h.show.phaseName = () => phases[k];
      landMore(h, 1);
    }
    return stingerSteps(h);
  };
  const mid = (n: number): PhaseName[] => Array<PhaseName>(n).fill('mid');
  // Late first reached past the minimum: the fanfare at that Spin, once.
  const after: PhaseName[] = [...mid(min + 1), 'late', 'late', 'final'];
  const on = run(after);
  assert.deepEqual(on.map(([phase]) => phase), after);
  const at = after.findIndex((p, i) => i >= min && ['mid', 'late', 'late', 'final'].indexOf(p) >= ['mid', 'late', 'late', 'final'].indexOf(ENGINE.finalLapStingerPhase));
  assert.deepEqual(on.map(([, s]) => s), on.map((_, i) => (i === at ? [ENGINE.finalLapStinger] : [])));
  // Late from the 2nd song (by override, as the user heard it from the cards): nothing until the climb's (min + 1)th
  // Spin, which plays it; then never again in the climb.
  const early: PhaseName[] = ['mid', 'late', 'late', ...Array<PhaseName>(min).fill('late'), 'final'];
  assert.deepEqual(run(early).map(([, s]) => s), early.map((_, i) => (i === min ? [ENGINE.finalLapStinger] : [])));
  assert.deepEqual(run(after, { autoSounds: { ...AUTO_SOUNDS_DEFAULT, finalLap: false } }).map(([, s]) => s), after.map(() => []));
});

test('the "final lap" stinger never plays over a quick start: the next Spin has it', () => {
  const h = setup({ seed: 8, settings: { autoAdvance: false } });
  h.show.phaseName = () => 'mid';
  startAndLand(h);
  landMore(h, ENGINE.finalLapMinSongs);
  assert.deepEqual(stingerSpins(h), []);
  h.show.phaseName = () => 'late';
  h.show.current = null; // no song leaving: a quick start
  landMore(h, 1);
  const quick = h.log.findLast((e) => e.type === 'startTransition');
  assert.ok(quick?.type === 'startTransition' && quick.plan.recipe in START_SPECS, `a quick start: ${quick?.type === 'startTransition' ? quick.plan.recipe : ''}`);
  assert.deepEqual(stingerSpins(h), []);
  landMore(h, 1);
  assert.deepEqual(stingerSpins(h), [ENGINE.finalLapMinSongs + 2], 'on the Spin after it');
});

test('the "final lap" stinger: late from the cards on the first songs waits for the climb\'s minimum', () => {
  const min = ENGINE.finalLapMinSongs;
  const lateAt = (h: Harness, p: number) => PHASE_RANK[h.show.phaseStep(p)?.phase ?? 'early'] >= PHASE_RANK[ENGINE.finalLapStingerPhase];
  // Many cards in play (2026's 399 normal cards): a round whose Phase is late from the cards by its 3rd song and still
  // late at the climb's (min + 1)th, as in the user's test run.
  let h: Harness | null = null;
  for (let seed = 1; seed <= 80 && !h; seed++) {
    const t = setup({ seed, cards: allCards, cardsInPlay: '1-399', settings: { autoAdvance: false } });
    if ([0, 1, 2].some((p) => lateAt(t, p)) && lateAt(t, min)) h = t;
  }
  assert.ok(h, 'a seed whose late comes at song 1–3');
  assert.equal(h.show.snapshot().cards.phaseSource, 'cards');
  startAndLand(h);
  landMore(h, min);
  const steps = stingerSteps(h);
  assert.equal(steps.length, min + 1);
  assert.ok(steps.slice(0, 3).some(([phase]) => PHASE_RANK[phase] >= PHASE_RANK.late), 'late on a Spin among the first three');
  assert.deepEqual(stingerSpins(h), [min], 'the fanfare on the climb\'s first Spin past the minimum');
});

test('the "final lap" stinger: the Bingo climb counts its songs from the Line\'s confirmation', () => {
  const min = ENGINE.finalLapMinSongs;
  const h = setup({ seed: 8, settings: { autoAdvance: false } });
  h.show.phaseName = () => 'late';
  startAndLand(h);
  landMore(h, min + 2);
  assert.deepEqual(stingerSpins(h), [min], 'the Line climb\'s');
  h.send('confirmLine');
  const from = h.show.phaseModel.start;
  assert.equal(from, h.show.position + 1);
  assert.equal(h.show.phaseModel.kind, 'bingo');
  landMore(h, min + 1);
  assert.deepEqual(stingerSpins(h), [min, from + min], 'the Bingo climb\'s, on its own (min + 1)th song');
});

test('the "final lap" stinger: a Desgraciat with 3 cards in play plays none on its first songs', () => {
  const min = ENGINE.finalLapMinSongs;
  const h = setup({ shuffled: false, seed: 11, cards: allCards, cardsInPlay: '400-402', settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('roundIntro', { number: 4, kind: 'desgraciat' });
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  assert.equal(h.show.phaseModel.kind, 'standing');
  assert.equal(h.show.phaseModel.valid.length, 3);
  assert.ok(PHASE_RANK[h.show.phaseName()] >= PHASE_RANK.late, 'late (or final) from the first song: ≤ 6 cards stand');
  const course = standingCourse(h.show.phaseModel.valid, h.show.queue);
  assert.ok(course.lastStandingAt != null);
  const songs = Math.min(min, course.lastStandingAt + 1);
  landMore(h, songs);
  assert.deepEqual(stingerSpins(h), [], `none on songs 1–${songs}`);
});

test('the next hook is chosen early; a Blend render is requested for tempo-matchable pairs and used when ready', () => {
  // A pair whose tempos are within ±4%, and one that cannot be matched.
  const list = [...analyses.values()].filter((a) => a.tempo.isStable);
  let tight: [number, number] | null = null;
  let far: [number, number] | null = null;
  for (const a of list) for (const b of list) {
    if (a === b) continue;
    const r = a.tempo.bpm / b.tempo.bpm;
    if (!tight && Math.abs(r - 1) < 0.03) tight = [a.songId, b.songId];
    if (!far && Math.abs(r - 1) > 0.2) far = [a.songId, b.songId];
  }
  assert.ok(tight && far, 'the analysis data has a tempo-matchable pair and one that is not');
  const requests: [number, string][] = [];
  const run = (pair: [number, number]) => {
    const h = setup({ seed: 2 });
    h.show.fixedQueue = [...pair, ...songs.map((s) => s.id).filter((id) => !pair.includes(id))];
    h.send('unlock');
    forceNewRound(h, { number: 1 });
    h.advance(FLOW.shuffleSec + 0.1);
    h.show.env.blend = (aSongId, hookId) => {
      requests.push([aSongId, hookId]);
      // Like the runtime: a render exists only if it was asked for.
      if (!h.log.some((e) => e.type === 'prepareBlend' && e.aSongId === aSongId && e.hookId === hookId)) return null;
      const A = analyses.get(aSongId);
      assert.ok(A);
      const barSec = (60 / A.tempo.bpm) * 4;
      return { aSongId, hookId, toBpm: A.tempo.bpm, firstDownbeatSec: 0.1, hookSec: 0.1 + 8 * barSec, barSec, bass: true };
    };
    startAndLand(h);
    h.advance(0.5);
    const prepare = h.log.find((e) => e.type === 'prepareBlend');
    const hookId = h.show.nextHook?.hook.id;
    h.send('overrideNextRecipe', { recipe: 'R8' });
    const start = get(h.send('next'), 'startTransition');
    return { prepare, hookId, plan: start.plan, h };
  };
  const t = run(tight);
  assert.ok(t.prepare && t.prepare.tight && t.prepare.bSongId === tight[1] && t.prepare.hookId === t.hookId);
  assert.equal(t.plan.hook.id, t.hookId, 'the early hook is the one that lands');
  assert.equal(t.plan.recipe, 'R8');
  assert.ok(t.plan.blend && t.plan.blend.bars >= 2);
  // Back during a Blend's Spin is as safe as during any other.
  t.h.send('back');
  assert.equal(t.h.show.status, 'hold');
  const f = run(far);
  assert.equal(f.prepare, undefined, 'no render for a pair that cannot be beat-matched');
  assert.notEqual(f.plan.recipe, 'R8');
});

test('approved Signatures reach the planner for both songs, and a planned one is in the transition', () => {
  const requests: PlanRequest[] = [];
  const fake = (id: number): SignatureSource[] => [{ id: `${id}-riff-0`, kind: 'riff', durationSec: 4.03, anchorSec: 0, beats: 8, bpm: 120, gainDb: -3 }];
  const h = setup({
    seed: 3,
    settings: { autoAdvance: false },
    env: {
      signatures: fake,
      plan: (request) => {
        requests.push(request);
        return planTransition(request);
      },
    },
  });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.send('next');
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
  // The presses' own plans (the coming Spin's previews plan the same way in between, F17).
  const presses = requests.filter((r) => r.id !== 'preview');
  assert.ok(requests.some((r) => r.id === 'preview' && r.B.songId === h.show.queue[1]), 'the second Spin was planned ahead');
  requests.splice(0, requests.length, ...presses);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].B.signatures, fake(h.show.queue[0]));
  assert.equal(requests[0].A, null, 'nothing played before the first song');
  assert.deepEqual(requests[1].A?.signatures, fake(h.show.queue[0]));
  assert.deepEqual(requests[1].B.signatures, fake(h.show.queue[1]));
  for (const effect of h.log) {
    if (effect.type !== 'startTransition' || !effect.plan.signature) continue;
    const events = effect.plan.events.filter((e) => e.kind === 'signature');
    assert.equal(events.length, 1);
    assert.equal(events[0].id, effect.plan.signature.id);
  }
});

test('Panic during a Spin or a Suspense tells the remotes it was cancelled (nothing lands); a Barreja there is refused (2.4)', () => {
  for (const open of ['next', 'suspense'] as const) {
    const h = setup({ seed: 2, settings: { autoAdvance: false } });
    h.send('unlock');
    h.send('next');
    h.until(() => h.show.status === 'playing');
    h.send(open);
    const queue = [...h.show.queue];
    const out = h.send('newRound', { number: 2 });
    assert.deepEqual(rejected(out), ['wrongScene'], `newRound during ${open}`);
    assert.deepEqual(emitted(out, 'transition.cancelled'), [], 'the Spin goes on');
    assert.deepEqual([h.show.round.number, h.show.queue], [1, queue], 'the round is kept');
  }
  // The engine's own newRound (a round's Shuffle) still cancels what's in flight, as Panic does.
  for (const [stop, reason] of [['panic', 'panic'], ['newRound', 'newRound']] as const) {
    for (const open of ['next', 'suspense'] as const) {
      const h = setup({ seed: 2, settings: { autoAdvance: false } });
      h.send('unlock');
      h.send('next');
      h.until(() => h.show.status === 'playing');
      h.send(open);
      const id = h.show.transition?.id ?? h.show.suspense?.id;
      assert.ok(id, open);
      const position = h.show.position;
      const out = stop === 'panic' ? h.send('panic') : forceNewRound(h, { number: 2 });
      const cancelled = emitted(out, 'transition.cancelled');
      assert.equal(cancelled.length, 1, `${stop} during ${open}`);
      assert.equal(cancelled[0].id, id);
      assert.equal(cancelled[0].reason, reason);
      if (stop === 'panic') assert.equal(h.show.position, position, 'nothing landed');
    }
  }
});

test('Aguanta (hold without ducking): the song stays at full volume, nothing advances, no Hold music; it switches with Parlem in place', () => {
  const h = setup({ seed: 6 });
  startAndLand(h);
  assert.ok(autoAt(h.show));
  const stay = h.send('hold', { on: true, duck: false });
  assert.equal(h.show.status, 'hold');
  assert.equal(find(stay, 'duck'), undefined, 'not ducked');
  assert.equal(h.show.snapshot().hold?.ducked, false);
  assert.equal(h.show.timers.autoAt, null, 'auto-advance waits');
  // Parlem in place: ducked.
  const talk = h.send('hold', { duck: true });
  assert.equal(get(talk, 'duck').db, volumeDb(VOLUME_DEFAULTS.songsParlem));
  assert.equal(h.show.snapshot().hold?.ducked, true);
  // Back to Aguanta: full volume again.
  assert.equal(get(h.send('hold', { duck: false }), 'duck').db, 0);
  assert.equal(h.show.status, 'hold', 'switching never releases');
  // Releasing moves on as after any Hold.
  h.send('hold', { on: false });
  assert.equal(h.show.status, 'playing');
  assert.ok(autoAt(h.show) > h.clock.t);
});

test('Futur (private): where the known Queue first completes a Line and a Bingo, and the cards by songs missing and marked', () => {
  const h = setup({ seed: 21, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const before = h.show.snapshot().future;
  assert.ok(before);
  const valid = h.show.snapshot().cards.validCount;
  assert.equal(sum(before.toLine), valid);
  assert.equal(sum(before.toBingo), valid);
  assert.deepEqual(before.markCounts, [valid], 'nothing marked yet');
  assert.ok(before.lineAt != null && before.bingoAt != null && before.lineAt < before.bingoAt);
  for (let k = 0; k < 3; k++) {
    h.send('next');
    h.until(() => h.show.position === k && h.show.status === 'playing');
  }
  const after = h.show.snapshot().future;
  assert.ok(after);
  assert.equal(sum(after.markCounts), valid);
  assert.ok(after.markCounts.length > 1, 'some cards have marks');
  assert.ok(after.lineAt == null || after.lineAt > h.show.position, 'from the next song on');
  assert.equal(h.show.snapshot().future === null, false);
  assert.equal(setup().show.snapshot().future, null, 'none without cards in play');
});

/** A song's sound as the runtime measures it (plan/repeat.ts), here: its first sound 0.8 s in, its ending quiet 5 s before
 * its file ends. */
const measured = (deadFor = 5) => ({
  soundStartSec: (id: number) => (analyses.has(id) ? 0.8 : null),
  audibleEndSec: (id: number) => (analyses.has(id) ? (analyses.get(id)?.source.durationSec ?? 0) - deadFor : null),
});

test("Aguanta near the song's end: it plays to its end and starts again from its first sound, a Repeat (Q7, Q8), until the Hold is released", () => {
  const h = setup({ seed: 6, env: measured() });
  startAndLand(h);
  h.send('hold', { on: true, duck: false });
  const cur = h.show.current;
  assert.ok(cur);
  const analysis = analyses.get(cur.songId);
  assert.ok(analysis);
  const cutAt = cur.startCtx + (analysis.source.durationSec - 5 - cur.offset) / cur.rate;
  // From one cut to the next: the song comes back at its first sound 0.15 s before each cut, fading in.
  const pass = (analysis.source.durationSec - 5 - 0.8 - REPEAT.xfadeSec) / cur.rate;
  // Two whole passes on: it never runs out, never hands over to Hold music.
  const out = h.until(() => h.clock.t > cutAt + 2 * pass + 5, 1200);
  assert.equal(h.show.holdMusic, false);
  assert.equal(find(out, 'songToHoldMusic'), undefined);
  const cues = h.log.filter((e) => e.type === 'cue');
  assert.equal(cues.length, 3, 'at its cut, then after each whole pass');
  const loop = h.show.loop;
  assert.ok(loop && loop.purpose === 'stay');
  assert.deepEqual(loop.seam, { fromSec: 0.8, cutSec: analysis.source.durationSec - 5, xfadeSec: REPEAT.xfadeSec });
  for (const [k, c] of cues.entries()) {
    assert.ok(c.type === 'cue' && c.offset === 0.8 + REPEAT.xfadeSec && c.fadeSec === REPEAT.xfadeSec && c.songId === cur.songId, 'from its first sound, over the seam\'s crossfade');
    assert.ok(Math.abs(c.at - (cutAt + k * pass)) < 1e-6, `seam ${k}: where its ending gets quiet`);
  }
  // Released: no more seams, the song plays on, and auto-advance takes over before its end.
  h.send('hold', { on: false });
  assert.equal(h.show.loop, null);
  assert.equal(h.show.status, 'playing');
  const count = h.log.filter((e) => e.type === 'cue').length;
  h.advance(30);
  assert.equal(h.log.filter((e) => e.type === 'cue').length, count);
});

test("the state's posSec is never negative at a Repeat's seam, whose next pass is cued ahead of its cut (the combined verify read −0.13)", () => {
  // A song whose sound starts at its very top: its next pass starts 0.15 s in, less than the cue is ahead of the cut.
  const h = setup({ seed: 6, env: { ...measured(), soundStartSec: (id: number) => (analyses.has(id) ? 0 : null) } });
  startAndLand(h);
  h.send('hold', { on: true, duck: false });
  h.until(() => (h.show.current?.startCtx ?? 0) > h.clock.t, 1200);
  const cur = h.show.current;
  assert.ok(cur && cur.offset < REPEAT.aheadSec);
  assert.ok(cur.offset + (h.clock.t - cur.startCtx) * cur.rate < 0, 'the next pass is cued, its clock not started yet');
  const pos = h.show.snapshot().current?.posSec;
  assert.equal(pos, 0);
  h.until(() => h.clock.t > cur.startCtx + 0.1, 10);
  assert.ok((h.show.snapshot().current?.posSec ?? -1) > 0, 'then it counts on from the pass');
});

test("a song left playing with auto-advance off Repeats and never hands over to Hold music (D239, Q7); Next goes on from where it is", () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false }, env: measured() });
  startAndLand(h);
  const cur = h.show.current;
  assert.ok(cur);
  const endAt = cur.endCtx;
  const out = h.until(() => h.log.filter((e) => e.type === 'cue').length >= 2, 1200);
  assert.ok(h.clock.t > endAt);
  assert.equal(h.show.status, 'playing', 'no Hold of its own');
  assert.equal(h.show.holdMusic, false);
  assert.equal(find(out, 'songToHoldMusic'), undefined);
  assert.equal(find(out, 'holdMusic'), undefined);
  assert.ok(h.show.loop?.purpose === 'stay');
  // Next from its Repeat: the Repeat ends, and the next song comes in as usual.
  const next = h.send('next');
  assert.ok(find(next, 'startTransition'), `no transition: ${JSON.stringify(rejected(next))}`);
  assert.equal(h.show.loop, null);
  h.until(() => h.show.status === 'playing' && h.show.current?.songId !== cur.songId, 400);
  assert.equal(h.show.position, 1);
});

test('a song left in its quiet tail (Next just before its cut, then Back) starts again at once (D239, U205, Q8)', () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false }, env: measured(15) });
  startAndLand(h);
  const cur = h.show.current;
  assert.ok(cur);
  // Its Repeat armed, then Next a second before its cut: the deck plays on past the cut, into its quiet tail.
  h.until(() => h.show.loop != null, 400);
  const seam = h.show.loop?.seam;
  assert.ok(seam);
  const pos = () => cur.offset + (h.clock.t - cur.startCtx) * cur.rate;
  h.until(() => pos() > seam.cutSec - 1 && pos() < seam.cutSec - 0.5, 300);
  assert.ok(find(h.send('next'), 'startTransition'));
  assert.equal(h.show.loop, null);
  h.until(() => pos() > seam.cutSec + 1.5, 10);
  assert.ok(h.show.transition, 'the Spin still runs');
  const back = h.send('back');
  assert.equal(get(back, 'cancelTransition').keepOutgoing, true, 'the song stays');
  assert.equal(h.show.hold?.reason, 'back');
  h.advance(0.05);
  const loopNow = () => h.show.loop; // read afresh (not narrowed by the check before)
  assert.ok(loopNow()?.purpose === 'stay', 'a Repeat at once, in the ducked Hold');
  const out = h.advance(1);
  const first = out.find((e) => e.type === 'cue');
  assert.ok(first?.type === 'cue' && first.offset === seam.fromSec + seam.xfadeSec, 'it starts again within the second: no wait in the silence');
  assert.equal(find(h.until(() => h.clock.t > first.at + 60, 400), 'songToHoldMusic'), undefined, 'never runs out');
  assert.equal(h.show.current?.songId, cur.songId);
});

test('Aguanta during a Spin whose exit started: the outgoing song comes back on its own clock and Repeats, no Hold music (D239)', () => {
  const h = setup({ seed: 6 });
  startAndLand(h);
  const a = h.show.current;
  assert.ok(a);
  // The automatic Next: wait until A's exit move has started, well before the landing.
  h.until(() => {
    const t = h.show.transition;
    return t != null && t.aExitStart != null && h.clock.t > t.aExitStart + 0.1 && t.T - h.clock.t > 1;
  }, 200);
  const out = h.send('hold', { on: true, duck: false });
  const cancel = get(out, 'cancelTransition');
  assert.equal(cancel.keepOutgoing, true);
  assert.ok(cancel.recueA, 'A is re-cued');
  const now = h.clock.t;
  assert.ok(Math.abs(cancel.recueA.at - (now + HOLD.recueLeadSec)) < 1e-9);
  assert.ok(Math.abs(cancel.recueA.offset - (a.offset + (cancel.recueA.at - a.startCtx) * a.rate)) < 1e-9, 'where its own clock says');
  assert.equal(find(out, 'songToHoldMusic'), undefined);
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.hold?.ducked, false, 'Aguanta, not Parlem');
  assert.equal(h.show.current?.songId, a.songId);
  assert.equal(find(out, 'duck'), undefined, 'never ducked on the way');
  const endAt = a.endCtx; // the song's own end (each repeat moves the clock's)
  const later = h.until(() => h.clock.t > endAt + 30, 600);
  assert.equal(find(later, 'songToHoldMusic'), undefined);
  assert.ok(h.show.loop?.purpose === 'stay');
});

test('Parlem or Back during a Spin whose exit started: the outgoing song comes back, ducked, and Repeats; no Hold music (U205)', () => {
  for (const cmd of ['hold', 'back'] as const) {
    const h = setup({ seed: 6 });
    startAndLand(h);
    const a = h.show.current;
    assert.ok(a);
    h.until(() => {
      const t = h.show.transition;
      return t != null && t.aExitStart != null && h.clock.t > t.aExitStart + 0.1 && t.T - h.clock.t > 1;
    }, 200);
    const out = cmd === 'hold' ? h.send('hold', { on: true }) : h.send('back');
    const cancel = get(out, 'cancelTransition');
    assert.equal(cancel.keepOutgoing, true, cmd);
    assert.ok(cancel.recueA, `${cmd}: A is re-cued`);
    assert.equal(find(out, 'songToHoldMusic'), undefined);
    assert.equal(find(out, 'holdMusic'), undefined);
    assert.equal(h.show.current?.songId, a.songId);
    assert.equal(h.show.hold?.ducked, true, `${cmd}: ducked`);
    assert.equal(h.show.hold?.reason, cmd === 'hold' ? 'cancel' : 'back');
    const endAt = a.endCtx;
    const later = h.until(() => h.clock.t > endAt + 30, 600);
    assert.equal(find(later, 'songToHoldMusic'), undefined, `${cmd}: never runs out`);
    assert.ok(h.show.loop?.purpose === 'stay', `${cmd}: it Repeats`);
  }
});

test("Parlem over a song with a long dead tail: it starts again before its audio dies and never hands over to Hold music (U205, Q8)", () => {
  const deadFor = 15; // a long silent tail, as YMCA's
  const h = setup({ seed: 6, env: { audibleEndSec: (id) => (analyses.get(id)?.source.durationSec ?? 0) - deadFor } });
  startAndLand(h);
  h.send('hold');
  const cur = h.show.current;
  assert.ok(cur);
  const analysis = analyses.get(cur.songId);
  assert.ok(analysis);
  const endAt = cur.endCtx;
  const out = h.until(() => h.clock.t > endAt + 60, 600);
  assert.equal(find(out, 'songToHoldMusic'), undefined);
  assert.equal(h.show.holdMusic, false);
  const loop = h.show.loop;
  assert.ok(loop && loop.purpose === 'stay');
  assert.equal(loop.seam.cutSec, analysis.source.durationSec - deadFor, 'cut where its audio dies');
  assert.equal(loop.seam.fromSec, 0, 'no first sound measured: from the file\'s start');
  const cue = out.find((e) => e.type === 'cue');
  assert.ok(cue?.type === 'cue' && Math.abs(cue.at - (endAt - deadFor / cur.rate)) < 0.05, 'the silence never plays');
});

test('the drum only ever shows songs still to play (and the last landing under the pointer), in the drum order: Next, Back, Hold, Aguanta and Suspense', () => {
  const cmds: (() => Command)[] = [
    () => makeCommand('next'), () => makeCommand('next'), () => makeCommand('next'), () => makeCommand('back'), () => makeCommand('hold'),
    () => makeCommand('hold', { on: true, duck: false }), () => makeCommand('hold', { on: false }), () => makeCommand('pause'),
    () => makeCommand('suspense'), () => makeCommand('suspense', { on: false }),
  ];
  for (let seed = 1; seed <= 8; seed++) {
    const rnd = seededRandom(2000 + seed);
    const h = setup({ seed, settings: { autoAdvance: false } });
    h.send('unlock');
    // The runtime's drum, as its effects build it (main.ts: drumReset, a Spin's removeId, Back's and a cancel's order).
    let drum: number[] = [];
    let seen = 0;
    // Back and a cancel only bring their card back: every other card stays, in its order (D237).
    const back = (ids: number[], insertId: number | null, where: string) => {
      const without = (list: number[]) => list.filter((id) => id !== insertId);
      assert.deepEqual(without(ids), without(drum), `${where}: the card comes back and nothing else moves`);
      if (insertId != null) assert.ok(ids.includes(insertId), `${where}: the card is back`);
      drum = [...ids];
    };
    const replay = (where: string) => {
      for (const e of h.log.slice(seen)) {
        if (e.type === 'drumReset') drum = [...e.ids];
        else if ((e.type === 'startTransition' || e.type === 'startSuspense') && e.drum.removeId != null) drum = drum.filter((id) => id !== e.drum.removeId);
        else if (e.type === 'cancelTransition') back(e.drum.ids, e.drum.insertId, where);
        else if (e.type === 'drumBack') back(e.ids, e.insertId, where);
      }
      seen = h.log.length;
    };
    for (let step = 0; step < 200; step++) {
      h.dispatch(cmds[Math.floor(rnd() * cmds.length)]());
      h.advance(rnd() * 8);
      const s = h.show;
      const where = `seed ${seed} step ${step} (${s.status}, position ${s.position})`;
      replay(where);
      const pending = s.queue.slice(s.position + 1);
      assert.deepEqual(drum, drumOrder(s.queue, s.drumSeed).filter((id) => drum.includes(id)), `${where}: the drum in drumOrder`);
      for (const id of pending) assert.ok(drum.includes(id), `${where}: pending song ${id} missing from the drum`);
      const allowed = new Set([...pending, ...(s.position >= 0 ? [s.queue[s.position]] : [])]);
      for (const id of drum) assert.ok(allowed.has(id), `${where}: song ${id} on the drum has already played`);
    }
  }
});

test('the safety net (D366): an unasked silence in a round brings the last landed song back from its hook, with an alert; off, only the alert', () => {
  for (const safetyNet of [true, false]) {
    const h = setup({ seed: 6, settings: { autoAdvance: false, safetyNet } });
    startAndLand(h);
    const last = h.show.queue[h.show.position];
    h.send('hold'); // Parlem over it, then its audio dies (the runtime's watchdog hears nothing)
    const out = h.show.silenceHeard();
    const replay = find(out, 'replaySong');
    assert.equal(replay?.songId, safetyNet ? last : undefined, `net ${safetyNet}`);
    assert.ok(!find(out, 'holdMusic') && !find(out, 'pausaMusic') && !find(out, 'introMusic'), 'never Pausa or other music');
    assert.equal(h.show.snapshot().musicAlert?.kind, 'silence');
    if (safetyNet) {
      assert.equal(h.show.current?.songId, last);
      assert.equal(h.show.hold?.ducked, true, 'still under Parlem');
    }
  }
  // Panic's silence is asked for: nothing comes back, no alert; Parlem on it keeps it (D366, the user).
  const p = setup({ seed: 6 });
  startAndLand(p);
  p.send('panic');
  assert.ok(!find(p.show.silenceHeard(), 'replaySong'));
  p.send('hold', { on: true });
  assert.ok(!find(p.show.silenceHeard(), 'replaySong'), 'Parlem on Panic\'s silence: still silence');
  assert.equal(p.show.snapshot().musicAlert ?? null, null);
  // The setting is journaled, as the others.
  const s = setup({ seed: 6 });
  s.send('unlock');
  const changed = s.send('setGame', { safetyNet: false });
  assert.ok(changed.some((e) => e.type === 'journal' && e.entry.kind === 'settings.changed' && e.entry.settings.safetyNet === false));
});

test('the safety net in the Descans restarts its set (D228 pick kept), and at the doors their break playlist (D366)', () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  h.show.startInterval();
  h.advance(0.05);
  h.send('intervalSet', { set: 'pausa' });
  const again = h.show.silenceHeard();
  assert.equal(find(again, 'intervalMusic')?.set, 'pausa', 'the set the presenters picked');
  assert.equal(h.show.snapshot().musicAlert?.kind, 'silence');
  const off = setup({ seed: 4, shuffled: false, settings: { safetyNet: false } });
  off.send('unlock');
  assert.equal(find(off.show.silenceHeard(), 'intervalMusic'), undefined, 'off: nothing');
  const doors = setup({ seed: 4, shuffled: false });
  doors.send('unlock');
  const restart = find(doors.show.silenceHeard(), 'intervalMusic');
  assert.deepEqual([restart?.set, restart?.doors], ['breaks', true]);
});
