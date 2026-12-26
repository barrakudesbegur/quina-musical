// What the next song's panel says (components/NextSong.svelte), and what of it the console may name while the presenters
// keep it folded away (the user, 26 Dec 2026: "in case the presenters dont want to know it"). Pure.
import type { ShowState } from '@quina/protocol';

/** A song to come, or why none comes: the finale has its winner (D180), or the round has played its whole Queue. */
export type NextFace =
  | { kind: 'song'; songId: number; title: string; artist: string; pending: boolean }
  | { kind: 'finaleOver' }
  | { kind: 'queueOver' };

type NextState = Pick<ShowState, 'scene' | 'next' | 'pending' | 'queue'> & Partial<Pick<ShowState, 'finale'>>;

/** The panel's content, or null where there's none: before a round's Queue exists the engine names no song (the doors, a
 *  round's intro, its Shuffle's start, a Break and the end; 2.5). */
export function nextFace(state: NextState | null): NextFace | null {
  if (!state) return null;
  if (state.finale?.winner != null) return { kind: 'finaleOver' };
  if (state.next) return { kind: 'song', songId: state.next.songId, title: state.next.title, artist: state.next.artist, pending: state.pending === 'next' };
  const played = state.queue.length > 0 && state.queue.position >= state.queue.length - 1;
  return played && (state.scene === 'play' || state.scene === 'check') ? { kind: 'queueOver' } : null;
}

/** The next song as the console shows it now: none while it's hidden, so a landing doesn't fly in a song nobody saw
 *  (`next-to-now`) and no alert names it. */
export const shownNextId = (state: Pick<ShowState, 'next'> | null, hidden: boolean): number | null => (hidden ? null : (state?.next?.songId ?? null));
