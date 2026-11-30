// The printed card types' prices, as the cloud reads them for the sale windows (D403): card-types.json, the file apps/cards
// writes beside cards.json and every screen reads (D64: each type's `priceRule`, the protocol's roundCardPrice). The deploy
// copies the night's repertoire's to dist/cards/ (scripts/assets.ts), and the GameRoom reads that static file through the
// Worker's assets binding (wrangler.jsonc `assets.binding`), so the cloud's prices are the projector's and the phones'.
// Only the fields prices need are read; the rest (names, colours, sides) is the screens'.
import * as z from 'zod';
import type { CardTypePrice } from '@quina/protocol';

/** Where the static file is served (the Worker's assets, as phones fetch it). */
export const CARD_TYPES_PATH = '/cards/card-types.json';

const CardTypesFile = z
  .array(
    z.looseObject({
      type: z.string().min(1),
      priceCents: z.number().int().nonnegative().nullable().optional(),
      priceRule: z.enum(['perRegularRound', 'fixed']).optional(),
    }),
  )
  .min(1);

export type CardTypePrices = { ok: true; prices: ReadonlyMap<string, CardTypePrice> } | { ok: false; problem: string };

/** card-types.json's price rules by card type, or why they can't be read. */
export function readCardTypePrices(json: unknown): CardTypePrices {
  const parsed = CardTypesFile.safeParse(json);
  if (!parsed.success) return { ok: false, problem: 'card-types.json is not what apps/cards writes' };
  const prices = new Map<string, CardTypePrice>();
  for (const t of parsed.data) prices.set(t.type, { priceCents: t.priceCents ?? null, ...(t.priceRule === undefined ? {} : { priceRule: t.priceRule }) });
  return { ok: true, prices };
}

/** Read the file through `fetchAsset` (the assets binding). A missing file answers the player's page (the SPA fallback), which isn't JSON. */
export async function loadCardTypePrices(fetchAsset: (path: string) => Promise<Response>): Promise<CardTypePrices> {
  let json: unknown;
  try {
    const response = await fetchAsset(CARD_TYPES_PATH);
    if (!response.ok) return { ok: false, problem: `card-types.json: HTTP ${String(response.status)}` };
    json = await response.json();
  } catch {
    return { ok: false, problem: 'card-types.json is missing or not JSON (deployed without the repertoire’s cards?)' };
  }
  return readCardTypePrices(json);
}
