// Line names (comandes ADR 0011): what one of a line is called, in singular and plural, so an order line reads in one
// go: «2 Estrelles», «Bikini de pernil», «Falta 1 Estrella». comandes keeps each line's name from placing (`lineName`,
// and `otherPicks`, the picks the name doesn't say); a line from a comandes before line names falls back to its
// product's name with no plural of its own (packages/comandes/line-name.ts `orderLineName`). The rules are comandes's
// own, mirrored in packages/comandes; this file is the phone's words around them: one line per order line, with the
// quiet part after the name (a card's price label, the picks the name doesn't say). Pure.
import { countedLineName, lineNameFor, orderLineName, type LineName } from '../../../../packages/comandes/index.ts';
import type { KnownLine } from './line-progress.ts';

export { countedLineName, lineNameFor, type LineName };

/** What a line is called: the wire's `lineName`, or its product's (a custom amount's description) with no plural. */
export function lineNameOf(line: KnownLine): LineName {
  return orderLineName(line).lineName;
}

/** The picks a line's name doesn't say («Fanta Taronja» for a Combinat de rom), in the menu's order. */
export function otherPicksOf(line: KnownLine): readonly string[] {
  return orderLineName(line).otherPicks;
}

/** A line's count and name, the way it reads: «Estrella», «2 Estrelles», «2 × Patates xips». */
export function countedNameOf(line: KnownLine, quantity: number = line.quantity): string {
  return countedLineName(quantity, lineNameOf(line));
}

/**
 * What follows a line's name, quiet, on the same line: a card's price label («Des de la Quina 3», ADR 0013), then the
 * picks the name doesn't say («Fanta Taronja»), joined by « · »; null when there's nothing to add.
 */
export function quietPartOf(line: KnownLine): string | null {
  const label = line.kind === 'menuEntry' ? line.priceLabel : undefined;
  const parts = [label, ...otherPicksOf(line)].filter((part): part is string => part !== undefined && part !== '');
  return parts.length === 0 ? null : parts.join(' · ');
}

/** «Cartró normal · Des de la Quina 3», «2 Estrelles», «Combinat de rom · Fanta Taronja»: a line in one go. */
export function oneLineOf(line: KnownLine, quantity: number = line.quantity): string {
  const quiet = quietPartOf(line);
  const name = countedNameOf(line, quantity);
  return quiet === null ? name : `${name} · ${quiet}`;
}

/** Lines with their names, gathered by name: the kinds of things they are, each with its units, in first-seen order. */
export function kindsOf(lines: readonly { readonly name: LineName; readonly quantity: number }[]): { readonly name: LineName; readonly units: number }[] {
  const kinds = new Map<string, { name: LineName; units: number }>();
  for (const { name, quantity } of lines) {
    const key = `${name.one}\u0000${name.other}`;
    const kind = kinds.get(key);
    if (kind === undefined) kinds.set(key, { name, units: quantity });
    else kind.units += quantity;
  }
  return [...kinds.values()];
}
