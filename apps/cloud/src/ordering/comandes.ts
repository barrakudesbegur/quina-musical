// The cloud's requests to comandes (D401, D403), through packages/comandes's client: the integration PATCH that sets a
// card entry's price and availability (`updateMenuEntry`), the event's menu (`getMenu`: each card entry's variant,
// which the PATCH's price names), the event's public info (`getEvent`), which Admin shows to check which event a
// Game points at (D404: «Assaig» or the Quina's), and one order with its lines (`getOrder` with the secret key, whose
// `orders` scope reads the orders placed through quina's API client), which an order push in parts names. Runs in the
// Worker and in Node.
//
// The client answers Results; this file turns them into what the sync keeps (RequestOutcome): the HTTP status, one
// line of error for Admin, whether the failure may pass by itself, and comandes's `Retry-After`. The client reads the
// body only, so each call goes through a fetch that also notes the answer's status and `Retry-After`, and what was
// thrown when nothing came back.
import { createComandesClient, type ClientKey, type ComandesClient, type ComandesError, type MenuEntryPatch, type Order, type Problem, type SecretKey } from '../../../../packages/comandes/index.ts';
import * as z from 'zod';
import type { CardEntries, CardEntryType } from '@quina/protocol';
import { ORDERING } from './config.ts';
import { apiBaseProblem } from './link.ts';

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
      /** comandes's `Retry-After` (the header, else a problem's `retryAfterSeconds`), in ms, when it sent one. */
      retryAfterMs: number | null;
    };

type Failure = Extract<RequestOutcome, { ok: false }>;

/** The fetch these requests use (the Worker's, Node's, or a test's). */
export type FetchFn = typeof fetch;

export interface Keys {
  /** comandes's client key, `cpk_…`: `Comandes-Client` on every request. */
  clientKey: ClientKey;
}

/** Whether a stored client key is comandes's publishable one (`cpk_…`). */
const isClientKey = (value: string): value is ClientKey => value.startsWith('cpk_');

/** Whether a configured secret is comandes's secret key (`csk_…`). */
export function isSecretKey(value: string): value is SecretKey {
  return value.startsWith('csk_');
}

/**
 * Set one card entry's price and availability: `PATCH {apiBase}/events/{eventId}/menu/entries/{entryId}` with the secret
 * key. Never sent to an API base the link's check refuses (link.ts apiBaseProblem, with this env's `devHosts`), and never
 * redirected: a 3xx is a failure that needs a person (the key goes only to comandes).
 */
export async function patchCardEntry(fetchFn: FetchFn, target: EntryTarget, keys: Keys & { secretKey: SecretKey }, patch: MenuEntryPatch, devHosts: boolean): Promise<RequestOutcome> {
  const refused = apiBaseProblem(target.apiBase, devHosts);
  if (refused !== null) return { ok: false, status: null, error: clip(`not sent: ${target.apiBase}: ${refused}`), transient: false, retryAfterMs: null };
  const { client, seen } = clientFor(fetchFn, target.apiBase, keys.clientKey);
  const result = await client.updateMenuEntry({ eventId: target.eventId, entryId: target.entryId, patch, secretKey: keys.secretKey, redirect: 'manual' });
  if (result.ok) return { ok: true, status: seen.status ?? HTTP_OK };
  // comandes took the values (a 2xx) but its answer isn't a MenuEntry: the cloud doesn't read it, so it's taken.
  if (result.error.kind === 'badResponse' && isSuccess(result.error.status)) return { ok: true, status: result.error.status };
  return failure(result.error, seen, 'a menu entry');
}

/**
 * Each entry's variants on the event's menu (`GET {apiBase}/events/{eventId}/menu`, public with the client key; customers
 * see the customer-visible entries, which the card entries are), by entry id: the PATCH's prices name them.
 */
export type MenuVariants = { ok: true; variants: ReadonlyMap<string, readonly string[]> } | Failure;

export async function menuVariants(fetchFn: FetchFn, apiBase: string, eventId: string, keys: Keys): Promise<MenuVariants> {
  const { client, seen } = clientFor(fetchFn, apiBase, keys.clientKey);
  const menu = await client.getMenu({ eventId });
  if (!menu.ok) return failure(menu.error, seen, 'a menu');
  return { ok: true, variants: new Map(menu.value.entries.map((e) => [e.id, e.variants.map((v) => v.id)])) };
}

/**
 * What each card entry costs players now, from the event's menu (`GET {apiBase}/events/{eventId}/menu`, public with the
 * client key): the price of its one variant (comandes's entries for the cards have one, sync.ts patchBody) while the
 * entry is on sale to players (available, or a few left) and that variant isn't sold out; otherwise, or when the entry
 * isn't on the menu players see, null. The projector's prices (protocol card-prices.ts). Never sent to an API base the
 * link's check refuses.
 */
export async function cardEntryPrices(
  fetchFn: FetchFn,
  link: { apiBase: string; eventId: string; clientKey: string; cardEntries: CardEntries },
  devHosts: boolean,
): Promise<{ ok: true; prices: Record<CardEntryType, number | null> } | Failure> {
  const { clientKey } = link;
  const refused = isClientKey(clientKey) ? apiBaseProblem(link.apiBase, devHosts) : 'not a client key (cpk_…)';
  if (refused !== null || !isClientKey(clientKey)) return { ok: false, status: null, error: clip(`not sent: ${link.apiBase}: ${refused ?? ''}`), transient: false, retryAfterMs: null };
  const { client, seen } = clientFor(fetchFn, link.apiBase, clientKey);
  const menu = await client.getMenu({ eventId: link.eventId, redirect: 'manual' });
  if (!menu.ok) return failure(menu.error, seen, 'a menu');
  const priceOf = (entryId: string): number | null => {
    const entry = menu.value.entries.find((e) => e.id === entryId);
    const variant = entry?.variants[0];
    if (!entry || !variant || variant.soldOut === true) return null;
    const kind = entry.availability.kind;
    return kind === 'available' || kind === 'limited' ? variant.priceCents : null;
  };
  return { ok: true, prices: { normal: priceOf(link.cardEntries.normal), especial: priceOf(link.cardEntries.especial) } };
}

export type EventCheck = { ok: true; name: string; status: string; paused: boolean } | { ok: false; error: string };

/** The comandes event's name (`GET {apiBase}/events/{eventId}`, public with the client key), for Admin's check. */
export async function eventName(fetchFn: FetchFn, apiBase: string, eventId: string, keys: Keys): Promise<EventCheck> {
  const { client, seen } = clientFor(fetchFn, apiBase, keys.clientKey);
  const event = await client.getEvent({ eventId });
  if (event.ok) return { ok: true, name: event.value.name, status: event.value.status, paused: event.value.customerOrdering.paused };
  return { ok: false, error: failure(event.error, seen, 'an event').error };
}

/** An event Admin offers (comandes's `GET /events/summaries`). `startsAt`: ISO, or null when it has no date. */
export interface EventChoice {
  id: string;
  name: string;
  status: string;
  startsAt: string | null;
  paused: boolean;
}

const EventSummariesSchema = z.object({
  events: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string(),
      startsAt: z.string().optional(),
      customerOrdering: z.object({ paused: z.boolean() }),
    }),
  ),
});

/**
 * Every event of a comandes environment, newest first: `GET {apiBase}/events/summaries` with the secret key, never
 * redirected and never to an API base the link's check refuses. Admin's event choice.
 */
export async function eventChoices(fetchFn: FetchFn, apiBase: string, secretKey: SecretKey, devHosts: boolean): Promise<{ ok: true; events: EventChoice[] } | { ok: false; error: string }> {
  const refused = apiBaseProblem(apiBase, devHosts);
  if (refused !== null) return { ok: false, error: clip(`not sent: ${apiBase}: ${refused}`) };
  let response: Response;
  try {
    response = await fetchFn(`${apiBase}/events/summaries`, {
      headers: { authorization: `Bearer ${secretKey}`, accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(ORDERING.requestTimeoutMs),
    });
  } catch (error) {
    return { ok: false, error: clip(`no answer: ${error instanceof Error ? error.message : String(error)}`) };
  }
  if (!response.ok) return { ok: false, error: `HTTP ${String(response.status)}` };
  const parsed = EventSummariesSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { ok: false, error: 'not a list of events' };
  return {
    ok: true,
    events: parsed.data.events.map((e) => ({ id: e.id, name: e.name, status: e.status, startsAt: e.startsAt ?? null, paused: e.customerOrdering.paused })),
  };
}

/** A menu entry Admin offers for a card: its category, illustration (a URL) and first variant's price. */
export interface EntryChoice {
  id: string;
  name: string;
  category: string;
  illustration: string | null;
  priceCents: number | null;
}

/** The entries players see on an event's menu (`GET {apiBase}/events/{eventId}/menu`, with the client key), in menu order. */
export async function entryChoices(fetchFn: FetchFn, apiBase: string, eventId: string, keys: Keys): Promise<{ ok: true; entries: EntryChoice[] } | { ok: false; error: string }> {
  const { client, seen } = clientFor(fetchFn, apiBase, keys.clientKey);
  const menu = await client.getMenu({ eventId, redirect: 'manual' });
  if (!menu.ok) return { ok: false, error: failure(menu.error, seen, 'a menu').error };
  const categories = new Map(menu.value.categories.map((c) => [c.id, c]));
  const order = (categoryId: string): number => categories.get(categoryId)?.sortOrder ?? Number.MAX_SAFE_INTEGER;
  return {
    ok: true,
    entries: menu.value.entries
      .slice()
      .sort((a, b) => (order(a.categoryId) === order(b.categoryId) ? a.sortOrder - b.sortOrder : order(a.categoryId) - order(b.categoryId)))
      .map((e) => ({ id: e.id, name: e.name, category: categories.get(e.categoryId)?.name ?? '', illustration: e.illustration?.url ?? null, priceCents: e.variants[0]?.priceCents ?? null })),
  };
}

export type OrderRead = { ok: true; order: Order } | { ok: false; error: string };

/**
 * One order with its lines: `GET {apiBase}/events/{eventId}/orders/{orderId}` with the secret key, never redirected
 * (the key goes only to comandes) nor sent to an API base the link's check refuses. comandes answers 404 for an order
 * not placed through quina's client (the bar's), and 403 when the key lacks the `orders` scope.
 */
export async function readOrder(fetchFn: FetchFn, target: { apiBase: string; eventId: string; orderId: string }, keys: Keys & { secretKey: SecretKey }, timeoutMs: number, devHosts: boolean): Promise<OrderRead> {
  const refused = apiBaseProblem(target.apiBase, devHosts);
  if (refused !== null) return { ok: false, error: clip(`not sent: ${target.apiBase}: ${refused}`) };
  const { client, seen } = clientFor(fetchFn, target.apiBase, keys.clientKey);
  const result = await client.getOrder({ eventId: target.eventId, orderId: target.orderId, auth: keys.secretKey, redirect: 'manual', timeoutMs });
  if (result.ok) return { ok: true, order: result.value };
  return { ok: false, error: failure(result.error, seen, 'an order').error };
}

/** What one call's answer said beyond its body (the client reads only that), or what was thrown when none came. */
interface Seen {
  status: number | null;
  retryAfter: string | null;
  thrown: unknown;
}

/** A client for one call, whose fetch notes the answer's status and `Retry-After`. */
function clientFor(fetchFn: FetchFn, apiBase: string, clientKey: ClientKey): { client: ComandesClient; seen: Seen } {
  const seen: Seen = { status: null, retryAfter: null, thrown: null };
  const observed: FetchFn = async (input, init) => {
    try {
      const response = await fetchFn(input, init);
      seen.status = response.status;
      seen.retryAfter = response.headers.get('retry-after');
      return response;
    } catch (error) {
      seen.thrown = error;
      throw error;
    }
  };
  return { client: createComandesClient({ baseUrl: apiBase, clientKey, fetch: observed, timeoutMs: ORDERING.requestTimeoutMs }), seen };
}

/** A failed call as the sync keeps it. `expected`: what a 2xx should have carried («a menu»). */
function failure(error: ComandesError, seen: Seen, expected: string): Failure {
  switch (error.kind) {
    case 'problem': {
      const status = error.problem.httpStatus;
      const retryAfterMs = retryAfter(seen.retryAfter) ?? problemRetryAfterMs(error.problem);
      return { ok: false, status, error: clip(`HTTP ${String(status)}${problemWords(error.problem)}`), transient: isTransient(status), retryAfterMs };
    }
    case 'network':
      return { ok: false, status: null, error: noAnswer(error.reason, seen.thrown), transient: true, retryAfterMs: null };
    case 'aborted':
      // Only a caller's signal aborts a call, and these pass none: read as no answer.
      return { ok: false, status: null, error: noAnswer('offline', seen.thrown), transient: true, retryAfterMs: null };
    case 'badResponse':
      // A 2xx in a shape the contract doesn't have is comandes's to fix, and may pass with its next deploy.
      if (isSuccess(error.status)) return { ok: false, status: error.status, error: `comandes answered with something that isn’t ${expected}`, transient: true, retryAfterMs: null };
      return { ok: false, status: error.status, error: `HTTP ${String(error.status)}`, transient: isTransient(error.status), retryAfterMs: retryAfter(seen.retryAfter) };
    default: {
      const unknown: never = error;
      throw new Error(`unknown comandes error ${JSON.stringify(unknown)}`);
    }
  }
}

/** A problem's code, title and detail (RFC 9457), after a colon: «: forbidden · Out of scope · ent_1 is not this key’s». */
function problemWords(problem: Problem): string {
  const code = problem.code === 'unknown' ? problem.rawCode : problem.code;
  const words = [code, problem.title, problem.detail].filter((w): w is string => w !== undefined && w.length > 0);
  return words.length > 0 ? `: ${words.join(' · ')}` : '';
}

/** A problem's own `retryAfterSeconds` (rateLimited, idempotencyKeyInUse, paymentProviderUnavailable), in ms. */
function problemRetryAfterMs(problem: Problem): number | null {
  if (problem.code !== 'rateLimited' && problem.code !== 'idempotencyKeyInUse' && problem.code !== 'paymentProviderUnavailable') return null;
  return problem.retryAfterSeconds === undefined ? null : problem.retryAfterSeconds * 1000;
}

const isSuccess = (status: number): boolean => status >= 200 && status < 300;

/** A call the client read as a success went through the observed fetch, so `seen.status` is set; 200 is what PATCH answers. */
const HTTP_OK = 200;

/** Statuses worth retrying by themselves (RFC 9110: 408, 429 and 5xx; RFC 8470: 425). */
export function isTransient(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

/** `Retry-After` as ms: delay-seconds or an HTTP date (RFC 9110 › 10.2.3); null when absent or unreadable. */
export function retryAfter(value: string | null, nowMs = Date.now()): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d+$/u.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? null : Math.max(0, at - nowMs);
}

/** No answer: not in time (the client's timeout, or the platform's), or none at all, with what fetch threw. */
function noAnswer(reason: 'offline' | 'timeout', thrown: unknown): string {
  const timedOut = reason === 'timeout' || (thrown instanceof Error && (thrown.name === 'TimeoutError' || thrown.name === 'AbortError'));
  if (timedOut) return clip(`no answer in ${String(ORDERING.requestTimeoutMs / 1000)} s`);
  return clip(thrown instanceof Error ? `no answer: ${thrown.message}` : 'no answer');
}

const clip = (text: string): string => (text.length > ORDERING.maxErrorLength ? `${text.slice(0, ORDERING.maxErrorLength - 1)}…` : text);
