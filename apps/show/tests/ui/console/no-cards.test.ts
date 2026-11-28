// D335: without valid cards in play for the round, the header's Heat meter is switched off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heatMeterLook } from '../../../../console/logic/no-cards.ts';

test('the Heat meter: empty before the night, switched off without valid cards, else on', () => {
  assert.equal(heatMeterLook('before', 0), 'before');
  assert.equal(heatMeterLook('before', 200), 'before');
  assert.equal(heatMeterLook('play', 0), 'off');
  assert.equal(heatMeterLook('interval', 0), 'off');
  assert.equal(heatMeterLook('play', 200), 'on');
  assert.equal(heatMeterLook('check', 1), 'on');
});
