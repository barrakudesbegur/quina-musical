// The Interval (the Break, "Descans", D149), as board Projector-Descans-D342 draws it with the price about 50 % larger
// (D359): the night's timeline at the top (model/break-timeline.ts: a ball per round, a gold pill round the played ones,
// the coming ball white), the countdown ring with no frame (a guide only: rounds start by hand) and beside it the coming
// round's card price with «CARTRÓ» under it as big as the number (D61, D342), and the sponsors' two-row sticker wall
// along the bottom (D339, D342). No title, no round name (the timeline says it), no ninos (D333, D339); no winning card
// numbers, no QR and none of the next round's prizes.
import { clockParts, type ClockParts } from '../../../packages/rules/time.ts';
import { STAGE } from '../config.ts';
import type { AnimDetail } from '../model/moments.ts';
import { timelineLayout, type BreakTimeline, type TimelineBall } from '../model/break-timeline.ts';
import { ringLeft, roughCountdown, sameCountdown, type RoughCountdown } from '../model/timing.ts';
import { priceLabel, STAGE_TEXT } from '../strings.ts';
import type { IntervalView } from '../view.ts';
import { h, playAnim, setData, setHidden, setText } from './dom.ts';
import { sadIcon, starIcon } from './parts.ts';
import { LINE_ICONS } from '../../../packages/ui/icons/line.ts';
import { RingElement } from '../../../packages/ui/components/ring-dom.ts';
import { StickerWallDom } from '../../../packages/ui/components/sticker-wall-dom.ts';
import { wallSeed } from '../../../packages/ui/components/sticker-wall.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';

/** What the ring's face says: the rough minutes (the last one «1», F31), «Ara» once the time is up (F31), or the clock
 * time when it's far off, its am/pm as the unit so Londrina's capitals leave it lowercase (D114). */
function ringFace(at: RoughCountdown, clock: (ms: number) => ClockParts | null): { value: string; unit: string } {
  if (at.kind === 'minutes') return { value: String(at.minutes), unit: STAGE_TEXT.minutesUnit };
  if (at.kind === 'now') return { value: STAGE_TEXT.ringNow, unit: '' };
  const parts = clock(at.atMs);
  return parts ? { value: parts.time, unit: parts.period } : { value: '—', unit: '' };
}

/** The countdown in words: the timer's accessible name ("Tornem d'aquí a uns 2 minuts"). */
function countdownWords(at: RoughCountdown, clock: (ms: number) => ClockParts | null): string {
  if (at.kind === 'now') return STAGE_TEXT.countdown.now('back');
  if (at.kind === 'minutes') return STAGE_TEXT.countdown.minutes('back', at.minutes);
  const parts = clock(at.atMs);
  return STAGE_TEXT.countdown.at('back', parts ? `${parts.time} ${parts.period}` : '—');
}

/** The Break's countdown: the generic Ring (E1), bare (no frame, D333), in cyan, emptying linearly towards the guide
 * end, the rough minutes inside; the section round it is the timer, named in words. */
class CountdownRing {
  private readonly ring = new RingElement('cyan', 'interval__ring');
  readonly root: HTMLElement;
  private last: RoughCountdown | null = null;

  constructor() {
    this.ring.root.setAttribute('aria-hidden', 'true');
    this.root = h('section', { class: 'interval__countdown', attrs: { role: 'timer' } }, this.ring.root);
  }

  update(at: RoughCountdown | null, left: number | null, clock: (ms: number) => ClockParts | null): void {
    setHidden(this.root, at === null);
    if (left !== null) this.ring.setProgress(left);
    if (!at || sameCountdown(at, this.last)) return;
    this.last = at;
    const face = ringFace(at, clock);
    this.ring.setValue(face.value, face.unit);
    // `interval-now` (F31): «Ara» breathes while the Break's time is up; minutes again if its end moves later.
    setData(this.ring.root, 'now', at.kind === 'now' ? '' : null);
    this.root.setAttribute('aria-label', countdownWords(at, clock));
  }

  /** `interval-rotate`: the number ticks when it changes. */
  tickAnim(): void {
    playAnim(this.ring.face, 'interval-rotate');
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let maskCount = 0;

/** The played Desgraciat's ball, inverted (D339, D342): an ink disc tight round its sad face, the face cut out of it so
 * the pill's gold shows through. */
function sadInverted(): SVGSVGElement {
  const id = `interval-sad-${++maskCount}`;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'interval__inverted');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const mask = document.createElementNS(SVG_NS, 'mask');
  mask.id = id;
  const all = document.createElementNS(SVG_NS, 'rect');
  all.setAttribute('width', '24');
  all.setAttribute('height', '24');
  all.setAttribute('fill', '#fff');
  const face = document.createElementNS(SVG_NS, 'path');
  face.setAttribute('class', 'interval__inverted-face');
  face.setAttribute('d', LINE_ICONS['sad-face'].join(''));
  face.setAttribute('transform', 'translate(12 12.4) scale(.66) translate(-12 -12)');
  mask.append(all, face);
  const disc = document.createElementNS(SVG_NS, 'circle');
  disc.setAttribute('class', 'interval__inverted-disc');
  disc.setAttribute('cx', '12');
  disc.setAttribute('cy', '12');
  disc.setAttribute('r', '9.2');
  disc.setAttribute('mask', `url(#${id})`);
  svg.append(mask, disc);
  return svg;
}

function ballFace(ball: TimelineBall): Node {
  if (ball.kind === 'special') return starIcon('interval__icon');
  if (ball.kind === 'desgraciat') return ball.state === 'done' ? sadInverted() : sadIcon('interval__icon');
  return document.createTextNode(String(ball.quina));
}

/** The night's timeline (D308, D333, D339, D342): the balls in a list, the pill and the gaps' thin lines behind them. */
class NightTimeline {
  readonly root: HTMLElement;
  private readonly track: HTMLElement;
  private readonly balls: HTMLOListElement;
  private key = '';

  constructor() {
    this.track = h('div', { class: 'interval__track', attrs: { 'aria-hidden': 'true' } });
    this.balls = h('ol', { class: 'interval__balls', attrs: { 'aria-label': STAGE_TEXT.nightTimeline } });
    this.root = h('div', { class: 'interval__timeline', hidden: true }, this.track, this.balls);
  }

  /** The night's timeline, centred in a box `boxWidth` px wide (the whole screen's, F7). */
  set(timeline: BreakTimeline | null, boxWidth: number): void {
    setHidden(this.root, timeline === null);
    const key = timeline ? `${boxWidth}:${JSON.stringify(timeline)}` : '';
    if (!timeline || key === this.key) return;
    this.key = key;
    const sizes = STAGE.break.timeline;
    const layout = timelineLayout(timeline, sizes);
    this.root.style.setProperty('--timeline-w', `${layout.width}px`);
    // A night with more rounds than fit the screen shrinks to fit (this year's 12 fit at full size, even at 4:3).
    this.root.style.setProperty('--timeline-fit', String(Math.min(1, boxWidth / layout.width)));
    const at = (left: number, width?: number) => `left:${left}px${width === undefined ? '' : `;width:${width}px`}`;
    this.track.replaceChildren(
      ...layout.lines.map((l) => h('span', { class: 'interval__line', attrs: { style: at(l.left, l.width) } })),
      ...(layout.pill ? [h('span', { class: 'interval__pill', attrs: { style: at(layout.pill.left, layout.pill.width) } })] : []),
    );
    this.balls.replaceChildren(
      ...timeline.balls.map((b, i) =>
        h(
          'li',
          {
            class: 'interval__ball',
            data: { state: b.state, kind: b.kind },
            attrs: { style: at(layout.x[i]), 'aria-label': b.label, ...(b.state === 'next' ? { 'aria-current': 'step' } : {}) },
          },
          ballFace(b),
        ),
      ),
    );
  }
}

export class IntervalScene implements SceneRenderer<IntervalView> {
  readonly root = sceneRoot('interval');
  private readonly timeline = new NightTimeline();
  private readonly ring = new CountdownRing();
  /** The coming round's card price (D61), the gold number and «CARTRÓ» under it, as big as each other (D342, D359). */
  private readonly price: HTMLElement;
  private readonly priceValue: HTMLElement;
  /** The sponsors' two-row sticker wall (D339, D342): bricks, shuffled for each round (`wallSeed`), panning edge to edge. */
  private readonly wall = new StickerWallDom(
    { rows: 2, height: STAGE.break.wall.height, gap: STAGE.break.wall.gap, pxPerSec: STAGE.sponsorStrip.pxPerSec, pageMs: STAGE.sponsorStrip.pageMs },
    STAGE_TEXT.sponsorsLabel,
    'interval__wall',
  );
  private body: IntervalView | null = null;
  private readonly env: SceneEnv;

  constructor(env: SceneEnv) {
    this.env = env;
    this.root.dataset.testid = 'interval';
    const sizes = STAGE.break;
    this.root.style.setProperty('--timeline-top', `${sizes.timeline.top}px`);
    this.root.style.setProperty('--timeline-h', `${sizes.timeline.height}px`);
    this.root.style.setProperty('--wall-top', `${sizes.wall.top}px`);
    this.priceValue = h('span', 'interval__price-value');
    this.price = h('p', { class: 'interval__price', hidden: true, data: { testid: 'interval-price' } }, this.priceValue, h('span', 'interval__price-word', STAGE_TEXT.cardWord));
    this.root.append(this.timeline.root, h('div', 'interval__main', this.ring.root, this.price), this.wall.root);
  }

  render(body: IntervalView): void {
    this.body = body;
    this.timeline.set(body.timeline, this.env.box().width);
    setHidden(this.price, body.price === null);
    if (body.price) {
      const price = priceLabel(body.price.cents) ?? '';
      setText(this.priceValue, price);
      this.price.setAttribute('aria-label', STAGE_TEXT.priceFor(price));
    }
    this.wall.set(
      body.sponsors.map((s) => ({ name: s.label, logo: s.logo })),
      wallSeed(body.nextRound.number),
    );
  }

  tick(nowMs: number): void {
    const body = this.body;
    if (!body) return;
    const at = roughCountdown(body.guideEndMs, nowMs, STAGE.countdown);
    this.ring.update(at, ringLeft(body.sinceMs, body.guideEndMs, nowMs), clockParts);
    this.wall.tick(nowMs);
  }

  onAnim(detail: AnimDetail): void {
    if (detail.name === 'interval-rotate') this.ring.tickAnim();
  }
}
