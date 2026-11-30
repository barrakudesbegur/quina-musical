/**
 * Shared stock as the phone sees it (comandes d31d68b: @comandes/domain › stock-items.ts, and its customer app's
 * lib/availability.ts). A variant or an option may take from a stock item, whichever entry sells it: the Nestea cans
 * are Refresc · Nestea and a Combinat's mixer, and both take from one count. The phone never sees the count, only
 * each variant's and option's `soldOut` and, once 5 or fewer are left, `remaining`.
 *
 * comandes reserves stock when an order is placed, all or nothing, claim by claim in the lines' order (a line's
 * variant, then its options): the first claim that doesn't fit is refused, with `soldOut` (a variant's item) or
 * `optionSoldOut` (an option's), saying how many more fit. These rules do the same with what the phone knows, to spare
 * the player an order comandes would refuse; with nothing known (more than 5 left) they limit nothing. Pure.
 */
import type { MenuEntry } from './schemas.ts';

/** Where a claim on stock comes from: the line's variant, or one of its options. */
export type StockSource = { readonly kind: 'variant'; readonly variantId: string } | { readonly kind: 'option'; readonly optionId: string };

/** One variant's or option's claim, for `units` of a pick. */
export interface StockClaim {
  readonly menuEntryId: string;
  readonly source: StockSource;
  /** What it takes from: the stock item, or the variant or option itself when it has no link. */
  readonly key: string;
  readonly stockItemId: string | null;
  /** Units of the item each one takes (the link's `quantity`). */
  readonly perUnit: number;
  /** How many more of this variant or option comandes said are left (0: sold out); null while it doesn't say. */
  readonly left: number | null;
  readonly units: number;
}

/** What a pick takes stock for: its variant (null until picked) and its options. */
export interface StockPick {
  readonly variantId: string | null;
  readonly optionIds: readonly string[];
}

/** A line, as far as stock goes (a cart line or an order line fits). */
export interface StockLine extends StockPick {
  readonly menuEntryId: string;
  readonly quantity: number;
}

/** Units of each stock key (`StockClaim.key`) some lines take. */
export type StockUse = ReadonlyMap<string, number>;

export const NO_STOCK_USE: StockUse = new Map();

type StockEntry = Pick<MenuEntry, 'id' | 'variants' | 'optionGroups'>;
type EntryLookup = (menuEntryId: string) => StockEntry | null | undefined;

interface Counted {
  readonly id: string;
  readonly stockLink?: { readonly stockItemId: string; readonly quantity: number };
  readonly remaining?: number;
}

function claimOf(entry: StockEntry, source: StockSource, counted: Counted, soldOut: boolean, units: number): StockClaim | null {
  const left = soldOut ? 0 : (counted.remaining ?? null);
  if (counted.stockLink === undefined && left === null) return null;
  return {
    menuEntryId: entry.id,
    source,
    key: counted.stockLink?.stockItemId ?? counted.id,
    stockItemId: counted.stockLink?.stockItemId ?? null,
    perUnit: counted.stockLink?.quantity ?? 1,
    left,
    units,
  };
}

/**
 * The claims of `units` of a pick: its variant's, then its options' in the order given (comandes's lineStockClaims).
 * Only variants and options with a stock item, or a count comandes sent, claim anything. An option sold out by hand
 * claims nothing here: priceLine and checkAdd refuse it on their own.
 */
export function pickClaims(entry: StockEntry, pick: StockPick, units: number): StockClaim[] {
  const claims: StockClaim[] = [];
  const variant = entry.variants.find((candidate) => candidate.id === pick.variantId);
  if (variant !== undefined) {
    const claim = claimOf(entry, { kind: 'variant', variantId: variant.id }, variant, variant.soldOut === true, units);
    if (claim !== null) claims.push(claim);
  }
  const options = new Map(entry.optionGroups.flatMap((group) => group.options.map((option) => [option.id, option] as const)));
  for (const optionId of pick.optionIds) {
    const option = options.get(optionId);
    if (option === undefined) continue;
    const byStock = option.soldOut && option.soldOutCause === 'stock';
    const claim = claimOf(entry, { kind: 'option', optionId }, option, byStock, units);
    if (claim !== null) claims.push(claim);
  }
  return claims;
}

/** The claims of every line, in order (a line whose entry isn't on the menu claims nothing). */
export function linesClaims(entryOf: EntryLookup, lines: readonly StockLine[]): StockClaim[] {
  return lines.flatMap((line) => {
    const entry = entryOf(line.menuEntryId);
    return entry === null || entry === undefined ? [] : pickClaims(entry, line, line.quantity);
  });
}

/**
 * The most units of a claim's item it can tell are left. «Queden 2» of something that takes 3 units each means 6 to 8
 * units: count the most, and let comandes refuse the rest. Infinity while comandes doesn't say.
 */
function itemBound(claim: StockClaim): number {
  return claim.left === null ? Number.POSITIVE_INFINITY : claim.left * claim.perUnit + claim.perUnit - 1;
}

/** Per stock key, the fewest units any of the claims says are left. */
function bounds(claims: readonly StockClaim[]): Map<string, number> {
  const known = new Map<string, number>();
  for (const claim of claims) known.set(claim.key, Math.min(known.get(claim.key) ?? Number.POSITIVE_INFINITY, itemBound(claim)));
  return known;
}

/** Units of each stock key the lines take. */
export function stockUse(entryOf: EntryLookup, lines: readonly StockLine[]): Map<string, number> {
  const used = new Map<string, number>();
  for (const claim of linesClaims(entryOf, lines)) used.set(claim.key, (used.get(claim.key) ?? 0) + claim.perUnit * claim.units);
  return used;
}

/**
 * How many more units of a pick its stock allows, beyond what `used` (the cart's other lines) already takes from the
 * same items: with «Queden 3» Nestea and a Refresc · Nestea in the cart, 2 more Combinats with Nestea. Infinity while
 * nothing is known; 0 for a sold-out variant or option.
 */
export function stockRoom(entry: StockEntry, pick: StockPick, used: StockUse): number {
  const mine = pickClaims(entry, pick, 1);
  const known = bounds(mine);
  let room = Number.POSITIVE_INFINITY;
  for (const [key, bound] of known) {
    if (bound === Number.POSITIVE_INFINITY) continue;
    const perUnit = mine.filter((claim) => claim.key === key).reduce((sum, claim) => sum + claim.perUnit, 0);
    room = Math.min(room, Math.floor(Math.max(0, bound - (used.get(key) ?? 0)) / perUnit));
  }
  return room;
}

/** Why some lines can't all be had: comandes's problem for the first claim that doesn't fit. */
export type StockShortage =
  | {
      readonly code: 'soldOut';
      readonly menuEntryId: string;
      readonly variantId: string;
      readonly stockItemId?: string;
      readonly remaining: number;
      readonly requested: number;
    }
  | {
      readonly code: 'optionSoldOut';
      readonly menuEntryId: string;
      readonly optionId: string;
      readonly stockItemId?: string;
      readonly remaining: number;
      readonly requested: number;
    };

function shortage(claim: StockClaim, left: number): StockShortage {
  const remaining = Math.max(0, Math.floor(left / claim.perUnit));
  const item = claim.stockItemId === null ? {} : { stockItemId: claim.stockItemId };
  return claim.source.kind === 'variant'
    ? { code: 'soldOut', menuEntryId: claim.menuEntryId, variantId: claim.source.variantId, ...item, remaining, requested: claim.units }
    : { code: 'optionSoldOut', menuEntryId: claim.menuEntryId, optionId: claim.source.optionId, ...item, remaining, requested: claim.units };
}

/**
 * Takes the lines' claims from what's known to be left, in order, as comandes's reserveStockItems does: null when they
 * all fit, else the first claim that doesn't (with 1 Nestea left, a Refresc · Nestea and then a Combinat with Nestea
 * fail on the Combinat, with 0 left).
 */
export function stockShortage(entryOf: EntryLookup, lines: readonly StockLine[]): StockShortage | null {
  return lineShortages(entryOf, lines).find((short) => short !== null) ?? null;
}

/**
 * Each line's shortage (null: it fits), taking the claims in order as stockShortage does, what's left known from every
 * line's variants and options: a line that doesn't fit takes nothing, so the lines after it get what's left (a cart
 * flags each line it can't have, with how many still fit there).
 */
export function lineShortages(entryOf: EntryLookup, lines: readonly StockLine[]): (StockShortage | null)[] {
  const perLine = lines.map((line) => {
    const entry = entryOf(line.menuEntryId);
    return entry === null || entry === undefined ? [] : pickClaims(entry, line, line.quantity);
  });
  const left = bounds(perLine.flat());
  return perLine.map((claims) => {
    const after = new Map(left);
    for (const claim of claims) {
      const available = after.get(claim.key) ?? Number.POSITIVE_INFINITY;
      const needed = claim.perUnit * claim.units;
      if (needed > available) return shortage(claim, available);
      after.set(claim.key, available - needed);
    }
    for (const [key, value] of after) left.set(key, value);
    return null;
  });
}

/**
 * Whether an entry still has a whole pick on sale: a variant that isn't sold out, and enough options on sale in every
 * group to meet its minimum (comandes's hasPickOnSale). When none is left, it reads «Esgotat» like a sold-out entry.
 */
export function hasPickOnSale(entry: Pick<MenuEntry, 'variants' | 'optionGroups'>): boolean {
  if (!entry.variants.some((variant) => variant.soldOut !== true)) return false;
  return entry.optionGroups.every((group) => group.options.filter((option) => !option.soldOut).length >= group.min);
}

/**
 * «Queden N» for an entry as a whole: a limited entry's count, or its only variant's once few are left (comandes's
 * customer app's entryLeft). Null otherwise.
 */
export function entryLeft(entry: Pick<MenuEntry, 'availability' | 'variants'>): number | null {
  const counts = [
    entry.availability.kind === 'limited' ? entry.availability.remaining : undefined,
    entry.variants.length === 1 ? entry.variants[0]?.remaining : undefined,
  ].filter((count): count is number => count !== undefined && count > 0);
  return counts.length === 0 ? null : Math.min(...counts);
}
