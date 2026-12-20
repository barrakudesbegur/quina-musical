// The whole engine as the show process runs it (runtime/engine.ts: its core, the machine, every effect's audio, the
// 25 ms loop), on node-web-audio-api's OfflineAudioContext instead of a speaker, with the night's repertoire read
// through the relay's route table (support/node-audio.ts). No relay: the test sends the commands. The render runs far
// ahead of the wall clock: it suspends every 25 ms of the context's time, where the test's script and the engine's loop
// run, and waits for the fetches and decodes they started before it resumes, so a decode takes no context time. The night
// starts as the presenters start it (round 1's intro, its Shuffle); the script runs from the end of the Shuffle on.
import { makeCommand, type CommandArgs, type CommandName } from '@quina/protocol';
import { createEngine, type Engine } from '../../engine/src/runtime/engine.ts';
import type { EngineHost } from '../../engine/src/runtime/host.ts';
import type { EngineCore } from '../../engine/src/runtime/core.ts';
import { allSets } from '../../engine/src/runtime/core.ts';
import type { BlendRenderer } from '../../engine/src/audio/blend.ts';
import type { Effect, Show } from '../../engine/src/show/show.ts';
import { ENGINE, FLOW } from '../../engine/src/config.ts';
import { seededRandom } from '../../engine/src/rng.ts';
import { SuspendRaced } from '../../engine/src/offline-render.ts';
import { NODE_GRAPH, SR, channelsOf, seedMathRandom, useNightMedia } from './node-audio.ts';

/** Epoch ms at context time 0. */
const EPOCH_MS = 1_800_000_000_000;
const STEP_SEC = ENGINE.taskIntervalMs / 1000;
const noBlend: BlendRenderer = { render: () => Promise.reject(new Error('no Blend renders offline')) };

/** The engine during a render: what a test's script reads and does at each step. */
export interface EngineRun {
  readonly engine: Engine;
  readonly core: EngineCore;
  readonly show: Show;
  readonly ctx: OfflineAudioContext;
  /** Every effect the engine carried out, with the context time it came at. */
  readonly effects: { at: number; effect: Effect }[];
  /** What the engine logged (warnings and errors included). */
  readonly log: string[];
  /** A console's command, now. */
  send<C extends CommandName>(cmd: C, ...fields: CommandArgs<C>): void;
}

export interface EngineRenderOptions {
  /** How long the render goes on once round 1's Shuffle is over (the script's time). */
  seconds: number;
  /** Round 1's Queue (a fixed test Queue, as `--queue`, drawn at its Shuffle). */
  queue: number[];
  /** The machine's randomness (the plans, the Phase), seeded. */
  seed?: number;
  auto?: boolean;
  phase?: import('@quina/protocol').PhaseName | null;
  /** Rendered channels: 1 (mono, half the memory of a long render) or 2. */
  channels?: number;
  /** Runs at every step from the end of round 1's Shuffle on, before the engine's loop, with the context time; it may
   * wait (the render waits too). */
  script: (run: EngineRun, now: number) => void | Promise<void>;
}

/** fetch and decodeAudioData counted while they run, so a step can wait until nothing the engine asked for is pending. */
export function inFlight(ctx: OfflineAudioContext): { settle(): Promise<void> } {
  let pending = 0;
  const track = <T>(p: Promise<T>): Promise<T> => {
    pending++;
    return p.finally(() => pending--);
  };
  const fetch = globalThis.fetch;
  globalThis.fetch = (input, init) => track(fetch(input, init).then(async (r) => {
    // The body is read in the same count: a Response whose bytes are still coming is not settled.
    const bytes = await r.arrayBuffer();
    return new Response(bytes, { status: r.status, statusText: r.statusText, headers: r.headers });
  }));
  const decode = ctx.decodeAudioData.bind(ctx);
  Object.defineProperty(ctx, 'decodeAudioData', { value: (data: ArrayBuffer) => track(decode(data)) });
  const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
  return {
    async settle() {
      // What settles may start more (a decode after its fetch, stems after a song): until a few turns stay quiet.
      for (let quiet = 0; quiet < 3; ) {
        await turn();
        quiet = pending === 0 ? quiet + 1 : 0;
      }
    },
  };
}

/**
 * Render `seconds` of the engine on the night's repertoire. Throws SuspendRaced when node-web-audio-api refused one of
 * the suspends asked before the render (tests/support/offline.ts renderWithSuspends renders it again).
 */
export async function renderEngine({ seconds, queue, seed = 1, auto = false, phase = null, channels: channelCount = 1, script }: EngineRenderOptions): Promise<{ channels: Float32Array[]; run: EngineRun }> {
  useNightMedia();
  const restoreRandom = seedMathRandom(seed);
  try {
    // The intro and the Shuffle's animation come first.
    const total = seconds + FLOW.shuffleSec + 1;
    const ctx = new OfflineAudioContext(channelCount, Math.round(total * SR), SR);
    const flight = inFlight(ctx);
    const log: string[] = [];
    const line = (level: string) => (...data: unknown[]) => void log.push(`${ctx.currentTime.toFixed(3)} ${level} ${data.map((d) => (d instanceof Error ? d.message : typeof d === 'string' ? d : JSON.stringify(d))).join(' ')}`);
    const host: EngineHost = {
      ctx: ctx as unknown as AudioContext,
      clock: { audible: () => ctx.currentTime, ctxToEpochMs: (t) => EPOCH_MS + t * 1000, latencyMs: () => ({ outputLatencyMs: 0, baseLatencyMs: 0 }), extraLatencySec: 0 },
      processingLatencySec: NODE_GRAPH.processingLatencySec,
      storage: null,
      transport: { connected: false, connect() {}, send: () => false },
      blendRenderer: noBlend,
      log: { info: line('info'), warn: line('warn'), error: line('error') },
      nowMs: () => EPOCH_MS + ctx.currentTime * 1000,
    };
    const engine = createEngine(host, { fresh: true, queue, journal: false, auto, pace: null, cards: '', mute: false, reducedMotion: true });
    const effects: EngineRun['effects'] = [];
    engine.onEffect((effect) => effects.push({ at: ctx.currentTime, effect }));
    await engine.boot();
    const { core } = engine;
    const show = core.show;
    if (!show) throw new Error('the engine did not boot');
    // The machine's draws seeded, so a render is the same every time.
    show.env.random = seededRandom(seed);
    if (phase) show.phaseName = () => phase;
    // What boot loads without waiting (the fanfares and effects, the music sets), loaded before the render starts.
    await Promise.all([core.graph.loadSamples(ENGINE.stingers, '/stingers/'), core.graph.loadSamples(ENGINE.fxSamples), ...allSets(core).map((p) => p.prepare())]);
    await flight.settle();
    // The night's start as the presenters make it: the doors, round 1's intro (its music: the doors' set gives way),
    // its Shuffle; the script starts once the Shuffle's animation has left the round in play.
    core.run(show.command(makeCommand('unlock')));
    core.run(show.command(makeCommand('roundIntro', { number: 1 })));
    core.run(show.command(makeCommand('newRound', { number: 1 })));
    const run: EngineRun = {
      engine, core, show, ctx, effects, log,
      send: (cmd, ...fields) => core.run(show.command({ ...makeCommand(cmd, ...fields), reqId: `test-${cmd}` })),
    };
    let refused: string | null = null;
    let failure: unknown = null;
    let started = false;
    const quantum = 128 / SR;
    for (let k = 1; k * STEP_SEC < total - 2 * quantum; k++) {
      const at = Math.ceil((k * STEP_SEC) / quantum - 1e-9) * quantum;
      ctx.suspend(at).then(async () => {
        try {
          if (failure == null) {
            if (show.scene === 'play' || started) {
              started = true;
              await script(run, ctx.currentTime);
            }
            engine.tick();
            await flight.settle();
          }
        } catch (error) {
          failure ??= error;
        }
        await ctx.resume();
      }, (error: unknown) => {
        refused ??= `suspend(${at.toFixed(4)}) refused: ${String(error)}`;
      });
    }
    const rendered = await ctx.startRendering();
    if (failure != null) throw failure;
    if (refused) throw new SuspendRaced(refused);
    return { channels: channelsOf(rendered), run };
  } finally {
    restoreRandom();
  }
}
