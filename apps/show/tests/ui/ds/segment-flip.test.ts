// SegmentedControl's thumb slide as a FLIP (packages/ui/components/segment-flip.ts; ANIMATIONS.md › segment-slide): laid
// out under the new option at once, it plays from where it showed by translate and scale (from its left edge) only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { msOf, shownSpan, slideFrom } from '../../../../../packages/ui/components/segment-flip.ts';

test('where the thumb shows: its box, or its box moved by a slide under way', () => {
  assert.deepEqual(shownSpan({ left: 10, width: 100 }, 'none', 'none'), { left: 10, width: 100 });
  assert.deepEqual(shownSpan({ left: 110, width: 100 }, '-40px 0px', '1.5 1'), { left: 70, width: 150 });
  assert.deepEqual(shownSpan({ left: 110, width: 100 }, '-40px', '0.5'), { left: 70, width: 50 });
});

test('the slide into the new box starts where the thumb showed', () => {
  // equal columns: a translate only
  assert.deepEqual(slideFrom({ left: 10, width: 100 }, { left: 114, width: 100 }), { translate: '-104px 0px', scale: '1 1' });
  // weighted columns (1.5 : 1): it also grows from its left edge
  assert.deepEqual(slideFrom({ left: 10, width: 150 }, { left: 164, width: 100 }), { translate: '-154px 0px', scale: '1.5 1' });
  // interrupted halfway back: from where it shows
  const halfway = shownSpan({ left: 114, width: 100 }, '-52px 0px', 'none');
  assert.deepEqual(slideFrom(halfway, { left: 10, width: 100 }), { translate: '52px 0px', scale: '1 1' });
});

test('no slide when it does not move, or a box has no width', () => {
  assert.equal(slideFrom({ left: 10, width: 100 }, { left: 10.2, width: 100 }), null);
  assert.equal(slideFrom({ left: 10, width: 100 }, { left: 50, width: 0 }), null);
  assert.equal(slideFrom({ left: 10, width: 0 }, { left: 50, width: 100 }), null);
});

test('a CSS time in ms', () => {
  assert.equal(msOf('280ms'), 280);
  assert.equal(msOf(' 0.28s'), 280);
  assert.equal(msOf('0s'), 0);
  assert.equal(msOf(''), 0);
  assert.equal(msOf('var(--x)'), 0);
});
