// G4 · how much of the phone's sponsor list shows while its sticker files arrive (SponsorList; ANIMATIONS.md ›
// logo-reveal). A sticker's size is its file's (natural size × the one zoom, sticker-zoom.ts), so it is known only once
// the file has been read; the list lays out the sponsors from the first in plan order as far as every size is known,
// and shows every line of that run but the last: a centred line that later stickers will still join re-centres as they
// do, so it waits, unseen and keeping its place, until it is full (a later sticker starts the next line) or the whole
// list is laid out. A line that shows never moves again. Pure.

/** How many sponsors, from the first, can be laid out: each one's size is known (its file read, or no file to read). */
export function laidOut(known: readonly boolean[]): number {
  const gap = known.indexOf(false);
  return gap === -1 ? known.length : gap;
}

/**
 * How many of the laid-out sponsors show. `centres`: each laid-out sticker's vertical centre, in order (the list centres
 * a line's items on one axis, so a line shares one centre); `total`: the list's length. All of them once the whole list
 * is laid out; otherwise every one before the last line.
 */
export function shownOf(centres: readonly number[], total: number): number {
  if (centres.length >= total) return centres.length;
  const last = centres.at(-1);
  if (last === undefined) return 0;
  let shown = centres.length;
  while (shown > 0 && Math.abs((centres[shown - 1] ?? last) - last) < 1) shown--;
  return shown;
}
