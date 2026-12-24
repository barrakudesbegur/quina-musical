// The song that's playing becomes a party remix of itself, bar by bar, until the presenters let go. Pure functions: what
// plays when, from the song's beats and chords, with nothing known of the release until it comes (so all of it can run live).
import type { Style, Stage } from './styles.ts';

/** harmony.py's file. */
export interface Harmony {
  songId: number; title: string; artist: string; bpm: number; cents: number; hookSec: number; fromSec: number; toSec: number; endSec: number;
  beats: { beat: number; sec: number; inBar: number; root: number; quality: 'maj' | 'min'; notes: number[]; bass: number | null; voice: [number, number] }[];
  swing: { half: number; twoThirds: number };
  check: { drumLagMs: number };
}

/** Song seconds against clock seconds, once the tempo climbs: from 1 to `top` in a straight line, then steady. */
export interface Warp { t0: number; s0: number; top: number; climbSec: number }
export function warp(t0: number, s0: number, s1: number, top: number): Warp {
  return { t0, s0, top, climbSec: (2 * (s1 - s0)) / (1 + top) };
}
export function rateAt({ t0, top, climbSec }: Warp, t: number): number {
  return t <= t0 ? 1 : t >= t0 + climbSec ? top : 1 + ((top - 1) * (t - t0)) / climbSec;
}
export function clockOf({ t0, s0, top, climbSec }: Warp, s: number): number {
  const d = s - s0;
  if (d <= 0) return t0 + d;
  const climb = (climbSec * (1 + top)) / 2;
  if (d >= climb) return t0 + climbSec + (d - climb) / top;
  const a = (top - 1) / (2 * climbSec);
  return t0 + (a < 1e-9 ? d : (Math.sqrt(1 + 4 * a * d) - 1) / (2 * a));
}

export interface Chord { root: number; quality: 'maj' | 'min'; notes: readonly number[]; bass: number | null }
/** One sound of the kit: a buffer (`key`, see kit.ts) at a clock time. `pitched` ones follow the song while it speeds up. */
export interface Hit { at: number; sound: Sound; gain: number; stop?: number }
export type Sound =
  | { kind: 'drum'; voice: 'kick' | 'clap' | 'hat' | 'open' | 'ride' | 'crash' | 'impact' }
  | { kind: 'snare'; pitch: number }
  | { kind: 'swell'; sec: number }
  | { kind: 'tom'; midi: number }
  | { kind: 'tick'; midi: number }
  | { kind: 'pulse'; midi: number; sec: number; bright: number }
  | { kind: 'bass'; voice: 'offBass' | 'donk'; midi: number; sec: number; bright: number }
  | { kind: 'lead'; voice: 'rave' | 'stab' | 'piano'; notes: readonly number[]; sec: number; bright: number; shape?: { bright: number; fall: number; hall: number } };

export interface Slice { at: number; until: number; songSec: number }
export interface BarPlan {
  t0: number;
  t1: number;
  hits: Hit[];
  /** When the song dips. */
  kicks: number[];
  /** The song stuttering into a step up: these slices of it (from `songSec`, until the next one) instead of it. */
  slices?: Slice[];
  /** The singer chopped over the lead: only the voice, on top of what plays. */
  chops?: Slice[];
  song: Stage['song'];
}

/** The song's beats, its chord on each, and the remix's own beats on them (a slow song counts double). */
export interface Remix {
  style: Style;
  harmony: Harmony;
  warp: Warp;
  /** The index in harmony.beats where it starts, and how many remix beats fit in one of the song's. */
  first: number;
  per: 1 | 2;
  bpm: number;
  swung: boolean;
  lagSec: number;
  /** Which bar each stage starts on. */
  stageBars: readonly number[];
}

/** How much a song may speed up, its pitch with it: past 1.14 the singer was heard as a cartoon more often than as a party
 * (3 songs at 1.14 and about 1.24, twice each). A slowish song needs more to dance at all. */
const MOST = { slow: 1.22, other: 1.15 };
const SLOW_BPM = 112;
const LEAST = 1.05;
/** Bars of the climb. */
const CLIMB_BARS = 4;
const CYCLE = 4;
/** A half beat with more voice than this (of the singer's loudest) is sung. */
const SINGS = 0.25;
/** The chops' rhythm in the second and third bar of a lead: first and last step of each. */
const CHOPS = [[[8, 10], [11, 13], [14, 16]], [[4, 6], [7, 8], [12, 14], [14, 16]]] as const;

export function openRemix(harmony: Harmony, style: Style, press: { at: number; songSec: number }, climb?: number): Remix {
  const { beats } = harmony;
  const per = harmony.bpm < 96 ? 2 : 1;
  const base = harmony.bpm * per;
  const top = climb ?? Math.min(base < SLOW_BPM ? MOST.slow : MOST.other, Math.max(LEAST, style.bpm / base));
  const lagSec = harmony.check.drumLagMs / 1000;
  const first = beats.findIndex((b) => b.sec + lagSec > press.songSec + 0.12 && b.inBar === 0);
  const climbBeats = (CLIMB_BARS * 4) / per;
  const s0 = beats[first].sec + lagSec;
  const w = warp(press.at + (s0 - press.songSec), s0, beats[first + climbBeats].sec + lagSec, top);
  // A step up about every six seconds: every 4 bars when they're short, sooner when they're long.
  const stageBars = [0, 2, 4, 8, 12, 16, 20, 24, 28];
  return { style, harmony, warp: w, first, per, bpm: base * top, swung: harmony.swing.twoThirds > 1.25 * harmony.swing.half, lagSec, stageBars };
}

/** Where a remix step is in the song: `bar` and `step` 0 to 16 (fractions too). */
export function songAt(r: Remix, bar: number, step: number): number {
  const beat = bar * 4 + step / 4;
  let whole = Math.floor(beat + 1e-9);
  let f = beat - whole;
  // A shuffled song's eighths sit on the last third of the beat, and the kit's go with them.
  if (r.swung) f = f <= 0.5 ? (f * 4) / 3 : 2 / 3 + ((f - 0.5) * 2) / 3;
  const inSong = r.first + (whole + f) / r.per;
  whole = Math.floor(inSong);
  const { beats } = r.harmony;
  const a = beats[Math.min(whole, beats.length - 2)].sec;
  const b = beats[Math.min(whole + 1, beats.length - 1)].sec;
  return a + (inSong - Math.min(whole, beats.length - 2)) * (b - a) + r.lagSec;
}
export const stepAt = (r: Remix, bar: number, step: number): number => clockOf(r.warp, songAt(r, bar, step));

/** The singer is singing at a step. */
export function sings(r: Remix, bar: number, step: number): boolean {
  const half = Math.floor((r.first + (bar * 4 + step / 4) / r.per) * 2 + 1e-6);
  return (r.harmony.beats[Math.floor(half / 2)]?.voice[half % 2] ?? 0) > SINGS;
}
export function chordAt(r: Remix, bar: number, step: number): Chord {
  const { beats } = r.harmony;
  return beats[Math.min(beats.length - 1, r.first + Math.floor((bar * 4 + step / 4) / r.per + 1e-6))];
}

/** The lowest note of pitch class `pc` from `low` up. */
const from = (pc: number, low: number) => low + ((((pc - low) % 12) + 12) % 12);
/** The chord's tones going up from `low`, two octaves of them; a tone nobody heard in the song is left out. */
export function ladder(chord: Chord, low: number): number[] {
  const pcs = chord.notes.length ? chord.notes : chord.bass == null ? [] : [chord.bass];
  return [0, 12, 24].flatMap((o) => pcs.map((pc) => from(pc, low) + o)).sort((a, b) => a - b);
}
/** A pattern on a shuffle: what fell between its eighths moves to the one before, when that's free. */
const shuffled = (steps: string) => [...steps].map((c, s) => (s % 2 ? '.' : c !== '.' ? c : steps[s + 1])).join('');
const velocity = (digit: string) => (Number(digit) / 9) ** 1.4;

export function stageOf(r: Remix, bar: number): number {
  const n = r.stageBars.filter((b) => b <= bar).length - 1;
  const last = r.style.stages.length - 1;
  // Held on past the last one, the last two take turns.
  return n <= last ? n : last - ((n - last) % 2);
}

export function remixBar(r: Remix, bar: number): BarPlan {
  const n = stageOf(r, bar);
  const stage = r.style.stages[n];
  const hits: Hit[] = [];
  const kicks: number[] = [];
  const since = bar - r.stageBars.findLast((b) => b <= bar)!;
  const next = r.stageBars.includes(bar + 1) || (bar + 1) % CYCLE === 0;
  const big = (bar + 1) % (2 * CYCLE) === 0 || r.stageBars.includes(bar + 1);
  // The last beat before a step up is a fill; before a big one the kick leaves the last two.
  const fillFrom = big ? 8 : next ? 12 : 16;
  const at = (step: number) => stepAt(r, bar, step);
  const stepSec = (at(16) - at(0)) / 16;
  const drum = (voice: Extract<Sound, { kind: 'drum' }>['voice'], step: number, gain: number, stop?: number) => hits.push({ at: at(step), sound: { kind: 'drum', voice }, gain, ...(stop ? { stop } : {}) });
  for (const track of stage.drums) {
    const steps = track.steps[since % track.steps.length];
    for (let s = 0; s < 16; s++) {
      if (steps[s] === '.' || (track.voice === 'kick' && s >= fillFrom && s > 8)) continue;
      if (r.swung && track.voice === 'hat' && s % 2) continue;
      drum(track.voice, s, track.gain * velocity(steps[s]), track.voice === 'open' ? at(s + 1.9) : undefined);
      if (track.voice === 'kick') kicks.push(at(s));
    }
  }
  for (let s = fillFrom; s < 16; s++) {
    if (r.swung && s % 2) continue;
    const u = (s - fillFrom + 1) / (16 - fillFrom);
    hits.push({ at: at(s), sound: { kind: 'snare', pitch: Math.round(4 * u) }, gain: 0.1 + 0.2 * u ** 1.5 });
  }
  if (big) hits.push({ at: at(8), sound: { kind: 'swell', sec: Number((8 * stepSec).toFixed(2)) }, gain: 0.2 });
  if (since === 0 || bar % (2 * CYCLE) === 0) drum('crash', 0, since === 0 ? 0.26 : 0.18);

  if (stage.bass) {
    const { voice, low, hold, gain, bright = 1 } = stage.bass;
    const steps = stage.bass.steps[since % stage.bass.steps.length];
    for (let s = 0; s < 16; s++) {
      const { bass } = chordAt(r, bar, s);
      if (steps[s] === '.' || bass == null || (big && s >= 14)) continue;
      const root = from(bass, low);
      // A fifth over the bass only when the song has that note in its chord.
      const fifth = chordAt(r, bar, s).notes.includes((bass + 7) % 12);
      const midi = steps[s] === '8' ? root + 12 : steps[s] === '5' && fifth ? root + 7 : root;
      hits.push({ at: at(s), sound: { kind: 'bass', voice, midi, sec: Number((hold * stepSec * 0.92).toFixed(3)), bright }, gain });
    }
  }
  // Under the lead the singer comes back in pieces: the start of what they'd be singing, a few times in the middle of it,
  // and the lead leaves them the room.
  const word = [0, 4, 8].find((s) => sings(r, bar, s) && sings(r, bar, s + 2));
  const cuts = stage.chops && !big && word != null ? CHOPS[(since % 4) - 1] ?? [] : [];
  const chops = cuts.map(([s, end]) => ({ at: at(s), until: at(end), songSec: songAt(r, bar, word!) }));
  for (const { voice, steps: bars, gain, low, hold, bright = 5000, shape } of stage.leads ?? []) {
    const steps = bars[since % bars.length];
    const row = r.swung ? shuffled(steps) : steps;
    for (let s = 0; s < 16; s++) {
      if (row[s] === '.' || (big && s >= 8) || (voice === 'rave' && cuts.some(([start, end]) => s >= start && s < end))) continue;
      const tones = ladder(chordAt(r, bar, s), low);
      if (!tones.length) continue;
      const each = tones.length / 3;
      const notes = row[s] === 'c' ? tones.slice(0, Math.max(3, each + 1)) : [tones[Math.min(tones.length - 1, Number(row[s]))]];
      hits.push({ at: at(s), sound: { kind: 'lead', voice, notes, sec: Number((hold * stepSec * 0.95).toFixed(3)), bright, shape }, gain: gain * (s % 4 ? 0.88 : 1) });
    }
  }
  // Into a step up, the word being sung stutters: eighths, then two sixteenths.
  const stutter = [8, 10, 12, 14, 15, 16];
  const slices = big && !r.swung && sings(r, bar, 8) ? stutter.slice(0, -1).map((s, i) => ({ at: at(s), until: at(stutter[i + 1]), songSec: songAt(r, bar, 8) })) : undefined;
  return { t0: at(0), t1: at(16), hits, kicks, song: stage.song, ...(slices ? { slices } : {}), ...(chops.length ? { chops } : {}) };
}

/** The bar after the release: the kit runs up to a breath of one beat, and the next song lands on the bar line. */
export function releaseBar(r: Remix, bar: number): BarPlan & { breathAt: number } {
  const last = r.style.stages[stageOf(r, bar)];
  const at = (step: number) => stepAt(r, bar, step);
  const hits: Hit[] = [];
  const kicks = [0, 4, 8].map(at);
  for (const t of kicks) hits.push({ at: t, sound: { kind: 'drum', voice: 'kick' }, gain: 0.5 });
  const roll = r.swung ? [0, 2, 4, 6, 8, 9.33, 10.67] : [0, 2, 4, 6, 8, 9, 10, 11];
  roll.forEach((s, i) => {
    const u = i / (roll.length - 1);
    const time = r.swung && s > 8 ? stepAt({ ...r, swung: false }, bar, s) : at(s);
    hits.push({ at: time, sound: { kind: 'snare', pitch: Math.round(7 * u) }, gain: 0.13 + 0.24 * u });
  });
  hits.push({ at: at(8), sound: { kind: 'swell', sec: Number((at(16) - at(8)).toFixed(2)) }, gain: 0.3 });
  const tones = ladder(chordAt(r, bar, 0), 60).slice(0, 4);
  if (tones.length) for (const s of [0, 6]) hits.push({ at: at(s), sound: { kind: 'lead', voice: 'stab', notes: tones, sec: 0.35, bright: 6500, shape: { bright: 6500, fall: 0.2, hall: 0.9 } }, gain: 0.2 });
  return { t0: at(0), t1: at(16), hits, kicks, song: { ...last.song, bass: 0 }, breathAt: at(12) };
}
