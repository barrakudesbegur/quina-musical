// A cloud-served page that moves to the cloud's newer build by itself (live-update.ts has the rules; the user, 5 Dec
// 2026: "if they have to reload the site, they must do it ... even if the players dont refresh the screen"). It reads
// its own build from the page's `<meta name="quina-build">` (the deploy stamps it: apps/cloud/scripts/stamp.ts) and
// hears of the cloud's in two ways: `served()`, from a socket that names it (the phones' feed snapshot), and its own
// look at /version.json (no-cache: a 304 while it's the same), when the page shows again, the network comes back, the
// page returns from the back-forward cache, its socket reconnects (`check()`), and every minute or so while on screen.
// A newer build: the page's `prepare` (the player's worker update), then a reload at the first moment its `safe` rule
// allows, each try for one build counted in sessionStorage with growing waits, so an edge still serving the old page
// never makes a loop. An older build (a rollback: `npx wrangler rollback`) counts too, once /version.json still names it
// half a minute later, so a page never goes back for an edge's few seconds of lag. A page the deploy didn't stamp (the
// laptop's relay pages, development) never watches.
import { BUILD_META, BUILD_META_DEPLOYED_AT, isNewerBuild, metaBuild, pageBuildOf, readSiteVersion, SITE_VERSION_PATH, type PageBuild, type SitePage } from '@quina/protocol';
import { checkDue, LIVE_UPDATE, nextCheckInMs, olderSeen, readTries, recordTry, rollbackConfirmed, tryDueAtMs, type Activity, type OlderSeen } from './live-update.ts';

export interface UpdateWatchOptions {
  page: SitePage;
  /** May the page reload now (each app's own rule over what the person is doing)? */
  safe: (activity: Activity) => boolean;
  /** Before the page waits for its moment: the player's new service worker taking over. Settles in a few seconds. */
  prepare?: () => Promise<void>;
  /** Right before the reload: keep what the page shows (the player's drawers). */
  beforeReload?: () => void;
  /** Tests may watch it instead. */
  reload?: () => void;
}

export interface UpdateWatch {
  /** The page's own build. */
  readonly own: PageBuild;
  /** A build the cloud named (a feed's snapshot): moves to it if it is newer, or a confirmed rollback. */
  served(build: PageBuild | null): void;
  /** Look at /version.json now (at most every LIVE_UPDATE.minCheckGapMs): a socket reconnected, say. */
  check(): void;
}

/** The page's own build, from its meta; null on a page the deploy didn't stamp. */
export function ownBuild(doc: Document): PageBuild | null {
  const meta = doc.querySelector(`meta[name="${BUILD_META}"]`);
  return meta ? metaBuild(meta.getAttribute('content'), meta.getAttribute(BUILD_META_DEPLOYED_AT)) : null;
}

function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

const isEditable = (el: Element | null): boolean =>
  el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement ||
  (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color'].includes(el.type)) ||
  (el instanceof HTMLElement && el.isContentEditable);

/** Start watching. Null when the page has no build of its own (never throws). */
export function watchSiteUpdates({ page, safe, prepare, beforeReload, reload = () => location.reload() }: UpdateWatchOptions): UpdateWatch | null {
  const stamped = ownBuild(document);
  if (stamped === null) return null;
  const own: PageBuild = stamped;
  const store = sessionStore();

  // ---- what the person is doing ----------------------------------------------------------------------------------
  let lastInput = performance.now();
  const pointers = new Set<number>();
  const touched = () => (lastInput = performance.now());
  const listen = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', (e) => (pointers.add(e.pointerId), touched()), listen);
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (e) => (pointers.delete(e.pointerId), touched()), listen);
  for (const type of ['keydown', 'input', 'scroll', 'wheel'] as const) window.addEventListener(type, touched, listen);
  const activity = (): Activity => ({
    hidden: document.visibilityState === 'hidden',
    pressing: pointers.size > 0,
    editing: isEditable(document.activeElement),
    sinceInputMs: performance.now() - lastInput,
  });

  // ---- moving to a newer build -------------------------------------------------------------------------------------
  /** The newest build heard of that this page isn't on. */
  let target: PageBuild | null = null;
  let phase: 'idle' | 'waitingTurn' | 'preparing' | 'ready' | 'reloading' = 'idle';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  function begin(): void {
    if (target === null || phase === 'preparing' || phase === 'reloading') return;
    clearTimer();
    const now = Date.now();
    const due = tryDueAtMs(readTries(store?.getItem(LIVE_UPDATE.triesKey) ?? null), target.id, now);
    if (due > now) {
      // This tab already tried this build and is still on its old code (an edge serving the old page): wait its turn.
      phase = 'waitingTurn';
      timer = setTimeout(begin, due - now);
      return;
    }
    phase = 'preparing';
    const ready = () => {
      if (phase !== 'preparing') return;
      phase = 'ready';
      if (poll === null) poll = setInterval(tryReload, LIVE_UPDATE.pollMs);
      tryReload();
    };
    (prepare ? prepare().catch(() => {}) : Promise.resolve()).then(ready, ready);
  }

  function tryReload(): void {
    if (phase !== 'ready' || target === null || !safe(activity())) return;
    phase = 'reloading';
    if (poll !== null) clearInterval(poll);
    poll = null;
    try {
      store?.setItem(LIVE_UPDATE.triesKey, JSON.stringify(recordTry(readTries(store.getItem(LIVE_UPDATE.triesKey)), target.id, Date.now())));
    } catch {
      // A full or blocked store: the reload still runs; without the count a stale edge could bring it back sooner.
    }
    beforeReload?.();
    reload();
  }

  /** An older build seen lately, until it is confirmed as a rollback or the cloud names this page's own again. */
  let older: OlderSeen | null = null;
  let recheck: ReturnType<typeof setTimeout> | null = null;

  function adopt(build: PageBuild): void {
    if (target !== null && target.id === build.id) return;
    target = build;
    begin();
  }

  function served(build: PageBuild | null): void {
    if (build === null) return;
    if (build.id === own.id) {
      older = null; // the cloud serves this page's code: no rollback after all
      return;
    }
    if (isNewerBuild(own, build)) {
      older = null;
      adopt(build);
      return;
    }
    // An older build: an edge's lag right after a deploy, or a rollback. It counts once it is still served a while later.
    const now = Date.now();
    older = olderSeen(older, build.id, now);
    if (rollbackConfirmed(older, now)) {
      adopt(build);
      return;
    }
    if (recheck === null) {
      recheck = setTimeout(() => {
        recheck = null;
        check(true);
      }, LIVE_UPDATE.rollbackConfirmMs - (now - older.sinceMs));
    }
  }

  // ---- asking the cloud --------------------------------------------------------------------------------------------
  let lastCheck: number | null = null;
  function check(force = false): void {
    const now = Date.now();
    if (!force && !checkDue(lastCheck, now)) return;
    lastCheck = now;
    fetch(SITE_VERSION_PATH, { cache: 'no-cache', credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((json: unknown) => served(pageBuildOf(readSiteVersion(json), page)))
      .catch(() => {}); // offline: the network coming back asks again
  }
  const everyFewMinutes = () => {
    setTimeout(() => {
      if (document.visibilityState === 'visible') check();
      everyFewMinutes();
    }, nextCheckInMs(Math.random()));
  };
  everyFewMinutes();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      check();
      return;
    }
    pointers.clear(); // no finger stays on a page in the background
    tryReload(); // a page in the background reloads at once where its rule allows it
  });
  window.addEventListener('online', () => check());
  window.addEventListener('focus', () => check());
  // Back from the back-forward cache: the old page's code, as it was when left.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) check();
  });
  check();
  return { own, served, check: () => check() };
}
