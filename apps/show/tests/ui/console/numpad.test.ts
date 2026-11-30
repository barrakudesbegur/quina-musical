// The Claim number pad.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padKeyFromKeyboard, padPress, padValue, type PadKey } from '../../../../console/logic/numpad.ts';

const limits = { maxDigits: 4, max: 9999 };
const type = (keys: PadKey[]) => keys.reduce((d, k) => padPress(d, k, limits), '');

test('typing digits, backspace and clear', () => {
  assert.equal(type(['1', '2', '3']), '123');
  assert.equal(type(['1', '2', 'back']), '1');
  assert.equal(type(['1', '2', 'clear', '7']), '7');
  assert.equal(type(['back']), '');
});

test('no leading zero, at most 4 digits', () => {
  assert.equal(type(['0', '0', '5']), '5');
  assert.equal(type(['1', '0', '0', '0', '9']), '1000');
});

test('the value is a card number 1..9999, else null', () => {
  assert.equal(padValue('', limits), null);
  assert.equal(padValue('57', limits), 57);
  assert.equal(padValue('9999', limits), 9999);
  assert.equal(padValue('0', limits), null);
  assert.equal(padValue('12a', limits), null);
  assert.equal(padValue('500', { maxDigits: 4, max: 400 }), null);
});

test('physical keys map onto the pad', () => {
  assert.equal(padKeyFromKeyboard('7'), '7');
  assert.equal(padKeyFromKeyboard('Backspace'), 'back');
  assert.equal(padKeyFromKeyboard('Delete'), 'clear');
  assert.equal(padKeyFromKeyboard('Enter'), null);
  assert.equal(padKeyFromKeyboard('a'), null);
});

test("F43: the smart keypad, as the phone's: only digits that can still lead to a printed card's number", async () => {
  const { padCatalog } = await import('../../../../../packages/ui/components/number-pad.ts');
  const { padEnabled } = await import('../../../../console/logic/numpad.ts');
  // Printed cards 1–360 and 4120.
  const catalog = padCatalog([...Array.from({ length: 360 }, (_, i) => i + 1), 4120]);
  const smart = { maxDigits: 4, max: 9999, catalog };
  const keys = (digits: string) => [...padEnabled(digits, smart)].sort().join('');
  assert.equal(keys(''), '123456789', 'never a leading zero');
  assert.equal(keys('36'), '0', '36 leads only to 360');
  assert.equal(keys('37'), '', 'no printed card goes on from 37');
  assert.equal(keys('41'), '2', 'on to 4120');
  // A disabled key types nothing, also from the laptop's keyboard; ⌫ and Delete still work.
  const typed = (keys: PadKey[]) => keys.reduce((d, k) => padPress(d, k, smart), '');
  assert.equal(typed(['3', '7', '1']), '37', '#37 is printed; nothing goes on from it');
  assert.equal(typed(['4', '1', '2', '0']), '4120');
  assert.equal(typed(['3', '6', '5']), '36');
  assert.equal(typed(['3', '6', 'back', '5']), '35');
  // Before cards.json loads: any number up to the highest (no leading zero, four digits at most).
  assert.equal([...padEnabled('', limits)].sort().join(''), '123456789');
  assert.equal([...padEnabled('999', limits)].sort().join(''), '0123456789');
  assert.equal([...padEnabled('9999', limits)].sort().join(''), '');
  assert.equal([...padEnabled('5', { maxDigits: 4, max: 400 })].sort().join(''), '0123456789');
  assert.equal([...padEnabled('50', { maxDigits: 4, max: 400 })].sort().join(''), '', '500 is past the highest card');
});
