// The product page (UX.md § 4.4): the groups a player picks from (the variant first, «Quin?», then each option group
// in its order, a group with one required option picked by itself and hidden), each group's rule, the picks (nothing
// preselected in a required choice of 2 or more), what's still missing, the live price, the sticker the picks show,
// and the quantity's top. Comandes's own rules price the line and say what can be added (priceLine's checks through
// the store, checkAdd). Pure.
import { checkAdd, resolveIllustration, type Illustration, type MenuEntry, type ResolvedIllustration } from '../../../../packages/comandes/index.ts';
import { cleanNote, unitsOf, type CartLine, type CartPick } from './cart.ts';
import { MAX_QUANTITY, isFixedGroup } from './menu-rows.ts';

/** The variant's group id: it never clashes with comandes's ids (`grp_…`). */
export const VARIANT_GROUP = 'variant';

/** How a group's heading says its rule («tria'n 1», «tria'n fins a 3», «tria'n almenys 1», «opcional»). */
export type GroupRule =
  | { readonly kind: 'one' }
  | { readonly kind: 'upTo'; readonly max: number }
  | { readonly kind: 'atLeast'; readonly min: number }
  | { readonly kind: 'optional' };

export interface GroupOption {
  readonly id: string;
  readonly name: string;
  /** A variant's own price when the variants' prices differ, an option's change («+1,00 €»); null: none shown. */
  readonly priceCents: number | null;
  /** An option's price change is signed («+1,00 €», «−0,50 €»); a variant's is a price. */
  readonly delta: boolean;
  readonly soldOut: boolean;
}

export interface ProductGroup {
  readonly id: string;
  /** null: the variant's group, «Quin?». */
  readonly name: string | null;
  readonly rule: GroupRule;
  readonly mode: 'single' | 'multi';
  /** A multi group's top (null: no limit). */
  readonly max: number | null;
  readonly min: number;
  readonly options: readonly GroupOption[];
}

export function groupRule(min: number, max: number | null): GroupRule {
  if (min === 1 && max === 1) return { kind: 'one' };
  if (min === 0 && max !== null && max > 1) return { kind: 'upTo', max };
  if (min === 0) return { kind: 'optional' };
  return { kind: 'atLeast', min };
}

/** The groups the page shows, in order: «Quin?» with 2+ variants, then the option groups but the fixed ones. */
export function productGroups(entry: MenuEntry): ProductGroup[] {
  const groups: ProductGroup[] = [];
  if (entry.variants.length > 1) {
    const prices = new Set(entry.variants.map((variant) => variant.priceCents));
    groups.push({
      id: VARIANT_GROUP,
      name: null,
      rule: { kind: 'one' },
      mode: 'single',
      max: 1,
      min: 1,
      options: entry.variants.map((variant) => ({ id: variant.id, name: variant.name, priceCents: prices.size > 1 ? variant.priceCents : null, delta: false, soldOut: false })),
    });
  }
  for (const group of entry.optionGroups) {
    if (isFixedGroup(group)) continue;
    const max = group.max ?? null;
    groups.push({
      id: group.id,
      name: group.name,
      rule: groupRule(group.min, max),
      mode: max === 1 ? 'single' : 'multi',
      max,
      min: group.min,
      options: group.options.map((option) => ({
        id: option.id,
        name: option.name,
        priceCents: option.priceDeltaCents === 0 ? null : option.priceDeltaCents,
        delta: true,
        soldOut: option.soldOut,
      })),
    });
  }
  return groups;
}

/** What's picked on the page: the variant (null until chosen) and each option group's picks. */
export interface Picks {
  readonly variantId: string | null;
  readonly options: Readonly<Record<string, readonly string[]>>;
}

/**
 * The page's first picks: a cart line's («Canvia»), else the one variant and the fixed groups' options, nothing in a
 * choice of 2 or more (UX.md § 4.4: never the wrong drink by accident).
 */
export function initialPicks(entry: MenuEntry, line: CartLine | null): Picks {
  const options: Record<string, string[]> = {};
  for (const group of entry.optionGroups) {
    const ids = group.options.map((option) => option.id);
    options[group.id] = line === null ? (isFixedGroup(group) ? ids : []) : ids.filter((id) => line.optionIds.includes(id));
  }
  const variantId = line?.variantId ?? (entry.variants.length === 1 ? (entry.variants[0]?.id ?? null) : null);
  return { variantId, options };
}

/** A group's picks now. */
export function picked(picks: Picks, groupId: string): readonly string[] {
  if (groupId === VARIANT_GROUP) return picks.variantId === null ? [] : [picks.variantId];
  return picks.options[groupId] ?? [];
}

/** A group's picks changed (a ChoiceChips' onchange). */
export function withPicked(picks: Picks, groupId: string, ids: readonly string[]): Picks {
  if (groupId === VARIANT_GROUP) return { ...picks, variantId: ids.at(-1) ?? null };
  return { ...picks, options: { ...picks.options, [groupId]: [...ids] } };
}

/** Every option picked, in the groups' order. */
export function pickedOptions(entry: MenuEntry, picks: Picks): string[] {
  return entry.optionGroups.flatMap((group) => picks.options[group.id] ?? []);
}

/** The first shown group still short of its minimum (the add button's «Tria'n un primer»), or null. */
export function missingGroup(entry: MenuEntry, picks: Picks): string | null {
  return productGroups(entry).find((group) => picked(picks, group.id).length < group.min)?.id ?? null;
}

/** The pick as the cart takes it, once every group has its minimum; null before. */
export function cartPick(entry: MenuEntry, picks: Picks, note: string | null): CartPick | null {
  if (picks.variantId === null || missingGroup(entry, picks) !== null) return null;
  const clean = entry.allowNotes ? cleanNote(note) : null;
  return { menuEntryId: entry.id, variantId: picks.variantId, optionIds: pickedOptions(entry, picks), note: clean };
}

/**
 * The unit price the button shows as the picks change: the variant's (the cheapest until one is picked), the picked
 * options' changes, and for a required group still short, its cheapest options (as «des de» counts them).
 */
export function unitCents(entry: MenuEntry, picks: Picks): number {
  const variant = entry.variants.find((candidate) => candidate.id === picks.variantId);
  let cents = variant?.priceCents ?? Math.min(...entry.variants.map((candidate) => candidate.priceCents));
  for (const group of entry.optionGroups) {
    const chosen = new Set(picks.options[group.id] ?? []);
    for (const option of group.options) if (chosen.has(option.id)) cents += option.priceDeltaCents;
    const short = group.min - chosen.size;
    if (short <= 0) continue;
    const cheapest = group.options
      .filter((option) => !chosen.has(option.id))
      .map((option) => option.priceDeltaCents)
      .toSorted((a, b) => a - b)
      .slice(0, short);
    for (const delta of cheapest) cents += delta;
  }
  return Math.max(0, cents);
}

/** The sticker the picks show: comandes's most specific match (a combination, an option, the variant, the product). */
export function pageIllustration(entry: MenuEntry, picks: Picks): ResolvedIllustration<Illustration> {
  return resolveIllustration(entry, {
    ...(picks.variantId === null ? {} : { variantId: picks.variantId }),
    optionIds: pickedOptions(entry, picks),
  });
}

/**
 * The quantity's top on the page: the stock beyond what the cart already holds of the entry (its other lines, when
 * editing `lineId`), the page's 20; 0 when nothing can be added (sold out, off sale, a picked option sold out).
 */
export function quantityMax(entry: MenuEntry, cart: readonly CartLine[], lineId: string | null, optionIds: readonly string[]): number {
  const check = checkAdd(entry, { optionIds, inCart: unitsOf(cart, entry.id, lineId) });
  return check.ok ? Math.min(check.maxQuantity, MAX_QUANTITY) : 0;
}
