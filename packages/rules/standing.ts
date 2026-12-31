// The Desgraciat round, card by card (GLOSSARY: Desgraciat round, Fallen, Last standing). Pure functions,
// shared by anything that draws a player's card in that round. The rules:
// - Everyone stands. A card that plays the round stands until any of its 12 songs lands; then it has fallen
//   ("Assegut"), and the first such landing is the one that sank it.
// - Landings are the round's counted ones (undone ones removed), so Back stands a card up again.
// - Only the presenters call the last card standing: these functions never say a card won.
import type { PlayerCard } from './marks.ts';

/** A counted landing, as the public feed and the engine both carry it. */
export interface StandingLanding {
  /** Its Queue index: the landing order. */
  position: number;
  songId: number;
}

/** The landing that sank a card. */
export interface CardFall {
  songId: number;
  /** The landing's Queue position. */
  position: number;
}

/** The landing that sank `card`: the earliest counted landing of one of its songs. Null while it stands. */
export function cardFall(card: PlayerCard, landings: readonly StandingLanding[]): CardFall | null {
  const songs = new Set(card.lines.flat());
  let fall: CardFall | null = null;
  for (const l of landings) {
    if (songs.has(l.songId) && (!fall || l.position < fall.position)) fall = { songId: l.songId, position: l.position };
  }
  return fall;
}

/** The cards that fell at the landing in `position` (in the order given): those it sank, not those already seated. */
export function fellAt<C extends PlayerCard>(cards: readonly C[], landings: readonly StandingLanding[], position: number): C[] {
  return cards.filter((c) => cardFall(c, landings)?.position === position);
}

/** The cards still standing (in the order given). */
export function standingCards<C extends PlayerCard>(cards: readonly C[], landings: readonly StandingLanding[]): C[] {
  return cards.filter((c) => cardFall(c, landings) === null);
}

/**
 * The Desgraciat round along `songs` (landings in order, or the known Queue): a card falls at the first landing of one
 * of its songs, unless that landing would take every card still standing out; then it counts for none of them, and they
 * all stay in (D180: there is never a shared win, the round goes on until exactly one is left).
 */
export interface StandingRun {
  /** Each card that fell, by id: the index into `songs` of the landing that took it out. */
  fallAt: Map<number, number>;
  /** The cards still standing after every song, by card id. */
  standing: number[];
  /** standingAfter[i]: how many cards are still standing once songs[i] has landed. */
  standingAfter: number[];
  /** The index whose landing left exactly one card standing; −1 when only one card plays; null when more than one is
   * still standing at the end (or there are no cards). */
  lastStandingAt: number | null;
  /** The card left, once one is. */
  lastCardId: number | null;
}

export function standingRun<C extends { id: number }>(
  cards: readonly C[],
  songs: readonly number[],
  songIds: (card: C) => readonly (readonly number[])[],
): StandingRun {
  const bySong = new Map<number, number[]>();
  for (const card of cards) for (const line of songIds(card)) for (const id of line) (bySong.get(id) ?? bySong.set(id, []).get(id)!).push(card.id);
  const standing = new Set(cards.map((c) => c.id));
  const fallAt = new Map<number, number>();
  const standingAfter: number[] = [];
  let lastStandingAt: number | null = standing.size === 1 ? -1 : null;
  songs.forEach((songId, i) => {
    const hit = (bySong.get(songId) ?? []).filter((id) => standing.has(id));
    // A landing that would take everyone left out doesn't count for them.
    if (hit.length && hit.length < standing.size) {
      for (const id of hit) {
        standing.delete(id);
        fallAt.set(id, i);
      }
      if (standing.size === 1) lastStandingAt = i;
    }
    standingAfter.push(standing.size);
  });
  const left = [...standing].sort((a, b) => a - b);
  return { fallAt, standing: left, standingAfter, lastStandingAt: left.length === 1 ? lastStandingAt : null, lastCardId: left.length === 1 ? left[0] : null };
}
