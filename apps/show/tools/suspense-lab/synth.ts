// The remix kit's sounds, synthesized once into one-shots (nothing is sampled): live they are only AudioBufferSources, so a
// Suspense costs the show no oscillators or filters. Everything returns stereo at 48 kHz, its peak around 1.
import { seededRandom } from '../../engine/src/rng.ts';

export const SR = 48000;
export type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

const TAU = 2 * Math.PI;
const len = (sec: number) => Math.max(1, Math.round(sec * SR));
const mono = (sec: number) => new Float32Array(len(sec));
const stereo = (sec: number): Stereo => [mono(sec), mono(sec)];
export const hz = (midi: number, cents = 0) => 440 * 2 ** ((midi - 69 + cents / 100) / 12);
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
function saw(out: Float32Array, freq: number | ((t: number) => number), gain: number, phase: number): void {
  for (let i = 0; i < out.length; i++) {
    const dt = (typeof freq === 'number' ? freq : freq(i / SR)) / SR;
    out[i] += gain * (2 * phase - 1 - blep(phase, dt));
    phase += dt;
    if (phase >= 1) phase -= 1;
  }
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

/** A short stereo room or hall baked into a one-shot: an 8-line feedback delay network, its highs dying first. */
function space(dry: Stereo, { rt60, wet, preMs = 8, damp = 5000, lowCut = 250, extra = rt60 * 0.7 }: { rt60: number; wet: number; preMs?: number; damp?: number; lowCut?: number; extra?: number }): Stereo {
  const n = dry[0].length + len(extra);
  const out: Stereo = [new Float32Array(n), new Float32Array(n)];
  const sizes = [1423, 1637, 1811, 1997, 2239, 2473, 2719, 2963];
  const lines = sizes.map((s) => new Float32Array(s));
  const at = sizes.map(() => 0);
  const lp = sizes.map(() => 0);
  const g = sizes.map((s) => 10 ** ((-3 * s) / SR / rt60));
  const a = 1 - Math.exp((-TAU * damp) / SR);
  const pre = Math.round((preMs / 1000) * SR);
  const wetL = new Float32Array(n);
  const wetR = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const src = i - pre;
    const inL = src >= 0 && src < dry[0].length ? dry[0][src] : 0;
    const inR = src >= 0 && src < dry[1].length ? dry[1][src] : 0;
    let sum = 0;
    const read = lines.map((line, k) => { lp[k] += a * (line[at[k]] - lp[k]); return lp[k] * g[k]; });
    for (const r of read) sum += r;
    let l = 0;
    let r = 0;
    for (let k = 0; k < 8; k++) {
      lines[k][at[k]] = read[k] - sum / 4 + (k % 2 ? inR : inL) * 0.5;
      at[k] = (at[k] + 1) % sizes[k];
      if (k % 2) r += read[k] * (k % 4 === 1 ? 1 : -1); else l += read[k] * (k % 4 === 0 ? 1 : -1);
    }
    wetL[i] = l;
    wetR[i] = r;
  }
  const [fl, fr] = [filtered(wetL, 'high', lowCut), filtered(wetR, 'high', lowCut)];
  for (let i = 0; i < n; i++) {
    out[0][i] = (dry[0][i] ?? 0) + wet * fl[i];
    out[1][i] = (dry[1][i] ?? 0) + wet * fr[i];
  }
  return tail(out, 0.05);
}

// ---- Drums ---------------------------------------------------------------------------------------------------------------

export interface KickShape {
  /** Where the pitch settles (Hz), and how far over it starts, with how fast each part falls. */
  end: number;
  sweep: readonly { hz: number; ms: number }[];
  /** Held at full for this long, then gone over `fall`. */
  hold: number;
  fall: number;
  drive: number;
  click: number;
  /** Distorts the tail itself (hardstyle): how much of the driven body, and where it's brightest. */
  crunch?: number;
  /** The knock over the sub: a short driven body from 100 to 500 Hz, what a chest feels. */
  knock?: number;
}
export function kick({ end, sweep, hold, fall, drive, click, crunch = 0, knock = 0 }: KickShape): Stereo {
  const out = mono(hold + fall + 0.03);
  const rnd = noise(11);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    let f = end;
    for (const s of sweep) f += s.hz * Math.exp((-t * 1000) / s.ms);
    phase += f / SR;
    const env = t < hold ? 1 : Math.exp((-4.6 * (t - hold)) / fall);
    const body = Math.sin(TAU * phase) * env;
    out[i] = Math.tanh(body * drive) / Math.tanh(drive);
  }
  if (crunch) {
    const hot = out.map((x) => Math.tanh(x * 9 + 0.25) - Math.tanh(0.25));
    const mid = filtered(filtered(hot, 'high', 140), 'low', 3200);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i] + crunch * mid[i]) * 1.2);
  }
  if (knock) {
    let p = 0;
    const body = Float32Array.from(out, (_, i) => {
      const t = i / SR;
      p += (105 + 260 * Math.exp(-t / 0.011)) / SR;
      return Math.tanh(5 * Math.sin(TAU * p) * Math.exp(-t / 0.032) + 0.2 * Math.exp(-t / 0.03)) * Math.exp(-t / 0.045);
    });
    const shaped = filtered(filtered(body, 'high', 95), 'low', 1400);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(1.15 * (out[i] + knock * shaped[i]));
  }
  const tick = filtered(Float32Array.from({ length: len(0.012) }, (_, i) => rnd() * Math.exp(-i / (0.0022 * SR))), 'high', 2500);
  for (let i = 0; i < tick.length; i++) out[i] += click * tick[i];
  return tail(level(both(out), 1), 0.02);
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
export const closedHat = () => cymbal(0.08, { fall: 0.075, base: 420, metalLevel: 0.62, cut: 7600, seed: 21 });
export const openHat = (sec: number) => cymbal(sec, { fall: sec * 2.6, base: 410, metalLevel: 0.6, cut: 6400, seed: 22, body: 0.12 });
export const ride = (sec: number) => cymbal(sec, { fall: 0.55, base: 410, metalLevel: 0.75, cut: 5200, seed: 23, body: 0.25 });
export const crash = () => cymbal(2.2, { attack: 0.0015, fall: 2.2, base: 540, metalLevel: 0.55, cut: 3000, seed: 24, body: 0.5 });

export function clap(): Stereo {
  const out = stereo(0.22);
  for (const c of [0, 1]) {
    const rnd = noise(31 + c);
    const x = mono(0.22);
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      let env = 0;
      for (const at of [0, 0.0105 + c * 0.001, 0.021]) if (t >= at) env = Math.max(env, Math.exp(-(t - at) / 0.0035));
      if (t >= 0.029) env = Math.max(env, 0.85 * Math.exp(-(t - 0.029) / 0.032));
      x[i] = rnd() * env;
    }
    const a = filtered(x, 'band', 1250, 1.6);
    const b = filtered(x, 'high', 2600);
    for (let i = 0; i < x.length; i++) out[c][i] = Math.tanh(1.3 * (a[i] + 0.5 * b[i]));
  }
  return level(space(out, { rt60: 0.4, wet: 0.4, preMs: 3, lowCut: 500, extra: 0.2 }), 1);
}

export function snare(pitch = 0): Stereo {
  const ratio = 2 ** (pitch / 12);
  const out = stereo(0.24);
  for (const c of [0, 1]) {
    const rnd = noise(41 + c);
    const x = mono(0.24).map(rnd);
    const hiss = filtered(filtered(x, 'high', 1500 * ratio), 'low', 11000);
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      p1 += (185 * ratio * (1 + 0.9 * Math.exp(-t / 0.008))) / SR;
      p2 += (330 * ratio * (1 + 0.6 * Math.exp(-t / 0.006))) / SR;
      out[c][i] = 1.05 * Math.sin(TAU * p1) * decay(t, 0.0006, 0.16) + 0.4 * Math.sin(TAU * p2) * decay(t, 0.0006, 0.09) + 0.75 * hiss[i] * decay(t, 0.0005, 0.19);
      out[c][i] = Math.tanh(out[c][i] * 2.2);
    }
  }
  return level(space(out, { rt60: 0.45, wet: 0.28, preMs: 2, lowCut: 400, extra: 0.12 }), 1);
}

/** A tom tuned to a note: fills and the tension's drum. */
export function tom(midi: number, cents: number, sec = 0.5): Stereo {
  const f = hz(midi, cents);
  const x = mono(sec);
  const rnd = noise(51);
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    p += (f * (1 + 0.55 * Math.exp(-t / 0.022))) / SR;
    x[i] = Math.tanh(1.6 * (Math.sin(TAU * p) + 0.25 * Math.sin(TAU * p * 1.59) * Math.exp(-t / 0.05))) * decay(t, 0.001, sec * 0.95) + 0.25 * rnd() * Math.exp(-t / 0.004);
  }
  return level(space(both(x), { rt60: 1.1, wet: 0.45, preMs: 6, lowCut: 120, extra: 0.7 }), 1);
}

/** A crash backwards, so it ends exactly on a hit. */
export function reversed(sec: number): Stereo {
  const src = crash();
  const n = Math.min(len(sec), src[0].length);
  const out: Stereo = [new Float32Array(n), new Float32Array(n)];
  for (const c of [0, 1]) for (let i = 0; i < n; i++) out[c][i] = src[c][n - 1 - i] * Math.min(1, i / (n * 0.3));
  return level(out, 1);
}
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

// ---- Notes ---------------------------------------------------------------------------------------------------------------

/** The off-beat bass: a clean low, and over it saws driven hard into a mid that bites, so it reads on any speaker. */
export function offBass(midi: number, cents: number, sec: number, bright = 1): Stereo {
  const f = hz(midi, cents);
  const low = mono(sec);
  pulse(low, f, 0.5, 0.6, 0.3);
  const sub = filtered(low, 'low', 150, 0.8, 4);
  const out = stereo(sec);
  for (const c of [0, 1]) {
    const x = mono(sec);
    const d = c ? 1.0035 : 0.9965;
    saw(x, f * d, 0.5, 0.1);
    saw(x, f * 2 / d, 0.45, 0.6);
    pulse(x, f * 2 * d, 0.32, 0.3, 0.4);
    const shut = filtered(x, 'low', (t) => 420 + 2600 * bright * Math.exp(-t / 0.055), 1.6, 4);
    const hot = filtered(shut.map((v) => Math.tanh(3.2 * v + 0.15)), 'high', 130, 0.7, 4);
    const y = filtered(hot, 'low', 3200);
    for (let i = 0; i < y.length; i++) {
      const t = i / SR;
      out[c][i] = (1.05 * sub[i] + 0.62 * y[i]) * Math.min(1, t / 0.002) * (0.55 + 0.45 * Math.exp(-t / 0.08)) * Math.min(1, (sec - t) / 0.02);
    }
  }
  return level(out, 1);
}
/** The rave lead: seven saws and their octave, held, driven, with an echo that crosses the room. */
export function raveLead(midi: number, cents: number, sec: number, bright: number, echoSec: number): Stereo {
  const f = hz(midi, cents);
  const dry = stereo(sec);
  superNote(dry, f, 0.5, 90, 0.85);
  superNote(dry, f * 2, 0.1, 91, 0.7);
  superNote(dry, f / 2, 0.24, 92, 0.6);
  const x = mono(sec);
  pulse(x, f, (t) => 0.42 - 0.18 * Math.exp(-t / 0.08), 0.42, 0.2);
  for (const c of [0, 1]) {
    const y = filtered(filtered(dry[c].map((v, i) => v + x[i]), 'high', 210), 'low', (t) => 1500 + bright * (0.45 + 0.55 * Math.exp(-t / 0.12)), 1.1, 4);
    for (let i = 0; i < y.length; i++) {
      const t = i / SR;
      dry[c][i] = Math.tanh(1.7 * y[i]) * Math.min(1, t / 0.002) * (0.62 + 0.38 * Math.exp(-t / 0.09)) * Math.min(1, (sec - t) / 0.025);
    }
  }
  const out = stereo(sec + echoSec * 2);
  add(out, dry);
  const [l, r] = [filtered(dry[0], 'low', 2600), filtered(dry[1], 'low', 2600)];
  add(out, [r, new Float32Array(r.length)], 0.24, echoSec);
  add(out, [new Float32Array(l.length), l], 0.15, echoSec * 2);
  return level(space(out, { rt60: 0.9, wet: 0.2, preMs: 12, lowCut: 450, extra: 0.25 }), 1);
}
/** The poky/donk bass: a hollow FM knock with a pitch, an octave or two over a bass, and a round low under it. */
export function donk(midi: number, cents: number, sec: number): Stereo {
  const f = hz(midi, cents);
  const x = mono(sec);
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    p += (f * (1 + 0.35 * Math.exp(-t / 0.006))) / SR;
    const index = 0.35 + 3.4 * Math.exp(-t / 0.018);
    const knock = Math.sin(TAU * p + index * Math.sin(TAU * p * 2)) * decay(t, 0.001, sec * 1.15);
    const low = Math.sin(TAU * p * 0.5) * decay(t, 0.002, sec * 1.3);
    x[i] = Math.tanh(1.5 * (0.8 * knock + 0.6 * low));
  }
  return tail(level(both(x), 1), 0.012);
}
/** One note of a supersaw, wide. */
function superNote(out: Stereo, f: number, gain: number, seed: number, spread = 1): void {
  const r = seededRandom(seed);
  const cents = [-19, -11, -5, 0, 6, 12, 18];
  cents.forEach((d, i) => {
    const pan = (i / 6 - 0.5) * 1.5;
    const x = new Float32Array(out[0].length);
    saw(x, f * 2 ** ((d * spread) / 1200), gain * (i === 3 ? 1 : 0.7), r());
    for (let k = 0; k < x.length; k++) {
      out[0][k] += x[k] * Math.min(1, 1 - pan) * 0.5;
      out[1][k] += x[k] * Math.min(1, 1 + pan) * 0.5;
    }
  });
}
export interface StabShape { bright: number; fall: number; hall: number }
/** A chord of supersaws: a stab when `fall` is short, a wall when it's long. */
export function sawStab(notes: readonly number[], cents: number, sec: number, { bright, fall, hall }: StabShape): Stereo {
  const out = stereo(sec);
  notes.forEach((n, i) => superNote(out, hz(n, cents), 0.5, 70 + i));
  for (const c of [0, 1]) {
    const y = filtered(filtered(out[c], 'high', 190), 'low', (t) => 900 + bright * (0.35 + 0.65 * Math.exp(-t / fall)), 0.9, 4);
    for (let i = 0; i < y.length; i++) {
      const t = i / SR;
      out[c][i] = Math.tanh(y[i] * 0.9) * Math.min(1, t / 0.002) * (0.25 + 0.75 * Math.exp(-t / fall)) * Math.min(1, (sec - t) / 0.03);
    }
  }
  return level(space(out, { rt60: hall, wet: 0.3, preMs: 14, lowCut: 350, extra: Math.min(0.5, hall * 0.4) }), 1);
}
/** The rave piano: hammered strings, bright, each partial with its own decay. */
export function piano(notes: readonly number[], cents: number, sec: number): Stereo {
  const out = stereo(sec);
  const rnd = noise(81);
  notes.forEach((n, k) => {
    const f = hz(n, cents);
    for (const [c, d] of [[0, -1.6], [1, 1.6], [0, 0.4], [1, -0.4]] as const) {
      for (let h = 1; h <= 14; h++) {
        const fh = f * 2 ** (d / 1200) * h * Math.sqrt(1 + 0.00035 * h * h);
        if (fh > 15000) break;
        const amp = (1 / h ** 0.85) * (h % 7 === 0 ? 0.35 : 1);
        const fall = 1.5 / (1 + 0.28 * h);
        const ph = (k * 1.7 + h * 2.3) % TAU;
        for (let i = 0; i < out[c].length; i++) out[c][i] += amp * Math.sin((TAU * fh * i) / SR + ph) * Math.exp((-3 * i) / SR / fall);
      }
    }
  });
  for (const c of [0, 1]) {
    const y = filtered(out[c], 'high', 160);
    for (let i = 0; i < y.length; i++) {
      const t = i / SR;
      out[c][i] = Math.tanh((y[i] / notes.length) * 0.75 + 0.35 * rnd() * Math.exp(-t / 0.0025)) * Math.min(1, t / 0.0012) * Math.min(1, (sec - t) / 0.03);
    }
  }
  return level(space(out, { rt60: 0.8, wet: 0.22, preMs: 10, lowCut: 350, extra: 0.3 }), 1);
}
/** The tension's pulse: a muted low string, all body. */
export function pulseNote(midi: number, cents: number, sec: number, bright: number): Stereo {
  const f = hz(midi, cents);
  const x = mono(sec);
  saw(x, f * 1.002, 0.5, 0.2);
  saw(x, f * 0.998, 0.5, 0.7);
  pulse(x, f / 2, 0.5, 0.35, 0.1);
  const y = filtered(x, 'low', (t) => 140 + bright * Math.exp(-t / 0.045), 1.5, 4);
  for (let i = 0; i < y.length; i++) y[i] = Math.tanh(1.4 * y[i]) * Math.min(1, i / SR / 0.003) * decay(i / SR, 0.003, sec * 1.6);
  return tail(level(space(both(y), { rt60: 0.8, wet: 0.2, preMs: 8, lowCut: 250, extra: 0.25 }), 1), 0.02);
}
/** A clock's tick: two tuned clicks, high and dry. */
export function tick(midi: number, cents: number): Stereo {
  const f = hz(midi, cents);
  const x = mono(0.09);
  const rnd = noise(91);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    x[i] = Math.sin(TAU * f * t) * Math.exp(-t / 0.012) + 0.5 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t / 0.006) + 0.5 * rnd() * Math.exp(-t / 0.0012);
  }
  return level(space(both(x), { rt60: 0.6, wet: 0.35, preMs: 10, lowCut: 600, extra: 0.3 }), 1);
}
