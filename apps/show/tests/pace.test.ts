import test from 'node:test';
import assert from 'node:assert/strict';
import { spinWindow, slotSec, autoPressAt, alignedPress, driftNudge, scheduleEstimate, SPIN_LIMITS, PACE_PRESETS, roundLengthSec } from '../engine/src/plan/pace.ts';
import { PACE } from '../engine/src/config.ts';
import type { PhraseGrid } from '../engine/src/plan/pace.ts';
import { firstPlaySec } from '@quina/protocol';

/** A steady song that landed on its hook at 0: a downbeat every `bar` seconds, phrases counted from it. */
function steadyGrid(bar: number, { phrases = true } = {}): PhraseGrid {
  const downbeats = Array.from({ length: 100 }, (_, index) => ({ index, pos: index * bar, ctxTime: index * bar }));
  return {
    downbeatsBetween: (t0, t1) => downbeats.filter((d) => d.ctxTime >= t0 && d.ctxTime <= t1),
    phraseClass: (index) => (!phrases ? 'bar' : index % 8 === 0 ? 'phrase8' : index % 4 === 0 ? 'phrase4' : 'bar'),
  };
}

test('the Spin is about half the Pace, inside 3–11 s', () => {
  assert.equal(spinWindow({ pace: 14, phase: 'early' }).dTarget, 7);
  assert.equal(spinWindow({ pace: 22, phase: 'mid' }).dTarget, 11);
  assert.equal(spinWindow({ pace: 11, phase: 'early' }).dTarget, 5.5);
  assert.equal(spinWindow({ pace: 4, phase: 'early' }).dTarget, 3);
  for (const pace of [...PACE_PRESETS, 8, 60]) {
    for (const phase of ['early', 'mid', 'late', 'final']) {
      const w = spinWindow({ pace, phase });
      assert.ok(w.dMin >= SPIN_LIMITS[0] && w.dMax <= SPIN_LIMITS[1] && w.dMin <= w.dTarget && w.dTarget <= w.dMax, JSON.stringify(w));
    }
  }
});

test('late phases stretch the slot, a landing that completes a card by 50%, early and mid do not', () => {
  assert.equal(slotSec({ pace: 14, phase: 'early' }), 14);
  assert.ok(slotSec({ pace: 14, phase: 'late' }) > 14);
  assert.ok(slotSec({ pace: 14, phase: 'final' }) > 14);
  assert.equal(slotSec({ pace: 14, phase: 'final', minStretch: 1.5 }), 21);
  assert.equal(slotSec({ pace: 14, phase: 'early', minStretch: 1.5 }), 21);
  // The Spin itself keeps its normal length: the stretch is extra time on the landed song.
  const plain = autoPressAt({ landedAt: 0, pace: 14, phase: 'final' });
  const stretched = autoPressAt({ landedAt: 0, pace: 14, phase: 'final', minStretch: 1.5 });
  assert.ok(Math.abs(stretched - plain - (21 - slotSec({ pace: 14, phase: 'final' }))) < 1e-9);
});

test('auto-advance presses so landing to landing is one slot', () => {
  const at = autoPressAt({ landedAt: 100, pace: 14, phase: 'early' });
  assert.equal(at + spinWindow({ pace: 14, phase: 'early' }).dTarget, 114);
  // The landed song always plays alone for a moment, even at very short paces.
  assert.ok(autoPressAt({ landedAt: 100, pace: 6, phase: 'early' }) >= 102);
});

test('Drift nudges stay between 70% and 120%, only early/mid, only in Auto (never a Pace picked by hand)', () => {
  assert.equal(driftNudge({ driftSec: 600, position: 10, pace: 14, phase: 'early', cards: 0 }), 0.7);
  assert.equal(driftNudge({ driftSec: -600, position: 10, pace: 14, phase: 'mid', cards: 0 }), 1.2);
  assert.equal(driftNudge({ driftSec: 600, position: 10, pace: 14, phase: 'late', cards: 0 }), 1);
  assert.equal(driftNudge({ driftSec: 600, position: 10, pace: 14, phase: 'early', auto: false, cards: 0 }), 1);
  const small = driftNudge({ driftSec: 30, position: 10, pace: 14, phase: 'early', cards: 0 });
  assert.ok(small < 1 && small > 0.9);
});

test('schedule: a round started on its target has no Drift, and later rounds add up', () => {
  const nowMs = 1_000_000;
  const pace = PACE.defaultSec;
  const round = { number: 1, targetEndMs: nowMs + 1000 * roundLengthSec({ pace, auto: true, cards: 0 }), cards: 0 };
  const later = { kinds: ['normal', 'normal'] as const, cards: [0, 0], intervalSec: 150, throwsSec: 0 };
  const est = scheduleEstimate({ nowMs, round, game: {}, position: -1, pace, phase: 'early', lineConfirmed: false, later: { ...later, kinds: [...later.kinds] } });
  assert.ok(Math.abs(est.roundDriftSec) < 0.05 * roundLengthSec({ pace, auto: true, cards: 0 }), `drift ${est.roundDriftSec}`);
  assert.ok(est.gameEndMs > est.roundEndMs + 2 * 1000 * roundLengthSec({ pace: 14, auto: true, cards: 0 }));
  assert.equal(est.gameDriftSec, null);
});

test('auto-advance lands on the phrase boundary nearest the slot: 8 bars first, else 4, timed back by the Spin', () => {
  const base = { idealLandAt: 14, slot: 14, dTarget: 7, earliestPress: 2, latestLand: 200, lookaheadSec: 0.08 };
  // 120 bpm, Pace 14: the 8-bar boundary at 16 s (×0.75–1.4 is 10.5–19.6 s); the press comes a Spin before it.
  const at16 = alignedPress({ grid: steadyGrid(2), ...base });
  assert.deepEqual(at16 && { landAt: at16.landAt, index: at16.index }, { landAt: 16, index: 8 });
  assert.ok(at16 && Math.abs(at16.pressAt - (16 - 7 - 0.08)) < 1e-9);
  // Pace 22: no 8-bar boundary in 16.5–30.8 s, so the 4-bar one at 24 s.
  assert.equal(alignedPress({ grid: steadyGrid(2), ...base, idealLandAt: 22, slot: 22, dTarget: 11 })?.landAt, 24);
  // An 8-bar boundary far from the slot loses to a much nearer 4-bar one: 30.4 s against 22.8 s for a 22 s slot.
  assert.ok(Math.abs((alignedPress({ grid: steadyGrid(1.9), ...base, idealLandAt: 22, slot: 22, dTarget: 11 })?.landAt ?? 0) - 22.8) < 1e-9);
  // A slow song whose phrases straddle the range (9.6 s and 19.2 s around 9.75–18.2 s): the nearest just outside it.
  assert.ok(Math.abs((alignedPress({ grid: steadyGrid(2.4), ...base, idealLandAt: 13, slot: 13 })?.landAt ?? 0) - 9.6) < 1e-9);
  // A slot stretched for a Claim is a minimum: 21 s lands on 24 s, never on 16 s.
  assert.equal(alignedPress({ grid: steadyGrid(2), ...base, idealLandAt: 21, slot: 21, minShare: 1 })?.landAt, 24);
  // Nothing fits: the song ends first, or there are no phrases to count (no landed hook).
  assert.equal(alignedPress({ grid: steadyGrid(2), ...base, latestLand: 6 }), null);
  assert.equal(alignedPress({ grid: steadyGrid(2, { phrases: false }), ...base }), null);
});

test('the Schedule follows the plan: each round by its kind, the planned Interval, and the breaks still to come', () => {
  const nowMs = 1_700_000_000_000;
  const round = { number: 2, targetEndMs: null, cards: 0 };
  const base = { nowMs, round, game: {}, position: 9, pace: 14, phase: 'early', lineConfirmed: false } as const;
  // Without a plan only the round in play counts (the night's rounds are the plan's, whats-left 1.2).
  const bare = scheduleEstimate(base);
  assert.equal(bare.gameEndMs, bare.roundEndMs);
  const none = scheduleEstimate({ ...base, later: { kinds: ['normal', 'normal'], cards: [0, 0], intervalSec: 150, throwsSec: 0 } });
  assert.ok(none.gameEndMs > bare.gameEndMs + 2 * 150_000, 'two normal rounds and their Intervals');
  const withBreak = scheduleEstimate({ ...base, later: { kinds: ['normal', 'normal'], cards: [0, 0], intervalSec: 150, throwsSec: 300 } });
  assert.equal(withBreak.gameEndMs - none.gameEndMs, 300_000, 'a 5-minute break moves the end 5 minutes');
  const desgraciat = scheduleEstimate({ ...base, later: { kinds: ['desgraciat', 'normal'], cards: [0, 0], intervalSec: 150, throwsSec: 0 } });
  assert.ok(desgraciat.gameEndMs < none.gameEndMs, 'a Desgraciat round is shorter');
  assert.ok(roundLengthSec({ pace: 14, auto: true, kind: 'desgraciat', cards: 0 }) < roundLengthSec({ pace: 14, auto: true, cards: 0 }) * 0.6, '24 songs and no Line, against 50 songs');
  // The current round, when it is the Desgraciat: fewer songs left, no Line to check.
  const now = scheduleEstimate({ ...base, round: { ...round, kind: 'desgraciat' }, later: { kinds: [], cards: [], intervalSec: 150, throwsSec: 0 } });
  assert.ok(now.roundEndMs < none.roundEndMs);
  assert.equal(now.roundEndMs, now.gameEndMs, 'the last round');
});

test("Auto's fastest (70%, D672): a repeat's 9.8 s still has its Spin, the song on its own and a phrase to land on", () => {
  const [least] = PACE.nudgeLimits;
  assert.equal(least, 0.7);
  for (const pace of [PACE.defaultSec, firstPlaySec(PACE.defaultSec)]) {
    const { slot, dTarget } = spinWindow({ pace, phase: 'early', nudge: least });
    assert.ok(dTarget > SPIN_LIMITS[0] + 1 && slot - dTarget >= 2 * PACE.minSoloSec, `${slot.toFixed(1)} s: a ${dTarget.toFixed(1)} s Spin, ${(slot - dTarget).toFixed(1)} s on its own`);
  }
  // 2026's songs, from the fastest one's 4 bars to the slowest's (3.0–11.4 s): always a boundary, never mid-phrase.
  const slot = PACE.defaultSec * least;
  for (const phrase of [3, 5, 6.5, 7.6, 8.5, 10, 11.4]) {
    const at = alignedPress({ grid: steadyGrid(phrase / 4), idealLandAt: slot, slot, dTarget: slot / 2, earliestPress: PACE.minSoloSec, latestLand: 60, lookaheadSec: 0.08 });
    assert.ok(at && at.pressAt >= PACE.minSoloSec && at.landAt >= PACE.phraseSlotRangeWide[0] * slot && at.landAt <= PACE.phraseSlotRangeWide[1] * slot, `4 bars of ${phrase} s: ${JSON.stringify(at)}`);
  }
});
