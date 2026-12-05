// Where a song's cover comes from (D4, components-v2.md § 5): the plain names the relay serves, or on the cloud's player
// a name with the cover's content hash (cover-index.ts). Pure, so the player's precache list (apps/player/logic/
// precache.ts) builds the same URLs as Cover.svelte and the projector's coverElement (components/cover.ts).
import { coverUrl } from './catalog.ts';
import type { CoverKeys } from './cover-index.ts';

/** Where an app's covers are served from: the relay serves only the JPEGs; production adds a JPEG XL of each. */
export interface CoverSource {
  base: string;
  jxl: boolean;
  /**
   * The cloud's player: each song's cover under a name with its content's hash, `<keyed.base><id>.<key>.jpg|jxl`
   * (data/cover-index.ts: the page carries the index); a song the index doesn't name has no cover. Absent: the plain
   * names, `<base><id>.jpg` (the relay, the projector pages).
   */
  keyed?: CoverKeys | null;
}

export const DEFAULT_COVER_SOURCE: CoverSource = { base: '/covers/', jxl: false };

/** Whose cover: a round's song by its id, or a music track's own file (a JPEG the relay serves; its path from the state). */
export type CoverOf = number | { src: string };

/**
 * The cover's files: the JPEG always, the JPEG XL only where the server has it (a song's; a track's is a JPEG only).
 * Null for a song the source's index doesn't name (no cover: the fallback shows).
 */
export function coverFiles(of: CoverOf, source: CoverSource = DEFAULT_COVER_SOURCE): { jpg: string; jxl: string | null } | null {
  if (typeof of !== 'number') return { jpg: of.src, jxl: null };
  const keyed = source.keyed ?? null;
  if (keyed !== null) {
    const key = keyed.keys.get(of);
    if (key === undefined) return null;
    return { jpg: coverUrl(of, keyed.base, 'jpg', key), jxl: source.jxl ? coverUrl(of, keyed.base, 'jxl', key) : null };
  }
  return { jpg: coverUrl(of, source.base, 'jpg'), jxl: source.jxl ? coverUrl(of, source.base, 'jxl') : null };
}

