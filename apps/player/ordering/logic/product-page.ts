// The product page (UX.md § 4.4): the groups a player picks from (the variant first, «Quin?», then each option group
// in its order, a group with one required option picked by itself and hidden), each group's rule, the picks (nothing
// preselected in a required choice of 2 or more), what's still missing, the live price, the sticker the picks show,
// the quantity's top, and the quick picks («Gintònic»: one tap fills the variant and the options). A variant or an
// option whose stock ran out reads «Esgotat», one with few left «Queden N» (comandes d31d68b). Each variant and option
// carries its own illustration for its card (4 Dec, the user). Comandes's own rules
// price the line and say what can be added (priceLine's checks through the store, checkAdd). Pure.
import {
  checkAdd,
  pickKey,
  quickPicks,
  resolveIllustration,
  stockUse,
  type Illustration,
  type MenuEntry,
  type MenuSuggestion,
  type ResolvedIllustration,
} from '../../../../packages/comandes/index.ts';
import { cleanNote, unitsOf, type CartLine, type CartPick, type EntryLookup } from './cart.ts';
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
  /** «Esgotat»: sold out by hand, or its stock item ran out. */
  readonly soldOut: boolean;
  /** «Queden N»: comandes says how many are left once 5 or fewer are; null otherwise (and when sold out). */
  readonly left: number | null;
  /** Its own picture on its card (4 Dec, the user: "show the ilustrations of the options"); null: the placeholder. */
  readonly illustration: Illustration | null;
}

/** «Queden N» from a variant's or an option's `remaining` (0 is «Esgotat», never «Queden 0»). */
function leftOf(soldOut: boolean, remaining: number | undefined): number | null {
  return soldOut || remaining === undefined || remaining === 0 ? null : remaining;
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
      options: entry.variants.map((variant) => {
        const soldOut = variant.soldOut === true;
        return {
          id: variant.id,
          name: variant.name,
          priceCents: prices.size > 1 ? variant.priceCents : null,
          delta: false,
          soldOut,
          left: leftOf(soldOut, variant.remaining),
          illustration: variant.illustration ?? null,
        };
      }),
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
        left: leftOf(option.soldOut, option.remaining),
        illustration: option.illustration ?? null,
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
 * choice of 2 or more (UX.md § 4.4: never the wrong drink by accident; a quick pick is the one tap instead).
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
 * The quantity's top on the page: the stock beyond what the cart already holds (of the entry, and of the stock items
 * its picks share with other entries; its other lines when editing `lineId`), the page's 20; 0 when nothing can be
 * added (sold out, off sale, a picked variant or option sold out).
 */
export function quantityMax(entry: MenuEntry, cart: readonly CartLine[], lineId: string | null, picks: Picks, entryOf: EntryLookup): number {
  const others = cart.filter((line) => line.id !== lineId);
  const check = checkAdd(entry, {
    variantId: picks.variantId,
    optionIds: pickedOptions(entry, picks),
    inCart: unitsOf(cart, entry.id, lineId),
    stockUsed: stockUse(entryOf, others),
  });
  return check.ok ? Math.min(check.maxQuantity, MAX_QUANTITY) : 0;
}

/**
 * Whether «Afegeix» can't add only because the cart's other lines already take every unit left of a stock item the
 * picks need (the last Nestea cans are in the cart as Refrescs): the pick is whole and would fit an empty cart. Its tap
 * then says «Ja els tens tots a la cistella», while the chip keeps the bar's own count.
 */
export function allInCart(entry: MenuEntry, cart: readonly CartLine[], lineId: string | null, picks: Picks, entryOf: EntryLookup): boolean {
  if (cartPick(entry, picks, null) === null) return false;
  return quantityMax(entry, cart, lineId, picks, entryOf) === 0 && quantityMax(entry, [], null, picks, entryOf) > 0;
}

// ---- quick picks (comandes's `suggestions`) -------------------------------------------------------------------------

/** A quick pick on the page: comandes's suggestion, and the key its chip goes by. */
export interface QuickPick {
  readonly key: string;
  readonly suggestion: MenuSuggestion;
}

/** The entry's quick picks still whole and on sale now, best first (none for a pick of one choice). */
export function pageQuickPicks(entry: MenuEntry): QuickPick[] {
  return quickPicks(entry).map((suggestion) => ({ key: pickKey(entry, suggestion), suggestion }));
}

/** The quick pick the page's picks make now (its chip shows picked), or null. */
export function pickedQuickPick(entry: MenuEntry, picks: Picks, quick: readonly QuickPick[]): string | null {
  const key = pickKey(entry, { ...(picks.variantId === null ? {} : { variantId: picks.variantId }), optionIds: pickedOptions(entry, picks) });
  return quick.find((pick) => pick.key === key)?.key ?? null;
}

/**
 * One tap on a quick pick: its variant (when it names one) and exactly its options, each in its group; the fixed
 * groups keep theirs. `changed`: the groups whose picks it changed (their chips pop).
 */
export function applyQuickPick(entry: MenuEntry, picks: Picks, suggestion: MenuSuggestion): { readonly picks: Picks; readonly changed: readonly string[] } {
  const wanted = new Set(suggestion.optionIds);
  const variantId = suggestion.variantId !== undefined && entry.variants.some((variant) => variant.id === suggestion.variantId) ? suggestion.variantId : picks.variantId;
  const options: Record<string, string[]> = {};
  const changed: string[] = [];
  if (variantId !== picks.variantId) changed.push(VARIANT_GROUP);
  for (const group of entry.optionGroups) {
    const ids = isFixedGroup(group) ? group.options.map((option) => option.id) : group.options.filter((option) => wanted.has(option.id)).map((option) => option.id);
    options[group.id] = ids;
    const before = picks.options[group.id] ?? [];
    if (ids.length !== before.length || ids.some((id) => !before.includes(id))) changed.push(group.id);
  }
  return { picks: { variantId, options }, changed };
}

// ---- one group at a time (4 Dec, the user's pick (e): "The grid, one group at a time") ------------------------------

/**
 * How a group shows on a page with two groups or more: `open`, its grid of cards; `folded`, one line with its pick
 * (and «Canvia», which opens it again); `waiting`, a quiet line saying which group comes first (`before`: its name, or
 * null for the variant's «Quin?»). With one group it's always open: the page is just its grid.
 */
export type GroupStage = { readonly kind: 'open' } | { readonly kind: 'folded' } | { readonly kind: 'waiting'; readonly before: string | null };

/**
 * Whether a group's pick is done, so it folds: a single choice once picked; a multiple one only once it holds its
 * `max` (before that it stays open for more).
 */
export function groupDone(group: ProductGroup, picks: Picks): boolean {
  const count = picked(picks, group.id).length;
  if (group.mode === 'single') return count >= 1;
  return group.max !== null && count >= group.max;
}

/**
 * The group open now: the one the player opened again (`opened`, «Canvia» on its summary) while it's on the page,
 * else the first one not done; null once every group is done (all folded: a quick pick, a line being edited).
 */
export function openGroup(groups: readonly ProductGroup[], picks: Picks, opened: string | null): string | null {
  if (opened !== null && groups.some((group) => group.id === opened)) return opened;
  return groups.find((group) => !groupDone(group, picks))?.id ?? null;
}

/** Each group's stage (GroupStage), by id. */
export function groupStages(groups: readonly ProductGroup[], picks: Picks, opened: string | null): Readonly<Record<string, GroupStage>> {
  const stages: Record<string, GroupStage> = {};
  if (groups.length < 2) {
    for (const group of groups) stages[group.id] = { kind: 'open' };
    return stages;
  }
  const open = openGroup(groups, picks, opened);
  for (const [index, group] of groups.entries()) {
    if (group.id === open) stages[group.id] = { kind: 'open' };
    else if (picked(picks, group.id).length > 0) stages[group.id] = { kind: 'folded' };
    else {
      // Nothing picked yet: it waits for the first required group above it still short of its pick, else the open one.
      const earlier = groups.slice(0, index).find((candidate) => candidate.min >= 1 && picked(picks, candidate.id).length < candidate.min);
      const before = earlier ?? groups.find((candidate) => candidate.id === open) ?? group;
      stages[group.id] = { kind: 'waiting', before: before.name };
    }
  }
  return stages;
}
