// G4 · StickerWall for the plain-TypeScript projector (D309, D339, D342): every sponsor's prepared sticker (D328) as it
// is, all at one zoom (D336), in one row (before the night) or two laid like bricks (the Break), in an order shuffled by
// a seed (the round, `wallSeed`), panning slowly to the left without end (ANIMATIONS.md › sponsor-pan: the same motion
// and knobs as the logo strip). The layout is sticker-wall.ts; the look is sticker-wall.css.
//
//   const wall = new StickerWallDom({ rows: 2, height: 360, gap: 24, pxPerSec: 60, pageMs: 8000 }, 'Patrocinadors');
//   scene.append(wall.root);
//   wall.set(plan sponsors, wallSeed(round number));   // on every render: it redraws only when the list or seed changes
//   wall.tick(nowMs);                                   // every frame while the scene shows
//
// One loop is the wall repeated until it is at least the strip's width, drawn twice side by side, with one more copy
// each side so the stickers across a copy's edge (and the screen's) are always whole and both rows run edge to edge
// (D342); the track slides by one loop and starts over, so the seam never shows. It starts at a random point of its loop each time the scene shows.
// Under reduced motion it stands still and turns its page every `pageMs` with a crossfade (› sponsor-pages).
import { logoStickers, type LogoSticker } from './logo-sticker.ts';
import { keepFitted } from './fit-text.ts';
import type { SponsorLogo } from './sponsor-types.ts';
import { seededOrder, stickerWall, wallPages, wallRepeats, type Wall, type WallPage } from './sticker-wall.ts';
import './sticker-wall.css';

export interface StickerWallConfig {
  /** 1: a strip; 2: the Break's brick wall. */
  rows: 1 | 2;
  /** The wall's height, px (the box's), both rows and the gap between them: the tallest sticker fills its row. */
  height: number;
  /** Between neighbours in a row, and between the two rows (D342), px. */
  gap: number;
  /** The pan's speed, px a second. */
  pxPerSec: number;
  /** Reduced motion: a page every this, ms. */
  pageMs: number;
}

export class StickerWallDom {
  readonly root: HTMLElement;
  private readonly track: HTMLElement;
  private readonly config: StickerWallConfig;
  private readonly reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private key = '';
  private run = 0;
  private sponsors: readonly SponsorLogo[] = [];
  private stickers: (LogoSticker | null)[] = [];
  private wall: Wall | null = null;
  private repeats = 1;
  private lastTickMs = Number.NEGATIVE_INFINITY;
  private page = -1;
  private pageOffsetMs = 0;
  /** Reduced motion: the wall's still pages of whole stickers. */
  private pages: WallPage[] = [];

  constructor(config: StickerWallConfig, label: string, extraClass = '') {
    this.config = config;
    this.track = document.createElement('div');
    this.track.className = 'sticker-wall__track';
    this.root = document.createElement('section');
    this.root.className = `sticker-wall ${extraClass}`.trim();
    this.root.setAttribute('aria-label', label);
    this.root.dataset.mode = 'pan';
    this.root.style.setProperty('--sticker-wall-h', `${config.height}px`);
    this.root.hidden = true;
    this.root.append(this.track);
    this.reduced?.addEventListener('change', () => this.draw());
  }

  /** The sponsors in their plan order and the wall's seed (the round's: `wallSeed`). Redraws when either changes. */
  set(sponsors: readonly SponsorLogo[], seed: string): void {
    const key = `${seed}\n${sponsors.map((s) => `${s.name}|${s.logo ?? ''}`).join('\n')}`;
    if (key === this.key) return;
    this.key = key;
    const run = ++this.run;
    this.root.hidden = sponsors.length === 0;
    const order = seededOrder(sponsors, seed);
    void logoStickers(order.map((s) => s.logo)).then((stickers) => {
      if (run !== this.run) return;
      this.sponsors = order;
      this.stickers = stickers;
      const { rows, height, gap } = this.config;
      this.wall = stickerWall(
        order.map((s, i) => {
          const st = stickers[i];
          return st ? { id: String(i), width: st.width, height: st.height } : { id: String(i) };
        }),
        { rows, height, gap },
      );
      this.draw();
    });
  }

  /** Every frame while the scene shows: after a gap (the scene shows again) the loop starts from a new random point;
   * under reduced motion the page turns when the clock says so. */
  tick(nowMs: number): void {
    const shownAgain = nowMs - this.lastTickMs > 1000;
    this.lastTickMs = nowMs;
    if (!this.wall?.placed.length) return;
    if (shownAgain) this.startAnywhere();
    if (this.root.dataset.mode !== 'pages') return;
    const view = this.root.clientWidth;
    if (!(view > 0)) return;
    if (!this.pages.length) this.pages = wallPages(this.wall, view);
    const page = Math.floor((nowMs + this.pageOffsetMs) / this.config.pageMs) % this.pages.length;
    if (page === this.page) return;
    const first = this.page === -1;
    this.page = page;
    // the page's whole stickers, centred in the strip
    const { start, end, placed } = this.pages[page];
    const left = (view - (end - start)) / 2 - start;
    this.track.style.width = `${view}px`;
    this.track.replaceChildren(...placed.map((p) => this.sticker(p.index, p.x + left, p.y, p.width, p.height, p.rotation, false)));
    if (!first) {
      this.track.classList.remove('is-turning');
      void this.track.offsetWidth;
      this.track.classList.add('is-turning');
    }
  }

  /** The track: the wall `repeats` times (one loop), drawn twice; only the first copy carries the names. */
  private draw(): void {
    const wall = this.wall;
    const pan = !this.reduced?.matches;
    this.root.dataset.mode = pan ? 'pan' : 'pages';
    this.page = -1;
    this.pages = [];
    if (!wall) return;
    if (!pan) {
      // still pages of whole stickers, drawn by tick
      this.track.style.translate = '';
      this.track.replaceChildren();
      requestAnimationFrame(() => this.startAnywhere());
      return;
    }
    const view = this.root.clientWidth;
    this.repeats = view > 0 ? wallRepeats(wall.period, view) : this.repeats;
    const copies = 2 * this.repeats;
    this.track.style.width = `${wall.period * copies}px`;
    this.track.style.translate = '';
    const items: HTMLElement[] = [];
    // the copies before and after the loop's two only for what reaches into the track
    for (let c = -1; c <= copies; c++) {
      for (const p of wall.placed) {
        const x = p.x + c * wall.period;
        if (x + p.width < 0 || x > wall.period * copies) continue;
        items.push(this.sticker(p.index, x, p.y, p.width, p.height, p.rotation, c !== 0));
      }
    }
    this.track.replaceChildren(...items);
    // Measured once laid out; a scene that isn't showing yet measures again when it shows (tick after a gap).
    requestAnimationFrame(() => this.startAnywhere());
  }

  private sticker(index: number, x: number, y: number, width: number, height: number, rotation: number, copy: boolean): HTMLElement {
    const sponsor = this.sponsors[index];
    const sticker = this.stickers[index];
    const style = `left:${x}px;top:${y}px;width:${width}px;height:${height}px;--h:${height}px${rotation ? `;rotate:${rotation}deg` : ''}`;
    if (sticker) {
      // the format the browser already read (logo-sticker.ts): from its cache
      const img = document.createElement('img');
      img.className = 'sticker-wall__sticker';
      img.src = sticker.src;
      img.alt = copy ? '' : sponsor.name;
      img.decoding = 'async';
      img.draggable = false;
      img.setAttribute('style', style);
      if (copy) img.setAttribute('aria-hidden', 'true');
      return img;
    }
    const name = document.createElement('span');
    name.className = 'sticker-wall__sticker sticker-wall__name';
    name.setAttribute('style', style);
    if (copy) name.setAttribute('aria-hidden', 'true');
    else {
      name.setAttribute('role', 'img');
      name.setAttribute('aria-label', sponsor.name);
    }
    const text = document.createElement('span');
    text.setAttribute('aria-hidden', 'true');
    text.textContent = sponsor.name;
    name.append(text);
    keepFitted(name, text);
    return name;
  }

  /** A random point of the loop (or a random page), and more repeats if the strip turned out wider than the loop. */
  private startAnywhere(): void {
    const wall = this.wall;
    if (!wall?.placed.length) return;
    const view = this.root.clientWidth;
    if (this.root.dataset.mode === 'pages') {
      this.pages = view > 0 ? wallPages(wall, view) : [];
      this.pageOffsetMs = Math.floor(Math.random() * Math.max(1, this.pages.length)) * this.config.pageMs;
      this.page = -1;
      return;
    }
    if (view > 0 && wallRepeats(wall.period, view) !== this.repeats) return this.draw();
    const loop = wall.period * this.repeats;
    const durationS = Math.max(1, loop / Math.max(1, this.config.pxPerSec));
    this.track.style.setProperty('--pan-duration', `${durationS.toFixed(2)}s`);
    this.track.style.setProperty('--pan-delay', `${(-Math.random() * durationS).toFixed(2)}s`);
  }
}
