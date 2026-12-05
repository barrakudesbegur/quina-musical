// The phones' sponsor stickers (packages/ui/components/sticker-zoom.ts; D309, D336, D343): the Premis drawer's flow and
// prize rows at one phone zoom, a max width only for the very long ones (their aspect kept), a name plate for a
// sponsor without a file, the club's own sticker for a prize Barrakudes gives (as big as a sponsor's round one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitSticker, namePlateSize, PHONE_STICKERS, phoneStickerSize, prizeBadge } from '../../../../../packages/ui/components/sticker-zoom.ts';
import { BARRAKUDES_STICKER_SCALE } from '../../../../../packages/ui/brand.ts';

const CSS = readFileSync(new URL('../../../../../packages/ui/components/sponsors.css', import.meta.url), 'utf8');
const rule = (selector: string) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `no rule ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};

/** Prepared stickers: a round badge, wordmarks, a very long one (as Recutrans, Blauet, Figa Estudio are). */
const ROUND = { width: 455, height: 455 };
const WORDMARK = { width: 996, height: 250 };
const LONG = { width: 1600, height: 190 };

test('one phone zoom: a round sticker about 66 px, every sticker its natural size × the same factor (D343)', () => {
  assert.equal(PHONE_STICKERS.zoom, 0.145);
  const round = fitSticker(ROUND, PHONE_STICKERS.zoom, PHONE_STICKERS.flowMaxWidth);
  assert.ok(Math.abs(round.width - 66) < 1, `${round.width}`);
  for (const s of [ROUND, WORDMARK]) {
    const got = fitSticker(s, PHONE_STICKERS.zoom, PHONE_STICKERS.flowMaxWidth);
    assert.ok(Math.abs(got.width - s.width * 0.145) < 1e-9 && Math.abs(got.height - s.height * 0.145) < 1e-9);
  }
});

test('the max width: only a sticker wider than it scales down to fit, its aspect kept (the user, D343)', () => {
  for (const max of [PHONE_STICKERS.rowMaxWidth, PHONE_STICKERS.flowMaxWidth]) {
    const long = fitSticker(LONG, PHONE_STICKERS.zoom, max);
    assert.equal(long.width, max);
    assert.ok(Math.abs(long.width / long.height - LONG.width / LONG.height) < 1e-9, 'aspect kept');
    const round = fitSticker(ROUND, PHONE_STICKERS.zoom, max);
    assert.ok(round.width < max && Math.abs(round.width - ROUND.width * PHONE_STICKERS.zoom) < 1e-9, 'the others keep the zoom');
  }
  // the rows' max leaves the prize text room on a 390 px phone; the flow's is about half the drawer
  assert.ok(PHONE_STICKERS.rowMaxWidth <= 120 && PHONE_STICKERS.flowMaxWidth <= 200 && PHONE_STICKERS.flowMaxWidth > PHONE_STICKERS.rowMaxWidth);
});

test("a sponsor without a file: its name plate, sized as prepare.py sizes a solid 1.6 : 1 box (78 × 49 at the phone's zoom)", () => {
  const plate = fitSticker(namePlateSize(), PHONE_STICKERS.zoom, PHONE_STICKERS.rowMaxWidth);
  assert.ok(Math.abs(plate.width - 78) < 1 && Math.abs(plate.height - 49) < 1, `${plate.width}×${plate.height}`);
});

test('the phone works in the prepared files\' units: the same sizes for files uploaded at factor 1 and at 0.6', () => {
  // The 2026 upload shrank every file by 0.6 (D328's one common factor): a round sticker is 275 px, not 458.
  for (const max of [PHONE_STICKERS.rowMaxWidth, PHONE_STICKERS.flowMaxWidth]) {
    for (const s of [ROUND, WORDMARK, LONG]) {
      const prepared = phoneStickerSize(s, 1, max);
      const shrunk = phoneStickerSize({ width: Math.round(s.width * 0.6), height: Math.round(s.height * 0.6) }, 0.6, max);
      assert.ok(Math.abs(prepared.width - shrunk.width) < 1 && Math.abs(prepared.height - shrunk.height) < 1, `${s.width}: ${prepared.width} vs ${shrunk.width}`);
    }
    // a round sticker about 66 px either way; a very long one at the max width either way
    assert.ok(Math.abs(phoneStickerSize({ width: 273, height: 273 }, 0.6, max).width - 66) < 1);
    assert.equal(phoneStickerSize({ width: 960, height: 114 }, 0.6, max).width, max);
    // a name plate doesn't depend on the files' scale: about a round sticker's area (0.88 of its box) at any factor
    for (const scale of [1, 0.6]) {
      const plate = phoneStickerSize(null, scale, max);
      const round = phoneStickerSize({ width: ROUND.width * scale, height: ROUND.height * scale }, scale, max);
      assert.ok(Math.abs(plate.width - 78) < 1 && Math.abs(plate.height - 49) < 1, `${plate.width}×${plate.height}`);
      const share = (plate.width * plate.height) / (round.width * round.height);
      assert.ok(share > 0.8 && share < 1, String(share));
    }
  }
});

test("a prize row's badge: the sponsor's sticker, its name plate while it has no file, the club's sticker for the club's own", () => {
  assert.equal(prizeBadge({ club: false, logo: '/media/0123456789abcdef0123456789abcdef.png' }), 'sticker');
  assert.equal(prizeBadge({ club: false, logo: null }), 'name');
  assert.equal(prizeBadge({ club: true, logo: null }), 'club', "the club's own prizes: its sticker (the user, 4 and 5 Dec 2026)");
});

test("the club's sticker (brand.ts) is a round sticker at the prepared scale: as big on the phone as a sponsor's round one uploaded at 0.6", () => {
  const svg = readFileSync(new URL('../../../../../packages/ui/assets/brand/barrakudes-sticker.svg', import.meta.url), 'utf8');
  const size = /^<svg width="(\d+)" height="(\d+)"/.exec(svg);
  assert.ok(size, 'its natural size in its width and height');
  const club = { width: Number(size[1]), height: Number(size[2]) };
  // prepare.py's sticker of the same logo: a 455 px disc on a 459 px canvas (its 20 px rim, sticker-sizing.json).
  assert.deepEqual(club, { width: 459, height: 459 });
  assert.match(svg, /<circle cx="512" cy="512" r="561\.349" fill="white"\/>\n<circle cx="512" cy="512" r="512" fill="#FF8200"\/>/, 'the white rim behind the orange logo');
  const onPhone = phoneStickerSize(club, BARRAKUDES_STICKER_SCALE, PHONE_STICKERS.rowMaxWidth);
  const sponsor = phoneStickerSize({ width: 275, height: 275 }, 0.6, PHONE_STICKERS.rowMaxWidth);
  assert.ok(Math.abs(onPhone.width - sponsor.width) < 1, `${onPhone.width} vs ${sponsor.width}`);
  assert.ok(Math.abs(onPhone.width - 66.6) < 0.5, String(onPhone.width));
});

test('«Col·laboren aquesta nit» is a centred wrapping flow, the same gap both ways, no cells (D343 (b))', () => {
  const flow = rule('.sponsor-list');
  assert.match(flow, /display: flex;/);
  assert.match(flow, /flex-wrap: wrap;/);
  assert.match(flow, /justify-content: center;/);
  assert.match(flow, /\n  gap: var\(--space-3\);/, 'one gap for both directions');
  assert.doesNotMatch(flow, /grid-template-columns/);
});
