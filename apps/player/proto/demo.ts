// PROTOTYPE, NOT FOR MERGING: the phone's demos for the beat ideas (`/player/?demo=proto&idea=<name>`): this year's cards
// and songs, one song landing on the clip's first downbeat (or already playing).
import type { ShowState } from '@quina/protocol';
import { GRID, IDEA, T0 } from '../../stage/proto/beat.ts';
import type { PlayerDemo } from '../feed/demo-feed.ts';

interface Scene { cards: readonly number[]; landed: readonly number[]; song: number; heat: number; lands: boolean }
const SCENES: Record<string, Scene> = {
  tile: { cards: [391, 271, 337, 151], song: 24, heat: 0.55, lands: true, landed: [41, 68, 46, 14, 61, 60, 54, 12, 43, 8, 51, 19, 11, 7, 26, 62, 18, 22, 55, 1, 16, 50, 53, 25, 10, 63, 15, 66] },
  cell: { cards: [229], song: 47, heat: 0.55, lands: true, landed: [29, 28, 10, 54, 62, 34, 3, 37, 51, 14, 58, 25, 52, 26, 70, 53, 49, 15, 63, 66, 16, 21, 46, 41, 48, 33] },
  line: { cards: [108, 80], song: 41, heat: 0.7, lands: true, landed: [27, 20, 48, 57, 14, 61, 25, 52, 5, 42, 56, 28, 12, 21, 63, 29, 69, 40, 50, 59, 43, 46, 54, 31, 9, 33] },
  room: { cards: [286, 117], song: 66, heat: 0.95, lands: false, landed: [38, 62, 53, 42, 68, 2, 10, 45, 9, 12, 19, 57, 37, 49, 8, 33, 28, 55, 44, 58, 25, 50, 51, 27, 14, 36, 70, 52] },
};

const params = new URLSearchParams(location.search);
export function protoDemo(): PlayerDemo {
  const base = SCENES[IDEA ?? ''] ?? SCENES.tile!;
  const own = params.get('phone');
  const scene = own ? { ...base, ...(JSON.parse(own) as Partial<Scene>) } : base;
  const landAt = T0 + GRID[0]![0];
  return {
    fixture: 'play',
    cards: scene.cards,
    live: scene.lands,
    pace: { spinMs: 7000, betweenMs: 600_000 },
    patch: (s, now) => {
      const ids = scene.lands ? scene.landed : [...scene.landed, scene.song];
      const landings = ids.map((songId, position) => ({ songId, title: '', artist: '', position, atMs: now - 60_000 - (ids.length - 1 - position) * 14_000, undone: false }));
      const last = ids.at(-1)!;
      return {
        ...s,
        heat: scene.heat,
        landings,
        queue: { position: ids.length - 1, length: 70 },
        current: { songId: last, title: '', artist: '', hookId: 'h1', firstPlay: false, posSec: 6, endsAtMs: now + 600_000 },
        beat: { bpm: GRID[0]![1], beatsPerBar: GRID[0]![2], downbeatAtMs: landAt },
        ...(scene.lands ? { status: 'transition', transition: { id: 'tr-p', recipe: 'R1', phase: 'late', to: scene.song, landAtMs: landAt } } : {}),
      } as ShowState;
    },
  };
}
