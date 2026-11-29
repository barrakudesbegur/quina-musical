// Rubber Band 4.0.0 built for WebAssembly (@echogarden/rubberband-wasm, GPL-2.0-only, like the Rubber Band CLI
// tools/prep uses), and tools/prep/steps/rubberband.py's stretch, stretch_piecewise and stretch_mapped on it, so a
// Blend renders here what stretch.py renders natively (D326, D348): the same jobs, the same splices, sample for
// sample. Host-free: the module comes from the host (a worker loads it), and the jobs run wherever a pool sends them.
import { float32SumOfProducts, roundHalfEven } from './numeric.ts';

// rubberband-c.h option bits (offline, crisp transients, compound detector and shifted formants are all 0).
const OPT_ENGINE_FINER = 0x20000000;
const OPT_WINDOW_SHORT = 0x00100000;
const OPT_CHANNELS_TOGETHER = 0x10000000;

/** Planar audio, one array per channel (in its own ArrayBuffer, so it can be transferred and copied into an AudioBuffer). */
export type Samples = Float32Array<ArrayBuffer>;

/** R3 ("finer"), R3 with its short window (tighter transients, for the sliced parts), or R2 ("faster"). */
export type StretchEngine = 'r3' | 'r3short' | 'r2';
const ENGINES: Record<StretchEngine, number> = { r3: OPT_ENGINE_FINER, r3short: OPT_ENGINE_FINER | OPT_WINDOW_SHORT, r2: 0 };
/** Samples fed and read per call, as rubberband.py's `block`. */
const BLOCK = 1 << 16;

/** The C API as the Emscripten module exports it (the WASM boundary: pointers are byte offsets into the heap). */
export interface RubberBandModule {
  readonly HEAPF32: Float32Array;
  readonly HEAPU32: Uint32Array;
  _malloc(bytes: number): number;
  _free(pointer: number): void;
  _rubberband_set_default_debug_level(level: number): void;
  _rubberband_new(sampleRate: number, channels: number, options: number, timeRatio: number, pitchScale: number): number;
  _rubberband_delete(state: number): void;
  _rubberband_set_expected_input_duration(state: number, samples: number): void;
  _rubberband_set_max_process_size(state: number, samples: number): void;
  _rubberband_set_key_frame_map(state: number, count: number, from: number, to: number): void;
  _rubberband_study(state: number, input: number, samples: number, final: number): void;
  _rubberband_process(state: number, input: number, samples: number, final: number): void;
  _rubberband_available(state: number): number;
  _rubberband_retrieve(state: number, output: number, samples: number): number;
}

/** What the module's factory takes: the host instantiates the compiled module itself (no file or network read). */
export interface RubberBandModuleOptions {
  instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void): object;
}
export type RubberBandFactory = (options: RubberBandModuleOptions) => Promise<RubberBandModule>;

/** One Rubber Band instance from the package's factory and its compiled module, quiet. */
export async function loadRubberBand(factory: RubberBandFactory, compiled: WebAssembly.Module): Promise<RubberBandModule> {
  const rb = await factory({
    instantiateWasm(imports, done) {
      void WebAssembly.instantiate(compiled, imports).then((instance) => done(instance, compiled));
      return {};
    },
  });
  rb._rubberband_set_default_debug_level(0);
  return rb;
}

/** A [source sample, output sample] pair the output must hit. */
export type KeyFrame = [src: number, out: number];

/** One Rubber Band render: planar channels (one, or a stereo pair stretched together) to exactly `outLen` samples. */
export interface StretchJob {
  chans: Samples[];
  sampleRate: number;
  outLen: number;
  keyframes: KeyFrame[] | null;
  engine: StretchEngine;
}

/**
 * Stretch a job's channels to exactly `outLen` samples, pitch preserved (rubberband.py stretch()): offline, study
 * then process in 65536-sample blocks, ChannelsTogether for a stereo pair; the output zero-padded or cut to outLen.
 */
export function stretch(rb: RubberBandModule, { chans, sampleRate, outLen, keyframes, engine }: StretchJob): Samples[] {
  const channels = chans.length;
  const n = chans[0].length;
  const options = ENGINES[engine] | (channels === 2 ? OPT_CHANNELS_TOGETHER : 0);
  const state = rb._rubberband_new(sampleRate, channels, options, outLen / n, 1.0);
  const buffers = chans.map(() => rb._malloc(4 * BLOCK));
  const pointers = rb._malloc(4 * channels);
  const allocated = [...buffers, pointers];
  const out = chans.map(() => new Float32Array(outLen));
  let got = 0;
  try {
    buffers.forEach((b, c) => (rb.HEAPU32[(pointers >> 2) + c] = b));
    rb._rubberband_set_expected_input_duration(state, n);
    rb._rubberband_set_max_process_size(state, BLOCK);
    const feed = (i: number): number => {
      const length = Math.min(BLOCK, n - i);
      const heap = rb.HEAPF32; // a fresh view: the heap may have grown
      chans.forEach((x, c) => heap.set(x.subarray(i, i + length), buffers[c] >> 2));
      return length;
    };
    for (let i = 0; i < n; i += BLOCK) rb._rubberband_study(state, pointers, feed(i), i + BLOCK >= n ? 1 : 0);
    const kf = (keyframes ?? []).filter(([a, b]) => a > 0 && a < n && b > 0 && b < outLen);
    if (kf.length) {
      const from = rb._malloc(4 * kf.length);
      const to = rb._malloc(4 * kf.length);
      allocated.push(from, to);
      kf.forEach(([a, b], j) => {
        rb.HEAPU32[(from >> 2) + j] = a;
        rb.HEAPU32[(to >> 2) + j] = b;
      });
      rb._rubberband_set_key_frame_map(state, kf.length, from, to);
    }
    const drain = () => {
      for (;;) {
        const available = rb._rubberband_available(state);
        if (available <= 0) return;
        const k = rb._rubberband_retrieve(state, pointers, Math.min(available, BLOCK));
        const take = Math.max(0, Math.min(k, outLen - got));
        const heap = rb.HEAPF32;
        out.forEach((y, c) => y.set(heap.subarray(buffers[c] >> 2, (buffers[c] >> 2) + take), got));
        got += k;
      }
    };
    for (let i = 0; i < n; i += BLOCK) {
      rb._rubberband_process(state, pointers, feed(i), i + BLOCK >= n ? 1 : 0);
      drain();
    }
    drain();
  } finally {
    rb._rubberband_delete(state);
    for (const p of allocated) rb._free(p);
  }
  return out;
}

/**
 * Fade-out and fade-in gains for splicing two renders of the same material (rubberband.py _splice_gains): the law
 * normalised by their correlation rho, so g_out² + g_in² + 2·rho·g_out·g_in = 1 along the fade. In float32 and
 * float64 exactly where NumPy computes in each.
 */
export function spliceGains(a: readonly Samples[], b: readonly Samples[], length: number): [Float32Array, Float32Array] {
  const num = float32SumOfProducts(a, b);
  const den = Math.fround(Math.sqrt(Math.fround(float32SumOfProducts(a, a) * float32SumOfProducts(b, b)))) + 1e-12;
  const rho = Math.min(1.0, Math.max(0.0, num / den));
  const gOut = new Float32Array(length);
  const gIn = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = (i + 0.5) / length;
    const u = Math.sin(0.5 * Math.PI * t);
    const v = Math.cos(0.5 * Math.PI * t);
    const norm = Math.sqrt(u * u + v * v + 2 * rho * u * v);
    gOut[i] = v / norm;
    gIn[i] = u / norm;
  }
  return [gOut, gIn];
}

/** Consecutive stereo pairs for an even channel count, else all channels together (rubberband.py `stereo_pairs`). */
function channelGroups(channels: number): [number, number][] {
  if (channels % 2 !== 0) return [[0, channels]];
  return Array.from({ length: channels / 2 }, (_, i): [number, number] => [2 * i, 2 * i + 2]);
}

/** A stretch as independent Rubber Band jobs, and the assembly of their results (in the jobs' order) into the output. */
export interface StretchPlan {
  jobs: StretchJob[];
  assemble(results: Samples[][]): Samples[];
}

/**
 * stretch_piecewise: a constant ratio per piece between anchors, each piece rendered on its own with `contextSec`
 * of extra source, the pieces crossfaded over `xfadeSec` ending `leadSec` before each interior anchor. `src` are
 * fractional sample positions in `audio`, `out` where they land (out[0] = 0).
 */
export function piecewiseJobs(audio: Samples[], sampleRate: number, src: readonly number[], out: readonly number[], engine: StretchEngine,
  contextSec = 0.25, xfadeSec = 0.010, leadSec = 0.015): StretchPlan {
  const channels = audio.length;
  const n = audio[0].length;
  const outLen = roundHalfEven(out[out.length - 1]);
  const ctx = roundHalfEven(contextSec * sampleRate);
  const xf = Math.max(1, roundHalfEven(xfadeSec * sampleRate));
  const lead = roundHalfEven(leadSec * sampleRate);
  const groups = channelGroups(channels);
  const pieces = src.length - 1;
  const ratios = Array.from({ length: pieces }, (_, i) => (out[i + 1] - out[i]) / (src[i + 1] - src[i])); // time ratios
  const spans = Array.from({ length: pieces }, (_, i): [number, number] => [Math.max(0, Math.floor(src[i]) - ctx), Math.min(n, Math.ceil(src[i + 1]) + ctx)]);
  const jobs: StretchJob[] = [];
  spans.forEach(([a0, a1], i) => {
    const segLen = roundHalfEven((a1 - a0) * ratios[i]);
    for (const [c0, c1] of groups) jobs.push({ chans: audio.slice(c0, c1).map((x) => x.slice(a0, a1)), sampleRate, outLen: segLen, keyframes: null, engine });
  });
  const assemble = (results: Samples[][]): Samples[] => {
    const y = Array.from({ length: channels }, () => new Float32Array(outLen));
    let prevTail: Samples[] = [];
    for (let i = 0; i < pieces; i++) {
      const rendered = groups.flatMap((_, gi) => results[i * groups.length + gi]);
      const r = ratios[i];
      const offset = roundHalfEven(out[i] - (src[i] - spans[i][0]) * r); // output position of rendered[0]
      // This piece owns [w0, w1) of the output; the crossfades are [b − xf, b) at interior anchors.
      const w0 = i === 0 ? 0 : roundHalfEven(out[i]) - lead;
      const w1 = i === pieces - 1 ? outLen : roundHalfEven(out[i + 1]) - lead;
      const take = (lo: number, hi: number): Samples[] => rendered.map((ch) => {
        const seg = new Float32Array(hi - lo);
        const cLo = Math.max(0, lo - offset);
        const cHi = Math.min(ch.length, hi - offset);
        if (cHi > cLo) seg.set(ch.subarray(cLo, cHi), cLo - (lo - offset));
        return seg;
      });
      const put = (at: number, segs: Samples[]) => segs.forEach((s, c) => y[c].set(s, at));
      if (i === 0) {
        put(w0, take(w0, w1 - (pieces > 1 ? xf : 0)));
      } else {
        const z0 = w0 - xf;
        const incoming = take(z0, w0);
        const [gOut, gIn] = spliceGains(prevTail, incoming, xf);
        for (let c = 0; c < channels; c++) {
          for (let k = 0; k < xf; k++) y[c][z0 + k] = Math.fround(prevTail[c][k] * gOut[k]) + Math.fround(incoming[c][k] * gIn[k]);
        }
        put(w0, take(w0, w1 - (i < pieces - 1 ? xf : 0)));
      }
      if (i < pieces - 1) prevTail = take(w1 - xf, w1);
    }
    return y;
  };
  return { jobs, assemble };
}

/**
 * stretch_mapped: one continuous pass per stereo pair with the anchors as a key-frame map (no splices, looser
 * timing, for the tonal parts). Same arguments and output span as piecewiseJobs.
 */
export function mappedJobs(audio: Samples[], sampleRate: number, src: readonly number[], out: readonly number[], engine: StretchEngine): StretchPlan {
  const n = audio[0].length;
  const last = src.length - 1;
  const outLen = roundHalfEven(out[last]);
  const rFirst = (out[1] - out[0]) / (src[1] - src[0]);
  const rLast = (out[last] - out[last - 1]) / (src[last] - src[last - 1]);
  const pre = roundHalfEven(src[0] * rFirst); // output samples of the leading context
  const total = pre + outLen + roundHalfEven((n - src[last]) * rLast);
  const keyframes = src.map((s, i): KeyFrame => [roundHalfEven(s), roundHalfEven(pre + out[i])]);
  const jobs = channelGroups(audio.length).map(([c0, c1]): StretchJob => ({ chans: audio.slice(c0, c1), sampleRate, outLen: total, keyframes, engine }));
  return { jobs, assemble: (results) => results.flat().map((ch) => ch.slice(pre, pre + outLen)) };
}
