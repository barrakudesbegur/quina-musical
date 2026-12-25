// The covers' index the cloud's player page carries (apps/cloud/scripts/stamp.ts writes it into the page at deploy): each
// song's cover under a name with its content's hash, `/assets/covers/12.3f9a1c0b7d22.jxl` (and `.jpg`), kept a year
// and never revalidated. A cover prepared again gets a new name in a new deploy's page, so a phone never shows the old
// one (the user, 5 Dec 2026: "if we make a hotfix during the event ALL phones must get the update"). The page and its
// index come together: the new names arrive with the new page, which every open page moves to by itself
// (packages/protocol/site-version.ts).
// It also names the covers' sheet (24 Dec 2026, the user: "they shold have very low quality at first and then load higher
// quality later"): every cover, tiny, in one small image, so a phone has a picture of each from its first second.
// The laptop's relay serves the plain names (`/covers/12.jpg`) and no index. Pure.

/** The `<script type="application/json">` that holds it, in the player page's <head>. */
export const COVER_INDEX_ID = 'quina-covers';

/** As the page carries it: where the hashed covers are, and each song's key (12 hex) by its id. */
export interface CoverIndex {
  base: string;
  keys: Record<string, string>;
  /** The covers' sheet: its key, how many covers a row holds and each one's side in px. The songs are in id order: it
   * says nothing of the Queue. */
  sheet?: { key: string; cols: number; px: number };
}

/** As the covers read it. */
export interface CoverKeys {
  base: string;
  keys: ReadonlyMap<number, string>;
  /** `<base>sheet.<key>.jxl|jpg`, and each song's place in it (0: the first of the first row). */
  sheet?: { key: string; cols: number; px: number; places: ReadonlyMap<number, number> } | null;
}

const KEY = /^[0-9a-f]{12}$/;
const SONG_ID = /^\d{1,4}$/;

/** The songs of an index in the sheet's order. */
export const sheetOrder = (keys: Readonly<Record<string, unknown>>): number[] => Object.keys(keys).filter((id) => SONG_ID.test(id)).map(Number).sort((a, b) => a - b);

function readSheet(sheet: unknown, keys: Readonly<Record<string, unknown>>): CoverKeys['sheet'] {
  if (typeof sheet !== 'object' || sheet === null) return null;
  const { key, cols, px } = sheet as Record<string, unknown>;
  if (typeof key !== 'string' || !KEY.test(key) || typeof cols !== 'number' || typeof px !== 'number' || !(cols >= 1) || !(px >= 3)) return null;
  return { key, cols, px, places: new Map(sheetOrder(keys).map((id, i) => [id, i])) };
}

/** The index's text (the script's), checked; null without one or when it isn't one. Bad entries are left out. */
export function readCoverIndex(text: string | null | undefined): CoverKeys | null {
  if (!text) return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof json !== 'object' || json === null) return null;
  const base: unknown = Reflect.get(json, 'base');
  const keys: unknown = Reflect.get(json, 'keys');
  if (typeof base !== 'string' || !base.startsWith('/') || !base.endsWith('/') || typeof keys !== 'object' || keys === null) return null;
  const map = new Map<number, string>();
  for (const [id, key] of Object.entries(keys)) if (SONG_ID.test(id) && typeof key === 'string' && KEY.test(key)) map.set(Number(id), key);
  return { base, keys: map, sheet: readSheet(Reflect.get(json, 'sheet'), keys as Record<string, unknown>) };
}
