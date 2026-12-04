// The cards' prices on the projector and the phone come from comandes through the cloud's /card-prices.json (the user, 4 Dec 2026:
// "make sure they use the prices from comandes"): what the screen reads of it (protocol readCardPrices), and how long an
// answer stands (packages/ui/data/card-prices.ts pricesNow) when the cloud stops answering: never an old price.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCardPrices } from '@quina/protocol';
import { cardPriceOf, pricesDue, pricesNow } from '../../../../../packages/ui/data/card-prices.ts';
import { STAGE } from '../../../../stage/config.ts';

test("/card-prices.json as the cloud answers it, and nothing else", () => {
  assert.deepEqual(readCardPrices({ linked: false }), { linked: false });
  assert.deepEqual(readCardPrices({ linked: true, prices: { normal: 1500, especial: 500 }, extra: 1 }), { linked: true, prices: { normal: 1500, especial: 500 } });
  assert.deepEqual(readCardPrices({ linked: true, prices: { normal: null, especial: 500 } }), { linked: true, prices: { normal: null, especial: 500 } });
  for (const odd of [null, [], 'x', { linked: 'yes' }, { linked: true }, { linked: true, prices: { normal: 1500 } }, { linked: true, prices: { normal: 15.5, especial: 500 } }, { linked: true, prices: { normal: -1, especial: 500 } }, { error: 'comandes could not be read now' }]) {
    assert.equal(readCardPrices(odd), null, JSON.stringify(odd));
  }
});

test('an answer stands for maxAgeMs after it came; then no price, never an old one', () => {
  const prices = { linked: true, prices: { normal: 1500, especial: 500 } } as const;
  const { maxAgeMs, refreshMs } = STAGE.cardPrices;
  assert.ok(maxAgeMs >= 3 * refreshMs, 'a missed answer or two never blinks the price');
  assert.equal(pricesNow(null, 1000, maxAgeMs), null, 'none heard yet');
  assert.deepEqual(pricesNow({ prices, atMs: 1000 }, 1000 + maxAgeMs, maxAgeMs), prices);
  assert.equal(pricesNow({ prices, atMs: 1000 }, 1001 + maxAgeMs, maxAgeMs), null, 'too old');
  assert.equal(STAGE.cardPrices.url, '/card-prices.json', "the page's own origin: the cloud's route, or the relay's forwarding to its linked cloud");
});

test("a type's price is comandes's, for the types comandes sells; none without comandes", () => {
  const linked = { linked: true, prices: { normal: 1500, especial: null } } as const;
  assert.equal(cardPriceOf(linked, 'normal'), 1500);
  assert.equal(cardPriceOf(linked, 'especial'), null, 'off sale');
  assert.equal(cardPriceOf(linked, 'daurat'), null, 'a type comandes has no entry for');
  assert.equal(cardPriceOf({ linked: false }, 'normal'), null);
  assert.equal(cardPriceOf(null, 'normal'), null);
});

test('the phone asks only as its Break page shows, at a round change, and every refreshMs while the page shows', () => {
  const base = { shown: true, wasShown: true, round: 3, lastRound: 3, nowMs: 100_000, askedAtMs: 95_000, refreshMs: 15_000 };
  assert.equal(pricesDue(base), false, 'showing, asked 5 s ago');
  assert.equal(pricesDue({ ...base, askedAtMs: 85_000 }), true, 'showing, asked 15 s ago');
  assert.equal(pricesDue({ ...base, wasShown: false }), true, 'the page has just come into view');
  assert.equal(pricesDue({ ...base, shown: false, askedAtMs: 0 }), false, 'not showing: no poll');
  assert.equal(pricesDue({ ...base, shown: false, round: 4 }), true, "a round's change, page or not");
  assert.equal(pricesDue({ ...base, shown: false, lastRound: null }), true, 'the first round heard');
});
