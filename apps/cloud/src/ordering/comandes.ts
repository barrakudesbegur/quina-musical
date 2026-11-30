// The cloud's requests to comandes (D401, D403): the integration PATCH that sets a card entry's price and availability,
// the event's menu (each card entry's variant, which the PATCH's price names), and the event's public info, which Admin
// shows to check which event a Game points at (D404: «Assaig» or the Quina's). Runs in the Worker and in Node.
//
// The shapes are comandes's contract draft (barrakudesbegur/comandes 044296d, packages/contract: `updateMenuEntry`,
// `MenuEntryPatch`, `AvailabilityInput`, `MenuPricesInput`, `getMenu`, `getEvent`), written here as local types until
// `packages/comandes` lands (agent A's typed client of that contract): at integration these three functions call that
// client instead, and `CardEntryPatch` becomes its `MenuEntryPatch`.
import * as z from 'zod';
import { ORDERING } from './config.ts';
import { apiBaseProblem } from './link.ts';
import type { SaleAvailability } from './sale-windows.ts';

/**
 * The PATCH body (`MenuEntryPatch`, as far as quina sets it): absolute prices for the entry's variants (a card entry has
 * one), and its availability, `available` or `unavailable` with a short reason (at most 40 characters). A field without
 * a value is left out, never null. Sending the same body again changes nothing.
 */
export interface CardEntryPatch {
  prices?: { variants: { variantId: string; priceCents: number }[] };
  availability: SaleAvailability;
}

/** Which card entry: comandes's API base (`…/v1`), the event and the entry. */
export interface EntryTarget {
  apiBase: string;
  eventId: string;
  entryId: string;
}

export type RequestOutcome =
  | { ok: true; status: number }
  | {
      ok: false;
      /** The HTTP status, or null when nothing came back (offline, a timeout). */
      status: number | null;
      error: string;
      /** Worth trying again by itself: no answer, a timeout, 408, 425, 429 or 5xx. Any other 4xx needs a person. */
      transient: boolean;
      /** comandes's `Retry-After`, in ms, when it sent one. */
      retryAfterMs: number | null;
    };

/** The fetch these requests use (the Worker's, Node's, or a test's). */
export type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

export interface Keys {
  /** comandes's client key, `cpk_…`: `Comandes-Client` on every request. */
  clientKey: string;
}

/**
 * Set one card entry's price and availability: `PATCH {apiBase}/events/{eventId}/menu/entries/{entryId}` with the secret
 * key. Never sent to an API base the link's check refuses (link.ts apiBaseProblem): the key goes only to comandes.
 */
export async function patchCardEntry(fetchFn: FetchFn, target: EntryTarget, keys: Keys & { secretKey: string }, body: CardEntryPatch): Promise<RequestOutcome> {
  const refused = apiBaseProblem(target.apiBase);
  if (refused !== null) return { ok: false, status: null, error: clip(`not sent: ${target.apiBase}: ${refused}`), transient: false, retryAfterMs: null };
  const url = `${target.apiBase}/events/${encodeURIComponent(target.eventId)}/menu/entries/${encodeURIComponent(target.entryId)}`;
  return request(fetchFn, url, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${keys.secretKey}`, 'comandes-client': keys.clientKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * Each entry's variants on the event's menu (`GET {apiBase}/events/{eventId}/menu`, public with the client key; customers
 * see the customer-visible entries, which the card entries are), by entry id: the PATCH's prices name them.
 */
export type MenuVariants = { ok: true; variants: ReadonlyMap<string, readonly string[]> } | Extract<RequestOutcome, { ok: false }>;

const Menu = z.looseObject({ entries: z.array(z.looseObject({ id: z.string(), variants: z.array(z.looseObject({ id: z.string() })).min(1) })) });

export async function menuVariants(fetchFn: FetchFn, apiBase: string, eventId: string, keys: Keys): Promise<MenuVariants> {
  let response: Response;
  try {
    response = await fetchFn(`${apiBase}/events/${encodeURIComponent(eventId)}/menu`, {
      method: 'GET',
      headers: { 'comandes-client': keys.clientKey, accept: 'application/json' },
      signal: AbortSignal.timeout(ORDERING.requestTimeoutMs),
    });
  } catch (error) {
    return { ok: false, status: null, error: noAnswer(error), transient: true, retryAfterMs: null };
  }
  if (!response.ok) return { ok: false, status: response.status, error: await httpError(response), transient: isTransient(response.status), retryAfterMs: retryAfter(response.headers.get('retry-after')) };
  const json: unknown = await response.json().catch(() => null);
  const menu = Menu.safeParse(json);
  if (!menu.success) return { ok: false, status: response.status, error: 'comandes answered with something that isn’t a menu', transient: true, retryAfterMs: null };
  return { ok: true, variants: new Map(menu.data.entries.map((e) => [e.id, e.variants.map((v) => v.id)])) };
}

export type EventCheck = { ok: true; name: string } | { ok: false; error: string };

const EventInfo = z.looseObject({ name: z.string().min(1).max(200) });

/** The comandes event's name (`GET {apiBase}/events/{eventId}`, public with the client key), for Admin's check. */
export async function eventName(fetchFn: FetchFn, apiBase: string, eventId: string, keys: Keys): Promise<EventCheck> {
  let response: Response;
  try {
    response = await fetchFn(`${apiBase}/events/${encodeURIComponent(eventId)}`, {
      method: 'GET',
      headers: { 'comandes-client': keys.clientKey, accept: 'application/json' },
      signal: AbortSignal.timeout(ORDERING.requestTimeoutMs),
    });
  } catch (error) {
    return { ok: false, error: noAnswer(error) };
  }
  if (!response.ok) return { ok: false, error: await httpError(response) };
  const json: unknown = await response.json().catch(() => null);
  const parsed = EventInfo.safeParse(json);
  return parsed.success ? { ok: true, name: parsed.data.name } : { ok: false, error: 'comandes answered without the event’s name' };
}

async function request(fetchFn: FetchFn, url: string, init: RequestInit): Promise<RequestOutcome> {
  let response: Response;
  try {
    response = await fetchFn(url, { ...init, signal: AbortSignal.timeout(ORDERING.requestTimeoutMs) });
  } catch (error) {
    return { ok: false, status: null, error: noAnswer(error), transient: true, retryAfterMs: null };
  }
  if (response.ok) {
    // Drained, so the connection is free again; what it says isn't needed.
    await response.body?.cancel();
    return { ok: true, status: response.status };
  }
  const retryAfterMs = retryAfter(response.headers.get('retry-after'));
  return { ok: false, status: response.status, error: await httpError(response), transient: isTransient(response.status), retryAfterMs };
}

/** Statuses worth retrying by themselves (RFC 9110: 408, 429 and 5xx; RFC 8470: 425). */
export function isTransient(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

/** `Retry-After` as ms: delay-seconds or an HTTP date (RFC 9110 › 10.2.3); null when absent or unreadable. */
export function retryAfter(value: string | null, nowMs = Date.now()): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? null : Math.max(0, at - nowMs);
}

const Problem = z.looseObject({ code: z.string().optional(), title: z.string().optional(), detail: z.string().optional() });

/** An error answer as one line: its status, and its problem+json (RFC 9457) code, title and detail when it has them. */
async function httpError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  let parsedJson: unknown = null;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    // not JSON: the status alone
  }
  const problem = Problem.safeParse(parsedJson);
  const words = problem.success ? [problem.data.code, problem.data.title, problem.data.detail].filter((w): w is string => typeof w === 'string' && w.length > 0) : [];
  return clip(`HTTP ${String(response.status)}${words.length ? `: ${words.join(' · ')}` : ''}`);
}

function noAnswer(error: unknown): string {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) return clip(`no answer in ${String(ORDERING.requestTimeoutMs / 1000)} s`);
  return clip(`no answer: ${error instanceof Error ? error.message : String(error)}`);
}

const clip = (text: string): string => (text.length > ORDERING.maxErrorLength ? `${text.slice(0, ORDERING.maxErrorLength - 1)}…` : text);
