// `mark-bob` behind a drawer (apps/player/logic/drawer-hides.ts; ANIMATIONS.md): a mark a still drawer hides stops; a
// drawer that rises, is dragged, springs back or leaves hides nothing; a short drawer hides only what is under it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hidden, hidingBoxes } from '../../../../player/logic/drawer-hides.ts';

const tall = { top: 96, left: 0, right: 390 };
const short = { top: 600, left: 0, right: 390 };

test('only the still drawers hide anything', () => {
  assert.deepEqual(hidingBoxes([{ box: tall, still: true }]), [tall]);
  assert.deepEqual(hidingBoxes([{ box: tall, still: false }]), []);
  // a drawer over another: the one under it still hides while the top one is dragged
  assert.deepEqual(hidingBoxes([{ box: tall, still: true }, { box: short, still: false }]), [tall]);
});

test('a mark is hidden when it lies wholly below a still drawer’s top edge and between its sides', () => {
  const mark = (top: number, left = 100) => ({ top, left, right: left + 20 });
  assert.equal(hidden(mark(300), [tall]), true);
  assert.equal(hidden(mark(90), [tall]), false, 'it starts above the sheet: it shows');
  assert.equal(hidden(mark(300), [short]), false, 'above a short drawer: it shows');
  assert.equal(hidden(mark(700), [short]), true);
  assert.equal(hidden(mark(1200), [tall]), true, 'below the screen, under the sheet that reaches its bottom');
  assert.equal(hidden(mark(300), []), false);
});

test('a drawer narrower than the screen (a wide one) hides only what is between its sides', () => {
  const narrow = { top: 96, left: 200, right: 712 };
  assert.equal(hidden({ top: 300, left: 100, right: 120 }, [narrow]), false);
  assert.equal(hidden({ top: 300, left: 190, right: 210 }, [narrow]), false, 'across its edge');
  assert.equal(hidden({ top: 300, left: 300, right: 320 }, [narrow]), true);
});
