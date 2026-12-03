// Line names on the phone (comandes ADR 0011; apps/player/ordering/logic/line-name.ts): the two formatters mirror
// @comandes/domain's `lineNameFor` and `countedLineName`, and until the wire carries `lineName` a line is named by its
// product with no plural of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countedLineName, kindsOf, lineNameFor, lineNameOf } from '../../../../../player/ordering/logic/line-name.ts';

const ESTRELLA = { one: 'Estrella', other: 'Estrelles' };
const XIPS = { one: 'Patates xips', other: 'Patates xips' };

test('lineNameFor: `one` for 1, `other` for any other count', () => {
  assert.equal(lineNameFor(1, ESTRELLA), 'Estrella');
  assert.equal(lineNameFor(2, ESTRELLA), 'Estrelles');
  assert.equal(lineNameFor(0, ESTRELLA), 'Estrelles');
});

test('countedLineName: the plural with its count; a name with no plural of its own gets ×; one alone has no number', () => {
  assert.equal(countedLineName(1, ESTRELLA), 'Estrella');
  assert.equal(countedLineName(2, ESTRELLA), '2 Estrelles');
  assert.equal(countedLineName(3, XIPS), '3 × Patates xips');
  assert.equal(countedLineName(1, XIPS), 'Patates xips');
});

test('lineNameOf: the fallback until the wire has `lineName`: the product (or a custom amount) with no plural', () => {
  const beer = { kind: 'menuEntry', productName: 'Birra' } as Parameters<typeof lineNameOf>[0];
  const custom = { kind: 'customAmount', description: 'Gel' } as Parameters<typeof lineNameOf>[0];
  assert.deepEqual(lineNameOf(beer), { one: 'Birra', other: 'Birra' });
  assert.deepEqual(lineNameOf(custom), { one: 'Gel', other: 'Gel' });
});

test('kindsOf: lines gathered by name, units summed, first seen first', () => {
  assert.deepEqual(
    kindsOf([
      { name: ESTRELLA, quantity: 1 },
      { name: XIPS, quantity: 2 },
      { name: { ...ESTRELLA }, quantity: 3 },
    ]),
    [
      { name: ESTRELLA, units: 4 },
      { name: XIPS, units: 2 },
    ],
  );
  const bikinis = kindsOf([
    { name: { one: 'Bikini', other: 'Bikinis' }, quantity: 1 },
    { name: { one: 'Bikini', other: 'Bikini' }, quantity: 1 },
  ]);
  assert.equal(bikinis.length, 2, 'a different plural is another name');
});
