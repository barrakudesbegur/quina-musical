// The Celebration: "LÍNIA!" or "QUINA!" huge and tilted over the drum's victory lap (never the winning card numbers),
// the round's name on its gold plate under it (U175 item 7), no prize (none on the projector for now, D311), a flash,
// rays, the slow paper confetti raining (D185) and four ninos bouncing in at the corners (ANIMATIONS.md `celebrate`;
// boards Projector-Linia and Projector-Linia-D302). The title and its plate sit together in the middle of the screen,
// the rays turn behind the title (D330), and the drum's lap shows through dimmed behind them (stage.css). The
// Desgraciat's end is a Quina's Celebration, «QUINA!» with the plate naming its round (D331). Each look's ninos come
// from its own pool (`STAGE.stickers.celebration`). The scene itself moves on to play (Line) or the Interval (Bingo,
// last standing) when the engine's scene changes. The Heat garland comes along across the top in the `win` pattern:
// the party colours, a burst of light running along the string, flames when very hot (#84, D-t; ANIMATIONS.md
// `celebrate` ⑦). The sponsors who gave the prize, with the money-only ones spread to the round (D312, D317), slap on
// as their stickers round the title, its plate and the ninos (packages/ui sticker-collage-dom.ts; `celebrate` ⑤): each
// prepared file as it is, all at one zoom (D328, D336), measured from the scene once it is laid out.
import { STAGE } from '../config.ts';
import type { GarlandLook } from '../model/garland.ts';
import type { AnimDetail } from '../model/moments.ts';
import { runPaperConfetti } from '../../../packages/ui/motion/paper-confetti.ts';
import { paperCount } from '../model/layout.ts';
import { STAGE_TEXT } from '../strings.ts';
import type { CelebrationView } from '../view.ts';
import { h, playAnim, setData, setHidden, setText, setVar } from './dom.ts';
import { Garland } from './garland.ts';
import { stickerImage } from './parts.ts';
import '../../../packages/ui/components/sticker.css';
import '../../../packages/ui/components/particles.css';
import { ninosFor } from '../../../packages/ui/concepts.ts';
import { setNino } from '../../../packages/ui/components/nino-dom.ts';
import { StickerCollageDom } from '../../../packages/ui/components/sticker-collage-dom.ts';
import { boxObstacle, type CollageObstacle } from '../../../packages/ui/components/sticker-collage.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';

/** The corners the ninos stand in, one each. */
const SPOTS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;

/** A small number from a string key, the same for the same key. */
function seedOf(key: string): number {
  let n = 0;
  for (const ch of key) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return n;
}

export class CelebrationScene implements SceneRenderer<CelebrationView> {
  readonly root = sceneRoot('celebration');
  private readonly env: SceneEnv;
  /** Carries the `celebrate` hook (the scene root carries `scene-enter`). */
  private readonly stagePanel: HTMLElement;
  private readonly garland: Garland;
  /** The paper rain (D185), on one canvas. */
  private readonly paper: HTMLCanvasElement;
  private stopPaper: (() => void) | null = null;
  /** G3's rays, gold. */
  private readonly rays = h('div', { class: 'ds-rays celebration__rays', data: { color: 'gold' }, attrs: { 'aria-hidden': 'true' } });
  private readonly shout: HTMLElement;
  /** The shout's words, in a span of their own so the collage measures their width. */
  private readonly shoutText: HTMLElement;
  /** The round's name under the shout: «QUINA 3», «QUINA DEL DESGRACIAT». */
  private readonly roundPlate: HTMLElement;
  /** The ninos at the corners, one per spot, shown when the look has a pool. */
  private readonly stickers: HTMLImageElement[];
  /** The prize's sponsors as stickers (D312). */
  private readonly collage = new StickerCollageDom('projector', STAGE_TEXT.prizeSponsors, 'celebration__collage');
  private key: string | null = null;
  /** When the collage's page last turned (the scene's clock). */
  private pageAtMs: number | null = null;

  constructor(env: SceneEnv) {
    this.env = env;
    this.garland = new Garland(STAGE.garland, env.random);
    this.paper = h('canvas', { class: 'celebration__paper', attrs: { 'aria-hidden': 'true' } });
    this.shoutText = h('span', 'shout__text');
    this.shout = h('h1', 'shout', this.shoutText);
    // G2's plate, gold: the round's name is always gold (U175 item 7; it was orange).
    this.roundPlate = h('p', { class: 'plate celebration__round', data: { color: 'gold' } });
    this.stickers = SPOTS.map((spot) => {
      const img = stickerImage('lineCelebration', `celebration__sticker celebration__sticker--${spot}`) as HTMLImageElement;
      img.dataset.spot = spot;
      img.hidden = true;
      return img;
    });
    this.stagePanel = h(
      'div',
      'celebration',
      h('div', { class: 'celebration__flash', attrs: { 'aria-hidden': 'true' } }),
      this.rays,
      this.paper,
      this.shout,
      this.roundPlate,
      this.collage.root,
      ...this.stickers,
    );
    this.stagePanel.dataset.testid = 'celebration';
    // Where the title, its plate and the rays' centre sit in the box (D330).
    const { titleTop, plateTop, lightAt } = STAGE.celebration;
    setVar(this.stagePanel, '--celebration-title-top', `${titleTop}px`);
    setVar(this.stagePanel, '--celebration-plate-top', `${plateTop}px`);
    setVar(this.stagePanel, '--celebration-light-at', `${lightAt}px`);
    this.root.append(this.stagePanel, this.garland.root);
  }

  render(body: CelebrationView): void {
    setData(this.stagePanel, 'kind', body.kind);
    setText(this.shoutText, STAGE_TEXT.shout[body.kind]);
    setText(this.roundPlate, body.round.label);
    // The look's ninos at the corners, different ones each Celebration (its key); none without a pool.
    const moment = STAGE.stickers.celebration[body.kind];
    const poses = moment ? ninosFor(moment, seedOf(body.key), this.stickers.length) : [];
    this.stickers.forEach((img, i) => {
      setHidden(img, i >= poses.length);
      if (i < poses.length) setNino(img, { pose: poses[i] });
    });
    if (body.key !== this.key) {
      this.key = body.key;
      this.showSponsors(body);
      this.stopPaper?.();
      this.stopPaper = null;
      // None with reduced motion: the title appears.
      if (!this.env.reducedMotion()) {
        const rain = STAGE.confetti[body.kind];
        const paper = STAGE.paper;
        this.stopPaper = runPaperConfetti(
          this.paper,
          { count: paperCount(rain.count, this.paper.clientWidth, STAGE.box.width), colors: paper.colors, origin: rain.origin, spread: rain.spread, fallShare: paper.fallShare, size: paper.size, random: this.env.random },
          rain.durationMs,
          paper.outline,
        );
      }
    }
  }

  tick(nowMs: number): void {
    if (this.collage.pageCount < 2) return;
    if (this.pageAtMs === null || nowMs < this.pageAtMs) this.pageAtMs = nowMs;
    else if (nowMs - this.pageAtMs >= STAGE.celebrationCollage.pageMs) {
      this.pageAtMs = nowMs;
      this.collage.turn();
    }
  }

  /** The prize's sponsors' collage, once the ninos and the fonts are in (so it measures them as drawn). */
  private showSponsors(body: CelebrationView): void {
    const key = body.key;
    this.pageAtMs = null;
    this.collage.clear();
    if (!body.sponsors.length) return;
    const ninos = this.stickers.filter((img) => !img.hidden).map((img) => img.decode().catch(() => undefined));
    const fonts = typeof document !== 'undefined' && document.fonts ? document.fonts.ready.then(() => undefined) : Promise.resolve();
    void Promise.all([...ninos, fonts]).then(() => {
      if (this.key !== key) return;
      void this.collage.show(
        body.sponsors.map((s) => ({ name: s.label, logo: s.logo })),
        key,
        () => (this.key === key ? this.collagePlace() : null),
      );
    });
  }

  /**
   * Where the stickers may go, in the box's px, from the layout (offsets, which the entry's scale and slam don't
   * change): below the garland and in from the edges, off the title's words, the plate and each nino shown, the first
   * nearest the middle of the space under the plate. Null while the scene isn't laid out.
   */
  private collagePlace(): { region: { x: number; y: number; width: number; height: number }; obstacles: CollageObstacle[]; focus: { x: number; y: number } } | null {
    const panel = this.stagePanel;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    if (!width || !height) return null;
    const { top: collageTop, inset: collageInset, margin: m } = STAGE.celebrationCollage;
    const grown = (x: number, y: number, w: number, h: number) => ({ x: x - m, y: y - m, width: w + 2 * m, height: h + 2 * m });
    const turn = (el: HTMLElement) => Number.parseFloat(getComputedStyle(el).rotate) || 0;
    const obstacles: CollageObstacle[] = [];
    if (this.shoutText.offsetWidth) {
      obstacles.push(boxObstacle(grown(this.shout.offsetLeft + this.shoutText.offsetLeft, this.shout.offsetTop, this.shoutText.offsetWidth, this.shout.offsetHeight), turn(this.shout)));
    }
    const plate = this.roundPlate;
    // The plate is placed by `left: 50%` and moved back by half its width (`translate`, which offsets don't count).
    const plateBox = { x: plate.offsetLeft - plate.offsetWidth / 2, y: plate.offsetTop, width: plate.offsetWidth, height: plate.offsetHeight };
    if (plateBox.width) obstacles.push(boxObstacle(grown(plateBox.x, plateBox.y, plateBox.width, plateBox.height), 2));
    for (const img of this.stickers) {
      if (img.hidden || !img.offsetWidth) continue;
      obstacles.push(boxObstacle(grown(img.offsetLeft, img.offsetTop, img.offsetWidth, img.offsetHeight), turn(img)));
    }
    const region = { x: collageInset, y: collageTop, width: width - 2 * collageInset, height: height - collageTop - collageInset };
    const below = plateBox.width ? plateBox.y + plateBox.height : height / 2;
    return { region, obstacles, focus: { x: width / 2, y: (below + height) / 2 } };
  }

  /** The Heat's look in the `win` pattern (the controller paints it with the Heat, `garlandLook(…, 'win')`). */
  paintHeat(look: GarlandLook): void {
    this.garland.paint(look);
  }

  onAnim(detail: AnimDetail): void {
    if (detail.name === 'celebrate') playAnim(this.stagePanel, 'celebrate');
  }
}
