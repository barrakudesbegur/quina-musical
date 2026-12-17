// The Desgraciat round's small view with many cards (StandTiles; apps/player/README.md › Review links):
// `?demo=desgraciatMany` (8 cards, 2 songs in, live), or `?demo=desgraciatMany-<cards>-<landed>[-live][-undo][-rest]`: up
// to 14 especial cards, `landed` of the story's songs already in, `-live` to keep spinning, `-undo` for «Enrere» 4 s in
// (the latest landing undone: a card it sank stands up again), `-rest` to add two normal cards that don't play the
// round. Real especial cards (the 2026 cards, side 1) and real songs, in an order where they fall one after another, two
// at once sometimes: of the eight, –, –, #707, #843 and #802 together, #688, #604, –, #684, #818,
// and #733 stands.
import type { ShowState } from '@quina/protocol';
import type { PlayerDemo } from './demo-feed.ts';

const SONGS: Readonly<Record<number, readonly [string, string]>> = {
  3: ['All I Want for Christmas Is You', 'Mariah Carey'],
  4: ['A quién le importa', 'Alaska Y Dinarama'],
  5: ['Bailando por Ahí', 'Juan Magán'],
  7: ['Beautiful Girls', 'Sean Kingston'],
  18: ['Dura', 'Daddy Yankee'],
  19: ['El Baile del Gorila', 'Melody'],
  26: ['Flowers', 'Miley Cyrus'],
  27: ['Flying Free', 'Pont Aeri'],
  30: ['Good Feeling', 'Flo Rida'],
  32: ["Hips Don't Lie", 'Shakira'],
  34: ['La Gozadera', 'Gente De Zona'],
  36: ['La Perla', 'ROSALÍA'],
  42: ['Maladie', 'Mauvais djo'],
  57: ["She Doesn't Mind", 'Sean Paul'],
  58: ['Shin Chan', 'SX3'],
  62: ['Aserejé', 'Las Ketchup'],
};

const EIGHT = [707, 604, 688, 843, 733, 684, 802, 818];
const ORDER_8 = [36, 42, 62, 5, 57, 30, 34, 3, 19];
const FOURTEEN = [...EIGHT, 525, 847, 572, 567, 845, 520];
const ORDER_14 = [7, 4, 18, 58, 27, 32, 26];
/** Some cards named as a family would: a long name or two, to see them fit. */
const NAMES: Readonly<Record<number, string>> = { 604: 'Àvia', 733: 'Tieta Montse', 818: 'Marc', 567: 'Maria dels Àngels', 845: 'Cosí Bernat' };

export function desgraciatManyDemo(name: string): PlayerDemo | null {
  const m = name === 'desgraciatMany' ? ['', '8', '2', '-live', undefined, undefined] : /^desgraciatMany-(\d+)-(\d+)(-live)?(-undo)?(-rest)?$/.exec(name);
  if (!m) return null;
  const n = Math.min(Number(m[1]), FOURTEEN.length);
  const landed = Number(m[2]);
  const order = n > EIGHT.length ? ORDER_14 : ORDER_8;
  const nowLanded = order.slice(0, landed);
  const ref = (songId: number) => ({ songId, title: SONGS[songId]?.[0] ?? '', artist: SONGS[songId]?.[1] ?? '' });
  return {
    fixture: 'desgraciat',
    cards: [...FOURTEEN.slice(0, n), ...(m[5] ? [123, 57] : [])],
    names: NAMES,
    songs: SONGS,
    live: Boolean(m[3]),
    liveFirst: order.slice(landed),
    pace: { spinMs: 1900, betweenMs: 2300 },
    undo: m[4] ? { afterMs: 4000 } : undefined,
    patch: (s: ShowState, nowMs: number): ShowState => {
      const last = nowLanded.at(-1) ?? order[0];
      return {
        ...s,
        round: { ...s.round, cardType: 'especial', side: 1 },
        landings: nowLanded.map((songId, position) => ({ ...ref(songId), position, atMs: nowMs - (nowLanded.length - position) * 14_000, undone: false })),
        queue: { ...s.queue, position: nowLanded.length - 1 },
        current: { ...ref(last), hookId: 'h1', firstPlay: false, posSec: 6, endsAtMs: nowMs + 60_000 },
      };
    },
  };
}
