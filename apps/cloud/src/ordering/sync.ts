// Keeping comandes's card entries on the sale windows (D403): what each entry should say now, which ones differ from what
// comandes last took, and what one attempt to send them leaves behind (its results, and the retry when one failed in a way
// that may pass). Pure: room.ts does the I/O. The values sent are absolute, so sending them again is harmless; only the
// latest wanted values count, so a retry always sends what the windows say then, never an older attempt's body.
import * as z from 'zod';
import { CARD_ENTRY_TYPES, type CardEntryType } from '@quina/protocol';
import type { MenuEntryPatch } from '../../../../packages/comandes/index.ts';
import type { EntryTarget, RequestOutcome } from './comandes.ts';
import { ORDERING } from './config.ts';
import type { OrderingLink } from './link.ts';
import type { SaleAvailability, SaleWindow } from './sale-windows.ts';

/**
 * What a card entry should say: its price (null: none known, so none is sent), the price's label (comandes ADR 0013:
 * sent with the price, null takes it off) and its availability.
 */
export interface PatchValues {
  priceCents: number | null;
  priceLabel: string | null;
  availability: SaleAvailability;
}

/** One card entry's wanted values, and where they go. */
export interface WantedPatch {
  cardType: CardEntryType;
  target: EntryTarget;
  values: PatchValues;
}

/** What comandes last took for an entry. */
export interface SentValues {
  target: EntryTarget;
  values: PatchValues;
  atMs: number;
}

/** An entry's last attempt, for Admin: when, what was sent where, and how it went. */
export interface EntryResult {
  atMs: number;
  target: EntryTarget;
  values: PatchValues;
  ok: boolean;
  /** The HTTP status, or null with no answer. */
  status: number | null;
  error: string | null;
  /** A failure that is retried by itself (false for a success, and for a failure that needs a person). */
  transient: boolean;
}

/** The sync's state, kept in the GameRoom's `sync` row: one row for both entries. */
export interface SyncState {
  sent: Partial<Record<CardEntryType, SentValues | undefined>>;
  last: Partial<Record<CardEntryType, EntryResult | undefined>>;
  /** The next retry (the GameRoom's alarm), and how many attempts in a row have failed; null when none is due. */
  retry: { attempt: number; atMs: number } | null;
}

export const EMPTY_SYNC: SyncState = Object.freeze({ sent: {}, last: {}, retry: null });

/** The values each card entry of the link should have, from the windows (an entry whose type has no window is left alone). */
export function wantedPatches(link: OrderingLink, windows: readonly SaleWindow[]): WantedPatch[] {
  const out: WantedPatch[] = [];
  for (const cardType of CARD_ENTRY_TYPES) {
    const window = windows.find((w) => w.cardType === cardType);
    if (!window) continue;
    out.push({
      cardType,
      target: { apiBase: link.apiBase, eventId: link.eventId, entryId: link.cardEntries[cardType] },
      values: { priceCents: window.priceCents, priceLabel: window.priceLabel, availability: window.availability },
    });
  }
  return out;
}

/**
 * The PATCH body for these values: the price, for each of the entry's variants (a card entry has one), and with it its
 * label (ADR 0013: «Des de la Quina 3», or null to take one off), only when a price is known; without one, the entry's
 * price and label are left as they are (comandes's contract has no null price), and only its availability is sent.
 * Absolute values, so sending them again changes nothing.
 */
export function patchBody(values: PatchValues, variantIds: readonly string[]): MenuEntryPatch {
  const priceCents = values.priceCents;
  if (priceCents === null || variantIds.length === 0) return { availability: values.availability };
  return { prices: { variants: variantIds.map((variantId) => ({ variantId, priceCents })) }, priceLabel: values.priceLabel, availability: values.availability };
}

/** The wanted patches comandes doesn't have yet: never taken, or taken for another entry or with other values. */
export function stalePatches(wanted: readonly WantedPatch[], state: SyncState): WantedPatch[] {
  return wanted.filter((w) => {
    const sent = state.sent[w.cardType];
    return !sent || key(sent.target, sent.values) !== key(w.target, w.values);
  });
}

/**
 * A retry is due later and nothing new is wanted: every stale patch is what the failed attempt already tried. Then a
 * trigger (another journal entry, a plan save) waits for the retry's alarm instead of hammering comandes; new values,
 * a new round's, go at once.
 */
export function waitingForRetry(state: SyncState, stale: readonly WantedPatch[], nowMs: number): boolean {
  if (!state.retry || state.retry.atMs <= nowMs) return false;
  return stale.every((w) => {
    const last = state.last[w.cardType];
    return last !== undefined && !last.ok && key(last.target, last.values) === key(w.target, w.values);
  });
}

/** One attempt's outcome per patch. */
export interface Attempted {
  patch: WantedPatch;
  outcome: RequestOutcome;
}

/**
 * The state after an attempt: what comandes took, each entry's result, and a retry when any failure may pass (the attempt
 * count goes on from the last failure, so a long outage keeps its backoff; a success clears it). A failure that needs a
 * person (another 4xx: a wrong entry id, a key out of scope) isn't retried by itself: the next window change, a saved
 * link or Admin's «Sincronitza ara» sends again.
 */
export function afterAttempt(state: SyncState, attempted: readonly Attempted[], nowMs: number, random: () => number): SyncState {
  const sent = { ...state.sent };
  const last = { ...state.last };
  let retryAfterMs: number | null = null;
  let anyTransient = false;
  for (const { patch, outcome } of attempted) {
    const base = { atMs: nowMs, target: patch.target, values: patch.values };
    if (outcome.ok) {
      sent[patch.cardType] = base;
      last[patch.cardType] = { ...base, ok: true, status: outcome.status, error: null, transient: false };
      continue;
    }
    last[patch.cardType] = { ...base, ok: false, status: outcome.status, error: outcome.error, transient: outcome.transient };
    if (outcome.transient) {
      anyTransient = true;
      if (outcome.retryAfterMs !== null) retryAfterMs = Math.max(retryAfterMs ?? 0, outcome.retryAfterMs);
    }
  }
  if (!anyTransient) return { sent, last, retry: null };
  const attempt = (state.retry?.attempt ?? 0) + 1;
  return { sent, last, retry: { attempt, atMs: nowMs + retryDelayMs(attempt, random, retryAfterMs) } };
}

/**
 * The wait before retry number `attempt` (1, 2, …): exponential, from ORDERING.retryFirstMs doubling up to retryCapMs,
 * each between half and all of its step ("equal jitter"), and never sooner than comandes's Retry-After (up to
 * retryAfterCapMs). `random` gives [0, 1).
 */
export function retryDelayMs(attempt: number, random: () => number, retryAfterMs: number | null = null): number {
  const step = Math.min(ORDERING.retryCapMs, ORDERING.retryFirstMs * 2 ** Math.max(0, attempt - 1));
  const jittered = Math.round(step / 2 + random() * (step / 2));
  return Math.max(jittered, Math.min(retryAfterMs ?? 0, ORDERING.retryAfterCapMs));
}

/** The state with no retry due (the link off, nothing left to send). */
export const withoutRetry = (state: SyncState): SyncState => ({ ...state, retry: null });

const key = (target: EntryTarget, values: PatchValues): string =>
  JSON.stringify([
    target.apiBase,
    target.eventId,
    target.entryId,
    values.priceCents,
    values.priceLabel,
    values.availability.kind,
    values.availability.kind === 'unavailable' ? values.availability.reason : null,
    values.availability.kind === 'unavailable' ? (values.availability.audience ?? null) : null,
  ]);

// ---- the `sync` row, read back (the GameRoom's SQLite: a validated boundary) ----------------------------------------

// A row kept before D496 has no audience: off sale to everyone, so a wanted «Durant la quina» for customers differs and goes out once.
const Availability = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('available') }),
  z.strictObject({ kind: z.literal('unavailable'), reason: z.string(), audience: z.literal('customers').exactOptional() }),
]);
// A row kept before price labels has none: read as null, so the label differs from the wanted one and goes out once.
const Values = z.strictObject({ priceCents: z.number().int().nonnegative().nullable(), priceLabel: z.string().nullable().default(null), availability: Availability });
const Target = z.strictObject({ apiBase: z.string(), eventId: z.string(), entryId: z.string() });
export const EntryResultSchema = z.strictObject({
  atMs: z.number(),
  target: Target,
  values: Values,
  ok: z.boolean(),
  status: z.number().int().nullable(),
  error: z.string().nullable(),
  transient: z.boolean(),
}) satisfies z.ZodType<EntryResult>;
const Sent = z.strictObject({ target: Target, values: Values, atMs: z.number() });

export const SyncStateSchema = z.strictObject({
  sent: z.strictObject({ normal: Sent.optional(), especial: Sent.optional() }),
  last: z.strictObject({ normal: EntryResultSchema.optional(), especial: EntryResultSchema.optional() }),
  retry: z.strictObject({ attempt: z.number().int().positive(), atMs: z.number() }).nullable(),
}) satisfies z.ZodType<SyncState>;

export { Availability as SaleAvailabilitySchema, Values as PatchValuesSchema, Target as EntryTargetSchema };
