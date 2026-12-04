// The cards' prices on comandes for the laptop's screens (the projector pages and the show page's stage, the phones on
// the hotspot): `GET /card-prices.json` here is the linked cloud's own (protocol card-prices.ts), forwarded, so every
// screen asks its own origin and a laptop shows the prices of the cloud it is linked to, never another's (the lead's
// review, 4 Dec 2026: the stage used to ask production from every local run). The cloud is the one the cloud link
// (apps/cloud/laptop/link.ts) is connected to: its `status.json` in the link folder names it (`cloudOrigin`), and is
// rewritten every 5 s while the link runs. No link (no status, or one older than `CARD_PRICES_RELAY.linkStaleMs`), a
// cloud that doesn't answer within `timeoutMs`, or an answer that isn't the cloud's: 502, never kept, so the screens
// show no price rather than an old one.
import fs from 'node:fs';
import path from 'node:path';
import { readCardPrices, CARD_PRICES_PATH } from '@quina/protocol';

export const CARD_PRICES_RELAY = Object.freeze({
  /** The link writes its status every 5 s: older than this, the link isn't running. */
  linkStaleMs: 30_000,
  /** The cloud's answer, at most this long: a screen gets its 502 quickly when the venue is offline. */
  timeoutMs: 3000,
});

/** The cloud the link is connected to (`https://…`, or plain http for a local cloud), or null: no link running. */
export function linkedCloudOrigin(linkDir: string, nowMs: number): string | null {
  let status: unknown;
  try {
    status = JSON.parse(fs.readFileSync(path.join(linkDir, 'status.json'), 'utf8'));
  } catch {
    return null;
  }
  if (typeof status !== 'object' || status === null) return null;
  const cloudOrigin: unknown = Reflect.get(status, 'cloudOrigin');
  const updatedAtMs: unknown = Reflect.get(status, 'updatedAtMs');
  if (typeof cloudOrigin !== 'string' || typeof updatedAtMs !== 'number' || nowMs - updatedAtMs > CARD_PRICES_RELAY.linkStaleMs) return null;
  try {
    const url = new URL(cloudOrigin);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === cloudOrigin ? cloudOrigin : null;
  } catch {
    return null;
  }
}

export interface RelayAnswer {
  status: number;
  body: string;
}

/** `/card-prices.json` for the laptop's screens: the linked cloud's answer, checked, or a 502 saying why. */
export async function relayCardPrices(linkDir: string, fetchFn: typeof fetch = fetch, nowMs: number = Date.now()): Promise<RelayAnswer> {
  const origin = linkedCloudOrigin(linkDir, nowMs);
  if (origin === null) return { status: 502, body: JSON.stringify({ error: 'no cloud link running' }) };
  try {
    const response = await fetchFn(`${origin}${CARD_PRICES_PATH}`, { signal: AbortSignal.timeout(CARD_PRICES_RELAY.timeoutMs), redirect: 'manual' });
    if (!response.ok) return { status: 502, body: JSON.stringify({ error: `the cloud answered HTTP ${String(response.status)}` }) };
    const prices = readCardPrices(await response.json());
    if (prices === null) return { status: 502, body: JSON.stringify({ error: 'the cloud answered something else' }) };
    return { status: 200, body: JSON.stringify(prices) };
  } catch {
    return { status: 502, body: JSON.stringify({ error: 'the cloud could not be reached' }) };
  }
}
