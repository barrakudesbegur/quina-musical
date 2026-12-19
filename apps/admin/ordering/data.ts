// The «Comandes» panel's calls to the cloud (same origin, organizers only: Cloudflare Access), answers checked with the
// cloud's own schemas (apps/cloud/src/ordering/api.ts):
//   GET  /api/ordering/status → OrderingStatus (the link, the windows now, the last PATCHes)
//   PUT  /api/ordering/link   OrderingLink → LinkSave (400: { ok: false, issues })
//   POST /api/ordering/sync   → OrderingStatus («Sincronitza ara»)
//   GET  /api/ordering/choices → Choices (the pickers: an environment's events, an event's menu)
// Never throws: a failure is `{ ok: false, status }`, 0 when the cloud didn't answer (or answered something else).
import { ChoicesSchema, LinkSaveSchema, OrderingStatusSchema, type Choices, type OrderingLink, type OrderingStatus } from '../../cloud/src/ordering/api.ts';
import type { ComandesEnvironment } from '../../cloud/src/ordering/secrets.ts';

/** The fetch these calls need (the page's, with its Access cookie). */
export type OrderingFetch = (input: string, init: { method: string; headers?: Record<string, string>; body?: string }) => Promise<Response>;

export type Answer<T> = { ok: true; value: T } | { ok: false; status: number };

/** A schema of the cloud's (zod's safeParse), as far as these calls use it. */
interface Schema<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
}

async function call<T>(fetchImpl: OrderingFetch, path: string, init: Parameters<OrderingFetch>[1], schema: Schema<T>): Promise<Answer<T>> {
  let response: Response;
  try {
    response = await fetchImpl(path, init);
  } catch {
    return { ok: false, status: 0 };
  }
  if (!response.ok) return { ok: false, status: response.status };
  const json: unknown = await response.json().catch(() => null);
  const parsed = schema.safeParse(json);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, status: 0 };
}

export function fetchStatus(fetchImpl: OrderingFetch): Promise<Answer<OrderingStatus>> {
  return call(fetchImpl, '/api/ordering/status', { method: 'GET' }, OrderingStatusSchema);
}

export function syncNow(fetchImpl: OrderingFetch): Promise<Answer<OrderingStatus>> {
  return call(fetchImpl, '/api/ordering/sync', { method: 'POST' }, OrderingStatusSchema);
}

export type SaveResult = { ok: true; link: OrderingLink } | { ok: false; status: number; issues: string[] };

/** Save the current Game's link. A 400 comes back with the cloud's issues (the form shows its own, from the same check). */
export async function saveLink(fetchImpl: OrderingFetch, body: Record<string, unknown>): Promise<SaveResult> {
  let response: Response;
  try {
    response = await fetchImpl('/api/ordering/link', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    return { ok: false, status: 0, issues: [] };
  }
  const json: unknown = await response.json().catch(() => null);
  const parsed = LinkSaveSchema.safeParse(json);
  if (!parsed.success) return { ok: false, status: response.ok ? 0 : response.status, issues: [] };
  return parsed.data.ok ? { ok: true, link: parsed.data.link } : { ok: false, status: response.status, issues: parsed.data.issues };
}

/** The pickers' choices: the environment's events and, for an event, its menu entries. */
export function fetchChoices(fetchImpl: OrderingFetch, environment: ComandesEnvironment, eventId: string | null): Promise<Answer<Choices>> {
  const query = new URLSearchParams({ environment, ...(eventId !== null && eventId !== '' ? { eventId } : {}) });
  return call(fetchImpl, `/api/ordering/choices?${query.toString()}`, { method: 'GET' }, ChoicesSchema);
}
