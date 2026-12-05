// Ajustos › Notificacions (components/NoticesSettings.svelte; the user, 4 Dec 2026): what holds its switches back. Pure.
import type { PushOffer } from '../ordering/logic/push-offer.ts';

/** A push switch's state, as SongPush (device/song-push.svelte.ts) and OrderPush (ordering/push.svelte.ts) both keep it. */
export interface PushRow {
  readonly offer: PushOffer;
  readonly on: boolean;
  readonly busy: boolean;
  readonly failed: boolean;
}

/** What blocks every switch there: an iPhone's Safari tab (install the app first), or notifications denied; else none. */
export function noticesGate(rows: readonly PushRow[]): 'install' | 'blocked' | null {
  if (rows.some((r) => r.offer === 'install')) return 'install';
  if (rows.some((r) => r.offer === 'blocked')) return 'blocked';
  return null;
}
