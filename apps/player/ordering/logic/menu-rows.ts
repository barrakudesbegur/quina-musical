// The Menú page as the phone draws it (UX.md § 4.3, § 3.11; D403, D495): the sections in the menu's order (Begudes,
// Menjar, Cartrons), each
// row's price, chips and control, the pick a row's «+» adds, the reorder strip's line, and the page's notice (paused,
// resumed, closed). Comandes's own rules decide what can be added (checkAdd, through the cart's units); this only
// says how a row looks and what its control does. Pure.
import {
  checkAdd,
  entryLeft,
  fromPriceCents,
  hasPickOnSale,
  stockUse,
  type Category,
  type Menu,
  type MenuEntry,
  type Order,
  type OrderingBlock,
  type PublicEvent,
} from '../../../../packages/comandes/index.ts';
import { unitsOf, type CartLine, type CartPick, type EntryLookup } from './cart.ts';
import { countedNameOf } from './line-name.ts';
import { O } from '../strings.ts';

/** The most a stepper offers on a row or the product page (UX.md § 4.4: 1 to 20, or to `remaining`). */
export const MAX_QUANTITY = 20;
/** A limited entry shows «Queden N» from this many left down (UX.md § 4.3; comandes sends a stock item's from 5). */
export const FEW_LEFT = 5;

export interface MenuSection {
  readonly category: Category;
  readonly entries: readonly MenuEntry[];
  /** The first section with alcohol carries the «+18» line under it. */
  readonly adultsNote: boolean;
}

/**
 * The menu's sections: the categories in the menu's order (D495: «Begudes», «Menjar», «Cartrons», as comandes sends the
 * Quina's; the cards are no longer put first, UX.md § 3.11), each with its customer-visible entries in their order; a
 * category with none is left out.
 */
export function menuSections(menu: Menu): MenuSection[] {
  const visible = menu.entries.filter((entry) => entry.customerVisible);
  const categories = menu.categories.toSorted((a, b) => a.sortOrder - b.sortOrder);
  const sections: MenuSection[] = [];
  let adultsShown = false;
  for (const category of categories) {
    const entries = visible.filter((entry) => entry.categoryId === category.id).toSorted((a, b) => a.sortOrder - b.sortOrder);
    if (entries.length === 0) continue;
    const alcohol = entries.some((entry) => entry.alcohol);
    sections.push({ category, entries, adultsNote: alcohol && !adultsShown });
    adultsShown ||= alcohol;
  }
  return sections;
}

/** A group with one option that must be picked: picked by itself, and not shown (UX.md § 4.4). */
export function isFixedGroup(group: MenuEntry['optionGroups'][number]): boolean {
  return group.min >= 1 && group.options.length === 1;
}

/** Whether a row needs the product page («Tria»): 2+ variants, or a required choice with 2+ options. */
export function needsChoice(entry: MenuEntry): boolean {
  return entry.variants.length > 1 || entry.optionGroups.some((group) => group.min >= 1 && !isFixedGroup(group));
}

/** What a row's «+» adds (an entry that needs no choice): its one variant and the fixed groups' options. */
export function plainPick(entry: MenuEntry): CartPick | null {
  const variant = entry.variants[0];
  if (variant === undefined || needsChoice(entry)) return null;
  const optionIds = entry.optionGroups.filter(isFixedGroup).flatMap((group) => group.options.map((option) => option.id));
  return { menuEntryId: entry.id, variantId: variant.id, optionIds };
}

export interface RowPrice {
  readonly cents: number;
  /** Choices change the price: «des de 5,00 €». */
  readonly from: boolean;
}

/** A row's price: the lowest it can be ordered at, «des de» when the variants or the options change it. */
export function rowPrice(entry: MenuEntry): RowPrice {
  const prices = new Set(entry.variants.map((variant) => variant.priceCents));
  const deltas = entry.optionGroups.some((group) => !isFixedGroup(group) && group.options.some((option) => option.priceDeltaCents !== 0));
  return { cents: fromPriceCents(entry), from: prices.size > 1 || deltas };
}

/** How a row stands now (its chips and whether it's faded). */
export type RowState =
  | { readonly kind: 'available' }
  /** «Queden N» (only at FEW_LEFT or fewer). */
  | { readonly kind: 'limited'; readonly remaining: number; readonly few: boolean }
  /** «Esgotat», faded. */
  | { readonly kind: 'soldOut' }
  /**
   * Off sale with its reason («Durant la quina», D403: never «Esgotat»), or «Ara no es ven»; faded. `forPlayers`: off
   * sale to players only (comandes's `audience: 'customers'`, D496: a card during its round, which comes back once the
   * round is won); false off sale to everyone (a card no round is left for: «Ja no es ven»).
   */
  | { readonly kind: 'unavailable'; readonly reason: string | null; readonly forPlayers: boolean };

/**
 * A row on sale reads «Esgotat» once no whole pick is left (every variant's stock ran out, or a required group's
 * options; comandes's hasPickOnSale), and «Queden N» from its own count or its only variant's stock item.
 */
export function rowState(entry: MenuEntry): RowState {
  if (!entry.customerVisible) return { kind: 'unavailable', reason: null, forPlayers: false };
  const { availability } = entry;
  switch (availability.kind) {
    case 'available':
    case 'limited': {
      if (!hasPickOnSale(entry)) return { kind: 'soldOut' };
      const left = entryLeft(entry);
      return left === null ? { kind: 'available' } : { kind: 'limited', remaining: left, few: left <= FEW_LEFT };
    }
    case 'soldOut':
      return { kind: 'soldOut' };
    case 'unavailable':
      return { kind: 'unavailable', reason: availability.reason ?? null, forPlayers: availability.audience === 'customers' };
    case 'unknown':
      // A kind this client doesn't know: not on sale, never «Esgotat».
      return { kind: 'unavailable', reason: null, forPlayers: false };
    default:
      return availability satisfies never;
  }
}

/** Whether the row is drawn faded (it can't be added at all). */
export function rowFaded(state: RowState): boolean {
  return state.kind === 'soldOut' || state.kind === 'unavailable';
}

/**
 * A row's control (UX.md § 4.3): the stepper (a lone «+» at 0) for an entry that needs no choice; for one with choices
 * the same stepper with › for + (it opens the product page: 4 Dec, the user), «›» alone with none in the cart, «− n ›»
 * while every line of it in the cart is one configuration (− takes one of those off), «n ›» with several.
 */
export type RowControl =
  | {
      readonly kind: 'stepper';
      /** Units of the entry in the cart. */
      readonly value: number;
      /** The stepper's top: the stock, the line limit, never under `value`. 0 with nothing addable: the «+» refuses. */
      readonly max: number;
      /** The line the stepper changes: the plain line, else the entry's last one. */
      readonly lineId: string | null;
      readonly pick: CartPick;
    }
  | {
      readonly kind: 'choose';
      /** Units of the entry in the cart. */
      readonly inCart: number;
      /** Its one line while the cart holds it in a single configuration (the − changes it); null: none, or several. */
      readonly lineId: string | null;
    };

/**
 * The row's control against the cart. `closed`: the event isn't open, so nothing can go in («+» disabled, the stepper
 * can still take things out). Paused ordering still fills the cart (UX.md § 3.10). `entryOf`: the menu, for the stock
 * items the cart's other entries share with this one.
 */
export function rowControl(entry: MenuEntry, cart: readonly CartLine[], closed: boolean, entryOf: EntryLookup): RowControl {
  const inCart = unitsOf(cart, entry.id);
  const pick = plainPick(entry);
  const lines = cart.filter((line) => line.menuEntryId === entry.id);
  if (pick === null) return { kind: 'choose', inCart, lineId: oneConfiguration(lines) };
  const plain = lines.find((line) => line.variantId === pick.variantId && line.note === null && line.optionIds.length === pick.optionIds.length);
  const lineId = (plain ?? lines.at(-1))?.id ?? null;
  const check = checkAdd(entry, { variantId: pick.variantId, optionIds: pick.optionIds, inCart, stockUsed: stockUse(entryOf, cart) });
  const room = closed || !check.ok ? 0 : check.maxQuantity;
  const max = room === 0 ? inCart : Math.min(inCart + room, Math.max(MAX_QUANTITY, inCart));
  return { kind: 'stepper', value: inCart, max, lineId, pick };
}

/**
 * The entry's one line when all of it in the cart is one configuration (the same variant, options and note: the cart
 * merges equal picks into one line, so that's a single line); null with none or several.
 */
export function oneConfiguration(lines: readonly CartLine[]): string | null {
  const [only, ...rest] = lines;
  return only !== undefined && rest.length === 0 ? only.id : null;
}

/** The «+» or «›» can't add anything now: a tap on it is refused (and a card «Durant la quina» says why). */
export function rowRefuses(state: RowState, closed: boolean): boolean {
  return closed || rowFaded(state);
}

/** The reorder strip's order: this phone's newest past one (handed over, cancelled or expired) with lines to repeat. */
export function lastPastOrder(pastOrders: readonly Order[]): Order | null {
  return pastOrders.find((order) => order.lines.some((line) => line.kind === 'menuEntry' && line.removed === undefined)) ?? null;
}

/**
 * Menu and product detail both name the active card's rate because it can play immediately.
 * Preserve the original price label for checkout validation and the stored order (comandes ADR 0013).
 */
export function entryTitle(entry: MenuEntry, activeCardEntryId?: string | null): { readonly name: string; readonly quiet: string | null; readonly label: string } {
  const raw = entry.priceLabel;
  const quiet = raw === undefined || raw === '' ? null : entry.id === activeCardEntryId && !rowFaded(rowState(entry)) ? O.cardRate(raw) : raw;
  return { name: entry.name, quiet, label: quiet === null ? entry.name : `${entry.name} · ${quiet}` };
}

/** «Estrella, 2 Bikinis de pernil, 2 × Patates xips»: what the strip says after «L'última:», by line name. */
export function orderSummary(order: Order): string {
  return order.lines.flatMap((line) => (line.kind === 'menuEntry' && line.removed === undefined ? [countedNameOf(line)] : [])).join(', ');
}

/** The Menú's notice at its top (UX.md § 3.10). */
export type MenuNotice =
  | { readonly kind: 'paused'; readonly message: string | null }
  | { readonly kind: 'resumed' }
  | { readonly kind: 'notOpenYet' }
  | { readonly kind: 'closedNow' }
  | { readonly kind: 'closed' };

/**
 * The notice for the event's state; `resumed` while the «Ja pots demanar!» moment lasts (the screen keeps it 3 s after
 * a pause ends). Not open: «encara no ha obert» while a draft, «ha tancat» once closed, else «està tancada».
 */
export function menuNotice(block: OrderingBlock | null, event: PublicEvent | null, resumed: boolean): MenuNotice | null {
  if (block === null) return resumed ? { kind: 'resumed' } : null;
  switch (block.kind) {
    case 'orderingPaused':
      return { kind: 'paused', message: block.message ?? null };
    case 'eventNotOpen': {
      const status = event?.status;
      switch (status) {
        case 'draft':
          return { kind: 'notOpenYet' };
        case 'closed':
          return { kind: 'closedNow' };
        case 'open':
        case 'unknown':
        case undefined:
          return { kind: 'closed' };
        default:
          return status satisfies never;
      }
    }
    default:
      return block satisfies never;
  }
}
