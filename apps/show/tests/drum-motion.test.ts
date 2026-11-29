// The drum's motion with no page (packages/rules/drum-motion.ts, D348): every motion is one solver call written down
// with its arguments and seed, so solving that call again gives the very same samples; a Spin lands on its card at its
// time; a coast is drawn from its seed; the tick sounds come once each, spaced; the frame lands and ends a motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DrumMotion, solveMotion, type DrumSolve, type DrumSpin } from '../../../packages/rules/drum-motion.ts';
import { positionAt, tickTimes } from '../engine/src/wheel/solver.ts';

const mod = (a: number, n: number) => ((a % n) + n) % n;
const cardsOf = (ids: readonly number[]) => ids.map((id) => ({ id }));
/** Which solver made the drum's motion (a function, so asserting one doesn't narrow the next). */
const solverOf = (drum: DrumMotion): string | undefined => drum.spin?.call.solver;
const IDS = Array.from({ length: 24 }, (_, i) => 100 + i);

/** The spin's call, solved again (through JSON, as a page gets it), gives the same motion sample for sample. */
function assertResolves(spin: DrumSpin | null, label: string): void {
  assert.ok(spin, `${label}: a motion`);
  const call = JSON.parse(JSON.stringify(spin.call)) as DrumSolve;
  const again = solveMotion(call);
  assert.deepEqual(again.positions, spin.solution.positions, `${label}: the same positions`);
  assert.deepEqual(again.velocities, spin.solution.velocities, `${label}: the same velocities`);
  assert.equal(again.traveled, spin.solution.traveled, `${label}: the same travel`);
  assert.equal(again.durationSec, spin.solution.durationSec, `${label}: the same length`);
  assert.deepEqual(tickTimes(again), spin.ticks, `${label}: the same ticks`);
}

test('a Spin lands on its card at its time, and its call solves it again', () => {
  for (const reducedMotion of [false, true]) {
    const drum = new DrumMotion({ reducedMotion });
    drum.setCards(cardsOf(IDS), 5);
    let at = 10;
    for (const [k, targetId] of [IDS[17]!, IDS[3]!, IDS[9]!].entries()) {
      drum.settle();
      if (k > 0) drum.removeCard(IDS[k]!);
      const solution = drum.startSpin({ targetId, startCtx: at, landAt: at + 6.5, durationSec: 6.5, minLaps: 1, seed: 1234 + k });
      assert.equal(solution, drum.spin?.solution);
      assertResolves(drum.spin, `spin ${k}`);
      assert.equal(solverOf(drum), 'spin');
      const n = drum.cards.length;
      assert.equal(drum.cards[mod(Math.round(positionAt(solution, 6.5)), n)]?.id, targetId, `spin ${k} on its card at T`);
      assert.equal(drum.selectedId, null, 'nothing selected while it spins');
      assert.equal(drum.advance(at + 6.49), null);
      const landed = drum.advance(at + 6.5);
      assert.equal(landed?.targetId, targetId);
      assert.equal(drum.selectedId, targetId, 'the card is selected at the landing');
      at += 20;
      drum.advance(at - 1);
      assert.equal(drum.spin, null, 'the motion is over');
      assert.equal(drum.cards[drum.currentIndex]?.id, targetId, 'and the drum rests on the card');
    }
  }
});

test('a coast is drawn from its seed: the same seed, the same coast; its call solves it again', () => {
  const coast = (seed: number) => {
    const drum = new DrumMotion({ reducedMotion: false });
    drum.setCards(cardsOf(IDS), 2);
    drum.coast({ startCtx: 4, durationSec: 60, spinUpSec: 3, amp1: 2.5, period1: 7.6, amp2: 1.2, period2: 20.9, seed });
    assertResolves(drum.spin, `coast ${seed}`);
    return drum.spin!;
  };
  assert.deepEqual(coast(7).solution.positions, coast(7).solution.positions);
  const rests = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => mod(Math.round(positionAt(coast(seed).solution, 100)), IDS.length)));
  assert.ok(rests.size > 1, 'other seeds wait on other cards');
  assert.equal(coast(9).quiet, true, 'a coast never tells the page it landed');
});

test('a Suspense: coast, hover onto a teased card, brake onto the landing; then a cancel and a Back; each call solves again', () => {
  const drum = new DrumMotion({ reducedMotion: false });
  drum.setCards(cardsOf(IDS), 0);
  drum.coast({ startCtx: 1, durationSec: 60, spinUpSec: 3, amp1: 2.5, period1: 7.6, amp2: 1.2, period2: 20.9, seed: 99 });
  drum.hoverTo({ audible: 9.3, targetId: IDS[11]!, arriveAt: 11, until: 15 });
  assert.equal(solverOf(drum), 'hover');
  assertResolves(drum.spin, 'hover');
  drum.brakeTo({ audible: 13.7, targetId: IDS[20]!, landAt: 18 });
  assert.equal(solverOf(drum), 'landingBrake');
  assertResolves(drum.spin, 'landing brake');
  const brake = drum.spin!;
  assert.equal(drum.cards[mod(Math.round(positionAt(brake.solution, 18 - 13.7)), IDS.length)]?.id, IDS[20], 'on the card at the landing');
  // Back while it brakes: the card comes back at its place, the drum brakes and glides onto it.
  const without = IDS.filter((id) => id !== IDS[6]);
  drum.setCards(cardsOf(without), 4);
  drum.startSpin({ targetId: IDS[15]!, startCtx: 30, landAt: 36, durationSec: 6, minLaps: 1, seed: 5 });
  drum.cancelSpin({ audible: 32.2, cards: cardsOf(IDS), targetId: IDS[6]!, select: true });
  assert.equal(solverOf(drum), 'return');
  assertResolves(drum.spin, 'return');
  assert.equal(drum.cards.length, IDS.length, 'the card is back');
  drum.advance(drum.spin!.landAt);
  assert.equal(drum.selectedId, IDS[6], 'selected where it stops');
  drum.advance(60);
  assert.equal(drum.cards[drum.currentIndex]?.id, IDS[6]);
  // A Back from rest turns onto the card before.
  drum.turnBack({ audible: 61, cards: cardsOf(IDS), targetId: IDS[7]!, select: false });
  assert.equal(solverOf(drum), 'turn');
  assertResolves(drum.spin, 'turn');
  assert.equal(drum.spin?.quiet, true, 'nothing selected, nobody told');
});

test('reduced motion: a card that comes back is on its place at once', () => {
  const drum = new DrumMotion({ reducedMotion: true });
  drum.setCards(cardsOf(IDS), 3);
  drum.turnBack({ audible: 5, cards: cardsOf(IDS), targetId: IDS[12]!, select: true });
  assert.equal(solverOf(drum), 'still');
  assertResolves(drum.spin, 'still');
  drum.advance(5.5);
  assert.equal(drum.selectedId, IDS[12]);
});

test('the tick sounds: each crossing once, never two within 22 ms, scheduled 150 ms ahead', () => {
  const drum = new DrumMotion({ reducedMotion: false });
  drum.setCards(cardsOf(IDS), 0);
  drum.startSpin({ targetId: IDS[10]!, startCtx: 2, landAt: 9, durationSec: 7, minLaps: 1, seed: 77 });
  const all = [];
  for (let now = 0; now < 12; now += 0.025) {
    const due = drum.ticksDue(now);
    for (const tick of due) assert.ok(tick.when <= now + 0.15 + 1e-9 && tick.when >= now - 0.01, 'within the look-ahead');
    all.push(...due);
  }
  assert.ok(all.length > 20, 'a Spin ticks');
  for (let i = 1; i < all.length; i++) assert.ok(all[i]!.when - all[i - 1]!.when >= 0.022 - 1e-9, 'spaced');
  assert.ok(all.length <= drum.spin!.ticks.length);
  assert.deepEqual(drum.ticksDue(12), [], 'nothing twice');
});

test('panic freezes the drum on a whole card; a removed card leaves it resting on the next', () => {
  const drum = new DrumMotion({ reducedMotion: false });
  drum.setCards(cardsOf(IDS), 0);
  drum.startSpin({ targetId: IDS[10]!, startCtx: 0, landAt: 6, durationSec: 6, minLaps: 1, seed: 3 });
  drum.freeze(2.3);
  assert.equal(drum.spin, null);
  assert.ok(Number.isInteger(drum.restPosition));
  const before = drum.cardsVersion;
  drum.setCards(cardsOf(IDS), 4);
  drum.removeCard(IDS[4]!);
  assert.ok(drum.cardsVersion > before + 1, 'a new card list each change');
  assert.equal(drum.cards[drum.currentIndex]?.id, IDS[5]);
});
