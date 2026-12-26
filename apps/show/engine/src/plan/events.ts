// The timed events a plan is made of, and their constructors. Recipes, moves and layers build them; only
// audio/scheduler.ts maps them onto Web Audio. Times are AudioContext seconds. A = the outgoing deck,
// B = the incoming deck.
//
// Targets: A|B . gain hpf lpf echoSend reverbSend rate · echo.time echo.feedback echo.hpf echo.return ·
//          reverb.return reverb.hpf · bus.hpf · looks.hpf looks.floor looks.ring (a Trio's)
import type { RateRamp } from './rate.ts';

export type { RateRamp } from './rate.ts';

/** An audio parameter the scheduler can set or ramp: a deck's own chain, or a shared send or bus. */
export type ParamTarget =
  | `${'A' | 'B'}.${'gain' | 'hpf' | 'lpf' | 'echoSend' | 'reverbSend' | 'rate'}` | 'B.trim'
  | 'echo.time' | 'echo.feedback' | 'echo.hpf' | 'echo.return' | 'reverb.return' | 'reverb.hpf' | 'bus.hpf'
  | 'looks.hpf' | 'looks.floor' | 'looks.ring';

/** Parameters of each synth voice, as audio/synth/fx.ts reads them. Times are AudioContext seconds. */
export interface SynthParams {
  riser: { t0: number; t1: number; fromHz: number; toHz: number; fromDb: number; toDb: number; tone?: boolean };
  snareRoll: { t0: number; t1: number; beat: number; pitchTo: number; stages: number[]; velFrom: number; velTo: number };
  swell: { t0: number; t1: number; peakDb: number };
  impact: { at: number; level: number };
  kicks: { times: number[]; level: number };
  downlifter: { t0: number; t1: number; peakDb: number };
  /** P4: hand claps (three band-passed noise bursts each), or a stomp when `stomp`. */
  claps: { times: number[]; level: number; stomp?: boolean };
}
export type SynthName = keyof SynthParams;

/** A deck's own stems (tools/prep/stems.py): stored drums, bass and vocals. */
export type StemName = 'drums' | 'bass' | 'vocals';
/** A part of a deck's mix a stem lane can play or remove: a stored stem, or `other` (mix − the stems). */
export type LanePart = StemName | 'other';
export const LANE_PARTS = ['drums', 'bass', 'vocals', 'other'] as const satisfies readonly LanePart[];

/** One slice of a loop roll or a chop: audio from `offset`, played at `at` for `dur`, resampled by `rate`. */
export interface Slice {
  at: number;
  offset: number;
  dur: number;
  gain: number;
  /** Playback rate (pitch and speed); 1 when left out. */
  rate?: number;
}

/**
 * Where a slices event reads its audio (P2). `mix` and `stem` offsets are song seconds (a stem is read
 * from the deck's decoded stems); a `signature` offset is seconds in that Signature's own file.
 */
export type SliceSource = { from: 'mix' } | { from: 'stem'; part: StemName } | { from: 'signature'; id: string };

// The timed events a recipe returns, discriminated by `kind`. A synth event is further discriminated by `name`.
export interface SetEvent {
  kind: 'set';
  target: ParamTarget;
  at: number;
  value: number;
}

export interface RampEvent {
  kind: 'ramp';
  target: ParamTarget;
  t0: number;
  t1: number;
  from: number;
  to: number;
  curve: 'lin' | 'exp';
}

export interface SfxEvent {
  kind: 'sfx';
  name: string;
  at: number;
  gainDb: number;
}

/** One synth voice, by name: `{ kind: 'synth', name: 'riser', params: SynthParams['riser'] }`. */
export type SynthEventOf<N extends SynthName> = { kind: 'synth'; name: N; params: SynthParams[N] };
export type SynthEvent = { [N in SynthName]: SynthEventOf<N> }[SynthName];

/**
 * Slices of a deck's audio (a loop roll, a vocal chop). By default A's mix through the deck's chain
 * (filters and fader apply). P2: `source` reads a stem or a Signature instead; `direct` plays past the
 * deck's fader (a chop of B while B is still closed); `fadeMs` and `hpfHz` shape every slice.
 */
export interface SlicesEvent {
  kind: 'slices';
  deck: 'A' | 'B';
  slices: Slice[];
  source?: SliceSource;
  direct?: boolean;
  fadeMs?: number;
  hpfHz?: number;
  /**
   * Snap every slice's offset to the source's onset: the first loud point within `searchSec` of the first
   * slice's offset, then past at most `consonantSec` of noise-like consonant, so the grain starts on a vowel.
   */
  snap?: { searchSec: number; consonantSec: number };
}

export interface SpinbackEvent {
  kind: 'spinback';
  deck: 'A';
  at: number;
  fromPos: number;
  seconds: number;
  rateFrom: number;
  dur: number;
}

/** How one stem comes in: from `from` to `to` over [t0, t1], then held. */
export interface StemEnvelope {
  from: number;
  to: number;
  t0: number;
  t1: number;
}

export type StemParts = Partial<Record<StemName, StemEnvelope>>;

/**
 * Parts of B's own stems, played in sync with B's timeline over [at, until] (a Tease at B's tempo). Each
 * part ramps from `from` to `to` over [t0, t1], holds, and is cut (10 ms) at `until`.
 */
export interface StemsEvent {
  kind: 'stems';
  deck: 'B';
  at: number;
  until: number;
  parts: StemParts;
}

/**
 * B's bars before its hook, stretched to A's tempo (the Blend, R8): the render's file time `fileAt` plays at
 * `at`, so its hook downbeat plays at the landing; parts ramp in like StemsEvent and are cut at `until`.
 */
export interface BlendEvent {
  kind: 'blend';
  deck: 'B';
  at: number;
  until: number;
  fileAt: number;
  parts: StemParts;
  /** High-passes the parts (D16's stretched vocals, against bleed). */
  hpfHz?: number;
}

/** Breakpoints `[time, value]`: linear between them, held before the first and after the last. */
export type LanePoints = readonly (readonly [number, number])[];

/**
 * P1, a stem lane: one part of the deck's own song, sample-locked to its main source over [at, until] (cut
 * in 5 ms at `until`). Levels are in part units, where 1 is the part as it sounds in the mix:
 * - `direct` goes into the deck's chain (trim → filters → fader), so −1 removes the part from the deck's
 *   mix and 0 leaves the mix as it is;
 * - `solo` plays the part alone past the deck's filters and fader (at its loudness trim): A's voice carrying on
 *   dry over its braking band (D15), B's voice while B's fader is still closed (D9's "ghost becomes a voice");
 * - `echo` and `reverb` send the part alone into the shared echo or reverb, past the fader (a vocal throw, a
 *   ghost).
 * A lane plays while the deck runs at rate 1, inside its decoded stems. `rate` gives the lane the deck's own
 * rate automation from `rate.t0` (the same calls on its playbackRate, so the same k-rate values per render
 * quantum): a −1 lane then still cancels its part while the deck brakes (D15).
 */
export interface StemLaneEvent {
  kind: 'stemLane';
  deck: 'A' | 'B';
  part: LanePart;
  at: number;
  until: number;
  direct: LanePoints;
  solo?: LanePoints;
  echo?: LanePoints;
  reverb?: LanePoints;
  rate?: RateRamp;
}

/** What a pre-verb is rendered from: B's mix (the chord) or its vocal stem (its first word). */
export type PreverbSource = 'mix' | 'vocals';

/**
 * P3, a pre-verb swell (D12): the render of B's first beat (its mix, or its vocals when `source` says so)
 * reversed through the reverb, played over [at, until] so it ends a breath before B's pickup, with a high-pass,
 * past B's fader.
 */
export interface PreverbEvent {
  kind: 'preverb';
  deck: 'B';
  hookId: string;
  at: number;
  until: number;
  gainDb: number;
  hpfHz: number;
  source?: PreverbSource;
}

/**
 * An approved Signature of the deck's song (its own file): its anchor (first downbeat, or a shout's
 * attack) sounds at `at`, resampled by `rate`; it fades out at `until`. `echo` sends it into the echo bus.
 * `from` starts it later than its file does (a loop of D5's riff bed that comes in mid-riff, or skips its
 * pre-roll); `fadeSec` replaces the default fades (short seams between loops).
 */
export interface SignatureEvent {
  kind: 'signature';
  deck: 'A' | 'B';
  id: string;
  at: number;
  anchorSec: number;
  rate: number;
  gainDb: number;
  until: number;
  echo: number;
  from?: number;
  fadeSec?: number;
}

/**
 * One stroke of a scratch (D19): the grain's position goes from `p0` to `p1` (seconds of the source past the
 * scratch's `offset`) over [t0, t1], eased like a hand on the record (still at both ends) or at a steady speed
 * (`ease: false`, the forward release).
 */
export interface ScratchStroke {
  t0: number;
  t1: number;
  p0: number;
  p1: number;
  ease: boolean;
}

/**
 * P7, a scratch (D19): B's first syllable (its call Signature, or its vocal stem from the pickup) read along a
 * position curve of strokes, forward and backward like a hand moving the record, rendered when the plan is
 * applied (no negative playbackRate needed) and played past B's fader over [at, until]. `gate` is the
 * crossfader (breakpoints of the level, 0–1); `gainDb` its level; a little needle noise follows the hand's speed.
 */
export interface ScratchEvent {
  kind: 'scratch';
  deck: 'B';
  at: number;
  until: number;
  source: SliceSource;
  /** Where the grain starts in the source (song seconds for a stem, file seconds for a Signature). */
  offset: number;
  strokes: readonly ScratchStroke[];
  gate: LanePoints;
  gainDb: number;
  hpfHz: number;
  /** Snap `offset` to the syllable's onset (P2's snap). */
  snap?: { searchSec: number; consonantSec: number };
}

/**
 * A Decoy (GLOSSARY): during a Suspense, a song the drum hovers over plays from `offset` at `at`, low-passed, until a
 * tape stop at `cutAt` over `cutSec` cuts it off (plan/suspense.ts suspenseTease). It never counts.
 */
export interface DecoyEvent {
  kind: 'decoy';
  songId: number;
  at: number;
  offset: number;
  cutAt: number;
  cutSec: number;
  gainDb: number;
  lpfHz: number;
}

/**
 * A look at one of a Trio's three songs (plan/trio.ts): its record without its own drums, from `offset` (song seconds)
 * at `rate`, between `at` and `end`, at `gain`, fading in over `inSec` and out over `outSec` with equal power.
 */
export interface LookEvent {
  kind: 'look';
  songId: number;
  at: number;
  end: number;
  offset: number;
  rate: number;
  gain: number;
  inSec: number;
  outSec: number;
}

/** The floor under a Trio's looks: a piece of the landing song's drums, at the level of `looks.floor`. */
export interface FloorEvent {
  kind: 'floor';
  songId: number;
  at: number;
  end: number;
  offset: number;
  rate: number;
}

export type PlanEvent =
  | SetEvent | RampEvent | SfxEvent | SynthEvent | SlicesEvent | SpinbackEvent | StemsEvent | BlendEvent | StemLaneEvent
  | PreverbEvent | SignatureEvent | ScratchEvent | DecoyEvent | LookEvent | FloorEvent;
export type PlanEventKind = PlanEvent['kind'];

export const SILENT = 0.0001;
export const OPEN_LPF = 22000;

export const set = (target: ParamTarget, at: number, value: number): SetEvent => ({ kind: 'set', target, at, value });
export const ramp = (target: ParamTarget, t0: number, t1: number, from: number, to: number, curve: 'lin' | 'exp' = 'lin'): RampEvent =>
  ({ kind: 'ramp', target, t0, t1, from, to, curve });
/** How long before the reset a sweep that would end after it ends instead (sweepThenReset). */
const RESET_AFTER_SEC = 0.001;

/**
 * A sweep of `target` from `from` to `to` over [t0, t1], then the parameter back to `rest` at `resetAt`. A parameter's
 * events take effect in the order of their times, not in the order a plan lists them (Web Audio's automation timeline):
 * a reset timed before the sweep's end is overridden by the sweep, and the parameter then holds the sweep's end value
 * for good (F18: with no gap before the pickup, the music bus stayed high-passed and a low-passed Tease left B
 * low-passed, for the whole next song and after). So the sweep ends by the reset: at `t1`, or just before `resetAt`.
 */
export function sweepThenReset(target: ParamTarget, t0: number, t1: number, from: number, to: number, curve: 'lin' | 'exp', resetAt: number, rest: number): [RampEvent, SetEvent] {
  const end = Math.min(t1, resetAt - RESET_AFTER_SEC);
  return [ramp(target, Math.min(t0, end - RESET_AFTER_SEC), end, from, to, curve), set(target, resetAt, rest)];
}

/** @param name  a repo sample, whoosh or thunk */
export const sfx = (name: string, at: number, gainDb: number = 0): SfxEvent => ({ kind: 'sfx', name, at, gainDb });
export const synth = <N extends SynthName>(name: N, params: SynthParams[N]): SynthEventOf<N> => ({ kind: 'synth', name, params });
export const dbToGain = (db: number): number => 10 ** (db / 20);

const isList = <T>(list: readonly T[] | T): list is readonly T[] => Array.isArray(list);

/**
 * A random element of `list`. A value that is not an array comes back as is (null or undefined gives 0).
 * The casts hide two quirks no caller hits: an empty array comes back as itself, not as an element, and a
 * missing value comes back as 0 whatever T is.
 */
export const pick = <T>(list: readonly T[] | T, rng: () => number): T => {
  if (!isList(list)) return list ?? (0 as T);
  return list.length ? list[Math.floor(rng() * list.length)] : (list as T);
};

/** A uniform draw in [lo, hi). */
export const between = (lo: number, hi: number, rng: () => number): number => lo + (hi - lo) * rng();

/** When an event starts: its `at` or `t0`, its synth's start, its first slice, or a Signature's file start. */
export function eventStart(x: PlanEvent): number {
  switch (x.kind) {
    case 'set':
    case 'sfx':
    case 'spinback':
    case 'stems':
    case 'blend':
    case 'stemLane':
    case 'preverb':
    case 'scratch':
    case 'decoy':
    case 'look':
    case 'floor':
      return x.at;
    case 'signature':
      return Math.max(x.at - x.anchorSec / x.rate, x.from ?? -Infinity);
    case 'ramp':
      return x.t0;
    case 'synth': {
      const { params } = x;
      if ('t0' in params) return params.t0;
      if ('at' in params) return params.at;
      return params.times[0] ?? 0;
    }
    case 'slices':
      return x.slices[0]?.at ?? 0;
  }
}

/** When an event is over (its last sound may ring on through a send). */
export function eventEnd(x: PlanEvent): number {
  switch (x.kind) {
    case 'set':
    case 'sfx':
      return x.at;
    case 'spinback':
      return x.at + x.dur;
    case 'decoy':
      return x.cutAt + x.cutSec;
    case 'look':
    case 'floor':
      return x.end;
    case 'signature':
    case 'stems':
    case 'blend':
    case 'stemLane':
    case 'preverb':
    case 'scratch':
      return x.until;
    case 'ramp':
      return x.t1;
    case 'synth': {
      const { params } = x;
      if ('t1' in params) return params.t1;
      if ('at' in params) return params.at;
      return params.times[params.times.length - 1] ?? 0;
    }
    case 'slices':
      return Math.max(0, ...x.slices.map((s) => s.at + s.dur));
  }
}
