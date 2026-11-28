// D344: a long song title in play shrinks to fit one line, down to a floor, then wraps to two balanced lines at the
// floor; never «…». The rule is pure (model/text-fit.ts); here every character is 0.5 em wide, so a text's width is
// its length × size / 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitText, longestOfBestSplit, type MeasureText } from '../../../../stage/model/text-fit.ts';

const measure: MeasureText = (text, size) => (text.length * size) / 2;
const TITLE = { max: 112, min: 72 };
const CSS = readFileSync(new URL('../../../../stage/stage.css', import.meta.url), 'utf8');

test('a title that fits stays at its agreed size, on one line', () => {
  assert.deepEqual(fitText('Aserejé', measure, 1392, TITLE), { size: 112, lines: 1 });
});

test('a longer title shrinks to the whole pixel that fits one line', () => {
  // 30 characters: 1680 px at 112, 1392 px wide → 92.8 → 92.
  const fit = fitText('a'.repeat(30), measure, 1392, TITLE);
  assert.deepEqual(fit, { size: 92, lines: 1 });
  assert.ok(measure('a'.repeat(30), fit.size) <= 1392);
});

test('exactly at the floor it is still one line', () => {
  // 38 characters: 1392 × 2 / 38 = 73.3 → 73 px, over the floor (39 would be 71.4: under it).
  assert.deepEqual(fitText('a'.repeat(38), measure, 1392, TITLE), { size: 73, lines: 1 });
});

test('below the floor it wraps to two lines at the floor', () => {
  const title = 'Busco un centro de gravedad permanente'; // 38 chars
  assert.deepEqual(fitText(title, measure, 1300, TITLE), { size: 72, lines: 2 });
});

test("two lines are split where the longer is shortest (what text-wrap: balance draws)", () => {
  // «Busco un centro de» (18) / «gravedad permanente» (19): the longer is 19 characters.
  assert.equal(longestOfBestSplit('Busco un centro de gravedad permanente', measure, 2), 19);
  assert.equal(longestOfBestSplit('Aserejé', measure, 2), null, 'one word has no break');
});

test('never cut: when two lines at the floor are still too wide, it goes under the floor to fit', () => {
  const fit = fitText('aaaaaaaaaa bbbbbbbbbb', measure, 200, TITLE);
  assert.equal(fit.lines, 2);
  assert.ok(fit.size < 72 && (10 * fit.size) / 2 <= 200, `${fit.size}`);
  // A single word that can't wrap shrinks on its line.
  const word = fitText('a'.repeat(50), measure, 1392, TITLE);
  assert.deepEqual(word, { size: 55, lines: 1 });
});

test('a floor above the max is the max (the finale title: 84 px, floor 72 px; its artist: 40 px, floor 40 px)', () => {
  assert.deepEqual(fitText('a'.repeat(40), measure, 1392, { max: 40, min: 72 }), { size: 40, lines: 1 });
  // 40 characters at 84 px are 1680 px: 69 px would fit one line, under the floor, so two lines at 72 px.
  assert.deepEqual(fitText(`${'a'.repeat(19)} ${'a'.repeat(20)}`, measure, 1392, { max: 84, min: 72 }), { size: 72, lines: 2 });
});

test("the CSS: the range per line, size, stroke and drop scaled together, two balanced lines, no «…»", () => {
  const title = CSS.slice(CSS.indexOf('\n.play__title {'), CSS.indexOf('}', CSS.indexOf('\n.play__title {')));
  for (const piece of [
    '--text-fit-max: 112px',
    '--text-fit-min: 72px',
    'font-size: calc(var(--text-fit-max) * var(--text-fit-scale, 1))',
    '-webkit-text-stroke: calc(10px * var(--text-fit-scale, 1))',
    'text-shadow: 0 calc(8px * var(--text-fit-scale, 1)) 0',
  ]) {
    assert.ok(title.includes(piece), `.play__title: ${piece}`);
  }
  assert.match(CSS, /\.play__title\[data-lines='2'\],\n\.play__artist\[data-lines='2'\] \{\n  white-space: normal;\n  text-wrap: balance;/);
  assert.ok(!/\.play__(title|artist)[^{]*\{[^}]*text-overflow: ellipsis/.test(CSS), 'no ellipsis on the title or artist');
});
