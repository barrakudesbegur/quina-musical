// The Suspense lab: the same press and release over the same songs, told in different ways, rendered to files with nobody
// listening. Nothing here is in the show; it plays through the show's own decks, stems, graph and master so that what is
// liked can move there.
//
//   node apps/show/tools/suspense-lab/lab.ts OUT_DIR --scenes first --options mashup,today [--only SONG] [--hold 18]
//   node apps/show/tools/suspense-lab/lab.ts --plan --scenes first          who would play with whom, nothing rendered
//
// Writes one WAV per scene and option, and index.json with where everything happens, in seconds of its file. It needs
// parts.py's files, one a song (--parts).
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
import { company, type Guest, type Parts } from './mashup.ts';
import { forgetStems, mashup } from './play.ts';
import type { Stage, Told } from './stage.ts';
import { nodeStretchPool } from '../../night/stretch-pool.ts';

/** A clip: this much of the song before the press, and of the next one after it lands. */
const BEFORE_SEC = 6;
const AFTER_SEC = 7;
const LIMITER_SEC = 0.008;

/** One press: song `a` playing for `press` seconds since its hook, `b` next, `others` the songs the drum hovers over too. */
export interface Scene { a: number; b: number; others: [number, number]; press: number }
export const SCENES: Record<string, Scene[]> = {
  first: [
    { a: 101, b: 133, others: [6, 28], press: 13.2 },
    { a: 43, b: 27, others: [133, 62], press: 13.3 },
    { a: 50, b: 73, others: [5, 101], press: 13.4 },
  ],
  more: [
    { a: 88, b: 43, others: [3, 97], press: 12.7 },
  ],
  /** Never tuned on. */
  check: [
    { a: 68, b: 88, others: [50, 24], press: 13.6 },
    { a: 16, b: 46, others: [122, 9], press: 13.4 },
  ],
};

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

type Option = 'today' | 'mashup';
export class SuspenseLab {
  readonly lab = new OfflineLab();
  private readonly pool = nodeStretchPool(2);
  private readonly songs: ReadonlyMap<number, Parts>;
  constructor(songs: ReadonlyMap<number, Parts>) { this.songs = songs; }

  async render(scene: Scene, option: Option, hold: number): Promise<{ told: Told; buffer: AudioBuffer; from: number; to: number; press: number; release: number; a: Song; b: Song }> {
    const { core } = this.lab;
    await core.graph.loadSamples(ENGINE.fxSamples);
    const [a, b, ...others] = await Promise.all([scene.a, scene.b, ...(option === 'today' ? scene.others : [])].map((id) => this.lab.song(id)));
    const press = BEFORE_SEC + 1;
    const release = press + hold;
    // How long after the release the next song may land: today's waits for a phrase of the song to end.
    const wait = option === 'today' ? 21 : 9;
    const ctx = new OfflineAudioContext(2, Math.ceil((release + wait + AFTER_SEC) * 48000), 48000);
    const graph = new AudioGraph(ctx, { processingLatencySec: LIMITER_SEC });
    graph.samples = core.graph.samples;
    graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
    const deck = new Deck(graph, { songId: a.id, buffer: core.loader.get(a.id)!.buffer, analysis: a.analysis, trimDb: trimDbFor(a.analysis, a.hook) });
    deck.start(1 / 48000, a.hook.downbeatSec + scene.press - press);
    const stage: Stage = { lab: this.lab, graph, a, b, others, deck, press, song: deck.offset + press - deck.startCtx!, release };
    const told = option === 'today' ? today(stage) : await mashup(stage, this.songs, await this.pool);
    const buffer = await ctx.startRendering();
    forgetStems();
    this.lab.keep([]);
    return { told, buffer, from: press - BEFORE_SEC, to: told.lands + AFTER_SEC, press, release, a, b };
  }
}

if (import.meta.main) {
  const { values, positionals: [out] } = parseArgs({ allowPositionals: true, options: {
    scenes: { type: 'string', default: 'first' }, options: { type: 'string', default: 'mashup' }, only: { type: 'string' }, hold: { type: 'string', default: '18' },
    parts: { type: 'string', default: 'temp/suspense-remix/parts' }, small: { type: 'boolean', default: false }, plan: { type: 'boolean', default: false },
  } });
  if (!out && !values.plan) throw new Error('usage: lab.ts OUT_DIR [--scenes first|check] [--options mashup,today] [--only SONG,SONG] [--hold 18]   or: lab.ts --plan');
  const known = JSON.parse(fs.readFileSync(new URL('./known.json', import.meta.url), 'utf8')) as number[];
  const songs = new Map(fs.readdirSync(values.parts).map((f) => JSON.parse(fs.readFileSync(path.join(values.parts, f), 'utf8')) as Parts).map((p) => [p.songId, { ...p, known: known.includes(p.songId) }]));
  const only = values.only?.split(',').map(Number);
  const scenes = SCENES[values.scenes].filter((s) => !only || only.includes(s.a));
  if (values.plan) {
    for (const s of scenes) {
      const c = company(songs.get(s.a)!, songs.get(s.b)!, [...songs.values()]);
      const say = (g: Guest | null) => g && `${g.song.title} (${g.song.bpm} BPM ×${(c.tempo.to * g.per / g.song.bpm).toFixed(2)}, ${g.shift.toFixed(1)} semitones, fit ${g.fit.toFixed(2)})`;
      console.log(`${songs.get(s.a)!.title} → ${songs.get(s.b)!.title}\n  groove ${say(c.base)}, ${c.tempo.from.toFixed(0)} → ${c.tempo.to.toFixed(0)} BPM${c.tempo.meets ? ', the next song\'s' : ''}\n  singer ${say(c.a)}\n  first ${say(c.first)}\n  second ${say(c.second)}\n  next ${say(c.next)}\n  riff ${c.riff && `${say(c.riff.from)} riff fit ${c.riff.fit.toFixed(2)}`}`);
    }
    process.exit(0);
  }
  fs.mkdirSync(out, { recursive: true });
  const lab = new SuspenseLab(songs);
  const file = path.join(out, 'index.json');
  for (const scene of scenes) for (const option of values.options.split(',') as Option[]) {
    const { told, buffer, from, to, press, release, a, b } = await lab.render(scene, option, Number(values.hold));
    const at = (t: number) => Number((t - from).toFixed(2));
    const { sections, ...info } = told.info as { sections?: { at: number }[] };
    const row = {
      file: `${a.id}-${b.id}-${option}.wav`, option, a: `${a.title} · ${a.artist}`, b: `${b.title} · ${b.artist}`, aId: a.id, bId: b.id, bpmFrom: a.analysis.tempo.bpm, bpmTo: Number(told.bpm.toFixed(1)),
      press: at(press), opens: at(told.opens), release: at(release), lands: at(told.lands), seconds: at(to), ...info, sections: sections?.map((s) => ({ ...s, at: at(s.at) })) ?? [],
    };
    fs.writeFileSync(path.join(out, row.file), (values.small ? smallWav : wav)(buffer, from, to));
    const before = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { file: string }[]).filter((r) => r.file !== row.file) : [];
    fs.writeFileSync(file, JSON.stringify([...before, row], null, 1));
    console.log(JSON.stringify(row));
  }
  process.exit(0);
}
