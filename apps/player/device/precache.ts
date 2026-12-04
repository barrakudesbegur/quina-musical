// Asks the player's service worker to keep the night's images (logic/precache.ts, sw/player-sw.ts precacheMedia), once
// the app is idle, the catalog has loaded and the plan has come: never on a phone that asks to save data, never where no
// worker runs (development, demos, the laptop's /player/). The browser's JPEG XL support is read the way a <picture>
// would decide: by decoding a 1-pixel JPEG XL, never by the user agent.
import { PRECACHE_MESSAGE } from '../sw/routing.ts';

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
export function savingData(): boolean {
  return Reflect.get(Reflect.get(navigator, 'connection') ?? {}, 'saveData') === true;
}

/** Hand the list to the active worker (none: nothing happens). */
export async function precacheNightMedia(urls: readonly string[]): Promise<void> {
  if (!('serviceWorker' in navigator) || urls.length === 0 || savingData()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  registration?.active?.postMessage({ type: PRECACHE_MESSAGE, urls: [...urls] });
}
