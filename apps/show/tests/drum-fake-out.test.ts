// The Spin's fake-out (29 Nov, F4, the user's Mac app test: «I would like that the drumb sometimes makes a last second
// song change … but it corrects last moment, not always»; ANIMATIONS.md `fake-out`): some Spins nearly land on the card
// next to the song, then correct onto it at the very landing time, decided from the Spin's public seed and the drum's
// size alone (packages/rules/drum-solver.ts `fakeOutOf`, `spinMotion`), so every projector and phone shows the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drumRandom } from '@quina/protocol';
import { FAKE_OUT, fakeOutOf, landedIndex, positionAt, solveSpin, spinMotion, velocityAt, type Solution } from '../../../packages/rules/drum-solver.ts';

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** A seed whose Spin on `cardCount` cards fakes out (with `decoyOffset`, when given), from `from` on. */
function fakeSeed(cardCount: number, decoyOffset?: -1 | 1, from = 1): number {
  for (let seed = from; ; seed++) {
    const fake = fakeOutOf({ seed, cardCount });
    if (fake && (decoyOffset === undefined || fake.decoyOffset === decoyOffset)) return seed;
  }
}

test('a fake-out comes from the seed and the card count alone: never two Spins in a row, about one in four, more late in a round', () => {
  const random = drumRandom(20261129);
  let spins = 0;
  let fakes = 0;
  const share = { early: [0, 0], late: [0, 0] };
  for (let round = 0; round < 300; round++) {
    let previous = false;
    // A round of 70 songs: each Spin has one card fewer than the one before.
    for (let cards = 70; cards >= 26; cards--) {
      const seed = Math.floor(random() * 2 ** 32) >>> 0;
      const fake = fakeOutOf({ seed, cardCount: cards }) !== null;
      assert.equal(fakeOutOf({ seed, cardCount: cards }) !== null, fake, 'the same answer every time');
      assert.ok(!(fake && previous), 'never two Spins in a row');
      if (fake) assert.equal(cards % 2, 0, 'only with an even card count');
      previous = fake;
      spins++;
      if (fake) fakes++;
      const band = cards >= 60 ? share.early : cards <= 34 ? share.late : null;
      if (band) {
        band[0]!++;
        if (fake) band[1]!++;
      }
    }
  }
  const rate = fakes / spins;
  const early = share.early[1]! / share.early[0]!;
  const late = share.late[1]! / share.late[0]!;
  assert.ok(rate > 0.19 && rate < 0.29, `about one Spin in four or five (${rate.toFixed(3)})`);
  assert.ok(early > 0.11 && early < 0.21, `about one in seven early in the round (${early.toFixed(3)})`);
  assert.ok(late > 0.29 && late < 0.43, `about one in three late (${late.toFixed(3)})`);
  // Never on a small drum or in a calm Spin (the show laptop's reduced motion).
  for (let seed = 1; seed < 400; seed++) {
    for (const cards of [1, 2, 3, 4, 5]) assert.equal(fakeOutOf({ seed, cardCount: cards }), null);
    assert.equal(fakeOutOf({ seed, cardCount: 40, isCalm: true }), null);
  }
});

test("a Spin that doesn't fake out is the solver's very Spin, byte for byte", () => {
  const random = drumRandom(7);
  let checked = 0;
  while (checked < 25) {
    const cardCount = 6 + Math.floor(random() * 65);
    const seed = Math.floor(random() * 2 ** 32) >>> 0;
    if (fakeOutOf({ seed, cardCount })) continue;
    const call = { cardCount, fromIndex: Math.floor(random() * cardCount), targetIndex: Math.floor(random() * cardCount), durationSec: 4 + random() * 8, minLaps: 1 };
    const a = spinMotion({ ...call, seed });
    const b = solveSpin({ ...call, random: drumRandom(seed) });
    assert.deepEqual(a.positions, b.positions);
    assert.deepEqual(a.ticks, b.ticks);
    assert.equal(a.method, b.method);
    checked++;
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
  for (const cardCount of [8, 30, 46, 70]) {
    for (const decoyOffset of [-1, 1] as const) {
      for (const durationSec of [3, 6.2, 9.8]) {
        const seed = fakeSeed(cardCount, decoyOffset);
        const call = { cardCount, fromIndex: 3 % cardCount, targetIndex: (cardCount * 2) / 3 | 0, durationSec, minLaps: 1 };
        checkFakeOut(spinMotion({ ...call, seed }), call, decoyOffset);
      }
    }
  }
});

test("the engine's Spin call and the phones' solve the same fake-out (solveMotion's `spin`)", async () => {
  const { solveMotion } = await import('../../../packages/rules/drum-motion.ts');
  const { spinSolution } = await import('../../player/logic/drum.ts');
  const seed = fakeSeed(44);
  const engine = solveMotion({ solver: 'spin', cardCount: 44, fromIndex: 10, targetIndex: 30, durationSec: 7.25, isCalm: false, minLaps: 1, seed });
  const phone = spinSolution({ cardCount: 44, fromIndex: 10, durationSec: 7.25, spinSeed: seed, targetIndex: 30 });
  assert.equal(engine.method, 'fakeOut');
  assert.deepEqual(phone.positions, engine.positions);
  assert.deepEqual(phone.ticks, engine.ticks);
});
