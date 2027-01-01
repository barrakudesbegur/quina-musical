// Relay: the pages, the audio and a dumb WebSocket hub. No game logic lives here; the show engine owns the state.
//   node relay/server.ts [--port 5174] [--host 0.0.0.0] [--dist [--dist-dir PATH]] [--repertoire NAME|PATH] [--test] [--review-cloud]
// `--test` (rehearsal test runs only, never on the night) lets the consoles' test tools through (relay/gate.ts).
// Pages are a Vite app (vite.config.ts): in development Vite runs here as middleware, so everything shares
// one origin; with --dist the relay serves the built dist/ instead (`npm start` builds it first) and refuses a dist
// built from other sources than these (relay/build-stamp.ts).
// The build is rooted at apps/ (vite.config.ts): the engine's pages are /show/engine/*, and /show/<page> still works.
// The repertoire (--repertoire, else $QUINA_REPERTOIRE, else the night's, NIGHT_REPERTOIRE; relay/repertoire.ts reads
// data/repertoires/<name>.json) decides what the song routes serve; the URLs are the same for every repertoire. The
// routes themselves are relay/media-routes.ts's table (the show process's engine reads the same one). Besides them:
// POST /api/stretch renders B's bars before a hook at A's tempo (tools/prep/stretch.py, the Chrome show page's Blend),
// GET/POST /api/override/<id> → its overridesDir (the audition pages save there, then analyze.py and signatures.py
// re-derive the song; with ?derive=0 it only writes the file, and POST /api/derive/<id> re-derives it: the quick review
// saves at once and derives behind), GET /api/overrides → all of them by song id, GET /api/repertoire → { name },
// GET/POST /api/transition-notes → the transition playground's verdicts, one JSON line each, appended to
// data/repertoires/<name>/transition-notes.jsonl, GET /api/review-pending, GET/PUT
// /api/plan, /ws. Every review save also goes to the local journal, and with --review-cloud to the cloud's store
// (relay/review.ts, D630), which the Mac app's «Cançons» saves to as well.
// Repertoire media is revalidated (ETag) instead of cached for a day: the same URL means another file in another repertoire.
// The hub forwards commands (@quina/protocol) to the show engine and the engine's events to everyone else. The engine is
// the Chrome show page on a WebSocket, or the show process's own engine (apps/show/night/main.ts) through
// `Relay.inProcess()`, which the hub treats as a socket from this laptop.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import {
  CARD_PRICES_PATH, CLOUD_CONSOLES_TYPE, LINK_CLOUD_TYPE, NOTICE_SET_TYPE, readSoundsSet, soundsSetMessage, PROTOCOL_VERSION, REMOTE_STATUS_TYPE, ROLES, currentLinkCloud, linkCloudMessage, makeCommand, noticeSetMessage, publicPlan, readCloudConsoles, readNoticeSet, readLinkCloud, readRemoteStatus, relaySecureMessage, remoteStatusMessage, revealedRounds, SECURE_CHECK_PATH, stampCommandFrom, withCloudConsoles,
  type LinkCloud, type RelayClients, type RelayPlan, type RemoteStatus, type RemoteStatusMessage, type Role, type ShowState,
} from '@quina/protocol';
import type { Transport, TransportHandlers } from '../engine/src/net/bus.ts';
import { distProblem } from './build-stamp.ts';
import { relayCardPrices } from './card-prices.ts';
import { TEST_MODE_BANNER, relayAcceptsCommand, relayModeMessage } from './gate.ts';
import { defaultRouteInterface, describeAddress, lanAddresses, type LanAddress } from './lan.ts';
import { insideDir, mediaRoutes, serveFile } from './media-routes.ts';
import { LaptopPlan, PLAN_BASE_HEADER, parsePlanBase, type CurrentPlan } from './plan.ts';
import { ShowStates } from './show-states.ts';
import { LatestDrum } from './drum-snapshot.ts';
import { hearsScreens, ScreensHub } from './screens.ts';
import { clockPong, relayClockMs } from './clock-ping.ts';
import { watchTablet } from './tablet-heartbeat.ts';
import { Faults } from './faults.ts';
import { RelayActivity } from './activity.ts';
import type { ActivitySink } from '../engine/src/runtime/activity.ts';
import { forProjector, projectorRewrite } from './projector.ts';
import { ReviewStore, handleReviewApi, type ReviewCloud } from './review.ts';
import { SecureAddress } from './secure.ts';
import { SECURE_WORKER, SECURE_WORKER_PATH } from './secure-worker.ts';
import { CACHE, DATA, LINK, NIGHT_REPERTOIRE, REPERTOIRE_ENV, PREP, REPO, SHOW, display, loadRepertoire, type Repertoire } from './repertoire.ts';
import { runPython } from './python.ts';

/** With --lan, how often the relay checks whether the laptop's address changed (and prints the console URL again). */
const LAN_RECHECK_MS = 10_000;

export interface RelayOptions {
  spotify?: (req: http.IncomingMessage, res: http.ServerResponse) => void;
  port: number;
  /** The address it listens on (127.0.0.1, or 0.0.0.0 with `lan`). */
  host: string;
  /** The hotspot's devices may pair (prints the console's URL on the best address). */
  lan: boolean;
  /** Serve this build folder (checked against the sources), or null for Vite in development. */
  distDir: string | null;
  repertoire: Repertoire;
  /** Rehearsal test runs only, never on the night: the test tools (TEST_COMMANDS) go through, and every socket hears
   * so (`relay.mode`). */
  test: boolean;
  /** The relay token, or null for the one kept in cache/ (made on first use). */
  token: string | null;
  /** Where the relay's activity log rows go (relay/activity.ts: who connected), or none. */
  activity?: ActivitySink | null;
  /** The cloud the review's saves go to as well (D630, `--review-cloud`: apps/cloud/.env.link's), or none. */
  reviewCloud?: ReviewCloud | null;
  /** With `lan`: the folder of the https address's certificate (relay/secure.ts, D684), or none. */
  secureDir?: string | null;
}

export interface Relay {
  readonly port: number;
  readonly token: string;
  /** The laptop's addresses now, best first (empty without `lan`). */
  lanAddresses(): Promise<LanAddress[]>;
  /** A connection to the hub from this process (the show process's engine): it counts as a socket from this laptop. */
  inProcess(): Transport;
  close(): Promise<void>;
}

/** A connection the hub talks to: a WebSocket, or the show process's engine in-process. */
interface Peer {
  pingTablet?: (sent: number) => void;
  readonly open: boolean;
  send(text: string): void;
}

/**
 * The relay token: LAN devices (tablet, admin phone, a split drum) send it in their hello; this laptop's own
 * pages need none. Kept in cache/ so a restart doesn't unpair the tablets; `--token` or QUINA_RELAY_TOKEN
 * override it.
 */
function relayToken(given: string | null): string {
  if (given) return given;
  const file = path.join(CACHE, 'relay-token');
  try {
    const stored = fs.readFileSync(file, 'utf8').trim();
    if (/^[A-Za-z0-9]{12,64}$/.test(stored)) return stored;
  } catch {}
  const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => alphabet[b % alphabet.length]).join('');
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, fresh + '\n', { mode: 0o600 });
  } catch {}
  return fresh;
}

/** A request from this machine (the show page, the preflight), not from the hotspot's LAN. */
const isLoopback = (address: string | undefined): boolean => address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
/** This machine, by loopback or by one of its own LAN addresses (the show page opened at the LAN URL). */
function isThisMachine(address: string | undefined): boolean {
  if (isLoopback(address)) return true;
  const plain = address?.replace(/^::ffff:/, '');
  return Object.values(os.networkInterfaces()).flat().some((i) => i?.address === plain);
}

const notFound = (res: http.ServerResponse) => res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');

function readBody(req: http.IncomingMessage, limit = 1 << 20): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) reject(new Error('body too large'));
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const PYTHON = path.join(PREP, '.venv/bin/python');

// ---- stretch renders (tools/prep/stretch.py), one at a time: B's bars before a hook at A's tempo, with stems.
interface StretchRequest {
  song: number;
  hook: string;
  toBpm: number;
  bars: number;
  afterBars: number;
}
type StretchResult = { ok: true; [key: string]: unknown } | { ok: false; reason: string; code?: number | null; log?: string };

function isStretchRequest(b: unknown): b is StretchRequest {
  if (!b || typeof b !== 'object') return false;
  const r = b as Record<string, unknown>;
  const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  return int(r.song, 1, 1e6) && typeof r.hook === 'string' && /^\d+-[a-z]+-\d+$/.test(r.hook) &&
    typeof r.toBpm === 'number' && Number.isFinite(r.toBpm) && r.toBpm > 30 && r.toBpm < 300 &&
    int(r.bars, 1, 16) && int(r.afterBars, 0, 4);
}

/**
 * /show/<page> for an engine page or file (apps/show/engine/<page>): /show/ itself, show.html, audition.html…
 * Anything else under /show/ is left alone: the test remote (/show/remote/) and Vite's own files (in development
 * Vite serves apps/show/node_modules/vite/… as /show/node_modules/…).
 */
function isEnginePath(pathname: string): boolean {
  if (!pathname.startsWith('/show/') || pathname.startsWith('/show/engine/')) return false;
  let rest: string;
  try {
    rest = decodeURIComponent(pathname.slice('/show/'.length));
  } catch {
    return false;
  }
  if (rest === '') return true;
  if (rest.split('/').includes('..')) return false;
  return fs.existsSync(path.join(SHOW, 'engine', rest));
}

/** Start the relay: it listens once this resolves. Throws when the build it should serve is missing or stale. */
export async function startRelay(opts: RelayOptions): Promise<Relay> {
  const { port: PORT, host: HOST, lan: LAN, repertoire: REPERTOIRE, test: TEST_MODE } = opts;
  const ANALYSIS_DIR = path.join(REPERTOIRE.dataDir, 'analysis');
  const resolveStatic = mediaRoutes(REPERTOIRE);
  const TOKEN = relayToken(opts.token);

  /** Run an analysis script on this relay's repertoire. */
  async function runAnalysis(script: string, argv: string[]): Promise<{ code: number | null; output: string }> {
    const { code, out, err } = await runPython(PYTHON, [path.join(PREP, script), '--repertoire', REPERTOIRE.manifest, ...argv], { cwd: REPO });
    return { code, output: `${out}${err}`.split('\n').filter((l) => !/warn/i.test(l)).join('\n').trim() };
  }

  // One song at a time: each run rewrites the repertoire's index.json whole, and the quick review goes on to the next
  // song while the one before is still deriving.
  let deriveQueue: Promise<unknown> = Promise.resolve();
  /** Re-apply a song's overrides: the analysis, then the Signature approvals. */
  function rederive(songId: number): Promise<{ code: number | null; output: string }> {
    const run = async () => {
      const song = ['--derive-only', '--song', String(songId)];
      const analysis = await runAnalysis('analyze.py', song);
      if (analysis.code !== 0) return analysis;
      const signatures = await runAnalysis('signatures.py', song);
      return { code: signatures.code, output: [analysis.output, signatures.output].filter(Boolean).join('\n') };
    };
    const job = deriveQueue.then(run, run);
    deriveQueue = job;
    return job;
  }

  /** The commit this relay runs, for a note (the transitions change from commit to commit); null outside a checkout. */
  const commit = (): Promise<string | null> => new Promise((resolve) => {
    execFile('git', ['describe', '--always', '--dirty', '--abbrev=8', '--exclude=*'], { cwd: REPO, timeout: 2000 }, (error, out) => resolve(error ? null : out.trim() || null));
  });
  /** The review's saves (relay/review.ts, D630): the files as before, the local journal, and the cloud's store with
   * --review-cloud. */
  const review = new ReviewStore({
    repertoire: REPERTOIRE,
    notesFile: path.join(DATA, 'repertoires', REPERTOIRE.name, 'transition-notes.jsonl'),
    dir: path.join(DATA, 'review'),
    cloud: () => opts.reviewCloud ?? null,
    forCloud: opts.reviewCloud != null,
    version: async () => `relay ${(await commit()) ?? 'unknown'}`,
    code: commit,
    log: (line) => console.warn(line),
  });
  if (opts.reviewCloud) {
    console.log(`review: saves go to ${opts.reviewCloud.origin} too (--review-cloud)`);
    const flush = setInterval(() => void review.flush(), 30_000);
    flush.unref();
  }

  let stretchQueue: Promise<unknown> = Promise.resolve();
  function stretchRender({ song, hook, toBpm, bars, afterBars }: StretchRequest): Promise<StretchResult> {
    const run = async (): Promise<StretchResult> => {
      const argv = [path.join(PREP, 'stretch.py'), '--repertoire', REPERTOIRE.manifest, '--song', String(song), '--hook', hook,
        '--to-bpm', String(toBpm), '--bars', String(bars), '--after-bars', String(afterBars), '--stems', '--json'];
      // No python here (no tools/prep/.venv) is a failed render, as any: the page's Blend goes without it.
      const { code, out, err } = await runPython(PYTHON, argv, { cwd: REPO, timeoutMs: 60_000 });
      if (code !== 0) return { ok: false, code, reason: code === 2 ? 'unreachable' : 'failed', log: err.split('\n').slice(-5).join('\n') };
      try {
        const r = JSON.parse(out);
        const dir = path.basename(r.dir);
        const parts = ['drums', 'bass', 'vocals', 'other', 'mix'].filter((p) => fs.existsSync(path.join(r.dir, `${p}.flac`)));
        return { ok: true, song, hookId: r.hookId, dir, parts, partGain: r.partGain, ratio: r.ratio, effectiveBpm: r.effectiveBpm,
          request: r.request, beatsPerBar: r.output?.beatsPerBar?.[0] ?? 4, timeMap: r.timeMap?.points ?? [], warnings: r.warnings ?? [],
          seconds: r.seconds };
      } catch (error) {
        return { ok: false, reason: 'badOutput', log: String(error) };
      }
    };
    const job = stretchQueue.then(run, run);
    stretchQueue = job;
    return job;
  }

  /**
   * GET and PUT /api/plan: the laptop's Game plan (relay/plan.ts). This laptop's pages, or a device paired with
   * the relay token (`authorization: Bearer <token>`). PUT saves Admin's plan on the laptop when there is no cloud
   * (checked like the cloud checks it); the cloud link uploads it once the cloud is back, if it is still the newest.
   * The answers match the cloud's /api/plan, plus `savedAtMs`.
   */
  async function handlePlanApi(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const json = (status: number, body: unknown): void => void res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
    if (!isThisMachine(req.socket.remoteAddress) && !hasToken(req.headers.authorization)) return json(403, { ok: false, errors: ['pair this device with the relay token first'] });
    if (req.method === 'GET') return json(200, PLAN.current());
    if (req.method !== 'PUT') return json(405, { ok: false, errors: ['GET or PUT'] });
    // Every save says which version it replaces: a page that never loaded the plan can't overwrite it (7.1).
    const base = parsePlanBase(req.headers[PLAN_BASE_HEADER]);
    if (base === undefined) return json(400, { ok: false, errors: [`${PLAN_BASE_HEADER}: the savedAtMs of the plan this save is based on (from GET /api/plan), or "none"`] });
    let body: unknown;
    try {
      body = JSON.parse(await readBody(req, 512 * 1024));
    } catch (error) {
      return json(400, { ok: false, errors: [`not a JSON plan of at most 512 KB: ${String(error)}`] });
    }
    const saved = PLAN.saveLocal(body, Date.now(), base);
    json(saved.ok ? 200 : saved.stale ? 409 : 400, saved);
  }

  /** Whether an `authorization` header carries the relay token. */
  function hasToken(header: string | undefined): boolean {
    const given = Buffer.from(header?.match(/^Bearer (.+)$/)?.[1] ?? '');
    const token = Buffer.from(TOKEN);
    return given.length === token.length && crypto.timingSafeEqual(given, token);
  }

  async function handleApi(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<boolean> {
    const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    // Which repertoire this relay serves: song ids only mean something within a repertoire (e.g. for keys of stored Games).
    if (url.pathname === '/api/repertoire' && req.method === 'GET') {
      json(200, { name: REPERTOIRE.name });
      return true;
    }
    if (url.pathname === '/api/stretch' && req.method === 'POST') {
      try {
        const b: unknown = JSON.parse(await readBody(req, 4096));
        if (!isStretchRequest(b)) json(400, { ok: false, reason: 'invalid' });
        else json(200, await stretchRender(b));
      } catch (error) {
        json(400, { ok: false, reason: 'invalid', log: String(error) });
      }
      return true;
    }
    // The review's saves (relay/review.ts); the song derived again by tools/prep's Python after a save.
    return handleReviewApi(review, req, res, url, async (id) => {
      const result = await rederive(id);
      const analysis: unknown = JSON.parse(await fsp.readFile(path.join(ANALYSIS_DIR, `${id}.json`), 'utf8'));
      return { ok: result.code === 0, log: result.output, analysis };
    });
  }

  // ---- pages: Vite in development, dist/ with --dist ---------------------------------------------------------
  const server = http.createServer();

  type Middleware = (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void;
  let pages: Middleware;
  let closeVite: (() => Promise<void>) | null = null;
  const DIST = opts.distDir;
  if (DIST) {
    if (!fs.existsSync(path.join(DIST, 'show/engine/show.html'))) {
      throw new Error('dist/ is missing or incomplete: run `npm start` (it builds first) or `npm run build`.');
    }
    // Never a stale build on the night (27 Nov: a test ran a dist two days older than the code).
    const stale = distProblem(DIST, REPO);
    if (stale) throw new Error(`${stale}.\nRun \`npm start\` (it builds first) or \`npm run build\`, then start again.`);
    pages = (req, res, next) => {
      const target = insideDir(DIST, new URL(req.url ?? '/', 'http://local').pathname.slice(1), 'no-store');
      if (!target) return next();
      serveFile(req, res, target).then((found) => found || next(), next);
    };
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      configFile: path.join(SHOW, 'vite.config.ts'),
      appType: 'mpa',
      server: { middlewareMode: true, hmr: false },
    });
    pages = vite.middlewares;
    closeVite = () => vite.close();
  }

  // Every page and route, for the http address and the https one alike (relay/secure.ts).
  const onRequest = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const secure = 'encrypted' in req.socket;
    if (url.pathname === SECURE_CHECK_PATH) return res.writeHead(204, { 'cache-control': 'no-store' }).end();
    if (secure && url.pathname === SECURE_WORKER_PATH) return res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }).end(SECURE_WORKER);
    if (url.pathname === '/' || url.pathname === '/show') return res.writeHead(302, { location: '/show/' }).end();
    if (url.pathname === '/admin') return res.writeHead(302, { location: '/admin/' }).end();
    // The Game plan: any paired screen may read it, and Admin may save one with no cloud (plan B).
    if (url.pathname === '/api/spotify' && opts.spotify) {
      const here = isThisMachine(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json' ||
          req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host}` || (!here && !hasToken(req.headers.authorization))) {
        res.writeHead(403).end();
        return;
      }
      return opts.spotify(req, res);
    }
    if (url.pathname === '/api/plan') return handlePlanApi(req, res);
    if (url.pathname === '/cloud/plan.json' && (req.method === 'GET' || req.method === 'HEAD')) {
      const { plan } = PLAN.current();
      if (!plan) return notFound(res);
      // This laptop's pages and paired devices get the whole plan; anyone else on the hotspot only what phones may
      // see (plan.ts publicPlan: no locked round's prizes, no cheat sheet), the rounds revealed as the show says.
      const whole = isThisMachine(req.socket.remoteAddress) || hasToken(req.headers.authorization);
      const body = whole ? plan : publicPlan(plan, revealedRounds(plan, showStates.current()?.prizes?.revealed ?? []));
      return res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
    }
    // The cards' prices on comandes: the linked cloud's, forwarded (relay/card-prices.ts), for every screen here.
    if (url.pathname === CARD_PRICES_PATH && req.method === 'GET') {
      const { status, body } = await relayCardPrices(LINK);
      return res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(body);
    }
    // The APIs rewrite hooks and render audio: only this laptop's own pages (show, audition) may call them.
    if (url.pathname.startsWith('/api/')) {
      if (!isThisMachine(req.socket.remoteAddress)) return res.writeHead(403, { 'content-type': 'text/plain' }).end('only on the show laptop');
      if (await handleApi(req, res, url)) return;
    }
    // The cloud link's folder holds the journal (the Queue, winners' names) and Admin's resume: only this laptop's
    // own pages may read it (the show page's boot check). The Game plan is public and the LAN screens need it.
    if (url.pathname.startsWith('/cloud/') && url.pathname !== '/cloud/plan.json' && !isThisMachine(req.socket.remoteAddress)) {
      return res.writeHead(403, { 'content-type': 'text/plain' }).end('only on the show laptop');
    }
    const target = resolveStatic(url.pathname);
    if (target) {
      if (!(await serveFile(req, res, target))) notFound(res);
      return;
    }
    // The projector page (D348): /projector/?screen=N is apps/stage's page (relay/projector.ts).
    const projector = projectorRewrite(req.url ?? '/');
    if (projector && 'redirect' in projector) return res.writeHead(302, { location: projector.redirect }).end();
    if (projector) req.url = projector.serve;
    // The engine's pages live at /show/engine/<page> (the build is rooted at apps/); /show/<page> keeps working.
    if (isEnginePath(url.pathname)) req.url = '/show/engine/' + req.url!.slice('/show/'.length);
    pages(req, res, () => notFound(res));
  };
  server.on('request', onRequest);

  // ---- WebSocket hub ---------------------------------------------------------------------------------------
  // Who may say what. The show engine and the cloud link run on this laptop (`show` and `cloud` are accepted only
  // from it); the hotspot's devices pair with the relay token. A socket without a valid hello hears nothing.
  // - Events come only from the show socket. The Game journal (journal.entry, journal.entries: the Queue, seeds,
  //   names) goes to the cloud link only; every other event goes to the paired remotes and the link.
  // - Commands come only from paired remotes and the link, and go to the show; `getJournal` only from the link; the test
  //   tools only with `--test`, and never from the link (relay/gate.ts).
  // - The cloud's consoles (`cloud.consoles`) come only from the link, and go out folded into `relay.clients`.
  // - So does the link's cloud (`link.cloud`: online, the phones on the feed), which goes to the paired consoles only, on
  //   change and on their hello; offline while no link is on the relay.
  // - The laptop's https address (`relay.secure`, relay/secure.ts) goes to the paired consoles only, while it works.
  // - Every paired socket hears the relay's test mode (`relay.mode`) right after its hello.
  // - The show engine's `state` is kept per show socket (relay/show-states.ts): a hello hears the latest sender's; when
  //   that engine leaves the listeners get the remaining one's (or it is asked for it), and with none left, no state.
  // - So is its latest `drum` snapshot (relay/drum-snapshot.ts, D348): a hello hears it after the state; it goes with it.
  interface Client {
    local: boolean;
    role: Role | 'unknown';
    clientId: string;
    /** The link's latest `cloud.consoles` (only on the `cloud` socket): they leave with its socket. */
    cloudConsoles: string[];
    cloudTablets: string[];
    /** The link's latest `link.cloud` (only on the `cloud` socket), null until it says. */
    linkCloud: LinkCloud | null;
  }
  const clients = new Map<Peer, Client>();
  /** The laptop's Game plan (cloud-plan.json or local-plan.json in the link folder, the newest), pushed on change. */
  const PLAN = new LaptopPlan(LINK, (current) => broadcast(planMessage(current)));
  PLAN.start();
  const wss = new WebSocketServer({ noServer: true });
  /** Each show engine's last state, by socket: the consoles hear the latest sender's, and never a closed one's. */
  const showStates = new ShowStates<Peer>();
  /** The show engine's latest `drum` snapshot, for a page that connects later. */
  const latestDrum = new LatestDrum<Peer>();
  /** The projector screens' names and delays, and «Identifica» (relay/screens.ts, D349). */
  const screens = new ScreensHub();
  /** What a handler threw, logged once per kind; its message is dropped (relay/faults.ts). */
  const faults = new Faults();
  /** Who connected and for how long, in the activity log (relay/activity.ts). */
  const activity = new RelayActivity(opts.activity ?? null);
  const LOCAL_ROLES: readonly Role[] = ['show', 'cloud'];
  const LISTENERS: readonly Role[] = ['tablet', 'admin', 'drum', 'cloud'];
  const JOURNAL_EVENTS = new Set(['journal.entry', 'journal.entries']);

  /** Whether `client` should receive a show event of this type. */
  const receives = (client: Client, type: unknown): boolean =>
    type === 'test.preview' ? TEST_MODE && client.role === 'tablet' :
    client.role !== 'unknown' && LISTENERS.includes(client.role) && (!JOURNAL_EVENTS.has(String(type)) || client.role === 'cloud');

  // Only /ws upgrades belong to the hub.
  const onUpgrade = (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    if (new URL(req.url ?? '/', 'http://local').pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      const peer: Peer = { get open() { return ws.readyState === ws.OPEN; }, send: (text) => ws.send(text) };
      const connection = attach(peer, isThisMachine(req.socket.remoteAddress));
      // A targeted ping is independent of the slower dead-socket cleanup. Only the
      // socket that answered can vouch for its own client ID.
      peer.pingTablet = (sent) => ws.ping(`tablet:${sent}`);
      ws.on('pong', (data) => {
        const info = clients.get(peer);
        if (!data.length || info?.role !== 'tablet') return;
        const text = data.toString();
        if (!text.startsWith('tablet:')) return;
        const reply = JSON.stringify({ v: PROTOCOL_VERSION, type: 'relay.tabletPong', clientId: info.clientId, sent: Number(text.slice(7)) });
        for (const [other, client] of clients) if (client.role === 'show' && other.open) other.send(reply);
      });
      watchTablet(ws, () => clients.get(peer)?.role === 'tablet');
      ws.on('error', () => ws.terminate());
      ws.on('message', (data) => connection.message(String(data)));
      ws.on('close', () => connection.close());
    });
  };
  server.on('upgrade', onUpgrade);

  /** A new connection to the hub; `local` when it comes from this laptop. */
  function attach(peer: Peer, local: boolean): { message(text: string): void; close(): void } {
    const self: Client = { local, role: 'unknown', clientId: '', cloudConsoles: [], cloudTablets: [], linkCloud: null };
    clients.set(peer, self);
    const message = (data: string): void => {
      let message: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(data);
        if (!parsed || typeof parsed !== 'object') return;
        message = parsed as Record<string, unknown>;
      } catch {
        return;
      }
      try {
        handle(message);
      } catch (error) {
        faults.report({ where: 'message', role: self.role, type: message.type }, error);
      }
    };
    function handle(message: Record<string, unknown>): void {
      if (message.v !== PROTOCOL_VERSION) return; // wrong or missing protocol version
      if (message.type === 'hello') {
        const role = (ROLES as readonly unknown[]).includes(message.role) ? (message.role as Role) : null;
        const paired = local || message.token === TOKEN;
        self.role = role && (LOCAL_ROLES.includes(role) ? local : paired) ? role : 'unknown';
        self.clientId = String(message.clientId ?? '');
        if (self.role === 'unknown') return; // unpaired: it hears nothing
        // A console back after its line died (protocol line-watch.ts): the old socket may hold a press that TCP still
        // delivers, and a late «Següent» would skip a song. The id has a random part per page, so it's this same page's.
        if (isConsole(self) && self.clientId) for (const other of clients.values()) if (other !== self && isConsole(other) && other.clientId === self.clientId) other.role = 'unknown';
        activity.hello(peer, self.clientId, self.role, local ? 'laptop' : 'lan');
        if (self.role === 'show') showStates.connected(peer);
        const state = showStates.current();
        const stateText = state && receives(self, 'state') ? textFor(self, state, JSON.stringify(state)) : null;
        if (stateText) peer.send(stateText);
        const drum = latestDrum.current();
        if (drum && receives(self, 'drum')) peer.send(drum);
        for (const text of screens.hello(self.role)) peer.send(text);
        // The show's plan can start phone detection. Establish rehearsal isolation first.
        peer.send(JSON.stringify(relayModeMessage(TEST_MODE)));
        peer.send(JSON.stringify(planMessage(PLAN.current())));
        if (isConsole(self)) for (const [clientId, status] of remoteStatuses) if (clientId !== self.clientId) peer.send(JSON.stringify(status));
        if (isConsole(self)) peer.send(linkCloudText());
        if (isConsole(self) && secureAddress?.url) peer.send(JSON.stringify(relaySecureMessage(secureAddress.url)));
        broadcast(clientList());
        return;
      }
      // A console that hosts the Wii Remote reports it: kept per host, sent to the other paired consoles only.
      if (message.type === REMOTE_STATUS_TYPE) {
        if (!isConsole(self)) return;
        const status = readRemoteStatus(message);
        if (!status) return;
        // Its drops too (the remote's range, wii/drops.ts): every console's chip and the Mac app warn of them.
        const { clientId: _from, ...report } = status;
        rememberRemote(peer, self.clientId, report);
        return;
      }
      // Observations are never console commands. Only the laptop's link can deliver them, to
      // the engine alone. The engine checks game, edition, activation and printed card IDs.
      if (message.type === 'cloud.followed') {
        if (self.role !== 'cloud' || TEST_MODE) return;
        for (const [other, info] of clients) if (info.role === 'show' && other.open) other.send(JSON.stringify(message));
        return;
      }
      // The consoles connected to the cloud (D234's lock through it): kept per link socket, sent out in relay.clients.
      if (message.type === CLOUD_CONSOLES_TYPE) {
        if (self.role !== 'cloud') return;
        const ids = readCloudConsoles(message);
        if (!ids) return;
        self.cloudConsoles = ids;
        const tablets = readCloudConsoles({ ...message, ids: message.tabletIds }) ?? [];
        self.cloudTablets = tablets.filter(id => ids.includes(id));
        activity.consoles(peer, ids);
        broadcast(clientList());
        return;
      }
      // The link's cloud (the consoles' Núvol and Mòbils chips): kept per link socket, sent to the paired consoles.
      if (message.type === LINK_CLOUD_TYPE) {
        if (self.role !== 'cloud') return;
        const status = readLinkCloud(message);
        if (!status) return;
        self.linkCloud = status;
        sendLinkCloud();
        return;
      }
      // The phones' «Avís» from a console's menu (protocol notice.ts): to the cloud link(s), which take it to the cloud. Its
      // answer comes back in the link's `link.cloud`. With no link on the relay it goes nowhere (the menu says why).
      if (message.type === NOTICE_SET_TYPE || message.type === 'sounds.set') {
        if (!isConsole(self)) return;
        const notice = readNoticeSet(message);
        const sounds = readSoundsSet(message);
        if (!notice && sounds === null) return;
        const text = JSON.stringify(notice ? noticeSetMessage(notice.text) : soundsSetMessage(sounds!));
        for (const [other, info] of clients) if (info.role === 'cloud' && other.open) other.send(text);
        return;
      }
      // ---- the projector screens (D348, D349): a page's clock ping; the supervisor's screens and «Identifica».
      if (message.type === 'tablet.ping') {
        if (self.role !== 'show' || typeof message.sent !== 'number') return;
        for (const [other, info] of clients) {
          if (info.role === 'tablet' && info.clientId === message.clientId && other.open) other.pingTablet?.(message.sent);
        }
        return;
      }
      if (message.type === 'clock.ping') {
        const pong = self.role === 'unknown' ? null : clockPong(message, relayClockMs());
        if (pong) peer.send(pong);
        return;
      }
      const toScreens = screens.route(message, { role: self.role, local });
      if (toScreens) {
        if (toScreens.to === 'projectors') for (const [other, info] of clients) if (hearsScreens(info.role) && other.open) other.send(toScreens.text);
        return;
      }
      // ----
      const isCommand = message.type === 'cmd';
      if (isCommand) {
        if (!relayAcceptsCommand(message.cmd, self.role, TEST_MODE)) return;
      } else if (self.role !== 'show') return;
      if (message.type === 'state') showStates.sent(peer, message as unknown as ShowState);
      if (message.type === 'drum') latestDrum.sent(peer, JSON.stringify(message));
      // Who sent a command (D234's lock mirror): the relay's word, overwriting any a console set, so none can speak for
      // another. On the link's socket a `cloud:<id>` the cloud stamped is kept (each cloud console is its own sender),
      // else they carry the link's; a client without a clientId sends none.
      if (isCommand) stampCommandFrom(message, self.clientId, { viaCloud: self.role === 'cloud' });
      const text = JSON.stringify(message);
      let projectorText: string | null | undefined;
      for (const [other, info] of clients) {
        if (other === peer || !other.open) continue;
        if (message.type === 'test.preview' && info.clientId !== message.owner) continue;
        if (isCommand ? info.role !== 'show' : !receives(info, message.type)) continue;
        // A projector page hears only what it draws, the state redacted (relay/projector.ts), worked out once per message.
        if (info.role === 'drum' && !isCommand) projectorText ??= projectorTextOf(message, text);
        const out = info.role === 'drum' && !isCommand ? projectorText : text;
        if (out) other.send(out);
      }
    }
    const close = (): void => {
      clients.delete(peer);
      activity.closed(peer);
      try {
        showPageLeft(peer);
        // The host's remote goes with its socket: the other consoles see it disconnected.
        if (remoteHosts.get(self.clientId) === peer) {
          remoteHosts.delete(self.clientId);
          rememberRemote(null, self.clientId, { connected: false, battery: null, sinceMs: Date.now() });
        }
        broadcast(clientList());
        if (self.role === 'cloud') sendLinkCloud();
      } catch (error) {
        faults.report({ where: 'close', role: self.role, type: null }, error);
      }
    };
    return { message, close };
  }

  /** What the consoles hear of the cloud now (protocol link.cloud), from the links on the relay. */
  function linkCloudText(): string {
    return JSON.stringify(linkCloudMessage(currentLinkCloud([...clients.values()].filter((c) => c.role === 'cloud').map((c) => c.linkCloud))));
  }

  let sentLinkCloud = '';
  /** The link's cloud changed (or a link left): to the paired consoles, once per change. */
  function sendLinkCloud(): void {
    const text = linkCloudText();
    if (text === sentLinkCloud) return;
    sentLinkCloud = text;
    for (const [peer, info] of clients) if (isConsole(info) && peer.open) peer.send(text);
  }

  /**
   * A socket closed: if it was the show engine whose state the consoles hear, they get the state of the show engine still
   * connected at once, or that one is asked to resend it (`getState`; its answer goes out like any state). With none
   * left they keep "no show page" (relay.clients), and a console that says hello hears no state.
   */
  function showPageLeft(peer: Peer): void {
    latestDrum.left(peer);
    const left = showStates.left(peer);
    if (left.kind === 'replay') {
      const text = JSON.stringify(left.state);
      for (const [other, info] of clients) {
        const out = receives(info, 'state') ? textFor(info, left.state, text) : null;
        if (out && other.open) other.send(out);
      }
    } else if (left.kind === 'ask') {
      const text = JSON.stringify(makeCommand('getState'));
      for (const page of left.pages) if (page.open) page.send(text);
    }
  }

  /** What `client` hears of a show message: a projector page (role `drum`) only what it draws (relay/projector.ts). */
  function textFor(client: Client, message: unknown, text: string): string | null {
    return client.role === 'drum' ? projectorTextOf(message, text) : text;
  }

  /** A show message redacted for a projector page, or null; one it can't redact (a malformed state) is dropped. */
  function projectorTextOf(message: unknown, text: string): string | null {
    try {
      return forProjector(message, text);
    } catch (error) {
      faults.report({ where: 'projector', role: 'show', type: (message as { type?: unknown } | null)?.type }, error);
      return null;
    }
  }

  /** Paired consoles: the presenters' tablets and Admin (never the drum, the show engine or the cloud link). */
  function isConsole(client: Client): boolean {
    return client.role === 'tablet' || client.role === 'admin';
  }

  /** The last `remote.status` of each host console, replayed to every console that says hello. */
  const remoteStatuses = new Map<string, RemoteStatusMessage>();
  /** Which socket each host reported from, so only its own close marks its remote disconnected. */
  const remoteHosts = new Map<string, Peer>();

  /** Keep a host's status and send it to the other paired consoles. Private: never to the link, so never to phones. */
  function rememberRemote(from: Peer | null, clientId: string, status: RemoteStatus): void {
    const message: RemoteStatusMessage = { ...remoteStatusMessage(status), clientId };
    remoteStatuses.set(clientId, message);
    if (from) remoteHosts.set(clientId, from);
    const text = JSON.stringify(message);
    for (const [peer, info] of clients) if (peer !== from && isConsole(info) && peer.open) peer.send(text);
  }

  /** One line about the repertoire's preparation, for the start-up log. */
  function repertoireStatus(): string {
    try {
      const index: unknown = JSON.parse(fs.readFileSync(path.join(ANALYSIS_DIR, 'index.json'), 'utf8'));
      const songs = index && typeof index === 'object' && 'songs' in index && Array.isArray(index.songs) ? index.songs : [];
      return `${songs.length} songs analysed in ${display(ANALYSIS_DIR)}${REPERTOIRE.cardsJson ? '' : '; no cards (cardsJson)'}`;
    } catch {
      return `not prepared yet: no ${display(path.join(ANALYSIS_DIR, 'index.json'))} (npm run prep -- --repertoire ${REPERTOIRE.name})`;
    }
  }

  /** Who is connected: every socket, plus the consoles each cloud link reports (role `console`, `cloud:<id>`). */
  function clientList(): RelayClients {
    const all = [...clients.values()];
    const own = all.map(({ role, clientId, local }) => ({
      role, clientId, ...(!local && role === 'tablet' && { remoteTablet: true as const }),
    }));
    const links = all.filter(c => c.role === 'cloud');
    const connected = withCloudConsoles(own, links.flatMap(c => c.cloudConsoles), links.flatMap(c => c.cloudTablets));
    return { v: PROTOCOL_VERSION, type: 'relay.clients', clients: connected };
  }

  /** The Game plan for the screens (protocol RelayPlan): on hello and whenever the laptop's newest copy changes. */
  function planMessage(current: CurrentPlan): RelayPlan {
    return { v: PROTOCOL_VERSION, type: 'relay.plan', plan: current.plan, savedAtMs: current.savedAtMs };
  }

  /** To every paired socket: the show engine, the remotes and the cloud link. */
  function broadcast(message: RelayClients | RelayPlan) {
    const text = JSON.stringify(message);
    for (const [peer, info] of clients) if (info.role !== 'unknown' && peer.open) peer.send(text);
  }

  /** The laptop's addresses now, best first (relay/lan.ts). */
  const currentLan = async () => lanAddresses(os.networkInterfaces(), await defaultRouteInterface());

  /** The https address (D684), beside the http one: only with `lan`, and nothing without a certificate. */
  const secureAddress = LAN && opts.secureDir ? new SecureAddress({
    dir: opts.secureDir, host: HOST, port: PORT, request: onRequest, upgrade: onUpgrade, log: (line) => console.log(line),
    address: async () => {
      const best = (await currentLan())[0];
      return best && !best.isTunnel ? best.address : null;
    },
    offer: (url) => {
      const text = JSON.stringify(relaySecureMessage(url));
      for (const [peer, info] of clients) if (isConsole(info) && peer.open) peer.send(text);
    },
  }) : null;

  /** The console's pairing URL on the best address, and the other addresses the tablets might reach the laptop on. */
  function printLan(addresses: LanAddress[], why: string | null) {
    const [best, ...others] = addresses;
    if (why) console.log(why);
    if (!best) {
      console.log('No network address: join the hotspot or the Wi-Fi, and the console URL will be printed here.');
      return;
    }
    console.log(`Console for the presenters (pairs with the token): http://${best.address}:${PORT}/console/?t=${TOKEN}  [${describeAddress(best)}]`);
    console.log(`  (dev test remote: http://${best.address}:${PORT}/show/remote/?t=${TOKEN})`);
    if (others.length) console.log(`  other addresses of this laptop: ${others.map(describeAddress).join(', ')}`);
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });
  secureAddress?.start();
  const mode = DIST ? 'dist/' : 'Vite dev';
  console.log(`show relay (${mode}) on http://localhost:${PORT}/show/  (audition: /show/audition.html, Admin: /admin/)`);
  if (!LAN) console.log('This laptop only. Start with --lan to let the hotspot\'s tablets and phones pair.');
  console.log(`repertoire ${REPERTOIRE.name} (${display(REPERTOIRE.manifest)}): ${repertoireStatus()}`);
  let lanTimer: ReturnType<typeof setInterval> | null = null;
  void (async () => {
    if (LAN) {
      let lan = await currentLan();
      printLan(lan, null);
      // The laptop may change networks while the relay runs (a hotspot, the venue's Wi-Fi, a VPN): print the URL again.
      lanTimer = setInterval(async () => {
        const now = await currentLan();
        if (now[0]?.address === lan[0]?.address) return;
        lan = now;
        printLan(now, `The laptop's network changed (${new Date().toLocaleTimeString()}):`);
      }, LAN_RECHECK_MS);
      lanTimer.unref();
    }
    // Last, so it is what the screen shows.
    if (TEST_MODE) console.warn(TEST_MODE_BANNER);
  })();

  return {
    port: PORT,
    token: TOKEN,
    lanAddresses: async () => (LAN ? currentLan() : []),
    inProcess(): Transport {
      let open = false;
      let connection: ReturnType<typeof attach> | null = null;
      return {
        get connected() {
          return open;
        },
        connect(handlers: TransportHandlers): void {
          // The hub's frames reach the engine on a later microtask, as a socket's would: never inside the hub's own loop.
          const peer: Peer = { get open() { return open; }, send: (text) => queueMicrotask(() => handlers.message(text)) };
          connection = attach(peer, true);
          open = true;
          queueMicrotask(() => handlers.open());
        },
        send(text: string): boolean {
          if (!open || !connection) return false;
          connection.message(text);
          return true;
        },
      };
    },
    async close() {
      if (lanTimer) clearInterval(lanTimer);
      const secureStopped = secureAddress?.stop();
      PLAN.stop();
      wss.close();
      await closeVite?.();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await secureStopped;
    },
  };
}

/** The relay's command line (the usage above). */
export interface RelayCli {
  args: string[];
  value(name: string, fallback: string): string;
}

export function relayCli(args: string[]): RelayCli {
  return {
    args,
    value: (name, fallback) => {
      const i = args.indexOf(name);
      return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
    },
  };
}

/** The repertoire the command line names, or the process exits saying why. */
export function repertoireOrExit(cli: RelayCli): Repertoire {
  try {
    return loadRepertoire(cli.value('--repertoire', process.env[REPERTOIRE_ENV] || NIGHT_REPERTOIRE));
  } catch (error) {
    console.error(`relay: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

/** The relay's options from its command line (the usage above). */
export function relayOptions(cli: RelayCli, { dist }: { dist: boolean }): RelayOptions {
  const lan = cli.args.includes('--lan');
  return {
    port: Number(cli.value('--port', process.env.PORT || '5174')),
    // Only this laptop by default; the hotspot's devices (tablet, admin phone, a split drum) need `--lan`.
    host: cli.value('--host', lan ? '0.0.0.0' : '127.0.0.1'),
    lan,
    /** The build --dist serves: dist/, or another build's folder (the CSS order check builds into a scratch one). */
    distDir: dist ? path.resolve(cli.value('--dist-dir', path.join(SHOW, 'dist'))) : null,
    repertoire: repertoireOrExit(cli),
    test: cli.args.includes('--test'),
    token: cli.value('--token', process.env.QUINA_RELAY_TOKEN ?? '') || null,
    reviewCloud: cli.args.includes('--review-cloud') ? reviewCloudOrExit() : null,
  };
}

/** `--review-cloud` (D630): the cloud and the laptop's service token, from the environment or apps/cloud/.env.link, as
 * the edition tool and the link read them. Never without the flag: the tests' relays must never write to a cloud. */
function reviewCloudOrExit(): ReviewCloud {
  const envLink = path.join(REPO, 'apps', 'cloud', '.env.link');
  if (fs.existsSync(envLink)) process.loadEnvFile(envLink);
  const ws = process.env.QUINA_CLOUD_URL;
  const id = process.env.CF_ACCESS_CLIENT_ID;
  const secret = process.env.CF_ACCESS_CLIENT_SECRET;
  if (!ws || !id || !secret) {
    console.error('relay: --review-cloud needs QUINA_CLOUD_URL, CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET (apps/cloud/.env.link)');
    process.exit(1);
  }
  return { origin: new URL(ws.replace(/^ws/, 'http')).origin, headers: { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret } };
}

if (import.meta.main) {
  const cli = relayCli(process.argv.slice(2));
  try {
    await startRelay(relayOptions(cli, { dist: cli.args.includes('--dist') }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
