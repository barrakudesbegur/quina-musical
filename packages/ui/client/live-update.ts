// An open page moving to the cloud's newer build by itself (the user, 5 Dec 2026: "i want the cache and service worker to
// update as soon as theres an update, if they have to reload the site, they must do it ... ALL phones must get the update
// as soon as possible, even if the players dont refresh the screen"). The page learns of a new build from its feed's
// snapshot (phones) or from /version.json (packages/protocol/site-version.ts), then reloads at its first safe moment
// (each app's own rule). The tries for one build are counted in sessionStorage, so a page an edge still serves from the
// old deploy reloads again only after a growing wait: never a loop. Pure: update-watch.ts does the DOM.

export const LIVE_UPDATE = Object.freeze({
  /** `/version.json` is asked at most this often, whatever asks (the page showing again, the network back, a socket). */
  minCheckGapMs: 10_000,
  /** And every this long while the page shows, plus up to `checkJitterMs`, so a room of phones never asks together.
   * Phones hear of a new build on their feed first (a deploy restarts the GameRoom and every snapshot names it); this is
   * the bound when that path fails. A static file answered 304 by its ETag: free (static requests never run the Worker),
   * about 400 phones × 1 a minute. comandes's customer app asks every 5 minutes, with its stream on top. */
  checkEveryMs: 60_000,
  checkJitterMs: 15_000,
  /** After a try for a build that left the page on its old code, the next try waits this long (then the last, again). */
  retryMs: [30_000, 60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000] as readonly number[],
  /** A safe moment is looked for this often while an update waits for one. */
  pollMs: 500,
  /** On screen, how long without a touch, key or scroll counts as a pause to reload in (the projector, the consoles and
   * Admin; the player has its own, apps/player/config.ts). */
  quietMs: 3000,
  /** Where this tab counts its tries (sessionStorage). */
  triesKey: 'quina.update.tries',
  /** An older build than the page's (`npx wrangler rollback` brings an older deploy back) counts once it is still
   * served this long after it was first seen: an edge's lag right after a deploy lasts seconds, a rollback stays. */
  rollbackConfirmMs: 30_000,
});

/** What the person is doing, as every page sees it (update-watch.ts). */
export interface Activity {
  /** The page is in the background. */
  hidden: boolean;
  /** A finger (or the mouse) is down. */
  pressing: boolean;
  /** A text field has the focus. */
  editing: boolean;
  /** Since the last touch, key, typing or scroll. */
  sinceInputMs: number;
}

/** What holds a page's reload, by its own rule (each app says what it is in the middle of). */
export interface ReloadHolds {
  /** Something a reload would lose or break even in the background (a number half typed, a payment): wait until it ends. */
  keep: boolean;
  /** Something worth seeing out on screen (a few seconds: a result on show, a gesture's moment); in the background, no. */
  onScreen: boolean;
}

/**
 * May the page reload now? Never while a text field has the focus or the app keeps something (`keep`); in the
 * background at once; on screen not with a finger down or while `onScreen` holds, and only `quietMs` after the last
 * touch, key or scroll, so it never lands mid-gesture.
 */
export function reloadNow(holds: ReloadHolds, activity: Activity, quietMs: number): boolean {
  if (holds.keep || activity.editing) return false;
  if (activity.hidden) return true;
  if (holds.onScreen || activity.pressing) return false;
  return activity.sinceInputMs >= quietMs;
}

/** An older build than the page's, and since when it has been seen (a rollback, or an edge's lag). */
export interface OlderSeen {
  id: string;
  sinceMs: number;
}

/** The older build seen now: the same one keeps its first sighting, another starts over. */
export const olderSeen = (seen: OlderSeen | null, id: string, nowMs: number): OlderSeen => (seen !== null && seen.id === id ? seen : { id, sinceMs: nowMs });

/** A rollback, not an edge's lag: still served `confirmMs` after it was first seen. */
export const rollbackConfirmed = (seen: OlderSeen, nowMs: number, confirmMs: number = LIVE_UPDATE.rollbackConfirmMs): boolean => nowMs - seen.sinceMs >= confirmMs;

/** This tab's tries to reach one build: which, how many, the last one's time. */
export interface UpdateTries {
  target: string;
  count: number;
  lastAtMs: number;
}

/** The tries as kept (sessionStorage's text), checked; null when none or not ours. */
export function readTries(text: string | null): UpdateTries | null {
  if (!text) return null;
  try {
    const json: unknown = JSON.parse(text);
    if (typeof json !== 'object' || json === null) return null;
    const target: unknown = Reflect.get(json, 'target');
    const count: unknown = Reflect.get(json, 'count');
    const lastAtMs: unknown = Reflect.get(json, 'lastAtMs');
    if (typeof target !== 'string' || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1 || typeof lastAtMs !== 'number' || !Number.isFinite(lastAtMs)) return null;
    return { target, count, lastAtMs };
  } catch {
    return null;
  }
}

/**
 * When the next try for `target` may run: at once for a build this tab hasn't tried, else after the wait for the tries
 * made so far (`retryMs`, its last repeating). A clock that went back counts as due.
 */
export function tryDueAtMs(tries: UpdateTries | null, target: string, nowMs: number, retryMs: readonly number[] = LIVE_UPDATE.retryMs): number {
  if (tries === null || tries.target !== target || tries.lastAtMs > nowMs) return Number.NEGATIVE_INFINITY;
  const wait = retryMs[Math.min(tries.count, retryMs.length) - 1] ?? 0;
  return tries.lastAtMs + wait;
}

/** The tries after one more for `target` now. */
export const recordTry = (tries: UpdateTries | null, target: string, nowMs: number): UpdateTries => ({
  target,
  count: tries !== null && tries.target === target ? tries.count + 1 : 1,
  lastAtMs: nowMs,
});

/** The wait before the next timed check: `checkEveryMs` plus a share of `checkJitterMs` (`random` in [0, 1)). */
export const nextCheckInMs = (random: number): number => LIVE_UPDATE.checkEveryMs + Math.floor(random * LIVE_UPDATE.checkJitterMs);

/** Ask `/version.json` now? At most once per `minGapMs`. */
export const checkDue = (lastCheckMs: number | null, nowMs: number, minGapMs: number = LIVE_UPDATE.minCheckGapMs): boolean =>
  lastCheckMs === null || nowMs - lastCheckMs >= minGapMs || nowMs < lastCheckMs;
