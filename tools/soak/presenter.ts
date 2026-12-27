// The presenters, as docs/event.md and the 17 December rehearsal show them: they read the prizes, shuffle, let the songs
// come by themselves, jump in early, talk over them, hold one for the crowd, build a Suspens, undo, take a claim, have
// the player read the card, celebrate, and go to the Break. Everything goes through the real tablet's buttons; when a
// button isn't there or does nothing, the same command goes through the relay so the night goes on, and that is a finding.
// It looks at the show's state and decides one thing at a time, so it picks up wherever a restarted show comes back.
import type { ShowState } from '@quina/protocol';
import type { Cards, RoundRules } from './cards.ts';
import type { SoakLog } from './log.ts';
import type { Remote } from './remote.ts';
import type { Tablet } from './tablet.ts';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** As in the e2e remote, leave time to hear the answer past the show's late-press guard (D673). */
const ANSWER_HEARD_MS = 500;

export interface PresenterOptions {
  remote: Remote;
  tablet: Tablet;
  cards: Cards;
  log: SoakLog;
  rounds: { number: number; kind: string; cardType: string; side: number }[];
  /** When «Començar la nit» is pressed (epoch ms). */
  startAtMs: number;
  /** Multiplies every human pause: 1 on a real night, small on a shakedown. */
  tempo: number;
  /** How long the end's music plays before the show is stopped. */
  afterMs: number;
  random: () => number;
  shot: (name: string) => void;
  /** Minutes lost on purpose, by where: the welcome, and the Break before a round. Auto must win them back. */
  delays: { welcomeMin: number; breakBefore: Record<number, number> };
  /** The one round whose Pace a presenter picks by hand; Auto comes back at the next intro. */
  handPaceRound: number;
}

interface RoundMind {
  number: number;
  landed: Map<number, number>; // position → song
  position: number;
  lastLandedAtMs: number;
  /** The position already thought about. */
  seen: number;
  lineDone: boolean;
  /** Cards already claimed for what is climbed to now. */
  claimed: Set<string>;
  falseClaimAt: number;
  reviewed: boolean;
  byHand: boolean;
  /** A claim to make, when. */
  due: { kind: 'line' | 'bingo' | 'standing'; ids: number[]; atMs: number; late: boolean } | null;
}

export class Presenter {
  private readonly o: PresenterOptions;
  private mind: RoundMind | null = null;
  private done = new Set<string>();
  private sceneSinceMs = Date.now();
  private scene = '';
  private paused = 0;
  stop = false;
  /** What each Check must say, from the cards alone. */
  private readonly expected = new Map<string, boolean>();

  constructor(options: PresenterOptions) {
    this.o = options;
    const { remote, log } = options;
    // Every landing, from the show's own events: the card model's only source.
    remote.listeners.push((e) => {
      if (e.type === 'transition.landed') this.onLanded(e.position as number, e.songId as number);
      else if (e.type === 'command.rejected') log.finding('info', `refused: ${String(e.cmd)}: ${String(e.reason)}`, { scene: remote.state?.scene, detail: e.detail, reqId: e.reqId });
    });
  }

  private get s(): ShowState {
    const state = this.o.remote.state;
    if (!state) throw new Error('no state yet');
    return state;
  }

  private get rules(): (RoundRules & { kind: string; number: number }) | null {
    const n = this.s.round.number;
    return this.o.rounds.find((r) => r.number === n) ?? null;
  }

  private human(minS: number, maxS: number): Promise<void> {
    return sleep((minS + this.o.random() * (maxS - minS)) * 1000 * this.o.tempo);
  }

  private chance(p: number): boolean {
    return this.o.random() < p;
  }

  private onLanded(position: number, songId: number): void {
    const m = this.mindOf();
    if (position === 0 && m.position > 0) m.landed.clear();
    for (const at of [...m.landed.keys()]) if (at >= position) m.landed.delete(at);
    if ([...m.landed.values()].includes(songId)) this.o.log.finding('bug', 'a song landed twice in one round', { round: m.number, songId, position });
    m.landed.set(position, songId);
    m.position = position;
    m.lastLandedAtMs = Date.now();
  }

  private mindOf(): RoundMind {
    const n = this.o.remote.state?.round.number ?? 1;
    if (this.mind?.number !== n) {
      this.mind = {
        number: n, landed: new Map(), position: -1, lastLandedAtMs: Date.now(), seen: -1, lineDone: false, claimed: new Set(),
        falseClaimAt: this.chance(0.6) ? 6 + Math.floor(this.o.random() * 18) : -1, reviewed: false, byHand: false, due: null,
      };
    }
    return this.mind;
  }

  /** The songs counted now (an undone one lifted off, as the players' corn). */
  private landed(): Set<number> {
    const m = this.mindOf();
    return new Set([...m.landed].filter(([at]) => at <= this.s.queue.position).map(([, song]) => song));
  }

  /**
   * Presses a button of the tablet and waits for what it should bring; else the same command by the relay, noted.
   */
  private async press(what: string, selector: string, happened: (s: ShowState) => boolean, fallback: () => Promise<void>, holdMs = 70, waitMs = 2_500): Promise<boolean> {
    const { tablet, remote, log } = this.o;
    const found = await tablet.press(selector, holdMs).catch((e: unknown) => (log.finding('warn', `tablet: pressing ${what} threw`, { error: String(e) }), false));
    if (found && (await remote.waitFor(() => (remote.state && happened(remote.state) ? true : null), waitMs, true))) {
      log.action(what, { via: 'tablet' });
      return true;
    }
    if (remote.state && happened(remote.state)) return true;
    log.finding('warn', found ? `tablet: ${what} pressed, nothing happened` : `tablet: ${what} not there to press`, { scene: remote.state?.scene, status: remote.state?.status, hold: remote.state?.hold, pause: Boolean(remote.state?.pause) });
    this.o.shot(`tablet-${what.replace(/\W+/g, '-')}`);
    await fallback().catch((e: unknown) => log.finding('info', `relay: ${what} refused too`, { error: String(e) }));
    log.action(what, { via: 'relay' });
    return false;
  }

  async run(): Promise<void> {
    while (!this.stop) {
      try {
        const s = this.s;
        if (s.scene !== this.scene) {
          this.o.log.say(`${s.scene}${s.scene === 'before' || s.scene === 'after' ? '' : ` · round ${String(s.intro?.round ?? s.round.number)}`}`);
          this.scene = s.scene;
          this.sceneSinceMs = Date.now();
        }
        if (s.scene === 'after' && this.inScene() > this.o.afterMs) return;
        await this.step(s);
      } catch (error) {
        this.o.log.finding('warn', 'robot: a step failed', { error: String(error).slice(0, 500) });
        if (this.stop) return;
        await sleep(2_000);
      }
      await sleep(200);
    }
  }

  private inScene(): number {
    return Date.now() - this.sceneSinceMs;
  }

  private once(key: string): boolean {
    if (this.done.has(key)) return false;
    this.done.add(key);
    return true;
  }

  private step(s: ShowState): Promise<void> {
    switch (s.scene) {
      case 'before': return this.doors(s);
      case 'roundStart': return this.intro(s);
      case 'play': return this.play(s);
      case 'check': return this.check(s);
      case 'celebration': return this.celebration(s);
      case 'interval': return this.interval(s);
      default: return this.after();
    }
  }

  private async announce(seconds: number): Promise<void> {
    const talk = '.thumb-cluster button[data-mode="talk"]';
    await this.press('Anunci', talk, (n) => n.sceneParlem === true || n.hold?.ducked === true, () => this.o.remote.command('hold', { on: true }));
    await sleep(seconds * 1000 * this.o.tempo);
    await this.press('end of Anunci', talk, (n) => !n.sceneParlem && !n.hold?.ducked, () => this.o.remote.command('hold', { on: false }));
  }

  // ---- the doors: an hour of music, cards sold a few at a time, two announcements ------------------------------------
  private async doors(s: ShowState): Promise<void> {
    const left = this.o.startAtMs - Date.now();
    const at = (share: number) => this.inScene() > (this.o.startAtMs - this.sceneSinceMs) * share;
    if (s.status === 'locked') return;
    if (at(0.1) && this.once('doors-sold-1')) return this.sellCards(1, 60);
    if (at(0.3) && this.once('doors-announce-1')) return this.announce(20);
    if (at(0.4) && this.once('doors-sold-2')) return this.sellCards(61, 130);
    if (at(0.5) && this.once('doors-skip')) return this.o.remote.command('intervalSkip');
    if (at(0.6) && this.once('doors-quiet')) {
      await this.o.remote.command('intervalSet', { set: 'pausa' });
      await this.human(20, 40);
      return this.o.remote.command('intervalSet', { set: 'breaks' });
    }
    if (at(0.8) && this.once('doors-sold-3')) return this.sellCards(131, 190);
    if (at(0.9) && this.once('doors-announce-2')) return this.announce(30);
    if (left <= 0) await this.press('Començar la nit', '[data-testid="night-start"]', (n) => n.scene === 'roundStart', () => this.o.remote.command('roundIntro', { number: this.o.rounds[0]?.number ?? 1, welcome: true }));
  }

  private async sellCards(from: number, to: number): Promise<void> {
    await this.o.remote.command('addCardsInPlay', { ranges: `${String(from)}-${String(to)}` });
    this.o.cards.sell(from, to);
    this.o.log.action('cards sold', { from, to });
  }

  // ---- a round's intro: the prizes read out, then «Barreja» -------------------------------------------------------------
  private async intro(s: ShowState): Promise<void> {
    if (s.shuffle || !s.intro) return;
    if (s.intro.welcome) return this.welcome(s);
    const round = s.intro.round;
    const plan = this.o.rounds.find((r) => r.number === round);
    if (this.once(`sold-${String(round)}`)) {
      if (plan?.cardType === 'especial') await (this.once('special cards') ? this.sellCards(500, 570) : this.sellCards(571, 650));
      else if (round > 1) await this.sellCards(180 + round * 8, 187 + round * 8);
    }
    await this.human(45, 100);
    if (this.s.pace.auto === false && round !== this.o.handPaceRound) await this.o.remote.command('setPace', { auto: true });
    if (this.chance(0.3)) {
      await this.press('Pausa in the intro', '[data-testid="intro-pause"]', (n) => n.pause !== null, () => this.o.remote.command('pause', { on: true }), 1_100);
      await this.human(10, 30);
      await this.press('end of Pausa in the intro', '[data-testid="intro-pause"]', (n) => n.pause === null, () => this.o.remote.command('pause', { on: false }));
      await sleep(1_500);
    }
    if (this.s.scene !== 'roundStart' || this.s.shuffle) return;
    if (round === 3 && this.once('Enrere at an intro')) {
      // Held, it goes back to the Break under the finger: nothing there may start by the finger being lifted.
      await this.o.tablet.press('.thumb-cluster__slot--back .button', 1_300);
      await sleep(2_000);
      const open = await this.o.tablet.page.evaluate(() => document.querySelectorAll('dialog[open]').length);
      const now = this.o.remote.state;
      if (now?.scene !== 'interval' || now.throwSong || open > 0) this.o.log.finding('bug', 'Enrere at an intro did more, or less, than go back to its Break', { scene: now?.scene, throwSong: now?.throwSong, open });
      else this.o.log.say('Enrere at an intro went back to its Break, and nothing else');
      return;
    }
    await this.press('Barreja', '[data-testid="shuffle"]', (n) => n.shuffle !== null || n.scene === 'play', () => this.o.remote.command('newRound'));
    await this.o.remote.until('the Shuffle over', (n) => n.scene === 'play', 90_000);
    this.mind = null;
    // The night's plan B: the round's code, noted at every «Barreja».
    this.o.log.action('resume code', { round, code: this.s.resume?.text ?? null });
    if (!this.s.resume?.text) this.o.log.finding('bug', 'no resume code after a Shuffle', { round });
    this.checkRoundIs(round);
  }

  // ---- the night's first intro begins with the Welcome (D674): the presenters and the rules, no prizes yet ----------------
  private async welcome(s: ShowState): Promise<void> {
    const { log, remote, delays, tempo } = this.o;
    if (this.once('welcome')) {
      log.say('the Welcome');
      const revealed = s.prizes?.revealed.map((r) => r.round) ?? [];
      if (revealed.length > 0) log.finding('bug', "prizes shown at the Welcome", { revealed });
    }
    await this.human(200, 270);
    if (delays.welcomeMin > 0 && this.once('late welcome')) {
      log.say(`the welcome runs ${String(delays.welcomeMin)} min long, on purpose`);
      await sleep(delays.welcomeMin * 60_000 * tempo);
    }
    if (this.s.scene !== 'roundStart' || !this.s.intro?.welcome) return;
    const round = this.s.intro.round;
    await this.press('Premis de la Quina 1', '[data-testid="to-prizes"]', (n) => n.intro !== null && !n.intro.welcome, () => remote.command('roundIntro', { number: round }));
    await sleep(1_000);
    if (!this.s.prizes?.revealed.some((r) => r.round === round)) log.finding('bug', "round 1's prizes are not shown after the Welcome", {});
  }

  private checkRoundIs(round: number): void {
    const s = this.s;
    const plan = this.o.rounds.find((r) => r.number === round);
    if (s.round.number !== round || (plan && s.round.kind !== plan.kind)) this.o.log.finding('bug', 'the round in play is not the one introduced', { round, got: s.round });
    const want = plan ? this.o.cards.playing(plan).length : null;
    if (want !== null && s.cards.validCount !== want) this.o.log.finding('bug', 'the cards that count are not the cards sold', { round, want, got: s.cards.validCount, inPlay: s.cards.inPlay });
  }

  // ---- the songs --------------------------------------------------------------------------------------------------------
  private next(why: string): Promise<unknown> {
    const before = this.s.queue.position;
    return this.press(`Següent (${why})`, '.thumb-cluster__slot--next .button', (n) => n.transition !== null || n.queue.position !== before || n.pending === 'next', () => this.o.remote.command('next'));
  }

  private async play(s: ShowState): Promise<void> {
    const m = this.mindOf();
    const rules = this.rules;
    const { log } = this.o;
    if (!rules) return;
    if (s.finale?.winner && !s.finale.cued) {
      await this.human(4, 9);
      this.expectWinner(s.finale.winner.cardId);
      return void (await this.press('Celebrem! (finale)', '[data-testid="finale-cue"]', (n) => n.scene === 'celebration' || n.finale?.cued === true, () => this.o.remote.command('finaleCue')));
    }
    if (s.pause) {
      if (Date.now() - this.paused > 60_000 * this.o.tempo) await this.endPause();
      return;
    }
    if (s.transition || s.suspense || s.pending === 'next') {
      m.lastLandedAtMs = Math.max(m.lastLandedAtMs, Date.now() - 60_000);
      return;
    }
    if (m.due && Date.now() >= m.due.atMs) return this.claim(m);
    // The first song, and after a fail, a discard, an undo or a restart: a presenter goes on when ready.
    if (s.queue.position < 0 || s.current === null || (s.hold && !m.due)) {
      await this.human(s.hold?.reason === 'checkFailed' ? 8 : 2, s.hold?.reason === 'checkFailed' ? 18 : 6);
      if (this.s.scene === 'play' && !this.s.transition) {
        const from = Date.now();
        const landedBefore = m.lastLandedAtMs;
        const first = this.s.queue.position < 0;
        await this.next(s.hold ? `after ${s.hold.reason}` : 'first');
        if (await this.o.remote.waitFor(() => (m.lastLandedAtMs > Math.max(landedBefore, from) ? true : null), 30_000, true)) {
          const ms = m.lastLandedAtMs - from;
          log.write('starts', { why: s.hold?.reason ?? 'none', first, ms, round: m.number, position: this.s.queue.position });
          if (s.hold?.reason === 'checkFailed' && !first && (ms < 2_500 || ms > 6_500)) log.finding('warn', 'a song after a failed Check did not land in 3 to 5.5 s', { ms, round: m.number });
        }
      }
      return;
    }
    if (s.queue.position !== m.seen) {
      m.seen = s.queue.position;
      await sleep(400);
      this.judge(m);
      if (!m.due) await this.liven(m);
      return;
    }
    // Nothing for far longer than the slowest Pace, with nobody holding it: the night is stuck.
    if (!m.due && Date.now() - m.lastLandedAtMs > 90_000) {
      log.finding(s.game.autoAdvance ? 'bug' : 'info', 'no song for 90 s with nobody holding it', { round: m.number, position: s.queue.position, status: s.status, autoAtMs: s.autoAtMs, auto: s.game.autoAdvance, standing: s.standing?.count });
      m.lastLandedAtMs = Date.now();
      await this.next('nothing came');
    }
    if (!s.game.autoAdvance && !m.due && Date.now() - m.lastLandedAtMs > (12_000 + this.o.random() * 6_000) * Math.max(0.5, this.o.tempo)) await this.next('by hand');
  }

  /** After each landing: who has won, by the cards alone, against what the console says; and the claims it brings. */
  private judge(m: RoundMind): void {
    const { cards, log } = this.o;
    const rules = this.rules;
    if (!rules) return;
    const s = this.s;
    const landed = this.landed();
    if (landed.size !== s.queue.position + 1) {
      log.finding('info', 'robot: it missed a landing (a restart?), so this round is not judged', { have: landed.size, position: s.queue.position });
      return;
    }
    const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
    const sorted = (list: { cardId: number }[]) => list.map((w) => w.cardId).sort((a, b) => a - b);
    if (rules.kind === 'desgraciat') return this.judgeStanding(m, landed);
    const lines = cards.withLine(rules, landed);
    const full = cards.full(rules, landed);
    if (!m.lineDone && !same(lines, sorted(s.possibleWinners.line))) log.finding('bug', "the console's possible Lines are not the cards'", { round: m.number, position: s.queue.position, cards: lines, console: sorted(s.possibleWinners.line) });
    if (!same(full, sorted(s.possibleWinners.bingo))) log.finding('bug', "the console's possible Quines are not the cards'", { round: m.number, position: s.queue.position, cards: full, console: sorted(s.possibleWinners.bingo) });
    const kind = m.lineDone ? 'bingo' : 'line';
    const winners = (m.lineDone ? full : lines).filter((id) => !m.claimed.has(`${kind}:${String(id)}`));
    if (winners.length > 0) {
      if (!m.lineDone && winners.length > 1 && m.claimed.size === 0 && lines.length === winners.length) log.finding('bug', 'the first Line is a tie among the cards sold', { round: m.number, winners });
      if (m.lineDone && winners.length > 1 && full.length === winners.length && m.claimed.size <= 2) log.finding('warn', 'the first Quina is a tie among the cards sold', { round: m.number, winners });
      // Most shout at once; some notice a song late; now and then nobody does until the next song.
      const late = this.chance(0.15);
      const ids = [winners[0] as number];
      // «Algú més?»: someone else is sure they have it too, and doesn't.
      if (this.chance(0.2)) {
        const other = cards.playing(rules).find((id) => !(m.lineDone ? full : lines).includes(id));
        if (other !== undefined) ids.push(other);
      }
      m.due = { kind, ids, late, atMs: Date.now() + (late ? 14_000 : 1_500 + this.o.random() * 6_000) };
    } else if (m.falseClaimAt >= 0 && s.queue.position >= m.falseClaimAt) {
      m.falseClaimAt = -1;
      const wrong = this.chance(0.25) ? (rules.cardType === 'especial' ? 7 : 512) : cards.playing(rules).find((id) => !lines.includes(id));
      if (wrong !== undefined) m.due = { kind, ids: [wrong], late: false, atMs: Date.now() + 3_000 };
    }
  }

  private judgeStanding(m: RoundMind, landed: Set<number>): void {
    const { cards, log } = this.o;
    const rules = this.rules as RoundRules;
    const s = this.s;
    // In order, since a song that would sit everyone down counts for nobody.
    let standing = cards.playing(rules);
    for (const song of landed) {
      const left = standing.filter((id) => !cards.songs(id, rules.side).includes(song));
      if (left.length > 0) standing = left;
    }
    if (s.standing && s.standing.count !== standing.length) log.finding('bug', 'the cards standing are not the ones the console counts', { position: s.queue.position, cards: standing.length, console: s.standing.count });
    if (standing.length <= 8 && standing.length >= 2 && !s.finale && this.once(`finale-${String(m.number)}`)) m.due = { kind: 'standing', ids: standing, late: false, atMs: Date.now() + 2_000 };
    else if (standing.length === 1 && !s.finale) m.due = { kind: 'standing', ids: standing, late: false, atMs: Date.now() + 4_000 };
  }

  private expectWinner(cardId: number): void {
    const rules = this.rules as RoundRules;
    const { cards, log } = this.o;
    const fallen = cards.songs(cardId, rules.side).filter((song) => this.landed().has(song));
    if (fallen.length > 0) log.finding('warn', 'the last one standing has a landed song (only right if it would have ended everyone)', { cardId, fallen });
  }

  private async claim(m: RoundMind): Promise<void> {
    const due = m.due;
    if (!due) return;
    m.due = null;
    const { log, remote, tablet } = this.o;
    const claimButton = '.thumb-cluster__slot--claim .button, .thumb-cluster__slot--claim .big-button';
    if (due.kind === 'standing' && due.ids.length > 1) return this.startFinale(due.ids);
    log.say(`round ${String(m.number)}, song ${String(this.s.queue.position + 1)}: ${due.kind} claimed for ${due.ids.map((id) => `#${String(id)}`).join(' and ')}${due.late ? ' (late)' : ''}`);
    const kind = due.kind;
    for (const id of due.ids) m.claimed.add(`${kind}:${String(id)}`);
    const direct = () => remote.command('claim', { cardIds: due.ids, ...(kind === 'standing' ? { kind } : {}) });
    if (this.chance(0.4)) {
      await this.press('Parlem', '.thumb-cluster button[data-mode="talk"]', (n) => n.hold !== null, () => remote.command('hold', { on: true }));
      await this.human(3, 8);
    }
    const opened = await this.press('Comprovar cartró', claimButton, (n) => n.padOpen != null || n.scene === 'check', direct, 70, 3_000);
    if (opened && this.s.scene !== 'check') {
      await this.human(4, 12); // the presenter walks to the table
      let typed = true;
      for (const [i, id] of due.ids.entries()) {
        typed = typed && (await tablet.type(String(id)));
        if (i < due.ids.length - 1) {
          typed = typed && (await tablet.press('[data-testid="claim-pad-enter"]'));
          await this.human(2, 5);
        }
      }
      if (!typed) log.finding('warn', 'tablet: the claim pad did not take the numbers', { ids: due.ids });
      await this.human(2, 5); // «Algú més?»
      await this.press('Comprovar el #', '.claim-pad__submit', (n) => n.scene === 'check', direct, 70, 3_000);
    }
    const s = await remote.until('the Check on screen', (n) => n.scene === 'check' || n.scene === 'celebration', 15_000);
    const rules = this.rules as RoundRules;
    const landed = this.landed();
    for (const c of s.claims.filter((c) => due.ids.includes(c.cardId) && c.status !== 'valid' && c.status !== 'invalid' && c.status !== 'discarded')) {
      const passes = c.kind === 'standing' ? !this.o.cards.songs(c.cardId, rules.side).some((song) => landed.has(song)) : this.o.cards.has(c.kind, c.cardId, rules, landed);
      this.expected.set(c.claimId, passes);
    }
  }

  private async startFinale(ids: number[]): Promise<void> {
    const { remote, tablet, log } = this.o;
    log.say(`the Desgraciat's finale: ${ids.map((id) => `#${String(id)}`).join(' ')}`);
    const direct = () => remote.command('finale', { cardIds: ids });
    if (await this.press("Final a l'escenari", '[data-testid="finale-start"]', (n) => n.padOpen?.pad != null, direct, 70, 3_000)) {
      await this.human(20, 60); // they come up on stage
      for (const id of ids) {
        const typed = (await tablet.type(String(id))) && (await tablet.press('[data-testid="finale-enter"]'));
        if (!typed) log.finding('warn', 'tablet: the finalists pad did not take a number', { id });
        await this.human(1, 4);
      }
      await this.press('Començar final', '[data-testid="finale-go"]', (n) => n.finale !== null, direct, 70, 3_000);
    }
  }

  private async endPause(): Promise<void> {
    await this.press('Acaba la pausa', '[data-testid="end-pause"]', (n) => n.pause === null, () => this.o.remote.command('pause', { on: false }));
    await sleep(1_500);
  }

  /** What presenters do between songs besides nothing. */
  private async liven(m: RoundMind): Promise<void> {
    const { remote, random, log } = this.o;
    if (m.number === this.o.handPaceRound && this.s.queue.position === 5 && this.once('Ritme by hand')) {
      await remote.command('setPace', { pace: 21 });
      log.say('Ritme picked by hand (21 s) for this round');
    }
    const r = random();
    const talk = '.thumb-cluster button[data-mode="talk"]';
    const stay = '.thumb-cluster button[data-mode="stay"]';
    const busy = () => this.s.scene !== 'play' || this.s.transition !== null || m.due !== null;
    if (r < 0.1) {
      await this.human(4, 9);
      if (!busy()) await this.next('early');
    } else if (r < 0.16) {
      await this.human(1, 5);
      if (busy()) return;
      await this.press('Parlem', talk, (n) => n.hold !== null, () => remote.command('hold', { on: true }));
      await this.human(8, 35);
      if (this.chance(0.5)) await this.next('from Parlem');
      else await this.press('Parlem off', talk, (n) => n.hold === null, () => remote.command('hold', { on: false }));
    } else if (r < 0.2) {
      await this.human(1, 5);
      if (busy()) return;
      await this.press('Aguanta', stay, (n) => n.hold?.ducked === false, () => remote.command('hold', { on: true, duck: false }));
      await this.human(15, 45);
      await this.next('from Aguanta');
    } else if (r < 0.245) {
      await this.human(3, 6);
      if (busy()) return;
      const holdMs = this.chance(0.12) ? 36_000 : 5_000 + random() * 14_000;
      const before = this.s.queue.position;
      const ok = await this.o.tablet.press(stay, holdMs);
      log.action('Suspens', { holdMs, ok });
      if (!ok) log.finding('warn', 'tablet: Suspens not there to hold', {});
      const landed = await remote.waitFor(() => ((remote.state?.queue.position ?? 0) > before ? true : null), 25_000, true);
      if (!landed && this.s.suspense) log.finding('bug', 'a Suspens let go 25 s ago has not landed', { before });
    } else if (r < 0.265 && this.s.queue.position > 3) {
      await this.human(1, 4);
      if (busy()) return;
      const before = this.s;
      // A Spin can start under the finger. Enrere then enters a Back hold without undoing a landing.
      const wentBack = (n: ShowState) => n.queue.position < before.queue.position || (before.hold?.reason !== 'back' && n.hold?.reason === 'back');
      await this.press('Enrere', '.thumb-cluster__slot--back .button', wentBack, () => remote.command('back'), 1_300);
      m.seen = this.s.queue.position;
    } else if (r < 0.28) {
      await this.human(1, 5);
      if (busy()) return;
      const long = this.once('the long Pausa') ? 240 : 25;
      this.paused = Date.now();
      await this.press('Pausa', talk, (n) => n.pause !== null, () => remote.command('pause', { on: true }), 1_300);
      await this.human(long, long * 1.5);
      await this.endPause();
    } else if (r < 0.36) {
      const pads = ['horn', 'fanfare', 'applause', 'drumroll'];
      const pad = pads[Math.floor(random() * pads.length)] as string;
      if (pad === 'drumroll') {
        await remote.command('padHold', { effect: 'drumroll', on: true }).catch(() => {});
        await this.human(1, 3);
        await remote.command('padHold', { effect: 'drumroll', on: false }).catch(() => {});
      } else await remote.command('sfx', { name: this.sfx() }).catch((e: unknown) => log.finding('info', 'a pad refused', { error: String(e) }));
      log.action('pad', { pad });
    } else if (r < 0.47) {
      const tabs = ['state', 'search', 'future', 'prizes', 'effects'];
      const tab = tabs[Math.floor(random() * tabs.length)] as string;
      await this.o.tablet.page.locator(`.helpers [role="tab"]`).nth(tabs.indexOf(tab)).click({ timeout: 1_500 }).catch(() => {});
    } else if (r < 0.475 && m.number > 4 && this.once('the one Pànic of the night')) {
      await remote.command('panic');
      log.say('Pànic pressed on purpose');
      await this.human(3, 6);
      await this.next('after Pànic');
    }
    // Near the end of a round the presenters take the songs by hand, in some rounds.
    if (!m.byHand && m.lineDone && this.s.queue.position > 30 && m.number % 3 === 0) {
      m.byHand = true;
      await remote.command('setGame', { autoAdvance: false });
      log.action('by hand to the end of the round');
    }
  }

  private sfxNames: readonly string[] | null = null;
  private sfx(): string {
    const names = (this.sfxNames ??= [this.s.game.fxUp, this.s.game.fxRight, this.s.game.fxDown, this.s.game.fxLeft].filter((x): x is NonNullable<typeof x> => typeof x === 'string'));
    return names[Math.floor(this.o.random() * names.length)] ?? 'horn';
  }

  // ---- the Check: the player reads each title aloud, the presenter presses ------------------------------------------------
  private async check(s: ShowState): Promise<void> {
    const { remote, log } = this.o;
    const go = '.check-board__go';
    if (s.celebrationNext) {
      const next = s.celebrationNext;
      await this.human(2, 4);
      return void (await this.press('Celebrem! (shared)', go, (n) => n.scene === 'celebration', () => remote.command('checkNext', next)));
    }
    const c = s.check;
    if (!c) return;
    const expected = this.expected.get(c.claimId);
    if (c.reviewing) {
      await this.human(8, 25);
      const outcome = expected === true ? 'win' : expected === false && this.chance(0.5) ? 'lose' : 'continue';
      log.action('review', { outcome, claimId: c.claimId });
      return remote.command('reviewEnd', { claimId: c.claimId, outcome });
    }
    if (c.cue) {
      if (expected !== undefined && this.once(`cue-${c.claimId}`)) {
        const passed = c.cue === 'pass';
        log.action('verdict', { cardId: c.cardId, kind: c.kind, cue: c.cue, expected });
        if (passed !== expected) log.finding('bug', 'a Check decided against the card', { cardId: c.cardId, kind: c.kind, cue: c.cue, expected, round: s.round.number });
      }
      return;
    }
    if (c.revealed.length === 0 && this.once(`thought-${c.claimId}`) && this.mind && !this.mind.reviewed && this.chance(0.12)) {
      this.mind.reviewed = true;
      return void (await this.press('Revisió manual', '.check-board__review', (n) => n.check?.reviewing === true, () => remote.command('checkReview', { claimId: c.claimId })));
    }
    if (c.revealed.length === 2 && c.kind === 'bingo' && this.chance(0.15) && this.once(`auto-${c.claimId}`)) {
      log.action('Seguides');
      await remote.command('checkAuto', { on: true });
      return void (await sleep(1_000));
    }
    if (c.auto) return;
    await this.human(2, 5.5);
    // A heartbeat can finish during that pause. A press that cut it short left a zero-duration step.
    const over = this.s.check?.revealed.at(-1);
    if (over?.suspense?.answered || over?.durationMs === 0) {
      const left = over.atMs + over.durationMs + ANSWER_HEARD_MS - Date.now();
      if (left > 0) await sleep(left);
    }
    const now = this.s;
    if (now.scene !== 'check' || now.check?.claimId !== c.claimId || now.check.cue) return;
    const step = now.check.revealed.length;
    // During a planned Suspens (the heartbeat) a press only resolves the song on screen: its step changes, not their count.
    const last = JSON.stringify(now.check.revealed.at(-1));
    await this.press('Destapa', go, (n) => n.scene !== 'check' || n.check?.claimId !== c.claimId || n.check.revealed.length > step || JSON.stringify(n.check.revealed.at(-1)) !== last || n.check.cue !== null || n.celebrationNext !== null,
      () => remote.command('checkNext', { claimId: c.claimId, step }), 70, 6_000);
  }

  // ---- the Celebration ---------------------------------------------------------------------------------------------------
  private async celebration(s: ShowState): Promise<void> {
    const { remote, log } = this.o;
    const c = s.celebration;
    if (!c) return;
    const m = this.mindOf();
    if (c.kind === 'line') {
      m.lineDone = true;
      await this.human(18, 40);
      if (this.s.scene === 'celebration') await this.next('after the Line');
      return;
    }
    if (this.once(`winner-${String(c.round)}`)) {
      const winner = s.winners.at(-1);
      if (!winner) log.finding('bug', 'a Celebration with no winner noted', { round: c.round });
      else await remote.command('winnerInfo', { claimId: (winner as unknown as { claimId: string }).claimId, name: `Prova ${String(c.round)}` }).catch((e: unknown) => log.finding('warn', "the winner's name was refused", { error: String(e) }));
      if (!s.game.autoAdvance) await remote.command('setGame', { autoAdvance: true });
      if (s.lastRound) {
        await this.human(15, 25);
        await remote.command('storm').catch((e: unknown) => log.finding('warn', 'the storm was refused', { error: String(e) }));
        log.say('the corn-seed storm');
      }
    }
    await this.human(35, 80);
    if (this.s.scene !== 'celebration') return;
    if (s.lastRound) await this.press('Acabar la nit', '[data-testid="night-end"]', (n) => n.scene === 'after', () => remote.command('endGame'), 1_500);
    else await this.press('Passa al descans', '[data-testid="to-interval"]', (n) => n.scene === 'interval', () => remote.command('interval'));
  }

  // ---- the Break -----------------------------------------------------------------------------------------------------------
  private async interval(s: ShowState): Promise<void> {
    const { remote, log } = this.o;
    const i = s.interval;
    if (!i) return;
    if (this.once(`break-${String(i.nextRound)}`)) {
      const lengthS = Math.round((i.guideEndMs - i.sinceMs) / 1000);
      log.say(`Break before round ${String(i.nextRound)}: ${String(lengthS)} s planned`);
      if (!s.intervalMusic?.track) await remote.waitFor(() => (remote.state?.intervalMusic?.track ? true : null), 12_000, true).then((ok) => ok || log.finding('bug', 'no Break music 12 s into a Break', { nextRound: i.nextRound }));
      await this.human(15, 30);
      if (this.o.rounds.find((r) => r.number === i.nextRound - 1)?.kind === 'desgraciat') {
        // The throw, in the long Descans after the Desgraciat.
        await this.human(60, 90);
        await this.press('Llançament', '[data-testid="throw-button"]', (n) => n.throwSong?.playing === true, () => remote.command('throw'));
        await this.human(90, 150);
        // Stopped, it stays there to go on from where it was.
        if (this.s.throwSong?.playing) await this.press('Llançament off', '[data-testid="throw-button"]', (n) => !n.throwSong?.playing, () => remote.command('throw'), 70, 5_000);
      }
      if (this.chance(0.4)) await remote.command('intervalSkip').catch(() => {});
      if (this.chance(0.4)) {
        await remote.command('hold', { on: true }).catch(() => {});
        await this.human(10, 25);
        await remote.command('hold', { on: false }).catch(() => {});
      }
      return;
    }
    const late = (this.o.delays.breakBefore[i.nextRound] ?? 0) * 60_000 * this.o.tempo;
    if (late > 0 && this.once(`late-${String(i.nextRound)}`)) log.say(`this Break will run ${String(this.o.delays.breakBefore[i.nextRound])} min over its countdown, on purpose`);
    const guide = late + (this.o.tempo < 1 ? i.sinceMs + (i.guideEndMs - i.sinceMs) * this.o.tempo : i.guideEndMs);
    if (Date.now() < guide + 5_000) return;
    await this.press('Introducció', '.thumb-cluster__slot--next .thumb-cluster__intro', (n) => n.scene === 'roundStart', () => {
      const r = this.o.rounds.find((x) => x.number === i.nextRound);
      return remote.command('roundIntro', { number: i.nextRound, ...(r ? { kind: r.kind, cardType: r.cardType, side: r.side } : {}) });
    });
  }

  private async after(): Promise<void> {
    if (this.inScene() > 20_000 && this.once('after-music') && !this.s.intervalMusic?.track && !this.s.throwSong?.playing) this.o.log.finding('warn', 'no music 20 s after the night ended', { throwSong: this.s.throwSong });
    await sleep(1_000);
  }
}
