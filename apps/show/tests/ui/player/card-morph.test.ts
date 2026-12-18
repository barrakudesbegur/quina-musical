// `tile-open`'s morph (the user, 4 Dec, B12): a tile and its opened card share their frame, header, mark, label, count,
// a named card's number (D622) and song slots, each named once on each side (logic/card-morph.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MORPH_PARTS, cellName, labelTarget, morphNames, partName } from '../../../../player/logic/card-morph.ts';

test('the six parts, then one name per song slot both sides have', () => {
  const names = morphNames(12, 12);
  assert.deepEqual(names.slice(0, 6), ['card-frame', 'card-header', 'card-mark', 'card-label', 'card-count', 'card-number']);
  assert.equal(names.length, 6 + 12);
  assert.equal(names[6], cellName(0));
  assert.equal(names.at(-1), cellName(11));
  assert.equal(new Set(names).size, names.length, 'every name once: a duplicate cancels the whole transition');
});

test('a card with no grid yet (its data still loading) morphs its frame and header only', () => {
  assert.deepEqual(morphNames(12, 0), MORPH_PARTS.map(partName));
  assert.equal(morphNames(15, 12).length, 6 + 12);
});

test("the tile's label becomes the card's name when it has one, else its number", () => {
  assert.equal(labelTarget(true), 'name');
  assert.equal(labelTarget(false), 'number');
});
