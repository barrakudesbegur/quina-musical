// What a person watching the screens all night would notice: a phone's card with a mark too many or too few, and a
// projector that shows another scene, or still dances while the presenters talk, pause or check a card.
import type { ShowState } from '@quina/protocol';
import { askApp, webEval } from './app.ts';
import type { Cards, RoundRules } from './cards.ts';
import { OFF, resting, type Off } from './focus.ts';
import type { SoakLog } from './log.ts';
import type { Remote } from './remote.ts';
import type { Watch, WatchedPage } from './watch.ts';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Eyes {
  private readonly o: { home: string; remote: Remote; log: SoakLog; watch: Watch; cards: Cards; phones: WatchedPage[]; rounds: (RoundRules & { number: number; kind: string })[] };
  private readonly landed = new Map<number, number>();
  private round = 0;
  private stopped = false;
  private quietSince = 0;
  private otherScene = 0;
  counted = { marks: 0, rests: 0, scenes: 0 };

  constructor(o: Eyes['o']) {
    this.o = o;
    o.remote.listeners.push((e) => {
      if (e.type !== 'transition.landed') return;
      const n = o.remote.state?.round.number ?? 0;
      const position = Number(e.position);
      if (n !== this.round) this.landed.clear();
      this.round = n;
      for (const at of [...this.landed.keys()]) if (at >= position) this.landed.delete(at);
      this.landed.set(position, Number(e.songId));
      void this.marks(Number(e.songId));
    });
    void this.loop();
    void this.shuffles();
  }

  /** Every round's Shuffle, a frame of the projector each 0.7 s. */
  private async shuffles(): Promise<void> {
    while (!this.stopped) {
      await sleep(80);
      const s = this.s();
      if (!s?.shuffle) continue;
      const from = Date.now();
      for (let i = 0; i < 13 && !this.stopped; i++) {
        await sleep(Math.max(0, i * 700 - (Date.now() - from)));
        await askApp(this.o.home, { do: 'webSnapshot', id: 'screen-1', path: `${this.o.log.dir}/shots/shuffle-${String(s.intro?.round ?? s.round.number).padStart(2, '0')}-${String(i).padStart(2, '0')}.png` }).catch(() => {});
      }
      while (this.s()?.shuffle && !this.stopped) await sleep(200);
    }
  }

  stop(): void {
    this.stopped = true;
  }

  private s(): ShowState | null {
    return this.o.remote.state;
  }

  /** Four seconds after a landing, every card in play on the two phones has exactly the marks of the songs that landed. */
  private async marks(songId: number): Promise<void> {
    await sleep(4_000);
    const { phones, cards, log, watch, rounds } = this.o;
    const look = async (page: WatchedPage['page']) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('li.cards__item[data-card-id]')].map((li) => ({ id: Number(li.dataset.cardId), marks: li.querySelectorAll('.card-tile__cell[data-marked="true"]').length, whole: li.querySelector('.card-tile__cell') === null })));
    for (const { name, page } of phones) for (let attempt = 0; ; attempt++) {
      const s = this.s();
      const rules = rounds.find((r) => r.number === s?.round.number);
      if (!s || !rules || rules.kind === 'desgraciat' || s.scene !== 'play' || s.current?.songId !== songId || s.transition || watch.away.has(name) || this.landed.size !== s.queue.position + 1) break;
      const seen = await look(page).catch(() => null);
      if (seen === null) break;
      const now = new Set(this.landed.values());
      // A card alone shows whole, without its tile's small map: nothing to count there.
      const wrong = seen.filter((c) => !c.whole && cards.type(c.id) === rules.cardType).map((c) => ({ ...c, want: cards.songs(c.id, rules.side).filter((song) => now.has(song)).length })).filter((c) => c.marks !== c.want);
      if (seen.length > 0 && wrong.length === 0) {
        this.counted.marks += 1;
        break;
      }
      if (attempt === 6) {
        log.finding('bug', seen.length === 0 ? `${name} shows none of its cards` : `${name}: a card's marks are not the songs that landed`, { round: s.round.number, position: s.queue.position, songId, wrong });
        await watch.shoot(`marks-${name}`);
        break;
      }
      await sleep(700);
    }
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      await sleep(1_500);
      const s = this.s();
      if (!s) continue;
      const talking = s.scene === 'play' && !s.transition && (s.pause !== null || s.hold?.ducked === true);
      if (!talking) this.quietSince = 0;
      else this.quietSince ||= Date.now();
      const off = await webEval<Off>(this.o.home, 'screen-1', OFF).catch(() => null);
      if (!off) continue;
      const after = this.s();
      if (talking && after && (after.pause !== null || after.hold?.ducked === true) && !after.transition && Date.now() - this.quietSince > 3_000) {
        if (resting(off)) this.counted.rests += 1;
        else {
          this.o.log.finding('bug', 'the projector still moves while the presenters talk or pause', { ...this.o.remote.where(), off });
          await this.o.watch.shoot('still-moving');
        }
      }
      if (off.scene !== null && after?.scene === s.scene && off.scene !== s.scene && !(off.scene === 'welcome' && s.intro?.welcome) && !(off.scene === 'check' && s.hold?.reason === 'checkFailed') && !s.pause) { // a failed Check stays up until the next song
        this.otherScene += 1;
        if (this.otherScene === 4) {
          this.o.log.finding('bug', 'the projector shows another scene', { shows: off.scene, ...this.o.remote.where() });
          await this.o.watch.shoot('other-scene');
        }
      } else {
        if (off.scene !== null) this.counted.scenes += 1;
        this.otherScene = 0;
      }
    }
  }
}
