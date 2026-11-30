/**
 * Quick picks (comandes d31d68b: @comandes/domain › suggestions.ts, and its customer app's lib/suggestions.ts): up to
 * 4 whole picks an entry offers in one tap, best first, e.g. «Gintònic» for a Combinat. comandes works them out when
 * the menu is read; the phone drops any that stopped being on sale since (an option sold out on the stream), and says
 * which one is picked now. Pure.
 */
import type { MenuEntry, MenuSuggestion } from './schemas.ts';

/** What a pick selects. `variantId` only matters for an entry with several variants. */
export interface SuggestionPick {
  readonly variantId?: string;
  readonly optionIds: readonly string[];
}

type Structure = Pick<MenuEntry, 'variants' | 'optionGroups'>;

/**
 * A pick as comandes compares it: the variant only when the entry has several, the options in the groups' order.
 * Undefined unless it's a whole pick on sale now: the variant and every option on sale, every group's min and max
 * met, and at least two choices.
 */
export function wholePick(entry: Structure, pick: SuggestionPick): SuggestionPick | undefined {
  const severalVariants = entry.variants.length > 1;
  const variant = severalVariants ? entry.variants.find((candidate) => candidate.id === pick.variantId) : entry.variants[0];
  if ((severalVariants && variant === undefined) || variant?.soldOut === true) return undefined;
  const wanted = new Set(pick.optionIds);
  if (wanted.size !== pick.optionIds.length) return undefined;
  const optionIds: string[] = [];
  for (const group of entry.optionGroups) {
    let count = 0;
    for (const option of group.options) {
      if (!wanted.has(option.id)) continue;
      if (option.soldOut) return undefined;
      optionIds.push(option.id);
      count += 1;
    }
    if (count < group.min || (group.max !== undefined && count > group.max)) return undefined;
  }
  if (optionIds.length !== wanted.size) return undefined;
  if (optionIds.length + (severalVariants ? 1 : 0) < 2) return undefined;
  return severalVariants && pick.variantId !== undefined ? { variantId: pick.variantId, optionIds } : { optionIds };
}

/** A pick's key: equal for the same variant (when it matters) and the same options, in any order. */
export function pickKey(entry: Pick<Structure, 'variants'>, pick: SuggestionPick): string {
  const variant = entry.variants.length > 1 ? (pick.variantId ?? '') : '';
  return `${variant}|${pick.optionIds.toSorted().join(',')}`;
}

/** The entry's quick picks still whole and on sale now, in comandes's order. */
export function quickPicks(entry: Structure & Pick<MenuEntry, 'suggestions'>): MenuSuggestion[] {
  return (entry.suggestions ?? []).filter((suggestion) => wholePick(entry, suggestion) !== undefined);
}
