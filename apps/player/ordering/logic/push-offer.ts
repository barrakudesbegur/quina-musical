// Which «Avisa'm» row the Order page shows (UX.md § 9's table), from what the browser can do. Pure.
// - Android Chrome (a tab or the app), desktops, an iPhone's Home Screen app (iOS 16.4+): the switch.
// - An iPhone's Safari (or another browser's) tab: Web Push is for Home Screen apps only, so «Instal·la l'app per
//   rebre l'avís ›», which opens the install steps; no switch.
// - Notifications denied: the page can't ask again, so the line that says where to change it; no switch.
// - No push at all (an in-app browser, a page with no service worker: development, demos, the laptop's /player/), or
//   no VAPID key from the cloud: no row.

export type PushOffer = 'switch' | 'install' | 'blocked' | 'none';

export interface PushFacts {
  /** The cloud's VAPID public key (`/ordering.json`'s `push`), or null: pushes are off. */
  readonly key: string | null;
  /** An iPhone or an iPad (logic/install.ts installPlatform). */
  readonly ios: boolean;
  /** Running as the installed app. */
  readonly standalone: boolean;
  /** The player's service worker is registered (only at the cloud's root, over HTTPS). */
  readonly worker: boolean;
  /** `PushManager` and `Notification` exist. */
  readonly pushApi: boolean;
  readonly permission: NotificationPermission;
}

export function pushOffer(facts: PushFacts): PushOffer {
  if (facts.key === null) return 'none';
  if (facts.ios && !facts.standalone) return 'install';
  if (!facts.worker || !facts.pushApi) return 'none';
  return facts.permission === 'denied' ? 'blocked' : 'switch';
}
