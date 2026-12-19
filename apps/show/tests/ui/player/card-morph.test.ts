import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitCard } from '../../../../player/logic/card-morph.ts';

const from = { left: 10, top: 60, width: 360, height: 480 };
const to = { left: 194, top: 320, width: 180, height: 180 };

test('an expanded card travels to its source tile using the two actual aspect ratios', () => {
  assert.deepEqual(fitCard(from, to), { x: 184, y: 260, sx: .5, sy: .375 });
});

test('the header and map only need the residual movement inside their transformed parent', () => {
  const grid = { left: 30, top: 140, width: 320, height: 384 };
  const map = { left: 204, top: 350, width: 160, height: 144 };
  assert.deepEqual(fitCard(grid, map, { from, to }), { x: 0, y: 0, sx: 1, sy: 1 });
  assert.deepEqual(fitCard(grid, { ...map, left: 211, height: 108 }, { from, to }), { x: 14, y: 0, sx: 1, sy: .75 });
});

test('a missing grid or a tile removed during a round change never produces an invalid transform', () => {
  assert.equal(fitCard(from, { ...to, width: 0 }), null);
  assert.equal(fitCard(from, to, { from: { ...from, height: 0 }, to }), null);
});
