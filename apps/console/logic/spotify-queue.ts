import type { Song } from '../../show/night/spotify/types.ts';

interface Row { track: Song; key: string }
interface Rows { playing?: Row; upcoming: Row[]; serial: number }

// Spotify identifies recordings, not individual requests. Match from the front
// of the previous snapshot: the rolling window may append another copy of the
// promoted song at its tail. That must never steal the visible copy's key.
export function queueRows(queue: readonly Song[], current?: Song | null, previous?: Rows): Rows {
  let serial = previous?.serial ?? 0;
  const available = new Map<string, string[]>();
  if (previous) {
    const { playing, upcoming } = previous;
    // Two consecutive identical requests can only be distinguished when the
    // queue actually consumes one occurrence and keeps the remaining suffix.
    const consumed = current && upcoming[0]?.track.id === current.id &&
      (current.id !== playing?.track.id ||
        (upcoming.length === queue.length + 1 && queue.every((track, i) => track.id === upcoming[i + 1].track.id)));
    if (playing && !consumed) available.set(playing.track.id, [playing.key]);
    for (const { track, key } of upcoming) {
      const keys = available.get(track.id);
      if (keys) keys.push(key);
      else available.set(track.id, [key]);
    }
  }
  const row = (track: Song) => ({ track, key: available.get(track.id)?.shift() ?? String(++serial) });
  return { playing: current ? row(current) : undefined, upcoming: queue.map(row), serial };
}

export const motionMs = (ms: number) =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
