// A show night squeezed into minutes, as the engine plays it: the edition's 12 rounds in order, each with its intro and
// prizes, its Shuffle, a Line and a Bingo checked, its Celebration and its Break. Most of a round's songs arrive in one
// go (a laptop catching up with the cloud does the same), so the Game's state grows to the night's real size, and the
// last ones play live: a Spin, the drum, the Heat, the states with their beat, the landing.
//
// How far it can be squeezed: the GameRoom's write breaker trips at 1,000 rows a minute (domain/write-guard.ts), which a
// real night never nears (26 in its busiest minute). A live song writes about 12, so a song every 2.5 s keeps under 300:
// faster, and the test would trip a net that the night doesn't.
import { PROTOCOL_VERSION, type GamePlan, type WinKind } from '@quina/protocol';
import { JournalBuilder, shuffledQueue } from '../test/support/journal-builder.ts';
import type { FakeRelay } from './fake-relay.ts';

const v = PROTOCOL_VERSION;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Songs on one side's cards (2026: 45 of them land before a Bingo, about). */
export const SONGS_PER_ROUND = 45;
/** Fast-forwarded landings are stamped this old, as a catch-up's are: past the song pushes' 5 minutes. */
const CATCH_UP_AGE_MS = 10 * 60_000;

export interface NightOptions {
  relay: FakeRelay;
  plan: Pick<GamePlan, 'rounds'>;
  /** Live songs a round, and how often one lands. */
  liveSongs: number;
  songMs: number;
  breakMs: number;
  /** The show sent this landing or Spin now (phone.ts RoomLog.sent). */
  sent: (key: string) => void;
  /** After each live landing: where the run's own moments (the drops) go. */
  afterLanding: (round: number, song: number) => Promise<void>;
  /** Before the whole room asks for the prices: the edge forgets them, the worst case. */
  cold: () => Promise<void>;
  aborted: () => boolean;
}

/** The engine's `state`, as far as the cloud, a console and a projector page read it. */
function showState(round: number, songId: number, more: { beat?: object | null; inSpin?: boolean; interval?: object | null; scene?: string }): object {
  const now = Date.now();
  return {
    v, type: 'state', seq: 1, atMs: now, status: 'playing', pending: 'next', hold: null, holdMusic: false,
    current: { songId, title: 'private', artist: 'private' }, beat: more.beat ?? null, next: null, queue: { length: 135, position: 1 },
    round: { number: round, kind: 'normal' }, phase: 'early', heat: 0.4, scene: more.scene ?? 'play', pause: null,
    transition: more.inSpin ? { id: 'spin' } : null, suspense: null, possibleWinners: { line: [], bingo: [] },
    schedule: { gameEndMs: Math.ceil(now / 3_600_000) * 3_600_000 + 3 * 3_600_000 }, landings: [], winners: [], claims: [], check: null, intro: null, shuffle: null,
    interval: more.interval ?? null, celebration: null, game: {}, cards: { climbingTo: null }, pace: {}, throwSong: null, throwSongs: [],
    celebrationNext: null, lastRound: false, finale: null,
  };
}

/** How long the night takes at this pace, about. */
export const nightMs = (rounds: number, o: Pick<NightOptions, 'liveSongs' | 'songMs' | 'breakMs'>): number => rounds * (o.liveSongs * o.songMs + o.breakMs + 7_000);

export async function playNight(o: NightOptions): Promise<JournalBuilder> {
  const { relay, songMs } = o;
  let ageMs = 0;
  const b = new JournalBuilder(`load-${Date.now().toString(36)}`, Date.now(), () => Date.now() - ageMs);
  let emitted = 0;
  const journal = () => {
    relay.journal(b.entries.slice(emitted));
    emitted = b.entries.length;
  };
  let beat = { bpm: 96, beatsPerBar: 4, downbeatAtMs: Date.now() };
  relay.emit({ v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'engine' }, { role: 'cloud', clientId: 'laptop-load' }] });
  b.cards('1-450, 500-847').settings().scene('before', 1);
  journal();
  relay.emit(showState(1, 1, { scene: 'before' }));
  await sleep(1_000);

  /** A claim through its Check to its verdict. */
  const check = async (kind: WinKind, cardId: number, live: () => void) => {
    const claim = b.claim(cardId, kind);
    b.scene('check');
    journal();
    relay.emit({ v, type: 'check.started', check: { claimId: claim, cardId, kind, row: 0, otherRows: [], steps: [], startAtMs: Date.now() } });
    await sleep(1_500);
    b.decide(claim, 'valid');
    live();
    journal();
  };

  for (const { number: round, kind, cardType, side } of o.plan.rounds) {
    if (o.aborted()) return b;
    b.scene('roundStart', round, kind, cardType, side).reveal(round);
    journal();
    relay.emit(showState(round, 1, { scene: 'roundStart' }));
    await sleep(1_500);
    relay.emit({ v, type: 'shuffle.scheduled', round, kind, startAtMs: Date.now(), endAtMs: Date.now() + 1_000, songCount: 135 });
    const queue = shuffledQueue(round, 135);
    await o.cold();
    b.startRound(kind, queue, cardType, side);
    // The round so far, caught up at once (its drum, its intro and its start first).
    for (let song = 0; song < SONGS_PER_ROUND - o.liveSongs; song++) {
      ageMs = CATCH_UP_AGE_MS + (SONGS_PER_ROUND - song) * 1_000;
      b.land();
    }
    ageMs = 0;
    journal();
    await sleep(1_000);

    for (let song = 0; song < o.liveSongs && !o.aborted(); song++) {
      const songId = queue[b.position + 1] as number;
      const startAtMs = Date.now();
      const landAtMs = startAtMs + songMs * 0.6;
      const spinSeed = round * 1_000 + song;
      const drum = (rest: number) => relay.emit({ v, type: 'drum', cards: queue.slice(b.position + 1), rest, selectedId: songId, motion: null, atMs: Date.now() });
      o.sent(`spin ${String(spinSeed)}`);
      relay.emit({ v, type: 'transition.scheduled', id: `t${String(spinSeed)}`, to: songId, drum: { removeId: null, targetId: songId, minLaps: 1 }, spinStartAtMs: startAtMs, landAtMs, spinSeed });
      drum(0);
      relay.emit({ v, type: 'heat.sample', value: (song % 10) / 10, fromMs: startAtMs, toMs: landAtMs });
      relay.emit(showState(round, songId, { beat, inSpin: true }));
      await sleep(songMs * 0.3);
      beat = { bpm: 90 + ((round * 45 + song) % 40), beatsPerBar: song % 9 === 0 ? 3 : 4, downbeatAtMs: landAtMs };
      relay.emit(showState(round, songId, { beat, inSpin: true }));
      await sleep(Math.max(0, landAtMs - Date.now()));
      b.land();
      o.sent(`land ${String(round)}:${String(b.position)}`);
      relay.emit({ v, type: 'transition.landed', id: `t${String(spinSeed)}`, songId, position: b.position, atMs: Date.now() });
      journal();
      drum(1);
      for (let i = 0; i < 3; i++) {
        relay.emit(showState(round, songId, { beat }));
        await sleep((songMs * 0.4) / 3);
      }
      await o.afterLanding(round, song);
      if (song === Math.floor(o.liveSongs / 2) && kind !== 'desgraciat') {
        await check('line', 17 + round, () => b.confirmLine().scene('celebration').scene('play'));
      }
    }
    await check(kind === 'desgraciat' ? 'standing' : 'bingo', 100 + round, () => b.scene('celebration'));
    await sleep(1_500);
    if (round === o.plan.rounds.length) break;
    await o.cold();
    b.scene('interval', round + 1);
    journal();
    const sinceMs = Date.now();
    relay.emit(showState(round, 1, { scene: 'interval', interval: { nextRound: round + 1, sinceMs, guideEndMs: sinceMs + 600_000 } }));
    await sleep(o.breakMs);
    relay.emit(showState(round, 1, { scene: 'interval' }));
  }
  b.scene('after');
  journal();
  relay.emit(showState(o.plan.rounds.length, 1, { scene: 'after' }));
  return b;
}
