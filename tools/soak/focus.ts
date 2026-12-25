// The risky moments of a release, one after another, on the real app: the show killed at each step of the opening, things
// pressed while something moves on the projector, phones opened and reloaded while the song on their card plays, the
// starts after a failed check. run.ts `--focus` plays this instead of a night. Every answer goes to checks.ndjson.
import { execFileSync } from 'node:child_process';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { devices } from '@playwright/test';
import type { ShowState } from '@quina/protocol';
import { askApp, listenShow, webEval } from './app.ts';
import type { Cards, RoundRules } from './cards.ts';
import type { SoakLog } from './log.ts';
import type { Remote } from './remote.ts';
import type { Tablet } from './tablet.ts';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface FocusOptions {
  home: string;
  origin: string;
  remote: Remote;
  tablet: Tablet;
  cards: Cards;
  log: SoakLog;
  chrome: Browser;
  safari: Browser;
  android: Page;
  iphone: Page;
  rounds: (RoundRules & { number: number; kind: string })[];
  /** How many songs of round 1 to interrupt. */
  songs: number;
}

/** What of the projector is off its place now. */
export interface Off {
  scene: string | null;
  scale: string;
  off: number;
  seen: number;
  sample: string | null;
  letters: number;
  title: string | null;
  titleHidden: boolean;
  landed: string | null;
  ghosts: number;
}
export const OFF = `(() => {
  const seen = [...document.querySelectorAll('#drum > *')].filter((e) => e.style.visibility === 'visible');
  const off = seen.filter((e) => /translateY|rotateZ|calc\\(var/.test(e.style.transform));
  const shown = [...document.querySelectorAll('[data-scene]')].find((e) => !e.hidden && e.getClientRects().length > 0);
  const title = document.querySelector('.play__title');
  return {
    scene: shown ? shown.getAttribute('data-scene') : null,
    scale: document.querySelector('#reticle') ? document.querySelector('#reticle').style.scale : '',
    off: off.length, seen: seen.length, sample: off[0] ? off[0].style.transform : null,
    letters: [...document.querySelectorAll('.letters')].filter((e) => !e.hidden && e.getClientRects().length > 0).length,
    title: title ? title.textContent : null, titleHidden: title ? title.style.opacity === '0' : false,
    landed: document.querySelector('[data-testid="drum"]') ? document.querySelector('[data-testid="drum"]').getAttribute('data-landed-id') : null,
    ghosts: document.querySelectorAll('.play__ghosts > *').length,
  };
})()`;

export const resting = (o: Off): boolean => o.scale === '' && o.off === 0 && o.letters === 0 && !o.titleHidden;

export class Focus {
  private readonly o: FocusOptions;
  private levelDb: number | null = null;
  private levelAtMs = 0;
  private landings: { atMs: number; songId: number; position: number }[] = [];
  private shotN = 0;
  private killedAtMs = 0;
  passed = 0;
  failed = 0;

  constructor(o: FocusOptions) {
    this.o = o;
    listenShow(o.home, (m) => {
      if (m.type !== 'level') return;
      this.levelDb = typeof m.rmsDb === 'number' ? m.rmsDb : null;
      this.levelAtMs = Date.now();
    }, () => {});
    o.remote.listeners.push((e) => {
      if (e.type === 'transition.landed') this.landings.push({ atMs: Date.now(), songId: Number(e.songId), position: Number(e.position) });
    });
  }

  private get s(): ShowState {
    if (!this.o.remote.state) throw new Error('no state');
    return this.o.remote.state;
  }

  private check(name: string, ok: boolean, detail: Record<string, unknown> = {}): boolean {
    if (ok) this.passed += 1;
    else this.failed += 1;
    this.o.log.write('checks', { name, ok, ...detail });
    if (ok) console.log(`  ok   ${name} ${JSON.stringify(detail).slice(0, 220)}`);
    else this.o.log.finding('bug', name, detail);
    return ok;
  }

  private stage<T>(js: string): Promise<T | null> {
    return webEval<T>(this.o.home, 'screen-1', js);
  }

  private async off(): Promise<Off> {
    return (await this.stage<Off>(OFF)) as Off;
  }

  async shot(name: string, phones = false): Promise<void> {
    const at = `${this.o.log.dir}/shots/f${String(++this.shotN).padStart(3, '0')}-${name}`;
    await askApp(this.o.home, { do: 'webSnapshot', id: 'screen-1', path: `${at}-projector.png` }).catch(() => {});
    if (phones) for (const [n, p] of [['android', this.o.android], ['iphone', this.o.iphone]] as const) await p.screenshot({ path: `${at}-${n}.jpg`, type: 'jpeg', quality: 70, timeout: 8_000 }).catch(() => {});
  }

  private async sounding(withinMs = 12_000): Promise<number | null> {
    const from = Date.now();
    while (Date.now() - from < withinMs) {
      if (this.levelAtMs > from && this.levelDb !== null && this.levelDb > -60) return Date.now() - from;
      await sleep(100);
    }
    return null;
  }

  /** The show's process, killed as a crash would; how long until it says its state again. */
  private async kill(name: string, same: (s: ShowState) => Record<string, unknown>, okAfter?: (s: ShowState) => boolean): Promise<void> {
    const { remote, home } = this.o;
    // The supervisor gives a show up that falls again within 30 s of its start: a crash loop, not what is tried here.
    await sleep(Math.max(0, this.killedAtMs + 42_000 - Date.now()));
    this.killedAtMs = Date.now();
    const before = same(this.s);
    const pids = execFileSync('ps', ['-Axo', 'pid=,command='], { encoding: 'utf8' }).split('\n').filter((l) => l.includes(home) && l.includes('night/main.ts')).map((l) => Number.parseInt(l, 10));
    if (pids.length === 0) return void this.check(`${name}: the show's process is found`, false);
    const from = Date.now();
    for (const pid of pids) process.kill(pid, 'SIGKILL');
    await sleep(400);
    await remote.waitFor(() => (remote.lastMessageAtMs > from + 350 && remote.state ? true : null), 40_000, true);
    const backMs = Date.now() - from;
    await sleep(2_500);
    const after = same(this.s);
    const heard = await this.sounding();
    const ok = okAfter ? okAfter(this.s) : JSON.stringify(before) === JSON.stringify(after);
    this.check(`${name}: killed, it comes back where it was`, ok, { backMs, before, after, scene: this.s.scene, pause: Boolean(this.s.pause), hold: this.s.hold?.reason ?? null });
    this.check(`${name}: there is music after the restart`, heard !== null, { ms: heard, levelDb: this.levelDb, pause: Boolean(this.s.pause) });
    await sleep(3_000);
    await this.shot(`after-kill-${name.replace(/\W+/g, '-')}`, true);
  }

  private async press(what: string, selector: string, happened: (s: ShowState) => boolean, holdMs = 70, waitMs = 3_000): Promise<number | null> {
    const from = Date.now();
    const found = await this.o.tablet.press(selector, holdMs);
    const ok = found && (await this.o.remote.waitFor(() => (this.o.remote.state && happened(this.o.remote.state) ? true : null), waitMs, true));
    if (!ok) {
      this.o.log.finding('bug', found ? `tablet: ${what} pressed, nothing happened` : `tablet: ${what} not there to press`, { ...this.o.remote.where() });
      await this.o.tablet.page.screenshot({ path: `${this.o.log.dir}/shots/tablet-${what.replace(/\W+/g, '-')}-${String(Date.now())}.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
      return null;
    }
    return Date.now() - from;
  }

  // ---- 1: the opening, killed at every step ---------------------------------------------------------------------------------
  private async prizes(page: Page): Promise<{ locked: boolean; text: string } | null> {
    return page.evaluate(() => {
      const el = document.querySelector('.prizes__page');
      return el ? { locked: el.getAttribute('data-locked') === 'true', text: (el.textContent ?? '').replace(/\s+/g, ' ').slice(0, 160) } : null;
    });
  }

  private async openPrizes(page: Page): Promise<void> {
    if (await this.prizes(page)) return;
    await page.locator('[data-testid="corner-info"]').click({ timeout: 6_000 });
    await sleep(900);
    if (!(await this.prizes(page))) await page.getByRole('tab', { name: 'Premis' }).click({ timeout: 4_000 });
    await sleep(700);
  }

  private async closeDrawer(page: Page): Promise<void> {
    for (let i = 0; i < 3 && (await this.prizes(page).catch(() => null)); i++) {
      await page.keyboard.press('Escape').catch(() => {});
      await sleep(700);
    }
  }

  async opening(): Promise<void> {
    const { log, remote, tablet, cards } = this.o;
    log.say('FOCUS 1: the opening');
    await remote.command('addCardsInPlay', { ranges: '1-190' });
    cards.sell(1, 190);
    await this.shot('doors', true);
    const phones = [['android', this.o.android], ['iphone', this.o.iphone]] as const;
    for (const [n, p] of phones) await this.openPrizes(p).catch((e: unknown) => log.finding('warn', `${n}: the prizes did not open`, { error: String(e).slice(0, 200) }));
    for (const [n, p] of phones) this.check(`${n}: round 1's prizes are secret at the doors`, (await this.prizes(p))?.locked === true, { prizes: await this.prizes(p) });
    // A double tap: the second would unlock the prizes for good.
    const start = '[data-testid="night-start"]';
    await tablet.press(start);
    await tablet.press('.thumb-cluster__slot--next .button', 60).catch(() => false);
    await sleep(1_500);
    this.check('a double tap on «Començar la nit» stays at the Welcome', this.s.scene === 'roundStart' && this.s.intro?.welcome === true, { intro: this.s.intro });
    await sleep(4_000);
    this.check('the Welcome plays its own song', /mii/i.test(JSON.stringify(this.s.introTrack ?? '')), { track: this.s.introTrack });
    await this.shot('welcome', true);
    for (const [n, p] of phones) this.check(`${n}: round 1's prizes are still secret at the Welcome`, (await this.prizes(p))?.locked === true, { prizes: await this.prizes(p) });
    const intro = (s: ShowState) => ({ scene: s.scene, round: s.intro?.round ?? null, welcome: s.intro?.welcome ?? false, revealed: s.prizes?.revealed.map((r) => r.round) ?? [] });
    await this.kill('at the Welcome', intro);
    this.check("the Welcome's own song after the restart", /mii/i.test(JSON.stringify(this.s.introTrack ?? '')), { track: this.s.introTrack });

    // On to the prizes: how long until a phone shows them, through the real cloud.
    const from = Date.now();
    await this.press('Premis de la Quina 1', '[data-testid="to-prizes"]', (s) => s.intro !== null && !s.intro.welcome);
    for (const [n, p] of phones) {
      let ms: number | null = null;
      while (Date.now() - from < 20_000) {
        if ((await this.prizes(p))?.locked === false) {
          ms = Date.now() - from;
          break;
        }
        await sleep(100);
      }
      this.check(`${n}: round 1's prizes unlock through the cloud`, ms !== null, { ms, prizes: await this.prizes(p) });
    }
    await sleep(6_000);
    this.check("round 1's own song at its prizes", /coconut/i.test(JSON.stringify(this.s.introTrack ?? '')), { track: this.s.introTrack });
    await this.shot('prizes', true);
    await this.kill('at the prizes', intro);
    await this.press('Enrere at the prizes', '.thumb-cluster__slot--back .button', (s) => s.intro?.welcome === true, 1_300);
    await sleep(2_500);
    await this.shot('back-to-welcome', true);
    this.check('Enrere from the prizes goes to the Welcome, with its song', this.s.intro?.welcome === true && /mii/i.test(JSON.stringify(this.s.introTrack ?? '')), { intro: this.s.intro, track: this.s.introTrack });
    // Held, Enrere acts under the finger: the doors' own buttons come in its place before it is lifted.
    for (const hold of [1_300, 1_000, 2_500]) {
      if (this.s.scene === 'before') await this.press('Començar la nit again', start, (s) => s.scene === 'roundStart');
      await sleep(2_000);
      const at = await tablet.press('.thumb-cluster__slot--back .button', hold);
      await remote.waitFor(() => (this.s.scene === 'before' ? true : null), 3_000, true);
      await sleep(1_500);
      const open = await tablet.page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.className));
      this.check(`Enrere held ${String(hold)} ms at the Welcome goes to the doors and opens nothing`, this.s.scene === 'before' && open.length === 0, { found: at, scene: this.s.scene, open });
      if (open.length > 0) {
        await tablet.page.screenshot({ path: `${log.dir}/shots/tablet-enrere-${String(hold)}.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
        await tablet.page.keyboard.press('Escape');
        await sleep(800);
      }
    }
    await this.shot('back-to-doors', true);
    await this.press('Començar la nit again', start, (s) => s.scene === 'roundStart');
    await sleep(2_500);
    await this.press('Premis de la Quina 1 again', '[data-testid="to-prizes"]', (s) => s.intro !== null && !s.intro.welcome);
    await sleep(2_500);
    for (const [, p] of phones) await this.closeDrawer(p);
    await this.shuffle('the Shuffle', true);
  }

  // ---- 2: the Shuffle, filmed, and killed in its middle -------------------------------------------------------------------------
  private async shuffle(name: string, kill: boolean): Promise<void> {
    const { log, remote } = this.o;
    await this.press('Barreja', '[data-testid="shuffle"]', (s) => s.shuffle !== null || s.scene === 'play');
    const from = Date.now();
    if (kill) {
      for (const at of [600, 1_600, 2_600]) {
        await sleep(Math.max(0, at - (Date.now() - from)));
        await this.shot(`${name.replace(/\W+/g, '-')}-to-kill-${String(at)}`);
      }
      const drawn = JSON.stringify(this.s.queue);
      await this.kill('in the middle of the Shuffle', (s) => ({ round: s.round.number }), (s) => ['play', 'roundStart'].includes(s.scene) && s.round.number === 1);
      this.check('the Queue drawn before the crash is the one after it', JSON.stringify(this.s.queue) === drawn || this.s.scene === 'roundStart', { scene: this.s.scene, shuffle: this.s.shuffle, intro: this.s.intro });
      log.say(`after the crash in the Shuffle: ${JSON.stringify({ ...remote.where(), intro: this.s.intro, shuffle: this.s.shuffle })}`);
      if (this.s.scene === 'roundStart' && this.s.intro) await this.shuffle('the Shuffle again', false);
      return;
    }
    for (const at of [300, 900, 1_600, 2_300, 3_000, 3_700, 4_400, 5_100, 5_800, 6_500, 7_200, 7_900, 8_700]) {
      const wait = at - (Date.now() - from);
      if (wait > 0) await sleep(wait);
      await this.shot(`${name.replace(/\W+/g, '-')}-${String(at).padStart(4, '0')}`);
    }
    await remote.until('the Shuffle over', (s) => s.scene === 'play', 30_000);
    this.check(`${name} ends in the round`, true, { ms: Date.now() - from });
  }

  // ---- 3: a round, interrupted while something moves -----------------------------------------------------------------------------
  private async land(why: string): Promise<{ ms: number; songId: number }> {
    const { remote } = this.o;
    const n = this.landings.length;
    const from = Date.now();
    if (remote.state?.transition === null) await remote.command('next');
    await remote.waitFor(() => (this.landings.length > n ? true : null), 45_000);
    const l = this.landings.at(-1) as { atMs: number; songId: number };
    this.o.log.write('starts', { why, ms: l.atMs - from, songId: l.songId });
    return { ms: l.atMs - from, songId: l.songId };
  }

  /** Waits until something of the projector moves; which. */
  private async moving(forMs: number): Promise<string | null> {
    const from = Date.now();
    while (Date.now() - from < forMs) {
      const o = await this.off();
      if (o.letters > 0) return 'title';
      if (o.off > 0 && /rotateZ/.test(o.sample ?? '')) return o.scale === '' ? 'drum' : 'window';
      if (o.off > 0 || o.scale !== '') return 'knock';
      await sleep(40);
    }
    return null;
  }

  /** At rest a moment after what was pressed, and it stays so. */
  private async rests(what: string, detail: Record<string, unknown>): Promise<void> {
    await sleep(700);
    const bad: Off[] = [];
    for (let i = 0; i < 12; i++) {
      const o = await this.off();
      if (!resting(o)) bad.push(o);
      await sleep(150);
    }
    const ok = this.check(`the projector rests after ${what}`, bad.length === 0, { ...detail, bad: bad.length, last: bad.at(-1) });
    if (!ok || Math.random() < 0.25) await this.shot(`rest-${what.replace(/\W+/g, '-')}${ok ? '' : '-BAD'}`);
  }

  private async sameSong(what: string): Promise<void> {
    const { remote } = this.o;
    await sleep(1_800);
    const o = await this.off();
    const want = this.s.current?.songId ?? null;
    if (this.s.transition || this.s.scene !== 'play') return;
    this.check(`the projector shows the song playing after ${what}`, o.landed === String(want ?? ''), { landed: o.landed, want, title: o.title, ...remote.where() });
  }

  private async failCheck(): Promise<void> {
    const { remote, cards } = this.o;
    const rules = this.o.rounds.find((r) => r.number === this.s.round.number) as RoundRules;
    const landed = new Set(this.landings.map((l) => l.songId));
    const wrong = cards.playing(rules).filter((id) => !cards.has('line', id, rules, landed));
    const id = wrong[Math.floor(Math.random() * wrong.length)] as number;
    await remote.command('claim', { cardIds: [id] });
    await remote.until('the Check', (s) => s.scene === 'check', 8_000);
    await this.rests('a claim', {});
    await this.shot('check');
    for (let i = 0; i < 40 && this.s.scene === 'check'; i++) {
      const c = this.s.check;
      if (!c) break;
      if (!c.cue) await remote.command('checkNext', { claimId: c.claimId, step: c.revealed.length }).catch(() => {});
      await sleep(650);
    }
    await remote.until('back in the round', (s) => s.scene === 'play', 25_000);
    await sleep(1_500);
    const { ms, songId } = await this.land('after a failed Check');
    this.check('the song after a failed Check lands in 3 to 5.5 s', ms >= 2_700 && ms <= 6_200, { ms, songId });
    await this.sameSong('a failed Check');
  }

  /** Phones opened, and reloaded, while the song on their card plays: never an empty home. */
  private async phones(songId: number): Promise<void> {
    const { chrome, safari, origin, cards, log } = this.o;
    const rules = this.o.rounds.find((r) => r.number === this.s.round.number) as RoundRules;
    const mine = cards.playing(rules).filter((id) => cards.songs(id, rules.side).includes(songId)).slice(0, 2);
    if (mine.length === 0) return;
    await this.o.remote.command('hold', { on: true, duck: false }).catch(() => {}); // Aguanta: the song goes on
    for (const [name, browser, device] of [['android', chrome, 'Pixel 7'], ['iphone', safari, 'iPhone 15']] as const) {
      const context: BrowserContext = await browser.newContext({ ...devices[device], locale: 'ca-ES' });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => /due to access control checks|ResizeObserver loop/.test(e.message) || errors.push(e.message)); // WebKit's word for a download the reload cut
      try {
        for (const id of mine) {
          await page.goto(`${origin}/99/${String(id)}`, { waitUntil: 'domcontentloaded' });
          await sleep(1_500);
        }
        for (const how of ['opened', 'reloaded', 'reloaded again']) {
          if (how !== 'opened') await page.reload({ waitUntil: 'domcontentloaded' });
          await sleep(3_500);
          const seen = await page.evaluate(() => {
            const visible = (e: Element) => {
              const r = e.getBoundingClientRect();
              const st = getComputedStyle(e);
              return r.width > 20 && r.height > 20 && r.top < innerHeight && r.bottom > 0 && st.visibility !== 'hidden' && st.opacity !== '0';
            };
            const cards = [...document.querySelectorAll('.tiles .card-tile, [data-testid="card"]')];
            return {
              now: document.querySelector('[data-testid="now"]')?.getAttribute('data-song-id') ?? null,
              cards: cards.length, shown: cards.filter(visible).length, yourSong: Boolean(document.querySelector('[data-testid="your-song"]')),
              text: (document.body.innerText ?? '').replace(/\s+/g, ' ').slice(0, 180), switchOn: document.querySelectorAll('.view-switch, [role="tablist"]').length,
            };
          });
          this.check(`${name}: a phone ${how} during its song shows its cards`, seen.cards > 0 && seen.shown > 0 && errors.length === 0, { songId, mine, ...seen, errors });
          await page.screenshot({ path: `${log.dir}/shots/p${String(++this.shotN).padStart(3, '0')}-${name}-${how.replace(/\W+/g, '-')}.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
        }
      } finally {
        await context.close();
      }
    }
    await this.o.remote.command('hold', { on: false }).catch(() => {});
  }

  async round(): Promise<void> {
    const { log, remote } = this.o;
    log.say('FOCUS 2: a round, interrupted while something moves');
    await remote.command('setGame', { autoAdvance: false });
    await remote.command('setPace', { pace: 11 }).catch(() => {});
    const first = await this.land('a round’s first song');
    log.say(`the first song landed ${String(first.ms)} ms after the press`);
    const plans = ['knock-parlem', 'pausa', 'claim', 'back', 'phones', 'parlem', 'next', 'claim', 'knock-back', 'suspens', 'pausa', 'phones', 'claim', 'knock-claim'];
    const seen: Record<string, number> = {};
    for (let i = 0; i < this.o.songs && this.s.scene === 'play'; i++) {
      const plan = plans[i % plans.length] as string;
      const songId = this.s.current?.songId ?? 0;
      try {
        if (plan === 'phones') await this.phones(songId);
        else {
          if (plan.startsWith('knock')) {
            // Within the landing's own bar.
            const { songId: now } = await this.land('for a knock');
            void now;
            await sleep(250);
          }
          const move = plan.startsWith('knock') ? await this.moving(400) : await this.moving(26_000);
          seen[move ?? 'none'] = (seen[move ?? 'none'] ?? 0) + 1;
          const act = plan.replace('knock-', '');
          if (act === 'parlem') {
            await remote.command('hold', { on: true });
            await this.rests('Parlem', { move });
            await remote.command('hold', { on: false });
            await this.sameSong('Parlem');
          } else if (act === 'pausa') {
            await remote.command('pause', { on: true });
            await this.rests('Pausa', { move });
            await this.shot('pausa', true);
            await remote.command('pause', { on: false });
            await sleep(1_500);
          } else if (act === 'claim') await this.failCheck();
          else if (act === 'back') {
            const before = this.s.queue.position;
            await remote.command('back');
            await sleep(1_500);
            log.say(`Enrere while ${String(move)} moved: ${JSON.stringify(remote.where())}`);
            this.check('Enrere takes the song back', this.s.queue.position < before || this.s.hold !== null, { before, after: this.s.queue.position, hold: this.s.hold?.reason ?? null });
            await this.rests('Enrere', { move });
            await this.shot('enrere');
          } else if (act === 'next') {
            const n = this.landings.length;
            await remote.command('next');
            await sleep(1_200);
            const o = await this.off();
            this.check('nothing dances once a Spin starts', o.letters === 0 && !/rotateZ/.test(o.sample ?? ''), { move, o });
            await remote.waitFor(() => (this.landings.length > n ? true : null), 40_000);
            await this.sameSong('a Spin over a dance');
          } else if (act === 'suspens') {
            const n = this.landings.length;
            await this.o.tablet.press('.thumb-cluster button[data-mode="stay"]', 7_000);
            await remote.waitFor(() => (this.landings.length > n ? true : null), 30_000);
            await this.sameSong('a Suspens');
          }
        }
        if (this.s.scene === 'play' && !this.s.transition && (this.s.current === null || plan !== 'claim')) {
          await this.land(`after ${plan}`);
          await this.sameSong(`the landing after ${plan}`);
        }
      } catch (error) {
        this.check(`the step «${plan}» runs`, false, { error: String(error).slice(0, 400), ...remote.where() });
        await this.shot(`error-${plan}`, true);
        if (this.s.hold) await remote.command('hold', { on: false }).catch(() => {});
        if (this.s.pause) await remote.command('pause', { on: false }).catch(() => {});
        await sleep(2_000);
      }
    }
    log.say(`what moved when it was interrupted: ${JSON.stringify(seen)}`);
  }

  // ---- 4: the phone's «Animacions» ----------------------------------------------------------------------------------------------
  async motion(): Promise<void> {
    const { log } = this.o;
    log.say('FOCUS 3: «Animacions» on the phones');
    const loops = (page: Page) => page.evaluate(() => [...new Set(document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity).map((a) => (a as CSSAnimation).animationName))]);
    for (const [name, page] of [['android', this.o.android], ['iphone', this.o.iphone]] as const) {
      try {
        await page.locator('[data-testid="open-settings"]').click({ timeout: 6_000 });
        await sleep(900);
        const setting = page.getByTestId('motion-setting');
        const result: Record<string, string[]> = {};
        for (const pick of ['Poques', 'Cap', 'Totes']) {
          await setting.getByText(pick, { exact: true }).click({ timeout: 4_000 });
          await sleep(1_200);
          result[pick] = await loops(page);
        }
        this.check(`${name}: «Cap» stops everything that loops, «Poques» keeps only the bulbs`, (result.Cap ?? ['?']).length === 0 && (result.Poques ?? []).every((l) => l.startsWith('player-garland-')), result);
        await page.screenshot({ path: `${log.dir}/shots/settings-${name}.jpg`, type: 'jpeg', quality: 70 });
        for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
        await sleep(600);
      } catch (error) {
        this.check(`${name}: «Animacions» can be used`, false, { error: String(error).slice(0, 300) });
      }
    }
  }

  // ---- 5: a Line and a Quina that are right, the Break, and a Shuffle without its show ---------------------------------------------
  async win(): Promise<void> {
    const { log, remote, cards } = this.o;
    log.say('FOCUS 4: a Line, a Quina, the Break, the next intro');
    const rules = this.o.rounds.find((r) => r.number === this.s.round.number) as RoundRules;
    // Whole landed set from the show itself: a crash or an Enrere may have changed the robot's.
    for (const kind of ['line', 'bingo'] as const) {
      for (let i = 0; i < 70; i++) {
        const w = this.s.possibleWinners[kind][0];
        if (w) break;
        if (this.s.transition === null && this.s.scene === 'play') await this.land('on to a win').catch(() => ({}));
        await sleep(300);
      }
      const w = this.s.possibleWinners[kind][0];
      if (!w) return void this.check(`a ${kind} comes`, false, remote.where() ?? {});
      const phone = cards.playing(rules).includes(w.cardId) ? w.cardId : null;
      if (phone !== null) {
        await this.o.iphone.goto(`${this.o.origin}/99/${String(phone)}`).catch(() => {});
        await this.o.android.goto(`${this.o.origin}/99/${String(phone)}`).catch(() => {});
        await sleep(4_000);
        await this.shot(`winning-${kind}`, true);
      }
      await remote.command('claim', { cardIds: [w.cardId] });
      await remote.until('the Check', (s) => s.scene === 'check', 8_000);
      for (let i = 0; i < 60 && this.s.scene === 'check'; i++) {
        const c = this.s.check;
        if (c && !c.cue) await remote.command('checkNext', { claimId: c.claimId, step: c.revealed.length }).catch(() => {});
        await sleep(700);
      }
      const won = this.s.scene === 'celebration';
      this.check(`the ${kind} that is right is celebrated`, won, { cardId: w.cardId, scene: this.s.scene });
      for (const at of [1_500, 4_500, 9_000]) {
        await sleep(at === 1_500 ? 1_500 : at === 4_500 ? 3_000 : 4_500);
        await this.shot(`celebration-${kind}-${String(at)}`, at === 4_500);
      }
      if (kind === 'line') {
        await this.land('after the Line');
        await this.sameSong('a Line’s Celebration');
      }
    }
    await remote.command('interval');
    await remote.until('the Break', (s) => s.scene === 'interval', 8_000);
    await sleep(5_000);
    await this.shot('break', true);
    await this.kill('in the Break', (s) => ({ scene: s.scene, next: s.interval?.nextRound ?? null }));
    await remote.command('setGame', { shuffleEveryRound: false });
    const r = this.o.rounds.find((x) => x.number === 2);
    await remote.command('roundIntro', { number: 2, ...(r ? { kind: r.kind, cardType: r.cardType, side: r.side } : {}) });
    await sleep(6_000);
    await this.shot('intro-2', true);
    this.check("round 2's own song at its intro", /parasail/i.test(JSON.stringify(this.s.introTrack ?? '')), { track: this.s.introTrack });
    const from = Date.now();
    await remote.command('newRound');
    await remote.until('the drum', (s) => s.scene === 'play', 20_000);
    this.check('with «Barreja a cada quina» off the drum is there at once', Date.now() - from < 2_500, { ms: Date.now() - from });
    await sleep(600);
    await this.shot('quick-shuffle', true);
    await remote.command('setGame', { shuffleEveryRound: true });
    const { ms } = await this.land('round 2’s first song');
    this.check('round 2’s first song lands', true, { ms });
    await this.sameSong('round 2’s first landing');
    await this.kill('in the middle of a song', (s) => ({ round: s.round.number, position: s.queue.position }));
    await this.land('after the crash');
    await this.sameSong('a crash');
    await this.shot('after-crash-song', true);
  }

  async run(): Promise<void> {
    for (const part of [() => this.opening(), () => this.round(), () => this.motion(), () => this.win()]) {
      try {
        await part();
      } catch (error) {
        this.check('a part of the focus ran to its end', false, { error: String(error instanceof Error ? error.stack : error).slice(0, 900), ...this.o.remote.where() });
        await this.shot('part-stopped', true);
      }
    }
    this.o.log.say(`FOCUS: ${String(this.passed)} checks right, ${String(this.failed)} wrong`);
  }
}
