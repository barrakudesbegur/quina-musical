// Loudness of a render as ITU-R BS.1770-4 measures it (the K-weighting, at 48 kHz): what the Node audio tests compare
// one sound against another with, ungated over a span (lufsOf) or gated over music with quiet stretches
// (integratedLufs). Short-term is the 3 s window (EBU R 128).

/** BS.1770-4's K-weighting at 48 kHz: the head's shelf, then the RLB high-pass (its table 1 and 2). */
const SHELF = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] } as const;
const RLB = { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] } as const;

function biquad(input: Float32Array, { b, a }: { b: readonly number[]; a: readonly number[] }): Float32Array {
  const [b0 = 0, b1 = 0, b2 = 0] = b;
  const [a1 = 0, a2 = 0] = a;
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i] ?? 0;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
  }
  return out;
}

/** The channels K-weighted (48 kHz only: the coefficients are that rate's). */
export function kWeighted(channels: readonly Float32Array[], sampleRate: number): Float32Array[] {
  if (sampleRate !== 48000) throw new Error(`K-weighting here is 48 kHz only, not ${sampleRate}`);
  return channels.map((c) => biquad(biquad(c, SHELF), RLB));
}

/** LUFS of K-weighted frames [from, to), ungated: −0.691 + 10·log10 of the channels' summed mean squares. */
export function lufsOf(weighted: readonly Float32Array[], from: number, to: number): number {
  let sum = 0;
  for (const data of weighted) {
    let s = 0;
    const a = Math.max(0, from);
    const b = Math.min(to, data.length);
    for (let i = a; i < b; i++) s += (data[i] ?? 0) ** 2;
    sum += b > a ? s / (b - a) : 0;
  }
  return sum > 0 ? -0.691 + 10 * Math.log10(sum) : -Infinity;
}

/**
 * Integrated loudness of K-weighted frames [from, to), gated as BS.1770-4 gates it (what tools/prep measures with
 * pyloudnorm): 400 ms blocks every 100 ms, those under −70 LUFS left out, then those more than 10 LU under the others'
 * mean. A quiet stretch inside the music counts; silence and near-silence don't.
 */
export function integratedLufs(weighted: readonly Float32Array[], sampleRate: number, from: number, to: number): number {
  const block = Math.round(0.4 * sampleRate);
  const step = Math.round(0.1 * sampleRate);
  const powers: number[] = [];
  for (let a = Math.max(0, from); a + block <= to; a += step) {
    let sum = 0;
    for (const data of weighted) {
      let s = 0;
      for (let i = a; i < a + block; i++) s += (data[i] ?? 0) ** 2;
      sum += s / block;
    }
    powers.push(sum);
  }
  const lufs = (power: number) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity);
  const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const audible = powers.filter((p) => lufs(p) > -70);
  if (!audible.length) return -Infinity;
  const gate = lufs(mean(audible)) - 10;
  return lufs(mean(audible.filter((p) => lufs(p) > gate)));
}

/** Short-term loudness (3 s windows, every `hopSec`) over [fromSec, toSec): each window's LUFS. */
export function shortTerm(weighted: readonly Float32Array[], sampleRate: number, fromSec: number, toSec: number, hopSec = 0.25): number[] {
  const n = Math.round(3 * sampleRate);
  const out: number[] = [];
  for (let t = fromSec; t + 3 <= toSec + 1e-9; t += hopSec) {
    const a = Math.round(t * sampleRate);
    out.push(lufsOf(weighted, a, a + n));
  }
  return out;
}
