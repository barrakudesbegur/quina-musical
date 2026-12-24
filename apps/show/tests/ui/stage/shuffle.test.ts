// The Shuffle on the projector: its steps on the engine's window, the wall the covers rise into, and the vortex, which
// must end as the drum itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHUFFLE_MOTION as M, shufflePositionAt, shuffleSpeedAt, shuffleTicks } from '../../../../../packages/rules/shuffle-motion.ts';
import { cardsInView, shadeAt } from '../../../../stage/model/drum-look.ts';
import { gridShape, gridTiles, shufflePhaseAt, shuffleSecAt } from '../../../../stage/model/shuffle.ts';
import { calmPose, lockAt, newPose, vortexLayout, vortexPose, type Pose } from '../../../../stage/model/vortex.ts';

const AREA = { x: 40, y: 40, width: 1360, height: 1000 };
const layoutOf = (count: number, seed = 5) => vortexLayout(count, { width: 1440, height: 1080 }, AREA, 352, seed);

/** Where the drum has a card `offset` cards from its window (drum-look.ts cardTransform: rotateY, then out to the rim). */
function onDrum(offset: number): number[] {
  const a = (offset * 22 * Math.PI) / 180;
  return [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 980 * Math.sin(a), 0, 980 * Math.cos(a), 1];
}
/** The drum hides a card's back, seen from its camera 2880 px in front of its axis. */
const showsFace = (offset: number): boolean => Math.cos((offset * 22 * Math.PI) / 180) * 2880 > 980;

/** Every card shown at `t` is where the drum has it, as dark, and the drum shows no other. */
function assertDrum(count: number, t: number, pose: (index: number) => Pose): void {
  const wanted = new Map(cardsInView(shufflePositionAt(t), count).filter((c) => showsFace(c.offset)).map((c) => [c.index, c.offset]));
  for (let i = 0; i < count; i++) {
    const p = pose(i);
    const offset = wanted.get(i);
    assert.equal(p.visible, offset !== undefined, `card ${i} of ${count} at ${t} s`);
    if (offset === undefined) continue;
    onDrum(offset).forEach((v, k) => assert.ok(Math.abs(p.matrix[k]! - v) < 1e-6, `card ${i}'s matrix[${k}] at ${t} s: ${p.matrix[k]} for ${v}`));
    assert.ok(Math.abs(p.shade - shadeAt(offset)) < 1e-9, `card ${i}'s shade`);
    assert.equal(p.opacity, 1);
  }
}

test('the grid picks the biggest square tiles', () => {
  assert.deepEqual(gridShape(77, 1360, 1000), { cols: 10, rows: 8, tile: 125 });
  assert.deepEqual(gridShape(0, 100, 100), { cols: 0, rows: 0, tile: 0 });
  assert.equal(gridShape(1, 300, 100).tile, 100);
});

test('every cover has its own cell of the wall, whole on the screen, the last row centred', () => {
  const tiles = gridTiles(77, AREA);
  assert.equal(new Set(tiles.map((t) => `${t.x},${t.y}`)).size, 77);
  for (const t of tiles) assert.ok(t.x >= 40 && t.y >= 40 && t.x + t.size <= 1400 && t.y + t.size <= 1040);
  const last = tiles.slice(70);
  assert.ok(Math.abs(last[0]!.x + last.at(-1)!.x + last[0]!.size - 1440) < 1e-9);
});

test("the steps follow the engine's window, whatever its length", () => {
  const w = { startAtMs: 1000, endAtMs: 1000 + 1000 * M.totalSec };
  assert.equal(shuffleSecAt(w, 1000 + 1000 * M.lockSec), M.lockSec);
  assert.equal(shufflePhaseAt(w, 999), 'before');
  assert.equal(shufflePhaseAt(w, 1000), 'swirl');
  assert.equal(shufflePhaseAt(w, 1001 + 1000 * M.lockSec), 'lock');
  assert.equal(shufflePhaseAt(w, w.endAtMs), 'done');
  assert.equal(shuffleSecAt({ startAtMs: 0, endAtMs: 9000 }, 4500), M.totalSec / 2, "an older engine's 9 s play the same Shuffle, slower");
});

test('the turn: at rest on card 0 at the end, one way only, and its speed is its position’s slope', () => {
  assert.equal(shufflePositionAt(M.totalSec), 0);
  for (let t = 0; t < M.totalSec; t += 0.01) {
    const moved = (shufflePositionAt(t + 0.0005) - shufflePositionAt(t - 0.0005)) / 0.001;
    assert.ok(moved >= -1e-9 && Math.abs(moved - shuffleSpeedAt(t)) < 0.05, `at ${t.toFixed(2)} s: ${moved} for ${shuffleSpeedAt(t)}`);
  }
  const ticks = shuffleTicks();
  assert.ok(ticks.length >= 4);
  for (const { t } of ticks) assert.ok(t > M.lockSec && t < M.totalSec && Math.abs(Math.abs(shufflePositionAt(t) % 1) - 0.5) < 1e-9);
});

test('from the lock to the end the vortex is the drum: each cover in its own place, as the drum draws it', () => {
  for (const count of [70, 77, 12, 5]) {
    const layout = layoutOf(count);
    const pose = newPose();
    for (const t of [M.lockSec, M.lockSec + 0.3, M.lockSec + 0.9, M.totalSec]) assertDrum(count, t, (i) => vortexPose(layout, i, t, pose));
  }
});

test('the ring locks with no jump, and no cover jumps on the way (at 60 frames a second)', () => {
  const layout = layoutOf(70);
  const [a, b] = [newPose(), newPose()];
  const step = 1 / 60;
  for (let t = 0.1; t < M.totalSec - step; t += step) {
    for (let i = 0; i < 70; i++) {
      vortexPose(layout, i, t, a);
      vortexPose(layout, i, t + step, b);
      if (!a.visible || !b.visible) continue;
      const moved = Math.hypot(...[12, 13, 14].map((k) => b.matrix[k]! - a.matrix[k]!));
      assert.ok(moved < 330, `cover ${i} moved ${moved.toFixed(0)} px in the frame at ${t.toFixed(2)} s`);
    }
  }
});

test('nothing passes the camera, and a cover always shows its face', () => {
  const layout = layoutOf(70);
  const pose = newPose();
  for (let t = 0; t < M.totalSec; t += 0.02) {
    for (let i = 0; i < 70; i++) {
      const { matrix: m, visible } = vortexPose(layout, i, t, pose);
      if (!visible) continue;
      assert.ok(m[14]! < 2880 - 700, `cover ${i} ${m[14]} at ${t}`);
      assert.ok(m[8]! * -m[12]! + m[9]! * -m[13]! + m[10]! * (2880 - m[14]!) >= -1e-6);
    }
  }
});

test('reduced motion: the covers stand still on the wall, then still in the drum at rest', () => {
  const layout = layoutOf(70);
  const pose = newPose();
  const still = (t: number) => Array.from({ length: 70 }, (_, i) => [...calmPose(layout, i, t, pose).matrix]);
  assert.deepEqual(still(0.1), still(3));
  assert.deepEqual(still(3.7), still(M.totalSec));
  for (const [index, offset] of cardsInView(0, 70).filter((c) => showsFace(c.offset)).map((c) => [c.index, c.offset] as const)) {
    calmPose(layout, index, M.totalSec, pose);
    onDrum(offset).forEach((v, k) => assert.ok(Math.abs(pose.matrix[k]! - v) < 1e-6));
    assert.equal(pose.opacity, 1);
  }
  for (const calm of [true, false]) {
    const { floor, window, windowScale, drop } = lockAt(M.totalSec, calm);
    assert.deepEqual([floor, window, windowScale, drop + 0], [1, 1, 1, 0], "the drum's own floor, window and pointer");
  }
});
