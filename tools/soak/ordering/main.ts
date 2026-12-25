// An hours-long ordering soak, light enough to run beside a rehearsal of the show: one Node process, no browser.
//
//   node tools/soak/ordering/main.ts --minutes 300 --breaks 62,121,180,239
//
// It plays a room of phones on comandes's staging event «quina-prova» (target.ts: an allow-list, so nothing else can be
// called), and beside it the same night on the local mock inside this process, where a bar also prepares, charges and
// hands over (staging needs a member's sign-in for that). It never pays: «Pagar ara» orders are left to expire or changed
// to paying at the bar. Nothing here needs a credential.
//
// The output folder gets `log.ndjson` (a line per action and per finding) and `summary.json`; the terminal, a line a
// minute. SIGTERM or Ctrl+C ends the night early in the same way: open orders are closed, everything is checked, the
// summary is written. A second one stops at once. Exit code: 0 no broken invariant, 1 some, 2 it couldn't run.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { startMock, type MockServer } from '../../comandes-mock/server.ts';
import { MOCK_CLIENT_KEY, SEED } from '../../comandes-mock/seed.ts';
import { Bar } from './bar.ts';
import { SoakLog } from './log.ts';
import { orderTimes, parseBreaks, seeded } from './plan.ts';
import { refusals, STAGING_EVENT_ID, STAGING_EVENT_SLUG, STAGING_ORIGIN } from './target.ts';
import { World } from './world.ts';

const HELP = `node tools/soak/ordering/main.ts [options]

  --minutes <n>          how long customers order (300); closing and checking takes up to 2 minutes more
  --breaks <m,m,…>       when each break starts, in minutes from the start (60,120,180,240)
  --break-minutes <n>    how long a break's rush lasts (6)
  --burst <n>            orders in each break (45)
  --steady <n>           orders an hour outside the breaks (50)
  --phones <n>           phones in the room, on each target (250)
  --watchers <n>         phones that also keep the public stream open, on each target (40)
  --arrive <n>           the phones arrive over this many minutes (45, or a quarter of the night)
  --target <t>           staging, mock or both (both)
  --stream-sec <n>       a change must reach the phone's stream within this (5)
  --mock-expire-sec <n>  when the mock expires unpaid orders (900, as comandes)
  --leave-cards <n>      orders of cards alone to place on staging, which stay open there: only a member can close them (1)
  --seed <n>             the same dice again (1)
  --out <dir>            where the log and the summary go (temp/soak/ordering-<time>)`;

const { values: args } = parseArgs({
  options: {
    minutes: { type: 'string', default: '300' },
    breaks: { type: 'string', default: '60,120,180,240' },
    'break-minutes': { type: 'string', default: '6' },
    burst: { type: 'string', default: '45' },
    steady: { type: 'string', default: '50' },
    phones: { type: 'string', default: '250' },
    watchers: { type: 'string', default: '40' },
    arrive: { type: 'string' },
    target: { type: 'string', default: 'both' },
    'stream-sec': { type: 'string', default: '5' },
    'mock-expire-sec': { type: 'string', default: '900' },
    'leave-cards': { type: 'string', default: '1' },
    seed: { type: 'string', default: '1' },
    out: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

function usage(message: string): never {
  console.error(`${message}\n\n${HELP}`);
  process.exit(2);
}

/** A number in [min, max]: the top ones keep it near a real room (300 people), whatever is typed. */
function number(name: string, value: string, min: number, max: number): number {
  const parsed = Number(value);
  if (value.trim() === '' || !Number.isFinite(parsed) || parsed < min || parsed > max) usage(`--${name}: a number from ${String(min)} to ${String(max)}`);
  return parsed;
}

if (args.help) {
  console.log(HELP);
  process.exit(0);
}
const minutes = number('minutes', args.minutes, 0.5, 720);
const breaks = parseBreaks(args.breaks) ?? usage('--breaks: minutes, such as 60,120.5');
const plan = {
  minutes,
  breaks,
  breakMinutes: number('break-minutes', args['break-minutes'], 0.5, 60),
  burst: number('burst', args.burst, 0, 90),
  steady: number('steady', args.steady, 0, 300),
};
const phones = Math.round(number('phones', args.phones, 1, 350));
const watchers = Math.round(number('watchers', args.watchers, 0, 350));
const arriveMinutes = args.arrive === undefined ? Math.min(45, minutes / 4) : number('arrive', args.arrive, 0, minutes);
const streamMs = number('stream-sec', args['stream-sec'], 1, 60) * 1000;
const mockExpireMs = number('mock-expire-sec', args['mock-expire-sec'], 5, 3600) * 1000;
const leaveCards = Math.round(number('leave-cards', args['leave-cards'], 0, 10));
const seed = Math.round(number('seed', args.seed, 0, 4_294_967_295));
const { target } = args;
if (target !== 'staging' && target !== 'mock' && target !== 'both') usage('--target: staging, mock or both');

const startedAt = Date.now();
const stamp = new Date(startedAt).toISOString().slice(0, 19).replaceAll(':', '-');
const outDir = path.resolve(args.out ?? path.join(import.meta.dirname, '../../../temp/soak', `ordering-${stamp}`));
mkdirSync(outDir, { recursive: true });
const log = new SoakLog(path.join(outDir, 'log.ndjson'), startedAt);
const megabytes = (bytes: number): number => Math.round(bytes / 1_048_576);

/** The night's end, wherever it's asked from. */
const night = Promise.withResolvers<string>();
const stop = (why: string): void => {
  night.resolve(why);
};
let fatal: string | null = null;
const onFatal = (why: string): void => {
  fatal ??= why;
  log.finding('soak', 'fatal', 'error', { why });
  stop(why);
};

process.on('unhandledRejection', (error) => {
  log.finding('soak', 'soakBroke', 'error', { what: 'unhandled rejection', error: error instanceof Error ? (error.stack ?? error.message) : String(error) });
});
process.on('uncaughtException', (error) => {
  log.finding('soak', 'soakBroke', 'error', { what: 'uncaught exception', error: error.stack ?? error.message });
});
let signals = 0;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    signals += 1;
    if (signals > 1) process.exit(1);
    console.log(`${signal}: closing the open orders and checking (up to 2 minutes; again to stop at once)`);
    stop(signal);
  });
}

const common = { log, phones, watchers, arriveMs: arriveMinutes * 60_000, durationMs: minutes * 60_000, scale: Math.min(1, minutes / 60), streamMs, leaveCards, fatal: onFatal };
const worlds: World[] = [];
let mock: MockServer | null = null;
let bar: Bar | null = null;
let staging: World | null = null;
let local: World | null = null;
try {
  if (target !== 'mock') {
    staging = new World({
      ...common,
      name: 'staging',
      baseUrl: `${STAGING_ORIGIN}/v1`,
      eventId: STAGING_EVENT_ID,
      clientKey: null,
      random: seeded(seed),
      expireMs: 15 * 60_000,
      staging: true,
    });
    worlds.push(staging);
    await staging.open(STAGING_EVENT_SLUG);
  }
  if (target !== 'staging') {
    mock = await startMock({ port: 0, designDir: null, payments: 'fake', provider: { kind: 'redsys', bizumRequest: false, savedCards: false, cardForm: false }, expireAfterMs: mockExpireMs });
    local = new World({
      ...common,
      name: 'mock',
      baseUrl: `${mock.origin}/v1`,
      eventId: SEED.eventId,
      clientKey: MOCK_CLIENT_KEY,
      random: seeded(seed + 1),
      expireMs: mockExpireMs,
      staging: false,
    });
    worlds.push(local);
    bar = new Bar(local, mock.origin);
    await local.open(null);
  }
} catch (error) {
  console.error(`Can't start: ${error instanceof Error ? error.message : String(error)}`);
  for (const world of worlds) world.close();
  await mock?.close();
  await log.close();
  process.exit(2);
}
console.log(`Ordering soak · ${worlds.map((world) => world.name).join(' + ')} · ${String(minutes)} min, breaks at ${breaks.join(', ') || 'none'} · pid ${String(process.pid)}\nLog: ${outDir}`);
log.record({ soak: 'start', target, ...plan, phones, watchers, seed, streamMs, mockExpireMs });

// The timeline ------------------------------------------------------------------------------------------------------
const timers = new Set<NodeJS.Timeout>();
const at = (ms: number, act: () => void): void => {
  const timer = setTimeout(
    () => {
      timers.delete(timer);
      act();
    },
    Math.max(0, startedAt + ms - Date.now()),
  );
  timers.add(timer);
};
for (const world of worlds) {
  const times = orderTimes(plan, world.random);
  const next = (index: number): void => {
    const time = times[index];
    if (time === undefined) return;
    at(time, () => {
      world.startOrder();
      next(index + 1);
    });
  };
  next(0);
}
for (const minute of breaks.filter((start) => start < minutes)) {
  at(minute * 60_000, () => {
    log.record({ soak: 'break starts', minute });
    if (bar !== null) void bar.breakStarts().catch(onBarError);
  });
  at((minute + plan.breakMinutes / 3) * 60_000, () => {
    for (const world of worlds) world.wave(0.3);
  });
  at((minute + plan.breakMinutes) * 60_000, () => {
    log.record({ soak: 'break ends', minute });
    if (bar !== null) void bar.breakEnds().catch(onBarError);
  });
}
function onBarError(error: unknown): void {
  log.finding('mock', 'soakBroke', 'error', { what: 'the bar', error: String(error) });
}
at(minutes * 60_000, () => {
  stop('the night is over');
});

// Watching ----------------------------------------------------------------------------------------------------------
let ticked = Date.now();
let maxLagMs = 0;
const every: NodeJS.Timeout[] = [];
const repeat = (ms: number, act: () => void): void => {
  every.push(setInterval(act, ms));
};
const inEach = (what: string, act: (world: World) => Promise<void>): (() => void) => {
  return () => {
    for (const world of worlds) if (world.running) world.spawn(what, () => act(world));
  };
};
repeat(1000, () => {
  const now = Date.now();
  const lagMs = Math.max(0, now - ticked - 1000);
  ticked = now;
  maxLagMs = Math.max(maxLagMs, lagMs);
  if (lagMs > 5000) log.finding('soak', 'stoodStill', 'warn', { ms: lagMs });
  if (refusals.length > 0) onFatal(refusals.splice(0).join('; '));
  for (const world of worlds) world.tick(lagMs > 500 ? lagMs : 0);
});
repeat(10_000, inEach('reconcile', (world) => world.reconcileNext()));
repeat(40_000, inEach('stock', (world) => world.probeStock()));
repeat(5 * 60_000, inEach('event', (world) => world.readEvent()));

let cpu = process.cpuUsage();
let cpuAt = process.hrtime.bigint();
let maxRss = 0;
let minute = 0;
const placedBefore = new Map<World, number>();
function minuteLine(): void {
  minute += 1;
  const used = process.cpuUsage(cpu);
  const elapsedUs = Number(process.hrtime.bigint() - cpuAt) / 1000;
  cpu = process.cpuUsage();
  cpuAt = process.hrtime.bigint();
  const cpuPercent = Math.round(((used.user + used.system) / elapsedUs) * 1000) / 10;
  const rss = megabytes(process.memoryUsage.rss());
  maxRss = Math.max(maxRss, rss);
  const parts = worlds.map((world) => {
    const now = world.placed;
    const added = now - (placedBefore.get(world) ?? 0);
    placedBefore.set(world, now);
    const streams = world.streams();
    log.record({ minute, world: world.name, orders: now, added, open: world.openCount(), live: streams.live, wanted: streams.wanted });
    return `${world.name}: +${String(added)} orders (${String(now)}), ${String(world.openCount())} open, streams ${String(streams.live)}/${String(streams.wanted)}`;
  });
  log.record({ minute, rssMb: rss, cpuPercent, maxLagMs, findings: log.minuteFindings });
  console.log(
    `${new Date().toTimeString().slice(0, 8)} min ${String(minute)} | ${parts.join(' | ')} | findings +${String(log.minuteFindings)} (${String(log.count('error'))} errors, ${String(log.count('warn'))} warnings) | rss ${String(rss)} MB, cpu ${String(cpuPercent)} %, lag ${String(maxLagMs)} ms`,
  );
  log.minuteFindings = 0;
  maxLagMs = 0;
}
repeat(60_000, () => {
  minuteLine();
  for (const world of worlds) if (world.running) world.spawn('the ready board', () => world.checkBoard());
  if (bar !== null && local?.running === true) {
    const members = bar;
    local.spawn('the bar’s queue', () => members.checkQueue());
  }
});

// The end -----------------------------------------------------------------------------------------------------------
const ended = await night.promise;
const orderedUntil = Date.now();
for (const timer of timers) clearTimeout(timer);
log.record({ soak: 'closing', why: ended });
await Promise.all(
  worlds.map((world) =>
    world
      .finish(110_000, async () => {
        if (world === local && bar !== null) await bar.closeAll();
        else await world.cancelAll();
      })
      .catch((error: unknown) => {
        log.finding(world.name, 'soakBroke', 'error', { what: 'the end', error: String(error) });
      }),
  ),
);
const mockReport = bar === null ? null : await bar.checkReport().catch(() => null);
for (const timer of every) clearInterval(timer);
if (minute === 0) minuteLine();
for (const world of worlds) world.close();
await mock?.close();

const summary = {
  target,
  startedAt: new Date(startedAt).toISOString(),
  endedAt: new Date().toISOString(),
  orderedMinutes: Math.round((orderedUntil - startedAt) / 6000) / 10,
  ended,
  fatal,
  options: { ...plan, phones, watchers, seed, streamMs, mockExpireMs },
  errors: log.count('error'),
  warnings: log.count('warn'),
  findings: Object.fromEntries(log.findings),
  worlds: Object.fromEntries(worlds.map((world) => [world.name, world.report()])),
  /** Nobody has paid or been served on staging: this is all its report may show of this run. */
  leftOnStaging: staging?.stillOpen() ?? [],
  mockReport,
  latencyMs: log.latencySummary(),
  actions: Object.fromEntries([...log.actions].sort(([a], [b]) => a.localeCompare(b))),
  process: { maxRssMb: maxRss, rssMb: megabytes(process.memoryUsage.rss()), cpuSeconds: Math.round((process.cpuUsage().user + process.cpuUsage().system) / 1e6) },
  notCovered: [
    'On staging: anything a member does (preparing, «Llest», taking, handing over, charging, counting stock, closing the event) and the event’s report. They need a member’s sign-in.',
    'Any payment, and the bank’s page.',
    'quina’s own path: orders placed with quina’s client key, its cloud’s webhooks and pushes, the card prices it sends, the player’s screens.',
    'Many IP addresses: every phone here comes from one.',
  ],
};
writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
await log.close();
console.log(`Done (${ended}): ${String(summary.errors)} errors, ${String(summary.warnings)} warnings. ${path.join(outDir, 'summary.json')}`);
process.exit(fatal !== null ? 2 : summary.errors > 0 ? 1 : 0);
