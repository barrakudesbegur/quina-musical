import { sortBy } from 'lodash';
import { balancedSides } from './balance';
import { DrawnByPool } from './uniqueness';
import type { DrawnCard, SideSource } from './sides';
import { printName, type RepertoireSong } from './repertoire';

/** A song as a card prints it: its print name (D260), the same in cards.json, so the phones show what the card shows. */
export type CardSong = {
  id: number;
  title: string;
  artist: string;
};

/** A printed card as cards.json holds it: `{ id, type, sides: [{ side, lines: [[song × 4] × 3] }] }` (D178). */
export type Card = DrawnCard<CardSong>;

/** The seed of one side's balanced draw: each type's side has its own. */
export const sideSeed = (seed: string, type: string, side: number): string => `${seed}-${type}-side${side}`;

/**
 * `amount` cards of one type, numbered from `startId`, each with the sides `sources` give (sides.ts: each from its
 * pool's songs). Each side of the type is drawn as one group (balance.ts): every song on as many cards as the others,
 * lines that share as few songs as possible, the cards sold first (the lowest numbers) the cleanest. Pass the same
 * `drawn` to every type, so no card or line is printed twice from a pool across the whole print run (uniqueness.ts).
 * Each line is sorted by title, as printed. Throws (nothing printed) when a side can't be drawn.
 */
export function generateCardsJson(
  type: string,
  startId: number,
  amount: number,
  sources: readonly SideSource<RepertoireSong>[],
  seed: string,
  drawn: DrawnByPool = new DrawnByPool()
): Card[] {
  const asRefs = (lines: number[][]) => lines.map((line) => line.map((id) => ({ id })));
  const sides = sources.map(({ side, pool, songs }) => {
    const record = drawn.of(pool);
    const byId = new Map(songs.map((s) => [s.id, s]));
    try {
      const drawnSides = balancedSides({
        songs: songs.map((s) => s.id),
        amount,
        seed: sideSeed(seed, type, side),
        fits: (lines) => record.fits({ lines: asRefs(lines) }),
        taken: (lines, i) => record.add({ id: startId + i, lines: asRefs(lines) }),
      });
      return {
        side,
        cards: drawnSides.map((lines) =>
          lines.map((line) =>
            sortBy(
              line.map((id): CardSong => ({ id, ...printName(byId.get(id)!) })),
              'title'
            )
          )
        ),
      };
    } catch (error) {
      throw new Error(`card type "${type}", side ${side} (pool ${pool}): ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  return Array.from({ length: amount }, (_, i) => ({
    id: startId + i,
    type,
    sides: sides.map(({ side, cards }) => ({ side, lines: cards[i] })),
  }));
}
