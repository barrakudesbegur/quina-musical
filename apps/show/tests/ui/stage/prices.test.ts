// The cards' prices on the projector and the phone come from comandes through the cloud's /card-prices.json (the user, 4 Dec 2026:
// "make sure they use the prices from comandes"): what the screen reads of it (protocol readCardPrices), and how long an
// answer stands (packages/ui/data/card-prices.ts pricesNow) when the cloud stops answering: never an old price.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCardPrices } from '@quina/protocol';
import { cardPriceOf, CardPricesFeed, pricesAskAt, pricesNow } from '../../../../../packages/ui/data/card-prices.ts';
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

test('the phone asks only while its Break page shows: at once, or somewhere in the first seconds of a Break', () => {
  const base = { shown: true, askAtMs: null, nowMs: 100_000, roomMs: null, spreadMs: 3_000, random: 0.5 };
  assert.equal(pricesAskAt(base), 100_000, 'the page has just come into view');
  assert.equal(pricesAskAt({ ...base, roomMs: 40_000 }), 100_000, 'back on a phone in the middle of a Break');
  assert.equal(pricesAskAt({ ...base, roomMs: 200 }), 101_500, 'the Break has just begun, for the whole room');
  assert.equal(pricesAskAt({ ...base, askAtMs: 112_000, roomMs: 200 }), 112_000, 'showing: the moment chosen stands');
  assert.equal(pricesAskAt({ ...base, shown: false, askAtMs: 112_000 }), null, 'not showing: no ask');
});

test('a room of 400 as a Break begins: spread over the seconds, never all at once', () => {
  const at = Array.from({ length: 400 }, (_, i) => pricesAskAt({ shown: true, askAtMs: null, nowMs: 0, roomMs: 100, spreadMs: 3_000, random: i / 400 }) as number);
  const most = Math.max(...at.map((t) => at.filter((u) => u >= t && u < t + 1_000).length));
  assert.ok(most <= 134, String(most));
});

test('settle drops an answer gone too old without asking for another', async () => {
  const realFetch = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = (async () => (asked++, Response.json({ linked: true, prices: { normal: 1500, especial: 500 } }))) as typeof fetch;
  try {
    const feed = new CardPricesFeed('/card-prices.json', { refreshMs: 15_000, maxAgeMs: 20 }, () => {});
    await feed.refresh();
    assert.equal(cardPriceOf(feed.prices, 'normal'), 1500);
    await new Promise((resolve) => setTimeout(resolve, 40));
    feed.settle();
    assert.equal(feed.prices, null);
    assert.equal(asked, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});
