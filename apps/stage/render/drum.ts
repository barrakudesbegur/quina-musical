// The projector's 3D drum (from shuffle-test), drawn from a DrumMotion (packages/rules/drum-motion.ts: the cards, the
// motion and the selected card, on a clock in seconds): the engine's own on today's show page, the one the projector
// page rebuilds from each `drum` snapshot (D348, projector.ts). This only draws: the DOM structure and blur come from
// shuffle-test/main.js; cards from shuffle-test/cards.js (drum-cards.ts). Its look is the agreed board's (D294,
// Abans-28nov-Projector-Joc; model/drum-look.ts, drum.css): the cards near the window on a curved drum, a fixed step
// apart, darker as they turn away; the rest of the round's cards wait out of view.
import { Flapper, FIXED_STEP } from '../../../packages/rules/drum-physics.ts';
import { positionAt, velocityAt } from '../../../packages/rules/drum-solver.ts';
import { createAlbumCard, type Album } from './drum-cards.ts';
import { DRUM_LOOK, KNOCK, cardTransform, cardsInView, knockedTransform, shadeAt } from '../model/drum-look.ts';
import type { DrumPose } from '../model/song-dance.ts';
import { TRIO_LOOK, trioLeaving, trioPose, type TrioPose } from '../model/trio.ts';
import type { DrumMotion, DrumSpin } from '../../../packages/rules/drum-motion.ts';
import './drum.css';

const MOTION_BLUR_MIN_PIXELS_PER_FRAME = 6;
const MOTION_BLUR_STRENGTH = 0.2;

/** How much bigger the window gets on a bar's first beat, and the cover in it. */
const WINDOW_SWELL = 0.075;
const COVER_SWELL = 0.06;

/** What the dance adds to the transform of the card `k` places from the window. */
function posedCard(pose: DrumPose, k: number): string {
  const { up, tip } = pose.cover?.(k) ?? { up: 0, tip: 0 };
  const scale = k === 0 && pose.swell ? ` scale(${(1 + COVER_SWELL * pose.swell).toFixed(4)})` : '';
  return ` translateY(calc(${(-up).toFixed(2)} * var(--drum-unit))) rotateZ(${tip.toFixed(3)}deg)${scale}`;
}

/** How hard the pointer is kicked as the window arrives on a cover, and how long the three take to go after a cancel. */
const TRIO_KICK = 14;
const TRIO_LEAVE_SEC = 0.4;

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

/** The drum's parts, as `fillDrumBand` makes them. */
export interface DrumParts {
  drum: HTMLElement;
  viewport: HTMLElement;
  flapper: HTMLElement;
  reticle: HTMLElement;
  blurNode: SVGFEGaussianBlurElement;
}

export interface DrumViewOptions extends DrumParts {
  /** What it draws: the engine's drum, or the projector page's copy of it. */
  motion: DrumMotion<DrumCard>;
  reducedMotion: boolean;
  onLand?: (spin: DrumSpin) => void;
}

const SVG = 'http://www.w3.org/2000/svg';

/** An element with a class, and `aria-hidden` for the drawn parts (the cards' list keeps its label). */
function part<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, hidden = true): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (hidden) el.setAttribute('aria-hidden', 'true');
  return el;
}

/**
 * The drum's parts inside `band` (a `.drum-band` element: the show page's section, or the projector page's in the
 * stage's band): the floor's shadow, the viewport with the cards' list, the window, the pointer and the motion blur's
 * filter (its id is the page's: one drum a page).
 */
export function fillDrumBand(band: HTMLElement): DrumParts {
  band.classList.add('drum-band');
  const floor = part('div', 'drum-floor');
  const viewport = part('div', 'viewport', false);
  viewport.id = 'viewport';
  const drum = part('ul', 'drum', false);
  drum.id = 'drum';
  drum.setAttribute('aria-label', 'Songs');
  viewport.append(drum);
  const reticle = part('div', 'reticle');
  reticle.id = 'reticle';
  const flapper = part('div', 'flapper');
  flapper.id = 'flapper';
  const arrow = document.createElementNS(SVG, 'svg');
  arrow.setAttribute('viewBox', '0 0 76 70');
  arrow.setAttribute('focusable', 'false');
  for (const d of ['M10 8h56L38 62z', 'M24 16h22']) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    arrow.append(path);
  }
  flapper.append(arrow);
  const filters = document.createElementNS(SVG, 'svg');
  for (const [name, value] of [['width', '0'], ['height', '0'], ['aria-hidden', 'true'], ['focusable', 'false'], ['class', 'drum-filters']]) filters.setAttribute(name, value);
  const filter = document.createElementNS(SVG, 'filter');
  for (const [name, value] of [['id', 'motion-blur'], ['x', '-5%'], ['y', '0'], ['width', '110%'], ['height', '100%'], ['color-interpolation-filters', 'sRGB']]) filter.setAttribute(name, value);
  const blurNode = document.createElementNS(SVG, 'feGaussianBlur');
  blurNode.id = 'motion-blur-node';
  blurNode.setAttribute('stdDeviation', '0 0');
  filter.append(blurNode);
  filters.append(filter);
  band.replaceChildren(floor, viewport, reticle, flapper, filters);
  return { drum, viewport, flapper, reticle, blurNode };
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
  /** The cards drawn in view at the last draw (the others are hidden), and where the drum was then, along which cards. */
  inView: Set<HTMLElement>;
  drawnAt: number | null;
  private drawnList: readonly DrumCard[] | null = null;
  /** The last landing leaving the drum (F24, `drum-depart`) as last drawn: its card, hidden once the motion is under way. */
  private drawnLeaving: { el: HTMLElement; hidden: boolean } | null = null;
  lastAudible: number | null;
  lastLanding?: DrumLanding;
  /** Its dance now (ANIMATIONS.md `window-beat`, `drum-dance`, `landing-knock`), null at rest: the covers off their places, the window's
   * swell. The stage sets it on every frame it dances. */
  pose: DrumPose | null = null;
  private posed = false;
  /** A Suspense's three songs as last drawn (D683), when they began to go after a cancel, and the last jump kicked. */
  private three: TrioPose | null = null;
  private threeGoneAt: number | null = null;
  private leavingThree: TrioPose | null = null;
  private jumped = -1;
  /** The card list drawn (DrumMotion.cardsVersion) and the selection drawn on it. */
  private drawnCards = -1;
  private drawnSelection: number | null = null;
  /**
   * Each song's card, made the first time the song is on this drum and kept for the page's life: a card that leaves
   * the drum (a landing, as the next Spin starts) stays in the list, hidden, and a new card list (a Spin, a Back, a
   * snapshot, a new round) only places them. So a cover loads and decodes once a page, and never fades in again.
   */
  private readonly cardEls = new Map<number, HTMLLIElement>();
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
      for (const card of motion.cards) {
        if (this.cardEls.has(card.id)) continue;
        const el = createAlbumCard(card);
        // Its song: a hook for the stage, which finds the leaving landing's card by it (`data-leaving`).
        el.dataset.songId = String(card.id);
        this.cardEls.set(card.id, el);
        this.drumEl.append(el);
      }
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

  // The cards are placed again from scratch (a new card list, a new size). The drum's size is drum.css's, from the
  // band; the card's width is read for the motion blur.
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
    this.draw(this.motion.restPosition, 0, false, this.three);
  }

  // The cards in view with the drum at `position` along `cards`: each turned to its place and shaded by its distance from
  // the window; the cards that left the view are hidden. The last landing leaving the drum (`leaving`, F24) is drawn at
  // its place, marked `data-leaving` (the stage flies its cover into the played cards from there), and hidden once the
  // motion is under way (`hidden`). Nothing is written while the drum stands still.
  placeCards(cards: readonly DrumCard[], position: number, leaving: { id: number; hidden: boolean } | null = null, three: TrioPose | null = null): void {
    const leavingEl = leaving ? (this.cardEls.get(leaving.id) ?? null) : null;
    const leavingSame = leavingEl === (this.drawnLeaving?.el ?? null) && (leaving?.hidden ?? false) === (this.drawnLeaving?.hidden ?? false);
    const { pose } = this;
    if (!pose && !this.posed && !three && !this.three && position === this.drawnAt && cards === this.drawnList && leavingSame) return;
    const opened = this.three !== null;
    this.three = three;
    this.posed = pose !== null;
    this.drawnAt = position;
    this.drawnList = cards;
    if (!leavingSame) {
      if (this.drawnLeaving && this.drawnLeaving.el !== leavingEl) delete this.drawnLeaving.el.dataset.leaving;
      if (leavingEl) leavingEl.dataset.leaving = '';
      this.drawnLeaving = leavingEl && leaving ? { el: leavingEl, hidden: leaving.hidden } : null;
    }
    const shown = new Set<HTMLElement>();
    for (const { index, offset } of cardsInView(position, cards.length)) {
      const id = cards[index]?.id;
      const card = id == null ? undefined : this.cardEls.get(id);
      if (!card) continue;
      if (three) {
        // The drum opens: its own covers part and go into the dark, and the three are drawn after them.
        if (three.open >= 1 || three.covers.some((c) => c.songId === id)) continue;
        // Not the landing that leaves: unseen already, it may come back once nobody is here to clear it.
        if (card !== leavingEl || !leaving?.hidden) card.style.opacity = ((1 - three.open) ** 2).toFixed(3);
      } else if (card.style.opacity) card.style.opacity = ''; // drawn last while the drum was opening, whenever that was
      card.style.transform = pose?.knock ? knockedTransform(offset, pose.knock, this.stepDegrees) : cardTransform(offset * (1 + TRIO_LOOK.part * (three?.open ?? 0)), this.stepDegrees) + (pose ? posedCard(pose, Math.round(offset)) : '');
      const shade = card.lastElementChild;
      if (shade instanceof HTMLElement) shade.style.opacity = shadeAt(offset).toFixed(3);
      if (card === leavingEl && leaving?.hidden) continue;
      shown.add(card);
      if (!this.inView.has(card)) card.style.visibility = 'visible';
    }
    for (const cover of three?.covers ?? []) this.placeCover(cover, shown);
    if (three || opened) {
      const at = three && `translate(calc(${three.window.x.toFixed(1)} * var(--drum-unit)), calc(${three.window.y.toFixed(1)} * var(--drum-unit)))`;
      this.reticle.style.transform = at ?? '';
      this.flapperEl.style.translate = three ? `calc(${three.window.x.toFixed(1)} * var(--drum-unit)) calc(${three.window.y.toFixed(1)} * var(--drum-unit))` : '';
    }
    const frame = 1 + WINDOW_SWELL * (pose?.swell ?? 0) + KNOCK.window * (pose?.knock ?? 0);
    this.reticle.style.scale = frame === 1 ? '' : frame.toFixed(4);
    for (const card of this.inView) {
      if (shown.has(card)) continue;
      card.style.visibility = '';
      if (three || opened) card.style.opacity = '';
    }
    this.inView = shown;
  }

  /** One of the three, flat, just in front of where the drum has its own. */
  private placeCover({ songId, x, y, tilt, scale, shade, opacity, front }: TrioPose['covers'][number], shown: Set<HTMLElement>): void {
    const card = this.cardEls.get(songId);
    if (!card) return;
    card.style.transform = `translate3d(calc(${x.toFixed(1)} * var(--drum-unit)), calc(${y.toFixed(1)} * var(--drum-unit)), 0) translateZ(calc(var(--drum-radius) + ${front ? 4 : 2} * var(--drum-unit))) rotateZ(${tilt.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    card.style.opacity = opacity >= 1 ? '' : opacity.toFixed(3);
    const dark = card.lastElementChild;
    if (dark instanceof HTMLElement) dark.style.opacity = shade.toFixed(3);
    shown.add(card);
    if (!this.inView.has(card)) card.style.visibility = 'visible';
  }

  /** The three at `audible`, and the pointer's kick as the window arrives on each. */
  private threeAt(audible: number): TrioPose | null {
    const { trio, spin, selectedId } = this.motion;
    if (!trio) {
      this.jumped = -1;
      if (!this.three) return (this.threeGoneAt = null);
      // Cancelled: they go, from wherever they were (`trioLeaving` of what is left, a frame at a time, ends in time).
      this.threeGoneAt ??= audible;
      const last = this.leavingThree ??= this.three;
      const pose = trioLeaving(last, (audible - this.threeGoneAt) / TRIO_LEAVE_SEC);
      if (!pose) this.leavingThree = null;
      return pose;
    }
    this.threeGoneAt = null;
    this.leavingThree = null;
    const jump = trio.jumps.findLastIndex((j) => j.at <= audible);
    if (jump > this.jumped && this.jumped >= 0) {
      const way = trio.jumps[jump]!.to - trio.jumps[jump - 1]!.to;
      if (way) this.flapper.kick(Math.sign(way), TRIO_KICK);
    }
    this.jumped = Math.max(0, jump);
    return trioPose(trio, spin ? spin.targetId : selectedId, audible, this.reducedMotion);
  }

  clearSelection(): void {
    this.drumEl.classList.remove('has-selection');
    this.drumEl.querySelector('.is-selected')?.classList.remove('is-selected');
    delete this.reticle.dataset.state;
  }

  select(id: number): void {
    if (this.motion.indexOf(id) < 0) return;
    this.reticle.dataset.state = 'locked';
    this.drumEl.classList.add('has-selection');
    this.cardEls.get(id)?.classList.add('is-selected');
  }

  // Called every animation frame with the audible context time: the motion lands and ends here (DrumMotion.advance).
  render(audible: number): void {
    const dt = this.lastAudible == null ? 0 : Math.min(0.1, Math.max(0, audible - this.lastAudible));
    this.lastAudible = audible;
    const { motion } = this;
    let position = motion.restPosition;
    let velocity = 0;
    let underWay = false;
    const spin = motion.spin;
    if (spin) {
      const t = audible - spin.startCtx;
      underWay = t >= 0;
      position = positionAt(spin.solution, t);
      velocity = velocityAt(spin.solution, t);
      if (spin !== this.kicking) {
        this.kicking = spin;
        this.visualTick = 0;
      }
      while (this.visualTick < spin.ticks.length && spin.ticks[this.visualTick].t <= t) {
        const tick = spin.ticks[this.visualTick++];
        if (!motion.trio) this.flapper.kick(tick.direction, tick.speed);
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
    this.draw(position, velocity, underWay, this.threeAt(audible));
  }

  /** The drum at `position` (the motion's: `motion.shown` draws a leaving landing, F24), moving at `velocity`. */
  draw(position: number, velocity: number, underWay = false, three: TrioPose | null = null): void {
    const shown = this.motion.shown(position, DRUM_LOOK.reach);
    this.placeCards(shown.cards, shown.position, shown.leaving && { id: shown.leaving.id, hidden: underWay }, three);
    this.flapperEl.style.rotate = `${this.flapper.angle}deg`;
    const pixelsPerFrame = (Math.abs(velocity) * this.cardWidth) / 60;
    const isBlurred = !this.reducedMotion && (three?.open ?? 0) < 0.5 && pixelsPerFrame >= MOTION_BLUR_MIN_PIXELS_PER_FRAME;
    const deviation = isBlurred ? Math.round(pixelsPerFrame * MOTION_BLUR_STRENGTH) : 0;
    if (deviation !== this.currentBlur) {
      this.currentBlur = deviation;
      this.blurNode.setAttribute('stdDeviation', `${deviation} 0`);
      this.viewport.style.filter = deviation > 0 ? 'url(#motion-blur)' : '';
    }
  }
}
