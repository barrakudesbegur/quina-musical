// Line names (comandes ADR 0011): what one of a line is called, in singular and plural, so a count reads in one go:
// «Falta 1 Estrella», «Falten 2 Estrelles». The two formatters mirror @comandes/domain's line-name.ts (`lineNameFor`,
// `countedLineName`), kept to the letter so the phone and comandes's apps write a count the same way.
//
// comandes is adding `lineName` to each order line (ADR 0011); it isn't on the wire yet, so `lineNameOf` falls back to
// a name with no plural of its own, `{ one: productName, other: productName }` («Falten 2 × Birra»). When the contract
// carries it (packages/comandes, `npm run comandes:sync`), `lineNameOf` returns the line's own `lineName` first: that
// one function is the only place to change. Pure.
import type { KnownLine } from './line-progress.ts';

/** A line's name in Catalan's two plural categories (CLDR `one` and `other`; counts of 1 to 99 use only these). */
export interface LineName {
  readonly one: string;
  readonly other: string;
}

/**
 * What a line is called. THE ONE PLACE the wire's `lineName` (comandes ADR 0011) replaces the fallback: until the
 * contract has it, a menu line is its product's name and a custom amount its description, with no plural of their own.
 */
export function lineNameOf(line: KnownLine): LineName {
  const name = line.kind === 'menuEntry' ? line.productName : line.description;
  return { one: name, other: name };
}

/** The name for a count: `one` for 1, `other` for any other count (comandes's `lineNameFor`). */
export function lineNameFor(quantity: number, name: LineName): string {
  return quantity === 1 ? name.one : name.other;
}

/**
 * A count and its name, the way a line reads: «Estrella», «2 Estrelles»; a name with no plural of its own (`other`
 * equal to `one`) gets a times sign: «2 × Patates xips» (comandes's `countedLineName`). One alone shows no number.
 */
export function countedLineName(quantity: number, name: LineName): string {
  if (quantity === 1) return name.one;
  return name.other === name.one ? `${String(quantity)} × ${name.one}` : `${String(quantity)} ${name.other}`;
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
