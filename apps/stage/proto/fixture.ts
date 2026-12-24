// PROTOTYPE, NOT FOR MERGING: this year's songs in the shared fixtures' states, timed on the clip's zero, with a real
// drum (`drum` snapshots), for the beat ideas' clips.
import { PROTOCOL_VERSION, type DrumSnapshot, type IncomingEvent, type LandingInfo } from '@quina/protocol';
import SONGS from '../../../data/repertoires/2026/songs.json' with { type: 'json' };
import { FIXTURES, baseState, type DemoScript, type FullState } from '../../../packages/ui/fixtures/states.ts';
import { DrumMotion } from '../../../packages/rules/drum-motion.ts';
import { GRID, IDEA, T0, TODAY } from './beat.ts';

type RawSong = { id: number; title: string; artist: string };
const raw = SONGS as unknown as RawSong[] | { songs: RawSong[] };
const byId = new Map((Array.isArray(raw) ? raw : raw.songs).map((s) => [s.id, s]));
export const song = (songId: number) => ({ songId, title: byId.get(songId)?.title ?? '', artist: byId.get(songId)?.artist ?? '' });

const params = new URLSearchParams(location.search);
export const CURRENT = Number(params.get('song') ?? 50);
export const NEXT = Number(params.get('next') ?? 6);
const HEAT = Number(params.get('heat') ?? 0.4);
const ROW = [66, 43, 28];
/** The drum: this pool's songs still to come, in a made-up order, the current one at `REST`. */
const POOL = [16, 9, 30, 53, 19, 4, 62, 35, 15, 47, 57, 68, 5, 41, 24, 13, 44, 26, 7, 12, 61, 37, 20, 69, 32, 40, 65, 8, 39, 18, 46, 60, 29, 34, 10];
export const REST = 12;
export const CARDS: number[] = (() => {
  const ids = POOL.filter((id) => id !== CURRENT && id !== NEXT && !ROW.includes(id));
  ids.splice(REST, 0, CURRENT);
  // The next song's place: where the idea's motion ends (`&at=` cards from the current one).
  ids.splice(REST + Number(params.get('at') ?? 9), 0, NEXT);
  return ids;
})();

const v = PROTOCOL_VERSION;
const landings = (ids: readonly number[], lastAtMs: number): LandingInfo[] => ids.map((id, i) => ({ ...song(id), position: i, atMs: lastAtMs - (ids.length - 1 - i) * 14_000, undone: false }));
const beatOf = (i: number) => ({ bpm: GRID[i]![1], beatsPerBar: GRID[i]![2], downbeatAtMs: T0 + GRID[i]![0] });
const drum = (cards: number[], rest: number, selectedId: number | null, motion: DrumSnapshot['motion'], atMs: number): IncomingEvent => ({ v, type: 'drum', cards, rest, selectedId, motion, atMs });

const at = (state: FullState, seq: number, atMs: number) => ({ afterMs: atMs - Date.now(), event: { ...state, seq, atMs } as IncomingEvent });
const ev = (atMs: number, event: IncomingEvent) => ({ afterMs: Math.max(0, atMs - Date.now()), event });

function playing(now: number): FullState {
  const s = baseState(now);
  return { ...s, heat: HEAT, autoAtMs: null, current: { ...song(CURRENT), hookId: 'h1', firstPlay: false, posSec: 6, endsAtMs: now + 600_000 }, next: song(NEXT), landings: landings([...ROW, CURRENT], now - 5000), queue: { position: 3, length: 70 }, beat: beatOf(0) };
}
const heat = (now: number, value: number): { afterMs: number; event: IncomingEvent } => ({ afterMs: 60, event: { v, type: 'heat.sample', value, fromMs: now - 40_000, toMs: now - 20_000 } });

/** The landing at `landAt` from `turning` (its state while the drum turns). */
function landed(s: FullState, landAt: number, seg: number) {
  const state: FullState = { ...s, status: 'playing', transition: null, suspense: null, current: { ...song(NEXT), hookId: 'h1', firstPlay: true, posSec: 0, endsAtMs: landAt + 600_000 }, landings: landings([...ROW, CURRENT, NEXT], landAt), queue: { position: 4, length: 70 }, beat: beatOf(seg) };
  return [
    ev(landAt, { v, type: 'transition.landed', id: 'tr-p', songId: NEXT, position: 4, atMs: landAt } as IncomingEvent),
    at(state, 9, landAt),
  ];
}

function rest(now: number): DemoScript {
  const s = playing(now);
  const h2 = params.get('heat2');
  const events = [heat(now, HEAT), ev(now + 80, drum(CARDS, REST, CURRENT, null, now))];
  if (h2) events.push(ev(T0 + Number(params.get('heatAt') ?? 0) - 1200, { v, type: 'heat.sample', value: Number(h2), fromMs: T0 + Number(params.get('heatAt') ?? 0) - 1200, toMs: T0 + Number(params.get('heatAt') ?? 0) + 200 }));
  return { state: s, events };
}

function spinTo(now: number): DemoScript {
  const s = playing(now);
  const startAt = T0 + Number(params.get('spinAt') ?? -3000);
  const landAt = T0 + GRID[1]![0];
  const turning: FullState = { ...s, status: 'transition', transition: { id: 'tr-p', recipe: 'R7', phase: 'late', to: NEXT, landAtMs: landAt }, beat: beatOf(1) };
  const cards = CARDS.filter((id) => id !== CURRENT);
  const fromIndex = REST % cards.length;
  const motion: DrumSnapshot['motion'] = {
    solve: { solver: 'spin', cardCount: cards.length, fromIndex, targetIndex: cards.indexOf(NEXT), durationSec: (landAt - startAt) / 1000, isCalm: false, minLaps: 1, seed: 7, fakeOut: null },
    kind: 'spin', targetId: NEXT, startMs: startAt, landMs: landAt,
  };
  return {
    state: s,
    events: [
      heat(now, HEAT),
      ev(now + 80, drum(CARDS, REST, CURRENT, null, now)),
      ev(startAt - 150, { v, type: 'transition.scheduled', id: 'tr-p', reqId: null, from: CURRENT, to: NEXT, position: 4, phase: 'late', recipe: 'R7', recipeName: '', exit: null, shape: 'S1', spinStartAtMs: startAt, exitAtMs: startAt, landAtMs: landAt, durationMs: landAt - startAt, hookId: 'h1', bpm: null, drum: { removeId: CURRENT, targetId: NEXT, minLaps: 1 }, spinSeed: 7 } as IncomingEvent),
      at(turning, 5, startAt - 150),
      ev(startAt - 100, drum(cards, fromIndex, null, motion, startAt - 100)),
      ...landed(turning, landAt, 1),
    ],
  };
}

/** A Suspense from the clip's zero, landing on the last segment's downbeat. The prototype moves the drum itself, except
 * for today's: the engine's own coast (config SUSPENSE), hovers over three songs and brake. */
function suspense(now: number): DemoScript {
  const s = playing(now);
  const startAt = T0;
  const last = GRID.length - 1;
  const landAt = T0 + GRID[last]![0];
  const open: FullState = { ...s, status: 'transition', suspense: { id: 'tr-p', sinceMs: startAt, autoReleaseAtMs: startAt + 30_000 } as FullState['suspense'], beat: beatOf(0) };
  const cards = CARDS.filter((id) => id !== CURRENT);
  const barMs = (60_000 / GRID[0]![1]) * 4;
  const events = [
    heat(now, HEAT),
    ev(now + 80, drum(CARDS, REST, CURRENT, null, now)),
    ev(startAt - 60, { v, type: 'suspense.started', id: 'tr-p', reqId: null, from: CURRENT, to: NEXT, position: 4, phase: 'late', spinStartAtMs: startAt, exitAtMs: startAt, autoReleaseAtMs: startAt + 30_000, drum: { removeId: CURRENT, targetId: NEXT } } as IncomingEvent),
    at(open, 5, startAt - 60),
    ...GRID.slice(1, last).map((_, i) => at({ ...open, beat: beatOf(i + 1) }, 6 + i / 10, T0 + GRID[i + 1]![0])),
    ...landed(open, landAt, last),
  ];
  if (TODAY) {
    // The engine's own drum (packages/rules/drum-motion.ts) with its own calls: the coast, a hover over each of two teased
    // songs, the release's brake onto the landing song.
    const m = new DrumMotion<{ id: number }>({ reducedMotion: false });
    m.setCards(CARDS.map((id) => ({ id })), REST);
    m.removeCard(CURRENT);
    const sec = (ms: number) => (ms - T0) / 1000;
    const say = (atMs: number) => {
      const spin = m.spin!;
      events.push(ev(atMs, drum(cards, m.restPosition, null, { solve: spin.call, kind: spin.kind, targetId: spin.targetId, startMs: T0 + spin.startCtx * 1000, landMs: T0 + spin.landAt * 1000 }, atMs)));
    };
    m.coast({ startCtx: sec(startAt), durationSec: 32, spinUpSec: 3, amp1: 3, period1: (4 * barMs) / 1000, amp2: 1.5, period2: (11 * barMs) / 1000, seed: 5 });
    say(startAt - 50);
    const n = cards.length;
    const target = cards.indexOf(NEXT);
    for (const [bar, card] of [[3, target + 5], [6, target + 1]] as const) {
      const atMs = startAt + bar * barMs;
      m.hoverTo({ audible: sec(atMs), targetId: cards[card % n]!, arriveAt: sec(atMs) + 1.6, until: 40 });
      say(atMs);
    }
    const brakeAt = landAt - 2600;
    m.brakeTo({ audible: sec(brakeAt), targetId: NEXT, landAt: sec(landAt) });
    say(brakeAt);
  } else {
    events.push(ev(startAt - 50, drum(cards, REST, null, null, startAt - 50)));
    events.push(ev(landAt - 5, drum(cards, cards.indexOf(NEXT), NEXT, null, landAt - 5)));
  }
  return { state: s, events: events.sort((a, b) => a.afterMs - b.afterMs) };
}

const FIXTURE_OF: Record<string, (now: number) => DemoScript> = {
  window: rest, dance: rest, title: rest, landing: spinTo, march: suspense, trio: suspense, windup: suspense,
  intro: (now) => {
    const made = FIXTURES.roundStart!(T0 + GRID[0]![0] - 700);
    const breakState = { ...FIXTURES.interval!(now).state } as FullState;
    return { state: breakState, events: [at({ ...(made.state as FullState), beat: beatOf(0) }, 3, T0 + GRID[0]![0] - 700)] };
  },
  welcome: (now) => ({ state: { ...FIXTURES.openingIntro!(now).state, beat: beatOf(0) } as FullState }),
  celebration: (now) => {
    const from = T0 + Number(params.get('shoutAt') ?? 0);
    const s = FIXTURES.celebrationBingo!(from).state as FullState;
    const before = playing(now);
    return { state: before, events: [ev(now + 80, drum(CARDS, REST, CURRENT, null, now)), at({ ...s, celebration: { ...s.celebration!, sinceMs: from }, beat: beatOf(0) }, 3, from)] };
  },
  break: (now) => {
    const s = FIXTURES.interval!(now).state as FullState;
    return { state: { ...s, outOfPlay: { previous: 7, next: { ...s.outOfPlay!.next!, number: 8 } }, interval: { ...s.interval!, nextRound: 8 }, beat: beatOf(0) } as FullState };
  },
  finale: (now) => {
    const made = FIXTURES.finale!(now);
    const s = made.state as FullState;
    const last = s.landings.at(-1)!;
    return { state: { ...s, beat: beatOf(0), autoAtMs: null, current: { ...s.current!, ...song(CURRENT) }, landings: [...s.landings.slice(0, -1), { ...last, ...song(CURRENT) }] }, events: [ev(now + 80, drum(CARDS, REST, CURRENT, null, now))] };
  },
};

if (IDEA && FIXTURE_OF[IDEA]) FIXTURES.proto = FIXTURE_OF[IDEA]!;
