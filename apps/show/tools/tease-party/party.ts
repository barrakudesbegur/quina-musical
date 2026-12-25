// Party: the song that's playing, remade out of itself for as long as they like. Its own chorus is every drop, faster and
// with its own drums made bigger; its own voice is alone in the breaks; its own groove, caught in a loop that halves and
// opens, climbs back to the chorus. Everything heard is the song's (its split tracks round the hook, as the show keeps
// them for the transitions). Nothing is laid on top.
import type { AudioGraph } from '../../engine/src/audio/graph.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import { readFrames } from '../../engine/src/frames.ts';
import { Beats, db } from './song.ts';

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** How much faster: slow songs gain most. */
export const speedFor = (bpm: number) => clamp(1.09 - (bpm - 85) * 0.0006, 1.05, 1.09);
/** Bars of the chorus between one drop and the next, the last two of them the break. */
const PHRASE = 8;
const BREAK = 2;

export type Part = 'mix' | 'drums' | 'bass' | 'vocals';
export interface Parts {
  mix: AudioBuffer;
  /** The song's split tracks from `fromSec` of it, and the gain that brings them back to its level. */
  drums: AudioBuffer;
  bass: AudioBuffer;
  vocals: AudioBuffer;
  fromSec: number;
  scale: number;
  /** Its sung lines, [start, end] in its seconds. */
  lines: readonly (readonly [number, number])[];
}
export type What = 'press' | 'groove' | 'drop' | 'voice' | 'back';
export interface Moment { at: number; what: What }
export interface Party { rate: number; drop: number; back: number; bpmFrom: number; bpmTo: number; kicksAdded: number; moments: Moment[] }

/** Energy (dB) of `sec` seconds of the song from `from`; `low`: only what a kick has (under about 120 Hz). */
function level(buffer: AudioBuffer, from: number, sec: number, low = false): number {
  const sr = buffer.sampleRate;
  const a = Math.max(0, Math.round(from * sr));
  const { channels } = readFrames(buffer, a, Math.min(buffer.length, a + Math.round(sec * sr)));
  const k = 1 - Math.exp((-2 * Math.PI * 120) / sr);
  let sum = 0;
  let n = 0;
  for (const c of channels) {
    let y = 0;
    let z = 0;
    for (const x of c) { y += k * (x - y); z += k * (y - z); sum += (low ? z : x) ** 2; n++; }
  }
  return 10 * Math.log10(sum / Math.max(1, n) + 1e-12);
}

/** Plays all of it: the song from beat `beat` at `start`, the party between `press` and `release` (clock seconds), and after. */
export function playParty(graph: AudioGraph, song: Beats, parts: Parts, { start, beat, press, release, end }: { start: number; beat: number; press: number; release: number; end: number }): Party {
  const { ctx } = graph;
  const { bar } = song;
  const rate = speedFor(song.bpm);
  const moments: Moment[] = [{ at: press, what: 'press' }];
  const trim = db(trimDbFor(song.song.analysis, song.song.hook));
  const hook = song.at(0);
  const chorusSec = song.at(PHRASE * bar) - hook;
  const inStem = (sec: number) => sec - parts.fromSec;

  // ---- The desk: the whole song; its own drums again, driven (they thicken and don't jump out); the groove's filter.
  const out = ctx.createGain();
  out.gain.value = trim;
  out.connect(graph.musicBus);
  const big = ctx.createWaveShaper();
  big.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 2.2) / 2.2);
  const weight = ctx.createBiquadFilter();
  weight.type = 'lowshelf';
  weight.frequency.value = 95;
  weight.gain.value = 3;
  big.connect(weight).connect(out);
  const door = ctx.createBiquadFilter();
  door.type = 'lowpass';
  door.Q.value = 0.9;
  door.connect(out);
  const room = ctx.createGain();
  room.gain.value = 0.16;
  room.connect(graph.reverb.input);
  // The drums end up this much under the whole song, whatever the record's own mix.
  const drumsDb = level(parts.drums, inStem(hook), chorusSec) + 20 * Math.log10(parts.scale);
  const more = clamp(db(level(parts.mix, hook, chorusSec) - 4 - drumsDb), 1.5, 3.2) - 1;

  /** `part` of the song from beat `from`, on the clock from `a` to `b`. */
  const play = (part: Part, from: number, a: number, b: number, speed: number, gain: number, to: AudioNode, fade = 0.005) => {
    const buffer = parts[part];
    const offset = part === 'mix' ? song.at(from) : inStem(song.at(from));
    if (b - a < 0.01 || offset < 0) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    const g = ctx.createGain();
    const loud = gain * (part === 'mix' ? 1 : parts.scale);
    g.gain.setValueAtTime(0, a);
    g.gain.linearRampToValueAtTime(loud, a + 0.004);
    g.gain.setValueAtTime(loud, b);
    g.gain.linearRampToValueAtTime(0, b + fade);
    source.connect(g).connect(to);
    source.start(a, offset);
    source.stop(b + fade + 0.01);
  };
  /** The voice alone, in a room. */
  const voice = (from: number, a: number, b: number, speed: number) => {
    const g = ctx.createGain();
    g.gain.value = 1.15;
    g.connect(out);
    g.connect(room);
    play('vocals', from, a, b, speed, 1, g, 0.03);
  };
  const sung = (from: number, to: number) => {
    const [a, b] = [song.at(from), song.at(to)];
    return parts.lines.reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0) / (b - a);
  };
  /**
   * The chorus's own groove (its drums and bass), caught: `loops` beats long each, from under a filter that opens. It
   * ends on `at`, the drop, and stays at the speed its beats fall at.
   */
  const climb = (a: number, at: number, loops: readonly number[], quiet: number) => {
    const total = loops.reduce((x, y) => x + y, 0);
    let t = a;
    door.frequency.setValueAtTime(260, a);
    door.frequency.exponentialRampToValueAtTime(1400, a + (at - a) * 0.5);
    door.frequency.exponentialRampToValueAtTime(16000, at - 0.02);
    let done = 0;
    for (const n of loops) {
      const b = a + ((at - a) * (done + n)) / total;
      const speed = (song.at(n) - song.at(0)) / (b - t);
      const loud = db(quiet * (1 - done / total));
      play('drums', 0, t, b, speed, 1.35 * loud, door);
      play('bass', 0, t, b, speed, 1.1 * loud, door);
      done += n;
      t = b;
    }
  };

  // ---- Its own kick, on the beats of the chorus where it doesn't play one: the best one it has, again.
  const beats = Array.from({ length: (PHRASE - BREAK) * bar }, (_, k) => k);
  const hits = beats.map((k) => level(parts.drums, inStem(song.at(k)) - 0.005, 0.12, true));
  const clean = beats.map((k) => hits[k] - 0.6 * level(parts.drums, inStem(song.at(k)) - 0.005, 0.12));
  const top = Math.max(...hits);
  const best = beats.filter((k) => hits[k] > top - 4).reduce((b, k) => (clean[k] > clean[b] ? k : b));
  const missing = beats.filter((k) => hits[k] < hits[best] - 7);
  const thud = ctx.createBiquadFilter();
  thud.type = 'lowpass';
  thud.frequency.value = 900;
  thud.connect(big);

  // ---- In: on the next bar, two bars of its groove climbing. Its singer finishes the bar they're in, and leads into the hook.
  const before = (k: number) => start + (song.at(k) - song.at(beat));
  let first = Math.ceil(beat / bar) * bar;
  while (before(first) < press + 0.05) first += bar;
  const a = before(first);
  play('mix', beat, start, a, 1, 1, out);
  const barSec = bar * (60 / song.bpm) * (2 / (1 + rate));
  let drop = a + 2 * barSec;
  voice(first, a, a + barSec, (song.at(first + bar) - song.at(first)) / barSec);
  climb(a, drop, bar === 4 ? [4, 2, 1, 0.5, 0.5] : [bar, bar], -7);
  // The line that runs into the hook, from its first word.
  const line = parts.lines.find(([x, y]) => x < hook - 0.1 && y > hook - 0.4 && x > song.at(-bar) - 0.1);
  if (line) {
    const from = Math.max(song.beatAt(line[0]) - 0.1, -bar);
    voice(from, drop + (song.at(from) - hook) / rate, drop, rate);
  }
  moments.push({ at: a, what: 'groove' });

  // ---- The party: the chorus from its hook, six bars whole and two of break, again and again.
  const firstDrop = drop;
  let back = 0;
  let after = 0;
  while (!back) {
    const base = drop;
    const at = (k: number) => base + (song.at(k) - hook) / rate;
    moments.push({ at: drop, what: 'drop' });
    // Let go: from the next bar its voice alone, for a bar, and then the song as it was.
    let last = PHRASE - BREAK;
    for (let b = 1; b < PHRASE - BREAK; b++) if (at(b * bar) >= release) { last = b; break; }
    const leaves = at(last * bar) >= release;
    const whole = last * bar;
    play('mix', 0, drop, at(whole), rate, 1, out);
    play('drums', 0, drop, at(whole), rate, more, big);
    play('bass', 0, drop, at(whole), rate, 0.25, out);
    for (const k of missing) if (k < whole) play('drums', best, at(k) - 0.004, at(k + 0.45), rate, 0.9 * more, thud, 0.03);
    if (leaves) {
      const sings = sung(whole, whole + bar) > 0.3;
      moments.push({ at: at(whole), what: sings ? 'voice' : 'groove' });
      if (sings) voice(whole, at(whole), at(whole + bar), rate);
      else climb(at(whole), at(whole + bar), bar === 4 ? [2, 1, 0.5, 0.5] : [bar], -7);
      after = whole + bar;
      back = at(after);
      break;
    }
    // The break: the voice on its own, then the groove climbing under it back to the hook.
    const [v, g, z] = [whole, whole + bar, whole + 2 * bar];
    const sings = sung(v, z) > 0.3;
    if (sings) {
      moments.push({ at: at(v), what: 'voice' });
      voice(v, at(v), at(z), rate);
      climb(at(g), at(z), bar === 4 ? [2, 1, 0.5, 0.5] : [bar], -8);
    } else climb(at(v), at(z), bar === 4 ? [4, 2, 1, 0.5, 0.5] : [bar, bar], -7);
    moments.push({ at: sings ? at(g) : at(v), what: 'groove' });
    drop = at(z);
    if (release <= drop) back = drop; // it lands on the chorus once more, as the record has it
  }
  play('mix', after, back, end, 1, 1, out);
  moments.push({ at: back, what: 'back' });
  return { rate, drop: firstDrop, back, bpmFrom: Math.round(song.bpm), bpmTo: Math.round(song.bpm * rate), kicksAdded: missing.length / beats.length, moments };
}
