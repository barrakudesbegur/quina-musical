// Round start: "Quina N", centred under the drum's band, while the presenters announce its prizes (none on the
// projector for now, D311; the Quina del Desgraciat: its name and the hands-up nino bouncing in beside it, the
// "everyone stand up" cue; the round the card is turned over for: «Gireu el cartró!», a card turning over and the heading
// printed on the side to play, ANIMATIONS.md `card-turn`); then the Shuffle
// (ANIMATIONS.md `shuffle`): every cover appears in a grid, the grid jiggles, the covers fly into the drum
// one by one in a random VISUAL order (never the Queue's: the stage doesn't know it), and the drum settles.
// The phases come from the engine's window on the show clock, so a late join starts mid-Shuffle.
import { CA } from '../../../packages/ui/i18n/ca.ts';
import { cardTurnElement } from '../../../packages/ui/components/card-turn.ts';
import { STAGE } from '../config.ts';
import { coverFlights, shuffleLayout, shufflePhaseAt, shuffleSequence, type Flight, type ShufflePhase } from '../model/shuffle.ts';
import { STAGE_TEXT } from '../strings.ts';
import type { AnimDetail } from '../model/moments.ts';
import type { RoundStartView } from '../view.ts';
import { CoverArt, h, playAnim, setData, setHidden, setText, setVar } from './dom.ts';
import { RoundTitle, pickSticker, stickerImage } from './parts.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';

/** The phases in which the grid covers the screen. */
const GRID_PHASES: ReadonlySet<ShufflePhase> = new Set(['appear', 'jiggle', 'fly']);

export class RoundStartScene implements SceneRenderer<RoundStartView> {
  readonly root = sceneRoot('roundStart');
  private readonly env: SceneEnv;
  private readonly intro: HTMLElement;
  private readonly title = new RoundTitle('h1', 'round-start__title');
  private readonly special: HTMLElement;
  /** The Desgraciat round's hands-up nino, beside its name (null while the stage has no sticker for it). */
  private readonly standUp: HTMLImageElement | null;
  /** «Gireu el cartró!», on the round that plays the card's other side (body.turn), until its Shuffle starts. */
  private readonly turn: HTMLElement;
  private readonly turnCard = cardTurnElement('round-start__card');
  private readonly turnTo: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly caption: HTMLElement;
  private body: RoundStartView | null = null;
  private shuffleKey: string | null = null;
  private tiles: HTMLElement[] = [];
  private flights: Flight[] = [];
  private phase: ShufflePhase | null = null;
  private launched = false;

  constructor(env: SceneEnv) {
    this.env = env;
    this.special = h('p', { class: 'round-start__rule', hidden: true }, STAGE_TEXT.specialRule);
    this.standUp = stickerImage(STAGE.stickers.standUp, 'round-start__sticker');
    if (this.standUp) this.standUp.hidden = true;
    this.turnTo = h('p', 'round-start__turn-to');
    this.turn = h('div', { class: 'round-start__turn', hidden: true }, this.turnCard.root, h('div', 'round-start__turn-words', h('p', 'game-text round-start__turn-title', CA.turnCard), this.turnTo));
    // The special round's rule sits beside its name, not on a line of its own.
    this.intro = h('div', 'round-start__intro', h('div', 'round-start__head', this.title.root, this.standUp, this.special), this.turn);
    this.grid = h('div', { class: 'shuffle', hidden: true, attrs: { 'aria-hidden': 'true' } });
    this.caption = h('p', { class: 'shuffle__caption', hidden: true }, STAGE_TEXT.shuffling);
    this.root.append(this.intro, this.grid, this.caption);
  }

  render(body: RoundStartView): void {
    this.body = body;
    this.title.set(body.round);
    setHidden(this.special, !body.round?.special);
    if (this.standUp) setHidden(this.standUp, !body.round?.desgraciat);
    pickSticker(this.standUp, STAGE.stickers.standUp, body.round?.number ?? 0);
    if (body.turn) {
      this.turnCard.set(body.turn);
      setText(this.turnTo, CA.turnCardTo(body.turn.to));
    }
    this.showTurn();
    setData(this.root, 'round', body.round?.desgraciat ? 'desgraciat' : null);
    const key = body.shuffle?.key ?? null;
    if (key !== this.shuffleKey) {
      this.shuffleKey = key;
      this.buildGrid(body);
    }
  }

  /** The turn of the card shows until the Shuffle's grid appears, not from when it is scheduled, so the name
   * doesn't jump just before the grid covers it. */
  private showTurn(): void {
    const turns = !!this.body?.turn && (this.phase === null || this.phase === 'before');
    setHidden(this.turn, !turns);
    setData(this.root, 'turn', turns ? 'true' : null);
  }

  /** One tile per cover (by song id), with its flight to the drum's centre and its slot in the random order. */
  private buildGrid(body: RoundStartView): void {
    this.launched = false;
    this.phase = null;
    const shuffle = body.shuffle;
    if (!shuffle) {
      this.tiles = [];
      this.flights = [];
      this.grid.replaceChildren();
      return;
    }
    const ids: (number | null)[] = body.tiles.length ? body.tiles : Array.from({ length: STAGE.shuffle.fallbackTiles }, () => null);
    const band = STAGE.drumBand;
    const box = this.env.box();
    const target = { x: box.width / 2, y: band.top + band.height / 2 };
    // The grid fills the screen, `margin` in from its edges (F7); with reduced motion the «Barrejant…» caption shows
    // under it, and the grid leaves it its strip.
    const { margin, captionRoom } = STAGE.shuffle;
    const room = this.env.reducedMotion() ? captionRoom : 0;
    const layout = shuffleLayout(ids.length, { x: margin, y: margin, width: box.width - 2 * margin, height: box.height - 2 * margin - room }, target);
    this.flights = coverFlights(shuffle, shuffleSequence(ids.length, this.env.random), STAGE.shuffle.perCoverMs);
    setVar(this.grid, '--appear-ms', `${Math.round(shuffle.jiggleAtMs - shuffle.startAtMs)}ms`);
    this.tiles = layout.map((t, i) => {
      const cover = new CoverArt('shuffle__cover');
      cover.set(ids[i]);
      const tile = h('div', 'shuffle__tile', h('div', 'shuffle__lift', h('div', 'shuffle__spin', cover.root)));
      tile.style.setProperty('--x', `${t.x}px`);
      tile.style.setProperty('--y', `${t.y}px`);
      tile.style.setProperty('--size', `${t.size}px`);
      tile.style.setProperty('--dx', `${t.dx}px`);
      tile.style.setProperty('--dy', `${t.dy}px`);
      tile.style.setProperty('--turn', `${Math.round((this.env.random() * 2 - 1) * 540)}deg`);
      tile.style.setProperty('--seed', this.env.random().toFixed(3));
      return tile;
    });
    this.grid.replaceChildren(...this.tiles);
  }

  tick(nowMs: number): void {
    const shuffle = this.body?.shuffle ?? null;
    const phase = shuffle ? shufflePhaseAt(shuffle, nowMs) : null;
    if (phase !== this.phase) {
      this.phase = phase;
      setData(this.root, 'phase', phase);
      setData(this.grid, 'phase', phase);
      const gridUp = phase !== null && GRID_PHASES.has(phase);
      setHidden(this.grid, !gridUp);
      setHidden(this.caption, !gridUp);
      setHidden(this.intro, gridUp);
      this.showTurn();
    }
    if (phase === 'fly' && !this.launched) this.launch(nowMs);
  }

  /** Send every tile on its flight, timed from now (a late start begins mid-flight: negative delays). */
  private launch(nowMs: number): void {
    this.launched = true;
    const reduced = this.env.reducedMotion();
    this.tiles.forEach((tile, i) => {
      const f = this.flights[i];
      if (!f) return;
      tile.style.setProperty('--fly-delay', `${Math.round(f.startMs - nowMs)}ms`);
      tile.style.setProperty('--fly-ms', `${reduced ? 0 : f.durationMs}ms`);
    });
    void this.grid.offsetWidth;
    for (const tile of this.tiles) tile.classList.add('is-flying');
  }

  onAnim(detail: AnimDetail): void {
    if (detail.name === 'shuffle' && detail.phase === 'appear') playAnim(this.grid, 'shuffle');
  }
}
