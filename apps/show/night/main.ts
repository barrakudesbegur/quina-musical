// The show process (D348, D370): one Node process runs the relay and the show engine together (plan §1.2). The relay
// serves the pages and the hub as `node relay/server.ts --dist` does; the engine is the same core as the Chrome show
// page's (engine/src/runtime/), on node-web-audio-api's AudioContext, reading its media through the relay's route
// table, keeping its journal in files under <home>, rendering the Blend with WebAssembly Rubber Band in worker
// threads, and talking to the hub in-process. The projector is a display page (/stage/ until M5's /projector/).
//   node apps/show/night/main.ts [--home DIR] [--port 5174] [--lan] [--host ADDR] [--repertoire NAME|PATH] [--test]
//     [--fresh] [--mute] [--auto 0|1] [--pace SEC] [--queue ID,ID,…] [--sink ID|default|none]
//     [--device-latency-ms MS] [--dist] [--dist-dir PATH] [--token TOKEN]
// --home: where the engine keeps its journal and the music sets' cursors (<home>/engine/<repertoire>/; default
//   ~/Library/Application Support/Quina). --fresh: a new Game, once (a restart after a crash omits it); the process
//   says `gameStarted` once that Game's first journal entry is stored. --queue: a fixed Queue for test shows (it
//   bypasses the Shuffle and keeps the journal in memory). --sink: the output device (enumerateDevices' id), the
//   system's default (the default), or none (nothing reaches a speaker; the clock runs). --device-latency-ms: the
//   output device's own delay (CoreAudio's stream latency), which the supervisor will pass. The pages are always the
//   build's (--dist is accepted for the relay's command line; --dist-dir picks another build).
// Forked with IPC by the supervisor (apps/mac/supervisor), it speaks night/ipc.ts's messages; it exits when the channel
// closes, on SIGTERM or SIGINT, and on `shutdown`.
import os from 'node:os';
import path from 'node:path';
import type { BlendRenderer } from '../engine/src/audio/blend.ts';
import { isRecord } from '../engine/src/audio/loader.ts';
import { WasmBlendRenderer } from '../engine/src/audio/stretch/wasm-renderer.ts';
import { createShowContext, describe, Output, parseSink, type SinkChoice } from '../engine/src/hosts/node/audio.ts';
import { NodeClock } from '../engine/src/hosts/node/clock.ts';
import { FileStore } from '../engine/src/hosts/node/file-store.ts';
import { mediaFetch } from '../engine/src/hosts/node/media-fetch.ts';
import { createEngine } from '../engine/src/runtime/engine.ts';
import { mediaRoutes } from '../relay/media-routes.ts';
import { relayCli, relayOptions, startRelay } from '../relay/server.ts';
import { readDown, type ShowDown, type ShowUp } from './ipc.ts';
import { nodeStretchPool } from './stretch-pool.ts';

/** The limiter's look-ahead in node-web-audio-api 2.3.0 (384 frames at 48 kHz, measured; Chrome's is 6 ms). */
const NODE_LIMITER_LOOKAHEAD_SEC = 0.008;
const LEVEL_EVERY_MS = 100;

const cli = relayCli(process.argv.slice(2));
const flag = (name: string) => cli.args.includes(name);
const ipc = typeof process.send === 'function';
const up = (message: ShowUp): void => {
  if (ipc) process.send?.(message);
};
const fail = (message: string): never => {
  console.error(`show: ${message}`);
  up({ type: 'error', message });
  process.exit(1);
};

const home = path.resolve(cli.value('--home', path.join(os.homedir(), 'Library', 'Application Support', 'Quina')));
const queueArg = cli.value('--queue', '');
const queue = queueArg ? queueArg.split(',').map(Number).filter(Number.isInteger) : null;
const paceArg = cli.value('--pace', '');
const pace = paceArg ? Number(paceArg) : null;
if (pace != null && !Number.isFinite(pace)) fail(`--pace ${paceArg}: not a number of seconds`);
const sink: SinkChoice = parseSink(cli.value('--sink', 'default'));
const deviceLatencyMs = Number(cli.value('--device-latency-ms', '0'));
if (!Number.isFinite(deviceLatencyMs) || deviceLatencyMs < 0) fail('--device-latency-ms: a number of milliseconds');

// The relay: the pages always from the build (never Vite on the night).
const options = relayOptions(cli, { dist: true });
const repertoire = options.repertoire;
let relay: Awaited<ReturnType<typeof startRelay>>;
try {
  relay = await startRelay(options);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
  throw error;
}

// The engine's host.
globalThis.fetch = mediaFetch({ routes: mediaRoutes(repertoire), repertoire: repertoire.name });
const ctx = createShowContext(sink);
const output = new Output(ctx, sink);
const clock = new NodeClock(ctx, { deviceLatencySec: deviceLatencyMs / 1000 });
clock.start();
const pool = await nodeStretchPool();
const wasmBlend = new WasmBlendRenderer(ctx, pool);
/** The Blend's renders, each said in the log with how long it took (the relay's stretch.py said so on the page). */
const blendRenderer: BlendRenderer = {
  async render(request) {
    const t0 = performance.now();
    const what = `B ${request.songId}/${request.hookId} at ${request.toBpm.toFixed(1)} BPM`;
    try {
      const rendered = await wasmBlend.render(request);
      console.log(`show: Blend ${what}: rendered in ${Math.round(performance.now() - t0)} ms`);
      return rendered;
    } catch (error) {
      console.warn(`show: Blend ${what}: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  },
};
const engine = createEngine(
  {
    ctx,
    clock,
    processingLatencySec: NODE_LIMITER_LOOKAHEAD_SEC,
    storage: new FileStore(path.join(home, 'engine', repertoire.name)),
    transport: relay.inProcess(),
    blendRenderer,
    log: console,
    nowMs: () => Date.now(),
    vitals: () => {
      const s = output.status();
      return {
        jsHeapMB: Math.round(process.memoryUsage().heapUsed / 1e6),
        longTasks: 0,
        rssMB: Math.round(process.memoryUsage.rss() / 1e6),
        output: { sink: sinkName(s.playing), lost: s.lost, underrunEvents: s.underrunEvents, renderLoad: round3(s.renderLoad), renderPeak: round3(s.renderPeak) },
      };
    },
  },
  {
    fresh: flag('--fresh'),
    queue,
    journal: queue == null,
    auto: cli.value('--auto', '1') !== '0',
    pace,
    phase: null,
    cards: '',
    mute: flag('--mute'),
    reducedMotion: false,
  },
);
const { core } = engine;

// The output: a device change moves the clock's mapping, so the drum is sent again with the new times (D277).
clock.onRemapped = () => core.drumChanged();
ctx.addEventListener('sinkchange', () => {
  clock.restart();
  console.log(`audio output: now ${describe(output.status().playing)}`);
  sendDevices();
});
output.onDevices = () => sendDevices();
function sendDevices(): void {
  const s = output.status();
  up({ type: 'devices', devices: [...output.listed()], sink: sinkName(s.playing), lost: s.lost });
}

// What the supervisor hears: health as the engine says it, and the new Game's id once it is stored.
let gameKnown: string | null | undefined; // undefined until the engine has started (then a resumed Game's id, or null)
let journaledGame: string | null = null;
const announceGame = () => {
  if (gameKnown === undefined || journaledGame == null || journaledGame === gameKnown) return;
  gameKnown = journaledGame;
  up({ type: 'gameStarted', gameId: journaledGame });
};
engine.onEffect((effect) => {
  if (effect.type === 'journal') {
    journaledGame = effect.entry.gameId;
    announceGame();
  } else if (effect.type === 'startTransition') {
    // The show page's HUD line, in the log: what this transition plays.
    const p = effect.plan;
    const lands = (p.T - clock.audible()).toFixed(2);
    console.log(`show: plan ${p.id} ${p.recipe} ${p.recipeName} ${p.phase}${p.blend ? `, Blend ${p.blend.bars} bars @ ${p.blend.toBpm.toFixed(1)}` : ''}, landing ${p.landing}, D ${p.D.toFixed(2)} s, lands in ${lands} s`);
  } else if (effect.type === 'reloadFresh') {
    // testReset (rehearsal test runs): the page reloads itself with fresh=1; the process can't yet (M8's supervisor).
    console.warn('testReset: restart the show process with --fresh for a new Game');
    up({ type: 'error', message: 'testReset: restart the show with --fresh for a new Game' });
  }
});
core.bus.on((message, { local }) => {
  if (local && isRecord(message) && message.type === 'engine.health') up({ type: 'health', health: message as never });
});

// The output's level, for the app's meter: the graph's last node, before any mute.
const meter = ctx.createAnalyser();
meter.fftSize = 2048;
core.graph.output.connect(meter);
const frame = new Float32Array(meter.fftSize);
const levelTimer = ipc ? setInterval(() => {
  meter.getFloatTimeDomainData(frame);
  let peak = 0;
  let sum = 0;
  for (const v of frame) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  const db = (x: number) => (x > 0 ? Math.round(20 * Math.log10(x) * 10) / 10 : null);
  up({ type: 'level', peakDb: db(peak), rmsDb: db(Math.sqrt(sum / frame.length)) });
}, LEVEL_EVERY_MS) : null;

try {
  const { resumed } = await engine.start();
  gameKnown = resumed ? (core.show?.gameId ?? null) : null;
  announceGame();
  if (resumed) console.log(`show: resumed ${resumed.from === 'cloud' ? 'from the cloud' : 'from this laptop'}: round ${resumed.round.number}, song ${resumed.round.position + 1}`);
} catch (error) {
  fail(`the engine did not start: ${error instanceof Error ? error.message : String(error)}`);
}
// The machine starts locked; the show process unlocks it itself once its audio runs (the page's «Start show»).
const unlock = () => engine.send('unlock');
if (ctx.state === 'running') unlock();
else {
  ctx.addEventListener('statechange', function once() {
    if (ctx.state !== 'running') return;
    ctx.removeEventListener('statechange', once);
    unlock();
  });
  void ctx.resume();
}
const lan = (await relay.lanAddresses()).map((a) => a.address);
console.log(`show: the engine runs (${describe(output.status().playing)}${flag('--mute') ? ', muted' : ''}); its files in ${path.join(home, 'engine', repertoire.name)}`);
up({ type: 'ready', port: relay.port, lan, token: relay.token });
sendDevices();

// ---- the supervisor's messages, and the way out ------------------------------------------------------------
let stopping = false;
async function shutdown(code = 0): Promise<void> {
  if (stopping) return;
  stopping = true;
  if (levelTimer) clearInterval(levelTimer);
  clock.stop();
  output.stop();
  pool.close();
  await relay.close().catch(() => {});
  await ctx.close().catch(() => {});
  process.exit(code);
}

async function onDown(message: ShowDown): Promise<void> {
  const ack = (ok: boolean, text?: string) => message.id && up({ type: 'ack', id: message.id, ok, ...(text ? { message: text } : {}) });
  switch (message.type) {
    case 'setOutput':
      try {
        await output.set(parseSink(message.sink));
        ack(true);
      } catch (error) {
        ack(false, error instanceof Error ? error.message : String(error));
      }
      return;
    case 'shutdown':
      ack(true);
      return shutdown(0);
    case 'setScreens':
    case 'identify':
      // The supervisor says these to the relay itself, as `relay.screens` and `relay.identify` (relay/screens.ts, M5).
      return void ack(false, `${message.type}: send it to the relay as relay.${message.type === 'setScreens' ? 'screens' : 'identify'}`);
    case 'calibrate':
      return void ack(false, 'calibrate: not yet (the engine\'s calibration clicks, M8)');
  }
}

if (ipc) {
  process.on('message', (raw) => {
    const message = readDown(raw);
    if (message) void onDown(message);
  });
  process.on('disconnect', () => void shutdown(0));
}
process.on('SIGTERM', () => void shutdown(0));
process.on('SIGINT', () => void shutdown(0));
process.on('uncaughtException', (error) => {
  console.error('show: uncaught', error);
  up({ type: 'error', message: String(error instanceof Error ? error.stack ?? error.message : error) });
});

function sinkName(choice: SinkChoice): string {
  return choice.kind === 'device' ? choice.id : choice.kind;
}
function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}
