// The mock's shared stock items and quick picks, as comandes d31d68b keeps them (@comandes/domain › stock-items.ts and
// suggestions.ts): a variant or an option may take from a stock item, whichever entry sells it (the Nestea cans are a
// Refresc's variant and a Combinat's mixer). The menu is stored with the links only; as it's read, each linked
// variant and option shows `soldOut` and, at 5 or fewer left, `remaining`, and an entry whose pick takes two or more
// choices gets its quick picks. An order takes its claims all or nothing, in its lines' order, and keeps what it took
// to give back when it's cancelled or expires. Pure.
import { resolveIllustration, wholePick, type MenuEntry, type MenuSuggestion, type OrderLineInput } from '../../packages/comandes/index.ts';
import type { MockStockItem } from './seed.ts';

/** comandes's LOW_STOCK_THRESHOLD: from this many left down, `remaining` is sent («Queden N»). */
export const LOW_STOCK_THRESHOLD = 5;
/** comandes's MAX_SUGGESTIONS. */
export const MAX_SUGGESTIONS = 4;

export type ItemLookup = (stockItemId: string) => MockStockItem | undefined;

/** Units of one stock item: what an order took, or what goes back. */
export interface ItemQuantity {
  readonly stockItemId: string;
  readonly quantity: number;
}

/** How many more of a variant or option its link allows (undefined: no link, or the item isn't counted). */
function unitsLeft(link: { readonly stockItemId: string; readonly quantity: number } | undefined, itemOf: ItemLookup): number | undefined {
  if (link === undefined) return undefined;
  const remaining = itemOf(link.stockItemId)?.remaining;
  return remaining === undefined ? undefined : Math.floor(remaining / link.quantity);
}

/** «Ron + Coca-Cola»: a pick's names, for a quick pick with no named combination. */
function pickLabel(entry: MenuEntry, pick: { readonly variantId?: string; readonly optionIds: readonly string[] }): string {
  const picked = new Set(pick.optionIds);
  const variant = entry.variants.length > 1 ? entry.variants.find((candidate) => candidate.id === pick.variantId)?.name : undefined;
  const options = entry.optionGroups.flatMap((group) => group.options.filter((option) => picked.has(option.id)).map((option) => option.name));
  return [...(variant === undefined ? [] : [variant]), ...options].join(' + ');
}

/**
 * The quick picks of an entry as shown: its catalog combinations that make a whole pick on sale, in their order, at
 * most 4 (comandes's suggestCombinations without the night's counts, which the mock doesn't rank by).
 */
function suggestionsOf(entry: MenuEntry): MenuSuggestion[] {
  const result: MenuSuggestion[] = [];
  const seen = new Set<string>();
  for (const combination of entry.combinations) {
    const pick = wholePick(entry, combination);
    if (pick === undefined || result.length >= MAX_SUGGESTIONS) continue;
    const key = `${pick.variantId ?? ''}|${pick.optionIds.toSorted().join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const variantId = pick.variantId ?? entry.variants[0]?.id;
    const shown = resolveIllustration(entry, { ...(variantId === undefined ? {} : { variantId }), optionIds: pick.optionIds });
    // The combination's line name, in the singular («Gintònic»), else the picks' names (comandes 6aebd48).
    const name = combination.lineName?.one.trim();
    result.push({
      ...pick,
      optionIds: [...pick.optionIds],
      label: name === undefined || name === '' ? pickLabel(entry, pick) : name,
      ...(shown.level === 'placeholder' ? {} : { illustration: shown.illustration }),
    });
  }
  return result;
}

/** A stored entry as the menu shows it: each linked variant's and option's stock, and its quick picks. */
export function shownEntry(entry: MenuEntry, itemOf: ItemLookup): MenuEntry {
  const variants = entry.variants.map(({ soldOut: _soldOut, remaining: _remaining, ...variant }) => {
    const left = unitsLeft(variant.stockLink, itemOf);
    if (left === undefined) return variant;
    return { ...variant, soldOut: left === 0, ...(left <= LOW_STOCK_THRESHOLD ? { remaining: left } : {}) };
  });
  const optionGroups = entry.optionGroups.map((group) => ({
    ...group,
    options: group.options.map(({ soldOutCause: _cause, remaining: _remaining, ...option }) => {
      // Stored, `soldOut` is the manual mark; shown, it's that or the stock running out.
      const manual = option.soldOut;
      const left = unitsLeft(option.stockLink, itemOf);
      const stockOut = left === 0;
      return {
        ...option,
        soldOut: manual || stockOut,
        ...(manual ? { soldOutCause: 'manual' as const } : stockOut ? { soldOutCause: 'stock' as const } : {}),
        ...(left !== undefined && left <= LOW_STOCK_THRESHOLD ? { remaining: left } : {}),
      };
    }),
  }));
  const { suggestions: _suggestions, ...rest } = entry;
  const shown: MenuEntry = { ...rest, variants, optionGroups };
  const suggestions = suggestionsOf(shown);
  return suggestions.length === 0 ? shown : { ...shown, suggestions };
}

/** Why an order's stock items can't all be taken: comandes's problem for the first claim that doesn't fit. */
export type ItemShortage =
  | { readonly code: 'soldOut'; readonly menuEntryId: string; readonly variantId: string; readonly stockItemId: string; readonly remaining: number; readonly requested: number }
  | { readonly code: 'optionSoldOut'; readonly menuEntryId: string; readonly optionId: string; readonly stockItemId: string; readonly remaining: number; readonly requested: number };

/**
 * Takes an order's claims from the counted items, all or nothing, in the lines' order (each line's variant, then its
 * options in the order picked; comandes's reserveStockItems): the units each item gives, or the first that doesn't fit.
 * Items with no count limit nothing.
 */
export function reserveItems(
  entryOf: (menuEntryId: string) => MenuEntry | undefined,
  itemOf: ItemLookup,
  lines: readonly OrderLineInput[],
): { readonly ok: true; readonly taken: readonly ItemQuantity[] } | { readonly ok: false; readonly shortage: ItemShortage } {
  const left = new Map<string, number>();
  for (const line of lines) {
    const entry = entryOf(line.menuEntryId);
    if (entry === undefined) continue;
    const variant = entry.variants.find((candidate) => candidate.id === line.variantId);
    const options = new Map(entry.optionGroups.flatMap((group) => group.options.map((option) => [option.id, option] as const)));
    const claims = [
      ...(variant?.stockLink === undefined ? [] : [{ source: { kind: 'variant', id: variant.id } as const, link: variant.stockLink }]),
      ...line.optionIds.flatMap((optionId) => {
        const link = options.get(optionId)?.stockLink;
        return link === undefined ? [] : [{ source: { kind: 'option', id: optionId } as const, link }];
      }),
    ];
    for (const { source, link } of claims) {
      const remaining = left.get(link.stockItemId) ?? itemOf(link.stockItemId)?.remaining;
      if (remaining === undefined) continue;
      const needed = link.quantity * line.quantity;
      if (needed > remaining) {
        const fits = { stockItemId: link.stockItemId, remaining: Math.floor(remaining / link.quantity), requested: line.quantity };
        return {
          ok: false,
          shortage:
            source.kind === 'variant'
              ? { code: 'soldOut', menuEntryId: entry.id, variantId: source.id, ...fits }
              : { code: 'optionSoldOut', menuEntryId: entry.id, optionId: source.id, ...fits },
        };
      }
      left.set(link.stockItemId, remaining - needed);
    }
  }
  const taken = [...left].map(([stockItemId, after]) => ({ stockItemId, quantity: (itemOf(stockItemId)?.remaining ?? after) - after }));
  return { ok: true, taken: taken.filter((item) => item.quantity > 0) };
}
