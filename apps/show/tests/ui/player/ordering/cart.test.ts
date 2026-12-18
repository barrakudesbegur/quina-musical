// The cart (apps/player/ordering/logic/cart.ts; UX.md § 4.5, § 6): local and instant changes, merged lines, the stock
// and comandes's per-line limit; reconciled with the menu as it changes: a price change shown beside the price seen
// and in the total, and a line that can't be ordered flagged with its reason and kept out of the total, never dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_CART_VIEW,
  acknowledgePrices,
  addToCart,
  cartFingerprint,
  cleanNote,
  isCartLine,
  orderLines,
  reconcileCart,
  replaceLine,
  setLineQuantity,
  vatIncludedCents,
  type CartLine,
} from '../../../../../player/ordering/logic/cart.ts';
import { MENU, cartro, cervesa, combinat, entryOf, menuOf, pizza, refresc } from './fixtures.ts';

const CARDS = ['ent_cartro_normal', 'ent_cartro_especial'];
const gintonic = { menuEntryId: combinat.id, variantId: 'var_combinat', optionIds: ['opt_tonica', 'opt_gin'] };
const beer = { menuEntryId: cervesa.id, variantId: 'var_cervesa', optionIds: [] };

function added(cart: readonly CartLine[], ...args: Parameters<typeof addToCart> extends [unknown, ...infer R, unknown] ? R : never): readonly CartLine[] {
  const change = addToCart(cart, ...args, entryOf);
  assert.ok(change.ok, `added: ${JSON.stringify(change)}`);
  return change.cart;
}

test('adding: a new line, then the same picks (in any order, same note) merge into it', () => {
  let cart = added([], combinat, gintonic, 1, 500, 'l1');
  cart = added(cart, combinat, { ...gintonic, optionIds: ['opt_gin', 'opt_tonica'] }, 2, 500, 'l2');
  assert.equal(cart.length, 1);
  assert.deepEqual(cart[0], { id: 'l1', menuEntryId: combinat.id, variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_tonica'], quantity: 3, note: null, seenUnitCents: 500, seenPriceLabel: null });
  cart = added(cart, combinat, { ...gintonic, note: '  sense   gel ' }, 1, 500, 'l3');
  assert.equal(cart.length, 2, 'another note is another line');
  assert.equal(cart[1]?.note, 'sense gel');
});

test('the stock caps a line: a limited entry counts across the cart, and none left refuses', () => {
  const slice = { menuEntryId: pizza.id, variantId: 'var_pizza', optionIds: [] };
  const cart = added([], pizza, slice, 5, 300, 'p1');
  assert.equal(cart[0]?.quantity, 3, 'only 3 left');
  assert.deepEqual(addToCart(cart, pizza, slice, 1, 300, 'p2', entryOf), { ok: false, reason: 'noneLeft' });
  assert.deepEqual(addToCart([], { ...cervesa, availability: { kind: 'soldOut', cause: 'stock' } }, beer, 1, 250, 'x', entryOf), { ok: false, reason: 'soldOut' });
  assert.deepEqual(addToCart([], { ...cartro, availability: { kind: 'unavailable', reason: 'Durant la quina' } }, { menuEntryId: cartro.id, variantId: 'var_cartro_normal', optionIds: [] }, 1, 750, 'x', entryOf), {
    ok: false,
    reason: 'unavailable',
  });
});

test("a stepper's quantity: 0 removes the line, more is capped by the stock beyond the other lines", () => {
  const slice = { menuEntryId: pizza.id, variantId: 'var_pizza', optionIds: [] };
  let cart = added([], pizza, slice, 1, 300, 'p1');
  const up = setLineQuantity(cart, 'p1', 9, pizza, entryOf);
  assert.ok(up.ok && up.quantity === 3);
  cart = up.cart;
  assert.deepEqual(setLineQuantity(cart, 'p1', 4, pizza, entryOf), { ok: false, reason: 'full' }, 'the + at its stock: refused (refused-tap)');
  const down = setLineQuantity(cart, 'p1', 0, pizza, entryOf);
  assert.ok(down.ok);
  assert.deepEqual(down.cart, []);
  assert.deepEqual(setLineQuantity(cart, 'nope', 1, pizza, entryOf), { ok: false, reason: 'unknown' });
  const gone = setLineQuantity(cart, 'p1', 1, null, entryOf);
  assert.ok(gone.ok && gone.quantity === 1, 'a gone entry can still go down');
  assert.deepEqual(setLineQuantity(cart, 'p1', 9, null, entryOf), { ok: false, reason: 'unavailable' }, 'but not up');
});

test('editing a line («Desa»): its picks replaced, merged into an identical line if there is one', () => {
  let cart = added([], combinat, gintonic, 1, 500, 'a');
  cart = added(cart, combinat, { ...gintonic, optionIds: ['opt_rom', 'opt_cola'] }, 1, 500, 'b');
  const edited = replaceLine(cart, 'b', combinat, gintonic, 2, 500, entryOf);
  assert.ok(edited.ok);
  assert.deepEqual(
    edited.cart.map((l) => [l.id, l.quantity]),
    [['a', 3]],
  );
  const alone = replaceLine(cart, 'b', combinat, { ...gintonic, optionIds: ['opt_rom', 'opt_redbull'] }, 1, 600, entryOf);
  assert.ok(alone.ok);
  assert.deepEqual(alone.cart[1], { id: 'b', menuEntryId: combinat.id, variantId: 'var_combinat', optionIds: ['opt_redbull', 'opt_rom'], quantity: 1, note: null, seenUnitCents: 600, seenPriceLabel: null });
});

test('reconciled with the menu: prices, the total, comandes order lines', () => {
  let cart = added([], cervesa, beer, 2, 250, 'b');
  cart = added(cart, combinat, { ...gintonic, optionIds: ['opt_gin', 'opt_redbull'] }, 1, 600, 'c');
  const view = reconcileCart(cart, MENU, CARDS);
  assert.equal(view.count, 3);
  assert.equal(view.totalCents, 1100);
  assert.equal(view.orderable, true);
  assert.equal(view.priceChanged, false);
  assert.deepEqual(
    view.lines.map((l) => [l.unitCents, l.totalCents, l.issue]),
    [
      [250, 500, null],
      [600, 600, null],
    ],
  );
  assert.deepEqual(
    view.order,
    orderLines(cart).map((line) => ({ ...line, expectedPriceLabel: null })),
    'each line sends the label it shows (none here), so comandes checks it (ADR 0013)',
  );
  assert.deepEqual(
    view.lines.map((l) => [l.lineName, l.otherPicks]),
    [
      [{ one: 'Cervesa', other: 'Cervesa' }, []],
      [{ one: 'Combinat', other: 'Combinat' }, ['Gin', 'Red Bull']],
    ],
    'named as comandes names the pick (no line names on this menu: the product, its picks after it)',
  );
  assert.equal(reconcileCart([], MENU, CARDS), EMPTY_CART_VIEW);
});

test('a card left in the cart while a Quina is played carries on: off sale during it, then its new label and lower price, until ordered', () => {
  const card = { menuEntryId: cartro.id, variantId: 'var_cartro_normal', optionIds: [] };
  const labelled = (priceLabel: string, priceCents: number) =>
    menuOf({ ...cartro, priceLabel, variants: cartro.variants.map((v) => (v.id === 'var_cartro_normal' ? { ...v, priceCents } : v)) });
  const before = labelled('Des de la Quina 3', 750);
  const cart = added([], before.entries[0] ?? cartro, card, 1, 750, 'k');
  assert.equal(cart[0]?.seenPriceLabel, 'Des de la Quina 3');
  const seen = reconcileCart(cart, before, CARDS);
  assert.deepEqual([seen.lines[0]?.priceLabel, seen.lines[0]?.relabel], ['Des de la Quina 3', null]);
  assert.equal(seen.order[0]?.expectedPriceLabel, 'Des de la Quina 3');

  // During the Quina: off sale, as before («Ara no es ven»), no note yet.
  const during = menuOf({ ...cartro, priceLabel: 'Des de la Quina 3', availability: { kind: 'unavailable', reason: 'Durant la quina' } });
  const off = reconcileCart(cart, during, CARDS);
  assert.deepEqual([off.lines[0]?.issue, off.lines[0]?.relabel, off.cardIssue], [{ kind: 'unavailable', reason: 'Durant la quina' }, null, true]);

  // After it: on sale from the next Quina, cheaper; the line says so and orders at the new label and price.
  const after = labelled('Des de la Quina 4', 600);
  const carried = reconcileCart(cart, after, CARDS);
  const line = carried.lines[0];
  assert.deepEqual([line?.issue, line?.unitCents, line?.previousUnitCents, line?.priceLabel], [null, 600, 750, 'Des de la Quina 4']);
  assert.deepEqual(line?.relabel, { from: 'Des de la Quina 3', to: 'Des de la Quina 4', price: 'lower' });
  assert.deepEqual([carried.orderable, carried.cardIssue, carried.totalCents], [true, false, 600]);
  assert.equal(carried.order[0]?.expectedPriceLabel, 'Des de la Quina 4');

  // Ordering acknowledges it: the note and the struck price go.
  const acknowledged = acknowledgePrices(cart, carried);
  assert.deepEqual([acknowledged[0]?.seenUnitCents, acknowledged[0]?.seenPriceLabel], [600, 'Des de la Quina 4']);
  const done = reconcileCart(acknowledged, after, CARDS).lines[0];
  assert.deepEqual([done?.relabel, done?.previousUnitCents], [null, null]);
});

test('a line kept before price labels counts the label it finds as seen', () => {
  const { seenPriceLabel: _none, ...old } = { id: 'k', menuEntryId: cartro.id, variantId: 'var_cartro_normal', optionIds: [], quantity: 1, note: null, seenUnitCents: 750, seenPriceLabel: null };
  assert.equal(isCartLine(old), true);
  const view = reconcileCart([old], menuOf({ ...cartro, priceLabel: 'Des de la Quina 2' }), CARDS);
  assert.equal(view.lines[0]?.relabel, null);
  assert.equal(isCartLine({ ...old, seenPriceLabel: 7 }), false);
});

test('a price change updates the total and is shown beside the price seen, until acknowledged', () => {
  const cart = added([], cervesa, beer, 2, 250, 'b');
  const dearer = menuOf({ ...cervesa, variants: [{ id: 'var_cervesa', name: 'Cervesa', priceCents: 300 }] });
  const view = reconcileCart(cart, dearer, CARDS);
  assert.equal(view.totalCents, 600);
  assert.equal(view.priceChanged, true);
  assert.equal(view.lines[0]?.previousUnitCents, 250);
  assert.equal(view.orderable, true, 'a new price is still orderable (the total sent is the new one)');
  const seen = acknowledgePrices(cart, view);
  assert.equal(reconcileCart(seen, dearer, CARDS).priceChanged, false);
  assert.equal(acknowledgePrices(seen, reconcileCart(seen, dearer, CARDS)), seen, 'nothing to acknowledge: the same cart');
});

test('a sold-out, off-sale, gone or over-the-stock line is flagged and kept out of the total, never dropped', () => {
  let cart = added([], cervesa, beer, 1, 250, 'b');
  cart = added(cart, cartro, { menuEntryId: cartro.id, variantId: 'var_cartro_normal', optionIds: [] }, 1, 750, 'k');
  cart = added(cart, refresc, { menuEntryId: refresc.id, variantId: 'var_cola', optionIds: [] }, 1, 200, 'r');
  const changed = menuOf(
    { ...cervesa, availability: { kind: 'soldOut', cause: 'stock' } },
    { ...cartro, availability: { kind: 'unavailable', reason: 'Durant la quina' } },
  );
  const view = reconcileCart(cart, changed, CARDS);
  assert.equal(view.lines.length, 3, 'every line stays');
  assert.deepEqual(
    view.lines.map((l) => l.issue),
    [{ kind: 'soldOut' }, { kind: 'unavailable', reason: 'Durant la quina' }, { kind: 'gone' }],
  );
  assert.equal(view.totalCents, 0);
  assert.equal(view.orderable, false);
  assert.equal(view.cardIssue, true, 'a card line can\'t be ordered: «Treu el cartró per demanar»');
  assert.equal(view.count, 3);
});

test("a limited entry's lines asking for more than is left are all flagged with what's left", () => {
  const cart: CartLine[] = [
    { id: 'p1', menuEntryId: pizza.id, variantId: 'var_pizza', optionIds: [], quantity: 2, note: null, seenUnitCents: 300 },
    { id: 'p2', menuEntryId: pizza.id, variantId: 'var_pizza', optionIds: [], quantity: 2, note: 'calenta', seenUnitCents: 300 },
  ];
  const view = reconcileCart(cart, menuOf({ ...pizza, allowNotes: true }), CARDS);
  assert.deepEqual(
    view.lines.map((l) => l.issue),
    [
      { kind: 'tooMany', remaining: 3 },
      { kind: 'tooMany', remaining: 3 },
    ],
  );
  assert.equal(view.orderable, false);
});

test('an option sold out, or a choice that no longer fits the menu, flags the line', () => {
  const cart = added([], combinat, gintonic, 1, 500, 'c');
  const noTonic = menuOf({
    ...combinat,
    optionGroups: combinat.optionGroups.map((g) => ({ ...g, options: g.options.map((o) => (o.id === 'opt_tonica' ? { ...o, soldOut: true } : o)) })),
  });
  assert.deepEqual(reconcileCart(cart, noTonic, CARDS).lines[0]?.issue, { kind: 'optionSoldOut', optionId: 'opt_tonica' });
  const twoMixers = menuOf({ ...combinat, optionGroups: combinat.optionGroups.map((g) => (g.id === 'grp_mixer' ? { ...g, min: 2, max: 2 } : g)) });
  assert.deepEqual(reconcileCart(cart, twoMixers, CARDS).lines[0]?.issue, { kind: 'invalid', issue: 'tooFewOptions' });
});

test('before any menu: lines show, none is priced or orderable', () => {
  const cart = added([], cervesa, beer, 1, 250, 'b');
  const view = reconcileCart(cart, null, CARDS);
  assert.deepEqual(
    view.lines.map((l) => [l.issue, l.unitCents]),
    [[null, null]],
  );
  assert.equal(view.orderable, false);
});

test('kept lines read back only when they are lines; notes are cleaned; fingerprints follow the lines', () => {
  const line = { id: 'b', menuEntryId: 'e', variantId: 'v', optionIds: ['o'], quantity: 2, note: null, seenUnitCents: 250 };
  assert.equal(isCartLine(line), true);
  for (const bad of [null, 'x', { ...line, quantity: 0 }, { ...line, quantity: 100 }, { ...line, optionIds: [1] }, { ...line, id: '' }, { ...line, note: 3 }]) {
    assert.equal(isCartLine(bad), false, JSON.stringify(bad));
  }
  assert.equal(cleanNote('   '), null);
  assert.equal(cleanNote('x'.repeat(200))?.length, 140);
  assert.notEqual(cartFingerprint([line]), cartFingerprint([{ ...line, quantity: 3 }]));
  assert.equal(cartFingerprint([line]), cartFingerprint([{ ...line, id: 'other', seenUnitCents: 1 }]), 'the order lines, not the phone\'s ids');
});

test('«IVA inclòs, 0,23 €» (D632): per rate on that rate\'s total, as comandes\'s splitVat; lines that can\'t be ordered add nothing', () => {
  const at = (vatRate: number, totalCents: number) => ({ entry: { ...cervesa, vatRate }, totalCents });
  assert.equal(vatIncludedCents([at(10, 250)]), 23, '2,50 € at 10 %: base 2,27');
  assert.equal(vatIncludedCents([at(10, 250), at(10, 250)]), 45, 'one rate: worked out on its total (5,00 €: base 4,55)');
  assert.equal(vatIncludedCents([at(10, 1000), at(21, 1210)]), 91 + 210);
  assert.equal(vatIncludedCents([{ entry: null, totalCents: 250 }, at(10, 0)]), 0);
});
