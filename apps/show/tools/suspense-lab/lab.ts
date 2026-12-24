// The Suspense lab: the same press and release over the same songs, told in different ways, rendered to files with nobody
// listening. Nothing here is in the show; it plays through the show's own decks, stems, graph and master so that what is
// liked can move there.
//
//   node apps/show/tools/suspense-lab/lab.ts OUT_DIR --scenes tune --options makina,hardcore,tension,today [--climb 1.2] [--hold 18]
//
// Writes one WAV per scene and option, and index.json with where everything happens, in seconds of its file. The songs'
// chords come from harmony.py, once: temp/suspense-remix/harmony/<id>.json.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { VOLUME_DEFAULTS } from '@quina/protocol';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import { ENGINE, PHASES, REPEAT, SUSPENSE } from '../../engine/src/config.ts';
import { bufferFrames } from '../../engine/src/frames.ts';
import { repeatSeam, resumeSec, seamAt, songReference, soundBounds } from '../../engine/src/plan/repeat.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import { barSpan, openSuspense, releaseSuspense, suspenseBar, suspenseTease } from '../../engine/src/plan/suspense.ts';
import { seededRandom } from '../../engine/src/rng.ts';
import { startSuspense, startTransition, suspenseBar as playSuspenseBar } from '../../engine/src/runtime/transitions.ts';
import { OfflineLab, smallWav, wav, type Song } from '../render-transitions.ts';
import { Kit } from './kit.ts';
import { clockOf, openRemix, rateAt, releaseBar, remixBar, stepAt, type BarPlan, type Slice, type Harmony } from './remix.ts';
import { STYLES } from './styles.ts';
import { db, land, partsOf, pickupOf, type Stage, type Told } from './stage.ts';
import { tension } from './tension.ts';

/** A clip: this much of the song before the press, and of the next one after it lands. */
const BEFORE_SEC = 6;
const AFTER_SEC = 7;
const LIMITER_SEC = 0.008;

/** One press: song `a` playing for `press` seconds since its hook, `b` next, `others` the songs the drum hovers over too. */
export interface Scene { a: number; b: number; others: [number, number]; press: number }
export const SCENES: Record<string, Scene[]> = {
  tune: [
    { a: 78, b: 6, others: [44, 128], press: 9.3 },
    { a: 32, b: 16, others: [98, 50], press: 13.1 },
    { a: 50, b: 73, others: [5, 101], press: 13.4 },
    { a: 101, b: 133, others: [6, 28], press: 13.2 },
    { a: 3, b: 68, others: [43, 88], press: 13.5 },
    { a: 133, b: 32, others: [30, 69], press: 13.9 },
  ],
  check: [
    { a: 43, b: 27, others: [133, 62], press: 13.3 },
    { a: 68, b: 88, others: [50, 24], press: 13.6 },
    { a: 38, b: 101, others: [33, 78], press: 13.0 },
    { a: 88, b: 43, others: [3, 97], press: 12.7 },
  ],
};

/** `climb`: how fast it gets (else the style's own); `solo`: only the kit's notes, or only the song (in_tune.py). */
interface Options { climb?: number; solo?: string }
function remix(stage: Stage, styleId: string, { climb, solo }: Options): Told & { kit: Kit } {
  const { graph, a, b, deck, lanes, harmony } = stage;
  const { ctx } = graph;
  const style = STYLES.find((s) => s.id === styleId)!;
  const r = openRemix(harmony, style, { at: stage.press, songSec: stage.song }, climb);
  const { warp } = r;
  const kit = new Kit(ctx, { kick: style.kick, cents: harmony.cents + 1200 * Math.log2(warp.top), bpm: r.bpm });
  const { parts, startSec } = partsOf(ctx, deck.buffer, lanes);
  const trim = db(trimDbFor(a.analysis, a.hook));
  const hpf = ctx.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.frequency.value = 20;
  if (solo !== 'kit') hpf.connect(graph.musicBus);
  const lanesGate = ctx.createGain();
  lanesGate.connect(hpf);
  const kitOut = ctx.createGain();
  // The kit holds together through one soft clip, as a record's drum bus does.
  const glue = ctx.createWaveShaper();
  glue.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 1.7) / 1.7 * 1.12);
  if (solo !== 'song') kitOut.connect(glue).connect(graph.musicBus);
  const notes = ctx.createGain();
  notes.connect(kitOut);
  const echoSend = ctx.createGain();
  echoSend.gain.value = 0;
  echoSend.connect(graph.echo.input);
  // The deck gives way to its own parts on the bar line, sample for sample.
  deck.fader.gain.setValueAtTime(1, warp.t0 - 0.01);
  deck.fader.gain.linearRampToValueAtTime(0, warp.t0);
  deck.stop(warp.t0 + 0.02);
  const pump = { vocals: ctx.createGain(), other: ctx.createGain(), bass: ctx.createGain() };
  const levels = { vocals: ctx.createGain(), other: ctx.createGain(), bass: ctx.createGain() };
  const sources = (['vocals', 'other', 'bass'] as const).map((name) => {
    const source = ctx.createBufferSource();
    source.buffer = parts[name];
    source.playbackRate.setValueAtTime(1, warp.t0);
    source.playbackRate.linearRampToValueAtTime(warp.top, warp.t0 + warp.climbSec);
    source.connect(levels[name]).connect(pump[name]).connect(lanesGate);
    levels[name].gain.setValueAtTime(0, warp.t0 - 0.01);
    levels[name].gain.linearRampToValueAtTime(trim, warp.t0);
    source.start(warp.t0 - 0.01, warp.s0 - 0.01 - startSec);
    return source;
  });
  levels.vocals.connect(echoSend);

  const play = (bar: BarPlan) => {
    if (bar.slices) stutter(bar.slices);
    if (bar.chops) pieces(bar.chops, ['vocals'], 0.65);
    for (const hit of bar.hits) if (solo !== 'kit' || hit.sound.kind === 'lead' || hit.sound.kind === 'bass') kit.play(hit, hit.sound.kind === 'lead' ? notes : kitOut, warp);
    for (const name of ['vocals', 'other', 'bass'] as const) {
      const g = levels[name].gain;
      g.setTargetAtTime(trim * bar.song[name], bar.t0, 0.03);
      const depth = name === 'vocals' ? style.pump.vocals : style.pump.other;
      bar.kicks.forEach((t, i) => {
        if (name === 'other') { notes.gain.setTargetAtTime(0.35, t - 0.004, 0.003); notes.gain.setTargetAtTime(1, t + 0.04, 0.05); }
        const beat = (bar.kicks[i + 1] ?? t + (bar.t1 - bar.t0) / 4) - t;
        pump[name].gain.setTargetAtTime(depth, t - 0.004, 0.003);
        pump[name].gain.setTargetAtTime(1, t + 0.045, Math.min(beat, 0.5) * 0.24);
      });
    }
  };
  /** Pieces of the song's parts, each a source at the speed it has then. */
  const pieces = (slices: readonly Slice[], names: readonly ('vocals' | 'other')[], voice: number) => {
    for (const { at, until, songSec } of slices) for (const name of names) {
      const source = ctx.createBufferSource();
      source.buffer = parts[name];
      source.playbackRate.value = rateAt(warp, at);
      const gain = ctx.createGain();
      const level = trim * (name === 'vocals' ? voice : 0.6);
      gain.gain.setValueAtTime(0, at - 0.003);
      gain.gain.linearRampToValueAtTime(level, at + 0.002);
      gain.gain.setValueAtTime(level, until - 0.012);
      gain.gain.linearRampToValueAtTime(0, until - 0.003);
      source.connect(gain).connect(hpf);
      source.start(at - 0.003, songSec - 0.003 - startSec);
      source.stop(until);
    }
  };
  /** The song stutters: its lanes shut while its slices play. */
  const stutter = (slices: readonly Slice[]) => {
    lanesGate.gain.setTargetAtTime(0, slices[0].at - 0.004, 0.002);
    lanesGate.gain.setTargetAtTime(1, slices.at(-1)!.until - 0.004, 0.002);
    pieces(slices, ['vocals', 'other'], 1.2);
  };
  let bar = 0;
  while (stepAt(r, bar, 0) < stage.release + 0.25) play(remixBar(r, bar++));
  const end = releaseBar(r, bar);
  play(end);
  const T = end.t1;
  const quiet = Math.min(end.breathAt, T - pickupOf(b));
  hpf.frequency.setValueAtTime(20, end.t0);
  hpf.frequency.exponentialRampToValueAtTime(900, quiet);
  // The voice's last word hangs in the breath.
  graph.echo.delay.delayTime.setValueAtTime(45 / r.bpm, end.t0);
  graph.echo.feedback.gain.setValueAtTime(0.35, end.t0);
  echoSend.gain.setValueAtTime(0, stepAt(r, bar, 8));
  echoSend.gain.linearRampToValueAtTime(0.5, stepAt(r, bar, 10));
  echoSend.gain.setValueAtTime(0, quiet);
  graph.echo.ret.gain.setValueAtTime(1, T - 0.05);
  graph.echo.ret.gain.linearRampToValueAtTime(0, T);
  for (const g of Object.values(pump)) { g.gain.setTargetAtTime(0, quiet, 0.008); }
  for (const s of sources) s.stop(quiet + 0.1);
  land(stage, T, kit);
  const used = harmony.beats[Math.min(harmony.beats.length - 1, r.first + Math.ceil(((bar + 1) * 4) / r.per))].sec;
  return { opens: warp.t0, lands: T, bpm: r.bpm, kit, info: { style: style.name, climb: Number(warp.top.toFixed(3)), bars: bar + 1, stageAt: r.stageBars.filter((k) => k < bar).map((k) => stepAt(r, k, 0)), swung: r.swung, fits: used < harmony.endSec, clock: clockOf(warp, warp.s0) } };
}

/** What the show does now, through the engine's own plans and runtime. */
function today(stage: Stage): Told {
  const { graph, a, b, others, deck, lab } = stage;
  const phase = PHASES.mid;
  const core = { ...lab.core, graph, ctx: graph.ctx, rt: { ...lab.core.rt, current: deck, incoming: null, outgoing: null } } as unknown as Parameters<typeof startSuspense>[0];
  const seam = repeatSeam(deck.buffer.duration, soundBounds(bufferFrames(deck.buffer), deck.buffer.sampleRate, songReference(a.analysis, REPEAT), REPEAT), REPEAT.xfadeSec);
  const at = { startCtx: deck.startCtx!, offset: deck.offset, rate: 1 };
  const firstAt = seamAt(at, seam, 0);
  const open = openSuspense({
    now: stage.press, A: { songId: a.id, analysis: a.analysis, deck: at, landedDownbeatIndex: a.hook.downbeatIndex, repeat: { seam, firstAt } },
    B: { songId: b.id, analysis: b.analysis }, phase, rng: seededRandom(5), hookOverride: b.hook,
  });
  if ('error' in open) throw new Error(open.error);
  startSuspense(core, { type: 'startSuspense', open, fromHoldMusic: false, drum: { removeId: a.id, targetId: b.id } } as Parameters<typeof startSuspense>[1]);
  const hover = [others[0], b, others[1]];
  let k = 0;
  let teases = 0;
  for (; barSpan(open, k).t0 - SUSPENSE.scheduleAheadSec <= stage.release; k++) {
    const events = suspenseBar(open, k);
    const song = hover[teases % 3];
    const tease = suspenseTease(open, k, { songId: song.id, analysis: song.analysis, hook: song.hook });
    if (tease) { events.push(...tease.events); teases++; }
    playSuspenseBar(core, { type: 'suspenseBar', bar: k, events } as Parameters<typeof playSuspenseBar>[1]);
  }
  const plan = releaseSuspense({ open, releaseAt: stage.release, firstFreeBar: k, B: { songId: b.id, analysis: b.analysis }, rng: seededRandom(6) });
  // A song that ends under it starts again, as the show has it.
  if (firstAt < plan.T) deck.cue(firstAt, resumeSec(seam), seam.xfadeSec, { equalPower: true });
  startTransition(core, { type: 'startTransition', plan: { ...plan, seed: 1, reqId: null, targetPos: 1 }, fromHoldMusic: false, drum: { removeId: null, targetId: b.id, minLaps: 0, brake: true, seed: 1, fakeOut: null } } as Parameters<typeof startTransition>[1]);
  return { opens: open.loopStart, lands: plan.T, bpm: a.analysis.tempo.bpm, info: { style: "Today's", climb: 1, exit: plan.exit, teases } };
}

export type Teller = (stage: Stage) => Told & { kit?: Kit };
const TELLERS: Record<string, (options: Options) => Teller> = {
  today: () => today,
  tension: () => tension,
  ...Object.fromEntries(STYLES.map((s) => [s.id, (options: Options): Teller => (stage) => remix(stage, s.id, options)])),
};

export class SuspenseLab {
  readonly lab = new OfflineLab();
  private readonly harmonyDir: string;
  constructor(harmonyDir: string) { this.harmonyDir = harmonyDir; }

  /** `wait`: how long after the release the next song may land (today's waits for a phrase of the song to end). */
  async render(scene: Scene, teller: Teller, hold: number, wait: number): Promise<{ told: Told & { kit?: Kit }; buffer: AudioBuffer; from: number; to: number; press: number; release: number; speed: number; a: Song; b: Song }> {
    const { core } = this.lab;
    await core.graph.loadSamples(ENGINE.fxSamples);
    const [a, b, ...others] = await Promise.all([scene.a, scene.b, ...scene.others].map((id) => this.lab.song(id)));
    await Promise.all([b, ...others].map((s) => core.stems.ensure(s.id, s.analysis)));
    const lanes = await core.stems.ensureLanes(a.id, a.hook.id, a.analysis);
    if (!lanes) throw new Error(`${a.title}: no stem lanes around its hook`);
    const harmony = JSON.parse(fs.readFileSync(path.join(this.harmonyDir, `${a.id}.json`), 'utf8')) as Harmony;
    const begin = scene.press - BEFORE_SEC - 1;
    const press = BEFORE_SEC + 1;
    const release = press + hold;
    const ctx = new OfflineAudioContext(2, Math.ceil((release + wait + AFTER_SEC) * 48000), 48000);
    const graph = new AudioGraph(ctx, { processingLatencySec: LIMITER_SEC });
    graph.samples = core.graph.samples;
    graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
    const deck = new Deck(graph, { songId: a.id, buffer: core.loader.get(a.id)!.buffer, analysis: a.analysis, trimDb: trimDbFor(a.analysis, a.hook) });
    deck.start(1 / 48000, a.hook.downbeatSec + begin);
    const told = teller({ lab: this.lab, graph, a, b, others, deck, lanes, harmony, press, song: deck.offset + press - deck.startCtx!, release });
    const began = performance.now();
    const buffer = await ctx.startRendering();
    const speed = buffer.duration / ((performance.now() - began) / 1000);
    return { told, buffer, from: press - BEFORE_SEC, to: told.lands + AFTER_SEC, press, release, speed, a, b };
  }
}

if (import.meta.main) {
  const { values, positionals: [out] } = parseArgs({ allowPositionals: true, options: {
    scenes: { type: 'string', default: 'tune' }, options: { type: 'string', default: 'makina' }, only: { type: 'string' }, climb: { type: 'string' }, hold: { type: 'string', default: '18' }, solo: { type: 'string' },
    harmony: { type: 'string', default: 'temp/suspense-remix/harmony' }, small: { type: 'boolean', default: false },
  } });
  if (!out) throw new Error('usage: lab.ts OUT_DIR [--scenes tune|check] [--options makina,today] [--only SONG,SONG] [--climb 1.2] [--hold 18]');
  fs.mkdirSync(out, { recursive: true });
  const lab = new SuspenseLab(values.harmony);
  const only = values.only?.split(',').map(Number);
  const index: object[] = [];
  for (const scene of SCENES[values.scenes].filter((s) => !only || only.includes(s.a))) {
    for (const option of values.options.split(',')) {
      const { told, buffer, from, to, press, release, speed, a, b } = await lab.render(scene, TELLERS[option]({ climb: values.climb ? Number(values.climb) : undefined, solo: values.solo }), Number(values.hold), option === 'today' ? 21 : 6);
      const at = (t: number) => Number((t - from).toFixed(2));
      const file = `${a.id}-${b.id}-${option}${values.climb ? `-${values.climb}` : ''}${values.solo ? `.${values.solo}` : ''}.wav`;
      fs.writeFileSync(path.join(out, file), (values.small ? smallWav : wav)(buffer, from, to));
      const { stageAt, ...info } = told.info as { stageAt?: number[] };
      const row = { file, option: `${option}${values.climb ? `@${values.climb}` : ''}`, a: `${a.title} · ${a.artist}`, b: `${b.title} · ${b.artist}`, aId: a.id, bId: b.id, bpmFrom: a.analysis.tempo.bpm, bpmTo: Number(told.bpm.toFixed(1)), press: at(press), opens: at(told.opens), release: at(release), lands: at(told.lands), seconds: at(to), ...(stageAt ? { steps: stageAt.map(at) } : {}), ...info, renderSpeed: Math.round(speed), ...(told.kit ? { kitMs: Math.round(told.kit.madeMs), kitSounds: told.kit.sounds, sources: told.kit.sources } : {}) };
      index.push(row);
      console.log(JSON.stringify(row));
    }
    lab.lab.keep([]);
  }
  const file = path.join(out, 'index.json');
  const before = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { file: string }[]).filter((r) => !index.some((n) => (n as { file: string }).file === r.file)) : [];
  fs.writeFileSync(file, JSON.stringify([...before, ...index], null, 1));
  process.exit(0);
}

