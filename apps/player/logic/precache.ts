// The night's images the service worker keeps in the background (the user, 4 Dec 2026: "it should download the covers
// in the background, so they dont show loading the first time user sees them. maybe there are other assets worth
// precaching"; sw/player-sw.ts precacheMedia): every cover of the repertoire, the phone's own cards' first, then the
// plan's sponsor logos, each in the one format this browser shows (the <picture>'s choice: JPEG XL where it decodes
// it, a feature test, else the JPEG cover or the PNG logo; never WebP). The build's own files (fonts, the ninos, the stickers, the
// illustrations) are kept by the worker as it installs (__QUINA_PRECACHE__). Pure.
import { coverFiles, type CoverSource } from '../../../packages/ui/data/cover-source.ts';
import type { Catalog } from '../../../packages/ui/data/catalog.ts';
import { imageSources } from '../../../packages/ui/data/media.ts';
import type { PublicPlan } from '../../../packages/ui/plan.ts';

export interface NightMedia {
  catalog: Pick<Catalog, 'cards' | 'songs'>;
  plan: Pick<PublicPlan, 'sponsors'> | null;
  /** The phone's cards: their songs' covers come first. */
  ownCards: readonly number[];
  /** Where the covers are served (the page's CoverSource: on the cloud, by their content's hash). */
  covers: CoverSource;
  /** The browser shows JPEG XL. */
  jxl: boolean;
}

export function nightMediaUrls({ catalog, plan, ownCards, covers: source, jxl }: NightMedia): string[] {
  const own = ownCards.flatMap((id) => catalog.cards.get(id)?.sides.flatMap((s) => s.lines.flat()) ?? []);
  const songs = [...new Set([...own, ...[...catalog.songs.keys()].sort((a, b) => a - b)])];
  const covers = songs.flatMap((id) => {
    const files = coverFiles(id, { ...source, jxl });
    return files === null ? [] : [(jxl ? files.jxl : null) ?? files.jpg];
  });
  const logos = (plan?.sponsors ?? []).flatMap((s) => {
    if (!s.logo) return [];
    const { jxl: jxlPath, src } = imageSources(s.logo);
    return [jxl && jxlPath !== null ? jxlPath : src];
  });
  return [...new Set([...covers, ...logos])];
}
