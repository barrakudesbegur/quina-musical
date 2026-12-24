// The browser's side of keeping the night's images (logic/precache.ts decides which and when): the page fetches them, into
// the cache its service worker answers covers and logos from (sw/player-sw.ts mediaFirst), only where that worker runs
// (never in development, demos, or the laptop's /player/). The browser's JPEG XL support is read the way a <picture>
// would decide: by decoding a 1-pixel JPEG XL, never by the user agent.
import { isNightMedia, MEDIA_CACHE } from '../sw/routing.ts';
import { trickle, type NightImageList } from '../logic/precache.ts';

/** A 1 × 1 JPEG XL (cjxl, lossless). */
const PIXEL_JXL = 'data:image/jxl;base64,/woAELASCAAQACwASxiLFcJJQU5/+gM=';

/** Whether this browser decodes JPEG XL: a feature test, never the user agent (Chrome 155 and later, Firefox 158, Safari
 * 17 and later do; Chrome 131–154, our floor's, don't). */
export function showsJxl(): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth === 1);
    img.onerror = () => resolve(false);
    img.src = PIXEL_JXL;
  });
}

/** The phone asks to save data (Chrome's Save-Data; Safari has no such signal). */
function savingData(): boolean {
  return Reflect.get(Reflect.get(navigator, 'connection') ?? {}, 'saveData') === true;
}

/** A network answer worth keeping: a plain same-origin image. */
const isImage = (response: Response): boolean => response.ok && response.type === 'basic' && !response.redirected;

/**
 * Keep `wanted()`'s images, at the trickle's pace, for as long as the page lives. `all` is the list once it is whole (the
 * cards and the plan are both here), null before: what it doesn't name any more goes (a new repertoire, a cover prepared
 * again, another logo). `onKept` hears each one kept, those from an earlier visit first.
 */
export async function keepNightImages({ wanted, all, onKept }: { wanted: () => NightImageList | null; all: () => NightImageList | null; onKept: (path: string) => void }): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.ready; // the build's own files are kept by then; with no worker it never comes
  const cache = await caches.open(MEDIA_CACHE);
  const pathOf = (url: string): string => new URL(url, location.origin).pathname;
  let swept = false;
  const sweep = async (): Promise<void> => {
    const list = all();
    if (swept || list === null) return;
    swept = true;
    const named = new Set([...list.own, ...list.rest]);
    for (const request of await cache.keys()) if (!named.has(pathOf(request.url))) await cache.delete(request);
  };
  await trickle(
    {
      wanted,
      kept: async () => {
        const paths = (await cache.keys()).map((request) => pathOf(request.url));
        paths.forEach(onKept);
        return paths;
      },
      keep: async (url) => {
        await sweep();
        if (!isNightMedia(url)) return 'gone';
        // Low priority: what the screen asks for goes first. One the screen already fetched comes from the HTTP cache.
        const response = await fetch(url, { priority: 'low' }).catch(() => null);
        if (response === null || response.status >= 500) return 'failed';
        if (!isImage(response)) return 'gone';
        // No room left on the phone: it goes without this one.
        return cache.put(url, response).then(
          () => {
            onKept(url);
            return 'kept';
          },
          () => 'gone',
        );
      },
      savingData,
      now: () => performance.now(),
      random: Math.random,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    new AbortController().signal,
  );
}
