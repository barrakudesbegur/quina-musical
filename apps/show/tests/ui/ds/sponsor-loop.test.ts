// The phone's endless sponsor list (packages/ui/components/sponsor-loop.ts; ANIMATIONS.md › logo-drift): its lines are
// the centred flow's, its layers small and stable while the list arrives, a lap a whole number of device pixels, the
// copies always reaching past both ends of the view, and the drift easing in, out and round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driftSpeed, headingAfter, lapOf, lapsOut, lineAt, loopChunks, loopCopies, loopHeight, loopLines, loopSlots, SPONSOR_LOOP } from '../../../../../packages/ui/components/sponsor-loop.ts';
import { PLAYER_CONFIG } from '../../../../player/config.ts';

const box = (width: number, height = 60) => ({ width, height });
/** Made-up stickers of every shape, as 2026's: 92 of them. */
const LIST = Array.from({ length: 92 }, (_, i) => box([66, 99, 130, 72, 176, 84][i % 6]!, [66, 41, 45, 78, 30, 60][(i * 5) % 6]!));

test('lines: as many stickers as fit, the same gap both ways, a line as tall as its tallest', () => {
  const lines = loopLines([box(100, 40), box(100, 60), box(76, 20), box(200, 30), box(250, 50)], 300, 12);
  assert.deepEqual(lines, [
    { from: 0, to: 3, top: 0, height: 60 }, // 100 + 12 + 100 + 12 + 76 = 300: it fits exactly
    { from: 3, to: 4, top: 72, height: 30 },
    { from: 4, to: 5, top: 114, height: 50 },
  ]);
  assert.equal(loopHeight(lines), 164);
  assert.deepEqual(loopLines([], 300, 12), []);
  assert.equal(loopHeight([]), 0);
  // one wider than the list is a line alone
  assert.equal(loopLines([box(400), box(50)], 300, 12).length, 2);
});

test('lines: a full line never changes as more stickers arrive, nor does a full layer', () => {
  const all = loopLines(LIST, 366, 12);
  const layers = loopChunks(all, SPONSOR_LOOP.layerPx);
  for (let n = 1; n < LIST.length; n++) {
    const some = loopLines(LIST.slice(0, n), 366, 12);
    assert.deepEqual(some.slice(0, -1), all.slice(0, some.length - 1), `${n} stickers`);
    const cut = loopChunks(some, SPONSOR_LOOP.layerPx);
    assert.deepEqual(cut.slice(0, -1), layers.slice(0, cut.length - 1), `${n} stickers' layers`);
  }
});

test('layers: every line in one, in order, none taller than its limit (but a line taller than it, alone)', () => {
  const lines = loopLines(LIST, 366, 12);
  const layers = loopChunks(lines, 400);
  assert.deepEqual(layers.flatMap((l) => l.lines), lines);
  for (const { top, lines: own } of layers) {
    assert.equal(top, own[0]!.top);
    assert.ok(loopHeight(own) - top <= 400);
  }
  assert.equal(loopChunks(loopLines([box(50, 900), box(350, 20)], 366, 12), 400).length, 2);
});

test('a lap: the list and a gap, up to whole device pixels at every density a phone has', () => {
  assert.equal(lapOf(2194, 12, SPONSOR_LOOP.lapStepPx), 2208);
  for (const height of [1000, 2193, 2194.5]) {
    const lap = lapOf(height, 12, SPONSOR_LOOP.lapStepPx);
    assert.ok(lap >= height + 12 && lap < height + 12 + 8);
    for (const dpr of [1, 1.5, 2, 2.625, 2.75, 3, 3.5]) assert.equal((lap * dpr) % 1, 0, `${lap} × ${dpr}`);
  }
});

test('copies: round the view wherever it is, always the margin beyond it, and one moves at a time', () => {
  for (const [lap, view] of [[2208, 664], [2208, 932], [456, 844], [1720, 390], [1000, 1366]] as const) {
    const copies = loopCopies(lap, view, SPONSOR_LOOP.marginPx);
    assert.ok(copies >= 2);
    let before: number[] | null = null;
    for (let centre = -3.2 * lap; centre < 3.2 * lap; centre += 7) {
      const slots = loopSlots(centre, lap, copies);
      const run = [...slots].sort((a, b) => a - b);
      assert.ok(run.every((s, i) => i === 0 || s === run[i - 1]! + 1), `${slots} has a hole`);
      assert.ok(run[0]! * lap <= centre - view / 2 - SPONSOR_LOOP.marginPx, `${lap}: short above ${centre}`);
      assert.ok((run.at(-1)! + 1) * lap >= centre + view / 2 + SPONSOR_LOOP.marginPx, `${lap}: short below ${centre}`);
      const moved = before ? slots.filter((s, i) => s !== before![i]) : [];
      assert.ok(moved.length <= 1, `${moved.length} copies moved at once`);
      before = slots;
    }
  }
  // 2026's list on an iPhone and on a tall Android: two copies
  assert.equal(loopCopies(2208, 664, SPONSOR_LOOP.marginPx), 2);
  assert.equal(loopCopies(2208, 932, SPONSOR_LOOP.marginPx), 2);
});

test('back to the middle by whole laps: the same picture, at most half a lap out', () => {
  for (const px of [0, 1, 1104, 1105, 60_000, -60_000, 12.375]) {
    const left = lapsOut(px, 2208);
    assert.ok(Math.abs(left) <= 1104, `${px} → ${left}`);
    assert.equal((px - left) % 2208 || 0, 0);
  }
});

test('the line at a place, on any lap, and its middle there (the gap after a line is the next one\'s)', () => {
  const lines = loopLines([box(300, 40), box(300, 60)], 300, 12);
  const lap = lapOf(112, 12, 8); // 128
  assert.deepEqual(lineAt(10, lines, lap), { line: 0, centre: 20 });
  assert.deepEqual(lineAt(45, lines, lap), { line: 1, centre: 82 });
  assert.deepEqual(lineAt(128 * 3 + 100, lines, lap), { line: 1, centre: 128 * 3 + 82 });
  assert.deepEqual(lineAt(-128 + 10, lines, lap), { line: 0, centre: -128 + 20 });
  assert.deepEqual(lineAt(127, lines, lap), { line: 1, centre: 82 });
  assert.equal(lineAt(5, [], 8), null);
});

test('the drift eases between speeds with no jump, and never past either', () => {
  assert.equal(driftSpeed(0, 24, 0, 1000), 0);
  assert.equal(driftSpeed(0, 24, 500, 1000), 12);
  assert.equal(driftSpeed(0, 24, 1000, 1000), 24);
  assert.equal(driftSpeed(0, 24, 5000, 1000), 24);
  assert.equal(driftSpeed(24, -24, 500, 1000), 0); // turning round, it passes through a stop
  assert.equal(driftSpeed(24, 0, 10, 0), 0);
  let last = 0;
  for (let ms = 0; ms <= 1000; ms += 16) {
    const speed = driftSpeed(0, 24, ms, 1000);
    assert.ok(speed >= last && speed - last < 1);
    last = speed;
  }
});

test('the way it goes: the last real scroll\'s, not a finger\'s tremble as it lifts', () => {
  let way: { heading: 1 | -1; back: number } = { heading: 1, back: 0 };
  for (const step of [30, 20, -1, -1]) way = headingAfter(way, step);
  assert.equal(way.heading, 1);
  for (const step of [5, -3, -40]) way = headingAfter(way, step);
  assert.deepEqual(way, { heading: -1, back: 0 });
  assert.equal(headingAfter(way, 0), way);
});

test('the numbers hold together: a fling and an hour of drift fit, and the copies are looked at long before they run out', () => {
  const { runwayPx, recentrePx, driftSpanPx, marginPx, checkMs } = SPONSOR_LOOP;
  const { pxPerSec } = PLAYER_CONFIG.endLogos;
  assert.ok(runwayPx - recentrePx > 100_000);
  assert.ok(driftSpanPx / pxPerSec > 3600);
  assert.ok((checkMs / 1000) * pxPerSec * 2 < marginPx);
});
