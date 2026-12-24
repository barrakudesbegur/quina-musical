// PROTOTYPE, NOT FOR MERGING: the beat-synced motion proposals (`?idea=<name>` on the demo pages). A clip's musical grid
// comes in the URL as segments [startMs from the clip's zero, bpm, beatsPerBar], each starting on a downbeat.
export type Segment = readonly [startMs: number, bpm: number, beatsPerBar: number];

const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const IDEA = params.get('idea');
/** `today=1`: the same screen and music without the idea, for the side by side. */
export const TODAY = params.get('today') === '1';
/** The clip's zero (epoch ms). */
export const T0 = Number(params.get('t0') ?? 0);
export const GRID: readonly Segment[] = JSON.parse(params.get('grid') ?? '[[0,120,4]]') as Segment[];

export interface BeatAt {
  /** Beats since the first segment's start, all segments together. */
  n: number;
  /** 0..1 inside the beat. */
  phase: number;
  /** The bar (whole, from the first segment) and the beat in it. */
  bar: number;
  inBar: number;
  beatMs: number;
  segment: number;
}

const starts = GRID.reduce<number[]>((all, seg, i) => {
  const before = GRID[i - 1];
  all.push(before ? all[i - 1]! + Math.round((seg[0] - before[0]) / (60_000 / before[1])) : 0);
  return all;
}, []);

export function beatAt(nowMs: number): BeatAt {
  const t = nowMs - T0;
  let i = 0;
  while (i + 1 < GRID.length && t >= GRID[i + 1]![0] - 0.01) i++;
  const [start, bpm, bpb] = GRID[i]!;
  const beatMs = 60_000 / bpm;
  const n = starts[i]! + (t - start) / beatMs;
  const whole = Math.floor(n + 1e-6);
  return { n, phase: Math.max(0, n - whole), bar: Math.floor(whole / bpb), inBar: ((whole % bpb) + bpb) % bpb, beatMs, segment: i };
}

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); };
export const easeIn = (x: number) => clamp(x) ** 2.4;
export const easeOut = (x: number) => 1 - (1 - clamp(x)) ** 3;
/** Out past the end and back (a small spring). */
export const back = (x: number, s = 1.9) => { const u = clamp(x) - 1; return 1 + (s + 1) * u ** 3 + s * u ** 2; };

/** A hit that peaks (1) exactly at phase 0: up over the last `attack` of the beat, down over the rest. */
export function hit(phase: number, attack = 0.12, fall = 2.6): number {
  return phase >= 1 - attack ? easeIn((phase - 1 + attack) / attack) : (1 - phase / (1 - attack)) ** fall;
}

/** A jump: off the floor after the beat, landing on the next one (0 on both beats). */
export const jump = (phase: number) => 4 * phase * (1 - phase);

/** A step that arrives on the beat: 0 for the first part of the beat, 1 at its end. */
export const arrive = (phase: number, over = 0.45) => smooth((phase - (1 - over)) / over);
