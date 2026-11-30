/**
 * Which illustration a menu entry shows for what's picked: comandes's rule (domain.md › Catalog), the same function
 * as @comandes/domain's `resolveIllustration` at the contract's commit, so every app picks the same one.
 */

/** The parts of a menu entry the rule looks at. Generic, so callers pass their own illustration type. */
export interface IllustratedEntry<I> {
  readonly illustration?: I;
  readonly variants: readonly { readonly id: string; readonly illustration?: I }[];
  readonly optionGroups: readonly {
    readonly options: readonly { readonly id: string; readonly illustration?: I }[];
  }[];
  readonly combinations: readonly {
    readonly variantId?: string;
    readonly optionIds: readonly string[];
    readonly illustration: I;
  }[];
}

/** What's picked on a product sheet, or in a cart line. */
export interface IllustrationPick {
  readonly variantId?: string;
  readonly optionIds: readonly string[];
}

export type ResolvedIllustration<I> =
  | { readonly level: 'combination' | 'option' | 'variant' | 'product'; readonly illustration: I }
  | { readonly level: 'placeholder' };

/**
 * The most specific match wins:
 * 1. a combination whose variant and options are all among the picks; the one matching the most picks wins, the
 *    first in the list on a tie (a combination naming nothing matches nothing);
 * 2. then an option picked, in the option groups' order (and each group's option order);
 * 3. then the variant;
 * 4. then the product;
 * 5. then the neutral placeholder, which the app draws itself.
 */
export function resolveIllustration<I>(entry: IllustratedEntry<I>, pick: IllustrationPick): ResolvedIllustration<I> {
  const picked = new Set(pick.optionIds);
  let best: { readonly illustration: I; readonly score: number } | undefined;
  for (const combination of entry.combinations) {
    const specific = combination.variantId !== undefined || combination.optionIds.length > 0;
    if (!specific) continue;
    if (combination.variantId !== undefined && combination.variantId !== pick.variantId) continue;
    if (!combination.optionIds.every((id) => picked.has(id))) continue;
    const score = combination.optionIds.length + (combination.variantId === undefined ? 0 : 1);
    if (best === undefined || score > best.score) best = { illustration: combination.illustration, score };
  }
  if (best !== undefined) return { level: 'combination', illustration: best.illustration };

  for (const group of entry.optionGroups) {
    for (const option of group.options) {
      if (picked.has(option.id) && option.illustration !== undefined) {
        return { level: 'option', illustration: option.illustration };
      }
    }
  }

  const variant = entry.variants.find((candidate) => candidate.id === pick.variantId);
  if (variant?.illustration !== undefined) return { level: 'variant', illustration: variant.illustration };
  if (entry.illustration !== undefined) return { level: 'product', illustration: entry.illustration };
  return { level: 'placeholder' };
}
