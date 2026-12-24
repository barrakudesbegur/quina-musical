// What a person beside the laptop for five hours would miss: memory that creeps up, a screen that stops following, a
// landing a little later each hour, a second of silence, a page that forgets to clean up. Every 30 s it measures every
// process and page; on every landing it checks that every screen shows the same song.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Browser, Page } from '@playwright/test';
import { askApp, listenShow, webEval } from './app.ts';
import type { SoakLog } from './log.ts';
import type { Remote } from './remote.ts';

const run = promisify(execFile);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface WatchedPage {
  name: string;
  page: Page;
  /** Where it says the song it shows. */
  song: string;
}

export interface WatchOptions {
  home: string;
  remote: Remote;
  log: SoakLog;
  pages: WatchedPage[];
  browser: Browser;
}

/** DOM size, running animations and frames a second, in one page. */
const PROBE = `(() => ({
  nodes: document.getElementsByTagName('*').length,
  animations: document.getAnimations().length,
  heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
  resources: performance.getEntriesByType('resource').length,
  brokenImages: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.currentSrc !== '').length,
  scene: (document.querySelector('[data-scene]') || document.documentElement).getAttribute('data-scene'),
}))()`;

export class Watch {
  private readonly o: WatchOptions;
  private stopped = false;
  private quietSinceMs: number | null = null;
  private readonly scheduled = new Map<string, { landAtMs: number; to: number }>();
  private lastHealth: Record<string, unknown> = {};
  private lastUnderruns = 0;
  private stopShow: () => void = () => {};
  /** How late each landing came, for the hours' comparison. */
  readonly landLateMs: { atMs: number; ms: number }[] = [];

  constructor(options: WatchOptions) {
    this.o = options;
  }

  start(): void {
    const { home, remote, log } = this.o;
    this.stopShow = listenShow(home, (m) => this.onShow(m), () => log.finding('warn', "the show's socket closed", {}));
    remote.listeners.push((e) => {
      if (e.type === 'transition.scheduled') this.scheduled.set(String(e.id), { landAtMs: Number(e.landAtMs), to: Number(e.to) });
      else if (e.type === 'transition.landed') void this.onLanded(e);
    });
    void this.loop();
    void this.shots();
  }

  stop(): void {
    this.stopped = true;
    this.stopShow();
  }

  private onShow(m: Record<string, unknown>): void {
    const { log, remote } = this.o;
    if (m.type === 'health') {
      const h = m.health as Record<string, unknown>;
      const out = h.output as { underrunEvents?: number; underrunSec?: number; lost?: boolean } | undefined;
      if (out?.underrunEvents !== undefined && out.underrunEvents > this.lastUnderruns) log.finding('warn', 'the sound broke up (underrun)', { events: out.underrunEvents, totalSec: out.underrunSec, rssMB: h.rssMB, pagedOut: h.pagedOut });
      this.lastUnderruns = out?.underrunEvents ?? this.lastUnderruns;
      if (h.pagedOut === true && this.lastHealth.pagedOut !== true) log.finding('warn', 'the decoded audio is paged out (this Mac is short of memory)', { rssMB: h.rssMB, decodedMB: h.decodedMB });
      if (h.contextState !== 'running') log.finding('bug', `the audio context is ${String(h.contextState)}`, {});
      this.lastHealth = h;
    } else if (m.type === 'audioStall' && m.sinceMs !== null) log.finding('bug', 'the audio clock stalled', { sinceMs: m.sinceMs });
    else if (m.type === 'error') log.finding('bug', 'the show said an error', { message: String(m.message).slice(0, 600) });
    else if (m.type === 'level') {
      // Silence nobody asked for: under −60 dB for 5 s in a moment that always has music.
      const s = remote.state;
      const loud = typeof m.rmsDb === 'number' && m.rmsDb > -60;
      const wanted = s !== null && s.status !== 'locked' && s.musicStopped !== true && s.shuffle === null;
      if (loud || !wanted) this.quietSinceMs = null;
      else {
        this.quietSinceMs ??= Date.now();
        const ms = Date.now() - this.quietSinceMs;
        if (ms > 5_000) {
          log.finding('bug', 'silence for 5 s that nobody asked for', { ...remote.where(), rmsDb: m.rmsDb, alert: s?.musicAlert });
          this.quietSinceMs = Date.now() + 60_000;
        }
      }
    }
  }

  private async onLanded(e: Record<string, unknown>): Promise<void> {
    const { log, remote } = this.o;
    const plan = this.scheduled.get(String(e.id));
    this.scheduled.delete(String(e.id));
    if (this.scheduled.size > 50) this.scheduled.clear();
    const songId = Number(e.songId);
    if (plan) {
      const late = Number(e.atMs) - plan.landAtMs;
      this.landLateMs.push({ atMs: Date.now(), ms: late });
      log.write('landings', { round: remote.state?.round.number, position: e.position, songId, lateMs: Math.round(late * 10) / 10, heardAfterMs: Date.now() - Number(e.atMs) });
      if (Math.abs(late) > 100) log.finding('bug', 'a song landed off its planned moment', { lateMs: late, songId });
      if (plan.to !== songId) log.finding('bug', 'another song landed than the one announced', { planned: plan.to, songId });
    }
    await sleep(2_500);
    if (remote.state?.current?.songId !== songId || remote.state.scene !== 'play' || remote.state.pause) return;
    for (const { name, page, song } of this.o.pages) {
      if (this.away.has(name) || (name === 'tablet' && remote.state.padOpen)) continue; // the pad covers the song
      const shown = await page.evaluate((s) => document.querySelector(s)?.getAttribute('data-song-id') ?? null, song).catch((error: unknown) => `error: ${String(error).slice(0, 80)}`);
      if (shown !== String(songId) && (remote.state as { current: { songId: number } | null }).current?.songId === songId) await this.behind(name, songId, shown, () => page.evaluate((s) => document.querySelector(s)?.getAttribute('data-song-id') ?? null, song));
    }
    const drum = () => webEval<string | null>(this.o.home, 'screen-1', `(document.querySelector('[data-testid="drum"]') || {getAttribute(){return null}}).getAttribute('data-landed-id')`);
    const shown = await drum().catch((error: unknown) => `error: ${String(error).slice(0, 80)}`);
    // As a Spin starts the drum lets go of the last landing: nothing to compare until the next one.
    if (shown !== String(songId) && remote.state.current.songId === songId && remote.state.transition === null && remote.state.suspense === null) await this.behind('projector', songId, shown, drum);
  }

  /** Screens a test took off the network on purpose. */
  readonly away = new Set<string>();

  private async behind(name: string, songId: number, shown: string | null, again: () => Promise<string | null>): Promise<void> {
    const since = Date.now();
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      if (this.o.remote.state?.current?.songId !== songId || this.o.remote.state.pause || (name === 'tablet' && this.o.remote.state.padOpen) || this.away.has(name) || (name === 'projector' && (this.o.remote.state.transition !== null || this.o.remote.state.suspense !== null))) return;
      if ((await again().catch(() => null)) === String(songId)) {
        const ms = 2_500 + Date.now() - since;
        return void this.o.log.finding(ms > 5_000 ? 'warn' : 'info', `${name} showed a landing late`, { ms, songId, shown });
      }
    }
    this.o.log.finding('bug', `${name} does not show the song playing`, { songId, shown, ...this.o.remote.where() });
    await this.shoot(`behind-${name}`);
  }

  async shoot(name: string): Promise<void> {
    const at = path.join(this.o.log.dir, 'shots', `${this.o.log.at()}-${name}`);
    await askApp(this.o.home, { do: 'webSnapshot', id: 'screen-1', path: `${at}-projector.png` }).catch(() => {});
    for (const { name: page, page: p } of this.o.pages) await p.screenshot({ path: `${at}-${page}.jpg`, type: 'jpeg', quality: 70, timeout: 8_000 }).catch(() => {});
  }

  /** Every screen every 10 minutes, and 4 s into each new kind of scene of each round. */
  private async shots(): Promise<void> {
    let scene = '';
    let lastMs = 0;
    while (!this.stopped) {
      await sleep(1_000);
      const s = this.o.remote.state;
      if (!s) continue;
      const now = `${String(s.round.number)}-${s.scene}`;
      if (now !== scene || Date.now() - lastMs > 600_000) {
        scene = now;
        lastMs = Date.now();
        await sleep(4_000);
        await this.shoot(`r${now}`);
      }
    }
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      const from = Date.now();
      await this.sample().catch((error: unknown) => this.o.log.finding('info', 'watch: a sample failed', { error: String(error).slice(0, 300) }));
      await sleep(Math.max(1_000, 30_000 - (Date.now() - from)));
    }
  }

  private async sample(): Promise<void> {
    const { home, log, remote, pages } = this.o;
    const row: Record<string, unknown> = { at: log.at(), ...remote.where(), health: this.lastHealth };
    // Every process of this run: the app, its supervisor, the show, the link, and the web pages'.
    const { stdout } = await run('ps', ['-Axo', 'pid=,rss=,pcpu=,command=']);
    const web = (await askApp(home, { do: 'web' }).catch(() => null)) as { windows?: { id: string; webProcess?: number; crashes?: number }[] } | null;
    row.web = web?.windows;
    const webPids = new Map((web?.windows ?? []).map((w) => [Number(w.webProcess), w.id]));
    const processes: Record<string, { rssMB: number; cpu: number; n: number }> = {};
    let foreign = 0;
    for (const line of stdout.split('\n')) {
      const match = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/.exec(line);
      if (!match) continue;
      const [, pid, rss, cpu, command] = match as unknown as [string, string, string, string, string];
      const name = webPids.get(Number(pid)) ?? (command.includes(home) ? (command.includes('night/main.ts') ? 'show' : command.includes('supervisor/main.ts') ? 'supervisor' : command.includes('MacOS/QuinaMusical') ? 'app' : /link|laptop/.test(command) ? 'link' : 'other') : command.includes('playwright_chromiumdev_profile') || command.includes('soak-chrome') ? 'chrome' : /ms-playwright\/webkit|WebKit.*Playwright/.test(command) ? 'webkit' : Number(pid) === process.pid ? 'harness' : null);
      if (name === null) {
        foreign += Number(cpu);
        continue;
      }
      const p = (processes[name] ??= { rssMB: 0, cpu: 0, n: 0 });
      p.rssMB += Math.round(Number(rss) / 1024);
      p.cpu = Math.round((p.cpu + Number(cpu)) * 10) / 10;
      p.n += 1;
    }
    row.processes = processes;
    row.foreignCpu = Math.round(foreign);
    row.load = (await import('node:os')).loadavg()[0];
    const swap = await run('sysctl', ['-n', 'vm.swapusage']).then((r) => /used = ([\d.]+)M/.exec(r.stdout)?.[1] ?? null, () => null);
    row.swapMB = swap === null ? null : Math.round(Number(swap));
    const probes: Record<string, unknown> = {};
    for (const { name, page } of pages) {
      if (this.away.has(name)) continue;
      probes[name] = await page.evaluate(PROBE).catch((error: unknown) => ({ error: String(error).slice(0, 120) }));
    }
    // What each phone keeps for when it has no signal (the player's worker: covers and logos in its media cache).
    for (const { name, page } of pages) if (name !== 'tablet' && !this.away.has(name)) {
      const kept = await page.evaluate(async () => {
        const all: Record<string, number> = {};
        for (const key of await caches.keys()) all[key] = (await (await caches.open(key)).keys()).length;
        return all;
      }).catch(() => null);
      Object.assign(probes[name] as object, { kept });
    }
    for (const id of ['screen-1', 'console']) probes[id] = await webEval(home, id, PROBE).catch((error: unknown) => ({ error: String(error).slice(0, 120) }));
    row.pages = probes;
    for (const [name, probe] of Object.entries(probes)) {
      const broken = (probe as { brokenImages?: number }).brokenImages ?? 0;
      if (broken > 0 && !this.away.has(name)) log.finding('warn', `${name} shows images that did not load`, { broken, scene: remote.state?.scene });
    }
    row.schedule = remote.state && { gameEndMs: remote.state.schedule.gameEndMs, roundEndMs: remote.state.schedule.roundEndMs, drift: remote.state.schedule.gameDriftSec, pace: remote.state.pace.sec };
    row.quietForMs = Date.now() - remote.lastMessageAtMs;
    log.write('samples', row);
    if (foreign > 350) log.finding('info', 'something else is loading this Mac', { cpu: Math.round(foreign) });
    if (Date.now() - remote.lastMessageAtMs > 15_000) log.finding('bug', 'the show has said nothing for 15 s', { ms: Date.now() - remote.lastMessageAtMs });
    fs.writeFileSync(path.join(log.dir, 'latest.json'), JSON.stringify(row, null, 1));
  }
}
