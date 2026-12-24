// The covers this phone has or has asked for, so the drum shows their files and doesn't ask for the others all at once
// (24 Dec 2026, the user: "many songs in the drum show the placeholder"). A round's first Spin turned every tile through
// the window, and each asked for its file then: about 50 at once, 1 MB a phone, the landing's among them. Where the
// covers' sheet gives each a tiny picture (data/cover-index.ts), only the ones the drum rests on are asked for
// (Reel.svelte); the background download (precache.ts) brings the rest, the round's first, and they show from then on.
import { SvelteSet } from 'svelte/reactivity';

export const coversHere = new SvelteSet<number>();

/** A cover's file is kept on this phone (device/precache.ts); any other image is none of this. */
export function coverKept(path: string): void {
  const id = /\/covers\/(\d{1,4})\./.exec(path)?.[1];
  if (id !== undefined) coversHere.add(Number(id));
}
