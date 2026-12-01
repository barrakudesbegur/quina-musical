// B14 · MapPicker's pure parts (packages/ui/components/map-plan.ts, spatial.ts): the plan scaled from its own units,
// the narrowest width that keeps every piece a finger's target (else the plan scrolls sideways), pieces that touch
// joined into long tables, a band's words and icons, and the arrow keys moving where things are drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandBox, bandFits, isLongLabel, percentBox, pieceSizeAt, planMinWidth, planRuns, type PlanPiece } from '../../../../../packages/ui/components/map-plan.ts';
import { arrowDirection, spatialTarget, type Box } from '../../../../../packages/ui/components/spatial.ts';

/** A table of the Quina's venue map (the mock's): 56 × 52 units, columns 70 apart, rows touching. */
function table(column: number, row: number, over: Partial<PlanPiece> = {}): PlanPiece {
  const label = `${'ABCDE'[column] ?? '?'}${String(row + 1)}`;
  return { id: label, label, name: `Taula ${label}`, shape: 'rect', x: 40 + 70 * column, y: 90 + 52 * row, width: 56, height: 52, rotation: 0, ...over };
}
const QUINA = { width: 360, height: 388, pieces: [0, 1, 2, 3, 4].flatMap((c) => [0, 1, 2, 3, 4].map((r) => table(c, r))) };

test('the scale: a piece keeps its 44 px target, or the plan scrolls sideways', () => {
  // The smallest side is 52 units: 44 px of it needs the plan 305 px wide or more.
  assert.equal(planMinWidth(QUINA), 305);
  assert.equal(planMinWidth(QUINA, 48), 333);
  // A 360 px phone's drawer draws the plan 320 px wide: each table's rectangle is about 49.8 × 46.2, its face (the
  // outline, the divider and the 3D edge taken off) about 43.8 × 42.6, and the whole rectangle is the target.
  const at320 = pieceSizeAt(QUINA, { width: 56, height: 52 }, 320);
  assert.ok(Math.abs(at320.width - 49.78) < 0.01 && Math.abs(at320.height - 46.22) < 0.01, JSON.stringify(at320));
  assert.ok(planMinWidth(QUINA) <= 320, 'no sideways scroll on a 360 px phone');
  // A bigger venue whose tables would draw small scrolls instead of shrinking them.
  assert.equal(planMinWidth({ width: 1200, pieces: [table(0, 0, { width: 40, height: 40 })] }), 1320);
  assert.equal(planMinWidth({ width: 360, pieces: [] }), 0, 'nothing to pick: no minimum');
});

test('boxes scale as percentages of the plan, so the plan follows its box’s width', () => {
  assert.equal(percentBox(QUINA, { x: 12, y: 6, width: 56, height: 52 }), 'left:3.3333%;top:1.5464%;width:15.5556%;height:13.4021%');
  assert.deepEqual(bandBox({ id: 'b', label: 'Barra', icon: 'glass', x: 180, y: 360, width: 344, height: 40 }), { x: 8, y: 340, width: 344, height: 40 });
  assert.equal(bandBox({ id: 'p', label: 'Lavabos', icon: 'map-pin', x: 10, y: 10, width: null, height: null }), null, 'no size: a point');
});

test('long tables: pieces with the same x and width, not turned, edges meeting, join top to bottom', () => {
  const runs = planRuns(QUINA.pieces.toReversed());
  assert.equal(runs.length, 5, 'five long tables of five');
  assert.deepEqual(runs.map((run) => run.pieces.map((piece) => piece.label).join(' ')), ['A1 A2 A3 A4 A5', 'B1 B2 B3 B4 B5', 'C1 C2 C3 C4 C5', 'D1 D2 D3 D4 D5', 'E1 E2 E3 E4 E5']);
  assert.deepEqual(runs[0] && { x: runs[0].x, y: runs[0].y, width: runs[0].width, height: runs[0].height }, { x: 12, y: 64, width: 56, height: 260 });
  // What breaks a run: a gap, another width, a turn, a round table.
  const apart = planRuns([table(0, 0), table(0, 1, { y: 150 })]);
  assert.equal(apart.length, 2, 'a gap between them');
  assert.equal(planRuns([table(0, 0), table(0, 1, { width: 50 })]).length, 2, 'another width');
  const turned = planRuns([table(0, 0), table(0, 1, { rotation: 90 })]);
  assert.equal(turned.length, 2, 'a turned table stands alone');
  assert.equal(turned[1]?.rotation, 90, 'and keeps its turn');
  const round = planRuns([table(0, 0, { shape: 'round' })]);
  assert.equal(round[0]?.shape, 'round');
  assert.equal(planRuns([table(0, 0), table(0, 1, { y: 142.3 })]).length, 1, 'half a unit of rounding still touches');
});

test('a band keeps its icons while its words fit beside them; then the icons go first', () => {
  // «ESCENARI» on a half band at 360 px: 81 px of words, 18 px icons, 6 px gaps, 129 px inside the padding.
  assert.equal(bandFits({ words: 81, icon: 18, gap: 6, inner: 129 }), true);
  assert.equal(bandFits({ words: 81 + 48, icon: 18, gap: 6, inner: 129 }), false, 'exactly full with icons: too tight');
  assert.equal(bandFits({ words: 105, icon: 18, gap: 6, inner: 153 }), true, 'exactly fits');
  assert.equal(isLongLabel('B3'), false);
  assert.equal(isLongLabel('Taula dels avis'), true, 'steps down a size, three lines');
  assert.equal(isLongLabel('🎄🎄'), false, 'emoji count as characters');
});

/** The Quina's tables as drawn boxes (px), 50 × 46 with 14 px aisles. */
const box = (column: number, row: number): Box => ({ left: 10 + 64 * column, top: 60 + 46 * row, right: 60 + 64 * column, bottom: 106 + 46 * row });
const CELLS = [0, 1, 2, 3, 4].flatMap((c) => [0, 1, 2, 3, 4].map((r) => ({ item: `${'ABCDE'[c] ?? '?'}${String(r + 1)}`, box: box(c, r) })));
const FIELD = { item: 'field', box: { left: 0, top: 320, right: 330, bottom: 368 } };
const from = (label: string): Box => CELLS.find((cell) => cell.item === label)?.box ?? assert.fail(label);

test('the arrows move where things are drawn: along a long table, across the aisles, down into the field', () => {
  assert.equal(arrowDirection('ArrowDown'), 'down');
  assert.equal(arrowDirection('Enter'), null);
  assert.equal(spatialTarget(from('B3'), CELLS, 'up'), 'B2');
  assert.equal(spatialTarget(from('B3'), CELLS, 'down'), 'B4');
  assert.equal(spatialTarget(from('B3'), CELLS, 'left'), 'A3');
  assert.equal(spatialTarget(from('B3'), CELLS, 'right'), 'C3');
  assert.equal(spatialTarget(from('A1'), CELLS, 'up'), null, 'nothing above the first row');
  assert.equal(spatialTarget(from('E2'), CELLS, 'right'), null, 'nothing right of the last column');
  assert.equal(spatialTarget(from('C5'), CELLS, 'down'), null, 'without the field, nothing below');
  assert.equal(spatialTarget(from('C5'), [...CELLS, FIELD], 'down'), 'field', '↓ from the bottom row enters the field');
  assert.equal(spatialTarget(from('C4'), [...CELLS, FIELD], 'down'), 'C5', 'the next table first');
  // With nothing overlapping across the axis, the nearest by gap + 2 × offset.
  const stagger = [
    { item: 'near', box: { left: 80, top: 130, right: 120, bottom: 170 } },
    { item: 'far', box: { left: 300, top: 110, right: 340, bottom: 150 } },
  ];
  assert.equal(spatialTarget({ left: 0, top: 0, right: 40, bottom: 40 }, stagger, 'right'), 'near');
});
