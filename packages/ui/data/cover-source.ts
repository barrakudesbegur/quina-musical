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

/** The covers' sheet (cover-index.ts), every cover tiny in one image, where the source has one. */
export function coverSheet({ keyed, jxl }: CoverSource): { jpg: string; jxl: string | null } | null {
  if (!keyed?.sheet) return null;
  const name = `${keyed.base}sheet.${keyed.sheet.key}`;
  return { jpg: `${name}.jpg`, jxl: jxl ? `${name}.jxl` : null };
}

/**
 * A song's square of the sheet as a CSS background layer, whatever the size of the box (its percentages are the box's):
 * what shows until the cover's own file is here. It leaves out the square's outermost pixel, where the browser would
 * blend the neighbours in as it enlarges it. Null without a sheet, or for a song it doesn't have.
 */
export function coverSquare(songId: number, source: CoverSource = DEFAULT_COVER_SOURCE): string | null {
  const files = coverSheet(source);
  const sheet = source.keyed?.sheet;
  const place = sheet?.places.get(songId);
  if (!files || !sheet || place === undefined) return null;
  const { cols, px, places } = sheet;
  const rows = Math.ceil(places.size / cols);
  const shown = px - 2;
  // A background's position is a share of what is left over: (the box − the image), here in the sheet's px.
  const share = (at: number, count: number): string => percent((at * px + 1) / (count * px - shown));
  const size = `${percent((cols * px) / shown)} ${percent((rows * px) / shown)}`;
  const image = files.jxl && TYPED_SETS ? `image-set(url("${files.jxl}") type("image/jxl"), url("${files.jpg}") type("image/jpeg"))` : `url("${files.jpg}")`;
  return `${image} ${share(place % cols, cols)} ${share(Math.floor(place / cols), rows)} / ${size} no-repeat`;
}

/** Safari before 17 drops the whole background for an `image-set` with types, the card back under it too: there, the JPEG. */
const TYPED_SETS = typeof CSS === 'undefined' || CSS.supports('background-image', 'image-set(url("a.jxl") type("image/jxl"))');

const percent = (share: number): string => `${String(Number((share * 100).toFixed(4)))}%`;
