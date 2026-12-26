// Transitions as the show plays them, rendered to files with nobody listening: the engine's own stores, planner, decks and
// effects in Node, so a change to a transition can be heard (by a person, or by tools/listen) and measured before it ships.
//
//   node apps/show/tools/render-transitions.ts OUT_DIR --count 12 [--seed 1] [--type R8] [--phase mid] [--a 12 --b 40] [--threads 4]
//   node apps/show/tools/render-transitions.ts OUT_DIR --from fail,win,silence --count 12     starts with no song playing
//   node apps/show/tools/render-transitions.ts OUT_DIR --like DIR [--free]     DIR/index.json's songs again; a row may name
//                                                                             their hooks (aHook, bHook: ids), else the best
//
// Writes one WAV per transition (from a few seconds before anything changes to a few after the landing) and index.json,
// which says what each one is and where its moments are, in seconds of its file.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { VOLUME_DEFAULTS, type PhaseName } from '@quina/protocol';
import { createShowContext } from '../engine/src/hosts/node/audio.ts';
import { mediaFetch } from '../engine/src/hosts/node/media-fetch.ts';
import { mediaRoutes } from '../relay/media-routes.ts';
import { loadRepertoire } from '../relay/repertoire.ts';
import { nodeStretchPool } from '../night/stretch-pool.ts';
import { WasmBlendRenderer } from '../engine/src/audio/stretch/wasm-renderer.ts';
import { withInputs } from '../engine/src/audio/plan-inputs.ts';
import { AudioGraph } from '../engine/src/audio/graph.ts';
import { drumTick } from '../engine/src/audio/synth/clicks.ts';
import { tickLevel } from '../engine/src/plan/starts.ts';
import { spinMotion, tickTimes } from '../../../packages/rules/drum-solver.ts';
import { Deck } from '../engine/src/audio/deck.ts';
import { CHECK_FAIL_TRACK, HoldMusic } from '../engine/src/audio/holdmusic.ts';
import { WinningLoop, winningMusic } from '../engine/src/audio/celebration.ts';
import { AudioClock } from '../engine/src/clock.ts';
import { ENGINE, FLOW, HOLD, REPEAT } from '../engine/src/config.ts';
import type { Analysis, Hook } from '../engine/src/analysis.ts';
import { bestHook } from '../engine/src/plan/hooks.ts';
import { eventStart } from '../engine/src/plan/events.ts';
import { planTransition, summarize, trimDbFor, type Plan, type PlanSummary } from '../engine/src/plan/planner.ts';
import { RECIPES, type RecipeId } from '../engine/src/plan/recipes.ts';
import { tempoMatch } from '../engine/src/plan/tempo.ts';
import { seededRandom } from '../engine/src/rng.ts';
import { apply } from '../engine/src/runtime/effects.ts';
import { createCore, type EngineCore } from '../engine/src/runtime/core.ts';
import { SuspendRaced, renderSuspended } from '../engine/src/offline-render.ts';
import { songBounds } from '../engine/src/runtime/music.ts';
import { startTransition } from '../engine/src/runtime/transitions.ts';
import { repeatSeam } from '../engine/src/plan/repeat.ts';
import { checkOverride } from '../engine/src/hooks/override.ts';
import { onBars, readHooks, withHook } from '../engine/src/hooks/slots.ts';
import type { AuditionAnalysis } from '../engine/src/hooks/song-data.ts';
import { parseCopied } from '../engine/src/transitions/copy.ts';
import { pressAfterLanding, tryRequest } from '../engine/src/transitions/trial.ts';

const NODE_LIMITER_SEC = 0.008;
/** What a clip holds: this long before the first thing that changes, and after the landing. */
const BEFORE_SEC = 4;
const AFTER_SEC = 7;
/** What plays at the press when no song does: the fail song, a Line's Celebration (the winning song) or nothing. */
const STARTS = ['fail', 'win', 'silence'] as const;
export type StartFrom = (typeof STARTS)[number];
/** A start's clip: the music before the press. */
const PRESS_SEC = 5;
const DRUM_CARDS = 55;

export interface Song { id: number; title: string; artist: string; analysis: Analysis; hook: Hook }
export interface Draw { type: RecipeId | null; phase: PhaseName; pace: number; seed: number; history: readonly PlanSummary[] }
export interface Rendered { plan: Plan; buffer: AudioBuffer; from: number; to: number }

export class OfflineLab {
  readonly core: EngineCore;
  readonly songs = new Map<number, { title: string; artist: string }>();
  private ready: Promise<unknown>;
  private readonly overridesDir: string;

  constructor(repertoireName = '2026') {
    const repertoire = loadRepertoire(repertoireName);
    this.overridesDir = repertoire.overridesDir;
    const ctx = createShowContext({ kind: 'none' });
    globalThis.fetch = mediaFetch({ routes: mediaRoutes(repertoire), repertoire: repertoire.name });
    const pool = nodeStretchPool();
    const analysisOf = async (id: number): Promise<unknown> => this.core.loader.get(id)?.analysis;
    let renderer: Promise<WasmBlendRenderer> | null = null;
    this.core = createCore({
      ctx, clock: new AudioClock(ctx), processingLatencySec: NODE_LIMITER_SEC, storage: null,
      transport: { connected: false, connect() {}, send: () => false },
      blendRenderer: { render: async (request) => (await (renderer ??= pool.then((p) => new WasmBlendRenderer(ctx, p, analysisOf)))).render(request) },
      log: console, nowMs: () => Date.now(),
    }, { fresh: true, queue: null, journal: false, auto: false, pace: null, cards: '', mute: false, reducedMotion: true },
    (core, effects) => effects.forEach((effect) => apply(core, effect)), () => {});
    for (const s of (JSON.parse(fs.readFileSync(path.join(repertoire.dataDir, 'analysis/index.json'), 'utf8')) as { songs: { id: number; title: string; artist: string; excluded: boolean }[] }).songs) {
      if (!s.excluded) this.songs.set(s.id, s);
    }
    this.ready = Promise.all([this.core.graph.loadSamples(ENGINE.fxSamples), this.core.blends.loadKeys()]);
  }

  /** The song on the best hook its file has now (the hook editor's, drafts too), before any prep; or on `hookId`, as the
   * show would land it. */
  async song(id: number, hookId?: string): Promise<Song> {
    const { analysis: prepared } = await this.core.loader.ensure(id);
    const named = hookId == null ? null : prepared.hooks.find((h) => h.id === hookId);
    if (named) return { id, ...this.songs.get(id)!, analysis: prepared, hook: named };
    const file = path.join(this.overridesDir, `${id}.json`);
    const override = checkOverride(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
    const best = readHooks(id, override).get('best');
    const own = best && withHook(onBars(prepared as AuditionAnalysis, override), best, best.leadInSec ?? 0);
    const hook = own?.hook ?? bestHook(prepared);
    if (!hook) throw new Error(`song ${id} has no hook`);
    return { id, ...this.songs.get(id)!, analysis: own?.analysis ?? prepared, hook: best?.leadInSec == null ? { ...hook, leadInSec: undefined } : hook };
  }

  /** Everything the show would have ready for this pair by the time Next is pressed. */
  private async prepare(a: Song, b: Song, blend = true): Promise<void> {
    const { core } = this;
    await this.ready;
    await Promise.all([a, b].map(async (s) => {
      const song = await core.loader.ensure(s.id);
      song.analysis = s.analysis; // the Blend's renderer looks the hook up in it, prepared or not
      await Promise.all([core.signatures.ensure(s.id), core.stems.ensure(s.id, s.analysis), core.stems.ensureLanes(s.id, s.hook.id, s.analysis), core.preverbs.ensure(s.id, s.analysis, song.buffer)]);
      await core.preverbs.ensureVocals(s.id, s.analysis, (hookId) => core.stems.forHook(s.id, hookId));
    }));
    const match = tempoMatch(a.analysis.tempo.bpm, b.analysis.tempo.bpm);
    if (blend && match.pairClass !== 'none') {
      await core.blends.prepare({ aSongId: a.id, aBpm: a.analysis.tempo.bpm, aHookId: a.hook.id, bSongId: b.id, hookId: b.hook.id, beatsPerBar: b.analysis.tempo.beatsPerBar, tight: match.pairClass === 'tight' });
    }
  }

  async render(a: Song, b: Song, draw: Draw): Promise<Rendered> {
    const { core } = this;
    await this.prepare(a, b);
    const { phase, pace, seed, history } = draw;
    const pressAt = pressAfterLanding(a.analysis, a.hook, { phase, pace });
    const aFrom = a.hook.downbeatSec;
    const plan = planTransition(withInputs(core, tryRequest(a, b, { asked: draw.type, phase, pace, seed, history }, { startCtx: 0, offset: aFrom }, pressAt, {
      stems: (id) => core.stems.summary(id), signatures: (id) => core.signatures.summary(id), blend: (id, hookId) => core.blends.summary(id, hookId),
    })));
    if ('error' in plan) throw new Error(`${b.title} has no hook that can be played`);
    const ctx = new OfflineAudioContext(2, Math.ceil((plan.T + AFTER_SEC) * 48000), 48000);
    const graph = new AudioGraph(ctx, { processingLatencySec: NODE_LIMITER_SEC });
    graph.samples = core.graph.samples;
    graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
    const song = await core.loader.ensure(a.id);
    const deck = new Deck(graph, { songId: a.id, buffer: song.buffer, analysis: a.analysis, trimDb: trimDbFor(a.analysis, a.hook) });
    deck.hookId = a.hook.id;
    deck.signatures = core.signatures.buffersFor(a.id);
    deck.lanes = core.stems.lanesFor(a.id);
    deck.start(1 / 48000, aFrom + 1 / 48000);
    if (!plan.a) deck.fadeOut(0.8, pressAt);
    startTransition({ ...core, graph, rt: { ...core.rt, current: plan.a ? deck : null } }, {
      type: 'startTransition', plan: { ...plan, seed, reqId: null, targetPos: 1 }, fromHoldMusic: false,
      drum: { removeId: a.id, targetId: b.id, minLaps: 1, seed, fakeOut: null },
    } as Parameters<typeof startTransition>[1]);
    const buffer = await ctx.startRendering();
    return { plan, buffer, from: Math.max(0, firstChange(plan) - BEFORE_SEC), to: plan.T + AFTER_SEC };
  }

  /** A start with no song playing: the press comes over the fail song, a Line's Celebration, or nothing. `first`: a round's first song. */
  async renderStart(from: StartFrom, a: Song, b: Song, { type, phase, pace, seed, history }: Draw, first = false): Promise<Rendered> {
    const { core } = this;
    await this.prepare(a, b, false);
    const ask = tryRequest(a, b, { asked: type, phase, pace, seed, history }, { startCtx: 0, offset: a.hook.downbeatSec }, PRESS_SEC, {
      stems: (id) => core.stems.summary(id), signatures: (id) => core.signatures.summary(id), blend: () => null,
    });
    const plan = planTransition(withInputs(core, { ...ask, A: null, quickStart: first ? null : { music: from !== 'silence' } }));
    if ('error' in plan) throw new Error(`${b.title} has no hook that can be played`);
    const ctx = new OfflineAudioContext(2, Math.ceil((plan.T + AFTER_SEC) * 48000), 48000);
    const graph = new AudioGraph(ctx, { processingLatencySec: NODE_LIMITER_SEC });
    graph.samples = core.graph.samples;
    graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
    const holdMusic = new HoldMusic(graph, () => 0, CHECK_FAIL_TRACK);
    const winningLoop = new WinningLoop(graph);
    if (from === 'fail') await holdMusic.start({ at: 0.02, levelDb: HOLD.holdMusicLevelDb, fadeSec: 0.05, mood: 'error' });
    if (from === 'win') {
      const { buffer } = await core.loader.ensure(a.id);
      const music = winningMusic(ctx, buffer, a.analysis, a.hook.id, repeatSeam(buffer.duration, songBounds(core, a.id), REPEAT.xfadeSec));
      if (music) winningLoop.start(music, { at: 0.02, levelDb: FLOW.celebration.winningSongDb, fadeSec: 0.05 });
    }
    // The press happens while the music plays, as in the show: what leaves is read and moved from where it is then.
    // The drum's ticks are part of what the room hears, as loud as the show has them: a full round's drum.
    const spin = spinMotion({ cardCount: DRUM_CARDS, fromIndex: 0, targetIndex: seed % DRUM_CARDS, durationSec: plan.D, seed });
    let last = -1;
    for (const { t, speed } of tickTimes(spin)) {
      if (t - last < 0.022) continue; // as drum-motion.ts ticksDue
      last = t;
      drumTick(ctx, graph.drumBus, plan.spinStart + t, speed, tickLevel(plan.recipe));
    }
    const press = () => startTransition({ ...core, ctx, graph, holdMusic, winningLoop, rt: { ...core.rt, current: null } } as unknown as EngineCore, {
      type: 'startTransition', plan: { ...plan, seed, reqId: null, targetPos: 1 }, fromHoldMusic: from !== 'silence',
      drum: { removeId: a.id, targetId: b.id, minLaps: 1, seed, fakeOut: null },
    } as Parameters<typeof startTransition>[1]);
    const buffer = await renderSuspended(ctx, [{ at: PRESS_SEC, run: press }]).catch((error: unknown) => {
      if (error instanceof SuspendRaced) return null; // now and then the library refuses the press: once more
      throw error;
    });
    if (!buffer) return this.renderStart(from, a, b, { type, phase, pace, seed, history }, first);
    return { plan, buffer, from: from === 'silence' ? PRESS_SEC - 1 : PRESS_SEC - BEFORE_SEC, to: plan.T + AFTER_SEC };
  }

  keep(ids: readonly number[]): void {
    for (const store of [this.core.loader, this.core.stems, this.core.signatures, this.core.preverbs, this.core.blends]) store.retain(ids);
  }
}

/** When the listener first hears the transition: A's exit, B in any form, or a build. */
export function firstChange(plan: Plan): number {
  const heard = plan.events.filter((e) => ('deck' in e && e.deck === 'B') || (e.kind === 'synth' && e.name !== 'swell' && e.name !== 'impact'));
  return Math.min(plan.b.startCtx, plan.a?.exitStart ?? plan.exitAt, ...heard.map(eventStart));
}

/** 16-bit mono WAV of [from, to) seconds at half the rate: what a listener that judges needs, at a quarter of the disk. */
export function smallWav(buffer: AudioBuffer, from: number, to: number): Buffer {
  const sr = buffer.sampleRate / 2;
  const first = Math.round(from * buffer.sampleRate);
  const n = Math.floor((Math.min(buffer.length, Math.round(to * buffer.sampleRate)) - first) / 2);
  const [l, r] = [0, 1].map((c) => {
    const data = new Float32Array(n * 2);
    buffer.copyFromChannel(data, c, first);
    return data;
  });
  const out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sr, 24); out.writeUInt32LE(sr * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, (l[2 * i] + l[2 * i + 1] + r[2 * i] + r[2 * i + 1]) / 4)) * 32767), 44 + i * 2);
  return out;
}

/** 16-bit stereo WAV of [from, to) seconds. */
export function wav(buffer: AudioBuffer, from: number, to: number): Buffer {
  const sr = buffer.sampleRate;
  const first = Math.round(from * sr);
  const n = Math.min(buffer.length, Math.round(to * sr)) - first;
  const out = Buffer.alloc(44 + n * 4);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
  out.writeUInt32LE(sr, 24); out.writeUInt32LE(sr * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 4, 40);
  const channels = [0, 1].map((c) => {
    const data = new Float32Array(n);
    buffer.copyFromChannel(data, c, first);
    return data;
  });
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, channels[c][i])) * 32767), 44 + i * 4 + c * 2);
  return out;
}

/** The suggested lead-in of a hook (tools/prep/levels.py), as the hook editor would show it. */
function suggestedLeadIn(dataDir: string, { id, analysis, hook }: Song): number {
  const file = path.join(dataDir, 'levels', `${id}.json`);
  if (!fs.existsSync(file)) return 1;
  const { leadIn } = JSON.parse(fs.readFileSync(file, 'utf8')) as { leadIn: number[] };
  const beat = analysis.beats.reduce((best, sec, k) => (Math.abs(sec - hook.downbeatSec) < Math.abs(analysis.beats[best] - hook.downbeatSec) ? k : best), 0);
  return leadIn[beat] ?? 1;
}

/** A transition pasted from the hook editor (transitions/copy.ts): rendered exactly as it was heard there. */
async function renderCopied(lab: OfflineLab, out: string, text: string): Promise<void> {
  const t = parseCopied(text);
  if (!t) throw new Error('no copied transition in the text');
  const on = async (id: number, sec: number, leadInSec: number): Promise<Song> => {
    const song = await lab.song(id);
    const { analysis, hook } = withHook(song.analysis as AuditionAnalysis, { slot: 'best', sec, leadInSec, provisional: false, avoid: t.into.avoid }, leadInSec);
    return { ...song, analysis, hook };
  };
  const [a, b] = await Promise.all([on(t.from.song, t.from.hookSec, 0), on(t.into.song, t.into.hookSec, t.into.leadInSec)]);
  const { plan, buffer, from, to } = await lab.render(a, b, { type: t.asked ?? t.type, phase: t.phase, pace: 14, seed: t.seed, history: t.history });
  const at = (sec: number) => Number((sec - from).toFixed(2));
  const file = `copied-${plan.recipe}-${a.id}-${b.id}.wav`;
  fs.writeFileSync(path.join(out, file), wav(buffer, from, to));
  const row = { file, type: plan.recipe, name: plan.recipeName, phase: t.phase, seed: t.seed, a: `${a.title} · ${a.artist}`, b: `${b.title} · ${b.artist}`, aId: a.id, bId: b.id, lands: at(plan.T), aLeaves: at(plan.a?.exitStart ?? plan.exitAt), aGone: at(plan.a?.stopAt ?? plan.T), exitAt: at(plan.exitAt), aSecAtExit: Number((a.hook.downbeatSec + plan.exitAt).toFixed(2)), playhead: at(plan.T + t.atSec), variant: plan.variant, seconds: at(to) };
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify([row], null, 1));
  console.log(JSON.stringify(row, null, 1));
}

interface Wanted { file?: string; aId: number; bId: number; aHook?: string; bHook?: string; type: RecipeId | null; phase: PhaseName; seed: number; start?: StartFrom | null }

if (import.meta.main) {
  const { values, positionals: [out] } = parseArgs({ allowPositionals: true, options: {
    count: { type: 'string', default: '6' }, seed: { type: 'string', default: '1' }, type: { type: 'string' }, phase: { type: 'string' }, a: { type: 'string' }, b: { type: 'string' },
    // The same songs, types and draws as another folder's, to compare two versions of the engine.
    like: { type: 'string' }, only: { type: 'string' },
    // With --like: the same songs, but each version of the show draws its own transition.
    free: { type: 'boolean', default: false },
    // Every incoming hook gets its suggested lead-in, unless it has its own.
    'lead-in': { type: 'boolean', default: false },
    /** Mono at 24 kHz. */
    small: { type: 'boolean', default: false },
    // With no song playing: what plays at the press (fail, win, silence), in turn.
    from: { type: 'string' },
    // As a round's first song: the long build instead of a quick start.
    first: { type: 'boolean', default: false },
    // A transition copied in the hook editor: its text, or a file with it.
    take: { type: 'string' },
  } });
  if (!out) throw new Error('usage: render-transitions.ts OUT_DIR [--count N] [--seed N] [--type R8,D10] [--phase mid] [--a ID] [--b ID] [--like DIR [--only R8]] [--lead-in]');
  fs.mkdirSync(out, { recursive: true });
  const lab = new OfflineLab();
  if (values.take) {
    await renderCopied(lab, out, fs.existsSync(values.take) ? fs.readFileSync(values.take, 'utf8') : values.take);
    process.exit(0);
  }
  const { dataDir } = loadRepertoire('2026');
  const ids = [...lab.songs.keys()];
  const rng = seededRandom(Number(values.seed));
  const anyId = () => ids[Math.floor(rng() * ids.length)];
  const PHASES: PhaseName[] = ['early', 'mid', 'mid', 'late', 'final'];
  const types = values.type?.split(',').filter((t): t is RecipeId => t in RECIPES) ?? [null];
  const only = values.only?.split(',');
  const starts = STARTS.filter((x) => values.from?.split(',').includes(x));
  const wanted: (Wanted | null)[] = values.like
    ? (JSON.parse(fs.readFileSync(path.join(values.like, 'index.json'), 'utf8')) as (Wanted & { file: string })[]).filter((w) => !only || only.includes(w.type ?? ''))
    : Array.from({ length: Number(values.count) }, () => null);
  const index: object[] = [];
  let history: PlanSummary[] = [];
  for (const [n, same] of wanted.entries()) {
    const type = values.free ? null : same ? same.type : types[n % types.length];
    // A type that needs matching songs is asked again with other pairs until it plays.
    for (let tries = 0; tries < 25; tries++) {
      const w: Wanted = same ?? {
        aId: values.a ? Number(values.a) : anyId(), bId: values.b ? Number(values.b) : anyId(), type,
        seed: Math.floor(rng() * 2 ** 32), phase: (values.phase as PhaseName | undefined) ?? PHASES[Math.floor(rng() * PHASES.length)],
        start: starts.length ? starts[n % starts.length] : null,
      };
      if (w.aId === w.bId) continue;
      const [a, b] = await Promise.all([lab.song(w.aId, w.aHook), lab.song(w.bId, w.bHook)]);
      const matched = tempoMatch(a.analysis.tempo.bpm, b.analysis.tempo.bpm).pairClass !== 'none';
      if (!same && !values.a && (type === 'R8' || type === 'D10' || type === 'D16') && !matched) { lab.keep([]); continue; }
      if (values['lead-in'] && b.hook.leadInSec == null) b.hook = { ...b.hook, leadInSec: suggestedLeadIn(dataDir, b) };
      const draw = { type, phase: w.phase, pace: 14, seed: w.seed, history: same ? [] : history };
      const { plan, buffer, from, to } = await (w.start ? lab.renderStart(w.start, a, b, draw, values.first) : lab.render(a, b, draw));
      if (!same && type && plan.recipe !== type && tries < 24) { lab.keep([]); continue; }
      history = [...history, summarize(plan)].slice(-4);
      const file = same?.file ?? `${String(n + 1).padStart(2, '0')}-${plan.recipe}-${w.aId}-${w.bId}.wav`;
      fs.writeFileSync(path.join(out, file), (values.small ? smallWav : wav)(buffer, from, to));
      const at = (t: number) => Number((t - from).toFixed(2));
      index.push({
        file, type: plan.recipe, name: plan.recipeName, phase: w.phase, seed: w.seed, a: w.start === 'fail' ? 'the fail song' : w.start === 'silence' ? 'nothing' : `${a.title} · ${a.artist}`, b: `${b.title} · ${b.artist}`, aId: w.aId, bId: w.bId,
        ...(w.start ? { start: w.start, pressed: at(plan.now), pressToLanding: Number((plan.T - plan.now).toFixed(2)), bpm: Math.round(plan.b.bpm) } : {}),
        lands: at(plan.T), aLeaves: at(plan.a?.exitStart ?? plan.exitAt), aGone: at(plan.a?.stopAt ?? plan.T), bHeard: at(plan.entrance?.from ?? plan.b.startCtx), entrance: plan.entrance?.kind ?? null,
        leadIn: b.hook.leadInSec ?? null, gapBeats: plan.gapBeats, landing: plan.landing, impact: plan.impact, layers: plan.layers, tease: plan.teaseStyle, bridgeBars: plan.bridgeBars, cutsLineSec: plan.cutsLineSec ?? null, variant: plan.variant, exit: plan.exit, seconds: at(to),
      });
      fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 1)); // clip by clip: a render that is stopped keeps what it has
      console.log(file, w.start ? `${w.start} → ${b.title}, ${(plan.T - plan.now).toFixed(2)} s` : `${a.title} → ${b.title}`, type && plan.recipe !== type ? `(asked ${type})` : '');
      lab.keep([]);
      break;
    }
  }
  process.exit(0);
}
