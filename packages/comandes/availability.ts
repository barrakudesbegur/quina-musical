/**
 * What a phone may order right now, and why not, with comandes's rules (@comandes/domain › menu.ts, customers.ts and
 * stock-items.ts at the contract's commit): the event (open, ordering not paused), each entry's availability and
 * stock, sold-out variants and options, the shared stock items (stock.ts), and the unpaid limits for paying at
 * handover. comandes checks again when the order is placed; these keep
 * the phone from offering what it would refuse.
 */
import {
  LIMITS,
  OPEN_ORDER_STATUSES,
  type Availability,
  type EventState,
  type MenuEntry,
  type Order,
  type UnpaidOrderLimits,
} from './schemas.ts';
import { NO_STOCK_USE, stockRoom, type StockUse } from './stock.ts';

/** Whether an entry can be added to an order at all (an availability this client doesn't know: no). */
export function isOnSale(availability: Availability): boolean {
  return availability.kind === 'available' || availability.kind === 'limited';
}

/** Why no order can be placed now. */
export type OrderingBlock =
  | { readonly kind: 'eventNotOpen' }
  /** `message`: what comandes says to show, e.g. «La barra està plena, torna-ho a provar en uns minuts». */
  | { readonly kind: 'orderingPaused'; readonly message?: string };

export function orderingBlock(event: EventState): OrderingBlock | null {
  if (event.status !== 'open') return { kind: 'eventNotOpen' };
  if (event.customerOrdering.paused) {
    const { message } = event.customerOrdering;
    return message === undefined ? { kind: 'orderingPaused' } : { kind: 'orderingPaused', message };
  }
  return null;
}

/** Why an entry (or these options of it) can't be added. */
export type AddBlock =
  /** «Esgotat». */
  | { readonly kind: 'soldOut' }
  /** Not on sale right now, e.g. «Durant la quina» (D403); never shown as «Esgotat». */
  | { readonly kind: 'unavailable'; readonly reason?: string }
  /** The picked variant's stock item ran out (Refresc · Nestea): another variant may still be on sale. */
  | { readonly kind: 'variantSoldOut' }
  /** Limited stock (the entry's, or a shared stock item's), and the cart already holds all that's left. */
  | { readonly kind: 'noneLeft'; readonly remaining: number }
  | { readonly kind: 'optionSoldOut'; readonly optionIds: readonly string[] }
  /** An availability this client doesn't know: not offered. */
  | { readonly kind: 'unknown' };

export type AddCheck =
  /** `maxQuantity`: the most units one more line may have (the stock beyond the cart, and the line limit). */
  | { readonly ok: true; readonly maxQuantity: number }
  | { readonly ok: false; readonly block: AddBlock };

/** What checkAdd asks about: a pick, and what the cart already holds. */
export interface AddRequest {
  /** The variant picked (null: not yet, so no variant is checked). */
  readonly variantId: string | null;
  readonly optionIds: readonly string[];
  /** Units of this entry the cart already holds. */
  readonly inCart: number;
  /** Units of each shared stock item the cart's other lines take (stock.ts `stockUse`). */
  readonly stockUsed: StockUse;
}

/** Whether `entry` can be added with this pick, given what the cart already holds of it and of its stock items. */
export function checkAdd(
  entry: Pick<MenuEntry, 'id' | 'availability' | 'customerVisible' | 'variants' | 'optionGroups'>,
  request: AddRequest,
): AddCheck {
  const { availability } = entry;
  let maxQuantity: number = LIMITS.lineQuantity;
  if (!entry.customerVisible) return { ok: false, block: { kind: 'unavailable' } };
  switch (availability.kind) {
    case 'available':
      break;
    case 'soldOut':
      return { ok: false, block: { kind: 'soldOut' } };
    case 'unavailable':
      return {
        ok: false,
        block: availability.reason === undefined ? { kind: 'unavailable' } : { kind: 'unavailable', reason: availability.reason },
      };
    case 'unknown':
      return { ok: false, block: { kind: 'unknown' } };
    case 'limited': {
      const left = availability.remaining - request.inCart;
      if (left <= 0) return { ok: false, block: { kind: 'noneLeft', remaining: availability.remaining } };
      maxQuantity = Math.min(maxQuantity, left);
      break;
    }
    default:
      return availability satisfies never;
  }
  const variant = entry.variants.find((candidate) => candidate.id === request.variantId);
  if (variant?.soldOut === true) return { ok: false, block: { kind: 'variantSoldOut' } };
  const picked = new Set(request.optionIds);
  const soldOut = entry.optionGroups
    .flatMap((group) => group.options)
    .filter((option) => option.soldOut && picked.has(option.id))
    .map((option) => option.id);
  if (soldOut.length > 0) return { ok: false, block: { kind: 'optionSoldOut', optionIds: soldOut } };
  const pick = { variantId: request.variantId, optionIds: request.optionIds };
  const room = stockRoom(entry, pick, request.stockUsed);
  if (room <= 0) return { ok: false, block: { kind: 'noneLeft', remaining: stockRoom(entry, pick, NO_STOCK_USE) } };
  return { ok: true, maxQuantity: Math.min(maxQuantity, room) };
}

const OPEN: ReadonlySet<string> = new Set(OPEN_ORDER_STATUSES);

/** What each of the customer's open orders paid at handover still owes (the ones with something left to pay). */
export function openUnpaidBalances(orders: readonly Pick<Order, 'status' | 'paymentChoice' | 'money'>[]): readonly number[] {
  return orders
    .filter((order) => order.paymentChoice === 'atHandover' && OPEN.has(order.status) && order.money.balanceCents > 0)
    .map((order) => order.money.balanceCents);
}

/** Whether «Pagar quan m'ho portin» can be offered for an order of `totalCents` (orders paid now don't count). */
export function canPayAtHandover(
  limits: UnpaidOrderLimits,
  balances: readonly number[],
  totalCents: number,
): boolean {
  const open = balances.reduce((sum, cents) => sum + cents, 0);
  return balances.length + 1 <= limits.maxOpenOrders && open + totalCents <= limits.maxTotalCents;
}
