// The compact order pill's fit (apps/player/ordering/logic/pill-fit.ts; UX.md § 5.2): the status word steps down from 15
// to 11 px beside the sticker; where it can't, a ✓ or ✕ disc stays and the word goes, else the sticker steps out and the
// word takes its room; where nothing fits, the sticker and the number, or the number alone in a slot too narrow for both.
// The word is measured with each step's own size and spacing, so the word shown before never changes the fit (the
// stale fit of 5 Dec: «Cancel·lada» hidden at 360 px after most moments, shown after «A la barra!»).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PILL_BESIDE_WORD, PILL_WORD_STEPS, pillWordFit, type PillWordStep } from '../../../../../player/ordering/logic/pill-fit.ts';

/** A word's width as the canvas would say it: `perEm` em a character at the step's size, plus the step's spacing. */
const widths = (word: string, perEm = 0.55) => (step: PillWordStep) => {
  const px = step.rem * 16;
  return word.length * (perEm * px + step.spacingEm * px);
};
/** The compact pill's width at 360, 390 and 412 px phones (the 14rem corners: the column less 224 px and 8 px). */
const AT_360 = 128;
const AT_390 = 158;
const AT_412 = 180;
const TWO_DIGITS = 39;

test('the steps: 15, 13, 12 and 11 px, each with its own spacing (the word is drawn with these numbers)', () => {
  assert.deepEqual(
    PILL_WORD_STEPS.map((s) => [s.fit, s.rem * 16, s.spacingEm]),
    [
      ['', 15, 0.01],
      ['m', 13, 0.01],
      ['s', 12, 0],
      ['xs', 11, -0.01],
    ],
  );
  assert.deepEqual(PILL_BESIDE_WORD, { withSticker: 78, tight: 36 });
});

test('room beside the sticker: the largest step that fits, the sticker stays', () => {
  assert.deepEqual(pillWordFit({ width: AT_412, numberRoom: TWO_DIGITS, marked: false }, widths('A punt')), { fit: '', tight: false, step: PILL_WORD_STEPS[0] });
  const smaller = pillWordFit({ width: AT_412, numberRoom: TWO_DIGITS, marked: false }, widths('En marxa'));
  assert.equal(smaller.tight, false);
  assert.notEqual(smaller.fit, 'none');
});

test('a live moment with no room beside the sticker: the sticker steps out and the word takes its room', () => {
  const making = pillWordFit({ width: AT_360, numberRoom: TWO_DIGITS, marked: false }, widths('En marxa'));
  assert.equal(making.tight, true);
  assert.equal(making.fit, 's', '12 px: 52.8 of its 53 px');
  assert.equal(pillWordFit({ width: AT_390, numberRoom: TWO_DIGITS, marked: false }, widths('A la barra!')).tight, true);
});

test('a ✓ or ✕ disc stays: where the word doesn\'t fit beside it, the word goes', () => {
  assert.deepEqual(pillWordFit({ width: AT_360, numberRoom: TWO_DIGITS, marked: true }, widths('Cancel·lada')), { fit: 'none', tight: false, step: null });
  assert.deepEqual(pillWordFit({ width: AT_360, numberRoom: TWO_DIGITS, marked: true }, widths('Gaudeix!')), { fit: 'none', tight: false, step: null });
  const roomy = pillWordFit({ width: AT_412, numberRoom: TWO_DIGITS, marked: true }, widths('Gaudeix!'));
  assert.equal(roomy.tight, false);
  assert.notEqual(roomy.fit, 'none', 'with room, the word beside the ✓');
});

test('nothing fits the word: the sticker stays with the number; a slot too narrow for both, the number alone', () => {
  assert.deepEqual(pillWordFit({ width: AT_360, numberRoom: TWO_DIGITS, marked: false }, widths('De nou en preparació')), { fit: 'none', tight: false, step: null });
  // A 360 px phone with «+1» beside the pill: 90 px.
  assert.deepEqual(pillWordFit({ width: 90, numberRoom: TWO_DIGITS, marked: false }, widths('Cancel·lada')), { fit: 'none', tight: true, step: null });
  assert.deepEqual(pillWordFit({ width: 90, numberRoom: TWO_DIGITS, marked: true }, widths('Cancel·lada')), { fit: 'none', tight: true, step: null });
});

test('each step is measured with its own spacing: a word that fits only at 11 px with its tighter spacing fits there', () => {
  // 61 px of room: at 11 px the -0.01em spacing makes it fit; measured with 15 px's +0.01em it wouldn't (the old bug).
  const word = 'Cancel·lada';
  const room = AT_360 - PILL_BESIDE_WORD.tight - 31;
  const at = (step: PillWordStep) => widths(word, 0.5)(step);
  const xs = PILL_WORD_STEPS[3];
  assert.ok(at(xs) <= room, `${String(at(xs))} ≤ ${String(room)}`);
  assert.ok(word.length * (0.5 * 11 + 0.01 * 15) > room, 'with the spacing of the step before, it would not');
  assert.equal(pillWordFit({ width: AT_360, numberRoom: 31, marked: false }, at).fit, 'xs');
});
