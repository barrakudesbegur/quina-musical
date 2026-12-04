// The product page (apps/player/ordering/logic/product-page.ts; UX.md § 4.4): the groups and their rules, the first
// picks (nothing preselected in a choice of 2 or more, a line's own picks for «Canvia»), what's missing, the pick the
// cart takes, the live price, the sticker the picks show, the quantity's top, the stock chips («Esgotat», «Queden 2»)
// and the quick picks («Gintònic»).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MenuEntry } from '../../../../../../packages/comandes/index.ts';
import type { CartLine } from '../../../../../player/ordering/logic/cart.ts';
import {
  VARIANT_GROUP,
  allInCart,
  applyQuickPick,
  cartPick,
  groupDone,
  groupRule,
  groupStages,
  initialPicks,
  openGroup,
  missingGroup,
  pageIllustration,
  pageQuickPicks,
  picked,
  pickedQuickPick,
  productGroups,
  quantityMax,
  unitCents,
  withPicked,
  type Picks,
} from '../../../../../player/ordering/logic/product-page.ts';
import { O } from '../../../../../player/ordering/strings.ts';
import { cervesa, combinat, entryOf, pizza, refresc } from './fixtures.ts';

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
  const plain = (variantId: string): Picks => ({ variantId, options: {} });
  assert.equal(quantityMax(cervesa, [], null, plain('var_cervesa'), entryOf), 20);
  const inCart = [line({ id: 'p1', menuEntryId: 'ent_pizza', variantId: 'var_pizza', optionIds: [], quantity: 2, note: null })];
  assert.equal(quantityMax(pizza, inCart, null, plain('var_pizza'), entryOf), 1, '3 left, 2 in the cart');
  assert.equal(quantityMax(pizza, inCart, 'p1', plain('var_pizza'), entryOf), 3, 'editing that line: its own units are free');
  const soldOutOption: MenuEntry = { ...combinat, optionGroups: combinat.optionGroups.map((g) => ({ ...g, options: g.options.map((o) => ({ ...o, soldOut: o.id === 'opt_redbull' })) })) };
  assert.equal(quantityMax(soldOutOption, [], null, { variantId: 'var_combinat', options: { grp_spirit: ['opt_gin'], grp_mixer: ['opt_redbull'] } }, entryOf), 0);
});

test('stock on the chips: a sold-out variant can’t be picked, few left read «Queden N», 0 is «Esgotat»', () => {
  const withNestea: MenuEntry = {
    ...refresc,
    variants: [
      ...refresc.variants,
      { id: 'var_nestea', name: 'Nestea', priceCents: 200, stockLink: { stockItemId: 'sti_nestea', quantity: 1 }, soldOut: false, remaining: 2 },
      { id: 'var_redbull', name: 'Red Bull', priceCents: 200, stockLink: { stockItemId: 'sti_redbull', quantity: 1 }, soldOut: true, remaining: 0 },
    ],
  };
  const variants = productGroups(withNestea)[0]?.options ?? [];
  assert.deepEqual(
    variants.map((option) => [option.name, option.soldOut, option.left]),
    [
      ['Coca-Cola', false, null],
      ['Gasosa', false, null],
      ['Nestea', false, 2],
      ['Red Bull', true, null],
    ],
  );
  const byStock: MenuEntry = {
    ...combinat,
    optionGroups: combinat.optionGroups.map((group) => ({
      ...group,
      options: group.options.map((option) => (option.id === 'opt_redbull' ? { ...option, soldOut: true, soldOutCause: 'stock' as const, remaining: 0 } : option)),
    })),
  };
  const redBull = productGroups(byStock)[1]?.options.find((option) => option.id === 'opt_redbull');
  assert.deepEqual([redBull?.soldOut, redBull?.left], [true, null], 'sold out by stock reads like by hand');
  assert.equal(quantityMax(withNestea, [], null, { variantId: 'var_nestea', options: {} }, () => withNestea), 2, '«Queden 2» caps the quantity');
  assert.equal(quantityMax(withNestea, [], null, { variantId: 'var_redbull', options: {} }, () => withNestea), 0);
});

test('quick picks: one tap fills every group, the chip shows picked while the picks are exactly it', () => {
  const entry: MenuEntry = {
    ...combinat,
    suggestions: [
      { optionIds: ['opt_gin', 'opt_tonica'], label: 'Gintònic' },
      { optionIds: ['opt_rom', 'opt_cola'], label: 'Roncola' },
    ],
  };
  const quick = pageQuickPicks(entry);
  assert.deepEqual(quick.map((pick) => pick.suggestion.label), ['Gintònic', 'Roncola']);
  let picks = initialPicks(entry, null);
  assert.equal(pickedQuickPick(entry, picks, quick), null);
  const roncola = quick[1]?.suggestion;
  assert.ok(roncola !== undefined);
  picks = withPicked(picks, 'grp_spirit', ['opt_rom']);
  const applied = applyQuickPick(entry, picks, roncola);
  assert.deepEqual(applied.picks.options, { grp_spirit: ['opt_rom'], grp_mixer: ['opt_cola'] });
  assert.deepEqual(applied.changed, ['grp_mixer'], 'only the mixer changed: only its chip pops');
  assert.equal(pickedQuickPick(entry, applied.picks, quick), quick[1]?.key);
  assert.deepEqual(cartPick(entry, applied.picks, null), { menuEntryId: entry.id, variantId: 'var_combinat', optionIds: ['opt_rom', 'opt_cola'], note: null });
  const byHand = withPicked(applied.picks, 'grp_mixer', ['opt_tonica']);
  assert.equal(pickedQuickPick(entry, byHand, quick), null, 'picking by hand leaves it');
  const noTonic: MenuEntry = {
    ...entry,
    optionGroups: entry.optionGroups.map((group) => ({ ...group, options: group.options.map((option) => ({ ...option, soldOut: option.id === 'opt_tonica' })) })),
  };
  assert.deepEqual(pageQuickPicks(noTonic).map((pick) => pick.suggestion.label), ['Roncola'], 'one no longer on sale is left out');
  assert.deepEqual(pageQuickPicks(refresc), []);
});

test('«Ja els tens tots a la cistella»: the last cans are in the cart as another entry, the pick is whole, and an empty cart would take it', () => {
  const link = { stockItemId: 'sti_nestea', quantity: 1 };
  const refrescN: MenuEntry = { ...refresc, variants: [...refresc.variants, { id: 'var_nestea', name: 'Nestea', priceCents: 200, stockLink: link, soldOut: false, remaining: 2 }] };
  const combinatN: MenuEntry = {
    ...combinat,
    optionGroups: combinat.optionGroups.map((group) =>
      group.id === 'grp_mixer' ? { ...group, options: [...group.options, { id: 'opt_nestea', name: 'Nestea', priceDeltaCents: 0, soldOut: false, stockLink: link, remaining: 2 }] } : group,
    ),
  };
  const lookup = (id: string): MenuEntry | null => (id === refrescN.id ? refrescN : id === combinatN.id ? combinatN : null);
  const picks: Picks = { variantId: 'var_combinat', options: { grp_spirit: ['opt_gin'], grp_mixer: ['opt_nestea'] } };
  const nesteas = (quantity: number) => [line({ id: 'r', menuEntryId: refrescN.id, variantId: 'var_nestea', optionIds: [], quantity, note: null, seenUnitCents: 200 })];
  assert.equal(allInCart(combinatN, nesteas(2), null, picks, lookup), true);
  assert.equal(allInCart(combinatN, nesteas(1), null, picks, lookup), false, 'one still fits');
  assert.equal(allInCart(combinatN, nesteas(2), null, { ...picks, options: { ...picks.options, grp_mixer: [] } }, lookup), false, 'a pick still missing says «Tria’n un primer» instead');
  const gone: MenuEntry = { ...combinatN, optionGroups: combinatN.optionGroups.map((g) => ({ ...g, options: g.options.map((o) => (o.id === 'opt_nestea' ? { ...o, soldOut: true, soldOutCause: 'stock' as const, remaining: 0 } : o)) })) };
  assert.equal(allInCart(gone, [], null, picks, () => gone), false, 'sold out at the bar is «Esgotat», not the cart');
});

test('one group at a time (the user, 4 Dec, (e)): the first group not done is open, the done ones fold, the later ones wait', () => {
  const groups = productGroups(combinat);
  const none = initialPicks(combinat, null);
  assert.equal(openGroup(groups, none, null), 'grp_spirit');
  assert.deepEqual(groupStages(groups, none, null), { grp_spirit: { kind: 'open' }, grp_mixer: { kind: 'waiting', before: 'Alcohol' } }, '«Primer tria l’alcohol»');
  // Rom picked: the alcohol folds into its summary, «Amb què?» opens.
  const rom = withPicked(none, 'grp_spirit', ['opt_rom']);
  assert.equal(groupDone(groups[0] ?? assert.fail(), rom), true);
  assert.deepEqual(groupStages(groups, rom, null), { grp_spirit: { kind: 'folded' }, grp_mixer: { kind: 'open' } });
  // Both picked: both fold (a quick pick, or a line being edited).
  const both = withPicked(rom, 'grp_mixer', ['opt_cola']);
  assert.equal(openGroup(groups, both, null), null);
  assert.deepEqual(groupStages(groups, both, null), { grp_spirit: { kind: 'folded' }, grp_mixer: { kind: 'folded' } });
  // «Canvia» on the alcohol opens it again; the mixer, picked, stays folded.
  assert.deepEqual(groupStages(groups, both, 'grp_spirit'), { grp_spirit: { kind: 'open' }, grp_mixer: { kind: 'folded' } });
  // Opened again with the mixer still empty: the mixer waits for the open one.
  assert.deepEqual(groupStages(groups, rom, 'grp_spirit'), { grp_spirit: { kind: 'open' }, grp_mixer: { kind: 'waiting', before: 'Alcohol' } });
  // An opened id that isn't on the page counts for nothing.
  assert.equal(openGroup(groups, rom, 'grp_gone'), 'grp_mixer');
});

test('one group at a time: a product with one group is just its grid; a multiple group stays open until its max', () => {
  const variants = productGroups(refresc);
  assert.deepEqual(groupStages(variants, withPicked(initialPicks(refresc, null), VARIANT_GROUP, ['var_cola']), null), { [VARIANT_GROUP]: { kind: 'open' } });
  const multi = { ...(productGroups(combinat)[1] ?? assert.fail()), mode: 'multi' as const, max: 2, min: 0 };
  const picks: Picks = { variantId: 'var_combinat', options: { [multi.id]: ['opt_cola'] } };
  assert.equal(groupDone(multi, picks), false, 'one of two: still open for another');
  assert.equal(groupDone(multi, { ...picks, options: { [multi.id]: ['opt_cola', 'opt_tonica'] } }), true);
  assert.equal(groupDone({ ...multi, max: null }, { ...picks, options: { [multi.id]: ['opt_cola', 'opt_tonica'] } }), false, 'no max: never folds by itself');
});

test('a waiting group names the one above when Catalan lets it: «Primer tria l’alcohol», else «Primer tria a dalt»', () => {
  assert.equal(O.pickBefore('Alcohol'), 'Primer tria l’alcohol');
  assert.equal(O.pickBefore('Amb què?'), 'Primer tria a dalt', 'a question');
  assert.equal(O.pickBefore('Salsa'), 'Primer tria a dalt', 'no article guessed');
  assert.equal(O.pickBefore(null), 'Primer tria a dalt', '«Quin?», the variant');
});
