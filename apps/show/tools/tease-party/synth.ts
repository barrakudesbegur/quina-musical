// The tease's sounds, synthesized once into one-shots: live they are only AudioBufferSources. Stereo at 48 kHz, peak 1.
import { seededRandom } from '../../engine/src/rng.ts';

export const SR = 48000;
export type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

const TAU = 2 * Math.PI;
const len = (sec: number) => Math.max(1, Math.round(sec * SR));
const mono = (sec: number) => new Float32Array(len(sec));
const stereo = (sec: number): Stereo => [mono(sec), mono(sec)];
const noise = (seed: number) => { const r = seededRandom(seed); return () => r() * 2 - 1; };
/** An envelope: up over `a` seconds, then falling by 60 dB over `d`. */
const decay = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp((-6.9 * (t - a)) / d));

export function peak(b: Stereo): number {
  let m = 0;
  for (const c of b) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]));
  return m;
}
function level(b: Stereo, to: number): Stereo {
  const g = to / Math.max(1e-9, peak(b));
  for (const c of b) for (let i = 0; i < c.length; i++) c[i] *= g;
  return b;
}
/** The last `sec` to zero, so no one-shot ends in a click. */
function tail(b: Stereo, sec = 0.008): Stereo {
  const n = len(sec);
  for (const c of b) for (let i = 0; i < n && i < c.length; i++) c[c.length - 1 - i] *= i / n;
  return b;
}
function add(to: Stereo, from: Stereo, gain = 1, atSec = 0): Stereo {
  const at = Math.round(atSec * SR);
  for (let c = 0; c < 2; c++) for (let i = 0; i < from[c].length && i + at < to[c].length; i++) to[c][i + at] += gain * from[c][i];
  return to;
}
const both = (x: Float32Array<ArrayBuffer>): Stereo => [x, x.slice()];

/** Zavalishin's state-variable filter: its cutoff can move on every sample. */
class Svf {
  private a = 0;
  private b = 0;
  low = 0;
  band = 0;
  high = 0;
  run(x: number, cutoff: number, q = 0.707): this {
    const g = Math.tan((Math.PI * Math.min(cutoff, SR * 0.45)) / SR);
    const k = 1 / q;
    this.high = (x - (g + k) * this.a - this.b) / (1 + g * (g + k));
    const v1 = g * this.high;
    this.band = v1 + this.a;
    this.a = this.band + v1;
    const v2 = g * this.band;
    this.low = v2 + this.b;
    this.b = this.low + v2;
    return this;
  }
}
function filtered(x: Float32Array<ArrayBuffer>, kind: 'low' | 'high' | 'band', cutoff: number | ((t: number) => number), q = 0.707, poles: 2 | 4 = 2): Float32Array<ArrayBuffer> {
  const f = [new Svf(), new Svf()];
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const c = typeof cutoff === 'number' ? cutoff : cutoff(i / SR);
    let y = f[0].run(x[i], c, q)[kind];
    if (poles === 4) y = f[1].run(y, c, 0.707)[kind];
    out[i] = kind === 'band' ? y / q : y;
  }
  return out;
}

/** PolyBLEP: what rounds a saw's jump so it doesn't alias. */
function blep(phase: number, dt: number): number {
  if (phase < dt) { const t = phase / dt; return t + t - t * t - 1; }
  if (phase > 1 - dt) { const t = (phase - 1) / dt; return t * t + t + t + 1; }
  return 0;
}
function pulse(out: Float32Array, freq: number | ((t: number) => number), width: number | ((t: number) => number), gain: number, phase: number): void {
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const dt = (typeof freq === 'number' ? freq : freq(t)) / SR;
    const w = typeof width === 'number' ? width : width(t);
    const other = (phase + 1 - w) % 1;
    out[i] += gain * (2 * phase - 1 - blep(phase, dt) - (2 * other - 1 - blep(other, dt)));
    phase += dt;
    if (phase >= 1) phase -= 1;
  }
}

/** The metal of hats, rides and crashes: six squares no scale has in common. */
function metal(sec: number, base: number, seed: number): Float32Array<ArrayBuffer> {
  const out = mono(sec);
  const r = seededRandom(seed);
  for (const ratio of [2, 3.0043, 4.1625, 5.4344, 6.7853, 8.2182]) pulse(out, base * ratio, 0.5, 0.18, r());
  return out;
}
function cymbal(sec: number, { attack = 0.0008, fall, base, metalLevel, cut, seed, body = 0 }: { attack?: number; fall: number; base: number; metalLevel: number; cut: number; seed: number; body?: number }): Stereo {
  const out = stereo(sec);
  for (const c of [0, 1]) {
    const rnd = noise(seed + c * 97);
    const m = metal(sec, base * (1 + 0.004 * c), seed + 3);
    const x = Float32Array.from(m, (v) => v * metalLevel + rnd() * (1 - metalLevel));
    const h = filtered(x, 'high', cut, 0.8, 4);
    const low = body ? filtered(x, 'band', cut * 0.55, 1.2) : null;
    for (let i = 0; i < h.length; i++) out[c][i] = (h[i] + (low ? body * low[i] : 0)) * decay(i / SR, attack, fall);
  }
  return tail(level(out, 1), 0.01);
}
export const crash = () => cymbal(2.2, { attack: 0.0015, fall: 2.2, base: 540, metalLevel: 0.55, cut: 3000, seed: 24, body: 0.5 });

/** The landing: a sub that drops, a crash and a dark hit under it. */
export function impact(): Stereo {
  const x = mono(1.6);
  const rnd = noise(61);
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    p += (34 + 70 * Math.exp(-t / 0.07)) / SR;
    x[i] = Math.tanh(1.8 * Math.sin(TAU * p) * decay(t, 0.001, 1.5));
  }
  const thud = filtered(mono(0.5).map(rnd), 'low', (t) => 200 + 5000 * Math.exp(-t / 0.05));
  for (let i = 0; i < thud.length; i++) x[i] += 0.7 * thud[i] * Math.exp(-i / SR / 0.09);
  const out = both(x);
  return level(add([...out] as Stereo, crash(), 0.4), 1);
}

/** The game show wheel's peg: a dry wooden knock. */
export function tick(): Stereo {
  const x = mono(0.05);
  const rnd = noise(91);
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    p += (900 + 1500 * Math.exp(-t / 0.002)) / SR;
    x[i] = Math.sin(TAU * p) * Math.exp(-t / 0.007) + 0.6 * rnd() * Math.exp(-t / 0.0015);
  }
  return tail(level(both(x), 1));
}
