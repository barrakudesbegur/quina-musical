// The phones' sponsor stickers (packages/ui/components/sticker-zoom.ts; D309, D336, D343): the Premis drawer's flow and
// prize rows at one phone zoom, a max width only for the very long ones (their aspect kept), a name plate for a
// sponsor without a file, the gift for a prize nobody gave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitSticker, namePlateSize, PHONE_STICKERS, prizeBadge } from '../../../../../packages/ui/components/sticker-zoom.ts';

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

test("a prize row's badge: the sponsor's sticker, its name plate while it has no file, the gift when nobody gave it", () => {
  assert.equal(prizeBadge({ sponsor: 'Carbó', logo: '/media/0123456789abcdef0123456789abcdef.png' }), 'sticker');
  assert.equal(prizeBadge({ sponsor: 'S&S', logo: null }), 'name');
  assert.equal(prizeBadge({ sponsor: null, logo: null }), 'gift');
});

test('«Col·laboren aquesta nit» is a centred wrapping flow, the same gap both ways, no cells (D343 (b))', () => {
  const flow = rule('.sponsor-list');
  assert.match(flow, /display: flex;/);
  assert.match(flow, /flex-wrap: wrap;/);
  assert.match(flow, /justify-content: center;/);
  assert.match(flow, /\n  gap: var\(--space-3\);/, 'one gap for both directions');
  assert.doesNotMatch(flow, /grid-template-columns/);
});
