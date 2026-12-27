// A whole night in real time, on this Mac, with nobody touching it: the Mac app itself (its verify build, with its own
// home, port and cloud, so the person's app and the live site are never touched), the presenters' tablet pressed as a
// person would, real phones, a room of simulated ones, and a watcher that measures everything until the music ends.
//   node tools/soak/run.ts --app "<…/Quina Musical Dev Verify.app>" --home <dir with data/> --out <dir> --cloud local|https://quina-loadtest…
//     [--port 5184] [--doors 60] [--after 15] [--tempo 1] [--rounds 1,6,12] [--phones 150] [--seed 1] [--outages 95,190] [--late 6]
// See README.md. Ctrl-C ends it, and still writes what it saw.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, webkit, type BrowserContext, type Page } from '@playwright/test';
import type { GamePlan } from '@quina/protocol';
import { checkDist, DIST, readKey, writeConfig } from '../../apps/cloud/loadtest/cloud.ts';
import { startDevServer, type DevServer } from '../../apps/cloud/loadtest/dev-server.ts';
import { seed } from '../../apps/cloud/loadtest/seed.ts';
import { checkTarget, LOADTEST } from '../../apps/cloud/loadtest/target.ts';
import { connectApp } from '../../apps/mac/tools/app-client.ts';
import { askApp } from './app.ts';
import { Cards } from './cards.ts';
import { Eyes } from './eyes.ts';
import { Focus } from './focus.ts';
import { SoakLog } from './log.ts';
import { Presenter } from './presenter.ts';
import { CloudProxy } from './proxy.ts';
import { Remote } from './remote.ts';
import { Room } from './room.ts';
import { Schedule } from './schedule.ts';
import { Tablet } from './tablet.ts';
import { Watch, type WatchedPage } from './watch.ts';

const args = process.argv.slice(2);
const text = (name: string, fallback?: string): string => {
  const i = args.indexOf(name);
  const value = i >= 0 ? args[i + 1] : fallback;
  if (value === undefined) throw new Error(`${name} is missing`);
  return value;
};
const number = (name: string, fallback: number): number => Number(text(name, String(fallback)));
const REPO = path.resolve(import.meta.dirname, '../..');
const app = path.resolve(text('--app'));
const home = path.resolve(text('--home'));
const out = path.resolve(text('--out'));
const cloudArg = text('--cloud', 'local');
const port = number('--port', 5184);
const doorsMin = number('--doors', 60);
const afterMin = number('--after', 15);
const tempo = number('--tempo', 1);
const phonesN = number('--phones', 150);
const seedN = number('--seed', 1);
/** Minutes lost on purpose, twice: in the welcome and in the Break before round 4. */
const lateMin = number('--late', 6);
const only = text('--rounds', '').split(',').filter(Boolean).map(Number);
/** Songs of the risky-moments pass (focus.ts), instead of a night; 0: a night. */
const focusSongs = number('--focus', 0);
const outages = text('--outages', '').split(',').filter(Boolean).map(Number);
if (home.includes('/Application Support/Quina')) throw new Error("--home is the person's own app: refused");
if (port === 5174) throw new Error("port 5174 is the night's own relay: refused");

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const log = new SoakLog(out);
/** The same night again for the same seed. */
let state = seedN >>> 0;
const random = (): number => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const cleanups: [string, () => unknown][] = [];
let ending = false;
let ended: Promise<void> | null = null;
/** Once, whoever asks: a second caller waits for the first one's cleaning up. */
function end(why: string): Promise<void> {
  ending = true;
  return (ended ??= (async () => {
    log.say(`ending: ${why}`);
    for (const [what, f] of cleanups.reverse()) await Promise.race([Promise.resolve().then(f).catch((e: unknown) => log.say(`cleaning up ${what}: ${String(e)}`)), sleep(20_000)]);
    fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ why, findings: log.summary() }, null, 1));
    console.log(JSON.stringify(log.summary(), null, 1));
  })());
}
/** The pids of this run's app, by its home: the window's, the supervisor's, the show's, the link's, keep-awake. */
const ours = (): number[] => {
  try {
    return execFileSync('pgrep', ['-f', home], { encoding: 'utf8' }).split('\n').map(Number).filter((p) => p > 0 && p !== process.pid && p !== process.ppid);
  } catch {
    return []; // pgrep found none
  }
};
process.on('SIGINT', () => void end('Ctrl-C').then(() => process.exit(130)));
process.on('SIGTERM', () => void end('SIGTERM').then(() => process.exit(143)));
process.on('unhandledRejection', (e) => log.finding('info', 'harness: an unhandled rejection', { error: String(e).slice(0, 400) }));

async function main(): Promise<void> {
  // ---- the cloud, with tonight's plan moved to now ----------------------------------------------------------------------
  let origin: string;
  let key = 'soak-local';
  if (cloudArg === 'local') {
    checkDist(DIST);
    const server: DevServer = await startDevServer({ configPath: writeConfig({ databaseId: 'local', dist: DIST }), vars: { LOADTEST_KEY: key, ACCESS_DEV: 'false', ORDERING_DEV_HOSTS: 'false' } });
    cleanups.push(['the local cloud', async () => {
      fs.writeFileSync(path.join(out, 'cloud.log'), server.output());
      await server.stop();
    }]);
    origin = server.http;
  } else {
    const checked = checkTarget(cloudArg);
    if (!checked.ok) throw new Error(checked.error);
    origin = checked.origin;
    key = readKey();
  }
  const headers = { [LOADTEST.keyHeader]: key };
  const health = (await (await fetch(`${origin}/api/health`)).json()) as { edition: string };
  if (health.edition !== LOADTEST.edition) throw new Error(`${origin} is not the run's own cloud: refused`);
  await seed(origin, headers);
  const { plan, savedAtMs } = (await (await fetch(`${origin}/api/plan`, { headers })).json()) as { plan: GamePlan; savedAtMs: number };
  const startAtMs = Date.now() + 3 * 60_000 + doorsMin * 60_000;
  // A shorter night keeps its rounds' kinds and sides under the numbers 1, 2, 3…
  const rounds = only.length > 0 ? plan.rounds.filter((r) => only.includes(r.number)).map((r, i) => ({ ...r, number: i + 1 })) : plan.rounds;
  const tonight = { ...plan, rounds, schedule: { ...plan.schedule, throws: (plan.schedule.throws ?? []).filter((t) => t.afterRound < rounds.length), doorsAtMs: startAtMs - 3_600_000, startAtMs } };
  const put = await fetch(`${origin}/api/plan`, { method: 'PUT', headers: { ...headers, 'content-type': 'application/json', 'x-quina-plan-base': String(savedAtMs) }, body: JSON.stringify(tonight) });
  if (!put.ok) throw new Error(`the plan was refused: ${String(put.status)} ${await put.text()}`);
  const proxy = new CloudProxy(origin);
  const line = await proxy.start();
  cleanups.push(['the proxy', () => proxy.stop()]);
  fs.writeFileSync(path.join(home, '.env.link'), `QUINA_CLOUD_URL=${line.replace(/^http/, 'ws')}/ws/show\nCF_ACCESS_CLIENT_ID=soak\nCF_ACCESS_CLIENT_SECRET=${key}\n`, { mode: 0o600 });

  // ---- the Mac app, as the tech starts it --------------------------------------------------------------------------------
  process.chdir(home);
  const child = spawn(path.join(app, 'Contents/MacOS/QuinaMusical'), ['--home', home, '--port', String(port), '--no-notification-request', '--test-socket'], { stdio: ['ignore', fs.openSync(path.join(out, 'app.log'), 'a'), fs.openSync(path.join(out, 'app.log'), 'a')] });
  child.on('exit', (code, signal) => ending || log.finding('bug', 'the Mac app exited', { code, signal }));
  let supervisor = await retry('the supervisor', () => connectApp(home, { app: 'soak' }));
  cleanups.push(['the app', async () => {
    await supervisor.cmd({ cmd: 'quit' }, 8_000).catch(() => {});
    child.kill();
    for (let i = 0; i < 20 && ours().length > 0; i++) await sleep(300);
    // Nothing of the run stays on the person's screen or speakers, whatever it was doing.
    for (const pid of ours()) try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // gone meanwhile
    }
  }]);
  supervisor.onMessage((m) => {
    if (m.type === 'notify') log.finding('warn', `the app notified: ${m.title}`, { body: m.body });
  });
  const banners = new Set<string>();
  setInterval(() => {
    for (const b of supervisor.view()?.estat.banners ?? []) if (!banners.has(b.title)) {
      banners.add(b.title);
      log.finding(b.level === 'fail' ? 'bug' : 'warn', `the app's banner: ${b.title}`, { level: b.level });
    }
  }, 2_000);
  void supervisor.closed.then(async () => {
    if (ending) return;
    log.finding('bug', "the app's supervisor closed its socket", {});
    supervisor = await retry('the supervisor again', () => connectApp(home, { app: 'soak' }));
  });
  const ready = await supervisor.untilView((v) => v.state === 'ready' || v.state === 'readyAfterGame' || v.state === 'notSetUp', 60_000);
  if (ready.state === 'notSetUp') {
    // As on a new laptop: the night's plan comes from the cloud first; the files are already here.
    log.say('a new laptop: preparing its plan');
    await supervisor.cmd({ cmd: 'prepareStep', step: 'plan' });
    await supervisor.untilView((v) => v.state === 'ready' || v.state === 'readyAfterGame', 60_000).catch(() => {});
  }
  if (!['ready', 'readyAfterGame'].includes(supervisor.view()?.state ?? '')) throw new Error(`the app is not set up: ${JSON.stringify(supervisor.view()?.estat.steps.flatMap((g) => g.steps.map((s) => `${s.state} ${s.name} ${s.detail ?? ''}`)))}`);
  const builtin = execFileSync('osascript', ['-l', 'JavaScript', '-e', "ObjC.import('AppKit'); $.NSScreen.screens.objectAtIndex(0).deviceDescription.objectForKey('NSScreenNumber').intValue"], { encoding: 'utf8' }).trim();
  await supervisor.cmd({ cmd: 'screen', op: 'display', screen: 1, where: 'local', displayId: Number(builtin) });
  // The projector in a corner of the laptop's own screen from its first moment, 4:3 as the night's: never over the
  // person's work. Without that the run stops.
  const corner = retry('the projector window', async () => {
    const r = await askApp(home, { do: 'webFrame', id: 'screen-1', frame: [0, 0, 640, 480] });
    if (r.ok !== true) throw new Error(String(r.error));
  }, 90_000);
  const started = await supervisor.cmd({ cmd: 'start', game: 'new', takeOver: true });
  if (!started.ok) throw new Error(`the show was not started: ${String(started.message)}`);
  await corner;
  await supervisor.untilView((v) => v.state === 'doors', 180_000);
  await sleep(3_000);
  const seen = (await askApp(home, { do: 'web' })) as { windows?: { id: string; frame: number[] }[] };
  if ((seen.windows?.find((w) => w.id === 'screen-1')?.frame[2] ?? 0) !== 640) throw new Error('the projector window covers the screen: stopped');
  await askApp(home, { do: 'window', open: false }).catch(() => {});
  log.say('the show runs: doors');

  // ---- the robot, the tablet, the phones ---------------------------------------------------------------------------------
  const remote = new Remote(`ws://127.0.0.1:${String(port)}/ws`);
  cleanups.push(['the remote', () => remote.close()]);
  await remote.until('the first state', () => true, 20_000);
  if (remote.state?.round && remote.state.scene !== 'before') throw new Error(`a new Game starts at the doors, not ${remote.state.scene}`);
  const flags = ['--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=IntensiveWakeUpThrottling', '--mute-audio'];
  const chrome = await chromium.launch({ channel: 'chrome', headless: true, args: flags });
  const safari = await webkit.launch({ headless: true });
  cleanups.push(['the browsers', async () => {
    await chrome.close();
    await safari.close();
  }]);
  const open = async (context: BrowserContext, name: string, urls: string[]): Promise<Page> => {
    const page = await context.newPage();
    page.on('pageerror', (e) => log.finding('bug', `${name}: a script error`, { name: e.name, message: e.message, stack: (e.stack ?? '').slice(0, 600), scene: remote.state?.scene, transition: remote.state?.transition?.recipe ?? null }));
    page.on('crash', () => log.finding('bug', `${name}: the page crashed`, {}));
    page.on('console', (m) => {
      if (m.type() !== 'error' && !(m.type() === 'warning' && m.text().includes('svelte.dev/e/'))) return;
      log.finding(m.text().includes('svelte.dev/e/') ? 'bug' : 'info', `${name} console: ${m.text().slice(0, 160)}`, { at: m.location().url, text: m.text().slice(0, 700) });
    });
    for (const url of urls) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await sleep(2_500);
    }
    return page;
  };
  const tabletUrl = /http:[^"]*\/console\/\?t=[^"]+/.exec(JSON.stringify(supervisor.view()?.adreces))?.[0] ?? `http://127.0.0.1:${String(port)}/console/`;
  log.say(`the tablet opens ${tabletUrl.replace(/t=.*/, 't=…')}`);
  const tabletPage = await open(await chrome.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ca-ES' }), 'tablet', [tabletUrl]);
  const android = await chrome.newContext({ ...devices['Pixel 7'], locale: 'ca-ES' });
  const iphone = await safari.newContext({ ...devices['iPhone 15'], locale: 'ca-ES' });
  // WebKit gives an error thrown by a rejected promise with no text at all: the page itself says what it was, and where.
  for (const context of [android, iphone]) await context.addInitScript(() => {
    addEventListener('unhandledrejection', (e) => {
      const r = e.reason as { name?: string; message?: string; stack?: string } | undefined;
      console.error(`unhandled rejection: ${String(r?.name)}: ${String(r?.message)} | ${String(r?.stack).slice(0, 400)}`);
    });
    addEventListener('error', (e) => {
      if (e.message) console.error(`error event: ${e.message} at ${e.filename}:${String(e.lineno)}:${String(e.colno)}`);
    });
  });
  const phoneUrls = (cards: number[]) => cards.map((c) => `${origin}/99/${String(c)}`);
  const androidPage = await open(android, 'android', phoneUrls([12, 34, 57, 510]));
  const iphonePage = await open(iphone, 'iphone', phoneUrls([3, 101, 555]));
  const pages: WatchedPage[] = [
    { name: 'tablet', page: tabletPage, song: '[data-testid="now-playing"]' },
    { name: 'android', page: androidPage, song: '[data-testid="now"]' },
    { name: 'iphone', page: iphonePage, song: '[data-testid="now"]' },
  ];
  const watch = new Watch({ home, remote, log, pages, browser: chrome });
  watch.start();
  new Schedule(remote, log, tonight.schedule).start();
  cleanups.push(['the watcher', () => watch.stop()]);
  const room = new Room({ origin, headers, phones: phonesN, arriveMs: doorsMin * 60_000 * 0.9, log, remote });
  cleanups.push(['the room', () => room.stop()]);

  if (focusSongs > 0) {
    const focus = new Focus({ home, origin, remote, tablet: await Tablet.open(tabletPage), cards: new Cards(path.join(REPO, 'data/media/2026/cards/cards.json')), log, chrome, safari, android: androidPage, iphone: iphonePage, rounds: rounds.map((r) => ({ number: r.number, kind: r.kind, cardType: r.cardType, side: r.side ?? 1 })), songs: focusSongs });
    await focus.run();
    return;
  }

  // ---- what a night does to phones and lines ---------------------------------------------------------------------------------
  const cdp = await android.newCDPSession(androidPage);
  const lock = setInterval(() => void (async () => {
    // The phone in a pocket: the page frozen by the browser, then looked at again.
    watch.away.add('android');
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' }).catch(() => {});
    await sleep(40_000 + random() * 120_000);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
    await sleep(6_000);
    watch.away.delete('android');
  })(), 11 * 60_000);
  const signal = setInterval(() => void (async () => {
    watch.away.add('iphone');
    await iphone.setOffline(true).catch(() => {});
    await sleep(15_000 + random() * 60_000);
    await iphone.setOffline(false).catch(() => {});
    await sleep(15_000);
    watch.away.delete('iphone');
  })(), 17 * 60_000);
  cleanups.push(['the timers', () => {
    clearInterval(lock);
    clearInterval(signal);
  }]);
  const t0 = Date.now();
  for (const [i, at] of outages.entries()) setTimeout(() => void (async () => {
    const silent = i % 2 === 1;
    log.say(`the laptop loses the cloud${silent ? ', without a goodbye' : ''} for 3 min`);
    watch.away.add('android').add('iphone');
    if (silent) proxy.silent();
    else proxy.cut();
    await sleep(180_000);
    proxy.up();
    log.say('the laptop has its signal back');
    await sleep(45_000);
    watch.away.delete('android');
    watch.away.delete('iphone');
  })(), at * 60_000 - (Date.now() - t0));

  // ---- the night --------------------------------------------------------------------------------------------------------------
  const cards = new Cards(path.join(REPO, 'data/media/2026/cards/cards.json'));
  const eyes = new Eyes({ home, remote, log, watch, cards, phones: pages.filter((p) => p.name !== 'tablet'), rounds: rounds.map((r) => ({ number: r.number, kind: r.kind, cardType: r.cardType, side: r.side ?? 1 })) });
  cleanups.push(['the eyes', () => {
    eyes.stop();
    log.say(`looked at and right: ${JSON.stringify(eyes.counted)}`);
  }]);
  const presenter = new Presenter({
    remote, tablet: await Tablet.open(tabletPage), cards, log, tempo, afterMs: afterMin * 60_000, random, startAtMs,
    rounds: rounds.map((r) => ({ number: r.number, kind: r.kind, cardType: r.cardType, side: r.side ?? 1 })), shot: (name) => void watch.shoot(name),
    delays: { welcomeMin: lateMin, breakBefore: rounds.length > 6 ? { 4: lateMin } : { 2: lateMin } }, handPaceRound: rounds.length > 6 ? 9 : 0,
  });
  cleanups.push(['the presenter', () => {
    presenter.stop = true;
  }]);
  await presenter.run();
  log.say('the music ended: every phone and the cloud are compared');

  // ---- the morning after: nothing lost anywhere ---------------------------------------------------------------------------------
  room.quiet();
  await sleep(100_000);
  await watch.shoot('end');
  const exported = (await (await fetch(`${origin}/api/export`, { headers })).json()) as { publicState: unknown; currentGameId: string; games: { gameId: string; entries: { seq: number; kind: string }[] }[] };
  const match = room.matching(JSON.stringify(exported.publicState));
  log.say(`phones with exactly the cloud's state: ${String(match.same)} of ${String(match.online)} on (${String(match.of)} in all)`);
  if (match.same !== match.online) log.finding('bug', "a phone does not hold the cloud's state", match);
  const entries = exported.games.find((g) => g.gameId === exported.currentGameId)?.entries ?? [];
  fs.writeFileSync(path.join(out, 'journal-cloud.json'), JSON.stringify(entries));
  const gaps = entries.filter((e, i) => e.seq !== i + 1).length;
  log.say(`the cloud's journal: ${String(entries.length)} entries, ${String(gaps)} gaps`);
  if (gaps > 0) log.finding('bug', "the cloud's journal has gaps", { gaps });
  fs.writeFileSync(path.join(out, 'cloud-stats.json'), await (await fetch(`${origin}/api/stats`, { headers })).text());
  const stop = Date.now();
  await supervisor.cmd({ cmd: 'stop', force: false });
  await supervisor.untilView((v) => v.state === 'ready' || v.state === 'readyAfterGame', 120_000).then((v) => log.say(`the show stopped in ${String(Math.round((Date.now() - stop) / 1000))} s: ${v.estat.header.title}`), () => log.finding('bug', 'the show did not stop in 2 min', { state: supervisor.view()?.state }));
}

async function retry<T>(what: string, f: () => Promise<T>, forMs = 60_000): Promise<T> {
  for (const deadline = Date.now() + forMs; ; await sleep(150)) {
    try {
      return await f();
    } catch (error) {
      if (Date.now() > deadline) throw new Error(`${what}: ${String(error)}`);
    }
  }
}

try {
  await main();
  await end('the night is over');
  process.exit(0);
} catch (error) {
  log.finding('bug', 'the run stopped', { error: String(error instanceof Error ? error.stack : error).slice(0, 1_500) });
  await end('an error');
  process.exit(1);
}
