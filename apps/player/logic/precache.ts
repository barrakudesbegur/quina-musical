// The night's images the phone keeps for itself (the user, 4 Dec 2026: "it should download the covers in the background,
// so they dont show loading the first time user sees them. maybe there are other assets worth precaching"): every cover
// of the repertoire and the plan's sponsor logos, each in the one format this browser shows (the <picture>'s choice:
// JPEG XL where it decodes it, a feature test, else the JPEG cover or the PNG logo; never WebP). The build's own files
// (fonts, the ninos, the stickers, the illustrations) are kept by the worker as it installs (__QUINA_PRECACHE__).
//
// Which, and when (17 Dec 2026): the covers' sheet (26 KB, data/cover-index.ts) and the phone's own cards' covers come at once; the rest trickles, one image every couple of
// seconds from a start of its own. A first visit is 5 MB, nearly all of it these images, and as the doors open hundreds
// of phones make one together, on the mobile cells the laptop's hotspot and the card payments are on. What is on screen
// never waits for this: it asks for its own images (an <img>), and what the screen already fetched costs nothing here.
// The order says nothing of the Game: it comes from the printed cards and the round's public side, never from a Spin.
// Pure: the page (device/precache.ts) and the cloud's load test bring the fetching, the keeping and the clock.
import { coverFiles, coverSheet, type CoverSource } from '../../../packages/ui/data/cover-source.ts';
import type { Catalog } from '../../../packages/ui/data/catalog.ts';
import { imageSources } from '../../../packages/ui/data/media.ts';
import type { PublicPlan } from '../../../packages/ui/plan.ts';

export interface NightMedia {
  catalog: Pick<Catalog, 'cards' | 'songs'>;
  plan: Pick<PublicPlan, 'sponsors'> | null;
  /** The phone's cards: their songs' covers come at once. */
  ownCards: readonly number[];
  /** The songs of the round in play or coming (its card type's side, all of them): the first of the rest. */
  roundSongs: readonly number[];
  /** Where the covers are served (the page's CoverSource: on the cloud, by their content's hash). */
  covers: CoverSource;
  /** The browser shows JPEG XL. */
  jxl: boolean;
}

export interface NightImageList {
  /** The covers' sheet (every cover, tiny), then the phone's own cards' covers. */
  own: string[];
  /** Every other cover, the round's first, then the logos. */
  rest: string[];
}

export function nightImages({ catalog, plan, ownCards, roundSongs, covers: source, jxl }: NightMedia): NightImageList {
  const cover = (id: number): string[] => {
    const files = coverFiles(id, { ...source, jxl });
    return files === null ? [] : [(jxl ? files.jxl : null) ?? files.jpg];
  };
  const sheet = coverSheet({ ...source, jxl });
  const own = new Set(ownCards.flatMap((id) => catalog.cards.get(id)?.sides.flatMap((s) => s.lines.flat()) ?? []).flatMap(cover));
  const others = [...roundSongs, ...[...catalog.songs.keys()].sort((a, b) => a - b)].flatMap(cover);
  const logos = (plan?.sponsors ?? []).flatMap((s) => {
    if (!s.logo) return [];
    const { jxl: jxlPath, src } = imageSources(s.logo);
    return [jxl && jxlPath !== null ? jxlPath : src];
  });
  return { own: [...(sheet ? [sheet.jxl ?? sheet.jpg] : []), ...own], rest: [...new Set([...others, ...logos])].filter((url) => !own.has(url)) };
}

/**
 * The trickle's pace. 2026's rest is about 190 images of 20 KB (JPEG XL; 38 KB without it): one every 2.5 s is 65 kbit/s a
 * phone, 26 Mbit/s for 400 at once, over in 8 minutes.
 */
export const TRICKLE = Object.freeze({
  /** The first of the rest, this long after the page opens at most: at random, so a room that opens together spreads. */
  startWithinMs: 60_000,
  /** …or this, on a phone that has some already (a page opened again for a moment still gets on with it). */
  resumeWithinMs: 5_000,
  /** Between one image and the next: at random within these. */
  gapMs: [1_500, 3_500] as const,
  /** An image that didn't come (offline, a cloud that's down): the next try, at random within these. */
  retryMs: [10_000, 30_000] as const,
  /** Everything is here: how often it looks for something new (a plan with another logo). */
  idleMs: 15_000,
});

export interface TricklePort {
  /** What to keep now (null: the cards haven't loaded); read again before every image, so a card added goes first. */
  wanted(): NightImageList | null;
  /** The images kept already. */
  kept(): Promise<Iterable<string>>;
  /** Fetch one at low priority and keep it: `gone` (an answer, but no image: not asked again) or `failed` (no answer). */
  keep(url: string): Promise<'kept' | 'gone' | 'failed'>;
  /** The phone asks to save data: nothing is fetched meanwhile. */
  savingData(): boolean;
  now(): number;
  random(): number;
  sleep(ms: number): Promise<void>;
}

/**
 * Keeps the night's images until `signal` aborts. The page drives it, not the service worker: a browser stops a worker
 * soon after its last event (Safari within the minute), far short of these minutes. A page put away just pauses: what
 * was kept stays kept, and the page goes on from there when it shows, or the next one does.
 */
export async function trickle(port: TricklePort, signal: AbortSignal): Promise<void> {
  const within = ([from, to]: readonly [number, number]): number => from + port.random() * (to - from);
  const have = new Set(await port.kept());
  const restAtMs = port.now() + port.random() * (have.size > 0 ? TRICKLE.resumeWithinMs : TRICKLE.startWithinMs);
  /** Those that didn't come at their last try: the others go first. */
  const failed = new Set<string>();
  while (!signal.aborted) {
    const wanted = port.savingData() ? null : port.wanted();
    const next = (urls: readonly string[] | undefined) => urls?.find((url) => !have.has(url) && !failed.has(url));
    const own = next(wanted?.own);
    const url = own ?? (port.now() >= restAtMs ? next(wanted?.rest) : undefined);
    if (url === undefined) {
      const whole = wanted !== null && failed.size === 0 && wanted.rest.every((u) => have.has(u));
      failed.clear();
      await port.sleep(whole ? TRICKLE.idleMs : TRICKLE.gapMs[0]);
      continue;
    }
    const outcome = await port.keep(url);
    if (outcome === 'failed') {
      failed.add(url);
      await port.sleep(within(TRICKLE.retryMs));
      continue;
    }
    have.add(url);
    if (own === undefined) await port.sleep(within(TRICKLE.gapMs));
  }
}
