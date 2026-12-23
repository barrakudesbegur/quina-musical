// Placing and cancelling an order (UX.md § 3.4, § 3.7, § 3.9, § 6): what comandes's answers mean to the phone, as one
// typed refusal each, and the idempotency key an attempt keeps across retries. Pure.
import type { ComandesError, PriceChangedLine, PricingProblem, Problem } from '../../../../packages/comandes/index.ts';

/** Why an order wasn't placed, as the Cistella shows it (UX.md § 3.4's table, one member per row). */
export type OrderRefusal =
  /**
   * The total changed (`totalCents`: comandes's), or a line's price label did (`lines`, comandes ADR 0013: a card
   * carried on past a Quina, its label and price now): the menu is read again and the lines show it.
   */
  | { readonly kind: 'priceChanged'; readonly totalCents: number; readonly lines: readonly PriceChangedLine[] }
  /** Not enough left (`remaining` 0: sold out); `variantId`: its variant's stock item ran short (Refresc · Nestea). */
  | { readonly kind: 'soldOut'; readonly menuEntryId: string; readonly variantId: string | null; readonly remaining: number }
  /** An option sold out; `remaining`: its stock item ran short, and this many with it still fit. */
  | { readonly kind: 'optionSoldOut'; readonly menuEntryId: string; readonly optionId: string; readonly remaining: number | null }
  /** Off sale now (a card «Durant la quina»). */
  | { readonly kind: 'unavailable'; readonly menuEntryId: string; readonly reason: string | null }
  /** The bar is full: customer ordering is paused. */
  | { readonly kind: 'orderingPaused' }
  /** The bar isn't open: before it opens, after it closed, or this client can't tell. */
  | { readonly kind: 'eventNotOpen'; readonly when: 'before' | 'after' | 'unknown' }
  /** Over comandes's unpaid ceiling (10 orders, 1000 €): pay this one now. */
  | { readonly kind: 'unpaidLimitReached' }
  /** Paying now, under Stripe's minimum (`minimumCents`: 0,50 €): only «Efectiu» or «Datàfon» can take it. */
  | { readonly kind: 'amountTooLow'; readonly minimumCents: number }
  /** Too many tries: the button waits `retryAfterS`. */
  | { readonly kind: 'rateLimited'; readonly retryAfterS: number }
  /** A line comandes doesn't accept as it is (`lineIndex` when it says which). */
  | { readonly kind: 'invalid'; readonly lineIndex: number | null }
  /** The table isn't the event's any more. */
  | { readonly kind: 'unknownTable' }
  /** This phone may not order (a blocked customer). */
  | { readonly kind: 'blocked' }
  /**
   * The bank's page can't take it (P6, `paymentProviderChanged`): nothing was created; pay with Stripe on this page.
   * `switched`: a manager changed the event's provider (read the event again); `unavailable`: Redsys can't start now.
   */
  | { readonly kind: 'providerChanged'; readonly reason: 'switched' | 'unavailable' }
  /** The phone's own check (the cart as the menu has it now) refuses it before sending anything. */
  | { readonly kind: 'cart'; readonly problem: PricingProblem | null }
  /** Another order of this phone is being placed right now. */
  | { readonly kind: 'busy' }
  /** No answer for the whole retry window: «No s'ha pogut enviar». */
  | { readonly kind: 'notSent' }
  /** Anything else: «Alguna cosa ha fallat» (the same key is kept for the next tap). */
  | { readonly kind: 'failed' };

/** The refusal for a problem comandes answered to an order. */
export function refusalOfProblem(problem: Problem): OrderRefusal {
  switch (problem.code) {
    case 'priceChanged':
      return { kind: 'priceChanged', totalCents: problem.totalCents, lines: problem.lines ?? [] };
    case 'soldOut':
      return { kind: 'soldOut', menuEntryId: problem.menuEntryId, variantId: problem.variantId ?? null, remaining: problem.remaining };
    case 'optionSoldOut':
      return { kind: 'optionSoldOut', menuEntryId: problem.menuEntryId, optionId: problem.optionId, remaining: problem.remaining ?? null };
    case 'unavailable':
      return { kind: 'unavailable', menuEntryId: problem.menuEntryId, reason: problem.reason ?? null };
    case 'orderingPaused':
      return { kind: 'orderingPaused' };
    case 'eventNotOpen':
      return { kind: 'eventNotOpen', when: problem.eventStatus === 'draft' ? 'before' : problem.eventStatus === 'closed' ? 'after' : 'unknown' };
    case 'unpaidLimitReached':
      return { kind: 'unpaidLimitReached' };
    case 'amountTooLow':
      return { kind: 'amountTooLow', minimumCents: problem.minimumCents };
    case 'rateLimited':
      return { kind: 'rateLimited', retryAfterS: problem.retryAfterSeconds };
    case 'invalidSelection':
      return { kind: 'invalid', lineIndex: problem.lineIndex ?? null };
    case 'validation':
      return { kind: 'invalid', lineIndex: lineIndexOf(problem.issues) };
    case 'unknownTable':
      return { kind: 'unknownTable' };
    case 'customerBlocked':
    case 'forbidden':
      return { kind: 'blocked' };
    case 'paymentProviderChanged':
      // A reason this version doesn't know reads as `switched`, which reads the event again (comandes's own rule).
      return { kind: 'providerChanged', reason: problem.reason === 'unavailable' ? 'unavailable' : 'switched' };
    case 'unauthorized':
    case 'approvalRequired':
    case 'notFound':
    case 'versionConflict':
    case 'preconditionRequired':
    case 'idempotencyKeyMissing':
    case 'idempotencyKeyReused':
    case 'idempotencyKeyInUse':
    case 'invalidTransition':
    case 'amountTooHigh':
    case 'refundTooHigh':
    case 'paymentFailed':
    case 'paymentProviderUnavailable':
    case 'pinIncorrect':
    case 'pinLocked':
    case 'pinNotSet':
    case 'conflict':
    case 'amountChanged':
    case 'internal':
    case 'cancelNeedsBar':
    case 'featureDisabled':
    case 'unknown':
      return { kind: 'failed' };
    default:
      return problem satisfies never;
  }
}

/** The line a validation problem points at (`lines.2.quantity` → 2), if any. */
function lineIndexOf(issues: readonly { readonly path: readonly (string | number)[] }[]): number | null {
  for (const { path } of issues) {
    const at = path.indexOf('lines');
    const index = at < 0 ? undefined : path[at + 1];
    if (typeof index === 'number') return index;
  }
  return null;
}

/** What to do with a failed `POST /orders`: give up with a refusal, or send it again with the same key. */
export type PlaceStep =
  | { readonly kind: 'refused'; readonly refusal: OrderRefusal }
  /** No answer, or comandes still busy with the same key: try again after `afterMs` (or once back online). */
  | { readonly kind: 'retry'; readonly afterMs: number };

/** The retry delays while the network is down (UX.md § 3.9: the same key, at most for 60 s). */
export const PLACE_RETRY_MS = [1000, 2000, 4000, 8000, 15_000] as const;
export const PLACE_RETRY_WINDOW_MS = 60_000;

export function placeStep(error: ComandesError, attempt: number): PlaceStep {
  const backoff = PLACE_RETRY_MS[Math.min(attempt, PLACE_RETRY_MS.length - 1)] ?? 15_000;
  switch (error.kind) {
    case 'network':
      return { kind: 'retry', afterMs: backoff };
    case 'problem': {
      const { problem } = error;
      if (problem.code === 'idempotencyKeyInUse') return { kind: 'retry', afterMs: (problem.retryAfterSeconds ?? 1) * 1000 };
      if (problem.code === 'paymentProviderUnavailable') return { kind: 'retry', afterMs: (problem.retryAfterSeconds ?? backoff / 1000) * 1000 };
      return { kind: 'refused', refusal: refusalOfProblem(problem) };
    }
    case 'aborted':
    case 'badResponse':
      return { kind: 'refused', refusal: { kind: 'failed' } };
    default:
      return error satisfies never;
  }
}

/** Why a cancel didn't happen (UX.md § 3.7): the order shows as it was again, with this line. */
export type CancelRefusal =
  /** It became ready meanwhile: «Ja és llesta: ja no es pot cancel·lar». */
  | 'ready'
  /** Part of it is in the player's hands already (comandes ADR 0010): only the bar can call the rest off. */
  | 'partlyHandedOver'
  /** Part of it was paid at the bar: «Demana-ho a la barra». */
  | 'needsBar'
  /** No answer. */
  | 'notSent'
  | 'failed';

/**
 * The cancel's outcome for an error. Two are the caller's, which reads the order again: `stale` (`versionConflict`:
 * then retry once) and `recheck` (`forbidden`: comandes refuses a customer's cancel once the order is ready or part of
 * it is handed over, with no more detail, so the order read again says which; `cancelBlockedBy` in orders.ts). An
 * `invalidTransition` (an order already closed) reads as ready, as before.
 */
export function cancelRefusalOf(error: ComandesError): CancelRefusal | 'stale' | 'recheck' {
  switch (error.kind) {
    case 'network':
      return 'notSent';
    case 'aborted':
    case 'badResponse':
      return 'failed';
    case 'problem': {
      const { code } = error.problem;
      if (code === 'invalidTransition') return 'ready';
      if (code === 'cancelNeedsBar') return 'needsBar';
      if (code === 'forbidden') return 'recheck';
      return code === 'versionConflict' ? 'stale' : 'failed';
    }
    default:
      return error satisfies never;
  }
}

/** One order the player means to place: its key (the Idempotency-Key) and what it was made for. */
export interface Attempt {
  readonly key: string;
  readonly fingerprint: string;
}

/**
 * The key for this tap: the same as the last attempt's while the order to place is the same (a retry after a lost
 * answer can't place it twice), a new one once it changed (UX.md § 6: «kept until the order is known»).
 */
export function attemptFor(last: Attempt | null, fingerprint: string, newKey: () => string): Attempt {
  return last !== null && last.fingerprint === fingerprint ? last : { key: newKey(), fingerprint };
}
