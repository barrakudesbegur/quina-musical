// The load test: a room of phones against the load test's own cloud (never the night's: target.ts), while a whole night
// plays in minutes through the real laptop link, with consoles and an online projector listening.
//   npm run loadtest -- --phones 100                                        on this machine, under `wrangler dev`
//   npm run loadtest -- --target https://quina-loadtest.barrakudesbegur.org the deployed one (npm run loadtest:cloud -- up)
// The worst moments, in order: every phone opens the QR at once; every phone loses its signal at once mid-song (half of
// them without a goodbye, so the cloud still holds their old sockets); and late in the night, with the state at its
// biggest, every phone does it again. In between phones are looked at and put away all the time, and every round's change
// and Break sends the whole room for the prices. Ctrl-C ends it at once and still prints what it saw.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { GamePlan } from '@quina/protocol';
import { CloudLink } from '../laptop/link.ts';
import type { EditionExport, RoomStats } from '../src/api.ts';
import { checkDist, DIST, OUT, readKey, writeConfig } from './cloud.ts';
import { startDevServer, type DevServer } from './dev-server.ts';
import { fakeRelay } from './fake-relay.ts';
import { nightUsage, PLANS, type Usage } from './model.ts';
import { HttpLog } from './net.ts';
import { nightMs, playNight, SONGS_PER_ROUND } from './night.ts';
import { Phone, RoomLog } from './phone.ts';
import { Screen } from './screens.ts';
import { LOGOS_DIR, PLAN_FILE, seed } from './seed.ts';
import { checkTarget, LOADTEST } from './target.ts';
import { checks, doubts, percentile, verdict, type Numbers } from './verdict.ts';

const args = process.argv.slice(2);
const text = (name: string): string | null => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? null) : null;
};
const number = (name: string, fallback: number): number => {
  const value = Number(text(name) ?? fallback);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a number`);
  return value;
};
const PHONES = number('--phones', 400);
const CONSOLES = number('--consoles', 2);
/** Every phone scans the QR within this long. */
const ARRIVE_MS = number('--arrive-ms', 2_000);
const ROUNDS = number('--rounds', 12);
const LIVE_SONGS = number('--live-songs', 6);
const SONG_MS = number('--song-ms', 2_500);
const BREAK_MS = number('--break-ms', 6_000);
/** Phones that fetch everything a first visit does, the static files too (about 5.5 MB each). */
const FULL = Math.min(PHONES, number('--full-phones', 20));
/** Phones looked at again, a minute, for 400: 200 is each one every two minutes, a restless night. */
const GLANCES_PER_MIN = (number('--glances', 200) * PHONES) / 400;
const MAX_MS = number('--max-minutes', 20) * 60_000;
const REPORT = text('--report');
/** How long the app takes to bring a phone every cover and logo, about (apps/player/logic/precache.ts TRICKLE). */
const TRICKLE_MS = 9 * 60_000;
/** A live song writes about 12 rows the write breaker counts, and it trips at 1,000 a minute (night.ts). */
if (SONG_MS < 1_500) throw new Error('--song-ms under 1500 would trip the write breaker, which a real night never nears');

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let aborted: string | null = null;
const abort = (why: string) => {
  if (aborted !== null) process.exit(130); // asked twice
  aborted = why;
  console.log(`\nstopping: ${why}`);
};
process.on('SIGINT', () => abort('Ctrl-C'));
process.on('SIGTERM', () => abort('SIGTERM'));

async function waitFor(what: string, ready: () => boolean, timeoutMs = 60_000): Promise<boolean> {
  for (const deadline = Date.now() + timeoutMs; !ready(); await sleep(50)) {
    if (aborted !== null) return false;
    if (Date.now() < deadline) continue;
    console.log(`  gave up waiting for ${what} after ${String(timeoutMs / 1000)} s`);
    return false;
  }
  return true;
}

type Stats = RoomStats & { writes: { trips: number; lastMinute: { counted: number } } };

/** The GameRoom's counts, read every few seconds: they start again when it restarts, so each life is added up. */
class StatsWatch {
  private readonly read: () => Promise<Stats>;
  private readonly lives = new Map<number, Stats>();
  private base: Stats | null = null;
  busiestMinuteRows = 0;
  constructor(read: () => Promise<Stats>) {
    this.read = read;
  }
  async look(): Promise<Stats> {
    const stats = await this.read();
    this.base ??= stats;
    this.lives.set(stats.sinceMs, stats);
    if (stats !== this.base) this.busiestMinuteRows = Math.max(this.busiestMinuteRows, stats.writes.lastMinute.counted);
    return stats;
  }
  get restarts(): number {
    return this.lives.size - 1;
  }
  sum(of: (stats: Stats) => number): number {
    return [...this.lives.values()].reduce((sum, s) => sum + of(s), 0) - (this.base ? of(this.base) : 0);
  }
}

async function main(): Promise<void> {
  const target = text('--target');
  let server: DevServer | null = null;
  let origin: string;
  let key: string;
  if (target === null) {
    checkDist(DIST);
    key = 'local';
    server = await startDevServer({
      configPath: writeConfig({ databaseId: 'local', dist: DIST }),
      // Without the dev bypass: the private routes open with the run's key only, as on the deployed one.
      vars: { LOADTEST_KEY: key, ACCESS_DEV: 'false', ORDERING_DEV_HOSTS: 'false' },
    });
    origin = server.http;
  } else {
    const checked = checkTarget(target);
    if (!checked.ok) throw new Error(checked.error);
    if (!checked.local && showIsOn()) throw new Error('the show is running on this Mac (its relay listens on 5174): this test would take its line and its processor. Run it after the show.');
    origin = checked.origin;
    key = readKey();
  }
  try {
    await test(origin, { [LOADTEST.keyHeader]: key }, server !== null);
  } finally {
    await server?.stop();
  }
}

/** The night's relay listens on this Mac (asked of the system, never connected to). */
function showIsOn(): boolean {
  try {
    return execFileSync('lsof', ['-nP', '-iTCP:5174', '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim() !== '';
  } catch {
    return false; // lsof exits 1 when nothing listens
  }
}

async function test(origin: string, headers: Record<string, string>, local: boolean): Promise<void> {
  const get = async <T>(at: string): Promise<T> => {
    const response = await fetch(`${origin}${at}`, { headers });
    if (!response.ok) throw new Error(`GET ${at}: ${String(response.status)} ${(await response.text()).slice(0, 200)}`);
    return (await response.json()) as T;
  };
  // Only ever the load test's own cloud, and one that can't reach comandes.
  const health = await get<{ edition: string }>('/api/health');
  if (health.edition !== LOADTEST.edition) throw new Error(`${origin} serves edition ${health.edition}, not the load test's ${LOADTEST.edition}: refused`);
  if ((await get<{ enabled: boolean }>('/ordering.json')).enabled) throw new Error('this cloud has ordering on, so its prices come from comandes: refused');

  const plan = JSON.parse(fs.readFileSync(PLAN_FILE, 'utf8')) as GamePlan;
  const rounds = plan.rounds.slice(0, ROUNDS);
  console.log(`load test of ${origin}: ${String(PHONES)} phones, ${String(rounds.length)} rounds, about ${String(Math.ceil((Math.max(TRICKLE_MS, nightMs(rounds.length, { liveSongs: LIVE_SONGS, songMs: SONG_MS, breakMs: BREAK_MS })) + 60_000) / 60_000))} minutes. Ctrl-C stops it.`);
  const seeded = await seed(origin, headers, text('--logos') ?? LOGOS_DIR);
  console.log(`  the plan is in: ${String(seeded.rounds)} rounds, ${String(seeded.logos)} sponsors' logos (${mb(seeded.logoBytes)})`);

  const room = new RoomLog();
  /** On the logos' addresses, so the edge has none of them yet, as a data centre no phone has used. */
  const run = Date.now().toString(36);
  const log = new HttpLog();
  const pressed = new Map<string, number>();
  const pressMs: number[] = [];
  const relay = await fakeRelay((message) => {
    const at = pressed.get(String((message as { reqId?: unknown } | null)?.reqId));
    if (at !== undefined) pressMs.push(performance.now() - at);
  });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-load-'));
  const link = new CloudLink({ relayUrl: relay.url, cloudUrl: `${origin.replace(/^http/, 'ws')}/ws/show`, cloudHeaders: headers, dataDir, clientId: 'laptop-load', log: () => {} });
  const cards = Array.from({ length: 798 }, (_, i) => (i < 450 ? i + 1 : i + 50)); // 2026's: 1–450 and 500–847
  const card = (i: number) => cards[(i * 7) % cards.length] as number;
  // Two to four cards a phone; one in ten shows PNG logos (an old browser), the rest JPEG XL.
  const phones = Array.from({ length: PHONES }, (_, i) => new Phone({ origin, cards: Array.from({ length: 2 + (i % 3) }, (_, k) => card(i * 4 + k)), room, http: log, run, full: i % Math.max(1, Math.round(PHONES / Math.max(1, FULL))) === 0 && FULL > 0, jxl: i % 10 !== 9 }));
  const screens = [...Array.from({ length: CONSOLES }, (_, i) => new Screen('console', `Tauleta-${String(i + 1)}`, origin, headers, log)), new Screen('projector', 'screen-1', origin, headers, log)];
  const stats = new StatsWatch(() => get<Stats>('/api/stats'));
  const lag = monitorEventLoopDelay({ resolution: 10 });
  const timers: NodeJS.Timeout[] = [];
  const startedAt = Date.now();
  const online = () => phones.filter((p) => p.online).length;
  let journalSent = 0;
  const cold = async (): Promise<void> => void (await get('/loadtest/cold'));

  try {
    timers.push(setTimeout(() => abort(`past ${String(MAX_MS / 60_000)} minutes`), MAX_MS));
    link.start();
    if (!(await waitFor('the laptop\'s link', () => link.status().cloud === 'online'))) throw new Error('the laptop\'s link never got in');
    for (const screen of screens) screen.start();
    await waitFor('the consoles and the projector', () => screens.every((s) => s.ready));
    await stats.look();
    lag.enable();
    timers.push(setInterval(() => void stats.look().catch(() => {}), 5_000));
    timers.push(
      setInterval(() => {
        const screen = screens[Math.floor(Math.random() * CONSOLES)];
        const reqId = screen?.kind === 'console' ? screen.press() : null;
        if (reqId) pressed.set(reqId, performance.now());
      }, 3_000),
    );

    await cold();
    console.log(`  the doors: ${String(PHONES)} phones open the QR within ${String(ARRIVE_MS / 1000)} s`);
    await Promise.all(phones.map(async (phone, i) => {
      await sleep((i / PHONES) * ARRIVE_MS);
      if (aborted === null) await phone.open();
    }));
    await waitFor('every phone', () => online() === PHONES);
    console.log(`  ${String(online())} phones in: p50 ${ms(room.doorsMs, 50)}, p95 ${ms(room.doorsMs, 95)}, the last ${ms(room.doorsMs, 100)}`);
    if (aborted === null && online() < PHONES / 2) abort('fewer than half the phones got in');
    // Phones are looked at and put away; a quarter of the time the browser has to load the page again.
    let restless = true;
    timers.push(
      setInterval(() => {
        const phone = phones[Math.floor(Math.random() * PHONES)];
        if (!restless || !phone?.online) return;
        if (Math.random() < 0.25) void phone.reload();
        else void phone.glance(2_000 + Math.random() * 8_000);
      }, 60_000 / Math.max(1, GLANCES_PER_MIN)),
    );
    const storm = async (why: string) => {
      console.log(`  ${why}`);
      restless = false;
      const before = room.backMs.length;
      const dropping = phones.filter((p) => p.online);
      for (const [i, phone] of dropping.entries()) phone.drop(i % 2 === 0);
      await waitFor('every phone back', () => room.backMs.length - before >= dropping.length);
      const back = room.backMs.slice(before);
      console.log(`    ${String(back.length)} of ${String(dropping.length)} back: p50 ${ms(back, 50)}, p95 ${ms(back, 95)}, the last ${ms(back, 100)}`);
      restless = true;
    };
    const half = Math.floor(LIVE_SONGS / 2);
    const night = await playNight({
      relay, plan: { rounds }, liveSongs: LIVE_SONGS, songMs: SONG_MS, breakMs: BREAK_MS,
      sent: (what) => room.sent(what),
      cold,
      aborted: () => aborted !== null,
      afterLanding: async (round, song) => {
        if (song === 0) console.log(`  round ${String(round)}: ${String(online())} phones on`);
        if (song !== half) return;
        if (round === Math.min(3, rounds.length)) await storm('every phone loses its signal at once, mid-song');
        else if (round === rounds.length) await storm('again, late in the night, the state at its biggest');
      },
    });
    journalSent = night.entries.length;
    // The logos trickle in over some eight minutes: the night in this test is shorter than that.
    if (await waitFor('every phone\'s logos', () => phones.every((p) => p.imagesKept), 420_000)) console.log(`  every phone has the covers and logos, ${String(Math.round((Date.now() - startedAt) / 1000))} s in`);
    restless = false;
    await waitFor('the cloud to have the whole journal', () => link.status().ackSeq === night.entries.length);
    await waitFor('every phone on again', () => online() === PHONES, 45_000);
    await sleep(2_000);
  } finally {
    // Read before anything closes; a cloud that no longer answers leaves what was seen so far.
    for (const timer of timers) clearInterval(timer);
    lag.disable();
    await stats.look().catch(() => null);
    const exported = await get<EditionExport>('/api/export').catch(() => null);
    const expected = JSON.stringify(exported?.publicState);
    const current = exported?.games.find((g) => g.gameId === exported.currentGameId);
    const failures = [...log.failures, ...room.connectFailures];
    const count = (source: string) => failures.filter((f) => f.source === source).length;
    const numbers: Numbers = {
      phones: PHONES,
      matching: phones.filter((p) => JSON.stringify(p.view?.state) === expected).length,
      resyncs: room.resyncs,
      requests: [...log.kinds.values()].reduce((sum, k) => sum + k.count, 0) + room.connects + room.connectFailures.length,
      failures: { ours: count('ours'), cloudflare: count('cloudflare'), network: count('network') },
      dropped: [...room.dropped.values()].reduce((a, b) => a + b, 0),
      doorsMs: room.doorsMs,
      backMs: room.backMs,
      landMs: room.latencies('land'),
      spinMs: room.latencies('spin'),
      pressMs,
      journal: { sent: journalSent, stored: current?.entries.length ?? 0, gaps: stats.sum((s) => s.gaps), conflicts: stats.sum((s) => s.conflicts), refused: stats.sum((s) => s.refused) },
      floodsClosed: stats.sum((s) => s.floodsClosed),
      breakerTrips: stats.sum((s) => s.writes.trips),
      busiestMinuteRows: stats.busiestMinuteRows,
      restarts: stats.restarts,
      driverLagMs: lag.percentile(99) / 1e6,
    };
    for (const phone of phones) phone.stop();
    for (const screen of screens) screen.stop();
    link.stop();
    await relay.close();
    fs.rmSync(dataDir, { recursive: true, force: true });

    const report = write({ phones, origin, local, numbers, room, log, stats, screens, rounds: rounds.length, minutes: (Date.now() - startedAt) / 60_000, snapshotBytes: expected?.length ?? 0, logos: seeded.logos });
    console.log(`\n${report}`);
    fs.mkdirSync(OUT, { recursive: true });
    const raw = path.join(OUT, `run-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(raw, JSON.stringify({ origin, aborted, numbers, failures: failures.slice(0, 1_000), dropped: [...room.dropped], http: [...log.kinds].map(([kind, k]) => ({ kind, ...k })) }));
    console.log(`raw numbers: ${raw}`);
    if (REPORT !== null) fs.writeFileSync(path.resolve(REPORT), report);
    process.exitCode = aborted === null && verdict(numbers) === 'PASS' ? 0 : 1;
  }
}

const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;
const ms = (values: readonly number[], p: number): string => (values.length === 0 ? 'none' : `${Math.round(percentile(values, p)).toLocaleString('en')} ms`);
const spread = (values: readonly number[]): string => `${ms(values, 50)} / ${ms(values, 95)} / ${ms(values, 99)} / ${ms(values, 100)}`;
const count = (n: number): string => Math.round(n).toLocaleString('en');

/** The most of these moments in any one second. */
function burst(at: readonly number[]): number {
  return Math.max(0, ...at.map((start) => at.filter((t) => t >= start && t - start <= 1_000).length));
}

/** A whole first visit, from the phones that fetch everything: how much at first, and the room's worst ten seconds. */
function firstVisit(phones: readonly Phone[]): string[] {
  const full = phones.filter((p) => p.full);
  if (full.length === 0) return [];
  const between = (p: Phone, from: number, to: number): number => p.bytesBySecond.slice(from, to).reduce((sum, b) => sum + (b ?? 0), 0);
  const mean = (from: number, to: number): number => full.reduce((sum, p) => sum + between(p, from, to), 0) / full.length;
  const worst = Math.max(...Array.from({ length: 120 }, (_, s) => mean(s, s + 10)));
  const all = full.map((p) => between(p, 0, p.bytesBySecond.length));
  const done = full.map((p) => p.bytesBySecond.length);
  return [`- A first visit (the ${String(full.length)} phones that fetch every file): ${mb(mean(0, 60))} in the first minute, ${mb(all.reduce((a, b) => a + b, 0) / all.length)} in all, its last file ${String(Math.min(...done))}–${String(Math.max(...done))} s in. For 400 phones opening together: ${mb(mean(0, 60) * 400)} in the first minute, ${((worst * 400 * 8) / 10 / 1e6).toFixed(0)} Mbit/s in its worst ten seconds, ${((mean(90, 300) * 400 * 8) / 210 / 1e6).toFixed(0)} Mbit/s from a minute and a half to five.`];
}

interface Run {
  phones: readonly Phone[];
  origin: string;
  local: boolean;
  numbers: Numbers;
  room: RoomLog;
  log: HttpLog;
  stats: StatsWatch;
  screens: readonly Screen[];
  rounds: number;
  minutes: number;
  snapshotBytes: number;
  logos: number;
}

function write({ phones, origin, local, numbers: n, room, log, stats, screens, rounds, minutes, snapshotBytes, logos }: Run): string {
  const songs = Math.max(1, rounds * LIVE_SONGS);
  const caughtUp = rounds * (SONGS_PER_ROUND - LIVE_SONGS); // each wrote its journal row only
  const rowsWritten = stats.sum((s) => s.rowsWritten);
  const linkMessages = stats.sum((s) => s.messagesIn - s.phoneMessagesIn);
  const media = log.kinds.get('logo /media/*');
  const night = nightUsage({ rowsPerSong: Math.max(0, rowsWritten - caughtUp) / songs, linkMessagesPerSong: linkMessages / songs, logos, logoMissShare: media ? 1 - media.edgeHits / media.count : 0 });
  const rows: [string, keyof Usage][] = [['Worker requests', 'workerRequests'], ['GameRoom requests', 'doRequests'], ['GameRoom time, GB-s', 'durationGBs'], ['Rows written', 'rowsWritten']];
  const reasons = new Map<string, number>();
  for (const f of [...log.failures, ...room.connectFailures]) {
    const what = `${f.source}: ${String(f.status)} ${f.detail}`;
    reasons.set(what, (reasons.get(what) ?? 0) + 1);
  }
  const unsure = doubts(n);
  return [
    `# Cloud load test, ${new Date().toISOString().slice(0, 10)}: ${aborted === null ? verdict(n) : `stopped (${aborted})`}`,
    '',
    `${String(n.phones)} phones against ${local ? '`wrangler dev` on this machine (its times are this machine\'s; its counts are what Cloudflare would bill)' : origin}, ${String(rounds)} rounds in ${minutes.toFixed(1)} minutes, with ${String(CONSOLES)} consoles and an online projector. Produced by \`npm run loadtest\` (loadtest/run.ts).`,
    ...(unsure.length > 0 ? ['', `**It proves nothing either way:** ${unsure.join('; ')}.`] : []),
    '',
    '## The limits',
    '',
    '| | Got | Limit | | Why this limit |',
    '|---|---|---|---|---|',
    ...checks(n).map((c) => `| ${c.what} | ${c.got} | ${c.limit} | ${c.ok ? 'ok' : '**FAIL**'} | ${c.why} |`),
    '',
    '## Times (p50 / p95 / p99 / the slowest)',
    '',
    '| | |',
    '|---|---|',
    `| Doors: QR opened → page and live state | ${spread(n.doorsMs)} |`,
    `| A feed connection → its snapshot (all ${count(room.connects)}) | ${spread(room.connectMs)} |`,
    `| A page loaded again → live state | ${spread(room.reloadMs)} |`,
    `| After a drop, back on | ${spread(n.backMs)} |`,
    `| Landing → phone (${count(n.landMs.length)} heard) | ${spread(n.landMs)} |`,
    `| The same landing, first phone to last | ${spread(room.spreads())} |`,
    `| Spin → phone | ${spread(n.spinMs)} |`,
    `| A presenter's press → the show | ${spread(n.pressMs)} |`,
    `| The projector's clock, there and back | ${spread(screens.flatMap((s) => s.pongMs))} |`,
    `| This machine's event loop, late by p99 | ${Math.round(n.driverLagMs).toString()} ms |`,
    '',
    '## Requests',
    '',
    '| | Requests | Runs our Worker | From the edge\'s cache | MB | p50 / p95 / p99 / the slowest |',
    '|---|---|---|---|---|---|',
    ...[...log.kinds].sort((a, b) => b[1].count - a[1].count).map(([kind, k]) => `| ${kind} | ${count(k.count)} | ${k.worker ? 'yes' : 'no'} | ${k.worker ? count(k.edgeHits) : ''} | ${(k.bytes / 1e6).toFixed(1)} | ${spread(k.ms)} |`),
    '',
    `- Feed: ${count(room.connects)} connections, ${count(room.deltas)} updates, ${mb(room.feedBytes)} of JSON; the public state ends at ${(snapshotBytes / 1024).toFixed(0)} KB.`,
    `- Sockets dropped by themselves, by close code: ${[...room.dropped].map(([code, c]) => `${String(code)} × ${String(c)}`).join(', ') || 'none'}.`,
    ...['/card-prices.json', '/ordering.json'].map((at) => {
      const kind = log.kinds.get(at);
      const [missed, read] = [kind?.missedAtMs ?? [], kind?.readAtMs ?? []];
      const what = at === '/card-prices.json' ? 'reads of comandes\'s menu' : 'reads of D1';
      return `- ${at}: ${count(kind?.count ?? 0)} asked (at most ${count(burst([...(kind?.askedAtMs ?? [])]))} in one second), ${count(missed.length)} not in the edge's cache (${count(burst(missed))}), ${count(read.length)} ${what} (${count(burst(read))}).`;
    }),
    ...firstVisit(phones),
    `- Failures: ${[...reasons].map(([what, c]) => `${what} × ${String(c)}`).join('; ') || 'none'}.`,
    `- Screens: ${screens.map((s) => `${s.clientId} ${count(s.messages)} messages (${mb(s.bytes)}), ${String(s.drops)} drops`).join('; ')}.`,
    `- GameRoom: ${count(rowsWritten)} rows written (${String(caughtUp)} of them the rounds' fast-forwards), ${count(stats.sum((s) => s.rowsRead))} read, ${count(linkMessages)} messages in, ${count(stats.sum((s) => s.messagesOut))} out, ${count(stats.sum((s) => s.phonesAccepted))} phones accepted.`,
    '',
    '## A whole night at this cost',
    '',
    '400 phones for 4 hours, 12 rounds of 45 songs, each phone looked at again 12 times an hour (assumptions: loadtest/model.ts).',
    '',
    '| | A night | Workers Paid includes, a month | Workers Free allows, a day |',
    '|---|---|---|---|',
    ...rows.map(([label, k]) => `| ${label} | ${count(night[k])} | ${count(PLANS.paidMonth[k])} | ${count(PLANS.freeDay[k])}${night[k] > PLANS.freeDay[k] ? ' **(over)**' : ''} |`),
    '',
  ].join('\n');
}

await main();
