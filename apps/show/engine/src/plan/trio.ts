// The Trio (GLOSSARY): how a Suspense sounds and looks while three songs could be the next one. The gold window jumps
// between three covers, and with every jump that record takes over from the last, as on a DJ's fader, over the drums of the
// song that will land. The
// looks get shorter and faster until the presenters let go; then one last race, a breath with no record in it (only the
// landing song's drums, and the last record ringing away: never a silence, D686), and the song that
// lands. Pure, like the planner: every time and level is worked out here, and the runtime only plays them.
//
// The recipe is the lab's (tools/tease-party, 25 Dec 2026), chosen by the user. All of it is known as it opens but the
// end, so each look is scheduled just before it starts, and the projector gets the whole list at once.
import type { Analysis, Hook } from '../analysis.ts';
import type { PhaseEffects } from '../config.ts';
import { LOOKAHEAD_SEC, eventStart, trimDbFor, type Plan } from './planner.ts';
import { impactName, impactLayer, classicLanding } from './landing.ts';
import { RECIPES, ramp, set, sfx } from './recipes.ts';
import { dbToGain, type DeckClock } from './timeline.ts';
import type { PlanEvent } from './events.ts';
import type { Lines } from './lines.ts';
import type { SuspenseOpen } from './suspense.ts';
import { SUSPENSE, TRIO } from '../config.ts';

/** A place among the three, as they stand on the screen: left, middle, right. */
export type Place = 0 | 1 | 2;
export const PLACES: readonly Place[] = [0, 1, 2];

/** A song of the Trio, measured as it was decoded (audio/trio.ts). */
export interface TrioSong {
  songId: number;
  analysis: Analysis;
  /** The hook its looks start from; the landing song lands on it. */
  hook: Hook;
  /** Its tempo there: a few songs' chorus isn't at the song's (hookBpm). */
  bpm: number;
  /** How loud its first bar is once trimmed, by what an ear weighs (dB): the three are evened by it. */
  heardDb: number;
  /** How long before the hook its singer comes in, when the band plays there too; else 0 (alone it is a hole). */
  pickupSec: number;
  lines: Lines | null;
  /** The beat, from the hook, where its fullest bar of drums starts: the landing song's is the floor under them all. */
  groove: number;
  /** The beat (from the hook) where the drums of the breath before its landing start: its own last ones before the hook
   * when it has them there, else the end of its groove's bar. */
  breath: number;
}

/** One jump of the window: `who` is looked at from `at` to `end`, `beats` of the clock's, which goes at `bpm`. */
export interface Look {
  who: Place;
  at: number;
  end: number;
  beats: number;
  /** Beats since the first look: where the floor's bar is. */
  beat: number;
  bpm: number;
  /** Times round the three before this one: the tempo climbs with each. */
  lap: number;
  /** Its record gives way to the next one's from this long before its end to this long after. */
  over: readonly [before: number, after: number];
}

export interface TrioOpen {
  three: readonly [TrioSong, TrioSong, TrioSong];
  lands: Place;
  /** The window's way round the three, drawn: where the landing song comes in it gives nothing away. */
  order: readonly Place[];
  /** When the first record starts to come in, under the song that stops. */
  opensAt: number;
  /** Every look until the Suspense would release by itself. */
  looks: readonly Look[];
}

/** How many beats the breath before a landing lasts, at the landing song's tempo: more when its singer comes in before
 * the hook, so there is a breath before the singer too. */
export const breathBeats = (own: number, pickupSec: number): number => Math.max(1, Math.round((TRIO.breathSec * own) / 60), Math.ceil(pickupSec && ((pickupSec + TRIO.breathAloneSec) * own) / 60));

/** A song's beats counted from its hook. */
export class HookBeats {
  private readonly beats: readonly number[];
  private readonly hook: number;
  constructor({ analysis, hook }: Pick<TrioSong, 'analysis' | 'hook'>) {
    this.beats = analysis.beats;
    this.hook = nearest(this.beats, hook.downbeatSec);
  }
  /** Seconds in the song of beat `k` from its hook; whole and part beats, on past the ends at its tempo. */
  at(k: number): number {
    const p = this.hook + k;
    const i = Math.min(this.beats.length - 2, Math.max(0, Math.floor(p)));
    return this.beats[i] + (p - i) * (this.beats[i + 1] - this.beats[i]);
  }
}
/** A song's tempo over the two bars from its hook. */
export const hookBpm = (analysis: Analysis, hook: Hook): number => {
  const beats = new HookBeats({ analysis, hook });
  return (60 * 8) / (beats.at(8) - beats.at(0));
};
/** Its beats are even enough there to be cut on: a few songs have a bar counted wrong at their chorus. */
export const isSteady = (analysis: Analysis, hook: Hook): boolean => {
  const beats = new HookBeats({ analysis, hook });
  return [0, 2, 4, 6].every((k) => Math.abs((beats.at(k + 2) - beats.at(k)) / (beats.at(8) - beats.at(0)) - 0.25) < 0.25 * TRIO.steady);
};
const nearest = (beats: readonly number[], sec: number): number => beats.reduce((best, b, k) => (Math.abs(b - sec) < Math.abs(beats[best] - sec) ? k : best), 0);

/** Beats of the song in one of the clock's: a song at half or double the tempo keeps its own. */
const fold = (song: number, clock: number): number => [0.5, 1, 2].reduce((a, b) => (Math.abs(Math.log((clock * a) / song)) <= Math.abs(Math.log((clock * b) / song)) ? a : b));

/** How far a song's tempo is from the clock's, once folded: 0.08 is 8 %. */
export const tempoGap = (song: number, clock: number): number => Math.abs(Math.log((clock * fold(song, clock)) / song));

/**
 * The songs to stand beside `next` (the engine prepares them while the song before plays): two still to play that can go
 * at its tempo, and a spare for when one of them can't play. Drawn from `rng` among the ones within TRIO.nearTempo; when
 * fewer than two are, the nearest within TRIO.farTempo. Null when there aren't two (the Suspense is then the build over
 * the song playing).
 */
export function drawDecoys(next: { bpm?: number; beatsPerBar?: number }, pending: readonly { id: number; bpm?: number; beatsPerBar?: number }[], rng: () => number): number[] | null {
  const { bpm } = next;
  if (!bpm || (next.beatsPerBar ?? 4) !== 4) return null;
  const able = pending.flatMap((s) => (s.bpm && (s.beatsPerBar ?? 4) === 4 ? [{ id: s.id, gap: tempoGap(s.bpm, bpm) }] : [])).filter((s) => s.gap <= TRIO.farTempo);
  const near = able.filter((s) => s.gap <= TRIO.nearTempo);
  const pool = near.length >= 2 ? near : able.sort((a, b) => a.gap - b.gap).slice(0, 2);
  if (pool.length < 2) return null;
  const drawn: number[] = [];
  while (drawn.length < 3 && pool.length) drawn.push(...pool.splice(Math.floor(rng() * pool.length), 1).map((s) => s.id));
  return drawn;
}

/** How a look of `sec` gives way to the next, on a clock at `bpm`. */
const overOf = (sec: number, bpm: number): Look['over'] => {
  const half = Math.min(TRIO.over.share * sec, (TRIO.over.beats * 60) / bpm) / 2;
  return [half, half];
};

const clockAt = (own: number, lap: number): number => own * Math.min(TRIO.top - TRIO.raceRoom, TRIO.start + TRIO.perLap * lap);

/** The looks while the presenters hold it, round and round in `order`, from `start` until one ends past `until`. */
export function holdLooks(own: number, order: readonly Place[], start: number, until: number): Look[] {
  let long = 4;
  while ((long * 2 * 60) / clockAt(own, 0) <= TRIO.lookSec) long *= 2;
  const looks: Look[] = [];
  let at = start;
  let beat = 0;
  for (let i = 0; at < until; i++) {
    const lap = Math.floor(i / 3);
    // A long look at the three, then shorter ones: never down to a beat, that is for when they let go.
    const beats = lap === 0 ? long : 2;
    const bpm = clockAt(own, lap);
    const end = at + (beats * 60) / bpm;
    looks.push({ who: order[i % 3], at, end, beats, beat, bpm, lap, over: overOf(end - at, bpm) });
    at = end;
    beat += beats;
  }
  return looks;
}

/** They let go: one last race from `at`, in shorter looks and ever faster, up to TRIO.top of the landing song's tempo, and one
 * look long enough to be heard before the breath: at a song that isn't it, and never first the one just seen. */
export function raceLooks(own: number, lands: Place, at: number, last: Look | null): Look[] {
  const lap = last?.lap ?? 0;
  const from = clockAt(own, lap);
  const race = 60 / from > TRIO.slowBeatSec ? TRIO.slowRace : TRIO.race;
  const others = PLACES.filter((p) => p !== lands);
  const ways = others.flatMap((end) => [1, 2].map((step) => race.map((_, i) => ((end + step * (race.length - 1 - i)) % 3) as Place)));
  const order = ways.find((w) => w[0] !== last?.who)!;
  let beat = last ? last.beat + last.beats : 0;
  /** How long after its beat a look is all there. */
  let full = last?.over[1] ?? 0;
  return race.map((beats, i) => {
    const bpm = from + (own * TRIO.top - from) * (i / (race.length - 1));
    const end = at + (beats * 60) / bpm;
    const [before, after] = overOf(end - at, bpm);
    // The last record is alone from its beat, and stops at its end: the breath is only it and the drums.
    const over: Look['over'] = i === race.length - 1 ? [TRIO.lastCutSec, 0] : i === race.length - 2 ? [Math.min(before + after, end - at - full), 0] : [before, after];
    full = over[1];
    const look: Look = { who: order[i], at, end, beats, beat, bpm, lap, over };
    at = look.end;
    beat += beats;
    return look;
  });
}

/** A long look brings its singer's way in, over the end of the one before (never the first of all: a song was playing). */
const wayIn = (trio: Pick<TrioOpen, 'three'>, look: Look): number => (look.beats >= 4 && look.beat > 0 ? trio.three[look.who].pickupSec : 0);

/** When a look's record starts to sound, `before` being the look it takes over from: under the end of it. */
function comesIn(trio: Pick<TrioOpen, 'three' | 'opensAt'>, look: Look, before: Look | undefined): number {
  if (!before) return trio.opensAt;
  const way = wayIn(trio, look);
  return look.at - Math.max(before.over[0], way && way + TRIO.wayInFadeSec);
}

/** When look `i` starts to sound. Null once there are no more. */
export function soundsAt(trio: Pick<TrioOpen, 'three' | 'looks' | 'opensAt'>, i: number): number | null {
  const look = trio.looks[i];
  return look ? comesIn(trio, look, trio.looks[i - 1]) : null;
}

/** The level each of the three plays at: its trim, and what brings it as loud as the one in the middle. */
function gainOf({ three }: Pick<TrioOpen, 'three'>, who: Place): number {
  const middle = three.map((s) => s.heardDb).sort((a, b) => a - b)[1];
  const { analysis, hook, heardDb } = three[who];
  return dbToGain(trimDbFor(analysis, hook) + Math.min(TRIO.evenDb[1], Math.max(TRIO.evenDb[0], middle - heardDb)));
}

/** Where look `look`'s record is at its start, and how fast it turns. */
function record(trio: Pick<TrioOpen, 'three'>, look: Look): { from: number; rate: number } {
  const song = trio.three[look.who];
  const beats = new HookBeats(song);
  const from = beats.at(0);
  const to = beats.at(look.beats * fold(song.bpm, look.bpm));
  const rate = (to - from) / (look.end - look.at);
  if (look.beats > 1) return { from, rate };
  // A bite is a word: a short look starts where the singer does, near the beat.
  const beat = beats.at(1) - from;
  const word = song.lines?.find(([x]) => Math.abs(x - from) < TRIO.wordBeats * beat)?.[0];
  return { from: Math.max(0, (word ?? from) - TRIO.wordLeadSec), rate };
}

/** What look `look` plays, taking over from `before`: its record, the floor under it and the peg the window clicks on. */
export function lookEvents(trio: TrioOpen, look: Look, before: Look | undefined): PlanEvent[] {
  const { from, rate } = record(trio, look);
  const at = comesIn(trio, look, before);
  const way = wayIn(trio, look);
  // All there when its singer starts, or once the one before has gone.
  const full = way ? look.at - way : look.at + (before ? before.over[1] : (TRIO.firstBeats * 60) / look.bpm);
  const [giving, after] = look.over;
  return [
    sfx('peg', look.at, TRIO.pegDb),
    { kind: 'look', songId: trio.three[look.who].songId, at, end: look.end + after, offset: Math.max(0, from - (look.at - at) * rate), rate, gain: gainOf(trio, look.who), inSec: full - at, outSec: giving + after },
    ...floorEvents(trio, look),
  ];
}

/** One floor under all the looks: the drums of the song that lands. The voices change, the beat doesn't. */
function floorEvents({ three, lands }: Pick<TrioOpen, 'three' | 'lands'>, look: Look): PlanEvent[] {
  const song = three[lands];
  const beats = new HookBeats(song);
  const bar = song.analysis.tempo.beatsPerBar;
  const events: PlanEvent[] = [];
  // On from where the last look left the bar, a bar at a time.
  for (let done = 0; done < look.beats - 1e-6;) {
    const inBar = (look.beat + done) % bar;
    const n = Math.min(look.beats - done, bar - inBar);
    const [at, end] = [done, done + n].map((k) => look.at + (k * 60) / look.bpm);
    const [x, y] = [beats.at(song.groove + inBar), beats.at(song.groove + inBar + n)];
    events.push({ kind: 'floor', songId: song.songId, at, end, offset: x, rate: (y - x) / (end - at) });
    done += n;
  }
  return events;
}

const floorGain = ({ three, lands }: Pick<TrioOpen, 'three' | 'lands'>): number => dbToGain(trimDbFor(three[lands].analysis, three[lands].hook));

/**
 * Open the Trio over the song playing (or over none): it stops on its next beat, giving way to the first record, and that
 * beat rings on. `releaseBy`: when the Suspense lets go by itself.
 */
export function openTrio({ now, A, three, lands, order, phase, releaseBy }: {
  now: number; A: { songId: number; analysis: Analysis; deck: DeckClock } | null; three: TrioOpen['three']; lands: Place; order: readonly Place[]; phase: PhaseEffects; releaseBy: number;
}): SuspenseOpen {
  const { bpm: own, hook } = three[lands];
  const spinStart = now + LOOKAHEAD_SEC;
  const stop = A && nextBeat(A.analysis, A.deck, now + TRIO.stopAfterSec);
  const start = stop?.at ?? spinStart + TRIO.stopAfterSec;
  // The song that stops gives way over its last half beat.
  const opensAt = stop ? Math.max(spinStart, start - stop.beatSec / 2) : spinStart;
  const events: PlanEvent[] = [set('looks.hpf', start, TRIO.raceHpfHz[0]), set('looks.floor', start, floorGain({ three, lands }) * TRIO.floor[0])];
  if (stop) {
    const { beatSec } = stop;
    events.push(
      set('echo.time', spinStart, beatSec / 2), set('echo.feedback', spinStart, TRIO.ring.feedback), set('echo.return', spinStart, TRIO.ring.level),
      ramp('A.echoSend', opensAt, opensAt + 0.02, 0, TRIO.ring.send),
      ramp('A.gain', opensAt, start, 1, 0),
      ramp('echo.return', start, start + TRIO.ring.beats * beatSec, TRIO.ring.level, 0),
      // The echo as every other move finds it.
      set('echo.feedback', start + (TRIO.ring.beats + 0.5) * beatSec, 0), set('echo.return', start + (TRIO.ring.beats + 1) * beatSec, 1),
    );
  } else if (A) {
    // No beat left in it (its quiet end): it fades.
    events.push(ramp('A.gain', spinStart, start, 1, 0));
  }
  const beat = 60 / own;
  return {
    phase, spinStart, loopStart: start, bar: 4 * beat, beat, bpb: 4, hook, exit: null, exitIndex: null,
    a: A ? { songId: A.songId, stopAt: start + 0.02, exitStart: opensAt } : null,
    events, overA: null,
    // One is still being heard when it lets go by itself, for long enough to bring the race in under its end.
    trio: { three, lands, order, opensAt, looks: holdLooks(own, order, start, releaseBy + SUSPENSE.scheduleAheadSec + (TRIO.over.beats * 60) / own) },
  };
}

/** The first beat of a song playing on `deck` from `from` on, and how long the one before it lasted; null when none is
 * left before its end or it has a hole there. */
function nextBeat(analysis: Analysis, deck: DeckClock, from: number): { at: number; beatSec: number } | null {
  const rate = deck.rate || 1;
  const { beats } = analysis;
  const i = beats.findIndex((b) => deck.startCtx + (b - deck.offset) / rate >= from);
  if (i < 1) return null;
  const at = deck.startCtx + (beats[i] - deck.offset) / rate;
  const beatSec = (beats[i] - beats[i - 1]) / rate;
  return at - from <= 2 * beatSec && beatSec < 1.5 ? { at, beatSec } : null;
}

/** They let go (or it lets go by itself) at `releaseAt`, with the looks before `firstFree` already scheduled: the race
 * from where the last of them ends, the breath and the landing. An ordinary Plan, so the show lands it like any other. */
export function releaseTrio({ open, trio, releaseAt, firstFree, id }: { open: SuspenseOpen; trio: TrioOpen; releaseAt: number; firstFree: number; id: string | null }): { plan: Plan; looks: readonly Look[]; gapAt: number } {
  const { three, lands, looks } = trio;
  const song = three[lands];
  const { hook, analysis, bpm: own } = song;
  const { phase } = open;
  const heard = looks.slice(0, firstFree);
  const last = heard.at(-1) ?? null;
  const race = raceLooks(own, lands, Math.max(last?.end ?? looks[0].at, releaseAt + SUSPENSE.minReleaseLeadSec), last);
  const all: TrioOpen = { ...trio, looks: [...heard, ...race] };
  const gapAt = race.at(-1)!.end;
  // The breath is at its own tempo already, as its drums lead into the hook in the song.
  const ownBeat = 60 / own;
  const breath = breathBeats(own, song.pickupSec);
  const T = gapAt + breath * ownBeat;

  const events = race.flatMap((look, i) => lookEvents(all, look, race[i - 1] ?? last ?? undefined));
  // Over the race the records lose their low end, to come back with the landing, and the drums rise.
  const floor = floorGain(trio);
  events.push(ramp('looks.hpf', race[0].at, gapAt, TRIO.raceHpfHz[0], TRIO.raceHpfHz[1], 'exp'), ramp('looks.floor', race[0].at, gapAt, floor * TRIO.floor[0], floor * TRIO.floor[1]));

  const lead = Math.min(hook.downbeatSec, song.pickupSec + TRIO.cutSec);
  const bStart = T - lead;
  const trimDb = trimDbFor(analysis, hook);
  const trim = dbToGain(trimDb);
  const big = dbToGain(trimDb + TRIO.landDb);
  events.push(
    ramp('B.gain', bStart, bStart + TRIO.cutSec, 0, 1),
    // It comes in bigger than it was among the three, and settles.
    set('B.trim', bStart, big), ramp('B.trim', T + TRIO.landBeats * ownBeat, T + 2 * TRIO.landBeats * ownBeat, big, trim),
    ...impactLayer({ T, phase }),
  );
  // The breath: no record, only its drums, until it comes in itself; the last record rings away over them.
  const beats = new HookBeats(song);
  const [from, to] = [beats.at(song.breath), beats.at(song.breath + breath)];
  const { feedback, level, send } = TRIO.ring;
  const lastAt = race.at(-1)!.at;
  events.push(
    set('looks.floor', gapAt + TRIO.cutSec, floor * (song.breath < 0 ? TRIO.breathFloor.own : TRIO.breathFloor.lent)),
    { kind: 'floor', songId: song.songId, at: gapAt, end: bStart + TRIO.cutSec, offset: from, rate: (to - from) / (T - gapAt) },
    set('echo.time', lastAt, 30 / (own * TRIO.top)), set('echo.feedback', lastAt, feedback), set('echo.return', lastAt, level), set('looks.ring', lastAt, send),
    ramp('echo.return', gapAt, T, level, TRIO.breathRing), ramp('echo.return', T, T + TRIO.cutSec, TRIO.breathRing, 0),
    // The echo as every other move finds it.
    set('echo.feedback', T + 0.01, 0), set('echo.return', T + 0.4, 1),
  );
  const recipe = RECIPES.SUSPENSE;
  const bar = hook.barSecLocal || analysis.tempo.barSecMedian;
  const plan: Plan = {
    id, kind: 'suspense', recipe: recipe.id, recipeName: recipe.name, family: recipe.family, shape: recipe.shape, exit: open.exit, variant: null,
    phase: phase.name, now: releaseAt, spinStart: open.spinStart, T, D: T - open.spinStart,
    window: { dMin: 0, dTarget: T - open.spinStart, dMax: T - open.spinStart },
    exitAt: open.loopStart, exitIndex: null, landIndex: null, bridgeBars: 0, gapBeats: 0, teaseBars: 0, entrance: null, teaseStyle: null, blend: null,
    signature: null, landing: 'cymbal', impact: impactName(classicLanding(phase)), layers: [], phraseClass: null, relaxed: false, cost: null, candidates: 0,
    hook: { id: hook.id, tag: hook.tag, downbeatSec: hook.downbeatSec, downbeatIndex: hook.downbeatIndex, pickupSec: song.pickupSec, bar, beat: bar / 4 },
    // The song before stopped as the Trio opened (its events are the opening's).
    a: null, leave: null,
    b: { songId: song.songId, startCtx: bStart, offset: hook.downbeatSec - lead, rate: 1, lead, trimDb, bpm: own },
    trio: { songIds: three.map((s) => s.songId), looks: all.looks.length, gapAt },
    events: events.sort((x, y) => eventStart(x) - eventStart(y)),
  };
  return { plan, looks: all.looks, gapAt };
}
