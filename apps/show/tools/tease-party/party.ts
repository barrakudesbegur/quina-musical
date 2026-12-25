// Party: the song that's playing, remade out of itself for as long as they like. It drops on its own chorus, faster and with
// its own drums made bigger; now and then its drums go and its voice comes forward, its groove is caught in a loop
// that halves and climbs, and it drops again, bigger, further on in the song. Everything heard is the song's (its split
// tracks round the hook, as the show keeps them for the transitions). Nothing is laid on top.
import type { AudioGraph } from '../../engine/src/audio/graph.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import { Beats, db, grooveBar, level, type Parts } from './song.ts';

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** How much faster: slow songs gain most. */
export const speedFor = (bpm: number) => clamp(1.09 - (bpm - 85) * 0.0006, 1.05, 1.09);
/** Bars of the chorus between one drop and the next, the last two of them the break. */
const PHRASE = 8;
const BREAK = 2;

type Part = 'mix' | 'drums' | 'bass' | 'vocals';
export type What = 'press' | 'groove' | 'drop' | 'voice' | 'back';
export interface Moment { at: number; what: What }
export interface Party { rate: number; drop: number; back: number; bpmFrom: number; bpmTo: number; kicksAdded: number; moments: Moment[] }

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
  big.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 1.6) / 1.6);
  const weight = ctx.createBiquadFilter();
  weight.type = 'lowshelf';
  weight.frequency.value = 95;
  weight.gain.value = 1.5;
  const shine = ctx.createBiquadFilter();
  shine.type = 'highshelf';
  shine.frequency.value = 5500;
  shine.gain.value = 3;
  big.connect(weight).connect(shine).connect(out);
  const door = ctx.createBiquadFilter();
  door.type = 'lowpass';
  door.Q.value = 0.9;
  door.connect(out);
  /** The song with no drums and no low end, its voice forward: the break. */
  const light = ctx.createBiquadFilter();
  light.type = 'highpass';
  light.Q.value = 0.6;
  light.connect(out);
  const room = ctx.createGain();
  room.gain.value = 0.16;
  room.connect(graph.reverb.input);
  // The drums end up this much under the whole song, whatever the record's own mix.
  const drumsDb = level(parts.drums, inStem(hook), chorusSec) + 20 * Math.log10(parts.scale);
  const more = clamp(db(level(parts.mix, hook, chorusSec) - 3 - drumsDb), 1.6, 3.4) - 1;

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
    g.gain.value = 0.35;
    g.connect(out);
    g.connect(room);
    play('vocals', from, a, b, speed, 1, g, 0.03);
  };
  /** Somebody is in the middle of a line at beat `k`. */
  const midLine = (k: number) => { const t = song.at(k); return parts.lines.some(([x, y]) => x < t - 0.2 && y > t + 0.25); };
  /** Where the line that runs into the hook starts, if it's less than a bar before. */
  const line = parts.lines.find(([x, y]) => x < hook - 0.08 && y > hook + 0.2 && x > song.at(-bar) - 0.1);
  const leadIn = line ? Math.max(song.beatAt(line[0]) - 0.08, -bar) : 0;
  const caught = grooveBar(song, parts);
  /**
   * From `a` to the drop at `to`: the song without its low end, which comes back with the drop, and on the last bar (from
   * `catches` on the clock) the chorus's groove (its drums and bass) caught in a loop that climbs: two beats, one, a half,
   * a half. `from`: the beat the song is at; it is heard until `ends`.
   */
  const climb = (from: number, a: number, catches: number, to: number, speed: number, ends = to) => {
    // The whole song less its own drums: the band stays, natural, and nothing beats until the groove is caught.
    play('mix', from, a, ends, speed, 0.95, light, 0.02);
    play('drums', from, a, ends, speed, -0.95, light, 0.02);
    light.frequency.setValueAtTime(170, a - 0.01);
    light.frequency.setValueAtTime(170, catches);
    light.frequency.exponentialRampToValueAtTime(420, to - 0.01);
    const loops = bar === 4 ? [2, 1, 0.5, 0.5] : [bar];
    door.frequency.setValueAtTime(500, catches);
    door.frequency.exponentialRampToValueAtTime(14000, to - 0.02);
    let t = catches;
    let done = 0;
    for (const n of loops) {
      const b = catches + ((to - catches) * (done + n)) / bar;
      const own = (song.at(caught + n) - song.at(caught)) / (b - t);
      const loud = db(-7 * (1 - done / bar));
      play('drums', caught, t, b, own, 1.2 * loud, door);
      if (done < bar / 2) play('bass', caught, t, b, own, 0.7 * loud, door);
      done += n;
      t = b;
    }
  };

  // ---- Its own kick, on the beats of the chorus where it doesn't play one: the best one it has, again.
  const beats = Array.from({ length: PHRASE * bar }, (_, k) => k);
  const hits = beats.map((k) => level(parts.drums, inStem(song.at(k)) - 0.005, 0.12, 'low'));
  const clean = beats.map((k) => hits[k] - 0.6 * level(parts.drums, inStem(song.at(k)) - 0.005, 0.12));
  const top = Math.max(...hits);
  const best = beats.filter((k) => hits[k] > top - 4).reduce((b, k) => (clean[k] > clean[b] ? k : b));
  const missing = beats.filter((k) => hits[k] < hits[best] - 7);
  const thud = ctx.createBiquadFilter();
  thud.type = 'lowpass';
  thud.frequency.value = 900;
  thud.connect(big);

  // ---- In: two bars with no drums, its voice in front, its groove climbing, and the chorus. It drops where a phrase and a
  // sung line have ended, if they do within a few bars, so that nobody is cut in the middle of a word.
  const before = (k: number) => start + (song.at(k) - song.at(beat));
  const lead = BREAK * bar;
  let first = Math.ceil(beat / bar) * bar;
  while (before(first) < press + 0.05) first += bar;
  const wait = (n: number) => {
    const k = first + n * bar + lead;
    return (midLine(k) ? 3 : 0) + (k % (4 * bar) ? 1.5 : 0) + (k % (2 * bar) ? 1 : 0) + 0.4 * n;
  };
  first += bar * [0, 1, 2, 3, 4].reduce((b, n) => (wait(n) < wait(b) ? n : b));
  const a = before(first);
  play('mix', beat, start, a, 1, 1, out);
  const slow = (1 + rate) / 2;
  let drop = a + (song.at(first + lead) - song.at(first)) / slow;
  /** Back to the hook at `to`: what is sung from beat `k0` gives way to the line that runs into it, or stops where another line starts. */
  const rewind = (k0: number, k1: number, t: number, to: number, speed: number) => {
    const next = parts.lines.find(([x]) => x > song.at(k1 - 2.5) && x < song.at(k1) - 0.03);
    const turn = Math.min(to + (song.at(leadIn) - hook) / rate, next ? t + (next[0] - 0.05 - song.at(k0)) / speed : to);
    voice(k0, t, turn, speed);
    if (leadIn < 0) voice(leadIn, to + (song.at(leadIn) - hook) / rate, to, rate);
    return turn;
  };
  climb(first, a, a + (song.at(first + bar) - song.at(first)) / slow, drop, slow, rewind(first, first + lead, a, drop, slow));
  moments.push({ at: a, what: 'groove' });

  // ---- The party: six bars whole and two of break, on through the song, and back to the hook when the chorus is over.
  const firstDrop = drop;
  const phrase = PHRASE * bar;
  const loudOf = (from: number) => level(parts.mix, song.at(from), song.at(from + phrase) - song.at(from));
  const goesOn = inStem(song.at(2 * phrase)) < parts.drums.duration - 1 && loudOf(phrase) > loudOf(0) - 1.5;
  let back = 0;
  let after = 0;
  let from = 0;
  for (let n = 0; !back; n++) {
    const base = drop;
    const at = (k: number) => base + (song.at(from + k) - song.at(from)) / rate;
    moments.push({ at: drop, what: 'drop' });
    const next = goesOn && from === 0 ? phrase : 0;
    // The break is the first thing they hear and then every other phrase: in between it runs on, a bar's climb if it goes back.
    const rest = n % 2 ? BREAK : next ? 0 : 1;
    // Let go: on a bar where nobody is in the middle of a line, soon, it is the record again.
    let last = PHRASE - rest;
    const free = Array.from({ length: last }, (_, b) => b + 1).filter((b) => at(b * bar) >= release);
    if (free.length) last = free.slice(0, 4).find((b) => !midLine(from + b * bar)) ?? free[0];
    const whole = last * bar;
    // Every drop is a little bigger than the last, up to the third.
    const size = more * (1 + 0.15 * Math.min(2, n));
    play('mix', from, drop, at(whole), rate, 1, out);
    play('drums', from, drop, at(whole), rate, size, big);
    play('bass', from, drop, at(whole), rate, 0.35, out);
    for (const k of missing) if (k < whole) play('drums', best, at(k) - 0.004, at(k + 0.45), rate, 0.9 * size, thud, 0.03);
    if (free.length) { after = from + whole; back = at(whole); break; }
    drop = at(phrase);
    if (!rest) { from = next; continue; }
    moments.push({ at: at(whole), what: rest === BREAK ? 'voice' : 'groove' });
    let ends = drop;
    if (next) voice(from + whole, at(whole), drop, rate);
    else ends = rewind(from + whole, from + phrase, at(whole), drop, rate);
    climb(from + whole, at(whole), at(whole + (rest - 1) * bar), drop, rate, ends);
    from = next;
    if (release <= drop) { after = from; back = drop; }
  }
  play('mix', after, back, end, 1, 1, out);
  moments.push({ at: back, what: 'back' });
  return { rate, drop: firstDrop, back, bpmFrom: Math.round(song.bpm), bpmTo: Math.round(song.bpm * rate), kicksAdded: missing.length / beats.length, moments };
}
