// Shared stock and quick picks (comandes d31d68b): a Nestea can sold as Refresc · Nestea and as a Combinat's mixer,
// what the phone can tell is left, the order comandes refuses claims in, and the quick picks still on sale.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAdd } from './availability.ts';
import { combinat, refresc } from './fixtures.test-data.ts';
import { priceCart, priceLine } from './pricing.ts';
import type { MenuEntry, MenuOption, MenuVariant, OrderLineInput } from './schemas.ts';
import { entryLeft, hasPickOnSale, lineShortages, NO_STOCK_USE, stockRoom, stockShortage, stockUse } from './stock.ts';
import { pickKey, quickPicks, wholePick } from './suggestions.ts';

const NESTEA = 'sti_nestea';
const link = { stockItemId: NESTEA, quantity: 1 };

/** The Refresc with a Nestea variant on the Nestea item, and the Combinat with a Nestea mixer on it too. */
function menu(left: { readonly variant?: Partial<MenuVariant>; readonly option?: Partial<MenuOption> } = {}): {
  readonly refresc: MenuEntry;
  readonly combinat: MenuEntry;
  readonly entryOf: (id: string) => MenuEntry | undefined;
} {
  const r: MenuEntry = { ...refresc, variants: [...refresc.variants, { id: 'var_nestea', name: 'Nestea', priceCents: 200, stockLink: link, soldOut: false, ...left.variant }] };
  const c: MenuEntry = {
    ...combinat,
    optionGroups: combinat.optionGroups.map((group) =>
      group.id === 'grp_mixer'
        ? { ...group, options: [...group.options, { id: 'opt_nestea', name: 'Nestea', priceDeltaCents: 0, soldOut: false, stockLink: link, ...left.option }] }
        : group,
    ),
  };
  return { refresc: r, combinat: c, entryOf: (id) => (id === r.id ? r : id === c.id ? c : undefined) };
}

const refrescLine = (variantId: string, quantity: number): OrderLineInput => ({ kind: 'menuEntry', menuEntryId: 'ent_refresc', variantId, optionIds: [], quantity });
const combinatLine = (mixer: string, quantity: number): OrderLineInput => ({
  kind: 'menuEntry',
  menuEntryId: 'ent_combinat',
  variantId: 'var_combinat',
  optionIds: ['opt_gin', mixer],
  quantity,
});

test('a sold-out variant can’t be ordered, its siblings can (soldOut with variantId and stockItemId)', () => {
  const { refresc: r } = menu({ variant: { soldOut: true, remaining: 0 } });
  assert.deepEqual(priceLine(r, refrescLine('var_nestea', 2)), {
    ok: false,
    problem: { code: 'soldOut', menuEntryId: 'ent_refresc', variantId: 'var_nestea', stockItemId: NESTEA, remaining: 0, requested: 2 },
  });
  assert.equal(priceLine(r, refrescLine('var_cola', 2)).ok, true);
  assert.deepEqual(checkAdd(r, { variantId: 'var_nestea', optionIds: [], inCart: 0, stockUsed: NO_STOCK_USE }), { ok: false, block: { kind: 'variantSoldOut' } });
  assert.deepEqual(checkAdd(r, { variantId: 'var_cola', optionIds: [], inCart: 0, stockUsed: NO_STOCK_USE }), { ok: true, maxQuantity: 99 });
});

test('an option sold out by stock reads like one sold out by hand', () => {
  const { combinat: c } = menu({ option: { soldOut: true, soldOutCause: 'stock', remaining: 0 } });
  assert.deepEqual(priceLine(c, combinatLine('opt_nestea', 1)), { ok: false, problem: { code: 'optionSoldOut', menuEntryId: 'ent_combinat', optionId: 'opt_nestea' } });
  assert.deepEqual(checkAdd(c, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_nestea'], inCart: 0, stockUsed: NO_STOCK_USE }), {
    ok: false,
    block: { kind: 'optionSoldOut', optionIds: ['opt_nestea'] },
  });
});

test('«Queden 3» caps the quantity across entries that share the can', () => {
  const { refresc: r, combinat: c, entryOf } = menu({ variant: { remaining: 3 }, option: { remaining: 3 } });
  assert.deepEqual(checkAdd(c, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_nestea'], inCart: 0, stockUsed: NO_STOCK_USE }), { ok: true, maxQuantity: 3 });
  const used = stockUse(entryOf, [{ menuEntryId: r.id, variantId: 'var_nestea', optionIds: [], quantity: 1 }]);
  assert.deepEqual([...used], [[NESTEA, 1]]);
  assert.deepEqual(checkAdd(c, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_nestea'], inCart: 0, stockUsed: used }), { ok: true, maxQuantity: 2 });
  const all = stockUse(entryOf, [{ menuEntryId: r.id, variantId: 'var_nestea', optionIds: [], quantity: 3 }]);
  assert.deepEqual(checkAdd(c, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_nestea'], inCart: 0, stockUsed: all }), { ok: false, block: { kind: 'noneLeft', remaining: 3 } });
  // Another mixer takes no Nestea.
  assert.deepEqual(checkAdd(c, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_cola'], inCart: 0, stockUsed: all }), { ok: true, maxQuantity: 99 });
  // Not known (more than 5 left): no limit.
  const plenty = menu();
  assert.equal(stockRoom(plenty.combinat, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_nestea'] }, all), Number.POSITIVE_INFINITY);
});

test('a cart takes its claims in order, as comandes does: the first that doesn’t fit is refused, with what’s left', () => {
  const { entryOf } = menu({ variant: { remaining: 1 }, option: { remaining: 1 } });
  assert.deepEqual(stockShortage(entryOf, [refrescLine('var_nestea', 1), combinatLine('opt_nestea', 1)]), {
    code: 'optionSoldOut',
    menuEntryId: 'ent_combinat',
    optionId: 'opt_nestea',
    stockItemId: NESTEA,
    remaining: 0,
    requested: 1,
  });
  assert.deepEqual(stockShortage(entryOf, [combinatLine('opt_nestea', 1), refrescLine('var_nestea', 2)]), {
    code: 'soldOut',
    menuEntryId: 'ent_refresc',
    variantId: 'var_nestea',
    stockItemId: NESTEA,
    remaining: 0,
    requested: 2,
  });
  assert.equal(stockShortage(entryOf, [refrescLine('var_nestea', 1), combinatLine('opt_cola', 4)]), null);
  const priced = priceCart(entryOf, [refrescLine('var_nestea', 1), combinatLine('opt_nestea', 1)]);
  assert.equal(priced.ok ? null : priced.problem.code, 'optionSoldOut');
});

test('each line’s shortage: what’s left is known from any line on the same item, and a line that doesn’t fit takes nothing', () => {
  const { entryOf } = menu({ variant: { remaining: 2 } });
  assert.deepEqual(
    lineShortages(entryOf, [refrescLine('var_nestea', 1), combinatLine('opt_nestea', 3), refrescLine('var_nestea', 1)]).map((short) => short?.remaining ?? null),
    [null, 1, null],
  );
});

test('a link taking 2 units each: «Queden 2» may mean 4 or 5 cans, so 2 fit and a third is comandes’s call', () => {
  const { combinat: c, entryOf } = menu({ option: { stockLink: { stockItemId: NESTEA, quantity: 2 }, remaining: 2 } });
  assert.equal(stockRoom(c, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_nestea'] }, NO_STOCK_USE), 2);
  assert.equal(stockShortage(entryOf, [combinatLine('opt_nestea', 2)]), null);
  assert.equal(stockShortage(entryOf, [combinatLine('opt_nestea', 3)])?.remaining, 2);
});

test('a row reads sold out once no whole pick is on sale; «Queden N» of an entry', () => {
  const allGone: MenuEntry = { ...refresc, variants: refresc.variants.map((variant) => ({ ...variant, soldOut: true })) };
  assert.equal(hasPickOnSale(allGone), false);
  assert.equal(hasPickOnSale(refresc), true);
  const noMixer: MenuEntry = {
    ...combinat,
    optionGroups: combinat.optionGroups.map((group) => (group.id === 'grp_mixer' ? { ...group, options: group.options.map((option) => ({ ...option, soldOut: true })) } : group)),
  };
  assert.equal(hasPickOnSale(noMixer), false);
  assert.equal(entryLeft({ ...combinat, availability: { kind: 'limited', remaining: 4 } }), 4);
  assert.equal(entryLeft({ ...combinat, variants: [{ id: 'v', name: 'Combinat', priceCents: 500, remaining: 2 }] }), 2);
  assert.equal(entryLeft(refresc), null);
});

test('quick picks: whole picks on sale only, keyed whatever the order', () => {
  const gintonic = { optionIds: ['opt_tonica', 'opt_gin'], label: 'Gintònic' };
  const roncola = { optionIds: ['opt_rom', 'opt_cola'], label: 'Roncola' };
  const half = { optionIds: ['opt_gin'], label: 'Ginebra' };
  const entry: MenuEntry = { ...combinat, suggestions: [gintonic, roncola, half] };
  assert.deepEqual(wholePick(entry, gintonic), { optionIds: ['opt_gin', 'opt_tonica'] });
  assert.equal(wholePick(entry, half), undefined);
  assert.equal(pickKey(entry, gintonic), pickKey(entry, { optionIds: ['opt_gin', 'opt_tonica'] }));
  assert.deepEqual(quickPicks(entry).map((pick) => pick.label), ['Gintònic', 'Roncola']);
  const noCola: MenuEntry = {
    ...entry,
    optionGroups: entry.optionGroups.map((group) => ({ ...group, options: group.options.map((option) => ({ ...option, soldOut: option.id === 'opt_cola' })) })),
  };
  assert.deepEqual(quickPicks(noCola).map((pick) => pick.label), ['Gintònic']);
  assert.deepEqual(quickPicks(refresc), []);
});
