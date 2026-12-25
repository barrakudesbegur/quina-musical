// The Celebration, calm and clean (the user's F9, 29 Nov; ANIMATIONS.md `celebrate`; boards Projector-Linia and
// Projector-Linia-D302): it cuts in under its flash on the plain night sky (no drum behind it, no other background, no
// ninos): "LÍNIA!" or "QUINA!" huge and tilted (never the winning card numbers), the round's name on its gold plate under
// it (U175 item 7), no prize (none on the projector for now, D311), rays turning behind the title (D330) and the slow
// paper confetti raining (D185). The Desgraciat's end is a Quina's Celebration, «QUINA!» with the plate naming its round
// (D331). The scene itself moves on to play (Line) or the Interval (Bingo, last standing) when the engine's scene
// changes (`celebrate-end`). The Heat garland comes along across the top in the `win` pattern: the party colours, a
// burst of light running along the string, flames when very hot (#84, D-t; ANIMATIONS.md `celebrate` ⑦). On a Quina's,
// all the round's sponsors, as at its intro (the user, 18 Dec 2026: "on quina we should show all of the sponsors for that
// round": who gives its Quina's and its Line's prizes, then the money-only ones spread to it; D312, D317; packages/ui/plan.ts
// roundSponsors), slap on as their stickers spread over the screen round the title and its plate (packages/ui sticker-collage-dom.ts; `celebrate` ⑥): each prepared file as it
// is, all at one zoom (D328, D336), measured from the scene once it is laid out. A Line's shows no sponsors (the user,
// 17 Dec 2026: they take part only in the Quines), and its title and plate sit lower, in the middle of the free sky.
import { STAGE } from '../config.ts';
import type { GarlandLook } from '../model/garland.ts';
import type { AnimDetail } from '../model/moments.ts';
import { runPaperConfetti } from '../../../packages/ui/motion/paper-confetti.ts';
import { paperCount } from '../model/layout.ts';
import { STAGE_TEXT } from '../strings.ts';
import type { CelebrationView } from '../view.ts';
import { fontsFor, h, playAnim, setData, setHidden, setText, setVar } from './dom.ts';
import { Garland } from './garland.ts';
import type { BulbPulseCss } from '../../../packages/rules/beat-glide.ts';
import '../../../packages/ui/components/sticker.css';
import '../../../packages/ui/components/particles.css';
import { COLLAGE_LEAVE_MS, StickerCollageDom } from '../../../packages/ui/components/sticker-collage-dom.ts';
import { boxObstacle, type CollageObstacle } from '../../../packages/ui/components/sticker-collage.ts';
import { Letters } from './letters.ts';
import { crowd, letterTurn } from '../model/moves.ts';
import { msToBar, smooth, type MusicSteps } from '../model/music-steps.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';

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
  /** The round's sponsors as stickers (celebrationSponsors); hidden when there are none (a Line's, always). */
  private readonly collage = new StickerCollageDom('projector', STAGE_TEXT.roundSponsors, 'celebration__collage');
  private key: string | null = null;
  /** The Celebration on screen, and the box width its stickers were spread over (they spread again on another). */
  private body: CelebrationView | null = null;
  private spreadWidth = 0;
  /** When the collage's page last turned (the scene's clock). */
  private pageAtMs: number | null = null;
  /** `quina-party`: the shout's letters taking turns, from `partyAtMs`; and the page of stickers that dances. */
  private readonly letters: Letters;
  private sinceMs: number | null = null;
  private partyAtMs: number | null = null;
  private crowdOn: readonly HTMLElement[] = [];
  private firstPage = true;
  private music: MusicSteps | null = null;

  constructor(env: SceneEnv) {
    this.env = env;
    this.garland = new Garland(STAGE.garland);
    this.paper = h('canvas', { class: 'celebration__paper', attrs: { 'aria-hidden': 'true' } });
    this.shoutText = h('span', 'shout__text');
    this.shout = h('h1', 'shout', this.shoutText);
    this.letters = new Letters(this.shoutText, this.shout);
    // G2's plate, gold: the round's name is always gold (U175 item 7; it was orange).
    this.roundPlate = h('p', { class: 'plate celebration__round', data: { color: 'gold' } });
    this.stagePanel = h(
      'div',
      'celebration',
      h('div', { class: 'celebration__flash', attrs: { 'aria-hidden': 'true' } }),
      this.rays,
      this.paper,
      this.shout,
      this.roundPlate,
      this.collage.root,
    );
    this.stagePanel.dataset.testid = 'celebration';
    this.root.append(this.stagePanel, this.garland.root);
  }

  render(body: CelebrationView): void {
    this.body = body;
    setData(this.stagePanel, 'kind', body.kind);
    // Where the title, its plate and the rays' centre sit in the box (D330), before the stickers measure them.
    const { titleTop, plateTop, lightAt } = STAGE.celebration[body.kind];
    setVar(this.stagePanel, '--celebration-title-top', `${titleTop}px`);
    setVar(this.stagePanel, '--celebration-plate-top', `${plateTop}px`);
    setVar(this.stagePanel, '--celebration-light-at', `${lightAt}px`);
    setText(this.shoutText, STAGE_TEXT.shout[body.kind]);
    setText(this.roundPlate, body.round.label);
    if (body.key !== this.key) {
      this.key = body.key;
      this.sinceMs = this.partyAtMs = null;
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
    const music = this.env.music(nowMs);
    this.sinceMs ??= nowMs;
    this.shoutLetters(music, nowMs);
    const on = this.collage.stickersOn;
    if (on !== this.crowdOn) {
      this.firstPage = !this.crowdOn.length;
      this.crowdOn = on;
      this.pageAtMs = null;
    }
    if (!on.length) return;
    this.pageAtMs ??= nowMs;
    // The page goes on a bar of the music, `COLLAGE_LEAVE_MS` before the next one comes.
    const { pageMs, settleMs: settle } = STAGE.celebrationCollage;
    const settleMs = this.firstPage ? settle.first : settle.next;
    const left = this.pageAtMs + pageMs - nowMs;
    const leavesIn = this.collage.pageCount < 2 ? Infinity : (music ? msToBar(music, Math.max(0, left)) : left) - COLLAGE_LEAVE_MS;
    this.dance(music, smooth((nowMs - this.pageAtMs - settleMs) / 1000) * smooth(leavesIn / 700));
    if (leavesIn > 0 || left > COLLAGE_LEAVE_MS) return;
    this.pageAtMs = nowMs + COLLAGE_LEAVE_MS;
    this.collage.turn({ still: this.env.reducedMotion() });
  }

  /** `quina-party`: the shout's letters jump by turns, one a beat, from the first bar after it has slammed in (a Quina's). */
  private shoutLetters(music: MusicSteps | null, nowMs: number): void {
    if (!music || this.body?.kind !== 'bingo' || this.sinceMs === null) return this.letters.rest();
    this.partyAtMs ??= nowMs + msToBar(music, Math.max(0, this.sinceMs + STAGE.celebrationCollage.partyMs - nowMs));
    if (nowMs < this.partyAtMs) return this.letters.rest();
    const { up, tilt } = STAGE.letters.shout;
    this.letters.pose((i, n) => letterTurn(music.at, i, n), up * music.gain, tilt);
  }

  /** `quina-party`: the stickers rock against each other and hop, `gain` 0 (at rest: as they came on, and before they go)
   * to 1. Over their own tilt and entry, which `transform` leaves alone. */
  private dance(music: MusicSteps | null, gain: number): void {
    const heard = music ?? this.music;
    this.music = heard;
    const share = music ? gain * music.gain : 0;
    const { lean, up } = STAGE.celebrationCollage.dance;
    this.crowdOn.forEach((el, i) => {
      const pose = heard && share > 0 ? crowd(heard.at, i) : null;
      const transform = pose ? `translateY(${(-pose.up * up * share).toFixed(2)}px) rotate(${(pose.lean * lean * share).toFixed(2)}deg)` : '';
      if (el.style.transform !== transform) el.style.transform = transform;
    });
  }

  /**
   * The screen's size changed (stage.ts layout): a Celebration on screen spreads its stickers again over the new box
   * (F7: a window moved to a screen of another shape), the same seed's layout for that shape.
   */
  relayout(boxWidth: number): void {
    if (!this.body || this.root.hidden || boxWidth === this.spreadWidth) return;
    this.showSponsors(this.body);
  }

  /** The round's sponsors' stickers (view.ts gives a Line's none), once the fonts are in (so it measures the title as
   * drawn). */
  private showSponsors(body: CelebrationView): void {
    const key = body.key;
    this.pageAtMs = null;
    this.collage.clear();
    setHidden(this.collage.root, !body.sponsors.length);
    if (!body.sponsors.length) return;
    void fontsFor(this.shoutText).then(() => {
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
   * change): the whole screen below the garland and in from the edges, off the title's words and the plate (F9: spread
   * over it). Null while the scene isn't laid out.
   */
  private collagePlace(): { region: { x: number; y: number; width: number; height: number }; obstacles: CollageObstacle[] } | null {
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
    const region = { x: collageInset, y: collageTop, width: width - 2 * collageInset, height: height - collageTop - collageInset };
    this.spreadWidth = width;
    return { region, obstacles };
  }

  /** The Heat's look in the `win` pattern (the controller paints it with the Heat, `garlandLook(…, 'win')`). */
  /** The garland's `bulb-beat` loop (render/garland.ts `pulse`). */
  paintPulse(css: BulbPulseCss | null): void {
    this.garland.pulse(css);
  }

  paintHeat(look: GarlandLook, nowMs: number): void {
    this.garland.paint(look, nowMs);
  }

  onAnim(detail: AnimDetail): void {
    if (detail.name === 'celebrate') playAnim(this.stagePanel, 'celebrate');
  }
}
