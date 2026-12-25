// The pulse of the song heard (`state.beat`, plan/beat.ts): the grid a deck plays, the rule that keeps the published
// value still unless it changed materially (it goes out to every phone), and which song the show says the room hears.
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { dataTest } from './support/data.ts';
import type { BeatInfo, EventOf, ShowEvent, ShowEventType } from '@quina/protocol';
import { BEAT, HOLD } from '../engine/src/config.ts';
import { NO_BEAT, loopBeat, beatInfo, deckBeat, localBpm, nextBeat, phaseOffMs, playsSame, sameGrid, samePhrase, type BeatPublication, type BeatSource } from '../engine/src/plan/beat.ts';
import type { Analysis } from '../engine/src/analysis.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { loopGrid } from '../engine/src/interval/plan.ts';
import { setup, analyses, allCards, songs, type Harness } from './support/harness.ts';

// ---------------------------------------------------------------------------------- the pure module
/** A steady song: a downbeat every 2 s (4 beats a bar: 120 bpm) for 60 bars. */
const steady = { downbeats: Array.from({ length: 60 }, (_, k) => k * 2), tempo: { bpm: 119, beatsPerBar: 4, barSecMedian: 2 }, source: { durationSec: 120 } } as unknown as Analysis;
const withDownbeats = (downbeats: number[], beatsPerBar = 4) => ({ ...steady, downbeats, tempo: { ...steady.tempo, beatsPerBar } }) as Analysis;
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

nodeTest('the local tempo: the median of the next bars, robust to one odd bar; the analysis tempo with no bar after', () => {
  assert.equal(localBpm(steady, 10), 120);
  // One bar 0.5 s long among 2 s ones (a misplaced downbeat) doesn't move the median.
  const odd = withDownbeats([0, 2, 4, 4.5, 6.5, 8.5, 10.5, 12.5, 14.5, 16.5, 18.5]);
  assert.equal(localBpm(odd, 0), 120);
  // Faster from bar 20 on (1.5 s bars = 160 bpm): the anchor's own bars count, not the song's average.
  const faster = withDownbeats(Array.from({ length: 40 }, (_, k) => (k <= 20 ? k * 2 : 40 + (k - 20) * 1.5)));
  assert.equal(localBpm(faster, 5), 120);
  assert.equal(localBpm(faster, 20), 160);
  assert.ok(near(localBpm(faster, 18), 160), 'the median of 2, 2, 1.5 × 6');
  assert.equal(localBpm(steady, 58), 120, 'near the end, the bars left');
  assert.equal(localBpm(steady, 59), 119, 'the last downbeat: the analysis tempo');
  assert.equal(localBpm(withDownbeats([0, 2, 4], 3), 0), 90, 'three beats a bar');
});

nodeTest('the grid a deck plays: the latest downbeat at or before now, its tempo times the rate', () => {
  // Bar 10 (20 s) sounded at context 100.
  const deck = { startCtx: 100, offset: 20 };
  assert.deepEqual(deckBeat(steady, deck, 10, 103.9), { bpm: 120, beatsPerBar: 4, downbeatAt: 102, phraseBar: 1 });
  assert.deepEqual(deckBeat(steady, deck, 10, 104), { bpm: 120, beatsPerBar: 4, downbeatAt: 104, phraseBar: 2 }, 'on a downbeat: that one');
  // At rate 1.04 the song's 2 s bars last 2/1.04 s on the clock.
  const fast = deckBeat(steady, { ...deck, rate: 1.04 }, 10, 103.9);
  assert.ok(fast && near(fast.bpm, 124.8) && near(fast.downbeatAt, 100 + 4 / 1.04), 'at 24.06 s: the downbeat at 24 s');
  assert.equal(deckBeat(withDownbeats([]), deck, null, 103), null, 'no grid');
});

nodeTest('before its landing a deck is anchored on the landing downbeat, ahead of now; any other anchor ahead goes back whole bars', () => {
  // A Spin: B's hook (bar 10, 20 s) lands at context 100; B starts at 99.4 from 19.4 s.
  const landing = { startCtx: 99.4, offset: 19.4 };
  for (const now of [95, 99.4, 99.9]) assert.deepEqual(deckBeat(steady, landing, 10, now), { bpm: 120, beatsPerBar: 4, downbeatAt: 100, phraseBar: 0 });
  assert.deepEqual(deckBeat(steady, landing, 10, 101), { bpm: 120, beatsPerBar: 4, downbeatAt: 100, phraseBar: 0 }, 'landed: its own downbeat');
  // A re-cue 0.35 s ahead (a Repeat's seam, a recue): bar 40 (80 s) plays at 200.35. Its anchor is that downbeat, one bar back.
  const recue = deckBeat(steady, { startCtx: 200.35, offset: 80 }, 10, 200);
  assert.ok(recue && near(recue.downbeatAt, 198.35));
  // A re-cue onto the landed downbeat itself: it is not a landing.
  const again = deckBeat(steady, { startCtx: 200.35, offset: 20 }, 10, 200);
  assert.ok(again && near(again.downbeatAt, 198.35));
  // A Pausa resume 0.1 s ahead, from 81.3 s: the downbeat at 80 s maps to 198.8, before now.
  const resume = deckBeat(steady, { startCtx: 200.1, offset: 81.3 }, 10, 200);
  assert.ok(resume && near(resume.downbeatAt, 198.8));
});

nodeTest('the state carries whole epoch ms and bpm to a thousandth', () => {
  assert.deepEqual(beatInfo({ bpm: 128.00049, beatsPerBar: 4, downbeatAt: 12.3456789 }, (t) => 1_700_000_000_000 + t * 1000), { bpm: 128, beatsPerBar: 4, downbeatAtMs: 1_700_000_012_346 });
});

const grid = (downbeatAtMs: number, bpm = 120, beatsPerBar = 4): BeatInfo => ({ bpm, beatsPerBar, downbeatAtMs });

nodeTest('the same grid: same metre, bpm within the tolerance, the downbeat on the grid modulo a bar', () => {
  const a = grid(10_000); // a 2000 ms bar
  assert.equal(phaseOffMs(a, 16_000), 0, 'three bars later');
  assert.equal(phaseOffMs(a, 4_000), 0, 'three bars before');
  assert.equal(phaseOffMs(a, 16_020), 20);
  assert.equal(phaseOffMs(a, 15_990), 10, 'early counts too');
  assert.ok(sameGrid(a, grid(16_000 + BEAT.driftMs)));
  assert.ok(!sameGrid(a, grid(16_000 + BEAT.driftMs + 1)));
  assert.ok(!sameGrid(a, grid(17_000)), 'half a bar off');
  assert.ok(sameGrid(a, grid(16_000, 120 * (1 + BEAT.bpmTolerance * 0.9))));
  assert.ok(!sameGrid(a, grid(16_000, 120 * (1 + BEAT.bpmTolerance * 1.5))));
  assert.ok(!sameGrid(a, grid(16_000, 120, 3)), 'another metre');
  // Phones show a value that waits for its downbeat differently from one that moves already.
  assert.ok(playsSame(a, grid(16_000), 20_000));
  assert.ok(!playsSame(grid(22_000), grid(16_000), 20_000), 'one waits for 22 000, the other moves');
  assert.ok(!playsSame(grid(22_000), grid(24_000), 20_000), 'both wait, for different downbeats');
  assert.ok(playsSame(grid(22_000), grid(22_010), 20_000));
});

const deckA: BeatSource = { songId: 1, startCtx: 100, offset: 20, rate: 1 };
const send = (info: BeatInfo, source: BeatSource, sentAtMs: number): BeatPublication => ({ info, source, sentAtMs });

nodeTest('publishing: null and back at once; the same deck re-anchors only past the drift, at most once per minReanchorSec', () => {
  const first = nextBeat(NO_BEAT, { info: grid(10_000), source: deckA }, 10_100);
  assert.deepEqual(first, send(grid(10_000), deckA, 10_100));
  assert.equal(nextBeat(NO_BEAT, null, 10_000), NO_BEAT, 'nothing heard, nothing published: unchanged');
  assert.deepEqual(nextBeat(first, null, 11_000), { info: null, source: null, sentAtMs: 11_000 });
  // The same deck, its downbeats a little off the published grid: kept (the very same value).
  const later = 10_100 + BEAT.minReanchorSec * 1000;
  assert.equal(nextBeat(first, { info: grid(30_000 + BEAT.driftMs), source: deckA }, later), first);
  // Past the drift: re-anchored, but not sooner than minReanchorSec after the last value went out.
  const drifted = { info: grid(30_040, 119.8), source: deckA };
  assert.equal(nextBeat(first, drifted, later - 1), first);
  assert.deepEqual(nextBeat(first, drifted, later), send(drifted.info, deckA, later));
});

nodeTest("publishing: a new deck goes out at once unless phones would show it the same; a landing's anchor stays until it passes", () => {
  const published = send(grid(10_000), deckA, 10_000);
  // A loop's re-cue: another clock, the same grid. The value stays; only its source moves on (no re-send).
  const recued: BeatSource = { ...deckA, startCtx: 140, offset: 60 };
  const kept = nextBeat(published, { info: grid(40_000), source: recued }, 40_100);
  assert.equal(kept.info, published.info);
  assert.deepEqual(kept.source, recued);
  assert.equal(kept.sentAtMs, 10_000);
  // Another song, or a clock that moved the grid: at once, even right after the last value (no rate limit).
  const deckB: BeatSource = { songId: 2, startCtx: 120, offset: 30, rate: 1 };
  assert.deepEqual(nextBeat(published, { info: grid(10_900, 98), source: deckB }, 10_001), send(grid(10_900, 98), deckB, 10_001));
  assert.deepEqual(nextBeat(published, { info: grid(40_500), source: recued }, 40_600), send(grid(40_500), recued, 40_600));
  // B's landing at 50 000 published from A's exit start: its own deck keeps it until the landing passes, whatever its
  // anchor says meanwhile; after it, the drift rule.
  const landing = send(grid(50_000, 98), deckB, 47_000);
  assert.equal(nextBeat(landing, { info: grid(49_000, 98), source: deckB }, 52_000 - 2_001), landing);
  assert.equal(nextBeat(landing, { info: grid(50_000, 98), source: deckB }, 50_000), landing);
  // A cancelled Spin back to A, whose grid happens to match B's: A moves now, the landing would wait. Sent.
  const backToA = nextBeat(landing, { info: grid(42_000, 98), source: deckA }, 48_000);
  assert.deepEqual(backToA, send(grid(42_000, 98), deckA, 48_000));
});

// ---------------------------------------------------------------------------------- the show
const isEventOf = <T extends ShowEventType>(event: ShowEvent, type: T): event is EventOf<T> => event.type === type;
const emitted = <T extends ShowEventType>(effects: readonly Effect[], type: T) =>
  effects.flatMap((e) => (e.type === 'emit' && isEventOf(e.message, type) ? [e.message] : []));
const states = (effects: readonly Effect[]) => emitted(effects, 'state');
const lastState = (effects: readonly Effect[]) => {
  const s = states(effects).at(-1);
  assert.ok(s, 'a state was sent');
  return s;
};
/** The beat the show would publish from scratch now: the grid heard, as the state carries it. */
function heardNow(h: Harness): BeatInfo | null {
  const c = h.show.beatCandidate(h.clock.t);
  return c && beatInfo(c.grid, h.env.toEpochMs);
}
/** The song's own beat at `songId`'s landing on `hookIndex` at T (B's from its hook, at rate 1). */
const landingBpm = (songId: number, hookIndex: number) => {
  const analysis = analyses.get(songId);
  assert.ok(analysis);
  return localBpm(analysis, hookIndex);
};
function land(h: Harness) {
  const position = h.show.position;
  const out = h.send('next');
  h.until(() => h.show.position === position + 1 && h.show.status === 'playing', 200);
  return out;
}
/**
 * The hard rule (Backend): a phone learns the landing song from `transition.scheduled`, so no state carries a landing's
 * beat (anchored ahead of now) before that Spin's `transition.scheduled` went out.
 */
function assertBeatNeverAhead(log: readonly Effect[]) {
  const scheduled: number[] = [];
  let checked = 0;
  for (const e of log) {
    if (e.type !== 'emit') continue;
    if (e.message.type === 'transition.scheduled') scheduled.push(e.message.landAtMs);
    if (e.message.type !== 'state' || !e.message.beat) continue;
    const { beat, atMs } = e.message;
    if (beat.downbeatAtMs <= atMs) continue;
    checked++;
    assert.ok(scheduled.some((T) => Math.abs(T - beat.downbeatAtMs) <= 1), `a landing's beat (${beat.downbeatAtMs}) before its transition.scheduled`);
  }
  return checked;
}

dataTest("a Spin: the outgoing song's beat until its exit starts, then the incoming one's anchored on the landing; the landing sends nothing new", () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false } });
  h.send('unlock');
  // The first Spin has no outgoing song: its beat is B's at once, after its transition.scheduled in the same output.
  const first = h.send('next');
  const firstSpin = emitted(first, 'transition.scheduled')[0];
  assert.ok(firstSpin);
  const firstBeat = lastState(first).beat;
  assert.ok(firstBeat && Math.abs(firstBeat.downbeatAtMs - firstSpin.landAtMs) <= 0.5, 'anchored on the landing');
  const order = first.filter((e) => e.type === 'emit').map((e) => (e.type === 'emit' ? e.message.type : ''));
  assert.ok(order.indexOf('transition.scheduled') < order.indexOf('state'), 'scheduled before the state');
  const published = h.show.beat.info;
  assert.deepEqual(published, firstBeat);
  h.until(() => h.show.status === 'playing');
  assert.equal(h.show.beat.info, published, 'landed: the same value, not sent again');
  h.advance(5);
  const aBeat = h.show.beat.info;
  assert.ok(aBeat && aBeat.downbeatAtMs <= h.env.nowMs());
  // The second Spin: A plays on until its exit move starts.
  const out = h.send('next');
  const t = h.show.transition;
  assert.ok(t && t.aExitStart != null && t.aExitStart > h.clock.t + 0.1, 'A has a while before its exit');
  const spin = emitted(out, 'transition.scheduled')[0];
  assert.ok(spin);
  const atCommand = lastState(out).beat;
  assert.ok(atCommand && atCommand.downbeatAtMs < h.env.nowMs(), "still A's");
  const exitStart = t.aExitStart;
  const before = h.log.length;
  h.until(() => h.clock.t >= exitStart);
  const switched = states(h.log.slice(before));
  assert.equal(switched.length, 1, 'one state, at the exit start');
  const bBeat = h.show.beat.info;
  assert.ok(bBeat);
  assert.deepEqual(switched[0].beat, bBeat);
  assert.ok(Math.abs(bBeat.downbeatAtMs - spin.landAtMs) <= 0.5, 'anchored on the landing');
  const b = analyses.get(t.songId);
  assert.ok(b);
  assert.equal(bBeat.beatsPerBar, b.tempo.beatsPerBar);
  assert.ok(Math.abs(bBeat.bpm - landingBpm(t.songId, t.plan.hook.downbeatIndex) * t.plan.b.rate) < 0.001, "B's own tempo from its hook");
  assert.equal(t.plan.b.rate, 1, 'B lands at its own speed');
  h.until(() => h.show.status === 'playing');
  assert.equal(h.show.beat.info, bBeat, 'the landing plays the published grid: nothing new to send');
  const heard = heardNow(h);
  assert.ok(heard && playsSame(bBeat, heard, h.env.nowMs()), "B's grid as it plays");
  assert.ok(assertBeatNeverAhead(h.log) >= 2);
});

dataTest('Hold music, Pausa and a cancelled Spin: null when no song is heard; Parlem still counts', () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false } });
  h.send('unlock');
  land(h);
  h.advance(3);
  const playing = h.show.beat.info;
  assert.ok(playing);
  // Parlem: the song ducked under the voices, still heard.
  assert.equal(lastState(h.send('hold', { on: true })).beat?.downbeatAtMs, playing.downbeatAtMs);
  assert.equal(lastState(h.send('hold', { on: false })).beat?.downbeatAtMs, playing.downbeatAtMs);
  // Pausa: null at once; its end resumes the song on a moved timeline, and the beat is that timeline's.
  assert.equal(lastState(h.send('pause', { on: true })).beat, null);
  h.advance(7.77);
  assert.equal(h.show.beat.info, null);
  const resumed = lastState(h.send('pause', { on: false })).beat;
  assert.ok(resumed);
  const cur = h.show.current;
  const analysis = cur && analyses.get(cur.songId);
  assert.ok(cur && analysis);
  const onDownbeat = analysis.downbeats.some((d) => Math.abs(h.env.toEpochMs(cur.startCtx + (d - cur.offset) / cur.rate) - resumed.downbeatAtMs) <= 1);
  assert.ok(onDownbeat, "anchored on one of the song's downbeats where the resumed clock plays it");
  assert.deepEqual(resumed, heardNow(h));
  assert.ok(phaseOffMs(playing, resumed.downbeatAtMs) > BEAT.driftMs, 'moved by the paused time (7.77 s is no whole bar here)');
  // Pausa: null.
  assert.equal(lastState(h.send('pause', { on: true })).beat, null);
  // From Pausa, a Spin has no outgoing song: B's beat at once. Cancelled after that: back to Pausa (D366), null.
  const spin = h.send('next');
  assert.ok(lastState(spin).beat);
  h.advance(0.5);
  assert.equal(lastState(h.send('back')).beat, null);
  // A Spin cancelled before A's exit starts keeps A playing, and its beat never changed.
  h.send('next');
  h.until(() => h.show.status === 'playing', 200);
  h.advance(3);
  const a = h.show.beat.info;
  assert.ok(a);
  h.send('next');
  const t = h.show.transition;
  assert.ok(t?.aExitStart != null && t.aExitStart > h.clock.t + HOLD.cancelMinSec);
  const cancelled = h.send('back');
  assert.equal(emitted(cancelled, 'transition.cancelled')[0]?.keptOutgoing, true);
  assert.equal(h.show.beat.info, a, "A's, never changed");
  assert.deepEqual(lastState(cancelled).beat, a);
  assertBeatNeverAhead(h.log);
});

dataTest("a held Suspense: the outgoing song's beat as it plays on under the build, never the incoming one's before the release's transition.scheduled", () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  land(h);
  h.advance(4);
  const opened = h.send('suspense');
  const s = h.show.suspense;
  assert.ok(s?.open.overA, 'over A');
  const aBeat = lastState(opened).beat;
  assert.ok(aBeat && aBeat.downbeatAtMs <= h.env.nowMs(), "A's");
  const from = h.log.length;
  h.advance(2.5 * s.open.overA.phraseSec);
  assert.ok(!h.log.slice(from).some((e) => e.type === 'cue'), 'it plays on: no phrase loop (Q9)');
  for (const state of states(h.log.slice(from))) assert.ok(state.beat == null || state.beat.downbeatAtMs <= state.atMs, 'never a landing');
  const heard = heardNow(h);
  assert.ok(heard && h.show.beat.info && playsSame(h.show.beat.info, heard, h.env.nowMs()), "A's grid as it plays on");
  // The release: its Spin is scheduled first; B's beat comes from A's exit start on.
  const release = h.send('suspense', { on: false });
  const spin = emitted(release, 'transition.scheduled')[0];
  assert.ok(spin);
  const exitStart = h.show.transition?.aExitStart;
  assert.ok(exitStart != null);
  h.until(() => h.clock.t >= exitStart);
  assert.ok(Math.abs((h.show.beat.info?.downbeatAtMs ?? 0) - spin.landAtMs) <= 0.5);
  h.until(() => h.show.status === 'playing');
  // A Spin turned into a Suspense after A's exit started (D177): A is gone and B not landing yet: null.
  h.advance(3);
  h.send('next');
  const t = h.show.transition;
  assert.ok(t?.aExitStart != null);
  const exit = t.aExitStart;
  h.until(() => h.clock.t >= exit + 0.05);
  assert.ok(h.show.beat.info && h.show.beat.info.downbeatAtMs > h.env.nowMs(), "B's landing, already public");
  assert.ok(t.T - h.clock.t > HOLD.cancelMinSec);
  assert.equal(lastState(h.send('suspense')).beat, null);
  assert.ok(h.show.suspense && !h.show.suspense.open.overA);
  h.advance(3);
  assert.equal(h.show.beat.info, null);
  const second = h.send('suspense', { on: false });
  const secondSpin = emitted(second, 'transition.scheduled')[0];
  assert.ok(secondSpin);
  assert.ok(Math.abs((lastState(second).beat?.downbeatAtMs ?? 0) - secondSpin.landAtMs) <= 0.5, "B's again, after its Spin");
  assert.ok(assertBeatNeverAhead(h.log) >= 2);
});

dataTest("a Check's reveals: null while its snippets play over the music far down; back with the music", () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  for (let k = 0; k < 3; k++) land(h);
  h.send('claim', { cardId: 17 });
  const run = h.show.check;
  assert.ok(run && run.songs.length > 0, 'a Check with songs to reveal');
  assert.ok(h.show.beat.info, 'the music from before the Check plays on until the first reveal');
  assert.equal(lastState(h.send('checkNext', { claimId: run.info.claimId, step: 0 })).beat, null);
  h.advance(2);
  assert.equal(h.show.beat.info, null);
  // Its step back to no reveal brings the music back up.
  assert.ok(lastState(h.send('checkBack', { claimId: run.info.claimId, step: 0 })).beat);
});

/** A test-repertoire song whose drift never re-anchors it. */
const STEADY = 10;

dataTest("a steady song sends no state for a whole minute; in Aguanta it Repeats, a new beat only at each seam (its start is on another phase)", () => {
  const ids = songs.map((s) => s.id);
  assert.ok(ids.includes(STEADY), 'the steady song is in the test repertoire');
  const h = setup({ seed: 6, fixedQueue: [STEADY, ...ids.filter((id) => id !== STEADY)], settings: { autoAdvance: false } });
  h.send('unlock');
  land(h);
  h.advance(1);
  const beat = h.show.beat.info;
  const from = h.log.length;
  h.advance(60);
  assert.equal(states(h.log.slice(from)).length, 0, 'not a single state in a minute');
  assert.equal(h.show.beat.info, beat);
  // Aguanta until well past its second seam: the beat changes at the seams only, to what plays.
  h.send('hold', { on: true, duck: false });
  const values = new Set<BeatInfo | null>();
  const seams: number[] = [];
  let checks = 0;
  for (let n = 0; n < 900 / 0.025 && !(seams.length >= 2 && h.clock.t > seams[1] + 5); n++) {
    for (const e of h.advance(0.025)) if (e.type === 'cue') seams.push(e.at);
    values.add(h.show.beat.info);
    // Half a second after each seam: the new grid is out, and it is what plays.
    if (seams.some((at) => Math.abs(h.clock.t - (at + 0.5)) < 0.0125)) {
      checks++;
      const heard = heardNow(h);
      assert.ok(heard && h.show.beat.info && playsSame(h.show.beat.info, heard, h.env.nowMs()), 'the published grid is what plays');
    }
  }
  assert.equal(seams.length, 2, `${seams.length} seams`);
  assert.equal(checks, 2, 'checked after each seam');
  assert.ok(values.size <= seams.length + 1, `${values.size} beats for ${seams.length} seams`);
  const heard = heardNow(h);
  assert.ok(heard && playsSame([...values].at(-1)!, heard, h.env.nowMs()), 'the published grid is still what plays');
});

dataTest('over a whole round of Spins, Holds and Suspense, a landing\'s beat never goes out before its transition.scheduled', () => {
  const h = setup({ seed: 11, settings: { autoAdvance: true } });
  h.send('unlock');
  h.send('next');
  for (let k = 0; k < 6; k++) {
    h.advance(12);
    if (k === 2) h.send('suspense');
    if (k === 3) h.send('suspense', { on: false });
    if (k === 4) h.send('hold', { on: true });
    if (k === 5) h.send('hold', { on: false });
  }
  h.advance(120);
  assert.ok(emitted(h.log, 'transition.landed').length >= 5);
  assert.ok(assertBeatNeverAhead(h.log) >= 5);
});

nodeTest('celebration follows the actual loop after its start, including a resumed voice', () => {
  const voice = { startAt: 10, offsetSec: 0.4, grid: { beatSec: 0.4, beatsPerBar: 4, downbeatAfter: () => 11.2 } };
  assert.equal(loopBeat(voice, 9.99, 'winningSong'), null);
  assert.equal(loopBeat({ ...voice, grid: null }, 11, 'victory'), null);
  for (const kind of ['winningSong', 'victory'] as const) {
    const result = loopBeat(voice, 10.3, kind);
    assert.ok(result && Math.abs(result.grid.downbeatAt - 9.6) < 0.001);
    assert.equal(result.grid.bpm, 150);
    assert.equal(result.source.offset, 0.4);
  }
});

// ---------------------------------------------------------------------------------- the phrases (25 Dec 2026)
nodeTest('a deck counts its 4-bar phrases from the hook it landed on, whichever downbeat is the anchor', () => {
  const deck = { startCtx: 100, offset: 20 }; // bar 10, its hook, sounded at 100
  const phraseBar = (now: number, landed: number | null = 10) => deckBeat(steady, deck, landed, now)?.phraseBar;
  assert.deepEqual([100, 102, 104, 106, 108].map((t) => phraseBar(t)), [0, 1, 2, 3, 0]);
  assert.equal(deckBeat(steady, { startCtx: 99.4, offset: 19.4 }, 10, 95)?.phraseBar, 0, 'a landing ahead: the first bar');
  // A re-cue 0.35 s ahead onto bar 40, two bars into a phrase: anchored one bar back.
  assert.equal(deckBeat(steady, { startCtx: 200.35, offset: 80 }, 10, 200)?.phraseBar, 1);
  assert.equal(phraseBar(100, null), undefined, 'no hook to count from');
  assert.equal('phraseBar' in beatInfo({ bpm: 120, beatsPerBar: 4, downbeatAt: 1 }, (t) => t * 1000), false);
});

nodeTest('a seam that moves the phrases is a new beat, the same phrases are not', () => {
  const at = (downbeatAtMs: number, phraseBar?: number): BeatInfo => ({ ...grid(downbeatAtMs), ...(phraseBar === undefined ? {} : { phraseBar }) });
  assert.ok(samePhrase(at(10_000, 0), at(16_000, 3)), 'three bars later');
  assert.ok(!samePhrase(at(10_000, 0), at(16_000, 1)));
  const published = send(at(10_000, 0), deckA, 10_000);
  const recued: BeatSource = { ...deckA, startCtx: 140, offset: 60 };
  assert.equal(nextBeat(published, { info: at(40_000, 3), source: recued }, 40_100).info, published.info);
  assert.deepEqual(nextBeat(published, { info: at(40_000, 1), source: recued }, 40_100).info, at(40_000, 1));
  // A loop of 22 bars starts again: the same source, other phrases.
  assert.deepEqual(nextBeat(published, { info: at(40_000, 1), source: deckA }, 40_100).info, at(40_000, 1));
});

nodeTest("an intro's loop: its bars count from the loop's start, before it in the track's own intro too", () => {
  // Bars of 2 s; the loop of 6 bars starts 3 s into the track.
  const voice = { startAt: 10, offsetSec: 0, grid: loopGrid({ startAt: 10, offsetSec: 0, loopStartSec: 3, loopEndSec: 15, bars: 6, beatsPerBar: 4 }) };
  const beat = (now: number) => loopBeat(voice, now, 'intro')?.grid;
  const close = (now: number, downbeatAt: number, phraseBar: number) => {
    const g = beat(now);
    assert.ok(g && Math.abs(g.downbeatAt - downbeatAt) < 1e-6 && g.phraseBar === phraseBar, `${now}: ${JSON.stringify(g)}`);
  };
  close(10.5, 9, 2);
  close(12, 11, 3);
  close(13.5, 13, 0);
  close(22, 21, 0);
  close(24, 23, 1);
  close(25.5, 25, 0); // the seam: bar 6 is bar 0 again
});

dataTest("an intro's music gives the beat of its own loop; Pausa none", () => {
  const h = setup({ seed: 6, shuffled: false, settings: { autoAdvance: false } });
  const asked: string[] = [];
  h.env.loopBeat = (kind, now) => {
    asked.push(kind);
    return { grid: { bpm: 128, beatsPerBar: 4, downbeatAt: now, phraseBar: 0 }, source: { songId: -3, startCtx: 0, offset: 0, rate: 1 } };
  };
  h.send('unlock');
  h.send('roundIntro');
  h.advance(0.1);
  assert.equal(h.show.bed, 'intro');
  assert.equal(h.show.beat.info?.bpm, 128);
  assert.ok(asked.every((k) => k === 'intro'));
  assert.equal(lastState(h.send('pause', { on: true })).beat, null);
});
