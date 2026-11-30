// What a phone needs to order from the tables through comandes (D401, D404): the cloud's public `GET /ordering.json`,
// cached at the edge (apps/cloud/src/ordering/http.ts). It names the comandes event the current Game points at (D404:
// the rehearsal's Game at comandes's «Assaig» event, the night's at the Quina's), the client key the player sends as
// `Comandes-Client`, the two card entries, and the key for Web Push. Nothing in it is secret: the client key is
// comandes's publishable `cpk_` key, and the secret `csk_` key never leaves the cloud.
//
// While the tech hasn't linked the Game to a comandes event, or has switched the link off, it says `enabled: false`,
// and the player shows no bar corner (plan.md › Player app 1). Part of @quina/protocol, read with readOrderingConfig.

/** Where the cloud serves it. */
export const ORDERING_CONFIG_PATH = '/ordering.json';

/** How long it may be cached, by the edge and by phones (`Cache-Control: public, max-age`), in seconds. */
export const ORDERING_CONFIG_MAX_AGE_S = 30;

/**
 * The printed card types sold as comandes menu entries («Cartró normal», «Cartró especial»): card-types.json ids. comandes
 * keeps the two as separate entries because availability is set per entry (comandes's docs/spec/README.md › quina-musical).
 */
export const CARD_ENTRY_TYPES = ['normal', 'especial'] as const;
export type CardEntryType = (typeof CARD_ENTRY_TYPES)[number];

/** comandes's menu entry id (`ent_…`) for each card type. */
export type CardEntries = Readonly<Record<CardEntryType, string>>;

/** Web Push for the player's orders (agent C's sender): the VAPID public key a phone subscribes with. */
export interface OrderingPush {
  /** The `applicationServerKey`, base64url (RFC 8292). */
  vapidPublicKey: string;
}

/** Ordering is off for this Game: no bar corner. */
export interface OrderingOff {
  enabled: false;
}

/** Ordering is on: the comandes event this Game orders from. */
export interface OrderingOn {
  enabled: true;
  /** comandes's API base, without a trailing slash: `https://comandes.barrakudesbegur.org/v1`. */
  apiBase: string;
  /** comandes's client key, `cpk_…`: every request's `Comandes-Client` header. */
  clientKey: string;
  /** The comandes event, `evt_…`. */
  eventId: string;
  cardEntries: CardEntries;
  /** null while the cloud has no VAPID key: the player offers no «Avisa'm». */
  push: OrderingPush | null;
}

export type OrderingConfig = OrderingOff | OrderingOn;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 300;

/**
 * `/ordering.json` as the player reads it, or null when it isn't what the cloud serves (then the player shows no bar
 * corner, as for `enabled: false`). Never throws; extra fields are ignored, so the cloud may add some later.
 */
export function readOrderingConfig(json: unknown): OrderingConfig | null {
  if (!isRecord(json)) return null;
  const { enabled, apiBase, clientKey, eventId, cardEntries, push } = json;
  if (enabled === false) return { enabled: false };
  if (enabled !== true) return null;
  if (!isText(apiBase) || !isText(clientKey) || !isText(eventId) || !isRecord(cardEntries)) return null;
  const { normal, especial } = cardEntries;
  if (!isText(normal) || !isText(especial)) return null;
  let pushConfig: OrderingPush | null = null;
  if (push !== null) {
    if (!isRecord(push)) return null;
    const { vapidPublicKey } = push;
    if (!isText(vapidPublicKey)) return null;
    pushConfig = { vapidPublicKey };
  }
  return { enabled: true, apiBase, clientKey, eventId, cardEntries: { normal, especial }, push: pushConfig };
}
