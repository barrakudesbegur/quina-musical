// A Check's suspense: a heart beating in time with the song it took under water, a chord that never resolves swelling
// between the beats, and at the end a drum roll that stops a breath before the answer. The old one was three soft pairs of
// thuds in a silence: below what a loud room hears, and nothing in it grew (GPT-6.3 Astra, blind, 24 Dec 2026). The same
// for a ✓ and a ✗. `plan/check-suspense.ts` says how long it lasts and when the heart beats.
import { HEARTBEAT_SECOND_MS } from '@quina/protocol';
import { FILTER_RING_SEC, quietFilter } from '../quiet-filter.ts';
import { noiseBuffer } from './clicks.ts';

const EPS = 0.0001;
const gainOf = (db: number) => 10 ** (db / 20);

/** The silence before the answer. */
export const BREATH_SEC = 0.07;

/** The levels, under the songs' −14 LUFS: it peaks about 9 dB under full scale, so the limiter never works on it. */
const MIX = {
  boom: 0.38,
  heart: 0.46,
  /** The second thump, and the last two heartbeats, which share the room with the roll. */
  second: 0.66,
  late: 0.9,
  droneDb: -23,
  chordDb: -21.5,
  airDb: -28,
  roll: 0.25,
  brush: 0.17,
};
/** D2, and over it an open chord with its fourth hanging: neither happy nor sad, so it says nothing about the answer. */
const ROOT_HZ = 73.42;
const DRONE = [[1, -8], [1, 8], [1.5, 5], [2, -5]] as const;
const CHORD = [4, 16 / 3, 6, 8] as const;
/** Everything pitched climbs this much. */
const CLIMB = 2 ** (2 / 12);
/** The roll comes in this far through. */
const ROLL_FROM = 0.45;
const ROLL_HZ = 15;

interface Drum {
  sec: number;
  hz: number;
  /** The skin's pitch starts this many times higher and settles over `bendSec`. */
  bend: number;
  bendSec: number;
  /** Each mode: times `hz`, level, decay in seconds. */
  modes: readonly (readonly [number, number, number])[];
  /** The stick on the skin: level, decay, how bright. */
  noise: number;
  noiseSec: number;
  noiseHz: number;
  drive: number;
  /** A small room around it: level, decay. */
  room: number;
  roomSec: number;
}

/** The heart's thumps carry up to 300 Hz and more: a room full of people talking hides anything lower. */
const DRUMS = {
  boom: { sec: 1.3, hz: 55, bend: 2.2, bendSec: 0.05, modes: [[1, 0.8, 0.42], [1.6, 0.7, 0.26], [2.9, 0.5, 0.15], [4.3, 0.3, 0.09], [6.1, 0.16, 0.05]], noise: 0.5, noiseSec: 0.045, noiseHz: 1400, drive: 2, room: 0.04, roomSec: 0.4 },
  first: { sec: 0.6, hz: 62, bend: 1.8, bendSec: 0.035, modes: [[1, 0.8, 0.13], [2.1, 0.7, 0.08], [3.4, 0.5, 0.055], [5.2, 0.28, 0.035]], noise: 0.32, noiseSec: 0.022, noiseHz: 1300, drive: 2.4, room: 0.02, roomSec: 0.25 },
  second: { sec: 0.5, hz: 78, bend: 1.6, bendSec: 0.03, modes: [[1, 0.8, 0.1], [2.1, 0.65, 0.06], [3.4, 0.42, 0.042], [5.2, 0.22, 0.028]], noise: 0.26, noiseSec: 0.018, noiseHz: 1500, drive: 2.2, room: 0.018, roomSec: 0.22 },
  felt: { sec: 0.9, hz: 110, bend: 1.03, bendSec: 0.03, modes: [[1, 0.9, 0.34], [1.5, 0.6, 0.28], [1.99, 0.45, 0.2], [2.44, 0.28, 0.14], [2.9, 0.18, 0.1]], noise: 0.12, noiseSec: 0.02, noiseHz: 900, drive: 1, room: 0.02, roomSec: 0.3 },
  brush: { sec: 0.4, hz: 210, bend: 1.1, bendSec: 0.02, modes: [[1, 0.25, 0.05]], noise: 0.9, noiseSec: 0.1, noiseHz: 3600, drive: 1, room: 0.04, roomSec: 0.2 },
} as const satisfies Record<string, Drum>;
type DrumName = keyof typeof DRUMS;

const drawn = new WeakMap<BaseAudioContext, Record<DrumName, AudioBuffer>>();

/** The drums, drawn once per context: a hit then costs a sample player and no filter. About 50 ms, so ahead of a press. */
export function suspenseDrums(ctx: BaseAudioContext): Record<DrumName, AudioBuffer> {
  let drums = drawn.get(ctx);
  if (!drums) {
    drums = Object.fromEntries(Object.entries(DRUMS).map(([name, drum]) => [name, draw(ctx, drum)])) as Record<DrumName, AudioBuffer>;
    drawn.set(ctx, drums);
  }
  return drums;
}

function draw(ctx: BaseAudioContext, d: Drum): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.round(d.sec * rate);
  const buffer = ctx.createBuffer(2, length, rate);
  const smooth = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);
  const [bright, dull] = [smooth(d.noiseHz), smooth(1400)];
  for (let c = 0; c < 2; c++) {
    const data = new Float32Array(length);
    // Its own noise, the same every time: each side of the head differs, a ✓'s drum and a ✗'s don't.
    let seed = 0x2f6e2b1 + c * 977 + length;
    const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648;
    const phases = d.modes.map(() => 0);
    let stick = 0;
    let wall = 0;
    let room = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const hz = d.hz * (1 + (d.bend - 1) * Math.exp(-t / d.bendSec));
      stick += bright * (noise() - stick);
      let v = stick * d.noise * 1.6 * Math.exp(-t / d.noiseSec);
      for (const [m, [ratio, level, decay]] of d.modes.entries()) {
        phases[m] += (2 * Math.PI * hz * ratio) / rate;
        v += level * Math.sin(phases[m]) * Math.exp(-t / decay);
      }
      v = Math.tanh(d.drive * v * 0.7) / Math.tanh(d.drive);
      wall += dull * (noise() - wall);
      room += dull * (wall - room);
      v += room * 6 * d.room * Math.exp(-t / d.roomSec) * (1 - Math.exp(-t / 0.012));
      data[i] = 0.8 * v * Math.min(1, t / 0.0015) * Math.min(1, (d.sec - t) / 0.05);
    }
    buffer.copyToChannel(data, c);
  }
  return buffer;
}

export interface SuspenseSound {
  /** Nothing of it plays from `at` on, what was still to come included. */
  stop(at: number): void;
}

/** From `start` to the breath before `end`, into `out`. Started late (Pausa's end), it comes in where it would be. */
export function checkSuspense(ctx: BaseAudioContext, out: AudioNode, { start, end, heartbeats }: { start: number; end: number; heartbeats: readonly number[] }): SuspenseSound {
  const drums = suspenseDrums(ctx);
  const now = ctx.currentTime;
  const from = Math.max(start, now);
  const stop = end - BREATH_SEC;
  const through = (at: number) => (at - start) / (end - start);
  const sources = new Set<AudioScheduledSourceNode>();
  const run = (source: AudioScheduledSourceNode, at: number, until: number, ended?: () => void) => {
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      ended?.();
    };
    source.start(at);
    source.stop(until);
  };

  // The drums ring on through the breath, and are gone by the answer.
  const skins = ctx.createGain();
  skins.connect(out);
  skins.gain.setValueAtTime(1, stop);
  skins.gain.linearRampToValueAtTime(0, end);
  const hit = (drum: DrumName, at: number, level: number, rate: number) => {
    if (at < now || at >= stop) return;
    const source = ctx.createBufferSource();
    source.buffer = drums[drum];
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(skins);
    run(source, at, end, () => gain.disconnect());
  };
  for (const [i, heartbeat] of heartbeats.entries()) {
    const at = start + heartbeat;
    const level = MIX.heart * (0.62 + 0.38 * through(at)) * (i >= heartbeats.length - 2 ? MIX.late : 1);
    const rate = 1 + 0.1 * through(at);
    if (i === 0) hit('boom', at, MIX.boom, 1);
    hit('first', at, level, rate);
    hit('second', at + HEARTBEAT_SECOND_MS / 1000, level * MIX.second, rate);
  }
  const rollFrom = start + (end - start) * ROLL_FROM;
  for (let i = 0; ; i++) {
    // A drummer's hands: never quite even.
    const at = rollFrom + (i + 0.22 * Math.sin(i * 12.9898)) / ROLL_HZ;
    if (at >= stop - 0.03) break;
    const grown = Math.max(0, (at - rollFrom) / (stop - rollFrom));
    const level = (0.06 + 0.94 * grown ** 1.6) * (0.86 + 0.14 * Math.sin(i * 78.233));
    hit('felt', at, MIX.roll * level, 1 + 0.1 * grown);
    hit('brush', at, MIX.brush * level * grown, 1 + 0.1 * grown);
  }

  const bed = ctx.createGain();
  bed.connect(out);
  bed.gain.setValueAtTime(1, start);
  bed.gain.setValueAtTime(1, stop - 0.02);
  bed.gain.linearRampToValueAtTime(0, stop);
  const swell = (upSec: number, fromDb: number, toDb: number) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(EPS, start);
    gain.gain.exponentialRampToValueAtTime(gainOf(fromDb), start + upSec);
    gain.gain.exponentialRampToValueAtTime(gainOf(toDb), stop);
    return gain;
  };
  const filter = (type: BiquadFilterType, q: number, fromHz: number, toHz: number) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.Q.value = q;
    node.frequency.setValueAtTime(fromHz, start);
    node.frequency.exponentialRampToValueAtTime(toHz, stop);
    quietFilter(node, end + FILTER_RING_SEC);
    return node;
  };
  const saw = (ratio: number, detune: number, into: AudioNode, level = 1) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(ROOT_HZ * ratio, start);
    osc.frequency.exponentialRampToValueAtTime(ROOT_HZ * ratio * CLIMB, stop);
    const gain = ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain).connect(into);
    run(osc, from, end, () => gain.disconnect());
  };

  // The drone gives way to each heartbeat and comes back.
  const low = filter('lowpass', 1.1, 160, 1600);
  const breath = ctx.createGain();
  breath.gain.setValueAtTime(1, start);
  for (const heartbeat of heartbeats) {
    breath.gain.setTargetAtTime(0.45, start + heartbeat, 0.012);
    breath.gain.setTargetAtTime(1, start + heartbeat + 0.09, 0.11);
  }
  for (const [ratio, detune] of DRONE) saw(ratio, detune, low);
  low.connect(swell(Math.min(0.5, (end - start) / 3), MIX.droneDb - 9, MIX.droneDb)).connect(breath).connect(bed);

  // The chord trembles like strings, faster and faster.
  const high = filter('lowpass', 1, 900, 4200);
  const tremble = ctx.createGain();
  tremble.gain.value = 0.6;
  const lfo = ctx.createOscillator();
  lfo.frequency.setValueAtTime(8, start);
  lfo.frequency.linearRampToValueAtTime(15, stop);
  const depth = ctx.createGain();
  depth.gain.value = 0.4;
  lfo.connect(depth).connect(tremble.gain);
  run(lfo, from, end, () => depth.disconnect());
  for (const ratio of CHORD) for (const detune of [-9, 9]) saw(ratio, detune, high, 0.21);
  high.connect(swell(0.4, MIX.chordDb - 7, MIX.chordDb)).connect(tremble).connect(bed);

  const air = ctx.createBufferSource();
  air.buffer = noiseBuffer(ctx);
  air.loop = true;
  const wind = filter('bandpass', 0.8, 500, 5200);
  air.connect(wind).connect(swell((end - start) * 0.4, MIX.airDb - 22, MIX.airDb)).connect(bed);
  run(air, from, end);

  return {
    stop(at) {
      for (const source of sources) {
        try {
          source.stop(at);
        } catch {}
      }
    },
  };
}
