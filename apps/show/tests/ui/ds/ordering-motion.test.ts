// The ordering components' pure parts (apps/player/ordering/COMPONENTS.md; ANIMATIONS.md › Ordering): RollingNumber's
// columns (`total-tick`) and NumberDisc's spinning strips (`order-number`), QuantityStepper's bounds (`stepper-tick`,
// `add-morph`), the flight into the cart (`add-fly`, motion/fly-path.ts), and StickerImage's crossfade layers
// (`sticker-swap`), ChoiceCards' grid (the columns and pictures by the count), the confetti's colours and NumberDisc's square.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hexOf } from '../../../../../packages/ui/motion/confetti-burst.ts';
import { FLY, flyPlan, flyTracks } from '../../../../../packages/ui/motion/fly-path.ts';
import { cardColumns, cardPicture, unbrokenHyphens } from '../../../../../packages/ui/components/choice-cards.ts';
import { clampValue, stepValue, stepperLook } from '../../../../../packages/ui/components/quantity-stepper.ts';
import { stickerPick, stickerReady, stickerSettled, stickerStack, stickerTarget, type StickerStack } from '../../../../../packages/ui/components/sticker-stack.ts';
import { columnsText, digitsValue, rollColumns, rollCount, rollDirection, spinStrip } from '../../../../../packages/ui/components/rolling-number.ts';

test('RollingNumber: the first value shows still, one column per character, keyed from the right', () => {
  const cols = rollColumns(null, '14,00 €', 'auto');
  assert.equal(columnsText(cols), '14,00 €');
  assert.deepEqual(cols.map((c) => c.key), [6, 5, 4, 3, 2, 1, 0]);
  assert.ok(cols.every((c) => c.from === null && c.seq === 0));
});

test('RollingNumber: only the changed characters roll, right to left, the €, the comma and the space stay', () => {
  const first = rollColumns(null, '9,50 €', 'auto');
  const next = rollColumns(first, '9,80 €', 'auto');
  const rolling = next.filter((c) => c.from !== null);
  assert.deepEqual(rolling.map((c) => [c.from, c.char, c.order]), [['5', '8', 0]]);
  assert.equal(rollCount(next), 1);
  // 9,80 € → 10,30 €: a new column on the left rolls in from blank; the others keep their place from the right.
  const wider = rollColumns(next, '10,30 €', 'auto');
  assert.equal(columnsText(wider), '10,30 €');
  const changed = wider.filter((c) => c.from !== null).map((c) => [c.key, c.from, c.char, c.order]);
  assert.deepEqual(changed, [
    [6, '', '1', 2],
    [5, '9', '0', 1],
    [3, '8', '3', 0],
  ]);
  // A column that rolls again restarts (its seq), one that stays keeps it.
  const again = rollColumns(wider, '10,40 €', 'auto');
  const tenths = again.find((c) => c.key === 3);
  const lead = again.find((c) => c.key === 6);
  assert.equal(tenths?.seq, 3);
  assert.equal(lead?.seq, 1);
  assert.equal(lead?.from, null);
});

test('RollingNumber: digits roll up when the number grows and down when it shrinks; forced either way', () => {
  assert.equal(digitsValue('14,00 €'), 1400);
  assert.equal(digitsValue('€'), null);
  assert.equal(rollDirection('9,50 €', '10,00 €', 'auto'), 1);
  assert.equal(rollDirection('10,00 €', '9,50 €', 'auto'), -1);
  assert.equal(rollDirection('3', '3', 'auto'), 1);
  assert.equal(rollDirection('3', '2', 'up'), 1);
  assert.equal(rollDirection('2', '3', 'down'), -1);
  const down = rollColumns(rollColumns(null, '12', 'auto'), '9', 'auto');
  assert.equal(columnsText(down), '9');
  assert.ok(down.every((c) => c.dir === -1));
});

test("NumberDisc: a reveal's strip ends on its digit at the top, passing the digits after it; a symbol doesn't spin", () => {
  assert.deepEqual(spinStrip('3', 4), ['3', '4', '5', '6', '7']);
  assert.deepEqual(spinStrip('8', 3), ['8', '9', '0', '1']);
  assert.equal(spinStrip('7', 12).length, 13);
  assert.deepEqual(spinStrip('A', 12), ['A']);
  assert.deepEqual(spinStrip('5', 0), ['5']);
});

test('QuantityStepper: − and + stay within min and max; a press past a bound is refused', () => {
  const bounds = { min: 0, max: 3 };
  assert.equal(stepValue(0, 1, bounds), 1);
  assert.equal(stepValue(3, 1, bounds), null);
  assert.equal(stepValue(0, -1, bounds), null);
  assert.equal(stepValue(2, -1, bounds), 1);
  // a value from outside the bounds counts as clamped
  assert.equal(clampValue(9, bounds), 3);
  assert.equal(stepValue(9, -1, bounds), 2);
  assert.equal(clampValue(-2, { min: 1, max: 20 }), 1);
});

test('QuantityStepper: what it draws: the lone + at min with collapse, the bin before the last one goes, the bounds', () => {
  const bounds = { min: 0, max: 2 };
  assert.deepEqual(stepperLook(0, bounds, true, true), { collapsed: true, lessUsable: false, moreUsable: true, lessIcon: 'trash' });
  assert.equal(stepperLook(0, bounds, false, true).lessIcon, 'minus');
  assert.deepEqual(stepperLook(1, bounds, true, true), { collapsed: false, lessUsable: true, moreUsable: true, lessIcon: 'trash' });
  assert.deepEqual(stepperLook(2, bounds, true, true), { collapsed: false, lessUsable: true, moreUsable: false, lessIcon: 'minus' });
  // without collapse the − stays, refused at min; with a min of 1 the bin never shows (the product page's quantity)
  assert.equal(stepperLook(0, bounds, false, true).collapsed, false);
  assert.equal(stepperLook(1, { min: 1, max: 20 }, false, true).lessIcon, 'minus');
  assert.equal(stepperLook(1, bounds, true, false).lessIcon, 'minus');
});

test('add-fly: centre to centre, the arc rises above the higher end, the clone starts where the source is in its layer', () => {
  const from = { x: 20, y: 300, width: 56, height: 56 };
  const to = { x: 30, y: 700, width: 30, height: 30 };
  const plan = flyPlan(from, to, { x: 0, y: 100 });
  assert.deepEqual([plan.left, plan.top, plan.width, plan.height], [20, 200, 56, 56]);
  assert.equal(plan.dx, 45 - 48);
  assert.equal(plan.dy, 715 - 328);
  assert.equal(plan.apex, -FLY.rise);
  // a target above the source: the apex is `rise` above the target
  const up = flyPlan(to, from, { x: 0, y: 0 });
  assert.equal(up.apex, up.dy - FLY.rise);
  assert.ok(up.apex < up.dy);
  assert.equal(flyPlan(from, to, { x: 0, y: 0 }, 64).apex, -64);
});

test('add-fly: the tracks: X decelerates over the flight, Y rises for 30 % then falls on the ease-in, the clone shrinks, turns and fades at the end', () => {
  const plan = flyPlan({ x: 0, y: 0, width: 40, height: 40 }, { x: 200, y: 400, width: 20, height: 20 }, { x: 0, y: 0 });
  const tracks = flyTracks(plan, { durationMs: 520, easeOut: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  assert.equal(tracks.x[0]?.['easing'], 'cubic-bezier(0.2, 0.8, 0.2, 1)');
  assert.equal(tracks.x.at(-1)?.['translate'], `${plan.dx}px 0px`);
  assert.equal(tracks.y[1]?.offset, FLY.riseShare);
  assert.equal(tracks.y[1]?.['translate'], `0px ${plan.apex}px`);
  assert.equal(tracks.y[1]?.easing, FLY.fallEasing);
  assert.equal(tracks.y.at(-1)?.['translate'], `0px ${plan.dy}px`);
  assert.equal(tracks.shrink.at(-1)?.['scale'], FLY.endScale);
  assert.equal(tracks.shrink.at(-1)?.['rotate'], `${FLY.turnDeg}deg`);
  // the fade: whole until its last 60 ms
  assert.equal(tracks.fade[1]?.offset, 1 - 60 / 520);
  assert.equal(tracks.fade.at(-1)?.['opacity'], 0);
  // a nonsense length never gives an offset outside 0…1
  const odd = flyTracks(plan, { durationMs: 0, easeOut: 'ease-out', riseShare: 2 });
  assert.equal(odd.fade[1]?.offset, 0);
  assert.equal(odd.y[1]?.offset, 0.9);
});

const phases = (stack: StickerStack): string[] => stack.layers.map((l) => `${l.src}:${l.phase}`);
const idOf = (stack: StickerStack, src: string): number => {
  const layer = stack.layers.find((l) => l.src === src && l.phase === 'pending');
  assert.ok(layer, `no pending ${src}`);
  return layer.id;
};

test('StickerImage: the first file just shows; a new one waits unseen, then crossfades in as the old fades out', () => {
  let stack = stickerStack('a.svg');
  assert.deepEqual(phases(stack), ['a.svg:shown']);
  assert.equal(stickerPick(stack, 'a.svg'), stack);
  stack = stickerPick(stack, 'b.svg');
  assert.deepEqual(phases(stack), ['a.svg:shown', 'b.svg:pending']);
  assert.equal(stickerTarget(stack), 'b.svg');
  const b = idOf(stack, 'b.svg');
  stack = stickerReady(stack, b);
  assert.deepEqual(phases(stack), ['a.svg:leaving', 'b.svg:arriving']);
  // The leaving one's own end changes nothing; the arriving one's end removes it.
  assert.equal(stickerSettled(stack, 0), stack);
  stack = stickerSettled(stack, b);
  assert.deepEqual(phases(stack), ['b.svg:shown']);
  assert.equal(stack.layers[0]?.id, b);
});

test('StickerImage: rapid picks never stack stale pictures or flash empty; the latest pick wins', () => {
  let stack = stickerPick(stickerStack('a.svg'), 'b.svg');
  const b = idOf(stack, 'b.svg');
  // c comes before b is decoded: b is dropped unseen; b's late decode changes nothing.
  stack = stickerPick(stack, 'c.svg');
  assert.deepEqual(phases(stack), ['a.svg:shown', 'c.svg:pending']);
  assert.equal(stickerReady(stack, b), stack);
  const c = idOf(stack, 'c.svg');
  stack = stickerReady(stack, c);
  assert.deepEqual(phases(stack), ['a.svg:leaving', 'c.svg:arriving']);
  // d is ready mid-fade: that fade ends at once (a goes, c whole), then c fades out as d fades in. Two pictures at most.
  stack = stickerPick(stack, 'd.svg');
  assert.deepEqual(phases(stack), ['a.svg:leaving', 'c.svg:arriving', 'd.svg:pending']);
  const d = idOf(stack, 'd.svg');
  stack = stickerReady(stack, d);
  assert.deepEqual(phases(stack), ['c.svg:leaving', 'd.svg:arriving']);
  // c's fade-in end, cut short, changes nothing now.
  assert.equal(stickerSettled(stack, c), stack);
  stack = stickerSettled(stack, d);
  assert.deepEqual(phases(stack), ['d.svg:shown']);
});

test('StickerImage: picking back the picture on screen drops the pending one', () => {
  let stack = stickerPick(stickerStack('a.svg'), 'b.svg');
  stack = stickerPick(stack, 'a.svg');
  assert.deepEqual(phases(stack), ['a.svg:shown']);
  // Mid-fade, back to the arriving one: the pending one goes, the fade carries on.
  stack = stickerPick(stack, 'b.svg');
  stack = stickerReady(stack, idOf(stack, 'b.svg'));
  stack = stickerPick(stack, 'c.svg');
  stack = stickerPick(stack, 'b.svg');
  assert.deepEqual(phases(stack), ['a.svg:leaving', 'b.svg:arriving']);
  // Back to the leaving one: it comes back as a new layer, fading in over the one it was leaving.
  stack = stickerPick(stack, 'a.svg');
  assert.deepEqual(phases(stack), ['a.svg:leaving', 'b.svg:arriving', 'a.svg:pending']);
});

test('ChoiceCards: the grid follows the count (the user, 4 Dec): 2 side by side, 3 in a row, 4 as 2 × 2, 5+ in rows of 3', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 9].map(cardColumns), [2, 2, 3, 2, 3, 3, 3, 3]);
  assert.deepEqual([1, 2, 3, 4, 5, 7].map(cardPicture), ['l', 'l', 's', 'm', 's', 's'], '96 px for two, 80 for 2 × 2, 72 in rows of three');
  assert.equal(unbrokenHyphens('Coca-Cola Zero'), 'Coca\u2011Cola Zero', 'a name never breaks after its hyphen');
  assert.equal(unbrokenHyphens('Nestea'), 'Nestea');
});

test('confetti: a colour the canvas normalised to #rrggbb is taken as it is; anything else is left out', () => {
  assert.equal(hexOf('#ffc531'), '#ffc531');
  assert.equal(hexOf('#663399'), '#663399', 'a name (rebeccapurple) comes back from the canvas as a hex');
  assert.equal(hexOf('oklch(0.7 0.15 60)'), null, 'a wide-gamut colour comes back as written');
  assert.equal(hexOf('rgba(1, 2, 3, 0.5)'), null, 'a colour with alpha');
  assert.equal(hexOf(''), null);
});

test('NumberDisc: square by its face, never by aspect-ratio on the size container (5 Dec: exponential layout in the Order page\'s grids)', () => {
  const css = readFileSync(new URL('../../../../../packages/ui/components/number-disc.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  const rule = (selector: string): string => {
    const at = css.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, `${selector} has its rule`);
    return css.slice(at, css.indexOf('}', at));
  };
  assert.match(rule('.number-disc'), /container-type: inline-size/u);
  assert.doesNotMatch(rule('.number-disc'), /aspect-ratio/u, 'aspect-ratio with a percentage width (xl) relaid the disc out on every grid pass above it');
  assert.match(rule('.number-disc__face'), /block-size: 100cqi/u, 'the face is as tall as the disc is wide');
});
