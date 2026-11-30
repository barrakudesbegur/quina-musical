// The phones' /ordering.json in D1 (D401, D404): the current Game's comandes link as phones get it, mirrored by the
// GameRoom (room.ts) into one row of quina-ordering's `ordering_config` (migrations/ordering/0002,
// public-config-store.ts), and served by the Worker from there (http.ts), so the phones' config never wakes the
// GameRoom: on a day its Durable Object rows are spent, Cloudflare refuses even its reads (the 30 Nov outage), and the
// bar corner must not go with it. Pure: what the row holds, and what phones get from it.
//
// The row holds the config without the VAPID key: the Worker adds that from its env, so a new key needs no write.
import type { OrderingConfig, OrderingOn } from '@quina/protocol';
import type { OrderingLink } from './link.ts';

/** /ordering.json as the GameRoom mirrors it: everything but `push`. */
export type PublicOrderingConfig = { enabled: false } | Omit<OrderingOn, 'push'>;

/** What phones get for a Game's link: its event while the link is on, else ordering off. Pure. */
export function publicConfigOf(link: OrderingLink | null): PublicOrderingConfig {
  if (link?.enabled !== true) return { enabled: false };
  return { enabled: true, apiBase: link.apiBase, clientKey: link.clientKey, eventId: link.eventId, cardEntries: link.cardEntries };
}

/** /ordering.json: the stored config with the Worker's VAPID key (none, or an empty var: `push: null`). Pure. */
export function servedConfig(stored: PublicOrderingConfig | null, vapidPublicKey: string | undefined): OrderingConfig {
  if (stored?.enabled !== true) return { enabled: false };
  return { ...stored, push: vapidPublicKey !== undefined && vapidPublicKey !== '' ? { vapidPublicKey } : null };
}
