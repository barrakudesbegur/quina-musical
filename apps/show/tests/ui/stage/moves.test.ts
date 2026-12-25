// The projector's moves on the beat (apps/stage/model/moves.ts): each peaks or lands on a beat, starts and ends at rest,
// and never jumps from one frame to the next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRUM_BARS, crowd, drumDance, hit, letterTurn, letterWave, lineDance, speaker } from '../../../../stage/model/moves.ts';

/** The largest change of `f` between two frames (60 a second at 178 steps a minute) over [from, to]. */
function largestStep(f: (step: number) => number, from: number, to: number): number {
  const frame = 178 / 3600;
  let max = 0;
  for (let s = from + frame; s <= to; s += frame) max = Math.max(max, Math.abs(f(s) - f(s - frame)));
  return max;
}

test('the window swells on the beat, twice as much on the one, and its wave leaves then', () => {
  for (const [step, size] of [[0, 1], [1, 0.5], [3, 0.5], [4, 1]] as const) {
    const at = speaker(step, 4);
    assert.ok(Math.abs(at.swell - size) < 1e-9, `step ${step}`);
    assert.ok(speaker(step - 0.03, 4).swell < at.swell && speaker(step + 0.03, 4).swell < at.swell, 'peaks there');
  }
  assert.equal(speaker(4, 4).wave, 0);
  assert.equal(speaker(6, 4).wave, null);
  assert.ok(hit(0.88) < 1e-9, 'at rest between two hits');
  assert.ok(largestStep((s) => speaker(s, 4).swell, -0.12, 16) < 0.75, 'its rise is a hit');
});

test("the title's wave: the first letter leaves on the phrase's first beat, the last lands on the next bar's", () => {
  const n = 12;
  assert.equal(letterWave(0, 0, n, 4).up, 0);
  assert.ok(Math.abs(letterWave(0.5, 0, n, 4).up - 1) < 1e-9);
  assert.ok(letterWave(3.5, n - 1, n, 4).up > 0.99);
  for (let i = 0; i < n; i++) {
    for (const s of [-0.1, 4, 7, 15.9]) assert.deepEqual(letterWave(s, i, n, 4), { up: 0, tilt: 0 });
    assert.ok(largestStep((s) => letterWave(s, i, n, 4).up, -0.5, 5) < 0.2);
  }
  assert.equal(letterWave(0.5, 0, 1, 4).up, 1, 'one letter');
});

test('the letters take turns, one a beat, from the first', () => {
  const up = (turn: number) => Array.from({ length: 6 }, (_, i) => +(letterTurn(turn, i, 6).up > 0));
  assert.deepEqual(up(-0.5), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(up(0.5), [1, 0, 0, 0, 0, 0]);
  assert.deepEqual(up(7.5), [0, 1, 0, 0, 0, 0]);
  assert.ok(largestStep((t) => letterTurn(t, 0, 6).up, -1, 8) < 0.2);
});

test('the drum: another move each bar, on the beat, one into the next with no jump', () => {
  assert.ok(new Set(DRUM_BARS).size >= 2 && DRUM_BARS.length === 4);
  for (const perBar of [2, 3, 4]) {
    for (let k = -4; k <= 4; k++) {
      assert.ok(largestStep((s) => drumDance(s, k, perBar).up, 0, 4 * perBar) < 0.3, `up, cover ${k}, ${perBar} a bar`);
      assert.ok(largestStep((s) => drumDance(s, k, perBar).tip, 0, 4 * perBar) < 0.9, `tip, cover ${k}`);
    }
  }
  // Each bar looks different from the one before: some cover is far from where it was a bar ago.
  for (let bar = 1; bar < 4; bar++) {
    const apart = [...Array(16).keys()].flatMap((i) => [-2, -1, 1, 2].map((k) => {
      const [a, b] = [drumDance(bar * 4 + 0.5 + i / 5, k, 4), drumDance((bar - 1) * 4 + 0.5 + i / 5, k, 4)];
      return Math.abs(a.up - b.up) + Math.abs(a.tip - b.tip);
    }));
    assert.ok(Math.max(...apart) > 0.8, `bar ${bar}`);
  }
  assert.ok(drumDance(5, 1, 4).up < 1e-6 && drumDance(5.5, 1, 4).up > 0.9 && drumDance(5.5, 2, 4).up < 0.3, 'by turns');
});

test('the finalists step on each beat and jump onto the bar', () => {
  assert.ok(lineDance(0.6, 4).lean > 0.95 && lineDance(1.6, 4).lean < -0.95);
  assert.equal(lineDance(2.5, 4).up, 0);
  assert.equal(lineDance(3.5, 4).up, 1);
  assert.ok(lineDance(4, 4).up === 0 && lineDance(4, 4).squash === 1);
  assert.ok(largestStep((s) => lineDance(s, 4).lean, 0, 8) < 0.9);
});

test('the stickers: two halves against each other', () => {
  assert.equal(crowd(1.7, 0).lean, -crowd(1.7, 1).lean);
  assert.ok(crowd(0.5, 0).up > 0.9 && crowd(0.5, 1).up === 0 && crowd(1.5, 1).up > 0.9);
});
