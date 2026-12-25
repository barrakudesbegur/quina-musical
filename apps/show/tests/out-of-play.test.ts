// Out of play (F73, protocol/out-of-play.ts): no round is in play at the doors, in a Break, at a round's intro before its
// Shuffle (F56's way back to the Break included) and after the night; a round is in play from its Shuffle until the Game
// leaves its Celebration. The helpers read it from the state, and work it out for an engine that sends none. Every scene
// on the engine, the way a night goes through them, and the pure rules (the round after, the Break's length).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HAS_DATA, NO_CARD, dataTest } from './support/data.ts';
import {
  breakSecAfter,
  checkCommand,
  checkGamePlan,
  comingRound,
  outOfPlayOf,
  replayJournal,
  roundInPlay,
  roundOnScreen,
  type GamePlan,
  type JournalEntry,
  type OutOfPlay,
  type OutOfPlayFields,
  type RoundKind,
} from '@quina/protocol';
import { FLOW, PACE } from '../engine/src/config.ts';
import { cardSongIds, type Card } from '../engine/src/game/cards.ts';
import type { Effect, Env } from '../engine/src/show/show.ts';
import { seededRandom as seededRandomFrom } from '../engine/src/rng.ts';
import { setup, songs, allCards, type Harness } from './support/harness.ts';
import { gameRound } from '../../admin/logic/game-round.ts';

const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);

/** A normal card whose songs all play, and a Queue that completes its top row at song 4 and the card at song 14. */
const catalog = new Set(songs.map((s) => s.id));
const card: Card | undefined = allCards.find((c) => c.type === 'normal' && c.id <= 200 && cardSongIds(c).flat().every((id) => catalog.has(id))) ?? (HAS_DATA ? undefined : NO_CARD);
assert.ok(card);
const rows = cardSongIds(card);
const onCard = new Set(rows.flat());
const fillers = songs.map((s) => s.id).filter((id) => !onCard.has(id));
const QUEUE = [...rows[0], fillers[0], fillers[1], ...rows[1], ...rows[2], ...fillers.slice(2)];

/** A night of `kinds`, a Throw of 10 minutes after round 2 when there is one. */
function planOf(kinds: RoundKind[]): GamePlan {
  const checked = checkGamePlan({
    v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [],
    rounds: kinds.map((kind, i) => ({ number: i + 1, kind, line: [], bingo: [] })),
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3, ...(kinds.length > 2 ? { throws: [{ afterRound: 2, minutes: 10 }] } : {}) },
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
  return checked.plan;
}
const NIGHT = planOf(['normal', 'desgraciat', 'normal']);

/** The doors of a night on QUEUE, with `plan` (none: a dev run) and the runtime's `env` hooks. */
function doors(plan: GamePlan | null = NIGHT, env: Partial<Env> = {}): Harness {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: false }, shuffled: false, env });
  if (plan) h.show.setPlan(plan);
  h.send('unlock');
  return h;
}

function land(h: Harness, count: number) {
  for (let i = 0; i < count; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
}

/** From the doors to round 1's Bingo Celebration, through its intro, Shuffle, Line and Line Celebration; `seen` gets each
 * moment's state. */
function toBingo(h: Harness, seen: (name: string, s: OutOfPlayFields) => void = () => {}) {
  h.send('roundIntro');
  seen('round 1 intro', h.show.snapshot());
  h.send('newRound');
  seen('round 1 Shuffle', h.show.snapshot());
  h.advance(FLOW.shuffleSec + 0.1);
  land(h, 4);
  seen('play', h.show.snapshot());
  h.send('claim', { cardId: card!.id });
  seen('check', h.show.snapshot());
  h.pressCue();
  assert.equal(h.show.celebration?.kind, 'line');
  seen('Line Celebration', h.show.snapshot());
  h.send('next');
  h.until(() => h.show.status === 'playing');
  land(h, 9);
  h.send('claim', { cardId: card!.id });
  h.pressCue();
  assert.equal(h.show.celebration?.kind, 'bingo');
  seen('Bingo Celebration', h.show.snapshot());
}

/**
 * Out of play as the engine sends it (`state.outOfPlay`), and as the helpers read it: the state's own field, and what an
 * engine that sends none works out from the scene, the intro and the Break: the same.
 */
function expectOutOfPlay(name: string, state: OutOfPlayFields, plan: GamePlan | null, expected: OutOfPlay | null) {
  assert.deepEqual(state.outOfPlay, expected, `${name}: the engine's`);
  const { outOfPlay: _sent, ...older } = state;
  assert.deepEqual(outOfPlayOf(older, plan), expected, `${name}: worked out without the state's field`);
  assert.deepEqual(outOfPlayOf({ ...older, outOfPlay: expected }, plan), expected, `${name}: the state's own field`);
  assert.equal(roundInPlay(older, plan), expected === null, `${name}: in play`);
}

dataTest('a night through every scene: out of play at the doors, at an intro, in a Break, after; in play from the Shuffle through the Celebration', () => {
  const h = doors();
  const r1 = comingRound(NIGHT, 1);
  const r2 = comingRound(NIGHT, 2);
  assert.deepEqual(r2, { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  expectOutOfPlay('the doors', h.show.snapshot(), NIGHT, { previous: null, next: r1 });
  assert.equal(roundOnScreen(h.show.snapshot(), NIGHT), null, 'the doors name no round («Quina Musical»)');

  toBingo(h, (name, s) => {
    if (name === 'round 1 intro') {
      expectOutOfPlay(name, s, NIGHT, { previous: null, next: r1 });
      assert.deepEqual(roundOnScreen(s, NIGHT), { number: 1, kind: 'normal' });
    } else {
      expectOutOfPlay(name, s, NIGHT, null);
      assert.deepEqual(roundOnScreen(s, NIGHT), { number: 1, kind: 'normal' }, `${name}: the round in play`);
    }
  });

  // The Break after round 1: the round before is 1, the round after the plan's 2 (the Desgraciat, on the especial card).
  h.send('interval');
  const brk = h.show.snapshot();
  expectOutOfPlay('the Break', brk, NIGHT, { previous: 1, next: r2 });
  assert.equal(brk.round.number, 1, "the state's round is still the last one started");
  assert.equal(brk.interval?.nextRound, r2?.number);
  assert.deepEqual(roundOnScreen(brk, NIGHT), { number: 2, kind: 'desgraciat' }, 'the Break names the round after (F51, F67)');

  // Its intro, out of the Break: still out of play, naming the introduced round.
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  const intro = h.show.snapshot();
  expectOutOfPlay('the intro out of a Break', intro, NIGHT, { previous: 1, next: r2 });
  assert.equal(intro.intro?.afterBreak, true);
  assert.deepEqual(roundOnScreen(intro, NIGHT), { number: 2, kind: 'desgraciat' });

  // F56: Enrere at the intro, back to the Break: the same Break, out of play.
  assert.deepEqual(rejected(h.send('back')), []);
  expectOutOfPlay("F56's way back", h.show.snapshot(), NIGHT, { previous: 1, next: r2 });

  // The intro again, then its Shuffle: round 2 in play.
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  h.send('newRound');
  const shuffled = h.show.snapshot();
  expectOutOfPlay("round 2's Shuffle", shuffled, NIGHT, null);
  assert.deepEqual(roundOnScreen(shuffled, NIGHT), { number: 2, kind: 'desgraciat' });

  // After the night, ended by hand mid-way: no round after it, though the plan has a round 3 (Admin read «Propera quina ·
  // Quina 3» after the night, the 0.1.8 verify); the cards count for none.
  h.send('endGame');
  const after = h.show.snapshot();
  expectOutOfPlay('after, ended early', after, NIGHT, { previous: 2, next: null });
  assert.equal(roundOnScreen(after, NIGHT), null, 'the end names no round (D365)');
  assert.deepEqual(gameRound(after, NIGHT), { coming: true, round: null }, "Admin's «Estat del show» names no round to come");
  assert.equal(after.cards.validCount, 0);
  // An `endGame` by mistake is undone by round 3's intro, which is then the round after.
  assert.deepEqual(rejected(h.send('roundIntro', { number: 3, kind: 'normal' })), []);
  expectOutOfPlay("round 3's intro after the night", h.show.snapshot(), NIGHT, { previous: 2, next: comingRound(NIGHT, 3) });
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record(), 'nothing new journaled: the record is the replay');
});

/** The state's values that only a round in play has (F73), and the cards counted. */
function playFields(s: ReturnType<Harness['show']['snapshot']>) {
  return {
    heat: s.heat,
    phase: s.phase,
    future: s.future ?? null,
    standing: s.standing ?? null,
    finale: s.finale,
    possibleWinners: s.possibleWinners,
    validCount: s.cards.validCount,
    climbingTo: s.cards.climbingTo,
    phaseSource: s.cards.phaseSource,
    ended: s.round.ended ?? false,
  };
}
const NONE = { heat: null, phase: 'early', future: null, standing: null, finale: null, possibleWinners: { line: [], bingo: [] }, phaseSource: 'none' };
const normalIn200 = allCards.filter((c) => c.type === 'normal' && c.id <= 200).length;

dataTest('the F73 walk: out of play nothing of the ended round shows, the cards count for the round after; a won Celebration is still in play, ended', () => {
  const h = doors();
  const at = (name: string) => ({ name, s: h.show.snapshot() });
  // The doors: round 1 comes, on the normal card.
  let m = at('the doors');
  assert.deepEqual(playFields(m.s), { ...NONE, validCount: normalIn200, climbingTo: 'line', ended: false }, m.name);
  h.send('roundIntro');
  m = at('round 1 intro');
  assert.deepEqual(playFields(m.s), { ...NONE, validCount: normalIn200, climbingTo: 'line', ended: false }, m.name);
  assert.equal(m.s.outOfPlay?.next?.number, m.s.intro?.round, 'the intro is the round after');
  // The Shuffle: in play, the round's own Phase and Futur.
  h.send('newRound');
  m = at('round 1 Shuffle');
  assert.equal(m.s.outOfPlay, null);
  assert.deepEqual([m.s.cards.validCount, m.s.cards.climbingTo, m.s.cards.phaseSource], [h.show.phaseModel.valid.length, 'line', 'cards']);
  assert.ok(m.s.heat != null && m.s.future != null, `${m.name}: its Heat and Futur`);
  h.advance(FLOW.shuffleSec + 0.1);
  land(h, 4);
  h.send('claim', { cardId: card!.id });
  h.pressCue();
  h.send('next');
  h.until(() => h.show.status === 'playing');
  land(h, 9);
  h.send('claim', { cardId: card!.id });
  h.pressCue();
  // Its Bingo's Celebration: still in play (its Winners, a late Tie, the stage's look), but ended: no Futur.
  m = at('the Bingo Celebration');
  assert.deepEqual([m.s.scene, m.s.outOfPlay, m.s.round.ended, m.s.future], ['celebration', null, true, null]);
  assert.ok(m.s.heat != null && m.s.possibleWinners.bingo.some((w) => w.cardId === card!.id), `${m.name}: its Heat and its winner stay`);
  const tie = h.send('claim', { cardId: card!.id + 1, kind: 'bingo' });
  assert.deepEqual([rejected(tie), h.show.scene], [[], 'check'], 'a late Tie is still taken');
  h.checkAll();
  h.until(() => h.show.scene !== 'check', 30);
  assert.equal(h.show.scene, 'celebration', 'its fail over, the Celebration comes back');
  // The Break: nothing of round 1; the round after is the Desgraciat, on the especial card, none of which are sold yet.
  h.send('interval');
  m = at('the Break');
  assert.deepEqual(playFields(m.s), { ...NONE, validCount: 0, climbingTo: 'standing', ended: true }, m.name);
  assert.equal(m.s.outOfPlay?.next?.number, m.s.interval?.nextRound, 'the pin: the Break\'s round after');
  assert.equal(m.s.next, null);
  const answer = h.send('getUpcoming').flatMap((e) => (e.type === 'emit' && e.message.type === 'upcoming' ? [e.message] : []));
  assert.deepEqual(answer.map((a) => [a.round, a.songs.length]), [[1, 0]], "the songs to come: none of round 1 (the consoles key the answer by the state's round)");
  // Especial cards sold in the Break count for it at once; round 1's Phase is left as it ended.
  const ended = h.show.phaseModel.valid.length;
  h.send('addCardsInPlay', { ranges: '400-450' });
  const especial = allCards.filter((c) => c.type === 'especial' && c.id >= 400 && c.id <= 450).length;
  assert.ok(especial > 0);
  assert.equal(h.show.snapshot().cards.validCount, especial, 'the cards sold count for the round after');
  assert.equal(h.show.phaseModel.valid.length, ended, "the ended round's Phase isn't rebuilt");
  // Its intro, F56's way back to the Break, the intro again: out of play throughout.
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  m = at('round 2 intro');
  assert.deepEqual(playFields(m.s), { ...NONE, validCount: especial, climbingTo: 'standing', ended: true }, m.name);
  assert.equal(m.s.outOfPlay?.next?.number, m.s.intro?.round, 'the pin: the intro\'s round');
  h.send('back');
  m = at("F56's way back");
  assert.deepEqual([m.s.scene, m.s.outOfPlay?.next?.number, m.s.interval?.nextRound], ['interval', 2, 2]);
  assert.deepEqual(playFields(m.s), { ...NONE, validCount: especial, climbingTo: 'standing', ended: true }, m.name);
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  // Its Shuffle: round 2 in play, on the especial cards just sold.
  h.send('newRound');
  m = at('round 2 Shuffle');
  assert.deepEqual([m.s.outOfPlay, m.s.round.number, m.s.round.ended, m.s.cards.validCount, m.s.cards.climbingTo], [null, 2, undefined, especial, 'standing']);
  assert.ok(m.s.standing != null, 'the Desgraciat round counts its cards standing');
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record(), 'nothing new journaled');
});

dataTest("an intro straight from a Bingo's Celebration is out of play; the night's last round's end has no round after it", () => {
  const h = doors();
  toBingo(h);
  assert.deepEqual(rejected(h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 })), []);
  const intro = h.show.snapshot();
  assert.equal(intro.intro?.afterBreak, false);
  expectOutOfPlay('the intro from a Celebration', intro, NIGHT, { previous: 1, next: comingRound(NIGHT, 2) });

  const last = planOf(['normal']);
  const one = doors(last);
  toBingo(one);
  assert.equal(one.show.snapshot().lastRound, true);
  expectOutOfPlay("the last round's Celebration", one.show.snapshot(), last, null);
  one.send('endGame');
  expectOutOfPlay('after the night', one.show.snapshot(), last, { previous: 1, next: null });
});

dataTest('without a plan (a dev run) the round after is the next number, a normal round on the normal card, side 1', () => {
  const h = doors(null);
  expectOutOfPlay('the doors', h.show.snapshot(), null, { previous: null, next: { number: 1, kind: 'normal', cardType: 'normal', side: 1 } });
  toBingo(h);
  h.send('interval');
  expectOutOfPlay('the Break', h.show.snapshot(), null, { previous: 1, next: { number: 2, kind: 'normal', cardType: 'normal', side: 1 } });
  assert.deepEqual(roundOnScreen(h.show.snapshot(), null), { number: 2, kind: 'normal' });
});

dataTest("an older engine's journal that drew round 1 at boot: at round 1's intro there is no round before", () => {
  const h = doors();
  // An engine from before R1-Q1 drew round 1's Queue as the page started, before its intro.
  h.show.startRound(1, 'normal', 'normal', 1);
  h.log.push(...h.show.flush());
  h.send('roundIntro');
  const intro = h.show.snapshot();
  assert.equal(intro.round.number, 1);
  assert.ok(intro.queue.length > 0, 'its Queue exists already');
  expectOutOfPlay('round 1 intro', intro, NIGHT, { previous: null, next: comingRound(NIGHT, 1) });
  // A restart from that journal comes back to the same reading.
  const r = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', restore: replayJournal(journalOf(h.log)), startSec: 0.5 });
  r.show.setPlan(NIGHT);
  expectOutOfPlay('round 1 intro, restarted', r.show.snapshot(), NIGHT, { previous: null, next: comingRound(NIGHT, 1) });
});

test('the round after comes from the plan, null past its last round; the Break after a round is its Throw, else the Interval', () => {
  const plan = planOf(['normal', 'desgraciat', 'normal']);
  assert.deepEqual(comingRound(plan, 1), { number: 1, kind: 'normal', cardType: 'normal', side: 1 });
  assert.deepEqual(comingRound(plan, 2), { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  assert.equal(comingRound(plan, 4), null, 'none after the night');
  assert.deepEqual(comingRound(null, 7), { number: 7, kind: 'normal', cardType: 'normal', side: 1 });
  assert.equal(breakSecAfter(plan, 1, 99), 3 * 60, 'the planned Interval');
  assert.equal(breakSecAfter(plan, 2, 99), 10 * 60, 'a Throw planned there is its length');
  assert.equal(breakSecAfter(null, 2, 99), 99, 'no plan: the fallback');
});

dataTest("no work on a finished Queue: from a Bingo's Celebration to the next Shuffle, no hook picked, no draw of the Game's random stream, nothing decoded", () => {
  let draws = 0;
  const random = seededRandomFrom(3);
  // The song after the Bingo is still decoding as the round ends (on the night its decode waits past the landing).
  const after = QUEUE[14];
  let decoding = true;
  const h = setup({
    seed: 3, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: false }, shuffled: false,
    decoded: (id) => !(decoding && id === after), env: { random: () => (draws++, random()) },
  });
  h.show.setPlan(NIGHT);
  h.send('unlock');
  toBingo(h);
  assert.equal(h.show.queue[h.show.position + 1], after);
  const from = h.log.length;
  const drawn = draws;
  decoding = false;
  h.advance(20);
  h.send('interval');
  h.advance(60);
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  h.advance(10);
  const between = h.log.slice(from);
  assert.deepEqual(between.filter((e) => e.type === 'prefetch' || e.type === 'prepareBlend').map((e) => e.type), [], 'nothing decoded or rendered for songs that never come');
  assert.equal(draws, drawn, 'no draw: the next Shuffle reads the stream where the round left it');
  assert.equal(h.show.nextHook, null, 'no hook picked for a song that never plays');
  // A restart in the Break decodes none of the ended round's songs either.
  h.send('back');
  assert.equal(h.show.scene, 'interval');
  const r = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', restore: replayJournal(journalOf(h.log)), startSec: 0.5 });
  assert.deepEqual(r.log.filter((e) => e.type === 'prefetch'), [], 'a restart in a Break');
  // The next round's Shuffle decodes its own songs.
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  assert.ok(h.send('newRound').some((e) => e.type === 'prefetch'));
});

dataTest("a late Claim pressed just before a Bingo's Celebration flows into the Break keeps the Game out of the Break until its Check is done", () => {
  const h = doors();
  toBingo(h);
  h.advance(60 - 0.1);
  assert.equal(h.show.scene, 'celebration');
  assert.deepEqual(rejected(h.send('claim', { cardId: card!.id + 1, kind: 'bingo' })), []);
  h.advance(1);
  assert.equal(h.show.scene, 'check', 'its Check, not the Break');
  h.checkAll();
  h.until(() => h.show.scene !== 'check', 30);
  assert.equal(h.show.scene, 'celebration', 'its fail over, the Celebration comes back');
  h.advance(60 + 5);
  assert.equal(h.show.scene, 'celebration');
  h.send('interval');
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
});

// ---- the Pace across rounds (Q35): «Auto» plays the default at every round; a Pace picked by hand stays until changed.
const paceOf = (h: Harness) => ({ sec: h.show.snapshot().pace.sec, auto: h.show.snapshot().pace.auto });

dataTest('a Pace picked in a Break is the one the next round starts with, and it stays through that round, no more (Q35, D681)', () => {
  const h = doors();
  assert.deepEqual(paceOf(h), { sec: PACE.defaultSec, auto: true }, 'the doors: Auto, the default');
  toBingo(h);
  assert.deepEqual(paceOf(h), { sec: PACE.defaultSec, auto: true }, 'round 1 played in Auto');
  h.send('interval');
  h.send('setPace', { pace: 22 });
  assert.deepEqual(paceOf(h), { sec: 22, auto: false }, 'picked by hand in the Break');
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  h.send('newRound');
  assert.deepEqual(paceOf(h), { sec: 22, auto: false }, "round 2's Shuffle keeps it");
  assert.equal(h.show.snapshot().pace.nudge, 1, 'never bent by the Drift');
  // A restart keeps it (the journal's settings).
  const r = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', restore: replayJournal(journalOf(h.log)), startSec: 0.5 });
  assert.deepEqual(paceOf(r), { sec: 22, auto: false }, 'a restart');
  // The next round's intro brings «Auto» back by itself: the default again.
  h.send('endGame');
  h.send('roundIntro', { number: 3, kind: 'normal' });
  assert.deepEqual(paceOf(h), { sec: PACE.defaultSec, auto: true }, "round 3's intro");
  h.send('newRound');
  h.send('setPace', { pace: 22 });
  h.send('setPace', { auto: true });
  assert.deepEqual(paceOf(h), { sec: PACE.defaultSec, auto: true });
  h.send('setPace', { auto: false });
  assert.deepEqual(paceOf(h), { sec: PACE.defaultSec, auto: false }, "Auto off alone keeps Auto's Pace, by hand");
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
});

dataTest("«Auto» picked during a round counts the rest of it at Auto's own Pace: no Drift then, so Auto never slows to chase the hand Pace's target (the combined verify, 4 Dec)", () => {
  const h = doors();
  h.send('setPace', { pace: PACE.defaultSec + 4 }); // «Tranquil», picked before the round (Q35: its Shuffle keeps it)
  h.send('roundIntro');
  h.send('newRound');
  const handTarget = h.show.round.targetEndMs;
  h.advance(FLOW.shuffleSec + 0.1);
  land(h, 1);
  h.send('setPace', { auto: true });
  assert.deepEqual(paceOf(h), { sec: PACE.defaultSec, auto: true });
  const { roundEndMs, roundDriftSec } = h.show.schedule();
  assert.ok((roundEndMs - handTarget) / 1000 < -30, `against the hand Pace's target Auto would run ${((roundEndMs - handTarget) / 1000).toFixed(0)} s early`);
  assert.ok(Math.abs(roundDriftSec) < 1, `no Drift once Auto is picked (${roundDriftSec.toFixed(1)} s)`);
  assert.equal(h.show.nudge, 1, 'Auto plays its own Pace: no «Anem avançats», no slower songs');
  // Journaled with the change: a replay (a resumed round) has the new target.
  const target = h.show.round.targetEndMs;
  assert.equal(replayJournal(journalOf(h.log)).round?.targetEndMs, target);
  // «Auto» again while in Auto changes nothing: a Drift under Auto stays one.
  h.advance(30);
  h.send('setPace', { auto: true });
  assert.equal(h.show.round.targetEndMs, target);
  // A Pace by hand keeps the target; back to «Auto», it counts from then again.
  h.send('setPace', { pace: PACE.defaultSec + 4 });
  assert.equal(h.show.round.targetEndMs, target);
  h.send('setPace', { auto: true });
  assert.ok(Math.abs(h.show.schedule().roundDriftSec) < 1);
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
});

dataTest("«Auto» picked out of play (the Break, the doors) leaves the round's target to its Shuffle", () => {
  const h = doors();
  h.send('setPace', { pace: PACE.defaultSec + 4 });
  h.send('setPace', { auto: true });
  assert.ok(!journalOf(h.log).some((e) => e.kind === 'settings.changed' && e.targetEndMs != null), 'no target set at the doors');
});

dataTest('a Pace picked at the doors is the one round 1 starts with; with none, round 1 plays Auto (Q35)', () => {
  const picked = doors();
  picked.send('setPace', { delta: 4 });
  picked.send('roundIntro');
  picked.send('newRound');
  assert.deepEqual(paceOf(picked), { sec: PACE.defaultSec + 4, auto: false });
  const none = doors();
  none.send('roundIntro');
  none.send('newRound');
  assert.deepEqual(paceOf(none), { sec: PACE.defaultSec, auto: true });
  // «Auto» takes no Pace with it: one way to say each.
  const auto = (fields: Record<string, unknown>) => checkCommand({ v: 1, type: 'cmd', cmd: 'setPace', reqId: 'r', ...fields });
  assert.equal(auto({ auto: true }).ok, true);
  assert.equal(auto({ auto: true, pace: 18 }).ok, false);
  assert.equal(auto({ auto: true, delta: 1 }).ok, false);
  assert.equal(auto({ auto: false, pace: 18 }).ok, true);
});

// ---- the resume code (Q36): only while a round is in play; out of play the round it would name is over.
dataTest('no resume code out of play: none at the doors, in a Break, at an intro or after the night; one from each Shuffle (Q36)', () => {
  // A drawn Queue (the fixed test Queue has no code).
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false }, shuffled: false });
  h.show.setPlan(NIGHT);
  h.send('unlock');
  const code = () => h.show.snapshot().resume?.text ?? null;
  assert.equal(code(), null, 'the doors');
  h.send('roundIntro');
  assert.equal(code(), null, "round 1's intro");
  h.send('newRound');
  assert.match(code() ?? '', /^Q1N-[0-9A-Z]{7}--1/, "round 1's Shuffle: its code, no song counted yet");
  h.advance(FLOW.shuffleSec + 0.1);
  land(h, 3);
  assert.match(code() ?? '', /^Q1N-[0-9A-Z]{7}-2-S\d+/, 'in play');
  // Its Bingo, won by hand (a Review): the Celebration is still in play, so the code stays.
  h.send('claim', { cardId: card!.id, kind: 'bingo' });
  const claimId = h.show.claims.at(-1)?.claimId ?? '';
  h.send('checkReview', { claimId });
  h.send('reviewEnd', { claimId, outcome: 'win' });
  assert.equal(h.show.scene, 'celebration');
  assert.match(code() ?? '', /^Q1N-/, "the Bingo's Celebration");
  h.send('interval');
  assert.equal(code(), null, 'the Break: round 1 is over');
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  assert.equal(code(), null, 'the intro out of the Break');
  h.send('back');
  assert.equal(h.show.scene, 'interval');
  assert.equal(code(), null, "F56's way back to the Break");
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  h.send('newRound');
  assert.match(code() ?? '', /^Q2D-/, "round 2's Shuffle: its own code");
  h.send('endGame');
  assert.equal(code(), null, 'after the night');
});
