// The moves the projector dances, each a pure function of the music's step (model/music-steps.ts): how far, in its own
// unit, at that moment. On the beat, and at rest between its first and its last. Pure: tests/ui/stage/moves.test.ts.
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (x: number) => {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
};
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** The step under way and how far in it: a hair of rounding under a whole step counts as it. */
const parts = (step: number): { n: number; phase: number } => {
  const n = Math.floor(step + 1e-6);
  return { n, phase: Math.max(0, step - n) };
};

/** The share of a step a hit takes to rise: it peaks on the beat. */
export const HIT_ATTACK = 0.12;

/** A hit: 1 exactly on the beat, up over the end of the step before, down over this one. */
export function hit(step: number, attack = HIT_ATTACK, fall = 2.6): number {
  const { phase } = parts(step);
  return phase >= 1 - attack ? clamp((phase - 1 + attack) / attack) ** 2.4 : (1 - phase / (1 - attack)) ** fall;
}

/** A jump: off the floor on one beat, back on it on the next. */
const jump = (phase: number) => 4 * phase * (1 - phase);

/** Out past the end and back. */
const spring = (x: number, s: number) => {
  const u = clamp(x) - 1;
  return 1 + (s + 1) * u ** 3 + s * u ** 2;
};
const side = (n: number) => (mod(n, 2) === 0 ? 1 : -1);
/** A swing: from one side to the other as each beat falls. */
function swing(step: number, over: number, bounce: number): number {
  const { n, phase } = parts(step);
  return mix(side(n - 1), side(n), spring(phase / over, bounce));
}

/** Whether `step` (steps since the phrase began) is a bar's first beat's hit, its rise included. */
const onOne = (step: number, perBar: number) => mod(Math.floor(step + HIT_ATTACK), perBar) === 0;

/** The gold window as a loudspeaker: the swell (1 on a bar's first beat, half on the others) and its wave, 0..1 on its
 * way out (null: none). */
export function speaker(step: number, perBar: number): { swell: number; wave: number | null } {
  const out = mod(step, perBar) / 1.6;
  return { swell: hit(step) * (onOne(step, perBar) ? 1 : 0.5), wave: out < 1 ? out : null };
}

/** The echoes of a landing's knock, on the steps after it. */
const ECHOES = Object.freeze([0.55, 0.34, 0.2]);
/** The knock itself starts on its beat, never before the drum has stopped, and is at its most two frames later. */
const KNOCK_RISE_MS = 33;

/**
 * A landing's knock `step` steps after it: how hard the ring is pushed (1 the landing's own) and the wave on its way out
 * (null: none). It echoes, weaker, on the next `echoes` beats, exactly.
 */
export function knock(step: number, stepMs: number, echoes: number): { push: number; wave: number | null } {
  if (step < 0) return { push: 0, wave: null };
  const { n, phase } = parts(step);
  const rise = KNOCK_RISE_MS / stepMs;
  const own = step < rise ? 1 - (1 - step / rise) ** 3 : Math.max(0, 1 - (step - rise) / (1 - HIT_ATTACK - rise)) ** 2.6;
  // The beat each hit belongs to: its rise is over the end of the one before.
  const beat = phase >= 1 - HIT_ATTACK ? n + 1 : n;
  const push = beat === 0 ? own : beat <= Math.min(echoes, ECHOES.length) ? hit(step) * ECHOES[beat - 1]! : 0;
  const out = step / 1.2;
  return { push, wave: out < 1 ? out : null };
}

/** A letter off its line: `up` 0..1 and its tilt −1..1. */
export interface LetterPose {
  up: number;
  tilt: number;
}
const DOWN: LetterPose = Object.freeze({ up: 0, tilt: 0 });
const off = (phase: number): LetterPose => (phase <= 0 || phase >= 1 ? DOWN : { up: jump(phase), tilt: -Math.sin(phase * Math.PI * 2) });

/** A name's wave across the phrase's first bar: its first letter leaves on the phrase's first beat, its last lands on the
 * next bar's. */
export function letterWave(step: number, index: number, count: number, perBar: number): LetterPose {
  const leaves = count > 1 ? (index / (count - 1)) * Math.max(0, perBar - 1) : 0;
  return off(step - leaves);
}

/** The letters taking turns, one a beat. */
export function letterTurn(turn: number, index: number, count: number): LetterPose {
  const { n, phase } = parts(turn);
  return turn >= 0 && count > 0 && mod(n, count) === index ? { up: off(phase).up, tilt: 0 } : DOWN;
}

/** A cover off its place: `up` and `tip` (to the right) in the dance's own units. */
export interface CoverPose {
  up: number;
  tip: number;
}

/** The drum's moves: the cover `k` places from the window. */
const DRUM_MOVES: Readonly<Record<'rock' | 'hop' | 'run' | 'cheer', (step: number, k: number) => CoverPose>> = Object.freeze({
  /** The covers rock like heads, all to the same side. */
  rock: (step) => ({ up: 0, tip: swing(step, 0.42, 1.4) }),
  /** Every other cover jumps, then the others. */
  hop: (step, k) => {
    const { n, phase } = parts(step);
    return { up: mod(k + n, 2) === 0 ? jump(phase) : 0, tip: 0 };
  },
  /** A jump runs out from the window to both sides, one cover every half beat, every two beats. */
  run: (step, k) => {
    const x = mod(step - Math.abs(k) / 2, 2);
    return x < 1 ? { up: jump(x), tip: Math.sign(k) * 0.7 * Math.sin(x * Math.PI) } : { up: 0, tip: 0 };
  },
  /** All jump at once, leaning out. */
  cheer: (step, k) => {
    const { phase } = parts(step);
    return { up: 0.8 * jump(phase), tip: Math.sign(k) * jump(phase) };
  },
});
/** One move a bar, in this order (the user, of the finalists: "i like they do a diferent movement every compas"). */
export const DRUM_BARS: readonly (keyof typeof DRUM_MOVES)[] = Object.freeze(['rock', 'hop', 'run', 'cheer']);
/** The share of a step one bar's move takes to become the next. */
const CHANGE = 0.35;

export function drumDance(step: number, k: number, perBar: number): CoverPose {
  const bar = Math.floor(step / perBar + 1e-6);
  const move = (b: number) => DRUM_MOVES[DRUM_BARS[mod(b, DRUM_BARS.length)]!](step, k);
  const now = move(bar);
  const u = smooth((step - bar * perBar) / CHANGE);
  if (bar === 0 || u >= 1) return now;
  const was = move(bar - 1);
  return { up: mix(was.up, now.up, u), tip: mix(was.tip, now.tip, u) };
}

/** A finalist's step: to one side and the other, and a jump on the bar's last beat that lands on the next bar's first. */
export interface DancerPose {
  lean: number;
  up: number;
  /** 0..1 as they land: wider and shorter. */
  squash: number;
}
export function lineDance(step: number, perBar: number): DancerPose {
  const { n, phase } = parts(step);
  const inBar = mod(n, perBar);
  return { lean: swing(step, 0.45, 1.5), up: perBar > 1 && inBar === perBar - 1 ? jump(phase) : 0, squash: inBar === 0 ? Math.exp(-7 * phase) : 0 };
}

/** The Quina's stickers: two halves against each other, one of them off the floor on each beat. */
export function crowd(step: number, index: number): { lean: number; up: number } {
  const { n, phase } = parts(step);
  return { lean: swing(step, 0.5, 1.3) * side(index), up: side(index) === side(n) ? jump(phase) : 0 };
}
