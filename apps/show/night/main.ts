// The show process (D348, D370): one Node process runs the relay and the show engine together (plan §1.2). The relay
// serves the pages and the hub as `node relay/server.ts --dist` does; the engine is the same core as the Chrome show
// page's (engine/src/runtime/), on node-web-audio-api's AudioContext, reading its media through the relay's route
// table, keeping its journal in files under <home>, rendering the Blend with WebAssembly Rubber Band in worker
// threads, and talking to the hub in-process. The projector is a display page (/stage/ until M5's /projector/).
//   node apps/show/night/main.ts [--home DIR] [--port 5174] [--lan] [--host ADDR] [--repertoire NAME|PATH] [--test]
//     [--fresh] [--continue] [--mute] [--auto 0|1] [--pace SEC] [--queue ID,ID,…] [--sink ID|default|none]
//     [--device-latency-ms MS] [--dist] [--dist-dir PATH] [--token TOKEN] [--started-at-ms MS]
// --home: where the engine keeps its journal (<home>/engine/<repertoire>/; the music sets' places are in it; default
//   ~/Library/Application Support/Quina). Given (the Mac app always gives it), the engine and the relay also write the
//   activity log there (<home>/activity/, tools/activity/README.md); a run on the default home writes none. --fresh: a
//   new Game, once (a restart after a crash omits it); the process
//   says `gameStarted` once that Game's first journal entry is stored. --continue («Continua la partida», the cloud having
//   a Game): the later of this laptop's Game and the cloud link's copy of the cloud's, once (a restart after a crash omits
//   it: this laptop's own, then); with nothing to resume the process exits instead of starting a new Game. --queue: a fixed Queue for test shows (it
//   bypasses the Shuffle and keeps the journal in memory). --sink: the output device (enumerateDevices' id), the
//   system's default (the default), or none (nothing reaches a speaker; the clock runs). --device-latency-ms: the
//   output device's own delay (CoreAudio's stream latency), which the supervisor will pass. The pages are always the
//   build's (--dist is accepted for the relay's command line; --dist-dir picks another build). --started-at-ms: when the
//   show this process continues started (epoch ms; the supervisor passes it on a restart, E1, and a test mode's new
//   Game), so `ready`'s startedAtMs, the app's «En marxa fa …», stays the show's start; without it, this process's.
// It runs on its own (D374): the supervisor (apps/mac/supervisor) starts it detached and talks to it over its socket,
// <home>/show.sock (night/ipc.ts's messages); its pid is in <home>/show.pid, one show per home. A supervisor that goes
// leaves it playing, and a new one reattaches. It stops only on the supervisor's `shutdown`, SIGTERM or SIGINT. It says
// `heartbeat` every second: a show that says nothing for 8 s is hung, and the supervisor kills and restarts it (E1); so
// is one that says its audio clock is stalled (`audioStall`) for 15 s and still is 10 s after «Torna a engegar el so».
import { SpotifyController } from './spotify/controller.ts';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { BlendRenderer } from '../engine/src/audio/blend.ts';
import { isRecord } from '../engine/src/audio/loader.ts';
import { WasmBlendRenderer } from '../engine/src/audio/stretch/wasm-renderer.ts';
import { createShowContext, describe, Output, outputDevices, parseSink, startSink, type SinkChoice } from '../engine/src/hosts/node/audio.ts';
import { NodeClock } from '../engine/src/hosts/node/clock.ts';
import { FileStore } from '../engine/src/hosts/node/file-store.ts';
import { mediaFetch } from '../engine/src/hosts/node/media-fetch.ts';
import { createEngine, NothingToContinue } from '../engine/src/runtime/engine.ts';
import { mediaRoutes } from '../relay/media-routes.ts';
import { secureDir } from '../relay/secure.ts';
import { relayCli, relayOptions, startRelay } from '../relay/server.ts';
import { REPO } from '../relay/repertoire.ts';
import { ActivityLog } from './activity-log.ts';
import { NOTHING_TO_CONTINUE_EXIT, SHOW_HEARTBEAT_MS, audioStallOf, continuedFrom, listenUnix, readDown, readLines, showSocketFile, takeShowLock, writeLine, type ShowDown, type ShowUp } from './ipc.ts';
import { nodeStretchPool } from './stretch-pool.ts';

/** The limiter's look-ahead in node-web-audio-api 2.3.0 (384 frames at 48 kHz, measured; Chrome's is 6 ms). */
const NODE_LIMITER_LOOKAHEAD_SEC = 0.008;
const LEVEL_EVERY_MS = 100;

const cli = relayCli(process.argv.slice(2));
const startedAtMs = continuedFrom(Number(cli.value('--started-at-ms', '')), Date.now());
const flag = (name: string) => cli.args.includes(name);
/** The supervisors connected to the show's socket: each hears everything the show says. */
const supervisors = new Set<net.Socket>();
const up = (message: ShowUp): void => {
  for (const socket of supervisors) writeLine(socket, message);
};
const fail = (message: string, code = 1): never => {
  console.error(`show: ${message}`);
  up({ type: 'error', message });
  process.exit(code);
};

const homeArg = cli.value('--home', '');
const home = path.resolve(homeArg || path.join(os.homedir(), 'Library', 'Application Support', 'Quina'));
const lock = takeShowLock(home);
if (!lock.ok) {
  console.error(`show: another show process (pid ${lock.pid}) runs for ${home}`);
  process.exit(3);
}
const releaseLock = lock.release;
process.on('exit', releaseLock);
const fresh = flag('--fresh');
const continueGame = flag('--continue');

// The supervisors' socket, open from the start so a supervisor waiting for `ready` hears a failure too. Once the engine
// runs, each one hears where the show is as it connects, then everything the show says.
let started: { hello: () => ShowUp[]; onDown: (message: ShowDown) => Promise<void> } | null = null;
const socketServer = net.createServer((socket) => {
  supervisors.add(socket);
  socket.on('close', () => supervisors.delete(socket));
  socket.on('error', () => supervisors.delete(socket));
  readLines(socket, (raw) => {
    const message = readDown(raw);
    if (!message) return;
    if (started) void started.onDown(message);
    else if (message.id) writeLine(socket, { type: 'ack', id: message.id, ok: false, message: 'the show is starting' });
  });
  for (const message of started?.hello() ?? []) writeLine(socket, message);
});
fs.rmSync(showSocketFile(home), { force: true });
await listenUnix(socketServer, showSocketFile(home));
fs.chmodSync(showSocketFile(home), 0o600);
// The supervisor's watchdog: a main thread that stops (30 Nov: blocked in node-web-audio-api) stops these too.
const heartbeat = setInterval(() => up({ type: 'heartbeat' }), SHOW_HEARTBEAT_MS);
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
// The activity log (tools/activity/README.md): the engine's rows and the relay's, each in its own file, with --home only.
const engineActivity = homeArg ? new ActivityLog({ home, src: 'engine' }) : null;
const relayActivity = homeArg ? new ActivityLog({ home, src: 'relay' }) : null;
engineActivity?.write({
  kind: 'engine.started', version: appVersion(), node: process.version, repertoire: repertoire.name, sink: sinkName(sink), deviceLatencyMs, fresh, continued: continueGame,
  test: flag('--test'), mute: flag('--mute'), auto: cli.value('--auto', '1') !== '0', pace, fixedQueue: queue != null,
  // A restart of a show already running (the supervisor's E1, a test mode's new Game): when that show started.
  continuesFromMs: cli.value('--started-at-ms', '') ? startedAtMs : null,
});
const routeBinary = path.resolve(path.dirname(process.execPath), '../Resources/app/connect-route');
const hasSpotifyRoute = fs.existsSync(routeBinary) && !flag('--mute');
let spotify: SpotifyController | undefined;
let relay: Awaited<ReturnType<typeof startRelay>>;
try {
  relay = await startRelay({ ...options, activity: relayActivity, secureDir: secureDir(home),
    spotify: hasSpotifyRoute ? (req, res) => {
      if (!spotify) res.writeHead(503).end();
      else void spotify.serve(req, res);
    } : undefined });
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
  throw error;
}

// The engine's host.
globalThis.fetch = mediaFetch({ routes: mediaRoutes(repertoire), repertoire: repertoire.name });
// A chosen device that isn't plugged in yet: the show starts on no device and moves onto it once it is listed (E7).
const startOn = startSink(sink, await outputDevices().catch(() => []));
if (startOn.kind !== sink.kind) console.warn(`audio output: ${describe(sink)} is not listed: starting on no device until it is`);
const ctx = createShowContext(startOn);
const output = new Output(ctx, sink, { playing: startOn });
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
    activity: engineActivity,
    vitals: () => {
      const s = output.status();
      return {
        jsHeapMB: Math.round(process.memoryUsage().heapUsed / 1e6),
        longTasks: 0,
        rssMB: Math.round(process.memoryUsage.rss() / 1e6),
        output: {
          sink: sinkName(s.playing), lost: s.lost, underrunEvents: s.underrunEvents, underrunSec: round3(s.underrunSec), lastUnderrunAtMs: s.lastUnderrunAtMs,
          renderLoad: round3(s.renderLoad), renderPeak: round3(s.renderPeak),
        },
      };
    },
  },
  {
    fresh,
    continueGame,
    queue,
    journal: queue == null,
    auto: cli.value('--auto', '1') !== '0',
    pace,
    cards: '',
    mute: flag('--mute'),
    reducedMotion: false,
  },
);
const { core } = engine;
if (hasSpotifyRoute) {
  const controller = spotify = new SpotifyController(core, routeBinary, () => {
    const current = output.status().playing;
    if (current.kind === 'none') return null;
    if (current.kind === 'default') return '';
    return output.listed().find(d => d.id === current.id)?.label ?? null;
  });
  const protect = (run: () => void) => {
    try { run(); }
    catch (error) {
      console.warn('Spotify disabled', error);
      controller.local('S’ha desactivat Spotify.', 0);
    }
  };
  engine.onEffect(e => protect(() => controller.effect(e)));
  let lastStatus = '';
  setInterval(() => protect(() => {
    controller.tick();
    const status = controller.status();
    const key = JSON.stringify(status);
    if (key !== lastStatus) { up({ type: 'spotify', status }); lastStatus = key; }
  }), 120).unref();
}

// The output: a device change moves the clock's mapping, so the drum is sent again with the new times (D277).
clock.onRemapped = () => core.drumChanged();
ctx.addEventListener('sinkchange', () => {
  clock.restart();
  console.log(`audio output: now ${describe(output.status().playing)}`);
  sendDevices();
});
output.onDevices = () => sendDevices();
function devicesMessage(): ShowUp {
  const s = output.status();
  return { type: 'devices', devices: [...output.listed()], sink: sinkName(s.playing), lost: s.lost };
}
function sendDevices(): void {
  up(devicesMessage());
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
    // testReset (rehearsal test runs): the page reloads itself with fresh=1; the supervisor restarts this process with --fresh.
    console.log('testReset: asking the supervisor to restart the show with --fresh');
    up({ type: 'testReset' });
  }
});
// The decoded audio paged out (engine.health `pagedOut`): said once each time it starts, in the log.
let pagedOut = false;
// The audio clock's watchdog (D284), from the state the engine emits: the supervisor hears each change, and restarts the
// sound, then the show, when it stays stalled (apps/mac/supervisor/children/show-watch.ts StallWatch).
let audioStalledSinceMs: number | null = null;
core.bus.on((message, { local }) => {
  if (!local || !isRecord(message)) return;
  if (message.type === 'state') {
    const since = audioStallOf(message);
    if (since === audioStalledSinceMs) return;
    audioStalledSinceMs = since;
    up({ type: 'audioStall', sinceMs: since });
    return;
  }
  if (message.type !== 'engine.health') return;
  up({ type: 'health', health: message as never });
  if (message.pagedOut === true && !pagedOut) console.warn(`show: the decoded audio is paged out (resident ${String(message.rssMB)} MB, decoded ${String(message.decodedMB)} MB): this Mac is short of memory and the sound may break up; close other apps`);
  pagedOut = message.pagedOut === true;
});

// The output's level, for the app's meter: the graph's last node, before any mute.
const meter = ctx.createAnalyser();
meter.fftSize = 2048;
core.graph.output.connect(meter);
const frame = new Float32Array(meter.fftSize);
const levelTimer = setInterval(() => {
  if (supervisors.size === 0) return;
  meter.getFloatTimeDomainData(frame);
  let peak = 0;
  let sum = 0;
  for (const v of frame) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  const db = (x: number) => (x > 0 ? Math.round(20 * Math.log10(x) * 10) / 10 : null);
  up({ type: 'level', peakDb: db(peak), rmsDb: db(Math.sqrt(sum / frame.length)) });
}, LEVEL_EVERY_MS);

try {
  const { resumed } = await engine.start();
  gameKnown = resumed ? (core.show?.gameId ?? null) : null;
  announceGame();
  if (resumed) console.log(`show: resumed ${resumed.from === 'cloud' ? 'from the cloud' : 'from this laptop'}: round ${resumed.round.number}, song ${resumed.round.position + 1}`);
} catch (error) {
  fail(`the engine did not start: ${error instanceof Error ? error.message : String(error)}`, error instanceof NothingToContinue ? NOTHING_TO_CONTINUE_EXIT : 1);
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
const ready = (): ShowUp => ({
  type: 'ready', pid: process.pid, port: relay.port, lan, token: relay.token, repertoire: repertoire.name, test: flag('--test'), startedAtMs,
  gameId: journaledGame ?? gameKnown ?? null,
  // A fresh start whose new Game has no journal entry yet: a restart now must start it fresh again.
  freshPending: fresh && journaledGame == null,
});
up(ready());
sendDevices();

// ---- the supervisor's messages, and the way out ------------------------------------------------------------
let stopping = false;
async function shutdown(code = 0): Promise<void> {
  spotify?.shutdown();
  if (stopping) return;
  stopping = true;
  clearInterval(levelTimer);
  clearInterval(heartbeat);
  engine.activity?.flush();
  engine.calibrate(null);
  for (const socket of supervisors) socket.end();
  socketServer.close();
  fs.rmSync(showSocketFile(home), { force: true });
  releaseLock();
  clock.stop();
  output.stop();
  pool.close();
  // The relay waits for its sockets to close; pages left open (a projector, a console) must not hold the way out.
  await Promise.race([relay.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2000))]);
  await ctx.close().catch(() => {});
  process.exit(code);
}

async function onDown(message: ShowDown): Promise<void> {
  const ack = (ok: boolean, text?: string) => message.id && up({ type: 'ack', id: message.id, ok, ...(text ? { message: text } : {}) });
  switch (message.type) {
    case 'spotify':
      if (!spotify) return void ack(false, 'Spotify no està disponible.');
      try {
        spotify.configure(message.command);
        up({ type: 'spotify', status: spotify.status() });
        ack(true);
      } catch (error) { ack(false, error instanceof Error ? error.message : 'Revisa Spotify.'); }
      return;
    case 'setOutput':
      try {
        // The new device's own latency first, so the clock's next estimate after the switch carries it.
        if (message.deviceLatencyMs !== undefined) clock.deviceLatencySec = message.deviceLatencyMs / 1000;
        await output.set(parseSink(message.sink));
        ack(true);
      } catch (error) {
        ack(false, error instanceof Error ? error.message : String(error));
      }
      return;
    case 'restartAudio':
      try {
        await output.restart();
        console.log(`audio output: restarted, now ${describe(output.status().playing)}`);
        ack(true);
      } catch (error) {
        ack(false, error instanceof Error ? error.message : String(error));
      }
      return;
    case 'calibrate': {
      const r = engine.calibrate(message.screenId);
      if (r.ok) console.log(message.screenId ? `calibration: clicks for ${message.screenId}` : 'calibration: stopped');
      return void ack(r.ok, r.ok ? undefined : r.reason);
    }
    case 'shutdown':
      ack(true);
      return shutdown(0);
  }
}

started = { hello: () => [ready(), devicesMessage(), ...(spotify ? [{ type: 'spotify', status: spotify.status() } as const] : []), ...(audioStalledSinceMs !== null ? [{ type: 'audioStall', sinceMs: audioStalledSinceMs } as const] : [])], onDown };
process.on('SIGTERM', () => void shutdown(0));
process.on('SIGINT', () => void shutdown(0));
process.on('uncaughtException', (error) => {
  console.error('show: uncaught', error);
  up({ type: 'error', message: String(error instanceof Error ? error.stack ?? error.message : error) });
});

/** The Mac app's version (apps/mac/package.json), or null where it can't be read. */
function appVersion(): string | null {
  try {
    const json: unknown = JSON.parse(fs.readFileSync(path.join(REPO, 'apps', 'mac', 'package.json'), 'utf8'));
    return isRecord(json) && typeof json.version === 'string' ? json.version : null;
  } catch {
    return null;
  }
}
function sinkName(choice: SinkChoice): string {
  return choice.kind === 'device' ? choice.id : choice.kind;
}
function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}
