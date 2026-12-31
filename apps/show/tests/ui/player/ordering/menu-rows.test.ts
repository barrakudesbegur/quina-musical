// The Menú's rows (apps/player/ordering/logic/menu-rows.ts; UX.md § 4.3, § 3.10, § 3.11): the sections (the menu's order, D495;
// the «18» mark's line once), what a row's «+» adds, its price, its state and control against the cart, the reorder strip's
// order and words, and the page's notice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MenuEntry, PublicEvent } from '../../../../../../packages/comandes/index.ts';
import { addToCart, type CartLine } from '../../../../../player/ordering/logic/cart.ts';
import {
  FEW_LEFT,
  MAX_QUANTITY,
  entryTitle,
  lastPastOrder,
  menuNotice,
  menuSections,
  needsChoice,
  oneConfiguration,
  orderSummary,
  plainPick,
  rowControl,
  rowFaded,
  rowPrice,
  rowRefuses,
  rowState,
} from '../../../../../player/ordering/logic/menu-rows.ts';
import { EVENT, cartro, cervesa, combinat, entryOf, menuOf, order, pizza, refresc } from './fixtures.ts';

function cartWith(entry: MenuEntry, quantity: number, id = 'l1'): CartLine[] {
  const pick = plainPick(entry);
  assert.ok(pick !== null);
  const change = addToCart([], entry, pick, quantity, entry.variants[0]?.priceCents ?? 0, id, entryOf);
  assert.ok(change.ok);
  return [...change.cart];
}

test('sections: the menu’s order, the cards’ category where the menu puts it (D495: last); empty and hidden ones left out; +18 once', () => {
  const hidden: MenuEntry = { ...pizza, id: 'ent_hidden', customerVisible: false };
  const menu = menuOf(cervesa, combinat, refresc, cartro, hidden);
  const sections = menuSections({ ...menu, categories: menu.categories.map((c) => (c.id === 'cat_cartrons' ? { ...c, sortOrder: 9 } : c)) });
  assert.deepEqual(
    sections.map((s) => s.category.id),
    ['cat_cerveses', 'cat_combinats', 'cat_refrescs', 'cat_cartrons'],
  );
  assert.deepEqual(
    sections.map((s) => s.adultsNote),
    [true, false, false, false],
    'the +18 line under the first section with alcohol only',
  );
  // The menu's order is the order, whatever the cards' place in it.
  assert.equal(menuSections(menu)[0]?.category.id, 'cat_cartrons');
  assert.ok(!sections.some((s) => s.entries.some((e) => e.id === 'ent_hidden')), 'menjar had only a hidden entry: gone');
});

test('a row needs the product page with 2+ variants or a real required choice; a fixed group is picked by itself', () => {
  assert.equal(needsChoice(cervesa), false);
  assert.equal(needsChoice(refresc), true, 'two variants');
  assert.equal(needsChoice(combinat), true, 'required groups of 2+');
  const fixed: MenuEntry = { ...cervesa, optionGroups: [{ id: 'grp_got', name: 'Got', min: 1, max: 1, options: [{ id: 'opt_got', name: 'Got', priceDeltaCents: 0, soldOut: false }] }] };
  assert.equal(needsChoice(fixed), false);
  assert.deepEqual(plainPick(fixed), { menuEntryId: 'ent_cervesa', variantId: 'var_cervesa', optionIds: ['opt_got'] });
  assert.equal(plainPick(refresc), null);
});

test('price: the lowest it can be ordered at, «des de» when a variant or an option changes it', () => {
  assert.deepEqual(rowPrice(cervesa), { cents: 250, from: false });
  assert.deepEqual(rowPrice(refresc), { cents: 200, from: false }, 'two variants at one price');
  assert.deepEqual(rowPrice(combinat), { cents: 500, from: true }, 'Red Bull +1 €');
  const two: MenuEntry = { ...refresc, variants: [{ id: 'a', name: 'Petit', priceCents: 300 }, { id: 'b', name: 'Gran', priceCents: 450 }] };
  assert.deepEqual(rowPrice(two), { cents: 300, from: true });
});

test('state: limited shows «Queden» only from FEW_LEFT down; sold out and off sale are faded; off sale is never «Esgotat»', () => {
  assert.deepEqual(rowState(pizza), { kind: 'limited', remaining: 3, few: true });
  assert.deepEqual(rowState({ ...pizza, availability: { kind: 'limited', remaining: FEW_LEFT + 1 } }), { kind: 'limited', remaining: FEW_LEFT + 1, few: false });
  // Off sale to players only while its round is on (D496); off sale to everyone once no round is left for it.
  const duringRound: MenuEntry = { ...cartro, availability: { kind: 'unavailable', reason: 'Durant la quina', audience: 'customers' } };
  assert.deepEqual(rowState(duringRound), { kind: 'unavailable', reason: 'Durant la quina', forPlayers: true });
  assert.deepEqual(rowState({ ...cartro, availability: { kind: 'unavailable', reason: 'Ja no es ven' } }), { kind: 'unavailable', reason: 'Ja no es ven', forPlayers: false });
  assert.deepEqual(rowState({ ...cartro, availability: { kind: 'unknown' } }), { kind: 'unavailable', reason: null, forPlayers: false });
  assert.equal(rowFaded(rowState({ ...cervesa, availability: { kind: 'soldOut', cause: 'manual' } })), true);
  assert.equal(rowFaded(rowState(pizza)), false);
  assert.equal(rowRefuses(rowState(cervesa), true), true, 'closed: nothing goes in');
  assert.equal(rowRefuses(rowState(duringRound), false), true);
});

test('control: the stepper counts the entry in the cart, its top is the stock; nothing addable leaves a «+» that refuses', () => {
  const none = rowControl(cervesa, [], false, entryOf);
  assert.ok(none.kind === 'stepper');
  assert.deepEqual([none.value, none.max, none.lineId], [0, MAX_QUANTITY, null]);
  const two = rowControl(pizza, cartWith(pizza, 2), false, entryOf);
  assert.ok(two.kind === 'stepper');
  assert.deepEqual([two.value, two.max, two.lineId], [2, 3, 'l1'], 'limited to 3');
  const closed = rowControl(cervesa, cartWith(cervesa, 2), true, entryOf);
  assert.ok(closed.kind === 'stepper');
  assert.deepEqual([closed.value, closed.max], [2, 2], 'closed: only − works');
  const soldOut = rowControl({ ...cervesa, availability: { kind: 'soldOut', cause: 'stock' } }, [], false, entryOf);
  assert.ok(soldOut.kind === 'stepper');
  assert.equal(soldOut.max, 0);
  assert.deepEqual(rowControl(refresc, [], false, entryOf), { kind: 'choose', inCart: 0, lineId: null });
});

/** A Refresc line in the cart, picked on its page (`variantId`), with an optional note. */
function refrescLine(cart: readonly CartLine[], variantId: string, quantity: number, id: string, note: string | null = null): CartLine[] {
  const change = addToCart(cart, refresc, { menuEntryId: refresc.id, variantId, optionIds: [], note }, quantity, 200, id, entryOf);
  assert.ok(change.ok);
  return [...change.cart];
}

test('a row with choices (the user, 4 Dec): «›» with none, «− n ›» in one configuration, «n ›» with several', () => {
  // None in the cart: the lone ›, which opens the product page.
  assert.deepEqual(rowControl(refresc, [], false, entryOf), { kind: 'choose', inCart: 0, lineId: null });
  // Three Coca-Colas, one line: «− 3 ›», the − on that line.
  const colas = refrescLine([], 'var_cola', 3, 'la');
  assert.deepEqual(rowControl(refresc, colas, false, entryOf), { kind: 'choose', inCart: 3, lineId: 'la' });
  // Added again the same way: still one line (the cart merges equal picks), still the −.
  const more = refrescLine(colas, 'var_cola', 1, 'lb');
  assert.deepEqual(rowControl(refresc, more, false, entryOf), { kind: 'choose', inCart: 4, lineId: 'la' });
  // A Gasosa too: two configurations, «5 ›» with no −.
  const mixed = refrescLine(more, 'var_gasosa', 1, 'lc');
  assert.deepEqual(rowControl(refresc, mixed, false, entryOf), { kind: 'choose', inCart: 5, lineId: null });
  // The same drink with a different note is another configuration.
  const noted = refrescLine(colas, 'var_cola', 1, 'ld', 'sense gel');
  assert.deepEqual(rowControl(refresc, noted, false, entryOf), { kind: 'choose', inCart: 4, lineId: null });
  // Other entries' lines never count.
  const withBeer = [...cartWith(cervesa, 2, 'lx'), ...colas];
  assert.deepEqual(rowControl(refresc, withBeer, false, entryOf), { kind: 'choose', inCart: 3, lineId: 'la' });
  assert.equal(oneConfiguration([]), null);
});

test('an entry’s title: the name, and a card’s price label quiet after it (comandes ADR 0013)', () => {
  assert.deepEqual(entryTitle(cartro), { name: 'Cartró normal', quiet: null, label: 'Cartró normal' });
  assert.deepEqual(entryTitle({ ...cartro, priceLabel: 'Des de la Quina 3' }), { name: 'Cartró normal', quiet: 'Des de la Quina 3', label: 'Cartró normal · Des de la Quina 3' });
});

test('an active card names the rate on both pages without changing the order label', () => {
  const active = { ...cartro, priceLabel: 'Des de la Quina 4' };
  assert.deepEqual(entryTitle(active, active.id), { name: 'Cartró normal', quiet: 'Preu de la Quina 4', label: 'Cartró normal · Preu de la Quina 4' });
  assert.equal(active.priceLabel, 'Des de la Quina 4');
  assert.equal(entryTitle(active, 'other').quiet, active.priceLabel);
  assert.equal(entryTitle({ ...active, availability: { kind: 'soldOut' } }, active.id).quiet, active.priceLabel);
});

test('the reorder strip: the newest past order with lines, in one line', () => {
  const handed = order({ id: 'ord_old', status: 'handedOver' });
  assert.equal(lastPastOrder([handed])?.id, 'ord_old');
  assert.equal(lastPastOrder([]), null);
  assert.equal(orderSummary(handed), '2 Gintònics', 'by line name (comandes ADR 0011)');
  const { lineName: _name, otherPicks: _picks, ...older } = (handed.lines[0] ?? {}) as Record<string, unknown>;
  assert.equal(orderSummary(order({ lines: [older] })), '2 × Combinat', 'an older comandes: the product, with ×');
});

test('the notice: paused (with comandes’s words), resumed for its moment, not open yet, closed', () => {
  const event: PublicEvent = EVENT;
  assert.equal(menuNotice(null, event, false), null);
  assert.deepEqual(menuNotice(null, event, true), { kind: 'resumed' });
  assert.deepEqual(menuNotice({ kind: 'orderingPaused' }, event, true), { kind: 'paused', message: null });
  assert.deepEqual(menuNotice({ kind: 'orderingPaused', message: 'Plens!' }, event, false), { kind: 'paused', message: 'Plens!' });
  assert.deepEqual(menuNotice({ kind: 'eventNotOpen' }, { ...event, status: 'draft' }, false), { kind: 'notOpenYet' });
  assert.deepEqual(menuNotice({ kind: 'eventNotOpen' }, { ...event, status: 'closed' }, false), { kind: 'closedNow' });
  assert.deepEqual(menuNotice({ kind: 'eventNotOpen' }, null, false), { kind: 'closed' });
});
