// What a printed card costs now, as comandes sells it (the user, 4 Dec 2026: "make sure they use the prices from
// comandes"): the cloud's public `GET /card-prices.json` reads the current Game's comandes event's menu (its two card
// entries, ordering-config.ts) and answers each type's price, cached at the edge (apps/cloud/src/ordering/http.ts). The
// projector shows these, so the screen never says another price than the bar charges; the cloud sets them in comandes
// from card-types.json's price rules (D403), and comandes is where they are read back.
//
// A type has no price (null) while comandes doesn't sell it to players (off sale, «Durant la quina», sold out) or its
// entry isn't on the menu. While the Game isn't linked to a comandes event, `linked: false`: no prices at all.
// Part of @quina/protocol, read with readCardPrices.
import { CARD_ENTRY_TYPES, type CardEntryType } from './ordering-config.ts';

/** Where the cloud serves it, and the relay too (forwarding to the cloud it is linked to): every screen asks its own origin. */
export const CARD_PRICES_PATH = '/card-prices.json';

/** How long the edge keeps it (`Cache-Control: public, max-age`), in seconds. */
export const CARD_PRICES_MAX_AGE_S = 30;

export type CardPrices =
  | { linked: false }
  | {
      linked: true;
      /** Each card type's price to players now, in cents, or null while comandes doesn't sell it to them. */
      prices: Readonly<Record<CardEntryType, number | null>>;
    };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCents = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** `/card-prices.json` as a screen reads it, or null when it isn't what the cloud serves. Never throws; extra fields are ignored. */
export function readCardPrices(json: unknown): CardPrices | null {
  if (!isRecord(json)) return null;
  if (json.linked === false) return { linked: false };
  if (json.linked !== true || !isRecord(json.prices)) return null;
  const read = json.prices;
  const prices: Partial<Record<CardEntryType, number | null>> = {};
  for (const type of CARD_ENTRY_TYPES) {
    const cents = read[type];
    if (cents !== null && !isCents(cents)) return null;
    prices[type] = cents;
  }
  const { normal, especial } = prices;
  return normal === undefined || especial === undefined ? null : { linked: true, prices: { normal, especial } };
}
