// The Check, paced by the presenters: a compact plate "CARTRÓ #57" and the card-type badge (a mini card in the type's
// colour and its name) over the card's covers, which float on the night background with their titles. The type is
// the first step: its badge gets ✓ (a card of the wrong type has nothing to reveal: its ✗ comes with the result). For
// a Line, the other rows dim. Each revealed song's cover gets a ring while its snippet plays, then its mark (✓ or ✗);
// a step back lifts the last mark off, and the snippet before it replays under its equaliser. Under review the
// slate-blue «Revisió manual» plaque slides down over the top of the card, and the marks stay as the room saw them.
// From the presenters' cue the result shows: a valid card's gold plaque; a failed card's huge red ✗ over red light
// beams with the dizzy squashed nino (D332), and no text (the failed song keeps its ✗ in the row). A card of the wrong
// type shows a big card in its colour under the ✗. A Check discarded from its review fades out with the plate.
// The Desgraciat round's Check is the console's only (D383): it never comes here.
// Everything is read from the timestamps (`checkReveal`, `typeReveal`) and the pure rules in model/check.ts.
// Hooks on the Check's root (`data-testid="check"`): `data-revealed` (how many songs are revealed), `data-cue`
// (`pass` or `fail` once the cue has played), `data-reviewing` (under review), `data-discarded`.
import { CHECK_SUSPENSE_MS } from '@quina/protocol';
import { pulseCheckBadge } from '../../../packages/ui/motion/check-heartbeat.ts';
import { STAGE } from '../config.ts';
import {
  checkReveal,
  firstMiss,
  gridKey,
  isFailed,
  plaqueSpot,
  stepMark,
  typeReveal,
  type CheckCell,
  type CheckVerdict,
  type CheckView,
  type StepState,
  type TypeState,
} from '../model/check.ts';
import type { AnimDetail } from '../model/moments.ts';
import { checkResultDetail, checkResultTitle, STAGE_TEXT } from '../strings.ts';
import type { CheckSceneView } from '../view.ts';
import { CellParts, iconElement, type CellLook } from '../../../packages/ui/components/card-cell.ts';
import { cellLook } from '../../../packages/ui/components/card-looks.ts';
import { CoverArt, h, playAnim, setData, setHidden, setText, setVar } from './dom.ts';
import { MiniCard, pickSticker, stickerImage } from './parts.ts';
import '../../../packages/ui/components/sticker.css';
import '../../../packages/ui/components/particles.css';
import { sceneRoot, type SceneRenderer } from './scene.ts';

interface CellNodes {
  root: HTMLElement;
  art: HTMLElement;
  /** The design system's cell parts (the ring, the centred badge: CardGrid's looks, D2); the badge is the mark. */
  parts: CellParts;
  cell: CheckCell;
  /** The mark it shows ('ok', 'bad'). */
  shownMark: string | null;
  /** The mark a step back just took off, for its lift-off. */
  liftedMark: string | null;
  stopPulse?: () => void;
}

/** A step's look from CardGrid's looks table (D2): its mark as the room sees it (✓ green, ✗ red and grey, centred:
 * #75), the playing song's running ring and play disc (#74, #76); a song replaying after a step back keeps its mark
 * under the running ring. */
function stepLook(state: StepState, mark: 'ok' | 'bad' | null, replay: boolean, suspense = false): CellLook {
  const look: CellLook = state === 'playing' ? cellLook('playing', { suspense }) : mark ? cellLook(mark === 'ok' ? 'landed' : 'missed') : cellLook('pending');
  return replay ? { ...look, ring: 'orange', ringStyle: 'running' } : look;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The review plaque's magnifier (ink outline under a paper lens, as on the board). */
function magnifier(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'check-review__icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [layer, tag, attrs] of [
    ['lens', 'circle', { cx: '10.5', cy: '10.5', r: '6' }],
    ['handle', 'path', { d: 'M15 15l5.5 5.5' }],
    ['shine', 'circle', { cx: '10.5', cy: '10.5', r: '6' }],
    ['grip', 'path', { d: 'M15 15l5.5 5.5' }],
  ] as const) {
    const el = document.createElementNS(SVG_NS, tag);
    el.setAttribute('class', `check-review__icon-${layer}`);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}

/** The failed Check's big ✗: one stroked cross drawn in layers (drop, ink, dark red, red, gloss); colours from stage.css. */
function bigCross(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'check-result__cross');
  svg.setAttribute('viewBox', '0 0 200 200');
  svg.setAttribute('aria-hidden', 'true');
  const cross = 'M46 46L154 154M154 46L46 154';
  for (const [layer, d] of [['drop', cross], ['ink', cross], ['edge', cross], ['face', cross], ['gloss', 'M52 49L74 71M148 49L134 63']] as const) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', `check-result__cross-${layer}`);
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export class CheckScene implements SceneRenderer<CheckSceneView> {
  readonly root = sceneRoot('check');
  private readonly panel: HTMLElement;
  private readonly plate: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly type: HTMLElement;
  private readonly typeCard = new MiniCard('check__type-card');
  private readonly typeName: HTMLElement;
  private readonly typeMark: HTMLElement;
  private readonly grid: HTMLElement;
  /** «Revisió manual»: the plaque over the top of the card while the Check is under review. */
  private readonly review: HTMLElement;
  private readonly result: HTMLElement;
  private readonly resultTitle: HTMLElement;
  /** A card of the wrong type: a big card in its colour, under the ✗. */
  private readonly bigCard = new MiniCard('check-result__card');
  /** The nino beside a failed Check's ✗; null while the stage has no sticker for it (STAGE.stickers). */
  private readonly sticker: HTMLImageElement | null;
  private check: CheckView | null = null;
  /** Cell nodes by step index. */
  private byStep = new Map<number, CellNodes>();
  /** What each step index shows now (its state and the result it was drawn with). */
  private shown: string[] = [];
  private typeShown: TypeState | null = null;
  private resultShown: CheckVerdict | null = null;
  /** `gridKey` of the drawn grid. */
  private gridShown = '';

  constructor() {
    this.heading = h('h1', 'check__heading');
    this.plate = h('div', { class: 'plate check__plate', data: { color: 'orange' } }, this.heading);
    // The failed Check's shake plays once: a scene shown again would otherwise restart it.
    this.plate.addEventListener('animationend', (e) => {
      if (e.target === this.plate) setData(this.plate, 'anim', null);
    });
    this.typeName = h('p', 'check__type-name');
    this.typeMark = h('span', { class: 'check__type-mark', hidden: true, attrs: { 'aria-hidden': 'true' } });
    this.type = h('div', { class: 'check__type', data: { state: 'pending' } }, this.typeCard.root, this.typeName, this.typeMark);
    this.grid = h('div', 'card-grid');
    this.resultTitle = h('p', 'check-result__title');
    this.sticker = stickerImage(STAGE.stickers.checkFailed, 'check-result__sticker');
    if (this.sticker) this.sticker.hidden = true;
    this.result = h(
      'div',
      { class: 'check-result', hidden: true, attrs: { role: 'status', 'aria-live': 'assertive' } },
      this.bigCard.root,
      bigCross(),
      this.sticker,
      this.resultTitle,
    );
    this.review = h('div', { class: 'check-review', attrs: { role: 'status' } }, magnifier(), h('p', 'check-review__title', STAGE_TEXT.checkReview));
    const beams = h('div', { class: 'check__beams', attrs: { 'aria-hidden': 'true' } }, h('div', { class: 'ds-rays check__rays', data: { color: 'red' } }), h('div', 'check__glow'));
    const scrim = h('div', { class: 'check__scrim', attrs: { 'aria-hidden': 'true' } });
    this.panel = h('div', { class: 'check', data: { testid: 'check' } }, h('header', 'check__head', this.plate, this.type), h('div', 'check__card', beams, this.grid, this.review, this.result), scrim);
    this.root.append(this.panel);
  }

  render(body: CheckSceneView): void {
    const check = body.check;
    const sameCheck = check.key === this.check?.key;
    const grid = gridKey(check.cells);
    this.check = check;
    this.setHooks(check);
    if (sameCheck) {
      // The same Check: a song revealed without the catalog, or the catalog arrived since: redraw the grid (no
      // entrance replayed). The type badge may have learnt its mark (a wrong type's, at the cue).
      if (grid !== this.gridShown) this.layOut(check, grid);
      setData(this.panel, 'wrongType', check.cardType?.ok === false ? 'true' : null);
      return;
    }
    setText(this.heading, STAGE_TEXT.checkPlate(check.cardId));
    this.setType(check);
    setData(this.panel, 'kind', check.kind);
    setData(this.panel, 'verdict', null);
    setData(this.panel, 'result', 'pending');
    setData(this.panel, 'wrongType', check.cardType?.ok === false ? 'true' : null);
    setData(this.plate, 'anim', null);
    setData(this.review, 'anim', null);
    setHidden(this.result, true);
    this.layOut(check, grid);
  }

  /** The hooks on the Check's root: how many songs are revealed, the cue, a review, a discard. */
  private setHooks(check: CheckView): void {
    setData(this.panel, 'revealed', String(check.steps.length));
    setData(this.panel, 'cue', check.verdict === null ? null : isFailed(check.verdict) ? 'fail' : 'pass');
    setData(this.panel, 'reviewing', check.reviewing ? 'true' : null);
    setData(this.panel, 'discarded', check.discarded ? 'true' : null);
  }

  /** The type badge: hidden for an unknown card; its mark comes in `tick`. */
  private setType(check: CheckView): void {
    const t = check.cardType;
    setHidden(this.type, t === null);
    this.typeShown = null;
    setData(this.type, 'state', 'pending');
    this.setTypeMark(null);
    if (!t) return;
    this.typeCard.set(t.color, t.special);
    this.bigCard.set(t.color, t.special);
    setText(this.typeName, t.label);
    this.type.setAttribute('aria-label', STAGE_TEXT.checkType(t.label, null));
  }

  /** The grid and the result's spot; the next tick puts every mark and the result back. */
  private layOut(check: CheckView, grid: string): void {
    const spot = plaqueSpot(check);
    setData(this.panel, 'plaque', spot.over);
    setVar(this.panel, '--plaque-at', String(spot.at));
    this.buildGrid(check);
    this.gridShown = grid;
    this.shown = [];
    this.resultShown = null;
  }

  private buildGrid(check: CheckView): void {
    const rows = [...new Set(check.cells.map((c) => c.row))].sort((a, b) => a - b);
    this.byStep = new Map();
    let deal = 0;
    const rowEls = rows.map((row) => {
      const cells = check.cells.filter((c) => c.row === row).sort((a, b) => a.col - b.col);
      const rowEl = h('div', { class: 'card-grid__row', data: { row: String(row) } });
      if (check.row !== null && row !== check.row) rowEl.classList.add('is-dimmed');
      for (const cell of cells) {
        const cover = new CoverArt('card-grid__cover');
        cover.set(cell.songId);
        const art = h('div', 'card-grid__art', cover.root);
        // The marks thick (D283, U225): the outline look, as the console's verdict ✗ (S1).
        const parts = new CellParts(art, { outlineMarks: true });
        parts.badge.classList.add('card-grid__mark');
        const root = h('figure', { class: 'card-grid__cell', data: { state: cell.step === null ? 'idle' : 'pending' } }, art, h('figcaption', 'card-grid__title card-cell__title', cell.title ?? ''));
        parts.set(root, stepLook('pending', null, false));
        root.style.setProperty('--deal-index', String(deal++));
        const nodes: CellNodes = { root, art, parts, cell, shownMark: null, liftedMark: null };
        if (cell.step !== null) this.byStep.set(cell.step, nodes);
        rowEl.append(root);
      }
      return rowEl;
    });
    setData(this.grid, 'rows', String(rows.length));
    this.grid.replaceChildren(...rowEls);
    setHidden(this.grid, rowEls.length === 0);
  }

  tick(nowMs: number): void {
    const check = this.check;
    if (!check) return;
    const type = typeReveal(check, nowMs, STAGE.checkTypeLeadMs);
    if (type !== this.typeShown) {
      this.typeShown = type;
      setData(this.type, 'state', type ?? 'pending');
      this.setTypeMark(type === 'ok' || type === 'wrong' ? type : null);
      if (check.cardType) this.type.setAttribute('aria-label', STAGE_TEXT.checkType(check.cardType.label, type === 'pending' || type === null ? null : type === 'ok'));
    }
    const reveal = checkReveal(check, nowMs, STAGE.checkMarkAt);
    for (const [i, nodes] of this.byStep) {
      // A step past the revealed ones (not revealed yet, or taken off by a step back) waits again.
      const state: StepState = reveal.steps[i] ?? 'pending';
      const replay = reveal.replaying === i;
      const next = check.kind !== 'standing' && i === check.steps.length && !check.reviewing && !reveal.result
        && reveal.playing === null && reveal.steps.every((step) => step === 'landed');
      // A projector learns only about the heartbeat already playing, never the presenter's plan.
      const step = check.steps[i];
      const pulseAt = state === 'playing' && step.durationMs === CHECK_SUSPENSE_MS ? step.atMs : null;
      const key = `${state}:${reveal.result ?? ''}:${replay}:${next}:${pulseAt ?? ''}`;
      if (this.shown[i] !== key) {
        this.shown[i] = key;
        const mark = stepMark(state);
        nodes.liftedMark = mark === null ? nodes.shownMark : null;
        nodes.shownMark = mark;
        setData(nodes.root, 'state', state);
        setData(nodes.root, 'mark', mark);
        setData(nodes.root, 'suspense', pulseAt === null ? null : 'active');
        nodes.parts.set(nodes.root, next ? cellLook('pending', { ahead: 1, nextTag: 'Següent' }) : stepLook(state, mark, replay, pulseAt !== null));
        nodes.stopPulse?.();
        nodes.stopPulse = pulseAt === null ? undefined : pulseCheckBadge(nodes.parts.badge, nowMs - pulseAt);
        nodes.root.setAttribute('aria-label', `${nodes.cell.title ?? ''} ${state === 'landed' ? STAGE_TEXT.markLabel.landed : state === 'missed' ? STAGE_TEXT.markLabel.missed : ''}`.trim());
      }
      setData(nodes.root, 'replay', replay ? 'true' : null);
    }
    const result = reveal.result;
    if (result !== this.resultShown) {
      this.resultShown = result;
      setData(this.panel, 'result', result ?? 'pending');
      this.showResult(check, result);
    }
  }

  /**
   * The type badge's ✓ / ✗: the icon family's check or cross, as the songs' badges (D3). Emptied (null), it forgets its
   * mark too, so the next Check's ✓ goes in again (it kept `data-mark`, and from a page's second Check on the badge
   * showed an empty green dot).
   */
  private setTypeMark(mark: 'ok' | 'wrong' | null): void {
    setHidden(this.typeMark, mark === null);
    if (mark === null) {
      this.typeMark.replaceChildren();
      setData(this.typeMark, 'mark', null);
      return;
    }
    if (this.typeMark.dataset.mark !== mark) this.typeMark.replaceChildren(iconElement(mark === 'ok' ? 'check' : 'close', { outline: true }));
    this.typeMark.dataset.mark = mark;
  }

  /** The verdict: a valid card's plaque, or a failed card's big ✗ with the nino (and no text on screen). */
  private showResult(check: CheckView, result: CheckVerdict | null): void {
    const failed = result !== null && isFailed(result);
    setHidden(this.result, result === null);
    setData(this.panel, 'verdict', result);
    // G2's plate: orange «CARTRÓ #57», slate once the Check failed (§ 11's plate table).
    setData(this.plate, 'color', failed ? 'slate' : 'orange');
    setData(this.result, 'result', result);
    if (this.sticker) setHidden(this.sticker, !failed);
    pickSticker(this.sticker, STAGE.stickers.checkFailed, check.cardId);
    const sticker = failed && this.sticker ? this.sticker : null;
    setData(this.result, 'sticker', sticker ? `nino-${sticker.dataset.pose}` : null);
    setHidden(this.bigCard.root, !(failed && check.cardType?.ok === false));
    setHidden(this.resultTitle, failed);
    const miss = firstMiss(check);
    if (!result) return;
    const title = checkResultTitle(result, check.kind);
    setText(this.resultTitle, title);
    const detail = checkResultDetail(result, miss?.title ?? null);
    this.result.setAttribute('aria-label', detail ? `${title}. ${detail}` : title);
  }

  /** A step back: the mark that was on the cover lifts off (a copy of it, as the cell already waits again). */
  private liftMark(nodes: CellNodes, mark: string): void {
    const ok = mark === 'ok';
    const ghost = h(
      'span',
      { class: 'card-cell__badge card-grid__mark card-grid__mark--lift', data: { mark, color: ok ? 'green' : 'red', style: 'solid', icon: ok ? 'check' : 'close' }, attrs: { 'aria-hidden': 'true' } },
      iconElement(ok ? 'check' : 'close', { outline: true }),
    );
    nodes.art.append(ghost);
    setTimeout(() => ghost.remove(), STAGE.checkUnrevealMs);
  }

  onAnim(detail: AnimDetail): void {
    if (detail.name === 'check-enter') playAnim(this.panel, 'check-enter');
    else if (detail.name === 'check-unreveal') {
      const nodes = this.byStep.get(detail.index);
      if (nodes) {
        playAnim(nodes.root, 'check-unreveal');
        if (nodes.liftedMark) this.liftMark(nodes, nodes.liftedMark);
        nodes.liftedMark = null;
      }
    } else if (detail.name === 'check-review') playAnim(this.review, 'check-review');
    else if (detail.name === 'check-type') playAnim(this.type, 'check-type');
    else if (detail.name === 'check-step' && (detail.state === 'landed' || detail.state === 'missed')) {
      const nodes = this.byStep.get(detail.index);
      if (nodes) playAnim(nodes.root, 'check-step');
    } else if (detail.name === 'check-result') {
      playAnim(this.result, 'check-result');
      if (isFailed(detail.result)) playAnim(this.plate, 'check-result');
    }
  }
}
