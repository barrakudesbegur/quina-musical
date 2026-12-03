// Line names on the phone (comandes ADR 0011; apps/player/ordering/logic/line-name.ts): the wire's `lineName` and
// `otherPicks`, with comandes's formatters (`lineNameFor`, `countedLineName`, mirrored in packages/comandes); a line
// from a comandes before line names is named by its product with no plural of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countedLineName, countedNameOf, kindsOf, lineNameFor, lineNameOf, oneLineOf, quietPartOf } from '../../../../../player/ordering/logic/line-name.ts';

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

type Line = Parameters<typeof lineNameOf>[0];

test('lineNameOf: the wire’s `lineName`; without one (an older comandes), the product (or a custom amount) with no plural', () => {
  const estrella = { kind: 'menuEntry', productName: 'Birra', variantName: 'Estrella', options: [], lineName: ESTRELLA, otherPicks: [], quantity: 2 } as unknown as Line;
  assert.deepEqual(lineNameOf(estrella), ESTRELLA);
  assert.equal(countedNameOf(estrella), '2 Estrelles');
  const beer = { kind: 'menuEntry', productName: 'Birra', options: [], quantity: 1 } as unknown as Line;
  const custom = { kind: 'customAmount', description: 'Gel', quantity: 1 } as unknown as Line;
  assert.deepEqual(lineNameOf(beer), { one: 'Birra', other: 'Birra' });
  assert.deepEqual(lineNameOf(custom), { one: 'Gel', other: 'Gel' });
});

test('one line per order line: the counted name, then quiet what the name doesn’t say, a card’s price label first', () => {
  const rom = { kind: 'menuEntry', productName: 'Combinat', options: [], lineName: { one: 'Combinat de rom', other: 'Combinats de rom' }, otherPicks: ['Fanta Taronja'], quantity: 2 } as unknown as Line;
  assert.equal(oneLineOf(rom), '2 Combinats de rom · Fanta Taronja');
  const card = { kind: 'menuEntry', productName: 'Cartró normal', options: [], lineName: { one: 'Cartró normal', other: 'Cartrons normals' }, otherPicks: [], priceLabel: 'Des de la Quina 3', quantity: 1 } as unknown as Line;
  assert.equal(quietPartOf(card), 'Des de la Quina 3');
  assert.equal(oneLineOf(card), 'Cartró normal · Des de la Quina 3');
  const old = { kind: 'menuEntry', productName: 'Combinat', variantName: undefined, options: [{ name: 'Rom' }, { name: 'Tònica' }], quantity: 1 } as unknown as Line;
  assert.equal(oneLineOf(old), 'Combinat · Rom · Tònica', 'an older comandes: the picks after the product');
  assert.equal(quietPartOf({ kind: 'menuEntry', productName: 'Birra', options: [], lineName: ESTRELLA, otherPicks: [] } as unknown as Line), null);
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
