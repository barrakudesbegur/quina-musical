// The 3D drum from shuffle-test, drawn from the engine's DrumMotion (packages/rules/drum-motion.ts: the cards, the
// motion and the selected card, on the audible audio clock). This only draws: the DOM structure and blur come from
// shuffle-test/main.js; cards from shuffle-test/cards.js. Its look is the agreed board's (D294,
// Abans-28nov-Projector-Joc; drum-look.ts): the cards near the window on a curved drum, a fixed step apart, darker as
// they turn away; the rest of the round's cards wait out of view.
import { Flapper, FIXED_STEP } from './physics.ts';
import { positionAt, velocityAt } from './solver.ts';
import { createAlbumCard, type Album } from './shuffle-cards.ts';
import { DRUM_LOOK, cardTransform, cardsInView, shadeAt } from './drum-look.ts';
import type { DrumMotion, DrumSpin } from '../../../../../packages/rules/drum-motion.ts';

const MOTION_BLUR_MIN_PIXELS_PER_FRAME = 6;
const MOTION_BLUR_STRENGTH = 0.2;

/** A card on the drum: a song and its cover. */
export interface DrumCard extends Album {
  id: number;
}

/** Where the last Spin really came to rest, for tests and debugging. */
export interface DrumLanding {
  targetId: number | null;
  restId: number | undefined;
  /** Cards between the wheel and its rest position at T. */
  offCenterAtT: number;
  /** How late the frame that saw T was. */
  frameLateMs: number;
}

export interface DrumViewOptions {
  drum: HTMLElement;
  viewport: HTMLElement;
  flapper: HTMLElement;
  reticle: HTMLElement;
  blurNode: SVGFEGaussianBlurElement;
  /** What it draws: the engine's drum. */
  motion: DrumMotion<DrumCard>;
  reducedMotion: boolean;
  onLand?: (spin: DrumSpin) => void;
}

export class DrumView {
  drumEl: HTMLElement;
  viewport: HTMLElement;
  flapperEl: HTMLElement;
  reticle: HTMLElement;
  blurNode: SVGFEGaussianBlurElement;
  motion: DrumMotion<DrumCard>;
  reducedMotion: boolean;
  onLand: (spin: DrumSpin) => void;
  flapper: Flapper;
  cardWidth: number;
  stepDegrees: number;
  currentBlur: number;
  /** The cards drawn in view at the last draw (the others are hidden), and where the drum was then. */
  inView: Set<HTMLElement>;
  drawnAt: number | null;
  lastAudible: number | null;
  lastLanding?: DrumLanding;
  /** The card list drawn (DrumMotion.cardsVersion) and the selection drawn on it. */
  private drawnCards = -1;
  private drawnSelection: number | null = null;
  /** The motion whose ticks kick the flapper, and its next tick. */
  private kicking: DrumSpin | null = null;
  private visualTick = 0;

  constructor({ drum, viewport, flapper, reticle, blurNode, motion, reducedMotion, onLand = () => {} }: DrumViewOptions) {
    this.drumEl = drum;
    this.viewport = viewport;
    this.flapperEl = flapper;
    this.reticle = reticle;
    this.blurNode = blurNode;
    this.motion = motion;
    this.reducedMotion = reducedMotion;
    this.onLand = onLand;
    this.flapper = new Flapper();
    this.cardWidth = 0;
    this.stepDegrees = 0;
    this.currentBlur = 0;
    this.inView = new Set();
    this.drawnAt = null;
    this.lastAudible = null;
    window.addEventListener('resize', () => this.layout());
  }

  /** Catch up with the motion's cards and selection (after each drum change, and every frame). */
  sync(): void {
    const { motion } = this;
    if (motion.cardsVersion !== this.drawnCards) {
      this.drawnCards = motion.cardsVersion;
      this.drumEl.replaceChildren(...motion.cards.map((card, i) => createAlbumCard(card, i)));
      this.drawnSelection = null;
      this.clearSelection();
      this.layout();
    }
    if (motion.selectedId !== this.drawnSelection) {
      this.drawnSelection = motion.selectedId;
      this.clearSelection();
      if (motion.selectedId != null) this.select(motion.selectedId);
    }
  }

  // The cards are drawn again from scratch (a rebuild, a new size). The drum's size is drum.css's, from the band; the
  // card's width is read for the motion blur.
  layout(): void {
    for (const card of this.inView) card.style.visibility = '';
    this.inView.clear();
    this.drawnAt = null;
    const count = this.motion.cards.length;
    if (!count) return;
    const first = this.drumEl.firstElementChild;
    if (!(first instanceof HTMLElement)) throw new Error('drum: the cards are not drawn');
    this.cardWidth = first.offsetWidth;
    this.stepDegrees = DRUM_LOOK.stepDeg;
    this.draw(this.motion.restPosition, 0);
  }

  // The cards in view at `position`: each turned to its place and shaded by its distance from the window; the cards
  // that left the view are hidden. Nothing is written while the drum stands still.
  placeCards(position: number): void {
    if (position === this.drawnAt) return;
    this.drawnAt = position;
    const shown = new Set<HTMLElement>();
    for (const { index, offset } of cardsInView(position, this.motion.cards.length)) {
      const card = this.drumEl.children[index];
      if (!(card instanceof HTMLElement)) continue;
      shown.add(card);
      card.style.transform = cardTransform(offset, this.stepDegrees);
      const shade = card.lastElementChild;
      if (shade instanceof HTMLElement) shade.style.opacity = shadeAt(offset).toFixed(3);
      if (!this.inView.has(card)) card.style.visibility = 'visible';
    }
    for (const card of this.inView) if (!shown.has(card)) card.style.visibility = '';
    this.inView = shown;
  }

  clearSelection(): void {
    this.drumEl.classList.remove('has-selection');
    this.drumEl.querySelector('.is-selected')?.classList.remove('is-selected');
    delete this.reticle.dataset.state;
  }

  select(id: number): void {
    const index = this.motion.indexOf(id);
    if (index < 0) return;
    this.reticle.dataset.state = 'locked';
    this.drumEl.classList.add('has-selection');
    this.drumEl.children[index]?.classList.add('is-selected');
  }

  // Called every animation frame with the audible context time: the motion lands and ends here (DrumMotion.advance).
  render(audible: number): void {
    const dt = this.lastAudible == null ? 0 : Math.min(0.1, Math.max(0, audible - this.lastAudible));
    this.lastAudible = audible;
    const { motion } = this;
    let position = motion.restPosition;
    let velocity = 0;
    const spin = motion.spin;
    if (spin) {
      const t = audible - spin.startCtx;
      position = positionAt(spin.solution, t);
      velocity = velocityAt(spin.solution, t);
      if (spin !== this.kicking) {
        this.kicking = spin;
        this.visualTick = 0;
      }
      while (this.visualTick < spin.ticks.length && spin.ticks[this.visualTick].t <= t) {
        const tick = spin.ticks[this.visualTick++];
        this.flapper.kick(tick.direction, tick.speed);
      }
      const landed = motion.advance(audible);
      if (landed) {
        if (landed.kind === 'spin') {
          const n = motion.cards.length;
          const restIndex = (((Math.round(landed.solution.fromIndex + landed.solution.traveled) % n) + n) % n);
          // Where the wheel actually rests, how far from center it is at T, and how late this frame saw T.
          this.lastLanding = {
            targetId: landed.targetId,
            restId: motion.cards[restIndex]?.id,
            offCenterAtT: Math.abs(positionAt(landed.solution, landed.landAt - landed.startCtx) - (landed.solution.fromIndex + landed.solution.traveled)),
            frameLateMs: (audible - landed.landAt) * 1000,
          };
        }
        this.sync();
        if (!landed.quiet) this.onLand(landed);
      }
    }
    for (let left = dt; left > 1e-6; left -= FIXED_STEP) this.flapper.step(Math.min(FIXED_STEP, left));
    this.sync();
    this.draw(position, velocity);
  }

  draw(position: number, velocity: number): void {
    this.placeCards(position);
    this.flapperEl.style.rotate = `${this.flapper.angle}deg`;
    const pixelsPerFrame = (Math.abs(velocity) * this.cardWidth) / 60;
    const isBlurred = !this.reducedMotion && pixelsPerFrame >= MOTION_BLUR_MIN_PIXELS_PER_FRAME;
    const deviation = isBlurred ? Math.round(pixelsPerFrame * MOTION_BLUR_STRENGTH) : 0;
    if (deviation !== this.currentBlur) {
      this.currentBlur = deviation;
      this.blurNode.setAttribute('stdDeviation', `${deviation} 0`);
      this.viewport.style.filter = deviation > 0 ? 'url(#motion-blur)' : '';
    }
  }
}
