// The night aimed at one end (the user, 18 Dec 2026, Q1 (a), Q2 (a); engine/src/plan/night.ts): the target is the plan's
// «Final previst»; the forecast learns tonight's times from the journal (a restarted show learns the same); «Auto» steers
// the normal rounds' early and mid songs and the normal Breaks towards the target, never the Desgraciat, the Especial
// or a Throw's Break, and never with a Pace picked by hand; the phones' timetable never reads the Queue; whole nights
// from 18:00 to 22:00, with and without delays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plannedEndMs, plannedTimes, replayJournal, type JournalEntry, type JournalSettings, type NightLearned, type RoundKind } from '@quina/protocol';
import { NIGHT, PACE, SCHEDULE } from '../engine/src/config.ts';
import { lateFactor, nextSteer, NightLearner, nightWalk, priorLearned, steerBreakSec, steerFactor, steerStepPerSong, steerThrowSec, steerToTarget, type NightRound } from '../engine/src/plan/night.ts';
import { gapsOf, slotSec } from '../engine/src/plan/pace.ts';
import { dataTest } from './support/data.ts';
import { allCards, setup } from './support/harness.ts';
import { AS_ALLOWED, KINDS_2026, nightPlan2026, runNight, type NightRun } from './support/night-run.ts';
import { plan2026, setup2026, test2026 } from './support/repertoire-2026.ts';

const MIN = 60_000;
const START = 1_800_000_000_000;

test("the night's target is the plan's «Final previst»: 12 rounds of 17.5 minutes on average, ten 2-minute Breaks and the 10-minute Descans", () => {
  const plan = nightPlan2026(START);
  assert.equal(plannedEndMs(plan), START + (12 * 17.5 + 10 * 2 + 10) * MIN, '6 pm + 4 h: 10:00 pm');
  assert.equal(plannedEndMs({ ...plan, schedule: { ...plan.schedule, startAtMs: null } }), null);
});

dataTest('the Show aims at it: night.targetEndMs, the Drift against it; no night without a planned start', () => {
  const h = setup({ seed: 2, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  const start = h.env.nowMs() + 30 * MIN;
  h.show.setPlan(nightPlan2026(start));
  h.send('unlock');
  const s = h.show.snapshot().schedule;
  assert.equal(s.night?.targetEndMs, start + 240 * MIN);
  assert.ok(Math.abs(s.gameDriftSec! - (s.night!.steeredEndMs - s.night!.targetEndMs) / 1000) <= 1, 'the Drift: the steered end against the target');
  assert.equal(s.night?.public.rounds[0]?.startMs, start, "round 1 starts at the plan's start");
  assert.deepEqual(s.night?.public.rounds.map((r) => r.number), KINDS_2026.map((_, i) => i + 1));
  h.show.setPlan({ ...nightPlan2026(start), schedule: { ...nightPlan2026(start).schedule, startAtMs: null } });
  assert.equal(h.show.snapshot().schedule.night, null);
});

dataTest("the phones' timetable in every scene: the rounds not started yet and the night's end; after the night, when it ended", () => {
  const h = setup({ seed: 4, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  const start = h.env.nowMs() + 5 * MIN;
  h.show.setPlan(nightPlan2026(start, ['normal', 'normal', 'special']));
  h.send('unlock');
  const pub = () => h.show.snapshot().schedule.night!.public;
  const numbers = () => pub().rounds.map((r) => r.number);
  assert.deepEqual(numbers(), [1, 2, 3], 'the doors');
  assert.equal(pub().rounds[0]!.startMs, start);
  h.send('roundIntro', { number: 1, kind: 'normal' });
  assert.deepEqual(numbers(), [2, 3], 'an intro: its round has started');
  h.send('newRound', { number: 1, kind: 'normal' });
  h.advance(10);
  h.send('next');
  h.until(() => h.show.position === 2 && h.show.status === 'playing', 300);
  assert.deepEqual(numbers(), [2, 3], 'a round');
  const inPlay = pub();
  assert.ok(inPlay.rounds[0]!.startMs > h.env.nowMs() && inPlay.endMs > inPlay.rounds[1]!.startMs);
  h.send('claim', { cardId: 1, kind: 'bingo' });
  const claimId = h.show.claims.at(-1)!.claimId;
  h.send('checkReview', { claimId });
  h.send('reviewEnd', { claimId, outcome: 'win' });
  assert.equal(h.show.scene, 'celebration');
  assert.deepEqual(numbers(), [2, 3], 'its Celebration');
  h.send('interval');
  assert.deepEqual(numbers(), [2, 3], 'a Break');
  assert.ok(pub().rounds[0]!.startMs >= h.show.interval!.guideEndMs, 'round 2 when the Break ends');
  h.advance(30);
  h.send('endGame');
  assert.deepEqual(pub(), { rounds: [], endMs: h.show.sceneSinceMs }, 'after: when it ended');
});

// ---- the learner, on journals written by hand
const SETTINGS = { pace: 14, paceLocked: false, autoAdvance: true } as unknown as JournalSettings;
interface RoundScript {
  kind?: RoundKind;
  songs?: number;
  /** The real gap over the aimed slot (1: as aimed). */
  ratio?: number;
  lineAt?: number;
  lineStopSec?: number;
  checkSec?: number;
  celebrationSec?: number;
  introSec?: number;
  /** The Break after it, in s (its planned countdown is 180). */
  breakSec?: number;
  /** A stop of this many s before this landing (a Pausa). */
  stopAt?: [number, number];
}

/** A night's journal: each round's intro, its landings 14 s × `ratio` apart (aimed at 14 s), its Line, Check and
 * Celebration, then its Break. */
function journalOf(rounds: RoundScript[], t0 = START): JournalEntry[] {
  const out: JournalEntry[] = [];
  let seq = 0;
  let t = t0;
  let songId = 1;
  const add = (body: Record<string, unknown>, atMs: number) => out.push({ gameId: 'g', seq: ++seq, atMs, ...body } as JournalEntry);
  for (const [i, r] of rounds.entries()) {
    const n = i + 1;
    const kind = r.kind ?? 'normal';
    add({ kind: 'scene.changed', scene: 'roundStart', round: n, roundKind: kind }, t);
    add({ kind: 'round.started', round: n, roundKind: kind, queue: [], phaseSeed: 0, startedAtMs: t, targetEndMs: t, settings: SETTINGS, shuffleSeed: 0, shuffleAttempts: 0 }, t + 1000);
    t += 1000 * (r.introSec ?? 45);
    const songs = r.songs ?? 46;
    for (let p = 0; p < songs; p++) {
      if (p > 0) t += 14_000 * (r.ratio ?? NIGHT.alignRatio);
      if (r.stopAt?.[0] === p) t += 1000 * r.stopAt[1];
      add({ kind: 'song.landed', round: n, position: p, songId: songId++, ...(p > 0 ? { slotSec: 14 } : {}) }, t);
      if (p === (r.lineAt ?? 14) && kind !== 'desgraciat') {
        add({ kind: 'claim.opened', round: n, claimId: `l${n}`, cardId: 1, winKind: 'line', position: p }, t + 1000);
        add({ kind: 'claim.decided', round: n, claimId: `l${n}`, verdict: 'valid', winningSongId: 1, position: p }, t + 30_000);
        add({ kind: 'line.confirmed', round: n, fromPosition: p }, t + 30_000);
        t += 1000 * (r.lineStopSec ?? SCHEDULE.lineCheckSec);
      }
    }
    add({ kind: 'claim.opened', round: n, claimId: `b${n}`, cardId: 1, winKind: kind === 'desgraciat' ? 'standing' : 'bingo', position: songs - 1 }, t + 1000);
    t += 1000 * (r.checkSec ?? 90);
    add({ kind: 'claim.decided', round: n, claimId: `b${n}`, verdict: 'valid', winningSongId: 1, position: songs - 1 }, t);
    t += 1000 * (r.celebrationSec ?? 60);
    if (i === rounds.length - 1) {
      add({ kind: 'scene.changed', scene: 'after', round: n, roundKind: kind }, t);
      break;
    }
    add({ kind: 'scene.changed', scene: 'interval', round: n, roundKind: kind }, t);
    t += 1000 * (r.breakSec ?? 180);
  }
  return out;
}

const BREAKS = { plannedSec: () => 180, isThrow: () => false };
function learn(rounds: RoundScript[]): NightLearned {
  const learner = new NightLearner();
  for (const e of journalOf(rounds)) learner.observe(e);
  return learner.learned(BREAKS);
}

test('nothing learned yet: the allowances (config.ts SCHEDULE); a night as allowed keeps them', () => {
  assert.deepEqual(new NightLearner().learned(BREAKS), priorLearned());
  const asAllowed = learn(Array.from({ length: 4 }, () => ({ lineStopSec: SCHEDULE.lineCheckSec, introSec: SCHEDULE.introSec, checkSec: 90, celebrationSec: 60 })));
  const prior = priorLearned();
  assert.ok(Math.abs(asAllowed.slotFactor - 1) < 1e-9);
  for (const key of ['lineStopSec', 'checkSec', 'celebrationSec', 'introSec', 'breakOverSec', 'stopsSec'] as const) assert.ok(Math.abs(asAllowed[key] - prior[key]) < 1e-6, `${key}: ${asAllowed[key]}`);
  assert.deepEqual([asAllowed.songs, asAllowed.rounds], [4 * 44, 4], "each round's gaps but the Line's; its Check");
});

test('a long Check moves the later rounds a little; a pattern of them a lot', () => {
  const normal = { checkSec: 90 };
  const long = { checkSec: 240 };
  const prior = priorLearned().checkSec;
  const oneOff = learn([long, normal, normal]).checkSec - prior;
  const pattern = learn([long, long, long]).checkSec - prior;
  assert.ok(oneOff > 0 && oneOff < 25, `a one-off, two rounds ago: +${oneOff.toFixed(0)} s a round`);
  assert.ok(pattern > 50, `three in a row: +${pattern.toFixed(0)} s a round`);
  assert.ok(learn([long]).checkSec - prior < pattern, 'one at once moves it less than a pattern');
  // A Check far beyond its allowance counts as at most NIGHT.roundTimeMaxFactor times it.
  assert.equal(learn([{ checkSec: 3600 }]).checkSec, (prior + NIGHT.roundTimeMaxFactor * prior) / 2);
});

test("the landing gaps against the aimed slots: early taps and Holds move the Pace's factor; a Pausa is a stop, not a pattern", () => {
  const taps = learn([{ ratio: 0.75 }, { ratio: 0.75 }]);
  assert.ok(taps.slotFactor < 0.85, `early taps: ×${taps.slotFactor.toFixed(3)}`);
  const holds = learn([{ ratio: 1.4 }, { ratio: 1.4 }]);
  assert.ok(holds.slotFactor > 1.2, `holds: ×${holds.slotFactor.toFixed(3)}`);
  const pausa = learn([{ stopAt: [20, 600] }, {}]);
  assert.ok(Math.abs(pausa.slotFactor - 1) < 0.02, `a 10-minute Pausa leaves the Pace's factor: ×${pausa.slotFactor.toFixed(3)}`);
  assert.ok(pausa.stopsSec > 0 && pausa.stopsSec <= NIGHT.stopsMaxSec / 2, `and a one-off stop, a round ago: ${pausa.stopsSec.toFixed(0)} s a round`);
});

test('intros (not the welcome), Celebrations and Breaks against their countdowns', () => {
  const l = learn([{ introSec: 600 }, { introSec: 120, celebrationSec: 110, breakSec: 300 }, { introSec: 120, celebrationSec: 110, breakSec: 300 }, { introSec: 120 }]);
  assert.ok(l.introSec > 90 && l.introSec < 120, `the intros after the welcome: ${l.introSec.toFixed(0)} s`);
  assert.equal(l.introSec, learn([{ introSec: 30 }, { introSec: 120 }, { introSec: 120 }, { introSec: 120 }]).introSec, "the 10-minute welcome isn't one");
  assert.ok(l.celebrationSec > 70, `Celebrations: ${l.celebrationSec.toFixed(0)} s`);
  assert.ok(l.breakOverSec > 60, `Breaks 2 minutes over their 3: +${l.breakOverSec.toFixed(0)} s`);
  // A Throw's Break never teaches the normal ones.
  const learner = new NightLearner();
  for (const e of journalOf([{ breakSec: 900 }, {}])) learner.observe(e);
  assert.equal(learner.learned({ plannedSec: () => 600, isThrow: (n) => n === 1 }).breakOverSec, 0);
});

test("one very long Break, Check or stop is a one-off: the later ones move by at most about its clip", () => {
  const prior = priorLearned();
  const longBreak = learn([{ breakSec: 180 + 15 * 60 }, {}]);
  assert.ok(longBreak.breakOverSec > 0 && longBreak.breakOverSec <= NIGHT.breakOverMaxSec / 2 + 1e-9, `a Break 15 minutes over: later ones +${longBreak.breakOverSec.toFixed(0)} s`);
  const longCheck = learn([{ checkSec: 600 }]);
  assert.ok(longCheck.checkSec - prior.checkSec <= ((NIGHT.roundTimeMaxFactor - 1) * prior.checkSec) / 2 + 1e-9, `a 10-minute Check: later ones +${(longCheck.checkSec - prior.checkSec).toFixed(0)} s`);
  const longStop = learn([{ stopAt: [20, 900] }]);
  assert.ok(longStop.stopsSec <= NIGHT.stopsMaxSec / 2 + 1e-9, `a 15-minute Pausa: later rounds +${longStop.stopsSec.toFixed(0)} s`);
});

test('the welcome has its own allowance (SCHEDULE.welcomeSec), never the intros\' and never learned', () => {
  const rounds = roundsToCome(['normal', 'normal']);
  const at = (now: Parameters<typeof nightWalk>[0]['now'], rs = rounds) => nightWalk({ nowMs: START, now, rounds: rs, breaks: [{ plannedSec: 180, throw: false }, null], learned: priorLearned() });
  const doors = at({ at: 'before', startMs: START });
  const later = at({ at: 'before', startMs: START }, rounds.map((r) => ({ ...r, number: r.number + 1 })));
  assert.equal(doors.endMs - later.endMs, 1000 * (SCHEDULE.welcomeSec - SCHEDULE.introSec), "round 1's intro: the welcome");
  assert.equal(SCHEDULE.welcomeSec, 300);
});

test("the rounds as they went (the consoles' schedule.played): each intro's start and its Celebration's end, the one begun last still open", () => {
  const minutes = (learner: NightLearner) => learner.playedRounds().map((r) => [r.number, r.startMs === null ? null : (r.startMs - START) / MIN, r.endMs === null ? null : (r.endMs - START) / MIN]);
  const night = journalOf([{ songs: 5, ratio: 1, lineStopSec: 40, checkSec: 80, celebrationSec: 60, introSec: 124, breakSec: 180 }, { songs: 5, ratio: 1, lineAt: 9 }]);
  const learner = new NightLearner();
  assert.deepEqual(minutes(learner), [], 'the doors');
  const inQuina2 = night.findIndex((e) => e.kind === 'song.landed' && e.round === 2);
  for (const e of night.slice(0, inQuina2 + 1)) learner.observe(e);
  // 124 s of intro, 4 gaps of 14 s, an 80 s Check and a 60 s Celebration; then the Break's 3 minutes.
  assert.deepEqual(minutes(learner), [[1, 0, 320 / 60], [2, 500 / 60, null]], 'in Quina 2');

  // Quina 2's intro, before its Shuffle, and Enrere back to the Break: it hasn't begun.
  const intro = new NightLearner();
  const atIntro = night.findIndex((e) => e.kind === 'scene.changed' && e.scene === 'roundStart' && e.round === 2);
  for (const e of night.slice(0, atIntro + 1)) intro.observe(e);
  assert.deepEqual(minutes(intro).at(-1), [2, 500 / 60, null]);
  intro.observe({ gameId: 'g', seq: 999, atMs: START + 9 * MIN, kind: 'scene.changed', scene: 'interval', round: 1, roundKind: 'normal', sinceMs: START } as JournalEntry);
  assert.deepEqual(minutes(intro), [[1, 0, 320 / 60]], 'and Quina 1 keeps its first end');

  // A replacement laptop resumed by hand from a round's code never saw it start.
  const byHand = new NightLearner();
  byHand.observe({ gameId: 'g', seq: 1, atMs: START, kind: 'round.resumed', round: 4, roundKind: 'normal', queue: [1, 2, 3], position: 1, settings: SETTINGS } as unknown as JournalEntry);
  assert.deepEqual(byHand.playedRounds(), [{ number: 4, startMs: null, endMs: null }]);
});

// ---- the steer
/** A walk's normal rounds to come (46 songs at 14 s, cards in play), as the night's forecast counts them. */
function roundsToCome(kinds: RoundKind[], steerable = true): NightRound[] {
  return kinds.map((kind, i) => {
    const pace = kind === 'special' ? PACE.specialSec : PACE.defaultSec;
    return { number: i + 1, kind, songs: 46, landed: 0, firstPlays: 0, pace, gaps: gapsOf(kind, { pace, auto: false, cards: 200 }), steerable: steerable && kind === 'normal', lineDone: kind === 'desgraciat' };
  });
}
const walkArgs = (kinds: RoundKind[], steerable = true) => {
  const rounds = roundsToCome(kinds, steerable);
  return { nowMs: START, now: { at: 'before' as const, startMs: START }, rounds, breaks: rounds.map((_, i) => (i < rounds.length - 1 ? { plannedSec: 180, throw: false } : null)), learned: priorLearned() };
};

test('late: faster normal songs and shorter Breaks; early: the opposite; within their limits', () => {
  const args = walkArgs(KINDS_2026);
  const unsteered = nightWalk(args);
  const late = steerToTarget(unsteered, unsteered.endMs - 10 * MIN);
  const early = steerToTarget(unsteered, unsteered.endMs + 10 * MIN);
  assert.ok(late > 0 && late < 1 && early < 0 && early > -1, `late ${late.toFixed(2)}, early ${early.toFixed(2)}`);
  assert.ok(steerFactor(late) < 1 && steerBreakSec(late, 180) < 180, 'late: faster, shorter');
  assert.ok(steerFactor(early) > 1 && steerBreakSec(early, 180) > 180, 'early: slower, longer');
  // The steered walk ends at the target.
  assert.ok(Math.abs(nightWalk({ ...args, steer: late }).endMs - (unsteered.endMs - 10 * MIN)) < 1000);
  // Far off: as far as the levers go, never beyond.
  assert.equal(steerToTarget(unsteered, unsteered.endMs - 120 * MIN), 2);
  assert.deepEqual([steerFactor(1), steerBreakSec(1, 180), steerFactor(-1), steerBreakSec(-1, 180)], [PACE.nudgeLimits[0], 60, PACE.nudgeLimits[1], 300]);
});

test('the deadband keeps the steer; beyond it, it moves one landing step at a time', () => {
  const args = walkArgs(KINDS_2026);
  const unsteered = nightWalk(args);
  const within = nextSteer({ current: 0, unsteered, steered: unsteered, targetEndMs: unsteered.endMs - (NIGHT.deadbandSec - 10) * 1000, maxStep: Infinity });
  assert.equal(within, 0, 'within the deadband: as it is');
  const step = steerStepPerSong();
  const moved = nextSteer({ current: 0, unsteered, steered: unsteered, targetEndMs: unsteered.endMs - 20 * MIN, maxStep: step });
  assert.ok(Math.abs(moved - step) < 1e-12);
  assert.ok(Math.abs(1 - steerFactor(moved) - NIGHT.steerStepPerSong) < 1e-12, 'about 3% of the Pace a landing');
  assert.ok(nextSteer({ current: 0, unsteered, steered: unsteered, targetEndMs: unsteered.endMs - 20 * MIN, maxStep: Infinity }) > step, 'out of play, straight to it');
});

test('never the Desgraciat, the Especial or a Throw: their songs and minutes are no lever', () => {
  const special = walkArgs(['desgraciat', 'special']);
  const w = nightWalk(special);
  assert.deepEqual([w.steerSongSec, w.breakDownSec + w.breakUpSec > 0], [0, true], 'only the Break between them');
  const thrown = nightWalk({ ...special, breaks: [{ plannedSec: 600, throw: true }, null] });
  assert.equal(thrown.gearSec, 600 - NIGHT.throwMinSec, "only the second gear, on the Throw's Break");
  // The Phases late and final never take the nudge (pace.ts slotSec).
  assert.equal(slotSec({ pace: 14, phase: 'late', nudge: 0.7 }), slotSec({ pace: 14, phase: 'late' }));
  assert.equal(slotSec({ pace: 14, phase: 'early', nudge: 0.7 }), 14 * 0.7);
});

test('the second gear: only once the first is at its limit, on the last songs and the Descans', () => {
  const args = walkArgs(KINDS_2026);
  args.breaks[5] = { plannedSec: 600, throw: true };
  const unsteered = nightWalk(args);
  const [lo] = PACE.nudgeLimits;
  const first = (1 - lo) * unsteered.steerSongSec + unsteered.breakDownSec;
  assert.ok(Math.abs(steerToTarget(unsteered, unsteered.endMs - 1000 * first) - 1) < 1e-9, 'the first gear, whole');
  assert.deepEqual([lateFactor(1), steerThrowSec(1, 600)], [1, 600], 'nothing of the second yet');
  const u = steerToTarget(unsteered, unsteered.endMs - 1000 * (first + unsteered.gearSec / 2));
  assert.ok(Math.abs(u - 1.5) < 1e-9, `half of it: ${u}`);
  assert.ok(Math.abs(nightWalk({ ...args, steer: u }).endMs - (unsteered.endMs - 1000 * (first + unsteered.gearSec / 2))) < 1000, 'and the walk ends at the target');
  assert.deepEqual([lateFactor(2), steerThrowSec(2, 600), steerFactor(2), steerBreakSec(2, 120)], [PACE.lateGear, NIGHT.throwMinSec, lo, 60]);
  assert.equal(steerThrowSec(2, 300), 300, 'a Throw planned shorter than its least keeps its minutes');
  assert.deepEqual([lateFactor(-1), steerThrowSec(-1, 600)], [1, 600], 'early: never longer');
  // Not kept, inside the deadband, on a night that would end early with it; one that ends a little late keeps it.
  const steered = nightWalk({ ...args, steer: 1.5 });
  const next = (offSec: number) => nextSteer({ current: 1.5, unsteered, steered, targetEndMs: steered.endMs + 1000 * offSec, maxStep: Infinity });
  assert.ok(next(60) < 1.5, 'early: eased');
  assert.equal(next(-60), 1.5, 'late, within the deadband: as it is');
  // Nothing left to steer: no gear at all.
  const none = nightWalk(walkArgs(['special']));
  assert.equal(steerToTarget(none, none.endMs - 10 * MIN), 0);
  // The late Phases' songs: down to a plain slot; one that probably completes a card keeps its room to shout.
  assert.equal(slotSec({ pace: 14, phase: 'late' }), 17.5);
  assert.equal(slotSec({ pace: 14, phase: 'late', late: PACE.lateGear }), 14);
  assert.equal(slotSec({ pace: 14, phase: 'final', late: PACE.lateGear, minStretch: PACE.completionStretch }), 21);
  assert.equal(slotSec({ pace: 14, phase: 'early', late: PACE.lateGear }), 14);
});

// ---- the Show
dataTest('a Pace picked by hand lasts its round: Auto comes back by itself at its Break, or at the next intro without one', () => {
  const night = () => {
    const h = setup({ seed: 5, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
    const plan = nightPlan2026(h.env.nowMs());
    h.show.setPlan(plan);
    return { h, plan };
  };
  const { h, plan } = night();
  // Picked in Quina 1, forgotten: at its Break Auto is back, journaled.
  const run = runNight(h, plan, { introSec: (n) => (n === 1 ? 30 : 20), lineCheckSec: () => (h.show.game.paceLocked || h.send('setPace', { pace: 21 }), 40) }, { stopAfter: 1 });
  assert.deepEqual([h.show.scene, h.show.game.paceLocked, h.show.game.pace], ['interval', false, PACE.defaultSec]);
  const last = run.journal.findLast((e) => e.kind === 'settings.changed');
  assert.equal(last?.kind === 'settings.changed' && last.settings.paceLocked, false);
  // Picked in the Break, it is Quina 2's: it stays through its intro, a restart, its Shuffle and its songs.
  h.send('setPace', { pace: 17 });
  const journal = [...run.journal, ...h.log.flatMap((e) => (e.type === 'journal' ? [e.entry] : []))];
  const r = setup({ seed: 5, cards: allCards, cardsInPlay: '1-300, 500-700', restore: replayJournal(journal), restoreJournal: journal, startSec: 0.5, epochMs: h.env.nowMs() - 500 });
  r.show.setPlan(plan);
  for (const x of [h, r]) {
    x.send('roundIntro', { number: 2, kind: 'normal' });
    assert.deepEqual([x.show.game.paceLocked, x.show.game.pace], [true, 17], 'kept for the round it was picked for');
    x.send('newRound', { number: 2, kind: 'normal' });
    assert.deepEqual([x.show.game.paceLocked, x.show.game.pace], [true, 17]);
  }
  // To another round's intro with no Break between (the night ended by mistake, and taken up again): Auto too.
  h.send('endGame');
  h.send('roundIntro', { number: 3, kind: 'normal' });
  assert.deepEqual([h.show.scene, h.show.game.paceLocked], ['roundStart', false]);
});

dataTest('a Pace by hand counts for its round only in the forecast: the phones and the console never expect it all night', () => {
  const h = setup({ seed: 5, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  h.show.setPlan(nightPlan2026(h.env.nowMs()));
  h.send('unlock');
  h.send('roundIntro', { number: 1, kind: 'normal' });
  h.advance(240);
  h.send('newRound', { number: 1, kind: 'normal' });
  h.advance(10);
  h.send('next');
  h.until(() => h.show.position === 4 && h.show.status === 'playing', 200);
  const offMin = () => (h.show.snapshot().schedule.night!.public.endMs - h.show.snapshot().schedule.night!.targetEndMs) / MIN;
  assert.ok(Math.abs(offMin()) < 5, `in Auto: ${offMin().toFixed(1)}`);
  for (const pace of [21, 11]) {
    h.send('setPace', { pace });
    assert.ok(Math.abs(offMin()) < 5, `${pace} s by hand: ${offMin().toFixed(1)} min from the target (it said +45 and −36)`);
  }
});

dataTest("the Especial's own Pace in «Auto» (PACE.specialSec); a Pace picked by hand stays; by hand, no steer", () => {
  const h = setup({ seed: 2, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  h.show.setPlan(nightPlan2026(h.env.nowMs()));
  h.send('unlock');
  h.send('roundIntro', { number: 12, kind: 'special' });
  assert.equal(h.show.snapshot().pace.defaultSec, PACE.specialSec, 'the console names it');
  h.send('newRound', { number: 12, kind: 'special' });
  assert.equal(h.show.game.pace, PACE.specialSec);
  h.send('setPace', { auto: true });
  assert.equal(h.show.game.pace, PACE.specialSec);
  const byHand = setup({ seed: 2, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false, settings: { pace: 12, paceLocked: true } });
  byHand.show.setPlan(nightPlan2026(byHand.env.nowMs() - 60 * MIN)); // an hour late
  byHand.send('unlock');
  byHand.send('roundIntro', { number: 1, kind: 'normal' });
  byHand.send('newRound', { number: 1, kind: 'normal' });
  assert.equal(byHand.show.game.pace, 12);
  const night = byHand.show.snapshot().schedule.night!;
  assert.deepEqual([night.steer, byHand.show.nudge], [null, 1], 'a Pace picked by hand never changes by itself (Q35)');
  assert.ok(night.steeredEndMs > night.targetEndMs + 10 * MIN, 'an hour late is more than Auto can win back once this round is over');
  // What Auto would do all the same (the console's white «Auto ↑ 20%»): as fast as it goes, the next Break at a minute.
  assert.deepEqual(night.wouldSteer, { paceFactor: PACE.nudgeLimits[0], breakSec: NIGHT.breakLimitsSec[0] });
  byHand.send('setPace', { auto: true });
  const auto = byHand.show.snapshot().schedule.night!;
  assert.equal(auto.wouldSteer, null, 'in Auto, `steer` says it');
  assert.ok(auto.steer !== null);
});

dataTest("what Auto would do by hand is what it does once switched on: the same steer", () => {
  const h = setup({ seed: 2, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false, settings: { pace: 21, paceLocked: true } });
  h.show.setPlan(nightPlan2026(h.env.nowMs() - 20 * MIN)); // the doors 20 minutes late
  h.send('unlock');
  const would = h.show.snapshot().schedule.night!.wouldSteer!;
  assert.ok(would.paceFactor < 1, `×${would.paceFactor}`);
  h.send('setPace', { auto: true });
  assert.deepEqual(h.show.snapshot().schedule.night!.steer, would, 'at the doors Auto goes straight to it');
});

dataTest("a Break Auto steered says so while its end is Auto's (interval.steered), across a restart and Enrere; moved by hand, no more", () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  const plan = nightPlan2026(h.env.nowMs());
  h.show.setPlan(plan);
  const run = runNight(h, plan, { doorsSec: 20 * 60 }, { stopAfter: 1 }); // 20 minutes late: a shorter Break
  assert.equal(h.show.scene, 'interval');
  const i = h.show.snapshot().interval!;
  assert.ok(i.steered && i.steered.sec < i.steered.plannedSec && i.steered.plannedSec === 120, JSON.stringify(i));
  assert.equal(i.guideEndMs - i.sinceMs, 1000 * i.steered!.sec);
  const journal = [...run.journal];
  const r = setup({ seed: 3, cards: allCards, cardsInPlay: '1-300, 500-700', restore: replayJournal(journal), restoreJournal: journal, startSec: 0.5, epochMs: h.env.nowMs() - 500 });
  r.show.setPlan(plan);
  assert.deepEqual(r.show.snapshot().interval?.steered, i.steered, 'a restart keeps it');
  h.send('roundIntro', { number: 2, kind: 'normal' });
  h.send('back');
  assert.deepEqual(h.show.snapshot().interval?.steered, i.steered, 'Enrere at the intro brings it back');
  h.send('intervalEnd', { endMs: i.guideEndMs + MIN });
  assert.equal(h.show.snapshot().interval?.steered, undefined, 'the presenters moved it');
});

dataTest("the phones' timetable never reads the Queue: the same cards with another Queue, the same times", () => {
  const h = setup({ seed: 5, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  h.show.setPlan(nightPlan2026(h.env.nowMs()));
  h.send('unlock');
  h.send('roundIntro', { number: 1, kind: 'normal' });
  h.send('newRound', { number: 1, kind: 'normal' });
  h.advance(10);
  h.send('next');
  h.until(() => h.show.position === 4 && h.show.status === 'playing', 300);
  const before = h.show.snapshot().schedule;
  const args = h.show.nightArgs(true);
  // Another Queue from the next song on: another first Bingo, other first plays.
  const rest = h.show.queue.slice(5);
  h.show.queue = [...h.show.queue.slice(0, 5), ...rest.reverse()];
  h.show.rebuildPhase({ songsMove: 'none' });
  const after = h.show.snapshot().schedule;
  assert.notEqual(after.roundEndMs, before.roundEndMs, "the console's flag counts the Queue");
  assert.deepEqual(after.night?.public, before.night?.public, 'the phones never do');
  assert.deepEqual(h.show.nightArgs(true), args, "nor Auto's steer, which steers from the same walk");
});

dataTest('a restarted show learns the same from its journal', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  const plan = nightPlan2026(h.env.nowMs());
  h.show.setPlan(plan);
  const run = runNight(h, plan, { checkSec: (n) => (n === 2 ? 200 : 85), breakSec: (_, c) => c + 90 }, { stopAfter: 3 });
  assert.equal(h.show.scene, 'interval');
  const fresh = new NightLearner();
  for (const e of run.journal) fresh.observe(e);
  const learned = h.show.learned();
  assert.ok(learned.rounds === 3 && learned.songs > 100, JSON.stringify(learned));
  assert.deepEqual(fresh.learned({ plannedSec: () => 120, isThrow: (n) => n === 6 }), learned);
  const nowMs = h.env.nowMs();
  const r = setup({ seed: 3, cards: allCards, cardsInPlay: '1-300, 500-700', restore: replayJournal(run.journal), restoreJournal: run.journal, startSec: 0.5, epochMs: nowMs - 500 });
  r.show.setPlan(plan);
  assert.deepEqual(r.show.learned(), learned);
  assert.deepEqual(r.show.snapshot().schedule.night?.learned, h.show.snapshot().schedule.night?.learned);
  assert.deepEqual(r.show.snapshot().schedule.played, h.show.snapshot().schedule.played, "and the consoles still have the rounds' real times");
  assert.equal(r.show.snapshot().schedule.played?.length, 3);
});

dataTest("a restart keeps Auto's steer: the first one worked out with the plan goes straight back to it", () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  const plan = nightPlan2026(h.env.nowMs());
  h.show.setPlan(plan);
  const run = runNight(h, plan, { doorsSec: 70 * 60 }, { stopAfter: 2 }); // 70 minutes late: Auto as fast as it goes
  h.advance(60);
  h.send('roundIntro', { number: 3, kind: 'normal' });
  h.send('newRound', { number: 3, kind: 'normal' });
  h.advance(10);
  h.send('next');
  h.until(() => h.show.position === 5 && h.show.status === 'playing', 300);
  assert.equal(h.show.steer, 2, 'maxed before the restart, second gear and all');
  const journal = [...run.journal, ...h.log.flatMap((e) => (e.type === 'journal' ? [e.entry] : []))];
  const r = setup({ seed: 3, cards: allCards, cardsInPlay: '1-300, 500-700', restore: replayJournal(journal), restoreJournal: journal, startSec: 0.5, epochMs: h.env.nowMs() - 500 });
  assert.equal(r.show.nightTargetMs(), null, 'the plan comes after the replay');
  r.show.setPlan(plan);
  assert.equal(r.show.steer, h.show.steer, 'the same steer at once');
  assert.equal(r.show.snapshot().schedule.night?.steer?.paceFactor, h.show.snapshot().schedule.night?.steer?.paceFactor);
});

dataTest('a long Break reaches the phones while it goes on: a state at least every 30 s once their timetable moves', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false });
  const plan = nightPlan2026(h.env.nowMs(), ['normal', 'normal']);
  h.show.setPlan(plan);
  const states: number[] = [];
  const emit = h.show.emit.bind(h.show);
  h.show.emit = (event) => {
    if (event.type === 'state') states.push(h.env.nowMs());
    emit(event);
  };
  let breakAt = { from: 0, guideEnd: 0, to: 0 };
  runNight(h, plan, {
    breakSec: (_, countdown) => {
      breakAt = { from: h.env.nowMs(), guideEnd: h.env.nowMs() + 1000 * countdown, to: h.env.nowMs() + 1000 * (countdown + 600) };
      return countdown + 600;
    },
  });
  const during = states.filter((t) => t > breakAt.guideEnd + 30_000 && t < breakAt.to);
  const gaps = during.slice(1).map((t, i) => t - during[i]!);
  assert.ok(during.length >= 18 && Math.max(...gaps) <= 31_000, `${during.length} states in the 10 minutes over, the longest gap ${Math.max(...gaps) / 1000} s`);
  const calm = states.filter((t) => t > breakAt.from + 5_000 && t < breakAt.guideEnd);
  assert.ok(calm.length <= 4, `while the countdown runs, nothing moves: ${calm.length} states`);
});

// ---- whole nights on this year's repertoire, cards and plan (10–20 s each): 18:00 to 22:00 (D672)
interface Night {
  run: NightRun;
  startMs: number;
  /** When it ended against its target, in minutes (positive: late). */
  offMin: number;
  /** Auto's factor on the normal rounds' early and mid songs: the least, and their mean. */
  least: number;
  mean: number;
  /** The normal Breaks' countdowns, in s. */
  breaks: number[];
  text: string;
}

/** A night that takes what the forecast allows (AS_ALLOWED) but for the minutes lost at the welcome and in some Breaks. */
function wholeNight(lost: { welcomeMin?: number; breakMin?: Readonly<Record<number, number>>; handPaceIn?: number } = {}): Night {
  const h = setup2026({ seed: 11 });
  const startMs = h.env.nowMs() + MIN;
  const plan = plan2026(startMs);
  h.show.setPlan(plan);
  const run = runNight(h, plan, {
    ...AS_ALLOWED,
    doorsSec: 60,
    introSec: (n) => {
      if (n === lost.handPaceIn) h.send('setPace', { pace: 14 });
      return AS_ALLOWED.introSec(n) + (n === 1 ? 60 * (lost.welcomeMin ?? 0) : 0);
    },
    breakSec: (n, countdown) => countdown + 60 * (lost.breakMin?.[n] ?? 0),
  });
  const offMin = (run.endMs - plannedEndMs(plan)!) / MIN;
  const steered = run.rounds.filter((r) => r.kind === 'normal').flatMap((r) => r.nudges.slice(0, Math.round(NIGHT.steerableShare * r.songs)));
  const breaks = run.breaks.filter((b) => b.afterRound !== 6).map((b) => b.countdownSec);
  const fmt = (ms: number) => ((ms - startMs) / MIN).toFixed(1);
  const text = `ended ${offMin.toFixed(1)} min from its target, Breaks ${breaks.map(Math.round).join(' ')} s\n`
    + run.rounds.map((r) => `${r.number} ${r.kind} ${fmt(r.introMs)}–${fmt(r.winMs)} min, ${r.songs} songs, gap ${r.meanGapSec.toFixed(1)} s ×${Math.min(...r.nudges).toFixed(2)}–${Math.max(...r.nudges).toFixed(2)}`).join('\n');
  for (const r of run.rounds.filter((x) => x.kind !== 'normal')) assert.ok(r.nudges.every((n) => n === 1), `${r.kind}: never steered\n${text}`);
  // The consoles' schedule.played: every round's intro and its Celebration's end, as they were.
  const played = h.show.snapshot().schedule.played!;
  assert.deepEqual(played.map((r) => [r.number, r.startMs]), run.rounds.map((r) => [r.number, r.introMs]));
  for (const [i, r] of played.entries()) assert.ok(r.endMs! > run.rounds[i]!.winMs && r.endMs! <= run.rounds[i]!.winMs + 90_000, `round ${r.number} ended ${(r.endMs! - run.rounds[i]!.winMs) / 1000} s after its win`);
  // The consoles' coming starts follow from the flag's end and lead to the moon's; the phones' (without the Queue) needn't.
  for (const s of run.samples) {
    const { coming, public: pub, steeredEndMs } = s.night;
    assert.deepEqual(coming!.map((r) => r.number), pub.rounds.map((r) => r.number));
    const times = [...(s.scene === 'play' ? [s.roundEndMs] : []), ...coming!.map((r) => r.startMs), steeredEndMs];
    for (const [i, t] of times.entries()) assert.ok(i === 0 || t > times[i - 1]!, `at ${fmt(s.atMs)}: ${times.map(fmt).join(' ')}`);
  }
  assert.equal(run.breaks.find((b) => b.afterRound === 6)?.countdownSec, 600, "the Throw's Descans keeps its 10 minutes");
  return { run, startMs, offMin, least: Math.min(...steered), mean: steered.reduce((a, b) => a + b, 0) / steered.length, breaks, text };
}

test2026('a night with no delays ends within 3 minutes of 22:00, Auto far from its limits; the planned times and the forecast hold all night', () => {
  const { run, startMs, offMin, least, breaks, text } = wholeNight();
  assert.ok(Math.abs(offMin) <= 3, text);
  assert.ok(least > 0.85 && Math.min(...breaks) > 1.25 * NIGHT.breakLimitsSec[0], `Auto barely works: ×${least.toFixed(2)}\n${text}`);
  // Each round starts about when the plan says (its Queue's chance moves a round's end by some 4 songs either way).
  const planned = plannedTimes(plan2026(startMs))!.starts;
  for (const r of run.rounds) assert.ok(Math.abs(r.introMs - planned.get(r.number)!) <= 7 * MIN, `round ${r.number}: ${((r.introMs - planned.get(r.number)!) / MIN).toFixed(1)} min from its planned start\n${text}`);
  for (const s of run.samples) assert.ok(Math.abs(s.night.steeredEndMs - run.endMs) <= 5 * MIN, `${((s.atMs - startMs) / MIN).toFixed(0)} min in, the forecast is ${((s.night.steeredEndMs - run.endMs) / MIN).toFixed(1)} min off`);
  // NIGHT.alignRatio: the engine's own gap over the slot it aimed at, nobody touching anything (no Claim in the gap).
  const ratios: number[] = [];
  for (const [i, e] of run.journal.entries()) {
    if (e.kind !== 'song.landed' || e.slotSec == null) continue;
    const k = run.journal.findLastIndex((x, j) => j < i && x.kind === 'song.landed' && x.round === e.round);
    if (k < 0 || run.journal.slice(k + 1, i).some((x) => x.kind.startsWith('claim') || x.kind === 'line.confirmed')) continue;
    ratios.push((e.atMs - run.journal[k]!.atMs) / 1000 / e.slotSec);
  }
  const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  assert.ok(ratios.length > 400 && Math.abs(mean - NIGHT.alignRatio) < 0.05, `${ratios.length} gaps, ×${mean.toFixed(3)} their aimed slots`);
});

test2026('12 minutes lost early (6 at the welcome, 6 in the Break after Quina 3): back within 3 minutes of 22:00', () => {
  const { offMin, mean, text } = wholeNight({ welcomeMin: 6, breakMin: { 3: 6 } });
  assert.ok(Math.abs(offMin) <= 3, text);
  // Over the night, not at its hottest: one of the last rounds may touch the limit for a while, by the chance of its Queue.
  assert.ok(mean > PACE.nudgeLimits[0] + 0.1, `with room left: ×${mean.toFixed(2)}\n${text}`);
});

test2026('25 minutes lost (10 at the welcome, 8 after Quina 3, 7 after Quina 7): ends by about 22:10, the Especial never rushed', () => {
  const { run, offMin, text } = wholeNight({ welcomeMin: 10, breakMin: { 3: 8, 8: 7 } });
  assert.ok(offMin <= 10, text);
  const gapOf = (kind: RoundKind) => Math.min(...run.rounds.filter((r) => r.kind === kind).map((r) => r.meanGapSec));
  assert.ok(gapOf('special') > 1.15 * gapOf('normal'), `the Especial's songs ${gapOf('special').toFixed(1)} s against ${gapOf('normal').toFixed(1)} s\n${text}`);
});

test2026('12 minutes lost early, and the Pace touched once at Quina 4 and forgotten: still about 22:00 (it was 17 minutes late when a hand Pace stayed)', () => {
  const { run, offMin, text } = wholeNight({ welcomeMin: 6, breakMin: { 3: 6 }, handPaceIn: 4 });
  assert.ok(Math.abs(offMin) <= 4, text);
  assert.ok(run.rounds[3]!.nudges.every((n) => n === 1) && run.rounds[4]!.nudges.some((n) => n < 1), `by hand in Quina 4 only\n${text}`);
});

dataTest('early rehearsal keeps the same Auto marker through a drag, another landing and Auto', () => {
  const h = setup({ seed: 2, cards: allCards, cardsInPlay: '1-300', shuffled: false, settings: { autoAdvance: false } });
  h.show.setPlan(nightPlan2026(h.env.nowMs() + 8 * 24 * 60 * MIN));
  h.send('unlock');
  h.send('roundIntro', { number: 1, kind: 'normal' });
  h.send('newRound', { number: 1, kind: 'normal' });
  h.until(() => !h.show.shuffle);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const read = () => h.show.snapshot().schedule.night!;
  const before = read().steer;
  assert.ok(before);
  h.send('setPace', { pace: 21 });
  assert.deepEqual(read().wouldSteer, before);
  h.send('next');
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
  const mark = read().wouldSteer;
  h.send('setPace', { auto: true });
  assert.deepEqual(read().steer, mark);
});
