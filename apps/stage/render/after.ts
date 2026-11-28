// After the Game: thanks, then the credits (`credits`): the sponsors' stickers (D309). When they don't fit, they roll
// slowly upward as a seamless loop (the list drawn twice, one under the other, rolling up by one list), so the window
// is full from the first frame; under reduced motion they stand still and turn their page every
// `STAGE.sponsorStrip.pageMs` with a fade (whole rows a page), so every sponsor shows. The roll's top and bottom edges
// fade (board Projector-Final). No winning card numbers (the user's review): people only care when it's their own
// card, and their phone tells them.
import { STAGE } from '../config.ts';
import { creditsLoop, creditsPages } from '../model/layout.ts';
import { STAGE_TEXT } from '../strings.ts';
import type { AfterView } from '../view.ts';
import { h, setData, setVar } from './dom.ts';
import { SponsorList } from './parts.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';

export class AfterScene implements SceneRenderer<AfterView> {
  readonly root = sceneRoot('after');
  private readonly env: SceneEnv;
  private readonly credits: HTMLElement;
  private readonly roll: HTMLElement;
  private readonly sponsors = new SponsorList(STAGE_TEXT.sponsorsTitle, 'after__sponsors');
  /** The loop's second copy (decorative), while it rolls. */
  private copy: HTMLElement | null = null;
  private key = '';
  private measured = false;
  /** Reduced motion: the list's items on each page, and the page showing. */
  private pages: HTMLElement[][] = [];
  private page = -1;

  constructor(env: SceneEnv) {
    this.env = env;
    this.roll = h('div', 'credits__roll', this.sponsors.root);
    this.credits = h('div', 'credits', this.roll);
    this.root.append(h('h1', { class: 'after__title', data: { anim: 'idle' } }, STAGE_TEXT.thanks), this.credits);
  }

  render(body: AfterView): void {
    const key = JSON.stringify(body);
    if (key === this.key) return;
    this.key = key;
    this.measured = false;
    // The stickers are read first: measure the roll again once they are drawn.
    void this.sponsors.set(body.sponsors).then(() => {
      this.measured = false;
    });
  }

  /** Measure once the credits are on screen (after the Game: no landing to protect), then roll or page if needed. */
  tick(nowMs: number): void {
    if (!this.measured && !this.root.hidden) this.measure();
    if (this.pages.length < 2) return;
    const page = Math.floor(nowMs / STAGE.sponsorStrip.pageMs) % this.pages.length;
    if (page !== this.page) this.showPage(page);
  }

  private measure(): void {
    const view = this.credits.clientHeight;
    if (!(view > 0)) return;
    this.measured = true;
    // start over from the whole list, standing still
    this.copy?.remove();
    this.copy = null;
    this.pages = [];
    this.page = -1;
    const items = [...this.sponsors.root.querySelectorAll<HTMLElement>('.sponsors__item')];
    for (const item of items) item.hidden = false;
    setData(this.credits, 'anim', null);
    setData(this.credits, 'mode', null);
    const content = this.sponsors.root.offsetHeight;
    if (this.env.reducedMotion()) {
      if (content <= view || !items.length) return;
      // whole rows a page, under the title, within the window
      const tops = [...new Set(items.map((i) => i.offsetTop))].sort((a, b) => a - b);
      const rows = tops.map((top) => ({ top, height: Math.max(...items.filter((i) => i.offsetTop === top).map((i) => i.offsetHeight)) }));
      // offsets share the credits' box (none of the list's boxes is positioned): the title stays above every page
      const capacity = view - Math.max(0, tops[0] - this.sponsors.root.offsetTop);
      this.pages = creditsPages(rows, capacity).map((page) => page.flatMap((r) => items.filter((i) => i.offsetTop === tops[r])));
      if (this.pages.length > 1) {
        setData(this.credits, 'mode', 'pages');
        this.showPage(0);
      }
      return;
    }
    const gap = parseFloat(getComputedStyle(this.roll).rowGap) || 0;
    const loop = creditsLoop(content, gap, view, STAGE.creditsPxPerSec);
    if (!loop) return;
    this.copy = this.sponsors.root.cloneNode(true) as HTMLElement;
    this.copy.setAttribute('aria-hidden', 'true');
    this.roll.append(this.copy);
    setVar(this.credits, '--credits-ms', `${loop.ms}ms`);
    setVar(this.credits, '--credits-from', '0px');
    setVar(this.credits, '--credits-to', `${-loop.distancePx}px`);
    setData(this.credits, 'anim', 'credits');
  }

  /** Reduced motion: one page's stickers, the others hidden; the page fades in. */
  private showPage(page: number): void {
    const first = this.page === -1;
    this.page = page;
    const shown = new Set(this.pages[page]);
    for (const item of this.pages.flat()) item.hidden = !shown.has(item);
    if (first) return;
    this.roll.classList.remove('is-turning');
    void this.roll.offsetWidth;
    this.roll.classList.add('is-turning');
  }
}
