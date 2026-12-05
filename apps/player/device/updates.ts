// The installable app's updates (D222; apps/player/README.md "Updates and offline"; the user, 5 Dec 2026: "i want the
// cache and service worker to update as soon as theres an update, if they have to reload the site, they must do it").
// Registers the service worker (/player-sw.js, scope /, updateViaCache 'none', so the browser never takes the worker from
// its HTTP cache), and moves the page to the cloud's newer build by itself (packages/ui/client/update-watch.ts): the
// feed's snapshot names the build (`served`), and the page looks at /version.json when it shows again and every minute.
// On a newer build the worker updates first (it installs, skips waiting and takes over; the reload waits 2 s at most for
// it), then the page reloads at the first moment logic/update-gate.ts allows, keeping what it showed
// (logic/update-restore.ts). The player's build covers its worker too (apps/cloud/scripts/assets.ts), so a new worker
// always comes with a reload.
//
// Only where the cloud serves the app, at the site's root over HTTPS: never in development, a demo, or the laptop's
// /player/ pages (a LAN page over plain http can't have a worker anyway, and the deploy stamps only the cloud's pages).
import type { Activity } from '../../../packages/ui/client/live-update.ts';
import { watchSiteUpdates, type UpdateWatch } from '../../../packages/ui/client/update-watch.ts';
import { PLAYER_CONFIG } from '../config.ts';
import { reloadVerdict, type PlayerMoment } from '../logic/update-gate.ts';

const CONFIG = PLAYER_CONFIG.update;

export interface UpdateOptions {
  /** What the app is doing, for the reload's gate. */
  moment: () => PlayerMoment;
  /** Right before the reload: keep what the page shows. */
  beforeReload: () => void;
}

/** Is this page the cloud's player, at the site's root (not the laptop's /player/ pages)? */
export const servedAtRoot = (pathname: string): boolean => !pathname.startsWith(PLAYER_CONFIG.devBase);

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Start following the app's updates; null where it doesn't (the app works as a plain page). Never throws. */
export function watchUpdates({ moment, beforeReload }: UpdateOptions): UpdateWatch | null {
  if (!('serviceWorker' in navigator) || !window.isSecureContext || !servedAtRoot(location.pathname)) return null;
  const workers = navigator.serviceWorker;
  const registered = workers.register(CONFIG.worker, { scope: CONFIG.scope, updateViaCache: 'none' }).catch((error: unknown) => {
    console.warn('player: the service worker did not register', error);
    return null;
  });

  /** The new worker before the reload: asked for now, and given CONFIG.workerWaitMs to take over (it skips waiting). */
  async function prepare(): Promise<void> {
    const registration = await registered;
    if (registration === null) return;
    const takenOver = new Promise<void>((resolve) => workers.addEventListener('controllerchange', () => resolve(), { once: true }));
    const updated = registration
      .update()
      .then(() => ((registration.installing ?? registration.waiting) !== null ? takenOver : undefined))
      .catch(() => undefined); // offline: the reload's own navigation asks for it again
    await Promise.race([updated, delay(CONFIG.workerWaitMs)]);
  }

  return watchSiteUpdates({
    page: 'player',
    safe: (activity: Activity) => reloadVerdict(moment(), activity, CONFIG.quietMs) === 'now',
    prepare,
    beforeReload,
  });
}
