// G4 · StickerCollage for the plain-TypeScript projector (D287, D312): the same markup and look as StickerCollage.svelte
// (sticker-collage.css), built as DOM. Each sponsor's `logo` is its prepared sticker file, drawn as it is at its natural
// size × the collage's one zoom (D328, D336), spread by sticker-collage.ts round what the scene holds; a sponsor with no
// logo gets its name on a white sticker of the set's average size. More sponsors than fit at the floor make pages,
// every page at the first page's zoom or less; the scene turns them (`turn`).
import { logoStickers, stickerHull, type LogoSticker } from './logo-sticker.ts';
import { keepFitted } from './fit-text.ts';
import { COLLAGE_LOOKS, stickerCollagePages, type Box, type Collage, type CollageLook, type CollageObstacle, type CollageSticker } from './sticker-collage.ts';
import type { SponsorLogo } from './sponsor-types.ts';
import './sticker-collage.css';

/** Where a collage goes, measured by the scene once it is laid out (its box's px). */
export interface CollagePlace {
  region: Box;
  obstacles: readonly CollageObstacle[];
  /** The look's sizes as this scene wants them, over the look's own (the projector's intro: smaller stickers round a
   * smaller name than a Celebration's shout). */
  sizes?: Partial<Pick<CollageLook, 'fill' | 'ceiling'>>;
}

/** How long before its landing a sticker shows, coming down (sticker-collage.css `sticker-collage-land`). */
const LAND_LEAD_MS = 90;
/** A page's way out before the next one: each sticker's, and between the first and the last. */
const LEAVE = Object.freeze({ eachMs: 200, spreadMs: 140 });
export const COLLAGE_LEAVE_MS = LEAVE.eachMs + LEAVE.spreadMs;

/** A name sticker's shape: the projector's tile, 240 × 150. */
const NAME_ASPECT = 1.6;

export class StickerCollageDom {
  readonly root: HTMLElement;
  private readonly look: keyof typeof COLLAGE_LOOKS;
  private sponsors: readonly SponsorLogo[] = [];
  private stickers: (LogoSticker | null)[] = [];
  private pages: Collage[] = [];
  private page = 0;
  /** Each show() call's number: a slow sticker load for an earlier one never draws. */
  private run = 0;
  /** The page's stickers, in the order they come on. */
  private placed: readonly HTMLElement[] = [];
  /** When the stickers' landings were first given (`land`), on the page's clock. */
  private landFromMs: number | null = null;

  constructor(look: keyof typeof COLLAGE_LOOKS, label: string, extraClass = '') {
    this.look = look;
    this.root = document.createElement('div');
    this.root.className = `sticker-collage ${extraClass}`.trim();
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', label);
  }

  /** How many pages the last collage has (0 before it is drawn). */
  get pageCount(): number {
    return this.pages.length;
  }

  /**
   * Read the stickers, pack them and draw the first page. `place` is asked once they are read, so it measures the scene
   * as it is then; null (the scene isn't laid out) draws nothing. The same `seed` draws the same collage.
   */
  async show(sponsors: readonly SponsorLogo[], seed: string, place: () => CollagePlace | null): Promise<void> {
    const run = ++this.run;
    this.clear();
    this.root.style.removeProperty('--collage-start');
    if (!sponsors.length) return;
    const stickers = await logoStickers(sponsors.map((s) => s.logo));
    const where = run === this.run ? place() : null;
    if (!where) return;
    this.sponsors = sponsors;
    this.stickers = stickers;
    const items: CollageSticker[] = sponsors.map((_, i) => {
      const s = stickers[i];
      return s ? { id: String(i), width: s.width, height: s.height, hull: stickerHull(s) } : { id: String(i), aspect: NAME_ASPECT };
    });
    this.pages = stickerCollagePages(items, { ...COLLAGE_LOOKS[this.look], ...where.sizes, region: where.region, obstacles: where.obstacles, seed });
    this.page = 0;
    this.draw();
  }

  /** The page's stickers now, in the order they come on. */
  get stickersOn(): readonly HTMLElement[] {
    return this.placed;
  }

  /**
   * The next page, from the first again after the last (a collage of one page stays): this one's stickers go first, over
   * COLLAGE_LEAVE_MS (`still`: at once, reduced motion).
   */
  turn({ still = false }: { still?: boolean } = {}): void {
    if (this.pages.length < 2) return;
    const run = ++this.run;
    const next = () => {
      if (run !== this.run) return;
      this.page = (this.page + 1) % this.pages.length;
      // Nothing to wait for: the scene has been on for a while.
      this.root.style.setProperty('--collage-start', '0ms');
      this.draw();
    };
    if (still) return next();
    const gap = LEAVE.spreadMs / Math.max(1, this.placed.length - 1);
    const out = this.placed.map((el, i) => el.animate([{ scale: 1, opacity: 1 }, { scale: 0.7, opacity: 0 }], { duration: LEAVE.eachMs, delay: i * gap, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'both' }).finished);
    void Promise.allSettled(out).then(next);
  }

  /** The page's stickers land at these times, ms from now, instead of one after another on their own (the projector's
   * intro, on its music's beats). Again with new times: those on their way or on keep theirs if they are given the same. */
  land(inMs: readonly number[]): void {
    const now = performance.now();
    this.landFromMs ??= now;
    const since = now - this.landFromMs;
    this.placed.forEach((el, i) => el.style.setProperty('--at', `${Math.round((inMs[i] ?? 0) + since - LAND_LEAD_MS)}ms`));
    this.root.dataset.landing = '';
  }

  clear(): void {
    this.pages = [];
    this.placed = [];
    this.root.replaceChildren();
  }

  private draw(): void {
    const page = this.pages[this.page];
    if (!page) return;
    const gap = page.placed.length > 1 ? Math.min(this.look === 'projector' ? 110 : 80, (this.look === 'projector' ? 1000 : 700) / (page.placed.length - 1)) : null;
    if (gap !== null) this.root.style.setProperty('--collage-gap', `${gap}ms`);
    this.landFromMs = null;
    delete this.root.dataset.landing;
    const stickers = page.placed.map((p) => {
      const sponsor = this.sponsors[p.index];
      const sticker = this.stickers[p.index];
      const style = `left:${p.x - p.width / 2}px;top:${p.y - p.height / 2}px;width:${p.width}px;height:${p.height}px;--h:${p.height}px;--tilt:${p.rotation}deg;--turn:${p.rotation < 0 ? -8 : 8}deg;--order:${p.order};z-index:${p.order + 1}`;
      if (sticker) {
        // the format the browser already read (logo-sticker.ts): from its cache
        const img = document.createElement('img');
        img.className = 'sticker-collage__sticker';
        img.src = sticker.src;
        img.alt = sponsor.name;
        img.draggable = false;
        img.setAttribute('style', style);
        return img;
      }
      const name = document.createElement('span');
      name.className = 'sticker-collage__sticker sticker-collage__name';
      name.setAttribute('role', 'img');
      name.setAttribute('aria-label', sponsor.name);
      name.setAttribute('style', style);
      const text = document.createElement('span');
      text.setAttribute('aria-hidden', 'true');
      text.textContent = sponsor.name;
      name.append(text);
      keepFitted(name, text);
      return name;
    });
    this.placed = page.placed.map((p, i) => ({ order: p.order, el: stickers[i]! })).sort((a, b) => a.order - b.order).map(({ el }) => el);
    this.root.replaceChildren(...stickers);
  }
}
