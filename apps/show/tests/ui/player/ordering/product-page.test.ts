// The product page (apps/player/ordering/logic/product-page.ts; UX.md § 4.4): the groups and their rules, the first
// picks (nothing preselected in a choice of 2 or more, a line's own picks for «Canvia»), what's missing, the pick the
// cart takes, the live price, the sticker the picks show, and the quantity's top.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MenuEntry } from '../../../../../../packages/comandes/index.ts';
import type { CartLine } from '../../../../../player/ordering/logic/cart.ts';
import {
  VARIANT_GROUP,
  cartPick,
  groupRule,
  initialPicks,
  missingGroup,
  pageIllustration,
  picked,
  productGroups,
  quantityMax,
  unitCents,
  withPicked,
} from '../../../../../player/ordering/logic/product-page.ts';
import { cervesa, combinat, pizza, refresc } from './fixtures.ts';

const line = (overrides: Partial<CartLine> = {}): CartLine => ({
  id: 'l1',
  menuEntryId: 'ent_combinat',
  variantId: 'var_combinat',
  optionIds: ['opt_gin', 'opt_tonica'],
  quantity: 2,
  note: 'Poc gel',
  seenUnitCents: 500,
  ...overrides,
});

test('the rules in words: one, up to, at least, optional', () => {
  assert.deepEqual(groupRule(1, 1), { kind: 'one' });
  assert.deepEqual(groupRule(0, 3), { kind: 'upTo', max: 3 });
  assert.deepEqual(groupRule(1, null), { kind: 'atLeast', min: 1 });
  assert.deepEqual(groupRule(2, 4), { kind: 'atLeast', min: 2 });
  assert.deepEqual(groupRule(0, null), { kind: 'optional' });
  assert.deepEqual(groupRule(0, 1), { kind: 'optional' });
});

test('groups: «Quin?» only with 2+ variants, then the option groups; a variant’s price only when they differ; signed deltas', () => {
  assert.deepEqual(productGroups(cervesa), []);
  const variants = productGroups(refresc);
  assert.deepEqual(variants.map((g) => [g.id, g.mode, g.min]), [[VARIANT_GROUP, 'single', 1]]);
  assert.deepEqual(variants[0]?.options.map((o) => o.priceCents), [null, null]);
  const groups = productGroups(combinat);
  assert.deepEqual(groups.map((g) => g.id), ['grp_spirit', 'grp_mixer']);
  assert.deepEqual(groups[1]?.options.map((o) => [o.name, o.priceCents, o.delta]), [
    ['Coca-Cola', null, true],
    ['Tònica', null, true],
    ['Red Bull', 100, true],
  ]);
  const multi: MenuEntry = { ...combinat, optionGroups: [{ id: 'grp_x', name: 'Extres', min: 0, max: 3, options: [{ id: 'o1', name: 'Gel', priceDeltaCents: 0, soldOut: true }] }, { id: 'grp_one', name: 'Got', min: 1, options: [{ id: 'o2', name: 'Got', priceDeltaCents: 0, soldOut: false }] }] };
  const shown = productGroups(multi);
  assert.deepEqual(shown.map((g) => [g.id, g.mode, g.max, g.options[0]?.soldOut]), [['grp_x', 'multi', 3, true]], 'the fixed group is hidden');
});

test('first picks: nothing in a choice of 2+, the one variant and fixed options picked; «Canvia» starts from the line', () => {
  assert.deepEqual(initialPicks(refresc, null), { variantId: null, options: {} });
  assert.deepEqual(initialPicks(combinat, null), { variantId: 'var_combinat', options: { grp_spirit: [], grp_mixer: [] } });
  assert.deepEqual(initialPicks(combinat, line()), { variantId: 'var_combinat', options: { grp_spirit: ['opt_gin'], grp_mixer: ['opt_tonica'] } });
});

test('missing and the pick: «Afegeix» waits for every group’s minimum; the note only where the entry takes one', () => {
  let picks = initialPicks(combinat, null);
  assert.equal(missingGroup(combinat, picks), 'grp_spirit');
  assert.equal(cartPick(combinat, picks, null), null);
  picks = withPicked(picks, 'grp_spirit', ['opt_rom']);
  assert.equal(missingGroup(combinat, picks), 'grp_mixer');
  picks = withPicked(picks, 'grp_mixer', ['opt_redbull']);
  assert.equal(missingGroup(combinat, picks), null);
  assert.deepEqual(cartPick(combinat, picks, '  sense   gel '), { menuEntryId: 'ent_combinat', variantId: 'var_combinat', optionIds: ['opt_rom', 'opt_redbull'], note: 'sense gel' });
  let soda = initialPicks(refresc, null);
  assert.equal(missingGroup(refresc, soda), VARIANT_GROUP);
  soda = withPicked(soda, VARIANT_GROUP, ['var_gasosa']);
  assert.deepEqual(picked(soda, VARIANT_GROUP), ['var_gasosa']);
  assert.deepEqual(cartPick(refresc, soda, 'no notes here'), { menuEntryId: 'ent_refresc', variantId: 'var_gasosa', optionIds: [], note: null });
});

test('the live price: the cheapest until picked, then the picks’ changes', () => {
  let picks = initialPicks(combinat, null);
  assert.equal(unitCents(combinat, picks), 500);
  picks = withPicked(picks, 'grp_mixer', ['opt_redbull']);
  assert.equal(unitCents(combinat, picks), 600);
  const two: MenuEntry = { ...refresc, variants: [{ id: 'a', name: 'Petit', priceCents: 300 }, { id: 'b', name: 'Gran', priceCents: 450 }] };
  assert.equal(unitCents(two, initialPicks(two, null)), 300);
  assert.equal(unitCents(two, withPicked(initialPicks(two, null), VARIANT_GROUP, ['b'])), 450);
});

test('the sticker follows the picks: product, an option, the combination', () => {
  let picks = initialPicks(combinat, null);
  const url = (): string | null => {
    const shown = pageIllustration(combinat, picks);
    return shown.level === 'placeholder' ? null : shown.illustration.url.split('/').at(-1) ?? null;
  };
  assert.equal(url(), 'product-combinat.svg');
  picks = withPicked(picks, 'grp_mixer', ['opt_tonica']);
  assert.equal(url(), 'option-combinat-tonica.svg');
  picks = withPicked(picks, 'grp_spirit', ['opt_gin']);
  assert.equal(url(), 'combination-combinat-gin-tonica.svg');
});

test('the quantity’s top: 20, the stock beyond the cart’s other lines, 0 when nothing can go in', () => {
  assert.equal(quantityMax(cervesa, [], null, []), 20);
  const inCart = [line({ id: 'p1', menuEntryId: 'ent_pizza', variantId: 'var_pizza', optionIds: [], quantity: 2, note: null })];
  assert.equal(quantityMax(pizza, inCart, null, []), 1, '3 left, 2 in the cart');
  assert.equal(quantityMax(pizza, inCart, 'p1', []), 3, 'editing that line: its own units are free');
  const soldOutOption: MenuEntry = { ...combinat, optionGroups: combinat.optionGroups.map((g) => ({ ...g, options: g.options.map((o) => ({ ...o, soldOut: o.id === 'opt_redbull' })) })) };
  assert.equal(quantityMax(soldOutOption, [], null, ['opt_gin', 'opt_redbull']), 0);
});
