// "What could it be?": the gold window jumps between three covers and every jump plays that record, cut on the beat,
// over the drums of the song that will land.
// The cuts get shorter and faster until the presenter lets go; then a last race, a beat of nothing, and the song that lands.
import type { AudioGraph } from '../../engine/src/audio/graph.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import { readFrames } from '../../engine/src/frames.ts';
import { Kit } from './kit.ts';
import { Beats, db, grooveBar, level, type Parts } from './song.ts';

/** One jump of the window. Times on the clock; `beats` of the clock's. */
export interface Cut { who: number; at: number; end: number; beats: number; bpm: number; lap: 'first' | 'hold' | 'run' }
export interface Tease { opens: number; cuts: Cut[]; gap: number; lands: number; bpmFrom: number; bpmTo: number }

const CUT_FADE = 0.004;
const LAST_FADE = 0.07;
const LAND_DB = 2.5;
/** A first look at a song lasts as many beats (a power of two) as fit in this. */
const LOOK_SEC = 3;
/** The room holds its breath for about this long. */
const BREATH_SEC = 1.3;
/** The tempo climbs this much with every lap, and to this over the last race (of the landing song's own). */
const START = 0.96;
const PER_LAP = 0.015;
const TOP = 1.1;

/** Beats of the song in one of the clock's: a song at half or double the tempo keeps its own. */
const fold = (song: number, clock: number) => [0.5, 1, 2].reduce((a, b) => (Math.abs(Math.log((clock * a) / song)) <= Math.abs(Math.log((clock * b) / song)) ? a : b));

/**
 * `three`: the songs as they stand on the screen; `lands`: which one lands.
 * the hook. All of it is known at the press but the end: a cut is only scheduled when it's next.
 */
export function planTease({ three, lands, start, release }: { three: readonly Beats[]; lands: number; start: number; release: number }): Tease {
  const own = three[lands].bpm;
  const cuts: Cut[] = [];
  let t = start;
  let lap = 0;
  const bpmNow = () => own * Math.min(TOP - 0.03, START + PER_LAP * lap);
  const add = (who: number, beats: number, bpm: number, kind: Cut['lap']) => {
    const end = t + (beats * 60) / bpm;
    cuts.push({ who, at: t, end, beats, bpm, lap: kind });
    t = end;
  };
  let look = 4;
  while ((look * 2 * 60) / bpmNow() <= LOOK_SEC) look *= 2;
  // The window's way round: never the landing song first, nor last.
  const others = [0, 1, 2].filter((k) => k !== lands);
  const round = [others[0], lands, others[1]];
  // ---- While they hold.
  // A look at the three, then shorter ones, never down to a beat: that is for when they let go.
  const laps = [look, 2];
  hold: for (let n = 0; ; n++) {
    const beats = laps[n] ?? 2;
    lap = n;
    for (const who of round) {
      if (t >= release - 0.05) break hold;
      add(who, beats, bpmNow(), n === 0 ? 'first' : 'hold');
      const cut = cuts.at(-1)!;
      // Let go in the middle of a long look: it ends on its next bar.
      const barSec = (4 * 60) / cut.bpm;
      if (beats > 4 && release < cut.end - barSec) {
        cut.beats = Math.max(4, Math.ceil((release - cut.at) / barSec) * 4);
        t = cut.end = cut.at + (cut.beats * 60) / cut.bpm;
      }
    }
  }
  // ---- They let go: one last race, twice as fast every time, and one look long enough to be heard before the silence.
  const base = own * Math.min(TOP - 0.03, START + PER_LAP * lap);
  const race = 60 / base > 0.42 ? [1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1] : [2, 2, 2, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1];
  // Backwards from a last look at a song that isn't it, round the three, and never the one that is playing again.
  const ways = others.flatMap((end) => [1, 2].map((step) => race.map((_, i) => (end + step * (race.length - 1 - i)) % 3)));
  const order = ways.find((w) => w[0] !== cuts.at(-1)?.who)!;
  race.forEach((beats, i) => add(order[i], beats, base + (own * TOP - base) * (i / (race.length - 1)), 'run'));
  const gap = t;
  const beat = 60 / (own * TOP);
  return { opens: start, cuts, gap, lands: gap + beat * Math.round(BREATH_SEC / beat), bpmFrom: Math.round(own * START), bpmTo: Math.round(own * TOP) };
}

/** How loud the song is from `from` to `to` seconds, in dB. */
function loudness(buffer: AudioBuffer, from: number, to: number): number {
  const sr = buffer.sampleRate;
  const { channels } = readFrames(buffer, Math.max(0, Math.round(from * sr)), Math.round(to * sr));
  let sum = 0;
  let n = 0;
  // Its mids and highs: a step from one sample to the next is a gentle high-pass, near what an ear weighs.
  for (const c of channels) for (let i = 1; i < c.length; i++) { sum += (c[i] - 0.9 * c[i - 1]) ** 2; n++; }
  return 10 * Math.log10(sum / Math.max(1, n) + 1e-12);
}
/** A singer's way in is only worth playing if the band is there too: alone, it's a hole between two records. */
const PICKUP_FLOOR_DB = -8;
export const pickupHeard = (song: Beats, pickup: number, buffer: AudioBuffer) =>
  pickup > 0 && loudness(buffer, song.at(0) - pickup, song.at(0)) > loudness(buffer, song.at(0), song.at(4)) + PICKUP_FLOOR_DB ? pickup : 0;

/** The tease on the graph. `parts`: the three songs and their split tracks. */
export function playTease(graph: AudioGraph, plan: Tease, three: readonly Beats[], lands: number, pickup: readonly number[], parts: readonly Parts[]): void {
  const buffers = parts.map((p) => p.mix);
  const { ctx } = graph;
  const kit = new Kit(ctx, graph.musicBus);
  const run = plan.cuts.filter((c) => c.lap === 'run');
  const raceAt = run[0].at;
  // Over the race their low end leaves, to come back with the landing.
  const wheel = ctx.createGain();
  const lift = ctx.createBiquadFilter();
  lift.type = 'highpass';
  lift.Q.value = 0.6;
  lift.frequency.setValueAtTime(30, plan.opens);
  lift.frequency.setValueAtTime(30, raceAt);
  lift.frequency.exponentialRampToValueAtTime(240, plan.gap);
  wheel.connect(lift).connect(graph.musicBus);

  // The three as loud as each other, by what is heard of them.
  const heard = three.map((song, i) => trimDbFor(song.song.analysis, song.song.hook) + level(buffers[i], song.at(0), song.at(4) - song.at(0), 'body'));
  const middle = [...heard].sort((a, b) => a - b)[1];
  const even = heard.map((x) => Math.min(4, Math.max(-6, middle - x)));
  plan.cuts.forEach((cut, i) => {
    const song = three[cut.who];
    const per = fold(song.bpm, cut.bpm);
    const from = song.at(0);
    const to = song.at(cut.beats * per);
    const rate = (to - from) / (cut.end - cut.at);
    // On a long look the singer's way in comes too, over the end of the one before.
    const way = (c: Cut | undefined) => (c && c.beats >= 4 && c.at > plan.opens + 0.01 ? pickup[c.who] : 0);
    const next = plan.cuts[i + 1];
    const start = cut.at - way(cut);
    const end = cut.end - (next && next.at - cut.end < 0.01 ? way(next) : 0);
    // A bite is a word: a short cut starts where the singer does, on the beat. A longer one, on the hook's downbeat.
    const { drums, fromSec, scale, lines } = parts[cut.who];
    const word = cut.beats <= 1 ? (lines.find(([x]) => Math.abs(x - from) < 0.45 * (song.at(1) - song.at(0)))?.[0] ?? from) - 0.02 : from;
    const offset = Math.max(0, (cut.beats <= 1 ? word : from) - way(cut) * rate);
    const fade = next ? CUT_FADE : LAST_FADE;
    const gain = db(trimDbFor(song.song.analysis, song.song.hook) + even[cut.who]);
    // The record less its own drums: every record dances to the same ones.
    for (const [buffer, at, loud] of [[buffers[cut.who], offset, gain], [drums, offset - fromSec, -gain * scale]] as const) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      const level = ctx.createGain();
      level.gain.setValueAtTime(0, start);
      level.gain.linearRampToValueAtTime(loud, start + CUT_FADE);
      level.gain.setValueAtTime(loud, end - fade);
      level.gain.linearRampToValueAtTime(0, end);
      source.connect(level).connect(wheel);
      source.start(start, at);
      source.stop(end + 0.01);
    }
    // The wheel's peg, under every jump.
    kit.play('tick', cut.at, 0.14);
  });
  // One floor under all the cuts: the drums of the song that lands. The voices change, the beat doesn't, and it stops with
  // everything.
  const winner = three[lands];
  const caught = grooveBar(winner, parts[lands]);
  const door = ctx.createBiquadFilter();
  door.type = 'lowshelf';
  door.frequency.value = 120;
  door.gain.value = 2;
  const floor = ctx.createGain();
  const drums = db(trimDbFor(winner.song.analysis, winner.song.hook)) * parts[lands].scale;
  floor.gain.setValueAtTime(drums * 1.2, plan.opens);
  floor.gain.setValueAtTime(drums * 1.2, raceAt);
  floor.gain.linearRampToValueAtTime(drums * 1.6, plan.gap);
  door.connect(floor).connect(graph.musicBus);
  let beatNow = 0;
  for (const cut of plan.cuts) {
    // On from where the last cut left the bar, a bar at a time.
    for (let done = 0; done < cut.beats - 1e-6;) {
      const in_ = beatNow % winner.bar;
      const n = Math.min(cut.beats - done, winner.bar - in_);
      const [a, b] = [done, done + n].map((k) => cut.at + (k * 60) / cut.bpm);
      const source = ctx.createBufferSource();
      source.buffer = parts[lands].drums;
      const [x, y] = [winner.at(caught + in_), winner.at(caught + in_ + n)];
      source.playbackRate.value = (y - x) / (b - a);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(1, a + CUT_FADE);
      g.gain.setValueAtTime(1, b - CUT_FADE);
      g.gain.linearRampToValueAtTime(0, b);
      source.connect(g).connect(door);
      source.start(a, x - parts[lands].fromSec);
      source.stop(b + 0.01);
      done += n;
      beatNow += n;
    }
  }

  // ---- The song.
  const song = winner;
  const lead = pickup[lands];
  const deck = new Deck(graph, { songId: song.song.id, buffer: buffers[lands], analysis: song.song.analysis, trimDb: trimDbFor(song.song.analysis, song.song.hook) });
  deck.fader.gain.setValueAtTime(0, plan.lands - lead - 0.001);
  // It comes in bigger than it was on the wheel, and settles.
  const beat = song.at(1) - song.at(0);
  deck.fader.gain.linearRampToValueAtTime(db(LAND_DB), plan.lands - lead + CUT_FADE);
  deck.fader.gain.setValueAtTime(db(LAND_DB), plan.lands + 8 * beat);
  deck.fader.gain.linearRampToValueAtTime(1, plan.lands + 16 * beat);
  deck.start(plan.lands - lead - 0.001, song.at(0) - lead - 0.001);
  kit.play('impact', plan.lands, 0.45);
  kit.play('crash', plan.lands, 0.22);
}
