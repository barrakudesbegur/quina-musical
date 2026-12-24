// The sounds of a start out of silence (plan/starts.ts): drumsticks, a crowd clapping and stomping, a needle and its
// vinyl. Each is worked out once per context into a buffer and played as a one-shot, so a hit costs the engine a source
// and a gain, never a filter or an oscillator. Pure apart from `playHits` and `playVinyl`.
import type { SynthParams } from '../../plan/recipes.ts';
import { seededRandom } from '../../rng.ts';

export const HIT_SOUNDS = ['stick', 'crowdClap', 'stomp', 'needle'] as const;
export type HitSound = (typeof HIT_SOUNDS)[number];
type Render = (sr: number, rng: () => number) => Float32Array<ArrayBuffer>;

/** RBJ band-pass (constant peak), low-pass or high-pass over `x`, in place. */
function filter(x: Float32Array, sr: number, type: 'band' | 'low' | 'high', hz: number, q: number): Float32Array {
  const w = (2 * Math.PI * hz) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  const [b0, b1, b2] = type === 'band' ? [alpha, 0, -alpha] : type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  const a0 = 1 + alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - alpha) * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}
const noise = (n: number, rng: () => number) => Float32Array.from({ length: n }, () => rng() * 2 - 1);
const add = (out: Float32Array, x: Float32Array, at: number, gain: number) => {
  for (let i = 0; i < x.length && at + i < out.length; i++) out[at + i] += x[i] * gain;
};
const decay = (x: Float32Array, sr: number, sec: number) => {
  for (let i = 0; i < x.length; i++) x[i] *= Math.exp(-i / (sec * sr));
  return x;
};
function peakTo(x: Float32Array<ArrayBuffer>, peak: number): Float32Array<ArrayBuffer> {
  const max = x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  for (let i = 0; i < x.length; i++) x[i] *= peak / max;
  return x;
}
/** The room it is heard in: a short dark tail after `dry`, so a hit doesn't sound pasted on. */
function room(dry: Float32Array, sr: number, rng: () => number, sec: number, level: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(dry.length + Math.round(sec * 3 * sr));
  add(out, dry, 0, 1);
  const energy = Math.sqrt(dry.reduce((s, v) => s + v * v, 0));
  const tail = filter(decay(noise(Math.round(sec * 3 * sr), rng), sr, sec), sr, 'low', 3200, 0.7);
  const tailEnergy = Math.sqrt(tail.reduce((s, v) => s + v * v, 0));
  add(out, tail, Math.round(0.012 * sr), (level * energy) / tailEnergy);
  for (let i = 0; i < 480 && i < out.length; i++) out[out.length - 1 - i] *= i / 480;
  return out;
}

const RENDERS: Record<HitSound, Render> = {
  // Two hickory sticks: a click and three short wooden partials.
  stick(sr, rng) {
    const n = Math.round(0.09 * sr);
    const x = new Float32Array(n);
    for (const [hz, sec, gain] of [[1720, 0.016, 1], [2650, 0.011, 0.8], [4300, 0.006, 0.5]] as const) {
      for (let i = 0; i < n; i++) x[i] += gain * Math.sin((2 * Math.PI * hz * i) / sr) * Math.exp(-i / (sec * sr));
    }
    add(x, filter(decay(noise(Math.round(0.012 * sr), rng), sr, 0.002), sr, 'high', 2500, 0.7), 0, 1.4);
    return room(x, sr, rng, 0.07, 0.35);
  },
  // Sixteen pairs of hands, none quite together.
  crowdClap(sr, rng) {
    const x = new Float32Array(Math.round(0.16 * sr));
    for (let k = 0; k < 16; k++) {
      const at = Math.round((0.004 + 0.022 * rng() * rng() + (k > 10 ? 0.012 * rng() : 0)) * sr);
      const hand = filter(decay(noise(Math.round(0.09 * sr), rng), sr, 0.008 + 0.012 * rng()), sr, 'band', 850 + 1300 * rng(), 1.4 + rng());
      add(x, hand, at, 0.5 + 0.5 * rng());
    }
    return room(x, sr, rng, 0.13, 0.55);
  },
  // Feet on a wooden floor.
  stomp(sr, rng) {
    const x = new Float32Array(Math.round(0.3 * sr));
    for (let k = 0; k < 6; k++) {
      const at = Math.round(0.014 * rng() * sr);
      const from = 105 + 30 * rng();
      let phase = 0;
      for (let i = 0; at + i < x.length; i++) {
        phase += (2 * Math.PI * (52 + (from - 52) * Math.exp(-i / (0.03 * sr)))) / sr;
        x[at + i] += 0.3 * Math.sin(phase) * Math.exp(-i / (0.075 * sr)) * Math.min(1, i / 40);
      }
      add(x, filter(decay(noise(Math.round(0.05 * sr), rng), sr, 0.01), sr, 'low', 700, 0.7), at, 0.5);
    }
    return room(x, sr, rng, 0.11, 0.3);
  },
  // The needle meets the record: a soft thump, a scrape and two crackles.
  needle(sr, rng) {
    const x = new Float32Array(Math.round(0.28 * sr));
    for (let i = 0; i < x.length; i++) x[i] = 0.9 * Math.sin((2 * Math.PI * 70 * i) / sr) * Math.exp(-i / (0.03 * sr));
    add(x, filter(decay(noise(Math.round(0.12 * sr), rng), sr, 0.03), sr, 'band', 1900, 0.9), 0, 1.1);
    for (const at of [0.09, 0.15, 0.21]) add(x, filter(decay(noise(Math.round(0.006 * sr), rng), sr, 0.001), sr, 'high', 1500, 0.7), Math.round(at * sr), 0.7);
    return peakTo(x, 1);
  },
};

/** One hit's samples, peak 1; `take`: another pair of hands. */
export const hitSamples = (sound: HitSound, sr: number, take = 0): Float32Array<ArrayBuffer> => peakTo(RENDERS[sound](sr, seededRandom(101 + 31 * take)), 1);

/** Two seconds of an old record turning: sparse clicks over a low hiss, seamless enough to loop under music. */
export function vinylSamples(sr: number): Float32Array<ArrayBuffer> {
  const rng = seededRandom(7);
  const x = new Float32Array(2 * sr);
  for (let at = 0; at < x.length; at += Math.round(-Math.log(1 - rng()) * 0.035 * sr) + 1) {
    add(x, filter(decay(noise(Math.round(0.003 * sr), rng), sr, 0.0006), sr, 'high', 1200, 0.7), at, 0.15 + 0.85 * rng() ** 4);
  }
  add(x, filter(noise(x.length, rng), sr, 'band', 3000, 0.6), 0, 0.035);
  return peakTo(x, 1);
}

const TAKES = 3;
const buffers = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
function bufferOf(ctx: BaseAudioContext, key: string, render: () => Float32Array<ArrayBuffer>): AudioBuffer {
  const known = buffers.get(ctx) ?? new Map<string, AudioBuffer>();
  buffers.set(ctx, known);
  let buffer = known.get(key);
  if (!buffer) {
    const samples = render();
    buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    known.set(key, buffer);
  }
  return buffer;
}

export function playHits(ctx: BaseAudioContext, destination: AudioNode, { sound, times, levels }: SynthParams['hits']): void {
  times.forEach((time, k) => {
    const take = k % TAKES;
    const src = ctx.createBufferSource();
    src.buffer = bufferOf(ctx, `${sound}${take}`, () => hitSamples(sound, ctx.sampleRate, take));
    const gain = ctx.createGain();
    gain.gain.value = levels[k] ?? levels[levels.length - 1] ?? 0;
    src.connect(gain).connect(destination);
    src.start(Math.max(time, ctx.currentTime));
  });
}

export function playVinyl(ctx: BaseAudioContext, destination: AudioNode, { t0, t1, level }: SynthParams['vinyl']): void {
  const src = ctx.createBufferSource();
  src.buffer = bufferOf(ctx, 'vinyl', () => vinylSamples(ctx.sampleRate));
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, t0);
  gain.gain.setValueAtTime(level, Math.max(t0, t1 - 0.05));
  gain.gain.linearRampToValueAtTime(0, t1);
  src.connect(gain).connect(destination);
  src.start(Math.max(t0, ctx.currentTime));
  src.stop(t1 + 0.01);
}
