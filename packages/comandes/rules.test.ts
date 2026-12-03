// The pure rules: which illustration shows, a line's and a cart's price and checks (comandes's order of checks),
// what can be added, the event's state, and the unpaid limits.
import assert from 'node:assert/strict';
import test from 'node:test';
import { canPayAtHandover, checkAdd, isOnSale, openUnpaidBalances, orderingBlock } from './availability.ts';
import { art, combinat, refresc } from './fixtures.test-data.ts';
import { resolveIllustration } from './illustration.ts';
import { fromPriceCents, priceCart, priceLine, showsVariants } from './pricing.ts';
import type { MenuEntry, OrderLineInput } from './schemas.ts';
import { NO_STOCK_USE } from './stock.ts';

const line = (entry: MenuEntry, variantId: string, optionIds: string[], quantity = 1, note?: string): OrderLineInput => ({
  kind: 'menuEntry',
  menuEntryId: entry.id,
  variantId,
  optionIds,
  quantity,
  ...(note === undefined ? {} : { note }),
});

const urlOf = (entry: MenuEntry, variantId: string | undefined, optionIds: string[]): string | null => {
  const resolved = resolveIllustration(entry, { ...(variantId === undefined ? {} : { variantId }), optionIds });
  return resolved.level === 'placeholder' ? null : resolved.illustration.url;
};

test('the most specific illustration wins: combination, option (group order), variant, product, placeholder', () => {
  assert.match(urlOf(combinat, 'var_combinat', ['opt_gin', 'opt_tonica']) ?? '', /combination-combinat-gin-tonica/u);
  assert.match(urlOf(combinat, 'var_combinat', ['opt_rom', 'opt_tonica']) ?? '', /option-combinat-tonica/u);
  assert.match(urlOf(combinat, 'var_combinat', ['opt_gin', 'opt_redbull']) ?? '', /option-combinat-red-bull/u);
  assert.match(urlOf(combinat, 'var_combinat', ['opt_gin']) ?? '', /product-combinat/u);
  assert.match(urlOf(refresc, 'var_cola', []) ?? '', /variant-refresc-coca-cola/u);
  assert.match(urlOf(refresc, 'var_gasosa', []) ?? '', /product-refresc/u);
  const { illustration: _none, ...bare } = refresc;
  assert.equal(urlOf(bare, 'var_gasosa', []), null);
  assert.equal(resolveIllustration(bare, { optionIds: [] }).level, 'placeholder');
});

test('the combination matching the most picks wins, the first on a tie; one naming nothing never matches', () => {
  const entry: MenuEntry = {
    ...combinat,
    combinations: [
      { id: 'cmb_empty', optionIds: [], illustration: art('empty') },
      { id: 'cmb_gin', optionIds: ['opt_gin'], illustration: art('gin') },
      { id: 'cmb_gin_2', optionIds: ['opt_gin'], illustration: art('gin-2') },
      { id: 'cmb_variant_gin_tonica', variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_tonica'], illustration: art('full') },
      { id: 'cmb_other_variant', variantId: 'var_other', optionIds: ['opt_gin'], illustration: art('other') },
    ],
  };
  assert.match(urlOf(entry, 'var_combinat', ['opt_gin', 'opt_tonica']) ?? '', /full/u);
  assert.match(urlOf(entry, 'var_combinat', ['opt_gin', 'opt_cola']) ?? '', /\/gin\.svg/u);
  assert.match(urlOf(entry, 'var_combinat', ['opt_rom']) ?? '', /product-combinat/u);
});

test('a line: the variant price plus the options, and each check as comandes answers it', () => {
  const ok = priceLine(combinat, line(combinat, 'var_combinat', ['opt_gin', 'opt_redbull'], 2));
  assert.ok(ok.ok);
  assert.equal(ok.value.unitPriceCents, 600);
  assert.equal(ok.value.totalCents, 1200);
  assert.equal(ok.value.illustration.level, 'option');

  const issue = (input: OrderLineInput, entry: MenuEntry = combinat): unknown => {
    const result = priceLine(entry, input, 3);
    return result.ok ? null : result.problem;
  };
  assert.deepEqual(issue(line(combinat, 'var_combinat', ['opt_gin'])), {
    code: 'invalidSelection',
    issue: 'tooFewOptions',
    lineIndex: 3,
    menuEntryId: 'ent_combinat',
    optionGroupId: 'grp_mixer',
    min: 1,
    max: 1,
  });
  assert.deepEqual(issue(line(combinat, 'var_combinat', ['opt_gin', 'opt_rom', 'opt_cola'])), {
    code: 'invalidSelection',
    issue: 'tooManyOptions',
    lineIndex: 3,
    menuEntryId: 'ent_combinat',
    optionGroupId: 'grp_spirit',
    min: 1,
    max: 1,
  });
  const selection = (input: OrderLineInput, entry?: MenuEntry): unknown => {
    const problem = issue(input, entry);
    return typeof problem === 'object' && problem !== null && 'issue' in problem ? problem.issue : problem;
  };
  assert.equal(selection(line(combinat, 'var_x', [])), 'unknownVariant');
  assert.equal(selection(line(combinat, 'var_combinat', ['opt_x'])), 'unknownOption');
  assert.equal(selection(line(combinat, 'var_combinat', ['opt_gin', 'opt_gin', 'opt_cola'])), 'duplicateOption');
  assert.equal(selection(line(combinat, 'var_combinat', ['opt_gin', 'opt_cola'], 100)), 'badQuantity');
  assert.equal(selection(line(refresc, 'var_cola', [], 1, 'Amb gel'), refresc), 'notesNotAllowed');
  assert.equal(selection(line(combinat, 'var_combinat', ['opt_gin', 'opt_cola'], 1, 'x'.repeat(141))), 'noteTooLong');
  assert.ok(priceLine(combinat, line(combinat, 'var_combinat', ['opt_gin', 'opt_cola'], 1, 'Poc gel')).ok);

  const soldOutOption: MenuEntry = {
    ...combinat,
    optionGroups: combinat.optionGroups.map((group) => ({
      ...group,
      options: group.options.map((option) => (option.id === 'opt_redbull' ? { ...option, soldOut: true } : option)),
    })),
  };
  assert.deepEqual(issue(line(combinat, 'var_combinat', ['opt_gin', 'opt_redbull']), soldOutOption), {
    code: 'optionSoldOut',
    menuEntryId: 'ent_combinat',
    optionId: 'opt_redbull',
  });
  assert.deepEqual(issue(line(refresc, 'var_cola', []), { ...refresc, availability: { kind: 'unavailable', reason: 'Durant la quina' } }), {
    code: 'unavailable',
    menuEntryId: 'ent_refresc',
    reason: 'Durant la quina',
  });
  assert.deepEqual(issue(line(refresc, 'var_cola', [], 2), { ...refresc, availability: { kind: 'soldOut', cause: 'stock' } }), {
    code: 'soldOut',
    menuEntryId: 'ent_refresc',
    remaining: 0,
    requested: 2,
  });
  assert.deepEqual(issue(line(refresc, 'var_cola', []), { ...refresc, availability: { kind: 'unknown' } }), {
    code: 'unavailable',
    menuEntryId: 'ent_refresc',
  });
});

test('a cart: stock counted across its lines, then the expected total', () => {
  const pizza: MenuEntry = { ...refresc, id: 'ent_pizza', availability: { kind: 'limited', remaining: 3 } };
  const entries = new Map([combinat, refresc, pizza].map((entry) => [entry.id, entry]));
  const entryOf = (id: string): MenuEntry | undefined => entries.get(id);
  const lines = [line(combinat, 'var_combinat', ['opt_gin', 'opt_tonica']), line(refresc, 'var_cola', [], 2)];
  const cart = priceCart(entryOf, lines);
  assert.ok(cart.ok);
  assert.equal(cart.value.totalCents, 900);
  assert.deepEqual(priceCart(entryOf, lines, 800), { ok: false, problem: { code: 'priceChanged', totalCents: 900, expectedTotalCents: 800 } });
  assert.ok(priceCart(entryOf, lines, 900).ok);
  assert.deepEqual(priceCart(entryOf, [line(pizza, 'var_cola', [], 2), line(pizza, 'var_gasosa', [], 2)]), {
    ok: false,
    problem: { code: 'soldOut', menuEntryId: 'ent_pizza', remaining: 3, requested: 4 },
  });
  assert.deepEqual(priceCart(entryOf, [{ ...line(refresc, 'var_cola', []), menuEntryId: 'ent_gone' }]), {
    ok: false,
    problem: { code: 'unavailable', menuEntryId: 'ent_gone' },
  });
  assert.equal(priceCart(entryOf, []).ok, false);
});

test('a price label (ADR 0013): kept on the priced line, and a line that showed another one is refused with its label now', () => {
  const card = (priceLabel?: string): MenuEntry => ({ ...refresc, id: 'ent_card', ...(priceLabel === undefined ? {} : { priceLabel }) });
  const labelled = card('Des de la Quina 3');
  const sold = priceLine(labelled, line(labelled, 'var_cola', []));
  assert.ok(sold.ok);
  assert.equal(sold.value.priceLabel, 'Des de la Quina 3');
  const plain = priceLine(card(), line(card(), 'var_cola', []));
  assert.ok(plain.ok && !('priceLabel' in plain.value));

  const entryOf = (id: string): MenuEntry | undefined => (id === labelled.id ? labelled : id === refresc.id ? refresc : undefined);
  const shown = (label: string | null) => ({ ...line(labelled, 'var_cola', []), expectedPriceLabel: label });
  // The same label, or none sent: fine.
  assert.ok(priceCart(entryOf, [shown('Des de la Quina 3')], 200).ok);
  assert.ok(priceCart(entryOf, [line(labelled, 'var_cola', [])], 200).ok);
  // Another label at the same price: refused, with the line's label and price now.
  assert.deepEqual(priceCart(entryOf, [line(refresc, 'var_cola', []), shown('Des de la Quina 2')], 400), {
    ok: false,
    problem: {
      code: 'priceChanged',
      totalCents: 400,
      expectedTotalCents: 400,
      lines: [{ lineIndex: 1, menuEntryId: 'ent_card', unitPriceCents: 200, priceLabel: 'Des de la Quina 3' }],
    },
  });
  // A label shown that the entry no longer has: the line comes back without one.
  const unlabelled = (id: string): MenuEntry | undefined => (id === 'ent_card' ? card() : undefined);
  assert.deepEqual(priceCart(unlabelled, [shown('Des de la Quina 3')]), {
    ok: false,
    problem: { code: 'priceChanged', totalCents: 200, expectedTotalCents: 200, lines: [{ lineIndex: 0, menuEntryId: 'ent_card', unitPriceCents: 200 }] },
  });
});

test('a priced line is named as comandes names it (resolveLineName)', () => {
  const named: MenuEntry = {
    ...combinat,
    lineName: { one: 'Combinat', other: 'Combinats' },
    combinations: combinat.combinations.map((c) => ({ ...c, lineName: { one: 'Gintònic', other: 'Gintònics' } })),
  };
  const priced = priceLine(named, line(named, 'var_combinat', ['opt_tonica', 'opt_gin']));
  assert.ok(priced.ok);
  assert.deepEqual([priced.value.lineName, priced.value.otherPicks], [{ one: 'Gintònic', other: 'Gintònics' }, []]);
});

test('from-price, variants shown', () => {
  const mixer = combinat.optionGroups[1];
  assert.ok(mixer !== undefined);
  assert.equal(fromPriceCents(combinat), 500);
  assert.equal(fromPriceCents({ ...combinat, optionGroups: [{ ...mixer, min: 1, options: [{ id: 'o', name: 'x', priceDeltaCents: 100, soldOut: false }] }] }), 600);
  assert.equal(showsVariants(combinat), false);
  assert.equal(showsVariants(refresc), true);
});

test('what can be added, and why not', () => {
  assert.deepEqual(checkAdd(refresc, { variantId: null, optionIds: [], inCart: 0, stockUsed: NO_STOCK_USE }), { ok: true, maxQuantity: 99 });
  const limited: MenuEntry = { ...refresc, availability: { kind: 'limited', remaining: 3 } };
  assert.deepEqual(checkAdd(limited, { variantId: null, optionIds: [], inCart: 1, stockUsed: NO_STOCK_USE }), { ok: true, maxQuantity: 2 });
  assert.deepEqual(checkAdd(limited, { variantId: null, optionIds: [], inCart: 3, stockUsed: NO_STOCK_USE }), { ok: false, block: { kind: 'noneLeft', remaining: 3 } });
  assert.deepEqual(checkAdd({ ...refresc, availability: { kind: 'soldOut', cause: 'manual' } }, { variantId: null, optionIds: [], inCart: 0, stockUsed: NO_STOCK_USE }), {
    ok: false,
    block: { kind: 'soldOut' },
  });
  assert.deepEqual(checkAdd({ ...refresc, availability: { kind: 'unavailable', reason: 'Durant la quina' } }, { variantId: null, optionIds: [], inCart: 0, stockUsed: NO_STOCK_USE }), {
    ok: false,
    block: { kind: 'unavailable', reason: 'Durant la quina' },
  });
  assert.deepEqual(checkAdd({ ...refresc, availability: { kind: 'unknown' } }, { variantId: null, optionIds: [], inCart: 0, stockUsed: NO_STOCK_USE }), { ok: false, block: { kind: 'unknown' } });
  assert.deepEqual(checkAdd({ ...refresc, customerVisible: false }, { variantId: null, optionIds: [], inCart: 0, stockUsed: NO_STOCK_USE }), { ok: false, block: { kind: 'unavailable' } });
  const noRedBull: MenuEntry = {
    ...combinat,
    optionGroups: combinat.optionGroups.map((group) => ({
      ...group,
      options: group.options.map((option) => ({ ...option, soldOut: option.id === 'opt_redbull' })),
    })),
  };
  assert.deepEqual(checkAdd(noRedBull, { variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_redbull'], inCart: 0, stockUsed: NO_STOCK_USE }), {
    ok: false,
    block: { kind: 'optionSoldOut', optionIds: ['opt_redbull'] },
  });
  assert.equal(isOnSale({ kind: 'limited', remaining: 1 }), true);
  assert.equal(isOnSale({ kind: 'unknown' }), false);
});

test('the event: closed, paused with its message, open', () => {
  assert.deepEqual(orderingBlock({ status: 'closed', customerOrdering: { paused: false } }), { kind: 'eventNotOpen' });
  assert.deepEqual(orderingBlock({ status: 'unknown', customerOrdering: { paused: false } }), { kind: 'eventNotOpen' });
  assert.deepEqual(orderingBlock({ status: 'open', customerOrdering: { paused: true, message: 'La barra està plena' } }), {
    kind: 'orderingPaused',
    message: 'La barra està plena',
  });
  assert.equal(orderingBlock({ status: 'open', customerOrdering: { paused: false } }), null);
});

test('paying at handover: one open unpaid order, 30 € in all; orders paid now do not count', () => {
  const limits = { maxOpenOrders: 1, maxTotalCents: 3000 };
  const money = (balanceCents: number) => ({ balanceCents });
  const orders = [
    { status: 'placed', paymentChoice: 'atHandover', money: money(1200) },
    { status: 'placed', paymentChoice: 'payNow', money: money(500) },
    { status: 'handedOver', paymentChoice: 'atHandover', money: money(700) },
    { status: 'ready', paymentChoice: 'atHandover', money: money(0) },
  ] as const;
  const balances = openUnpaidBalances(orders.map((order) => ({ ...order, money: { ...emptyMoney, ...order.money } })));
  assert.deepEqual(balances, [1200]);
  assert.equal(canPayAtHandover(limits, balances, 500), false);
  assert.equal(canPayAtHandover(limits, [], 3000), true);
  assert.equal(canPayAtHandover(limits, [], 3001), false);
});

const emptyMoney = {
  itemsCents: 0,
  giveAwayCents: 0,
  dueCents: 0,
  paidCents: 0,
  balanceCents: 0,
  refundedCents: 0,
  pendingCents: 0,
  vat: [],
};
