// The Spin's fake-out (29 Nov, F4, the user's Mac app test: «I would like that the drumb sometimes makes a last second
// song change … but it corrects last moment, not always»; ANIMATIONS.md `fake-out`): some Spins nearly land on the card
// next to the song, then correct onto it at the very landing time. Since F61 (30 Nov: «more often the more temperature
// there is in the quina, maybe by segments, i want that in final it has 50% chance») the engine draws it by the round's
// Phase from the Spin's private plan seed (packages/rules/drum-solver.ts `fakeOutOf`) and the Spin carries the outcome to
// every screen (`spinMotion`'s `fakeOut`), so every projector and phone shows the same and none hears the Phase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drumRandom, PHASE_NAMES, type FakeOutSide } from '@quina/protocol';
import { FAKE_OUT, fakeOutOf, landedIndex, positionAt, solveSpin, spinMotion, velocityAt, type Solution } from '../../../packages/rules/drum-solver.ts';
import { dataTest } from './support/data.ts';
import { setup } from './support/harness.ts';
import { FLOW } from '../engine/src/config.ts';
import type { Effect } from '../engine/src/show/show.ts';

const mod = (a: number, n: number): number => ((a % n) + n) % n;

test('the fake-out by Phase: 10 % early, 20 % mid, 35 % late, 50 % in the final, either side alike, the same draw every time', () => {
  assert.deepEqual({ ...FAKE_OUT.chance }, { early: 0.1, mid: 0.2, late: 0.35, final: 0.5 });
  const random = drumRandom(20261130);
  for (const phase of PHASE_NAMES) {
    let fakes = 0;
    let before = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const seed = Math.floor(random() * 2 ** 32) >>> 0;
      const fake = fakeOutOf({ seed, phase, durationSec: 7 });
      assert.equal(fakeOutOf({ seed, phase, durationSec: 7 }), fake, 'the same answer every time (a restored show draws the same)');
      if (fake === null) continue;
      fakes++;
      if (fake === -1) before++;
    }
    const rate = fakes / n;
    const want = FAKE_OUT.chance[phase];
    assert.ok(Math.abs(rate - want) < 0.012, `${phase}: ${(want * 100).toFixed(0)} % (${(rate * 100).toFixed(1)} %)`);
    assert.ok(Math.abs(before / fakes - 0.5) < 0.03, `${phase}: the decoy before or past the song alike (${(before / fakes).toFixed(3)})`);
  }
  // A Spin too short for the whole correction (a quick start's) never pretends.
  for (let seed = 1; seed < 200; seed++) assert.equal(fakeOutOf({ seed, phase: 'final', durationSec: 4.4 }), null);
  // A hotter Phase only adds fake-outs: a seed that fakes out early fakes out in every Phase after, on the same side.
  for (let seed = 1; seed < 2000; seed++) {
    let was: FakeOutSide | null = null;
    for (const phase of PHASE_NAMES) {
      const fake = fakeOutOf({ seed, phase, durationSec: 7 });
      if (was !== null) assert.equal(fake, was, `seed ${seed}: still on the same side in ${phase}`);
      was = fake;
    }
  }
});

test('never on a small drum or in a calm Spin, whatever the Spin carries; without one, the solver\'s very Spin, byte for byte', () => {
  const random = drumRandom(7);
  for (let seed = 1; seed < 60; seed++) {
    for (const cardCount of [1, 2, 3, 4, 5]) {
      const call = { cardCount, fromIndex: 0, targetIndex: cardCount - 1, durationSec: 6, minLaps: cardCount < 3 ? 0 : 1, seed };
      assert.notEqual(spinMotion({ ...call, fakeOut: 1 }).method, 'fakeOut', `${cardCount} cards`);
    }
    assert.notEqual(spinMotion({ cardCount: 40, fromIndex: 3, targetIndex: 20, durationSec: 6, isCalm: true, seed, fakeOut: -1 }).method, 'fakeOut', 'calm');
  }
  for (let checked = 0; checked < 25; checked++) {
    const cardCount = 6 + Math.floor(random() * 65);
    const seed = Math.floor(random() * 2 ** 32) >>> 0;
    const call = { cardCount, fromIndex: Math.floor(random() * cardCount), targetIndex: Math.floor(random() * cardCount), durationSec: 4 + random() * 8, minLaps: 1 };
    const b = solveSpin({ ...call, random: drumRandom(seed) });
    for (const fakeOut of [undefined, null]) {
      const a = spinMotion({ ...call, seed, ...(fakeOut === undefined ? {} : { fakeOut }) });
      assert.deepEqual(a.positions, b.positions);
      assert.deepEqual(a.ticks, b.ticks);
      assert.equal(a.method, b.method);
    }
  }
});

/** Where a fake-out Spin is at each 1/60 s (cards from its start), and the checks every fake-out passes. */
function checkFakeOut(s: Solution, call: { cardCount: number; fromIndex: number; targetIndex: number; durationSec: number }, decoyOffset: number): void {
  const { cardCount: n, targetIndex, durationSec: D } = call;
  const correction = Math.min(FAKE_OUT.correctionSec, D * FAKE_OUT.maxShare);
  assert.equal(s.method, 'fakeOut');
  assert.equal(landedIndex(s), targetIndex, 'it lands on the song');
  assert.equal(positionAt(s, D + 0.2), s.fromIndex + s.traveled, 'at rest on it after the landing');
  assert.ok(Math.abs(positionAt(s, D) - (s.fromIndex + s.traveled)) < 0.01, 'on the song exactly at the landing time');
  assert.ok(Math.abs(velocityAt(s, D)) < 0.1, 'and still');
  // Before the correction it rests on the decoy, the card next to the song, a song still on the drum.
  const decoy = mod(targetIndex + decoyOffset, n);
  const atStop = positionAt(s, D - correction);
  assert.equal(mod(Math.round(atStop), n), decoy, `near the decoy ${correction.toFixed(2)} s before the landing`);
  assert.ok(Math.abs(atStop - Math.round(atStop)) < 0.15, 'under the window');
  assert.ok(Math.abs(velocityAt(s, D - correction)) < 0.5, 'nearly still');
  // It lingers there, then crosses one border onto the song: one tick, towards it.
  for (let t = D - correction; t <= D - correction * 0.6; t += 1 / 60) assert.equal(mod(Math.round(positionAt(s, t)), n), decoy, 'it lingers on the decoy');
  const late = s.ticks.filter((tick) => tick.t > D - correction);
  assert.equal(late.length, 1, 'one tick as it crosses onto the song');
  assert.equal(late[0]!.direction, -decoyOffset);
  // Continuous: between two frames it moves as far as its speed takes it, no further (no jump at the cut).
  const dt = 1 / 60;
  for (let t = dt; t <= D + 0.3; t += dt) {
    const moved = Math.abs(positionAt(s, t) - positionAt(s, t - dt));
    const speed = Math.max(Math.abs(velocityAt(s, t)), Math.abs(velocityAt(s, t - dt)));
    assert.ok(moved <= speed * dt * 1.5 + 0.02, `no jump at ${t.toFixed(2)} s (${moved.toFixed(3)} cards at ${speed.toFixed(2)} cards/s)`);
  }
}

test('a fake-out nearly lands on the card next to the song, lingers, then lands on the song exactly at the landing time', () => {
  let seed = 1;
  for (const cardCount of [6, 8, 30, 46, 70]) {
    for (const decoyOffset of [-1, 1] as const) {
      for (const durationSec of [3, 6.2, 9.8]) {
        const call = { cardCount, fromIndex: 3 % cardCount, targetIndex: (cardCount * 2) / 3 | 0, durationSec, minLaps: 1 };
        checkFakeOut(spinMotion({ ...call, seed: seed++, fakeOut: decoyOffset }), call, decoyOffset);
      }
    }
  }
});

test("the engine's Spin call and the phones' solve the same fake-out (solveMotion's `spin`)", async () => {
  const { solveMotion } = await import('../../../packages/rules/drum-motion.ts');
  const { spinSolution } = await import('../../player/logic/drum.ts');
  for (const fakeOut of [-1, 1] as const) {
    const engine = solveMotion({ solver: 'spin', cardCount: 44, fromIndex: 10, targetIndex: 30, durationSec: 7.25, isCalm: false, minLaps: 1, seed: 2026, fakeOut });
    const phone = spinSolution({ cardCount: 44, fromIndex: 10, durationSec: 7.25, spinSeed: 2026, targetIndex: 30, fakeOut });
    assert.equal(engine.method, 'fakeOut');
    assert.deepEqual(phone.positions, engine.positions);
    assert.deepEqual(phone.ticks, engine.ticks);
  }
  // An engine from before F61 sends no fake-out: the plain Spin, on both.
  const { fakeOut: _none, ...older } = { solver: 'spin', cardCount: 44, fromIndex: 10, targetIndex: 30, durationSec: 7.25, isCalm: false, minLaps: 1, seed: 2026, fakeOut: null } as const;
  assert.equal(solveMotion(older).method, spinSolution({ cardCount: 44, fromIndex: 10, durationSec: 7.25, spinSeed: 2026, targetIndex: 30 }).method);
  assert.notEqual(solveMotion(older).method, 'fakeOut');
});

type EffectOf<T extends Effect['type']> = Extract<Effect, { type: T }>;

dataTest("the engine draws each Spin's fake-out from its plan seed and Phase, and the drum and transition.scheduled carry the same", () => {
  const counts = { early: [0, 0], final: [0, 0] };
  for (const [phase, seeds] of [['early', [3, 5, 7, 9]], ['final', [3, 5, 7, 9]]] as const) {
    for (const seed of seeds) {
      const h = setup({ shuffled: false, seed, settings: { autoAdvance: false } });
      h.show.phaseName = () => phase;
      h.send('unlock');
      h.send('roundIntro');
      h.send('newRound');
      h.advance(FLOW.shuffleSec + 0.1);
      for (let spinNo = 0; spinNo < 10; spinNo++) {
        const out = h.send('next');
        const start = out.find((e): e is EffectOf<'startTransition'> => e.type === 'startTransition');
        const scheduled = out.flatMap((e) => (e.type === 'emit' && e.message.type === 'transition.scheduled' ? [e.message] : []))[0];
        assert.ok(start && scheduled, `spin ${spinNo}`);
        assert.equal(scheduled.phase, phase);
        assert.equal(start.drum.fakeOut, fakeOutOf({ seed: start.plan.seed, phase, durationSec: start.plan.D }), 'from the private plan seed and the Phase');
        assert.equal(scheduled.fakeOut, start.drum.fakeOut, 'the drum and the public event say the same');
        counts[phase][0]!++;
        if (start.drum.fakeOut !== null) counts[phase][1]!++;
        h.until(() => h.show.status === 'playing');
      }
    }
  }
  // 40 Spins each: about 4 early, about 20 in the final (the test's seeds give these exactly).
  assert.ok(counts.early[1]! >= 1 && counts.early[1]! <= 10, `early: ${counts.early[1]} of ${counts.early[0]}`);
  assert.ok(counts.final[1]! >= 12 && counts.final[1]! <= 28, `final: ${counts.final[1]} of ${counts.final[0]}`);
});
