// A request for a static file the deploy doesn't have (wrangler.jsonc `not_found_handling: "none"`: Cloudflare then runs
// the Worker). Pure, so the rule is tested on its own (test/node/static-miss.test.ts).
//
// Until 3 Dec the SPA fallback answered every miss with the player's page, 200 text/html: a page from one deploy asking
// for a hashed /assets/ file only another deploy has got HTML for its module, and the phone showed a blank page (version
// ec1c5af1, rolled back); a missing /cards/cards.json read as HTML the same way (30 Nov). Now a miss is the player's page
// only when it is a page (a card link /26/123, a table link /26/t/k7m2q, last year's links): a build file, the cards,
// a cover, an icon, anything with a file extension or asked for as a script, stylesheet, image or font answers 404,
// never cached, so the browser's error is a plain failed load (the page's recovery reloads once, the service worker
// falls back to its copy) and no cache ever keeps HTML under a file's name.

/** The Worker's own paths (wrangler.jsonc `run_worker_first`) and the static folders: never the player's page. */
export const NEVER_THE_PAGE = ['/assets/', '/cards/', '/covers/', '/intervalcovers/', '/holdcovers/', '/icons/', '/media/', '/api/', '/ws/', '/mac/', '/hooks/', '/push/', '/feed/', '/.well-known/'] as const;

/** `Sec-Fetch-Dest` values of a subresource: a file, never a page. ('document', 'iframe' and fetch()'s 'empty' are not.) */
const FILE_DESTINATIONS = new Set(['script', 'style', 'image', 'font', 'audio', 'video', 'track', 'worker', 'sharedworker', 'serviceworker', 'manifest', 'object', 'embed', 'audioworklet', 'paintworklet', 'xslt', 'json']);

/** A last path segment with a file extension (`player-B-FZgBzW.js`, `cards.json`, `17.jxl`). */
const FILE_NAME = /\.[a-z0-9]{1,12}$/i;

export type StaticMiss = 'page' | 'notFound';

/** What a request that matched no static file gets: the player's page, or 404. */
export function staticMiss(method: string, pathname: string, fetchDest: string | null): StaticMiss {
  if (method !== 'GET' && method !== 'HEAD') return 'notFound';
  if (fetchDest && FILE_DESTINATIONS.has(fetchDest.toLowerCase())) return 'notFound';
  if (NEVER_THE_PAGE.some((prefix) => pathname === prefix.replace(/\/$/, '') || pathname.startsWith(prefix))) return 'notFound';
  const last = pathname.slice(pathname.lastIndexOf('/') + 1);
  return FILE_NAME.test(last) ? 'notFound' : 'page';
}

/** A missing file's answer: never kept by a browser, a service worker or Cloudflare's cache, never HTML. */
export const MISSING_FILE_HEADERS = Object.freeze({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
