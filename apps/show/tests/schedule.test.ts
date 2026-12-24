// The expected end (D100): a round lasts its songs × its own Pace, plus its Checks; the night adds its Intervals.
// Measured on 2025's twelve rounds (docs/research/reports/night-2025-data.md), and on the Show: the exact songs
// from the round's Queue and cards in play, and a Drift that doesn't jump when the cards change mid-round.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataTest } from './support/data.ts';
import { gapsOf, roundChecksSec, roundLengthSec, roundSongs, scheduleEstimate } from '../engine/src/plan/pace.ts';
import { FLOW, SCHEDULE } from '../engine/src/config.ts';
import { firstWinAt, standingCourse } from '../engine/src/game/cards.ts';
import { setup, allCards, type Harness } from './support/harness.ts';
import { checkGamePlan, replayJournal, type GamePlan, type JournalEntry, type RoundKind } from '@quina/protocol';

/** 2025's rounds: first song and close (local time), songs to the win, seconds per song (gaps up to 45 s). */
const NIGHT_2025: { round: string; kind: RoundKind; first: string; closed: string; songs: number; secPerSong: number }[] = [
  { round: 'Quina 1', kind: 'normal', first: '18:19', closed: '18:39', songs: 48, secPerSong: 22.9 },
  { round: 'Quina 2', kind: 'normal', first: '18:41', closed: '18:58', songs: 49, secPerSong: 18.1 },
  { round: 'Quina 3', kind: 'normal', first: '19:03', closed: '19:24', songs: 56, secPerSong: 16.7 },
  { round: 'Quina 4', kind: 'normal', first: '19:27', closed: '19:45', songs: 49, secPerSong: 15.5 },
  { round: 'Quina 5', kind: 'normal', first: '19:50', closed: '20:07', songs: 49, secPerSong: 16.6 },
  { round: 'Quina 6', kind: 'normal', first: '20:08', closed: '20:25', songs: 53, secPerSong: 13.3 },
  { round: 'Quina 7', kind: 'normal', first: '20:26', closed: '20:41', songs: 50, secPerSong: 13.2 },
  { round: 'Quina 8', kind: 'normal', first: '20:42', closed: '20:55', songs: 52, secPerSong: 11.6 },
  { round: 'Quina 9', kind: 'normal', first: '20:55', closed: '21:06', songs: 42, secPerSong: 11.0 },
  { round: 'Quina 10', kind: 'normal', first: '21:07', closed: '21:22', songs: 49, secPerSong: 12.4 },
  { round: 'Desgraciat', kind: 'desgraciat', first: '21:25', closed: '21:33', songs: 21, secPerSong: 17.5 },
  { round: 'Especial', kind: 'special', first: '21:36', closed: '21:56', songs: 55, secPerSong: 16.9 },
];
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const actualMin = (r: (typeof NIGHT_2025)[number]) => minutes(r.closed) - minutes(r.first);
// 2025's times start at the first landing; a round's length counts from its start, so one Spin (one Pace) less. The
// presenters advanced by hand last year, so a round is its songs × its own seconds a song, plus its Checks.
const modelMin = (r: (typeof NIGHT_2025)[number], pace: number) => (r.songs * pace + roundChecksSec(r.kind) - pace) / 60;

test("2025's rounds: songs × the round's own seconds a song, plus the Checks, within about 2 minutes each", () => {
  let model = 0;
  let actual = 0;
  for (const r of NIGHT_2025) {
    const m = modelMin(r, r.secPerSong);
    // The timestamps are to the minute: up to a minute either way comes from them alone.
    assert.ok(Math.abs(m - actualMin(r)) <= 2.5, `${r.round}: ${m.toFixed(1)} min against ${actualMin(r)}`);
    model += m;
    actual += actualMin(r);
  }
  assert.ok(Math.abs(model - actual) / actual < 0.02, `the night's rounds: ${model.toFixed(0)} min against ${actual}`);
});

test("one flat 14 s after round 1 reads 2025's first half short and its second half long; each round's own Pace doesn't", () => {
  // Signed minutes off (model − actual) over Quina 2–5 and Quina 6–10.
  const off = (paceOf: (r: (typeof NIGHT_2025)[number]) => number, from: number, to: number) =>
    NIGHT_2025.slice(from, to).reduce((sum, r) => sum + modelMin(r, paceOf(r)) - actualMin(r), 0);
  const flat = [off(() => 14, 1, 5), off(() => 14, 5, 10)];
  const own = [off((r) => r.secPerSong, 1, 5), off((r) => r.secPerSong, 5, 10)];
  assert.ok(flat[0] < -6 && flat[1] > 4, `flat: ${flat.map((m) => m.toFixed(1)).join(', ')} min`);
  assert.ok(own.every((m) => Math.abs(m) < 2), `own: ${own.map((m) => m.toFixed(1)).join(', ')} min`);
});

test('the expected end: later rounds each at the Pace they start with, with their Intervals and Throws', () => {
  const nowMs = 1_000_000;
  const later = { kinds: ['normal', 'normal', 'desgraciat'] as RoundKind[], cards: [250, 250, 80], intervalSec: 150, throwsSec: 300 };
  // Without the pool, later rounds count no first plays (tests/first-play.test.ts counts them).
  const est = scheduleEstimate({ nowMs, round: { number: 1, kind: 'normal', cards: 250 }, game: {}, position: -1, pace: 22, phase: 'early', later });
  const laterSec = 300 + later.kinds.reduce((s, kind, i) => s + 150 + roundLengthSec({ pace: 14, auto: true, kind, cards: later.cards[i]! }), 0);
  assert.ok(Math.abs((est.gameEndMs - est.roundEndMs) / 1000 - laterSec) < 1e-6);
  // At 70 songs a Part (D100), with no cards in play: about 46 songs to the Bingo, 21 to the last card standing.
  assert.equal(roundSongs('normal', SCHEDULE, null, 0), SCHEDULE.bingoAtSong);
  assert.equal(roundSongs('desgraciat', SCHEDULE, null, 0), SCHEDULE.desgraciatAtSong);
  assert.equal(roundSongs('normal', SCHEDULE, 38, 250), 38, 'the exact count wins');
});

test("with cards in play and no Queue yet, a round's songs follow its cards: a Bingo sooner, the last card standing later (Q40)", () => {
  const songs = (kind: RoundKind, cards: number) => roundSongs(kind, SCHEDULE, null, cards);
  // The tie-free Shuffles' means (config.ts SCHEDULE.bingoSongs*, standingSongs*): 30 cards 52.4, 100 47.9, 250 44.9, 399 43.1.
  for (const [cards, mean] of [[30, 52.4], [100, 47.9], [250, 44.9], [399, 43.1]] as const) assert.ok(Math.abs(songs('normal', cards) - mean) < 0.5, `${cards} cards: ${songs('normal', cards).toFixed(1)}`);
  for (const [cards, mean] of [[20, 13.3], [80, 18.8], [300, 23.7]] as const) assert.ok(Math.abs(songs('desgraciat', cards) - mean) < 0.5, `${cards} cards: ${songs('desgraciat', cards).toFixed(1)}`);
  // 2025's 190 normal and 151 especial cards: the typical counts.
  assert.ok(Math.abs(songs('normal', 190) - SCHEDULE.bingoAtSong) < 0.5);
  assert.ok(Math.abs(songs('desgraciat', 151) - SCHEDULE.desgraciatAtSong) < 0.5);
});

test("a round's slots as the engine lands them (Q40): «Auto»'s gaps, or the Pace picked by hand's, with cards or without", () => {
  const auto = gapsOf('normal', { pace: 14, auto: true, cards: 250 });
  const byHand = gapsOf('normal', { pace: 14, auto: false, cards: 250 });
  assert.ok(auto.repeat > byHand.repeat, "Auto's early stretching makes its rounds longer than the same Pace by hand");
  assert.ok(gapsOf('normal', { pace: 14, auto: true, cards: 0 }).repeat < auto.repeat, 'without cards no Phase stretches the slots');
  assert.ok(gapsOf('desgraciat', { pace: 14, auto: true, cards: 80 }).repeat > 1.4, 'a Desgraciat round: its cards fall, its slots stretch');
  // Between the measured Paces, linear; beyond them, the end ones.
  const at16 = gapsOf('normal', { pace: 16, auto: false, cards: 250 });
  const at14 = byHand, at18 = gapsOf('normal', { pace: 18, auto: false, cards: 250 });
  assert.ok(Math.abs(at16.repeat - (at14.repeat + at18.repeat) / 2) < 1e-9);
  assert.deepEqual(gapsOf('normal', { pace: 8, auto: false, cards: 250 }), gapsOf('normal', { pace: 11, auto: false, cards: 250 }));
  assert.deepEqual(gapsOf('normal', { pace: 60, auto: false, cards: 250 }), gapsOf('normal', { pace: 30, auto: false, cards: 250 }));
});

dataTest("the Show counts the round's songs from its Queue: the first Bingo, or the last card standing", () => {
  const g = setup({ seed: 4, cards: allCards, cardsInPlay: '1-190, 400-550', settings: { autoAdvance: false } });
  g.send('unlock');
  const valid = g.show.phaseModel.valid;
  assert.equal(g.show.expectedSongs, firstWinAt(valid, g.show.queue, 'bingo')!.index + 1);
  const h = setup({ shuffled: false, seed: 4, cards: allCards, cardsInPlay: '1-190, 400-550', settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('roundIntro', { number: 2, kind: 'desgraciat' });
  h.send('newRound');
  const standing = h.show.phaseModel.valid;
  assert.ok(standing.every((c) => c.type === 'especial'));
  assert.equal(h.show.expectedSongs, standingCourse(standing, h.show.queue).lastStandingAt! + 1);
});

dataTest('cards set mid-round move the expected end but not the Drift, and a replayed journal agrees', () => {
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-60', settings: { autoAdvance: false } });
  h.send('unlock');
  for (let i = 0; i < 5; i++) {
    h.send('next');
    h.until(() => h.show.status === 'playing');
  }
  const before = h.show.schedule();
  const songsBefore = h.show.expectedSongs;
  h.send('setCardsInPlay', { ranges: '1-300' });
  const after = h.show.schedule();
  assert.notEqual(h.show.expectedSongs, songsBefore, 'more cards: another first Bingo');
  assert.notEqual(after.roundEndMs, before.roundEndMs);
  assert.ok(Math.abs(after.roundDriftSec - before.roundDriftSec) < 1, `Drift ${before.roundDriftSec.toFixed(1)} → ${after.roundDriftSec.toFixed(1)} s`);
  const journal = h.log.flatMap((e) => (e.type === 'journal' ? [e.entry as JournalEntry] : []));
  assert.deepEqual(replayJournal(journal), h.show.record());
});

// The flag and moon say when the round and the night should end: at the doors, from the planned start (or now, if later).
function doorsPlan(startAtMs: number | null): GamePlan {
  const checked = checkGamePlan({
    v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [],
    rounds: ['normal', 'normal', 'desgraciat', 'normal'].map((kind, i) => ({ number: i + 1, kind, line: [], bingo: [] })),
    schedule: { startAtMs, roundMinutes: 25, intervalMinutes: 3 }, cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
  return checked.plan;
}

/** Two shows at the doors whose plans start `offsetMs` and `otherMs` from now (a Pace by hand: no steer, so the two
 * targets don't steer them apart; the night's steer: tests/night.test.ts). */
function doorsPair(offsetMs: number, otherMs: number) {
  const settings = { autoAdvance: false, pace: 14, paceLocked: true };
  const a = setup({ seed: 3, settings, shuffled: false });
  const b = setup({ seed: 3, settings, shuffled: false });
  const startAtMs = a.env.nowMs() + offsetMs;
  a.show.setPlan(doorsPlan(startAtMs));
  b.show.setPlan(doorsPlan(b.env.nowMs() + otherMs));
  for (const h of [a, b]) h.send('unlock');
  return { a, b, startAtMs };
}
const ends = (h: Harness) => {
  const s = h.show.snapshot().schedule;
  return { roundEndMs: s.roundEndMs, gameEndMs: s.gameEndMs, roundDriftSec: s.roundDriftSec };
};

dataTest("at the doors, the flag and moon count from the plan's start when it's ahead (the night: its target, the plan's «Final previst»)", () => {
  const { a, b, startAtMs } = doorsPair(30 * 60_000, 60 * 60_000);
  assert.equal(a.show.scene, 'before');
  const doors = a.show.snapshot().schedule;
  assert.ok(doors.roundEndMs > startAtMs, 'round 1 ends after the start, not now plus its length');
  assert.equal(doors.night?.public.rounds[0]?.startMs, startAtMs, 'round 1 starts at the start');
  const later = ends(b);
  assert.equal(later.roundEndMs - doors.roundEndMs, 30 * 60_000, 'half an hour later, half an hour later');
  assert.equal(later.gameEndMs - doors.gameEndMs, 30 * 60_000);
  assert.equal(later.roundDriftSec, doors.roundDriftSec, 'the Drift stays');
  assert.equal(b.show.snapshot().schedule.gameDriftSec, doors.gameDriftSec, 'and so does the night\'s, against its own target');
});

dataTest("at the doors past the plan's start, the flag and moon count from now", () => {
  const { a, b } = doorsPair(-10 * 60_000, -20 * 60_000);
  assert.deepEqual(ends(a), ends(b));
  assert.deepEqual(a.show.snapshot().schedule.night?.public, b.show.snapshot().schedule.night?.public);
});

dataTest("once round 1 has started, the plan's start no longer moves the flag and moon", () => {
  const { a, b } = doorsPair(30 * 60_000, 60 * 60_000);
  for (const h of [a, b]) {
    h.send('roundIntro');
    h.send('newRound');
    h.advance(FLOW.shuffleSec + 0.1);
    h.send('next');
    h.until(() => h.show.status === 'playing');
  }
  assert.equal(a.show.scene, 'play');
  assert.deepEqual(ends(a), ends(b));
  assert.deepEqual(a.show.snapshot().schedule.night?.public, b.show.snapshot().schedule.night?.public);
});

// ---- out of play (F73): no round is in play between rounds, so the flag and moon count from when the next one can start.
/** A night of `kinds` (3-minute Intervals), with `throws`. */
function nightPlan(kinds: RoundKind[], throws: { afterRound: number; minutes: number }[] = []): GamePlan {
  const checked = checkGamePlan({
    v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [],
    rounds: kinds.map((kind, i) => ({ number: i + 1, kind, line: [], bingo: [] })),
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3, ...(throws.length ? { throws } : {}) }, cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
  return checked.plan;
}

/** Round 1 in play on `plan`, with cards in play (its Shuffle run, two songs landed). */
function inPlay(plan: GamePlan): Harness {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.show.setPlan(plan);
  h.send('unlock');
  for (let i = 0; i < 2; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
  return h;
}

/** Card 1's Bingo, won by hand (a Review, D121): the round's Celebration whatever the card says. */
function winBingo(h: Harness) {
  h.send('claim', { cardId: 1, kind: 'bingo' });
  const claimId = h.show.claims.at(-1)?.claimId ?? '';
  h.send('checkReview', { claimId });
  h.send('reviewEnd', { claimId, outcome: 'win' });
  assert.equal(h.show.celebration?.kind, 'bingo');
}

const MIN = 60_000;

dataTest('in a Break the moon stays put while its countdown runs, then moves with the clock; its new end moves it by exactly as much', () => {
  const h = inPlay(nightPlan(['normal', 'normal', 'normal']));
  winBingo(h);
  h.send('interval');
  const guideEndMs = h.show.interval!.guideEndMs;
  h.send('intervalEnd', { endMs: guideEndMs + 7 * MIN }); // a 10-minute Break
  const first = h.show.snapshot().schedule;
  for (let i = 0; i < 5; i++) {
    h.advance(60);
    const now = h.show.snapshot().schedule;
    assert.deepEqual([now.roundEndMs, now.gameEndMs, now.roundDriftSec], [first.roundEndMs, first.gameEndMs, 0], `${i + 1} min into the Break`);
  }
  // The presenters move its end (F31): the flag and moon move by exactly that.
  h.send('intervalEnd', { endMs: guideEndMs + 9 * MIN });
  const moved = h.show.snapshot().schedule;
  assert.equal(moved.gameEndMs - first.gameEndMs, 2 * MIN);
  assert.equal(moved.roundEndMs - first.roundEndMs, 2 * MIN);
  // Past its end, the next round can start any moment: from now.
  h.advance((h.show.interval!.guideEndMs - h.env.nowMs()) / 1000 + 30);
  const late = h.show.snapshot().schedule;
  assert.ok(Math.abs(late.gameEndMs - moved.gameEndMs - 30_000) < 50, `30 s past its end: ${late.gameEndMs - moved.gameEndMs} ms later`);
  assert.equal(late.roundDriftSec, 0);
});

dataTest("a Break's planned Throw is counted once, in its own countdown: the rest of the night is the same as without it", () => {
  const ends = [nightPlan(['normal', 'normal', 'normal'], [{ afterRound: 1, minutes: 10 }]), nightPlan(['normal', 'normal', 'normal'])].map((plan) => {
    const h = inPlay(plan);
    winBingo(h);
    h.send('interval');
    const s = h.show.snapshot();
    return { guide: s.interval!.guideEndMs - s.interval!.sinceMs, rest: s.schedule.gameEndMs - s.interval!.guideEndMs };
  });
  assert.deepEqual(ends.map((e) => e.guide), [10 * MIN, 3 * MIN]);
  assert.equal(ends[0].rest, ends[1].rest, 'after the Break, the same night');
});

dataTest("a won round's Celebration freezes the flag and the Drift at its win; the night's last round has no Break after it", () => {
  const h = inPlay(nightPlan(['normal', 'normal']));
  winBingo(h);
  const won = h.show.snapshot().schedule;
  const winAtMs = h.show.winners.at(-1)!.atMs;
  assert.equal(won.roundEndMs, winAtMs, 'the flag: when it was won');
  h.advance(30);
  const later = h.show.snapshot().schedule;
  assert.deepEqual([later.roundEndMs, later.roundDriftSec], [won.roundEndMs, won.roundDriftSec], 'frozen');
  assert.ok(Math.abs(later.gameEndMs - won.gameEndMs - 30_000) < 50, 'the night goes on from now');
  // The Break the Celebration flows into takes over where it left: its end, then the round after.
  h.send('interval');
  assert.ok(Math.abs(h.show.snapshot().schedule.gameEndMs - later.gameEndMs) < 50, 'no jump into the Break');
  // The last round: no Break after it, the night ends with it.
  h.send('roundIntro');
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  winBingo(h);
  assert.equal(h.show.snapshot().lastRound, true);
  const last = h.show.snapshot().schedule;
  assert.equal(last.gameEndMs, h.env.nowMs(), 'nothing after it: the night ends as the presenters end it');
});

dataTest('out of play there is no Drift: the doors, an intro, a Break, after the night', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false }, shuffled: false });
  h.show.setPlan(nightPlan(['normal', 'normal']));
  h.send('unlock');
  const drift = () => h.show.snapshot().schedule.roundDriftSec;
  assert.equal(drift(), 0, 'the doors');
  h.send('roundIntro');
  assert.equal(drift(), 0, 'an intro');
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.advance(600); // running late
  assert.notEqual(drift(), 0, 'in play the round can be late');
  winBingo(h);
  h.send('interval');
  assert.equal(drift(), 0, 'a Break');
  h.send('endGame');
  const after = h.show.snapshot().schedule;
  assert.deepEqual([after.roundDriftSec, after.roundEndMs, after.gameEndMs], [0, h.show.sceneSinceMs, h.show.sceneSinceMs], 'after: when it ended');
});

dataTest("the doors' flag counts round 1's first plays as the later rounds' do (Q40): every song new, a first play's longer slot each", () => {
  // No planned start: the Schedule as before the night's target (with one: tests/night.test.ts).
  const plan = nightPlan(['normal', 'normal', 'desgraciat', 'normal'], [{ afterRound: 2, minutes: 10 }]);
  const h = setup({ seed: 3, settings: { autoAdvance: false }, shuffled: false });
  h.show.setPlan(plan);
  h.send('unlock');
  // Round 1 from the planned start with no Queue yet: its first plays expected from its pool, then the later rounds.
  const args = {
    nowMs: h.env.nowMs(), game: {}, position: -1, pace: h.show.game.pace, phase: 'early', pools: h.show.poolsLeft(),
    later: { kinds: ['normal', 'desgraciat', 'normal'] as RoundKind[], pools: ['1', '1', '1'], cards: [0, 0, 0], intervalSec: 180, throwsSec: 7 * 60 },
  };
  const est = scheduleEstimate({ ...args, round: { number: 1, kind: 'normal', targetEndMs: 0, songs: null, firstPlays: null, pool: '1', cards: 0 } });
  assert.deepEqual(h.show.snapshot().schedule, { roundEndMs: est.roundEndMs, gameEndMs: est.gameEndMs, roundDriftSec: 0, gameDriftSec: null, night: null, played: [] });
  // Before the night nothing has played: each of round 1's songs is a first play, 18 s instead of 14 at the default Pace
  // (each as the engine lands it).
  const asBefore = scheduleEstimate({ ...args, round: { number: 1, kind: 'normal', targetEndMs: 0, songs: null, firstPlays: 0, pool: '1', cards: 0 } });
  const gaps = gapsOf('normal', { pace: 14, auto: true, cards: 0 });
  assert.equal(Math.round(est.roundEndMs - asBefore.roundEndMs), Math.round(SCHEDULE.bingoAtSong * (18 * gaps.firstPlay - 14 * gaps.repeat) * 1000), 'the flag: 46 first plays');
  assert.ok(est.gameEndMs > asBefore.gameEndMs, 'the moon: later too, the later rounds having fewer new songs left');
});

dataTest("in a Break the coming round's flag counts its first plays: within seconds of its target once its Shuffle draws the Queue", () => {
  // No cards in play, so the round's songs are the typical count before and after its Shuffle: only its first plays differ.
  const h = setup({ seed: 3, cards: allCards, settings: { autoAdvance: false } });
  h.show.setPlan(nightPlan(['normal', 'normal', 'normal']));
  h.send('unlock');
  for (let i = 0; i < 2; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
  winBingo(h);
  h.send('interval');
  const s = h.show.snapshot();
  const breakEndMs = s.interval!.guideEndMs;
  const expectedSec = (s.schedule.roundEndMs - breakEndMs) / 1000;
  // The Break's end: the next round's intro and Shuffle.
  h.advance((breakEndMs - h.env.nowMs()) / 1000);
  h.send('roundIntro', { number: 2 });
  h.send('newRound', { number: 2 });
  const targetSec = (h.show.round.targetEndMs - h.show.round.startedAtMs) / 1000;
  const firstPlays = h.show.firstPlaysIn(0, SCHEDULE.bingoAtSong - 1);
  assert.ok(firstPlays > 30, `round 2 is mostly new songs: ${firstPlays}`);
  // One first play is about 4 s more: the estimate is within one of the Queue's exact count (it was 6 minutes early without them).
  assert.ok(Math.abs(expectedSec - targetSec) <= 8, `the Break's estimate ${expectedSec.toFixed(0)} s, the round's target ${targetSec.toFixed(0)} s`);
});
