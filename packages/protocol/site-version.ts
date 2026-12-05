// Which build of each page the cloud serves now, so a page that stays open moves to a new deploy by itself (the user,
// 5 Dec 2026: "if we make a hotfix during the event ALL phones must get the update as soon as possible, even if the
// players dont refresh the screen"). The deploy's assembly (apps/cloud/scripts/assets.ts) gives every page it serves an
// id of its files (the same code keeps the same id) and the deploy's time, writes both into the page's HTML as
// `<meta name="quina-build">`, and lists them in `/version.json` (served no-cache). A page compares the cloud's with its
// own: from `/version.json`, and for the phones from the public feed's snapshot too (PublicSnapshot.build, which the
// GameRoom reads from the same file). The laptop's relay serves the pages unstamped: they update with the Mac app.
// Part of @quina/protocol: the cloud writes it, the pages read it. Pure.

/** Where the cloud serves the site's version (static, `Cache-Control: no-cache`, revalidated by its ETag). */
export const SITE_VERSION_PATH = '/version.json';

/** The `<meta name>` that carries a page's own build: `content` is its id, `data-deployed-at-ms` the deploy's time. */
export const BUILD_META = 'quina-build';
export const BUILD_META_DEPLOYED_AT = 'data-deployed-at-ms';

/** The pages the cloud serves, by the app that makes each (the projector is apps/stage's page at /projector/). */
export const SITE_PAGES = ['player', 'projector', 'console', 'admin'] as const;
export type SitePage = (typeof SITE_PAGES)[number];

/** One page's build: an id of its files (12 hex) and when the deploy that serves it was assembled (epoch ms). */
export interface PageBuild {
  id: string;
  deployedAtMs: number;
}

/** `/version.json`: the deploy's time and each page's id. */
export interface SiteVersion {
  deployedAtMs: number;
  pages: Partial<Record<SitePage, string>>;
}

const BUILD_ID = /^[0-9a-f]{12}$/;

export const isBuildId = (value: unknown): value is string => typeof value === 'string' && BUILD_ID.test(value);
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `/version.json` as a page or the GameRoom reads it, or null when it isn't one. Unknown pages are left out. */
export function readSiteVersion(json: unknown): SiteVersion | null {
  if (!isRecord(json) || !isTime(json.deployedAtMs) || !isRecord(json.pages)) return null;
  const pages: Partial<Record<SitePage, string>> = {};
  for (const page of SITE_PAGES) {
    const id = json.pages[page];
    if (isBuildId(id)) pages[page] = id;
  }
  return { deployedAtMs: json.deployedAtMs, pages };
}

/** One page's build in a site version, or null when the version doesn't name it. */
export function pageBuildOf(version: SiteVersion | null, page: SitePage): PageBuild | null {
  const id = version?.pages[page];
  return version && id ? { id, deployedAtMs: version.deployedAtMs } : null;
}

/** A build as it comes from elsewhere (the feed's snapshot, the meta's attributes), checked; null when it isn't one. */
export function readPageBuild(json: unknown): PageBuild | null {
  return isRecord(json) && isBuildId(json.id) && isTime(json.deployedAtMs) ? { id: json.id, deployedAtMs: json.deployedAtMs } : null;
}

/** The meta's attributes as a build: `content` and `data-deployed-at-ms`; null on a page the deploy didn't stamp. */
export function metaBuild(content: string | null, deployedAt: string | null): PageBuild | null {
  return readPageBuild({ id: content, deployedAtMs: deployedAt === null ? null : Number(deployedAt) });
}

/**
 * Should a page on `own` move to `served` at once? Only to other code (another id) from a later deploy: an edge still
 * serving the previous deploy's `/version.json` for a moment never sends a page back to the older code, and a deploy
 * that changed nothing of a page (the same id) never reloads it. A page with no build of its own (unstamped) never
 * moves. (An older build that stays served, a rollback, is the page's own call: packages/ui/client/update-watch.ts.)
 */
export function isNewerBuild(own: PageBuild | null, served: PageBuild | null): served is PageBuild {
  return own !== null && served !== null && served.id !== own.id && served.deployedAtMs > own.deployedAtMs;
}
