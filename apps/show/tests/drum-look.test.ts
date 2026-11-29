// The projector drum's agreed look (D294, board Abans-28nov-Projector-Joc): which cards are in view as the drum turns,
// how dark each is, and where it sits, in the board's numbers (radius 980, 22° apart, 1 − 0.16 a step).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DRUM_LOOK, cardTransform, cardsInView, shadeAt } from '../../stage/model/drum-look.ts';

const CSS = readFileSync(new URL('../../stage/render/drum.css', import.meta.url), 'utf8');
/** Today's show page, which places the same drum in the stage's band (D348). */
const SHOW_CSS = readFileSync(new URL('../engine/css/show.css', import.meta.url), 'utf8');
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('at rest on a card: it in the window and four each side, as the board draws them', () => {
  const cards = cardsInView(10, 70);
  assert.deepEqual(cards.map((c) => c.index), [6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.deepEqual(cards.map((c) => c.offset), [-4, -3, -2, -1, 0, 1, 2, 3, 4]);
});

test('half a card turned: nine cards, none twice, each the same distance it is from the window', () => {
  const cards = cardsInView(10.5, 70);
  assert.equal(cards.length, 9);
  assert.equal(new Set(cards.map((c) => c.index)).size, 9);
  for (const c of cards) assert.ok(Math.abs(c.offset) <= DRUM_LOOK.reach);
  assert.ok(cards.some((c) => c.index === 10 && close(c.offset, -0.5)) && cards.some((c) => c.index === 11 && close(c.offset, 0.5)));
});

test('the drum wraps: the cards either side of the first are the last ones, at any lap', () => {
  for (const position of [0, 70, -140, 0.25 + 70 * 3]) {
    const cards = cardsInView(position, 70);
    const byOffset = new Map(cards.map((c) => [Math.round(c.offset - (position - Math.floor(position))), c.index]));
    assert.equal(byOffset.get(-1), 69, `at ${position}`);
    assert.equal(byOffset.get(0), 0);
    assert.equal(byOffset.get(1), 1);
  }
});

test('a small drum never shows a card on both sides, nor any card twice', () => {
  for (const count of [1, 2, 3, 5, 8, 9, 10]) {
    for (let position = -3; position <= 3; position += 0.125) {
      const cards = cardsInView(position, count);
      assert.ok(cards.length >= 1 && cards.length <= count, `${count} at ${position}`);
      assert.equal(new Set(cards.map((c) => c.index)).size, cards.length, `${count} at ${position}`);
      for (const c of cards) assert.ok(Math.abs(c.offset) <= Math.max(0.5, (count - 1) / 2) + 1e-9);
    }
  }
  assert.deepEqual(cardsInView(0, 0), []);
  assert.deepEqual(cardsInView(Number.NaN, 70), []);
});

test("each card darkens 16 % a step from the window, as the board's brightness(1 − 0.16 × steps)", () => {
  assert.equal(shadeAt(0), 0);
  assert.ok(close(shadeAt(1), 0.16) && close(shadeAt(-2), 0.32) && close(shadeAt(4), 0.64));
  assert.ok(close(shadeAt(0.5), 0.08));
  assert.equal(shadeAt(100), 1);
});

test('a card is turned its steps round the axis and out to the rim; the board numbers live in drum.css', () => {
  assert.equal(DRUM_LOOK.stepDeg, 22);
  assert.equal(cardTransform(0), 'rotateY(0.000deg) translateZ(var(--drum-radius))');
  assert.equal(cardTransform(-1.5), 'rotateY(-33.000deg) translateZ(var(--drum-radius))');
  for (const piece of [
    '--drum-radius: calc(980 * var(--drum-unit))',
    'perspective: calc(1900 * var(--drum-unit))',
    'width: calc(380 * var(--drum-unit))',
    'border: calc(7 * var(--drum-unit)) solid var(--drum-ink)',
    'width: calc(408 * var(--drum-unit))',
    '0 0 0 calc(8 * var(--drum-unit)) var(--drum-gold)',
    'width: calc(1300 * var(--drum-unit))',
    '--drum-unit: calc(var(--band-h) / 560)',
  ]) assert.ok(CSS.includes(piece), `drum.css: ${piece}`);
  assert.ok(SHOW_CSS.includes('--drum-unit: calc(var(--stage-band-height, 60vh) / 560)'), "show.css: the show page's drum from the stage's band");
  // No caption under a cover: nothing names a song on the drum before (or after) it lands.
  assert.ok(!/\.caption\b/.test(CSS));
});
