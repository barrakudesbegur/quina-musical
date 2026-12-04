// The cards' prices on the projector come from comandes through the cloud's /card-prices.json (the user, 4 Dec 2026:
// "make sure they use the prices from comandes"): what the screen reads of it (protocol readCardPrices), and how long an
// answer stands (stage/prices.ts pricesNow) when the cloud stops answering: never an old price.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCardPrices } from '@quina/protocol';
import { pricesNow } from '../../../../stage/prices.ts';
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
  assert.match(STAGE.cardPrices.url, /^https:\/\/quina\.barrakudesbegur\.org\/card-prices\.json$/);
});
