// The Shuffle's sound (packages/ui/ANIMATIONS.md `shuffle`), synthesized and timed from the very numbers its picture is
// drawn with (packages/rules/shuffle-motion.ts): a breath of air with a few cards in it as the covers rise, soft
// flicks that follow the wave across the wall, a hum as it trembles, the plug's pop, a whoosh that goes round with the drain (louder, brighter and faster as it pulls), a clack as the ring locks,
// then the drum's own ticks as its last cards pass. Over the intro's music, on the DJ effects' slider; the ticks on the
// drum's.
import { QUICK_RATE, SHUFFLE_MOTION as M, shufflePositionAt, shuffleSpeedAt, shuffleTicks } from '../../../../../../packages/rules/shuffle-motion.ts';
import type { AudioGraph } from '../graph.ts';
import { FILTER_RING_SEC, quietFilter } from '../quiet-filter.ts';
import { drumTick, noiseBuffer, noiseHit, tone } from './clicks.ts';

const db = (v: number): number => 10 ** (v / 20);
/** The whoosh, drawn as curves this many points a second. */
const POINTS_PER_SEC = 80;
const LOOK = Object.freeze({
  /** All but the ticks, as loud as the transitions' samples (graph.ts fxBus). */
  outDb: -2,
  /** The rise: a swoosh of the same air, up this high, at this level, and this many cards in it, soft and in the paper's
   * low mids (louder, higher or denser they rattle like static). */
  riseHz: 1300,
  riseDb: -3,
  riffle: 11,
  riffleDb: -10,
  /** The wave: this many cards flicked one by one, from one side to the other (a card's snap, never dense). */
  flicks: 13,
  flickDb: -9,
  /** The wall about to go: a hum from this pitch, coming up as the wave leaves and trembling with it, and the plug's pop. */
  humHz: 104,
  humDb: -5,
  popDb: -4,
  /** The wall's tremble (apps/stage model/vortex.ts). */
  trembleHz: 11,
  /** The whoosh is air through a pipe, never a hiss: soft (low-passed) noise in a hollow band, its centre from still to the
   * fastest, over a deeper one (`deep` times lower, `deepDb` against it). Its level at the fastest, how deep its gusts
   * are, how far each opens the band and how many a turn (the water going round), and how far they swing from side to
   * side. */
  fromHz: 170,
  toHz: 1050,
  q: 2.2,
  softHz: 2600,
  deep: 3.2,
  deepDb: 3,
  peakDb: 0,
  gust: 0.6,
  gustOpens: 0.45,
  gusts: 2,
  pan: 0.6,
  /** It is sucked in just before the clack. */
  suckSec: 0.09,
  clackDb: 0,
  /** The drum's ticks after it, under it. */
  tickLevel: 0.35,
  /** The drum that is simply there (no show): its clack, softer. */
  quickClackDb: -7,
});
/** A drum turn in cards (apps/stage model/drum-look.ts: 22° a card). */
const CARDS_A_TURN = 360 / 22;

/** The whoosh at `t`: 0 still, 1 at its fastest. */
const force = (t: number): number => (shuffleSpeedAt(t) / M.coreSpeed) ** 0.8;
/** How many turns it has made at `t`. */
const turnsAt = (t: number): number => shufflePositionAt(t) / CARDS_A_TURN;

/** The whoosh's level, band and side at `t` seconds into the Shuffle (tests read it). */
export function whooshAt(t: number): { gain: number; hz: number; pan: number } {
  if (t < M.pullSec) {
    const u = Math.min(1, Math.max(0, t / (M.upSec + 0.05))) ** 0.7;
    return { gain: db(LOOK.riseDb) * Math.sin(Math.PI * u) ** 2, hz: LOOK.fromHz * (LOOK.riseHz / LOOK.fromHz) ** u, pan: 0 };
  }
  if (t >= M.lockSec) return { gain: 0, hz: LOOK.fromHz, pan: 0 };
  const f = force(t);
  const away = 0.5 - 0.5 * Math.cos(2 * Math.PI * turnsAt(t) * LOOK.gusts);
  const suck = Math.min(1, (M.lockSec - t) / LOOK.suckSec);
  return { gain: db(LOOK.peakDb) * f * (1 - LOOK.gust * f * away) * suck, hz: LOOK.fromHz * (LOOK.toHz / LOOK.fromHz) ** f * (1 - LOOK.gustOpens * f * away), pan: LOOK.pan * f * Math.sin(2 * Math.PI * turnsAt(t)) };
}

/** Schedule the whole sound from `at` (the Shuffle's start) into `fx`, its ticks into `ticks`. */
export function shuffleSound(ctx: BaseAudioContext, fx: AudioNode, ticks: AudioNode, at: number): void {
  // ① The covers rise (whooshAt has their swoosh): a few cards flick past.
  for (let i = 0; i < LOOK.riffle; i++) {
    const u = i / (LOOK.riffle - 1);
    const time = at + 0.02 + (M.upSec - 0.08) * u ** 0.75;
    const peak = db(LOOK.riffleDb) * (0.5 + 0.5 * Math.sin(Math.PI * u)) * (0.8 + 0.4 * Math.random());
    noiseHit(ctx, fx, { time, frequency: 620 + 700 * u, q: 1.6, peak, decay: 0.045 });
    tone(ctx, fx, { time, frequency: 260 + 120 * u, endFrequency: 180, peak: peak * 0.16, decay: 0.03 });
  }

  // ② The wave across the wall: a card flicked at a time, each a little higher, from side to side.
  const crossing = M.waveEndSec - M.waveSec - 0.2;
  for (let i = 0; i < LOOK.flicks; i++) {
    const u = i / (LOOK.flicks - 1);
    const time = at + M.waveSec + 0.06 + crossing * u;
    const side = ctx.createStereoPanner();
    side.pan.value = LOOK.pan * (2 * u - 1);
    side.connect(fx);
    const peak = db(LOOK.flickDb) * (0.85 + 0.3 * Math.random());
    noiseHit(ctx, side, { time, frequency: 1250 + 650 * u, q: 2, peak, decay: 0.035 });
    tone(ctx, side, { time, type: 'triangle', frequency: 330 * 2 ** (u * 0.75), endFrequency: 250 * 2 ** (u * 0.75), peak: peak * 0.3, decay: 0.06 });
  }

  // The wall about to go: a hum that comes up as the wave leaves and trembles with it, then the plug pops out.
  const waits = M.pullSec - M.waveEndSec;
  const hum = ctx.createOscillator();
  hum.type = 'triangle';
  hum.frequency.setValueAtTime(LOOK.humHz, at + M.waveEndSec);
  hum.frequency.exponentialRampToValueAtTime(LOOK.humHz * 1.7, at + M.pullSec);
  const swell = ctx.createGain();
  swell.gain.value = 0;
  swell.gain.setValueCurveAtTime(Float32Array.from({ length: Math.ceil(waits * POINTS_PER_SEC) }, (_, i) => {
    const t = M.waveEndSec + i / POINTS_PER_SEC;
    const u = Math.min(1, (t - M.waveEndSec) / waits);
    const trembles = t > M.braceSec ? 0.35 * Math.cos(2 * Math.PI * LOOK.trembleHz * (M.pullSec - t)) : 0;
    return db(LOOK.humDb) * u ** 1.4 * (0.65 + trembles) * Math.min(1, (1 - u) * 12);
  }), at + M.waveEndSec, waits);
  hum.connect(swell).connect(fx);
  hum.start(at + M.waveEndSec);
  hum.stop(at + M.pullSec + 0.02);
  tone(ctx, fx, { time: at + M.pullSec - 0.01, frequency: 190, endFrequency: 620, peak: db(LOOK.popDb), decay: 0.08, attack: 0.006 });

  // ① and ③ The air: noise in a band that goes up with them, then follows the drain's turn.
  const from = at;
  const sec = M.lockSec;
  const points = Math.ceil(sec * POINTS_PER_SEC);
  const curve = (value: (w: ReturnType<typeof whooshAt>) => number) => Float32Array.from({ length: points }, (_, i) => value(whooshAt((sec * i) / (points - 1))));
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx, 4);
  noise.loop = true;
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = LOOK.softHz;
  const level = ctx.createGain();
  level.gain.value = 0;
  level.gain.setValueCurveAtTime(curve((w) => w.gain), from, sec);
  const side = ctx.createStereoPanner();
  side.pan.setValueCurveAtTime(curve((w) => w.pan), from, sec);
  const filters = [soft];
  noise.connect(soft);
  for (const [times, gain] of [[1, 1], [1 / LOOK.deep, db(LOOK.deepDb)]] as const) {
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = LOOK.q;
    band.frequency.setValueCurveAtTime(curve((w) => w.hz * times), from, sec);
    const share = ctx.createGain();
    share.gain.value = gain;
    soft.connect(band).connect(share).connect(level);
    filters.push(band);
  }
  level.connect(side).connect(fx);
  noise.start(from);
  noise.stop(from + sec + 0.02);
  for (const filter of filters) quietFilter(filter, from + sec + 0.02 + FILTER_RING_SEC);

  // ④ The lock, and the drum slowing down.
  drumLocks(ctx, fx, ticks, at + M.lockSec, db(LOOK.clackDb));
}

/** The Shuffle without its show, from `at`: the drum is there, its lock and its last ticks played faster. */
export function quickShuffleSound(ctx: BaseAudioContext, fx: AudioNode, ticks: AudioNode, at: number): void {
  drumLocks(ctx, fx, ticks, at, db(LOOK.quickClackDb), QUICK_RATE);
}

/** The ring locks at `lock`: a latch falls (a light click, then the heavy clack: its crack, its body and a thud under it)
 * and rings; then the drum's own ticks as it slows down, `rate` times as fast. */
function drumLocks(ctx: BaseAudioContext, fx: AudioNode, ticks: AudioNode, lock: number, clack: number, rate = 1): void {
  if (rate === 1) noiseHit(ctx, fx, { time: lock - 0.06, frequency: 2600, q: 1.5, peak: 0.3 * clack, decay: 0.025 });
  noiseHit(ctx, fx, { time: lock, frequency: 1300, q: 0.7, peak: 1.1 * clack, decay: 0.05 });
  noiseHit(ctx, fx, { time: lock, frequency: 330, q: 0.8, peak: 2 * clack, decay: 0.16 });
  tone(ctx, fx, { time: lock, frequency: 98, endFrequency: 44, peak: 0.95 * clack, decay: 0.75 / rate });
  for (const [frequency, peak, decay] of [[208, 0.22, 0.12], [1240, 0.03, 0.4], [1873, 0.02, 0.3]] as const) tone(ctx, fx, { time: lock, frequency, peak: peak * clack, decay });
  for (const tick of shuffleTicks()) drumTick(ctx, ticks, lock + (tick.t - M.lockSec) / rate, tick.speed * rate, LOOK.tickLevel);
}

/** The engine's Shuffle sound: one at a time, stopped with a short fade when the Shuffle is dropped. */
export class ShuffleSound {
  /** Its own way out to the two sliders: the transitions' buses are replaced a moment after a stop (graph.resetTransient), and
   * a Shuffle pressed after Panic starts in that moment. */
  private out: { fx: GainNode; ticks: GainNode } | null = null;
  private readonly graph: AudioGraph;

  constructor(graph: AudioGraph) {
    this.graph = graph;
  }

  start(at: number, quick = false): void {
    this.stop(0.02);
    const { ctx, vol } = this.graph;
    const out = { fx: ctx.createGain(), ticks: ctx.createGain() };
    out.fx.gain.value = db(LOOK.outDb);
    out.fx.connect(vol.djFx);
    out.ticks.connect(vol.ticks);
    this.out = out;
    (quick ? quickShuffleSound : shuffleSound)(ctx, out.fx, out.ticks, at);
  }

  stop(fadeSec: number): void {
    const { out } = this;
    this.out = null;
    if (!out) return;
    const now = this.graph.ctx.currentTime;
    for (const { gain } of [out.fx, out.ticks]) {
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, now + fadeSec);
    }
  }
}
