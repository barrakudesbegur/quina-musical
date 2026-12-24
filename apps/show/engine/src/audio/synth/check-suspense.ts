// EXPERIMENT (variants)
import { FILTER_RING_SEC, quietFilter } from '../quiet-filter.ts';

const EPS = 0.0001;
const db = (x: number) => 10 ** (x / 20);
export const HEART_SECOND_SEC = 0.15;

type Shot = 'felt' | 'brush' | 'boom' | 'lub' | 'dub' | 'timp' | 'snare' | 'tick' | 'air';
const cache = new WeakMap<BaseAudioContext, Map<Shot, AudioBuffer>>();

function shot(ctx: BaseAudioContext, name: Shot): AudioBuffer {
  let m = cache.get(ctx);
  if (!m) cache.set(ctx, (m = new Map()));
  let b = m.get(name);
  if (!b) m.set(name, (b = draw(ctx, name)));
  return b;
}

/** A drum hit: modes gliding down from `bend` times their pitch, a skin's noise, a small room's tail; softly saturated. */
function draw(ctx: BaseAudioContext, name: Shot): AudioBuffer {
  const sr = ctx.sampleRate;
  const P = {
    boom: { sec: 1.6, f: 55, bend: 2.2, bendT: 0.05, modes: [[1, 0.8, 0.42], [1.6, 0.7, 0.26], [2.9, 0.5, 0.15], [4.3, 0.3, 0.09], [6.1, 0.16, 0.05]], noise: 0.5, noiseT: 0.045, noiseHz: 1400, drive: 2, room: 0.04, roomT: 0.4 },
    lub: { sec: 0.6, f: 62, bend: 1.8, bendT: 0.035, modes: [[1, 0.8, 0.13], [2.1, 0.7, 0.08], [3.4, 0.5, 0.055], [5.2, 0.28, 0.035]], noise: 0.32, noiseT: 0.022, noiseHz: 1300, drive: 2.4, room: 0.02, roomT: 0.25 },
    dub: { sec: 0.5, f: 78, bend: 1.6, bendT: 0.03, modes: [[1, 0.8, 0.1], [2.1, 0.65, 0.06], [3.4, 0.42, 0.042], [5.2, 0.22, 0.028]], noise: 0.26, noiseT: 0.018, noiseHz: 1500, drive: 2.2, room: 0.018, roomT: 0.22 },
    timp: { sec: 0.6, f: 98, bend: 1.06, bendT: 0.04, modes: [[1, 1, 0.22], [1.5, 0.6, 0.18], [1.98, 0.4, 0.12], [2.44, 0.22, 0.09]], noise: 0.35, noiseT: 0.02, noiseHz: 1200, drive: 1.3, room: 0.05, roomT: 0.3 },
    snare: { sec: 0.35, f: 190, bend: 1.2, bendT: 0.02, modes: [[1, 0.5, 0.05], [1.7, 0.3, 0.04]], noise: 1, noiseT: 0.07, noiseHz: 5200, drive: 1.3, room: 0.06, roomT: 0.18 },
    felt: { sec: 0.9, f: 110, bend: 1.03, bendT: 0.03, modes: [[1, 0.9, 0.34], [1.5, 0.6, 0.28], [1.99, 0.45, 0.2], [2.44, 0.28, 0.14], [2.9, 0.18, 0.1]], noise: 0.12, noiseT: 0.02, noiseHz: 900, drive: 1, room: 0.02, roomT: 0.3 },
    brush: { sec: 0.4, f: 210, bend: 1.1, bendT: 0.02, modes: [[1, 0.25, 0.05]], noise: 0.9, noiseT: 0.1, noiseHz: 3600, drive: 1, room: 0.04, roomT: 0.2 },
    tick: { sec: 0.2, f: 1900, bend: 1.02, bendT: 0.01, modes: [[1, 0.8, 0.02], [1.52, 0.6, 0.014], [2.6, 0.3, 0.008]], noise: 0.5, noiseT: 0.004, noiseHz: 6000, drive: 1, room: 0.03, roomT: 0.12 },
    air: { sec: 1, f: 100, bend: 1, bendT: 1, modes: [], noise: 1, noiseT: 1, noiseHz: 6000, drive: 1, room: 0, roomT: 1 },
  }[name];
  const n = Math.round(P.sec * sr);
  const buffer = ctx.createBuffer(2, n, sr);
  const norm = Math.tanh(P.drive);
  for (let c = 0; c < 2; c++) {
    const data = new Float32Array(n);
    let seed = 0x2f6e2b1 + c * 977 + name.length * 131;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648);
    const k = 1 - Math.exp((-2 * Math.PI * P.noiseHz) / sr);
    const kr = 1 - Math.exp((-2 * Math.PI * 1400) / sr);
    const phase = P.modes.map(() => 0);
    let lp = 0, room = 0, room2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const bend = 1 + (P.bend - 1) * Math.exp(-t / P.bendT);
      let v = 0;
      P.modes.forEach(([ratio, amp, tau], m) => {
        phase[m] += (2 * Math.PI * P.f * ratio * bend) / sr;
        v += amp * Math.sin(phase[m]) * Math.exp(-t / tau);
      });
      lp += k * (rnd() - lp);
      v += lp * P.noise * 1.6 * Math.exp(-t / P.noiseT);
      v = Math.tanh(P.drive * v * 0.7) / norm;
      room += kr * (rnd() - room);
      room2 += kr * (room - room2);
      v += room2 * 6 * P.room * Math.exp(-t / P.roomT) * (1 - Math.exp(-t / 0.012));
      const attack = Math.min(1, t / 0.0015);
      const release = Math.min(1, (P.sec - t) / 0.05);
      data[i] = v * attack * release * 0.8;
    }
    buffer.copyToChannel(data, c);
  }
  return buffer;
}

export interface SuspenseSound { stop(at: number): void }
export interface Variant { heart?: number; boom?: number; drone?: number; tone?: 'none' | 'cluster' | 'riser' | 'sus'; toneDb?: number; roll?: number; rollFrom?: number; soft?: boolean; brush?: number; heartLate?: number; tick?: number; air?: number; sinkDb?: number; sinkHz?: number; sinkSec?: number; stopGap?: number; land?: number; riseSemis?: number; root?: number; droneTo?: number }
export const variant = (): Variant => (globalThis as any).__variant ?? {};

/** Everything goes into `out`, silent from `end` on. */
export function checkSuspense(ctx: BaseAudioContext, out: AudioNode, { start, end, heartbeats }: { start: number; end: number; heartbeats: readonly number[] }): SuspenseSound {
  const sources = new Set<AudioScheduledSourceNode>();
  const V = variant();
  const span = end - start;
  const play = (name: Shot, at: number, level: number, rate = 1, dest: AudioNode = out) => {
    if (at < ctx.currentTime || at >= end) return;
    const s = ctx.createBufferSource();
    s.buffer = shot(ctx, name);
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = level;
    s.connect(g).connect(dest);
    s.start(at);
    sources.add(s);
    s.onended = () => (sources.delete(s), g.disconnect());
  };
  const p = (at: number) => Math.max(0, Math.min(1, (at - start) / span));
  const stop = end - (V.stopGap ?? 0.07);
  // Hearts.
  heartbeats.forEach((h, i) => {
    const at = start + h;
    const level = (V.heart ?? 0.8) * (0.62 + 0.38 * p(at)) * (i >= heartbeats.length - 2 ? V.heartLate ?? 1 : 1);
    if (i === 0) play('boom', at, V.boom ?? 0.8);
    play('lub', at, level, 1 + 0.1 * p(at));
    play('dub', at + HEART_SECOND_SEC, level * 0.66, 1 + 0.1 * p(at));
  });
  const from = Math.max(start, ctx.currentTime);
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(1, start);
  bus.connect(out);
  // Cut to a breath before the answer.
  const bed = ctx.createGain();
  bed.connect(bus);
  bed.gain.setValueAtTime(1, start);
  bed.gain.setValueAtTime(1, Math.max(start, stop - 0.02));
  bed.gain.linearRampToValueAtTime(0, stop);
  const root = V.root ?? 73.42;
  const semis = V.riseSemis ?? 0;
  if (V.drone !== undefined) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(160, start);
    lp.frequency.exponentialRampToValueAtTime(V.droneTo ?? 1100, stop);
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, start);
    g.gain.exponentialRampToValueAtTime(db(V.drone - 9), start + Math.min(0.5, span / 3));
    g.gain.exponentialRampToValueAtTime(db(V.drone), stop);
    // The bed breathes with the heart.
    const pump = ctx.createGain();
    pump.gain.setValueAtTime(1, start);
    for (const h of heartbeats) {
      pump.gain.setTargetAtTime(0.45, start + h, 0.012);
      pump.gain.setTargetAtTime(1, start + h + 0.09, 0.11);
    }
    for (const [ratio, detune, type] of [[1, -8, 'sawtooth'], [1, 8, 'sawtooth'], [1.5, 5, 'sawtooth'], [2, -5, 'sawtooth']] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = detune;
      o.frequency.setValueAtTime(root * ratio, start);
      if (semis) o.frequency.exponentialRampToValueAtTime(root * ratio * 2 ** (semis / 12), stop);
      o.connect(lp);
      sources.add(o);
      o.start(from);
      o.stop(stop + 0.02);
    }
    lp.connect(g).connect(pump).connect(bed);
    quietFilter(lp, stop + 0.02 + FILTER_RING_SEC);
  }
  if (V.tone && V.tone !== 'none') {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, start);
    lp.frequency.exponentialRampToValueAtTime(4200, stop);
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, start);
    g.gain.exponentialRampToValueAtTime(db((V.toneDb ?? -26) - 16), start + 0.3);
    g.gain.exponentialRampToValueAtTime(db(V.toneDb ?? -26), stop);
    const trem = ctx.createGain();
    trem.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(8, start);
    lfo.frequency.linearRampToValueAtTime(15, stop);
    const depth = ctx.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth).connect(trem.gain);
    sources.add(lfo);
    lfo.start(from);
    lfo.stop(stop + 0.02);
    const notes = V.tone === 'cluster' ? [6, 6.36, 8, 9.51] : V.tone === 'sus' ? [4, 5.333, 6, 8] : [4, 6, 8];
    for (const ratio of notes) for (const detune of [-9, 9]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = detune;
      o.frequency.setValueAtTime(root * ratio, start);
      if (semis) o.frequency.exponentialRampToValueAtTime(root * ratio * 2 ** (semis / 12), stop);
      const og = ctx.createGain();
      og.gain.value = 1 / (notes.length * 1.2);
      o.connect(og).connect(lp);
      sources.add(o);
      o.start(from);
      o.stop(stop + 0.02);
      o.onended = () => og.disconnect();
    }
    lp.connect(g).connect(trem).connect(bed);
    quietFilter(lp, stop + 0.02 + FILTER_RING_SEC);
  }
  if (V.air !== undefined) {
    const s = ctx.createBufferSource();
    s.buffer = shot(ctx, 'air');
    s.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(500, start);
    bp.frequency.exponentialRampToValueAtTime(5200, stop);
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, start);
    g.gain.exponentialRampToValueAtTime(db(V.air - 22), start + span * 0.4);
    g.gain.exponentialRampToValueAtTime(db(V.air), stop);
    s.connect(bp).connect(g).connect(bed);
    sources.add(s);
    s.start(from);
    s.stop(stop + 0.02);
    quietFilter(bp, stop + 0.02 + FILTER_RING_SEC);
  }
  if (V.roll !== undefined) {
    const first = start + span * (V.rollFrom ?? 0);
    const step = V.soft ? 1 / 15 : 1 / 17;
    for (let i = 0, at = first; at < stop - 0.03; i++, at = first + (i + (V.soft ? 0.22 * Math.sin(i * 12.9898) : 0)) * step) {
      const q = Math.max(0, (at - first) / Math.max(0.1, stop - first));
      const accent = V.soft ? 0.86 + 0.14 * Math.sin(i * 78.233) : i % 2 ? 0.84 : 1;
      const level = V.roll * (V.soft ? 0.06 + 0.94 * q ** 1.6 : 0.12 + 0.88 * q ** 1.7) * accent;
      play(V.soft ? 'felt' : 'timp', at, level * (V.soft ? 0.34 : 0.55), 1 + 0.1 * q);
      play(V.soft ? 'brush' : 'snare', at, level * (V.brush ?? 0.4) * q);
    }
  }
  if (V.tick !== undefined && heartbeats.length > 1) {
    const pulse = heartbeats[heartbeats.length - 1] - heartbeats[heartbeats.length - 2];
    for (let k = 0, at = start + heartbeats[0]; at < stop - 0.05; k++, at = start + heartbeats[0] + (k * pulse) / 2) play('tick', at, V.tick * (0.5 + 0.5 * p(at)) * (k % 2 ? 0.6 : 1), k % 2 ? 0.85 : 1);
  }
  return { stop: (at) => { for (const s of sources) try { s.stop(at); } catch {} } };
}

export function land(ctx: BaseAudioContext, out: AudioNode, at: number, level: number): void {
  const s = ctx.createBufferSource();
  s.buffer = shot(ctx, 'boom');
  const g = ctx.createGain();
  g.gain.value = level;
  s.connect(g).connect(out);
  s.start(at);
  s.onended = () => g.disconnect();
}
