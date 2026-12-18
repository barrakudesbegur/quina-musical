// The cart («cistella», UX.md § 4.5, § 6): what the player means to order, kept on the phone per comandes event. Its
// changes are local and instant (optimistic by nature: nothing waits for a server). The menu changes under it (the
// public stream), so a cart is always shown reconciled with the menu as it is now: each line priced and checked with
// comandes's own rules (priceLine, priceCart), a price change shown beside the price the player saw, and a line that
// can't be ordered (sold out, off sale, gone, past the stock: the entry's own, or a stock item it shares with other
// entries, such as the Nestea cans) flagged with its reason and kept out of the total, never dropped by itself. A
// card's price carries a label (comandes ADR 0013: «Des de la Quina 3»), set with its price by quina's cloud each round;
// a card left in the cart while a Quina is played carries on to the next one, with its new label and lower price shown
// on its line (`relabel`) until the player orders. Each line reads by its line name (ADR 0011). Pure.
import {
  LIMITS,
  checkAdd,
  priceCart,
  priceLine,
  lineShortages,
  stockUse,
  type Illustration,
  type LineName,
  type Menu,
  type MenuEntry,
  type OrderLineInput,
  type PricingProblem,
  type ResolvedIllustration,
  type SelectionIssue,
  type StockShortage,
} from '../../../../packages/comandes/index.ts';

/** One line of the cart: a menu entry with its picks. */
export interface CartLine {
  /** The line's own id (the phone's: a product page edits a line by it). */
  readonly id: string;
  readonly menuEntryId: string;
  readonly variantId: string;
  /** The options picked, sorted (so two lines with the same picks are one). */
  readonly optionIds: readonly string[];
  readonly quantity: number;
  /** For the bar, trimmed; null without one. */
  readonly note: string | null;
  /** The unit price the player last saw for it (when added, or since acknowledged): a change from it shows. */
  readonly seenUnitCents: number;
  /**
   * The entry's price label the player last saw (comandes ADR 0013; null: none), as `seenUnitCents`. Absent on a line
   * kept before labels: whatever the entry says now counts as seen.
   */
  readonly seenPriceLabel?: string | null;
}

/** What a product page (or «+» on a row, or «Repeteix») puts in the cart. */
export interface CartPick {
  readonly menuEntryId: string;
  readonly variantId: string;
  readonly optionIds: readonly string[];
  readonly note?: string | null;
}

/** Why a line can't be ordered as it is (its fix is the screen's: «Treu-ho», «Deixa'n 2», «Canvia»). */
export type LineIssue =
  /** No longer on the menu (removed, or hidden from customers). */
  | { readonly kind: 'gone' }
  /** «Esgotat». */
  | { readonly kind: 'soldOut' }
  /** Its variant's stock item ran out (Refresc · Nestea): «Canvia» to another. */
  | { readonly kind: 'variantSoldOut'; readonly variantId: string }
  /**
   * A stock item it shares with other entries (the Nestea cans) can't cover it after the lines above it: what comandes
   * would answer, with how many of its variant or option still fit («Deixa'n 2»), or none («Canvia»).
   */
  | { readonly kind: 'stockShort'; readonly source: StockShortage }
  /** Off sale now (a card entry «Durant la quina», D403), with comandes's reason if it gave one. */
  | { readonly kind: 'unavailable'; readonly reason: string | null }
  /** Limited stock: the cart's lines of this entry ask for more than `remaining`. */
  | { readonly kind: 'tooMany'; readonly remaining: number }
  /** A picked option is sold out. */
  | { readonly kind: 'optionSoldOut'; readonly optionId: string }
  /** The menu's choices changed under the line (an option gone, a group's rule): «Canvia». */
  | { readonly kind: 'invalid'; readonly issue: SelectionIssue };

export interface CartLineView {
  readonly line: CartLine;
  /** The entry as the menu has it now; null when it's gone (or no menu has loaded yet). */
  readonly entry: MenuEntry | null;
  /** Its unit price now, when it can be priced. */
  readonly unitCents: number | null;
  /** In the total: its quantity at today's price; 0 while it has an issue. */
  readonly totalCents: number;
  /** The unit price the player saw, while today's differs (shown struck through beside the new one). */
  readonly previousUnitCents: number | null;
  /** The sticker its picks show (comandes's most specific match). */
  readonly illustration: ResolvedIllustration<Illustration> | null;
  readonly issue: LineIssue | null;
  /** A card entry («Cartró normal», «Cartró especial»): its own words when it can't be ordered (D403). */
  readonly card: boolean;
  /** What one of its pick is called (comandes's `resolveLineName`), when it can be priced: «Estrella», «Gintònic». */
  readonly lineName: LineName | null;
  /** The picks the name doesn't say, in the menu's order («Fanta Taronja»). */
  readonly otherPicks: readonly string[];
  /** The entry's price label now (ADR 0013: «Des de la Quina 3»), shown after the name; null without one. */
  readonly priceLabel: string | null;
  /**
   * The label changed since the player saw it, and the line can be ordered: a card carried on past a Quina («El teu
   * cartró ara és des de la Quina 4, i costa menys.»). `from` is what they saw, `to` the label now; `price` how the unit
   * price moved with it. Null otherwise (and while it can't be ordered: «Ara no es ven» during the Quina).
   */
  readonly relabel: { readonly from: string | null; readonly to: string | null; readonly price: 'lower' | 'same' | 'higher' } | null;
}

export interface CartView {
  readonly lines: readonly CartLineView[];
  /** Units in the cart, every line: the corner's count and the cart bar's. */
  readonly count: number;
  /** The orderable lines' total (what `expectedTotalCents` sends). */
  readonly totalCents: number;
  /** Something to order and nothing in the way: comandes's own priceCart agrees. */
  readonly orderable: boolean;
  /** A line shows a price that changed since the player saw it. */
  readonly priceChanged: boolean;
  /** A card line can't be ordered («Treu el cartró per demanar»). */
  readonly cardIssue: boolean;
  /** The lines as comandes takes them. */
  readonly order: readonly OrderLineInput[];
}

export const EMPTY_CART_VIEW: CartView = Object.freeze({
  lines: [],
  count: 0,
  totalCents: 0,
  orderable: false,
  priceChanged: false,
  cardIssue: false,
  order: [],
});

/** A note as kept: trimmed, at most comandes's limit, null when empty. */
export function cleanNote(note: string | null | undefined): string | null {
  const trimmed = (note ?? '').replace(/\s+/gu, ' ').trim().slice(0, LIMITS.note);
  return trimmed === '' ? null : trimmed;
}

const sameOptions = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, i) => id === b[i]);
const sortedIds = (ids: readonly string[]): string[] => [...new Set(ids)].toSorted();

/** The line `pick` would merge into: same entry, variant, options and note. */
export function sameLine(line: CartLine, pick: CartPick): boolean {
  return (
    line.menuEntryId === pick.menuEntryId &&
    line.variantId === pick.variantId &&
    sameOptions(line.optionIds, sortedIds(pick.optionIds)) &&
    line.note === cleanNote(pick.note)
  );
}

/** Units of an entry already in the cart (all its lines), `except` one line (the one being edited). */
export function unitsOf(cart: readonly CartLine[], menuEntryId: string, except: string | null = null): number {
  return cart.reduce((sum, line) => (line.menuEntryId === menuEntryId && line.id !== except ? sum + line.quantity : sum), 0);
}

export type CartChange =
  | { readonly ok: true; readonly cart: readonly CartLine[]; readonly lineId: string; readonly quantity: number }
  /** Why it can't go in: comandes's checkAdd says no, or nothing more fits. */
  /** `invalid`: a required choice is missing, or a pick isn't the entry's. */
  | {
      readonly ok: false;
      readonly reason: 'soldOut' | 'unavailable' | 'noneLeft' | 'variantSoldOut' | 'optionSoldOut' | 'unknown' | 'full' | 'invalid';
    };

/** The menu's entries by id (the store's `entry`): the other lines' entries, for the stock they share. */
export type EntryLookup = (menuEntryId: string) => MenuEntry | null;

function blocked(entry: MenuEntry, pick: { readonly variantId: string; readonly optionIds: readonly string[] }, others: readonly CartLine[], entryOf: EntryLookup): CartChange | number {
  const check = checkAdd(entry, { variantId: pick.variantId, optionIds: pick.optionIds, inCart: unitsOf(others, entry.id), stockUsed: stockUse(entryOf, others) });
  if (check.ok) return check.maxQuantity;
  return { ok: false, reason: check.block.kind };
}

/**
 * Add `quantity` of a pick at its unit price now (`unitCents`, what the player sees): into the same line when there is
 * one, else a new line `newId`. The quantity is capped by the stock left (the entry's, and its stock items' beyond
 * what the cart's lines already take) and comandes's per-line limit.
 */
export function addToCart(
  cart: readonly CartLine[],
  entry: MenuEntry,
  pick: CartPick,
  quantity: number,
  unitCents: number,
  newId: string,
  entryOf: EntryLookup,
): CartChange {
  const optionIds = sortedIds(pick.optionIds);
  const existing = cart.find((line) => sameLine(line, pick));
  const room = blocked(entry, { variantId: pick.variantId, optionIds }, cart, entryOf);
  if (typeof room !== 'number') return room;
  const wanted = Math.max(1, Math.floor(quantity));
  if (existing === undefined) {
    const line: CartLine = {
      id: newId,
      menuEntryId: entry.id,
      variantId: pick.variantId,
      optionIds,
      quantity: Math.min(wanted, room),
      note: cleanNote(pick.note),
      seenUnitCents: unitCents,
      seenPriceLabel: entry.priceLabel ?? null,
    };
    return { ok: true, cart: [...cart, line], lineId: line.id, quantity: line.quantity };
  }
  const next = Math.min(existing.quantity + Math.min(wanted, room), LIMITS.lineQuantity);
  if (next === existing.quantity) return { ok: false, reason: 'full' };
  return {
    ok: true,
    cart: cart.map((line) => (line.id === existing.id ? { ...line, quantity: next, seenUnitCents: unitCents, seenPriceLabel: entry.priceLabel ?? null } : line)),
    lineId: existing.id,
    quantity: next,
  };
}

/**
 * A line's new quantity (a stepper): 0 or less removes it; more is capped by the stock left beyond the cart's other
 * lines and the per-line limit (a + past it is refused: `full`). Without the entry (gone from the menu) it can only go
 * down.
 */
export function setLineQuantity(cart: readonly CartLine[], lineId: string, quantity: number, entry: MenuEntry | null, entryOf: EntryLookup): CartChange {
  const line = cart.find((candidate) => candidate.id === lineId);
  if (line === undefined) return { ok: false, reason: 'unknown' };
  const wanted = Math.floor(quantity);
  if (wanted <= 0) return { ok: true, cart: cart.filter((candidate) => candidate.id !== lineId), lineId, quantity: 0 };
  if (wanted <= line.quantity) {
    return { ok: true, cart: cart.map((c) => (c.id === lineId ? { ...c, quantity: wanted } : c)), lineId, quantity: wanted };
  }
  if (entry === null) return { ok: false, reason: 'unavailable' };
  const room = blocked(entry, line, cart.filter((other) => other.id !== lineId), entryOf);
  if (typeof room !== 'number') return room;
  const next = Math.min(wanted, room, LIMITS.lineQuantity);
  if (next <= line.quantity) return { ok: false, reason: 'full' };
  return { ok: true, cart: cart.map((c) => (c.id === lineId ? { ...c, quantity: next } : c)), lineId, quantity: next };
}

/** A line edited on the product page («Desa»): its picks, note and quantity replaced, merged with an identical line. */
export function replaceLine(
  cart: readonly CartLine[],
  lineId: string,
  entry: MenuEntry,
  pick: CartPick,
  quantity: number,
  unitCents: number,
  entryOf: EntryLookup,
): CartChange {
  const index = cart.findIndex((line) => line.id === lineId);
  if (index < 0) return { ok: false, reason: 'unknown' };
  const others = cart.filter((line) => line.id !== lineId);
  const room = blocked(entry, { variantId: pick.variantId, optionIds: sortedIds(pick.optionIds) }, others, entryOf);
  if (typeof room !== 'number') return room;
  const twin = others.find((line) => sameLine(line, pick));
  const wanted = Math.min(Math.max(1, Math.floor(quantity)), room, LIMITS.lineQuantity);
  if (twin !== undefined) {
    const merged = Math.min(twin.quantity + wanted, LIMITS.lineQuantity);
    return {
      ok: true,
      cart: others.map((line) => (line.id === twin.id ? { ...line, quantity: merged, seenUnitCents: unitCents, seenPriceLabel: entry.priceLabel ?? null } : line)),
      lineId: twin.id,
      quantity: merged,
    };
  }
  const edited: CartLine = {
    id: lineId,
    menuEntryId: entry.id,
    variantId: pick.variantId,
    optionIds: sortedIds(pick.optionIds),
    quantity: wanted,
    note: cleanNote(pick.note),
    seenUnitCents: unitCents,
    seenPriceLabel: entry.priceLabel ?? null,
  };
  return { ok: true, cart: cart.map((line) => (line.id === lineId ? edited : line)), lineId, quantity: wanted };
}

/**
 * A line's stepper top: its quantity plus what more the stock allows beyond the other lines (the entry's own count,
 * and its stock items'), at most comandes's per-line limit; just its quantity when nothing more can go in.
 */
export function lineMax(cart: readonly CartLine[], view: Pick<CartLineView, 'line' | 'entry'>, entryOf: EntryLookup): number {
  const { line, entry } = view;
  if (entry === null) return line.quantity;
  const room = blocked(entry, line, cart.filter((other) => other.id !== line.id), entryOf);
  return typeof room === 'number' ? Math.max(line.quantity, Math.min(room, LIMITS.lineQuantity)) : line.quantity;
}

/**
 * A line as comandes takes it. `entry`: the entry as the line shows it, whose price label goes as `expectedPriceLabel`
 * (ADR 0013: null for none), so comandes refuses the order with `priceChanged` if the label changed since; without it
 * the label isn't checked.
 */
export function orderLine(line: CartLine, entry?: Pick<MenuEntry, 'priceLabel'> | null): OrderLineInput {
  return {
    kind: 'menuEntry',
    menuEntryId: line.menuEntryId,
    variantId: line.variantId,
    optionIds: [...line.optionIds],
    quantity: line.quantity,
    ...(line.note === null ? {} : { note: line.note }),
    ...(entry === undefined || entry === null ? {} : { expectedPriceLabel: entry.priceLabel ?? null }),
  };
}

/** The lines as comandes takes them. */
export function orderLines(cart: readonly CartLine[]): OrderLineInput[] {
  return cart.map((line) => orderLine(line));
}

function issueOf(problem: PricingProblem): LineIssue {
  switch (problem.code) {
    case 'invalidSelection':
      return { kind: 'invalid', issue: problem.issue };
    case 'unavailable':
      return { kind: 'unavailable', reason: problem.reason ?? null };
    case 'soldOut':
      if (problem.variantId !== undefined) return { kind: 'variantSoldOut', variantId: problem.variantId };
      return problem.remaining > 0 ? { kind: 'tooMany', remaining: problem.remaining } : { kind: 'soldOut' };
    case 'optionSoldOut':
      return { kind: 'optionSoldOut', optionId: problem.optionId };
    case 'priceChanged':
      // priceLine never says it (it's the cart's total against the one shown): a line can't carry it.
      return { kind: 'invalid', issue: 'badQuantity' };
    default:
      return problem satisfies never;
  }
}

/**
 * The cart against the menu now. `cardEntryIds`: the card entries (ordering-config's `cardEntries`), whose lines get
 * their own words. Without a menu yet, nothing is priced (every line shows, none is orderable).
 */
export function reconcileCart(cart: readonly CartLine[], menu: Menu | null, cardEntryIds: readonly string[]): CartView {
  if (cart.length === 0) return EMPTY_CART_VIEW;
  const entries = new Map((menu?.entries ?? []).map((entry) => [entry.id, entry]));
  const lines: CartLineView[] = [];
  for (const line of cart) {
    const entry = entries.get(line.menuEntryId) ?? null;
    const card = cardEntryIds.includes(line.menuEntryId);
    const unnamed = { lineName: null, otherPicks: [], priceLabel: entry?.priceLabel ?? null, relabel: null } as const;
    if (entry === null) {
      lines.push({ line, entry, unitCents: null, totalCents: 0, previousUnitCents: null, illustration: null, issue: menu === null ? null : { kind: 'gone' }, card, ...unnamed });
      continue;
    }
    const priced = priceLine(entry, orderLine(line), 0);
    if (!priced.ok) {
      lines.push({ line, entry, unitCents: null, totalCents: 0, previousUnitCents: null, illustration: null, issue: issueOf(priced.problem), card, ...unnamed });
      continue;
    }
    const { unitPriceCents, totalCents, illustration, lineName, otherPicks } = priced.value;
    const priceLabel = entry.priceLabel ?? null;
    const relabelled = line.seenPriceLabel !== undefined && line.seenPriceLabel !== priceLabel;
    lines.push({
      line,
      entry,
      unitCents: unitPriceCents,
      totalCents,
      previousUnitCents: unitPriceCents === line.seenUnitCents ? null : line.seenUnitCents,
      illustration,
      issue: null,
      card,
      lineName,
      otherPicks,
      priceLabel,
      relabel: relabelled
        ? {
            from: line.seenPriceLabel ?? null,
            to: priceLabel,
            price: unitPriceCents < line.seenUnitCents ? 'lower' : unitPriceCents > line.seenUnitCents ? 'higher' : 'same',
          }
        : null,
    });
  }
  // The stock of a limited entry counts across its lines (comandes's priceCart, per entry).
  const byEntry = new Map<string, CartLineView[]>();
  for (const view of lines) byEntry.set(view.line.menuEntryId, [...(byEntry.get(view.line.menuEntryId) ?? []), view]);
  for (const [menuEntryId, views] of byEntry) {
    if (views.some((view) => view.issue !== null)) continue;
    const check = priceCart((id) => entries.get(id), orderLines(views.map((view) => view.line)));
    if (check.ok || check.problem.code !== 'soldOut') continue;
    const issue = issueOf(check.problem);
    for (const [i, view] of lines.entries()) {
      if (view.line.menuEntryId === menuEntryId) lines[i] = { ...view, totalCents: 0, issue, relabel: null };
    }
  }
  // Then the stock items lines share across entries (the Nestea cans), in the cart's order, as comandes takes them:
  // each line they can't cover is flagged with how many still fit there, and the lines after it get what's left.
  const fine = lines.flatMap((view, i) => (view.issue === null && view.entry !== null ? [{ view, i }] : []));
  const shortages = lineShortages((id) => entries.get(id), fine.map(({ view }) => view.line));
  for (const [k, { view, i }] of fine.entries()) {
    const short = shortages[k];
    if (short !== undefined && short !== null) lines[i] = { ...view, totalCents: 0, issue: { kind: 'stockShort', source: short }, relabel: null };
  }
  // Each line sends the label it shows, so a label that changed since (at the same price) is refused, not sold.
  const order = lines.map((view) => orderLine(view.line, view.entry));
  const totalCents = lines.reduce((sum, view) => sum + view.totalCents, 0);
  const clean = lines.every((view) => view.issue === null && view.entry !== null);
  const orderable = clean && priceCart((id) => entries.get(id), order, totalCents).ok;
  return {
    lines,
    count: cart.reduce((sum, line) => sum + line.quantity, 0),
    totalCents,
    orderable,
    priceChanged: lines.some((view) => view.previousUnitCents !== null),
    cardIssue: lines.some((view) => view.card && view.issue !== null),
    order,
  };
}

/**
 * Every line's price and label as seen now («Han canviat els preus» and a card's «ara és des de la Quina 4» have been
 * shown, and the player ordered): the struck prices and the notes go.
 */
export function acknowledgePrices(cart: readonly CartLine[], view: CartView): readonly CartLine[] {
  const now = new Map(view.lines.map((line) => [line.line.id, line]));
  const next = cart.map((line) => {
    const shown = now.get(line.id);
    if (shown === undefined || shown.unitCents === null) return line;
    if (shown.unitCents === line.seenUnitCents && shown.priceLabel === line.seenPriceLabel) return line;
    return { ...line, seenUnitCents: shown.unitCents, seenPriceLabel: shown.priceLabel };
  });
  return next.some((line, i) => line !== cart[i]) ? next : cart;
}

/** A cart's identity for an order attempt: the same lines in the same order (a changed cart is a new attempt). */
export function cartFingerprint(cart: readonly CartLine[]): string {
  return JSON.stringify(orderLines(cart));
}

/** Whether a value read back from storage is a cart line (anything else is dropped as it's read). */
export function isCartLine(value: unknown): value is CartLine {
  if (typeof value !== 'object' || value === null) return false;
  const read = (key: keyof CartLine): unknown => Reflect.get(value, key);
  const [id, menuEntryId, variantId, optionIds, quantity, note, seenUnitCents, seenPriceLabel] = (
    ['id', 'menuEntryId', 'variantId', 'optionIds', 'quantity', 'note', 'seenUnitCents', 'seenPriceLabel'] as const
  ).map(read);
  return (
    typeof id === 'string' &&
    id !== '' &&
    typeof menuEntryId === 'string' &&
    menuEntryId !== '' &&
    typeof variantId === 'string' &&
    variantId !== '' &&
    Array.isArray(optionIds) &&
    optionIds.every((option) => typeof option === 'string') &&
    typeof quantity === 'number' &&
    Number.isInteger(quantity) &&
    quantity >= 1 &&
    quantity <= LIMITS.lineQuantity &&
    (note === null || (typeof note === 'string' && note.length <= LIMITS.note)) &&
    typeof seenUnitCents === 'number' &&
    Number.isInteger(seenUnitCents) &&
    (seenPriceLabel === undefined || seenPriceLabel === null || (typeof seenPriceLabel === 'string' && seenPriceLabel.length <= LIMITS.priceLabel))
  );
}

/**
 * The VAT in the orderable lines (prices include it), for «IVA inclòs, 0,23 €» (D632, comandes c10bae0): per rate on
 * that rate's total, the base rounded to the cent half away from zero, as comandes's own breakdown (`splitVat`), so it
 * matches the order's `money.vat`.
 */
export function vatIncludedCents(lines: readonly Pick<CartLineView, 'entry' | 'totalCents'>[]): number {
  const byRate = new Map<number, number>();
  for (const view of lines) if (view.entry !== null && view.totalCents > 0) byRate.set(view.entry.vatRate, (byRate.get(view.entry.vatRate) ?? 0) + view.totalCents);
  let vat = 0;
  for (const [rate, gross] of byRate) vat += gross - Math.round((gross * 10_000) / (10_000 + Math.round(rate * 100)));
  return vat;
}
