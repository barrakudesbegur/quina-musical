// The phone's sponsor list while its sticker files arrive (packages/ui/components/sponsor-reveal.ts; ANIMATIONS.md ›
// logo-reveal): laid out from the first sponsor as far as every size is known, every line of that run shown but the
// last, which waits until it is full or the whole list is laid out, so a shown line never re-centres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laidOut, shownOf } from '../../../../../packages/ui/components/sponsor-reveal.ts';

test('laid out: the run of known sizes from the first sponsor, up to the first one still unknown', () => {
  assert.equal(laidOut([]), 0);
  assert.equal(laidOut([false, true, true]), 0);
  assert.equal(laidOut([true, true, false, true]), 2);
  assert.equal(laidOut([true, true, true]), 3);
});

test('shown: every line but the last while the list is still arriving', () => {
  // three lines (centres 20, 70, 120) of 3, 3 and 2 laid out, 12 in the list: the third line may still grow
  assert.equal(shownOf([20, 20, 20, 70, 70, 70, 120, 120], 12), 6);
  // the second line's last sticker started a third line: the first two are full
  assert.equal(shownOf([20, 20, 20, 70, 70, 70, 120], 12), 6);
  // one line so far: it waits
  assert.equal(shownOf([20, 20], 12), 0);
  assert.equal(shownOf([], 12), 0);
});

test('shown: all of them once the whole list is laid out, its last line too', () => {
  assert.equal(shownOf([20, 20, 20, 70, 70], 5), 5);
  assert.equal(shownOf([], 0), 0);
});

test('a line shares one centre, to within a pixel (sizes in whole pixels centre on half ones)', () => {
  assert.equal(shownOf([20, 20.5, 19.5, 70, 70.5], 9), 3);
});
