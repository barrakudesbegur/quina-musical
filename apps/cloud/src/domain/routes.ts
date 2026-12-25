// The Worker's routes, and who may use each. Pure, so the access table is tested on its own. Static files
// (the player app, covers) never reach the Worker: wrangler.jsonc's `run_worker_first` lists only these paths.
import type { AccessRule } from '../access.ts';
import { ORDERING_ROUTES, type OrderingRouteName } from '../ordering/route-table.ts';

export type RouteName = 'feed' | 'projector' | 'show' | 'console' | 'plan' | 'planHistory' | 'upload' | 'uploadJxl' | 'media' | 'sync' | 'games' | 'resume' | 'phones' | 'notice' | 'sounds' | 'ping' | 'laptopKey' | 'lanDns' | 'export' | 'stats' | 'health' | 'macRelease' | 'activity' | 'review' | OrderingRouteName;

export interface Route {
  name: RouteName;
  /** The route only takes WebSocket upgrades. */
  websocket: boolean;
  /** null: public. Otherwise Cloudflare Access, for people and/or service tokens. */
  access: AccessRule | null;
  /** The HTTP methods it takes (WebSocket routes: GET). */
  methods: readonly string[];
}

const GET = ['GET'] as const;

const PEOPLE: AccessRule = { people: true, services: false };
const ANYONE_SIGNED_IN: AccessRule = { people: true, services: true };
const SERVICES: AccessRule = { people: false, services: true };

export const ROUTES: Readonly<Record<string, Route>> = Object.freeze({
  /** Players' phones: the public feed. */
  '/feed': { name: 'feed', websocket: true, access: null, methods: GET },
  /**
   * The online projector screens (D300, the plan's M6): `/projector/?screen=N` served from here speaks the relay protocol
   * as role `drum`, and hears only what a projector draws (protocol projectorMessage). Public, like the feed (U249's
   * default: no login), so it carries nothing the big screen doesn't show.
   */
  '/ws/projector': { name: 'projector', websocket: true, access: null, methods: GET },
  /** The show laptop's cloud link (its Access service token). */
  '/ws/show': { name: 'show', websocket: true, access: SERVICES, methods: GET },
  /** Presenters' and admins' consoles: the relay protocol, through the cloud (organizers). */
  '/ws/console': { name: 'console', websocket: true, access: PEOPLE, methods: GET },
  /** The Game plan: Admin reads it (GET) and saves it whole (PUT, checked with checkGamePlan). */
  // The laptop's service token may read it (a spare laptop's setup fetches it without connecting as the show
  // laptop, which would take over from the one playing) and save it: the edition tool sends the edition's plan up by
  // hand with it (D116, D227), as the link could already do (link.plan). A token of its own for agents is U63.
  // A PUT names the version it was based on (domain/plan-versions.ts): a stale one is refused (409).
  '/api/plan': { name: 'plan', websocket: false, access: ANYONE_SIGNED_IN, methods: ['GET', 'PUT'] },
  /**
   * The plans saves replaced, newest first (time, size, title): GET /api/plan/history, and one of them whole at
   * /api/plan/history/<savedAtMs> (PLAN_HISTORY_ROUTE), to restore it with the edition tool.
   */
  '/api/plan/history': { name: 'planHistory', websocket: false, access: ANYONE_SIGNED_IN, methods: GET },
  /**
   * Admin's media: POST a logo or prize picture (the body is the PNG or JPEG fallback, `?name=` optional; answers
   * its /media/ path and key), GET the list for the picker. The laptop's token too: the edition tool uploads the
   * sponsors' logos with the plan that names them.
   */
  '/api/media': { name: 'upload', websocket: false, access: ANYONE_SIGNED_IN, methods: ['GET', 'POST'] },
  /** The whole edition as JSON: every Game's journal and record (admins). */
  /**
   * The edition's Games (rehearsals, the night), newest first: the Mac app's start sheet lists them (D633), Admin shows
   * which one plays. The laptop's token too.
   */
  '/api/games': { name: 'games', websocket: false, access: ANYONE_SIGNED_IN, methods: GET },
  /**
   * Taking a Game over: `{ gameId }` becomes current and its journal goes to the laptop. The Mac app's start sheet sends
   * it with the laptop's token, before its show starts (D633: one place picks the Game); an organizer may too.
   */
  '/api/resume': { name: 'resume', websocket: false, access: ANYONE_SIGNED_IN, methods: ['POST'] },
  /** Phones following the feed now, and the card numbers they follow (anonymous): Admin's "cards opened on phones". */
  '/api/phones': { name: 'phones', websocket: false, access: PEOPLE, methods: GET },
  /** Admin's banner to every phone: `{ notice: string | null }`, sent (PUT) or read back as phones have it (GET). */
  '/api/notice': { name: 'notice', websocket: false, access: PEOPLE, methods: ['GET', 'PUT'] },
  /** The player app's default for interface sounds: `{ soundsDefault: boolean }` (a player's own choice wins); PUT or GET. */
  '/api/sounds': { name: 'sounds', websocket: false, access: PEOPLE, methods: ['GET', 'PUT'] },
  '/api/export': { name: 'export', websocket: false, access: PEOPLE, methods: GET },
  /** Connections, messages and rows since the GameRoom last woke, today's usage against the free plan's daily limits, and the laptop link's lag (admins, the preflight, the load test). */
  // Counts only (no names, no Queue): the laptop's preflight reads today's usage against the free limits too.
  '/api/stats': { name: 'stats', websocket: false, access: ANYONE_SIGNED_IN, methods: GET },
  /**
   * The activity log (tools/activity/README.md) as NDJSON, a page at a time in key order: `?since=<atMs>&game=<gameId>&src=`
   * filter it, `limit` (≤ 5,000) and `cursor` (the page before's `x-activity-next`) page it. Anonymous rows only, so the
   * laptop's token may read it too: `npm run activity -- export` merges it with the laptop's files.
   */
  '/api/activity': { name: 'activity', websocket: false, access: ANYONE_SIGNED_IN, methods: GET },
  /** Signed in (the laptop's preflight, organizers): the cloud's clock, edition and current Game. */
  '/api/ping': { name: 'ping', websocket: false, access: ANYONE_SIGNED_IN, methods: GET },
  /**
   * The Mac app's cloud key (D382): an organizer's sign-in hands the app the laptop's service token, by a redirect to the
   * app's callback (laptop-key.ts). People only: the token itself must never fetch itself.
   */
  '/api/laptop/key': { name: 'laptopKey', websocket: false, access: PEOPLE, methods: GET },
  /** The DNS of the laptops' https addresses on a hotspot (D684, lan-dns.ts): the laptop's token alone. */
  '/api/lan-dns': { name: 'lanDns', websocket: false, access: SERVICES, methods: ['GET', 'PUT', 'DELETE'] },
  /** Liveness, without waking the GameRoom. */
  '/api/health': { name: 'health', websocket: false, access: null, methods: GET },
  /**
   * The Mac app's stable links (D379, mac-release.ts): Admin's «Descarrega l'app per a Mac» and every app's Sparkle feed
   * redirect to the newest `mac-v<version>` release. Public: anyone may download the app, and Sparkle never signs in.
   */
  '/mac/QuinaMusical.dmg': { name: 'macRelease', websocket: false, access: null, methods: ['GET', 'HEAD'] },
  '/mac/appcast.xml': { name: 'macRelease', websocket: false, access: null, methods: ['GET', 'HEAD'] },
  // ---- Ordering through comandes (D401, D403, D404): /ordering.json and /api/ordering/* (ordering/route-table.ts) ----
  ...ORDERING_ROUTES,
});

/** Uploaded media, by content hash: public and immutable (phones, the projector). WebP: uploads from before JXL. */
export const MEDIA_ROUTE: Route = Object.freeze({ name: 'media', websocket: false, access: null, methods: GET });
const MEDIA_PATH = /^\/media\/([0-9a-f]{32})\.(webp|png|jpg|jxl)$/;

/** One replaced plan, whole: GET /api/plan/history/<savedAtMs>. */
export const PLAN_HISTORY_ROUTE: Route = Object.freeze({ name: 'planHistory', websocket: false, access: ANYONE_SIGNED_IN, methods: GET });
const PLAN_HISTORY_PATH = /^\/api\/plan\/history\/(\d{1,16})$/;

/** Admin attaches the JPEG XL to an uploaded fallback: PUT /api/media/<key>.jxl (the body is the JXL). */
export const MEDIA_JXL_ROUTE: Route = Object.freeze({ name: 'uploadJxl', websocket: false, access: ANYONE_SIGNED_IN, methods: ['PUT'] });
const MEDIA_JXL_PATH = /^\/api\/media\/([0-9a-f]{32})\.jxl$/;

/**
 * The hooks' review and the transition notes (D630): append-only rows per repertoire. GET /api/review/<repertoire> (each
 * song's newest decision, every note), GET /api/review/<repertoire>/hooks/<songId> (that song's rows, newest first),
 * POST /api/review/<repertoire>/hooks/<songId> (one decision, or a restore of an earlier row) and POST
 * /api/review/<repertoire>/notes (one note). The laptop's key (the Mac app, the relay, the agents' pull) and organizers.
 */
export const REVIEW_ROUTE: Route = Object.freeze({ name: 'review', websocket: false, access: ANYONE_SIGNED_IN, methods: ['GET', 'POST'] });
const REVIEW_PATH = /^\/api\/review\/([a-z0-9][a-z0-9_-]{0,39})(?:\/hooks\/([1-9]\d{0,5})|\/(notes))?$/;

/** What a review path names. */
export type ReviewTarget = { repertoire: string; resource: 'state' } | { repertoire: string; resource: 'hook'; songId: number } | { repertoire: string; resource: 'notes' };

export function reviewTarget(pathname: string): ReviewTarget | null {
  const match = REVIEW_PATH.exec(pathname);
  if (!match) return null;
  const [, repertoire = '', songId, notes] = match;
  if (songId) return { repertoire, resource: 'hook', songId: Number(songId) };
  return notes ? { repertoire, resource: 'notes' } : { repertoire, resource: 'state' };
}

/**
 * The repertoire's media in R2 (C3, D248), content-addressed: the laptops only (their service token), never public.
 * `/api/sync` (the overview), `/api/sync/blobs` (a page of the list), `/api/sync/blobs/<sha256>`,
 * `/api/sync/manifests/<repertoire>` and `/api/sync/prune`. Each resource's methods: SYNC_METHODS.
 */
export const SYNC_ROUTE: Route = Object.freeze({ name: 'sync', websocket: false, access: SERVICES, methods: ['GET', 'PUT', 'POST', 'DELETE'] });
const SYNC_PATH = /^\/api\/sync(?:\/(blobs)(?:\/([0-9a-f]{64}))?|\/manifests\/([a-z0-9_-]{1,40})|\/(prune))?$/;

/** What a sync path names. */
export type SyncTarget = { resource: 'overview' } | { resource: 'blobs' } | { resource: 'blob'; sha256: string } | { resource: 'manifest'; repertoire: string } | { resource: 'prune' };

/** The methods each sync resource takes. */
export const SYNC_METHODS: Readonly<Record<SyncTarget['resource'], readonly string[]>> = Object.freeze({
  overview: GET,
  blobs: GET,
  blob: ['GET', 'PUT'],
  manifest: ['GET', 'PUT', 'DELETE'],
  prune: ['POST'],
});

export function findRoute(pathname: string): Route | null {
  if (Object.hasOwn(ROUTES, pathname)) return ROUTES[pathname] ?? null;
  if (SYNC_PATH.test(pathname)) return SYNC_ROUTE;
  if (MEDIA_JXL_PATH.test(pathname)) return MEDIA_JXL_ROUTE;
  if (PLAN_HISTORY_PATH.test(pathname)) return PLAN_HISTORY_ROUTE;
  if (REVIEW_PATH.test(pathname)) return REVIEW_ROUTE;
  return MEDIA_PATH.test(pathname) ? MEDIA_ROUTE : null;
}

/** What a sync path names, or null. */
export function syncTarget(pathname: string): SyncTarget | null {
  const match = SYNC_PATH.exec(pathname);
  if (!match) return null;
  const [, blobs, sha256, repertoire, prune] = match;
  if (sha256) return { resource: 'blob', sha256 };
  if (blobs) return { resource: 'blobs' };
  if (repertoire) return { resource: 'manifest', repertoire };
  return prune ? { resource: 'prune' } : { resource: 'overview' };
}

/** The version in a /api/plan/history/<savedAtMs> path, or null (the list). */
export function planHistoryVersion(pathname: string): number | null {
  const match = PLAN_HISTORY_PATH.exec(pathname);
  return match ? Number(match[1]) : null;
}

/** The media id in a /media/ path, or null. */
export function mediaId(pathname: string): string | null {
  return MEDIA_PATH.exec(pathname)?.[1] ?? null;
}

/** Whether a /media/ path asks for the JPEG XL. */
export function wantsJxl(pathname: string): boolean {
  return MEDIA_PATH.exec(pathname)?.[2] === 'jxl';
}

/** The key in a PUT /api/media/<key>.jxl path, or null. */
export function jxlUploadKey(pathname: string): string | null {
  return MEDIA_JXL_PATH.exec(pathname)?.[1] ?? null;
}
