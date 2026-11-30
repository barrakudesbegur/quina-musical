// C3 · Sheet's title on one line (packages/ui/components/sheet-title.ts): the largest step of the type scale whose one
// line fits, and a title too long for all of them wraps at --text-xl.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TITLE_STEPS, WRAP_STEP, titleStep } from '../../../../../packages/ui/components/sheet-title.ts';

test('a title takes the largest step whose one line fits, and wraps at --text-xl when none does', () => {
  // Widths of «LA TEVA COMANDA» at each step against a 360 px phone's 200 px: 217, 203, 149.
  const widths: Record<string, number> = { '': 217, xl: 203, lg: 149 };
  assert.equal(titleStep((step) => widths[step]! > 200), 'lg');
  assert.equal(titleStep((step) => widths[step]! > 238), '', 'a 390 px phone: the sheet’s own size');
  assert.equal(titleStep((step) => widths[step]! > 210), 'xl');
  assert.equal(titleStep(() => true), WRAP_STEP);
  assert.equal(WRAP_STEP, 'xl');
  assert.deepEqual([...TITLE_STEPS], ['', 'xl', 'lg'], 'largest first');
});
