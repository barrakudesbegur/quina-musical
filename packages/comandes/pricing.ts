/**
 * Prices as the phone shows them, with comandes's own rules (@comandes/domain › pricing.ts, stock.ts and
 * stock-items.ts at the contract's commit, for the customer channel): a line's unit price (its variant's price plus its
 * options' changes), its checks in the server's order, and a cart's total with its stock (each entry's own count, then
 * the shared stock items, stock.ts). The phone sends the total as
 * `expectedTotalCents`, and comandes, which always computes the price itself, refuses the order with
 * `priceChanged` if it changed meanwhile, as it does a line whose `expectedPriceLabel` isn't its entry's price label now
 * (ADR 0013: `relabelledLines`). The problems are the problem+json bodies comandes would answer.
 */
import { resolveIllustration, type ResolvedIllustration } from './illustration.ts';
import { resolveLineName } from './line-name.ts';
import {
  LIMITS,
  type Illustration,
  type LineName,
  type MenuEntry,
  type OrderLineInput,
  type PriceChangedLine,
  type SelectionIssue,
} from './schemas.ts';
import { stockShortage } from './stock.ts';

/** Why a line or a cart can't be ordered as it is: the fields of comandes's problem for it. */
export type PricingProblem =
  | {
      readonly code: 'invalidSelection';
      readonly issue: SelectionIssue;
      readonly lineIndex?: number;
      readonly menuEntryId?: string;
      readonly optionGroupId?: string;
      readonly min?: number;
      readonly max?: number;
    }
  | { readonly code: 'unavailable'; readonly menuEntryId: string; readonly reason?: string }
  | {
      readonly code: 'soldOut';
      readonly menuEntryId: string;
      /** The variant's stock item ran out, not the entry's own count. */
      readonly variantId?: string;
      readonly stockItemId?: string;
      readonly remaining: number;
      readonly requested: number;
    }
  | {
      readonly code: 'optionSoldOut';
      readonly menuEntryId: string;
      readonly optionId: string;
      /** Its stock item ran short (not sold out by hand): how many more with it fit, of how many asked. */
      readonly stockItemId?: string;
      readonly remaining?: number;
      readonly requested?: number;
    }
  | {
      readonly code: 'priceChanged';
      readonly totalCents: number;
      readonly expectedTotalCents: number;
      /** The lines whose price label isn't the one they showed (ADR 0013), with their price and label now. */
      readonly lines?: readonly PriceChangedLine[];
    };

export type Priced<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: PricingProblem };

export interface PricedLine {
  readonly unitPriceCents: number;
  readonly totalCents: number;
  /** The illustration the line shows (and keeps, once ordered). */
  readonly illustration: ResolvedIllustration<Illustration>;
  /** What one of it is called (`resolveLineName`, ADR 0011), and the picks the name doesn't say: kept once ordered. */
  readonly lineName: LineName;
  readonly otherPicks: readonly string[];
  /** The entry's price label (ADR 0013), kept on the line once ordered. */
  readonly priceLabel?: string;
}

/** A product with a single variant doesn't show it. */
export function showsVariants(entry: Pick<MenuEntry, 'variants'>): boolean {
  return entry.variants.length > 1;
}

/** The lowest price an entry can be ordered at, for «des de 3,50 €»: its cheapest variant plus the cheapest required picks. */
export function fromPriceCents(entry: Pick<MenuEntry, 'variants' | 'optionGroups'>): number {
  let total = Math.min(...entry.variants.map((variant) => variant.priceCents));
  for (const group of entry.optionGroups) {
    const deltas = group.options.map((option) => option.priceDeltaCents).toSorted((a, b) => a - b);
    for (const delta of deltas.slice(0, group.min)) total += delta;
  }
  return total;
}

/**
 * One line against its entry, as comandes checks it (except stock, which is per cart): quantity, visibility,
 * availability, variant, options (known, each once, each group's min and max, not sold out), note, price.
 */
export function priceLine(entry: MenuEntry, line: OrderLineInput, lineIndex = 0): Priced<PricedLine> {
  const menuEntryId = entry.id;
  const selection = (
    issue: SelectionIssue,
    extra: { readonly optionGroupId?: string; readonly min?: number; readonly max?: number } = {},
  ): Priced<never> => ({ ok: false, problem: { code: 'invalidSelection', issue, lineIndex, menuEntryId, ...extra } });

  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > LIMITS.lineQuantity) {
    return selection('badQuantity', { min: 1, max: LIMITS.lineQuantity });
  }
  if (!entry.customerVisible) return { ok: false, problem: { code: 'unavailable', menuEntryId } };
  const { availability } = entry;
  switch (availability.kind) {
    case 'available':
    case 'limited':
      break;
    case 'unavailable':
      return {
        ok: false,
        problem: {
          code: 'unavailable',
          menuEntryId,
          ...(availability.reason === undefined ? {} : { reason: availability.reason }),
        },
      };
    case 'unknown':
      // A kind this client doesn't know: not on sale, as far as the phone can tell (never «Esgotat»).
      return { ok: false, problem: { code: 'unavailable', menuEntryId } };
    case 'soldOut':
      return { ok: false, problem: { code: 'soldOut', menuEntryId, remaining: 0, requested: line.quantity } };
    default:
      return availability satisfies never;
  }

  const variant = entry.variants.find((candidate) => candidate.id === line.variantId);
  if (variant === undefined) return selection('unknownVariant');
  // Its stock item ran out (Refresc · Nestea): the entry's other variants are still on sale.
  if (variant.soldOut === true) {
    const item = variant.stockLink === undefined ? {} : { stockItemId: variant.stockLink.stockItemId };
    return { ok: false, problem: { code: 'soldOut', menuEntryId, variantId: variant.id, ...item, remaining: 0, requested: line.quantity } };
  }

  const known = new Set(entry.optionGroups.flatMap((group) => group.options.map((option) => option.id)));
  const seen = new Set<string>();
  for (const optionId of line.optionIds) {
    if (!known.has(optionId)) return selection('unknownOption');
    if (seen.has(optionId)) return selection('duplicateOption');
    seen.add(optionId);
  }
  let unitPriceCents = variant.priceCents;
  for (const group of entry.optionGroups) {
    const inGroup = group.options.filter((option) => seen.has(option.id));
    const limits = { optionGroupId: group.id, min: group.min, ...(group.max === undefined ? {} : { max: group.max }) };
    if (inGroup.length < group.min) return selection('tooFewOptions', limits);
    if (group.max !== undefined && inGroup.length > group.max) return selection('tooManyOptions', limits);
    for (const option of inGroup) {
      if (option.soldOut) return { ok: false, problem: { code: 'optionSoldOut', menuEntryId, optionId: option.id } };
      unitPriceCents += option.priceDeltaCents;
    }
  }

  const note = line.note?.trim();
  if (note !== undefined && note !== '') {
    if (!entry.allowNotes) return selection('notesNotAllowed');
    if (note.length > LIMITS.note) return selection('noteTooLong', { max: LIMITS.note });
  }
  if (unitPriceCents < 0) return selection('negativePrice');

  // The picks in the menu's order, as comandes keeps them.
  const pick = { variantId: variant.id, optionIds: entry.optionGroups.flatMap((group) => group.options.filter((o) => seen.has(o.id)).map((o) => o.id)) };
  const illustration = resolveIllustration(entry, pick);
  const { lineName, otherPicks } = resolveLineName(entry, pick);
  return {
    ok: true,
    value: {
      unitPriceCents,
      totalCents: unitPriceCents * line.quantity,
      illustration,
      lineName,
      otherPicks,
      ...(entry.priceLabel === undefined ? {} : { priceLabel: entry.priceLabel }),
    },
  };
}

export interface PricedCart {
  readonly lines: readonly PricedLine[];
  readonly totalCents: number;
}

/**
 * A cart as comandes prices an order: each line's picks first, then the stock of each entry with its lines' quantities
 * added up, then the shared stock items as far as the phone knows them (stock.ts), then (when given) the total the
 * phone showed. `entryOf` reads the current menu.
 */
export function priceCart(
  entryOf: (menuEntryId: string) => MenuEntry | undefined,
  lines: readonly OrderLineInput[],
  expectedTotalCents?: number,
): Priced<PricedCart> {
  if (lines.length === 0 || lines.length > LIMITS.linesPerOrder) {
    return { ok: false, problem: { code: 'invalidSelection', issue: 'badQuantity', min: 1, max: LIMITS.linesPerOrder } };
  }
  const priced: PricedLine[] = [];
  const quantities = new Map<string, number>();
  for (const [lineIndex, line] of lines.entries()) {
    const entry = entryOf(line.menuEntryId);
    if (entry === undefined) return { ok: false, problem: { code: 'unavailable', menuEntryId: line.menuEntryId } };
    const result = priceLine(entry, line, lineIndex);
    if (!result.ok) return result;
    priced.push(result.value);
    quantities.set(entry.id, (quantities.get(entry.id) ?? 0) + line.quantity);
  }
  for (const [menuEntryId, requested] of quantities) {
    const availability = entryOf(menuEntryId)?.availability;
    if (availability?.kind === 'limited' && requested > availability.remaining) {
      return { ok: false, problem: { code: 'soldOut', menuEntryId, remaining: availability.remaining, requested } };
    }
  }
  const short = stockShortage(entryOf, lines);
  if (short !== null) return { ok: false, problem: short };
  const totalCents = priced.reduce((sum, line) => sum + line.totalCents, 0);
  const relabelled = relabelledLines(lines, priced);
  if ((expectedTotalCents !== undefined && expectedTotalCents !== totalCents) || relabelled.length > 0) {
    return {
      ok: false,
      problem: {
        code: 'priceChanged',
        totalCents,
        expectedTotalCents: expectedTotalCents ?? totalCents,
        ...(relabelled.length === 0 ? {} : { lines: relabelled }),
      },
    };
  }
  return { ok: true, value: { lines: priced, totalCents } };
}

/**
 * The lines whose price label isn't the one they showed (ADR 0013, comandes's `relabelledLines`): a card's label can
 * change while its price stays the same, so the total alone can't tell. Only lines that sent `expectedPriceLabel` are
 * checked (`null`: none shown).
 */
export function relabelledLines(
  inputs: readonly OrderLineInput[],
  priced: readonly Pick<PricedLine, 'unitPriceCents' | 'priceLabel'>[],
): readonly PriceChangedLine[] {
  const result: PriceChangedLine[] = [];
  for (const [lineIndex, input] of inputs.entries()) {
    const line = priced[lineIndex];
    if (input.expectedPriceLabel === undefined || line === undefined) continue;
    if ((input.expectedPriceLabel ?? undefined) === line.priceLabel) continue;
    result.push({
      lineIndex,
      menuEntryId: input.menuEntryId,
      unitPriceCents: line.unitPriceCents,
      ...(line.priceLabel === undefined ? {} : { priceLabel: line.priceLabel }),
    });
  }
  return result;
}
