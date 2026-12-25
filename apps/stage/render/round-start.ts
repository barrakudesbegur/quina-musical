// Round start: "Quina N" while the presenters announce its prizes (none on the projector for now, D311; the Quina del
// Desgraciat: its name and the hands-up nino bouncing in beside it, the "everyone stand up" cue; the round the card is
// turned over for: «Gireu el cartró!», a card turning over and the heading printed on the side to play, ANIMATIONS.md
// `card-turn`). The round's sponsors slap on round the name as their stickers (the user, 18 Dec 2026: "on the projector
// during the round intros we should show the sponsors of those rounds"; packages/ui/plan.ts roundSponsors), spread as a
// Quina's Celebration spreads them (packages/ui sticker-collage-dom.ts, ANIMATIONS.md `scene-enter` (the round's
// intro)); while they show the name sits in the screen's middle, else centred under the drum's band. They go as the
// Shuffle starts, and the name comes back under the band as its ring of covers locks into the drum. The Shuffle itself
// (ANIMATIONS.md `shuffle`) is render/vortex.ts's, over the whole screen.
import { CA } from '../../../packages/ui/i18n/ca.ts';
import { cardTurnElement } from '../../../packages/ui/components/card-turn.ts';
import { STAGE } from '../config.ts';
import { shufflePhaseAt, type ShufflePhase } from '../model/shuffle.ts';
import { STAGE_TEXT } from '../strings.ts';
import type { RoundStartView } from '../view.ts';
import { fontsFor, h, setData, setHidden, setText, setVar } from './dom.ts';
import { RoundTitle, pickSticker, stickerImage } from './parts.ts';
import { COLLAGE_LEAVE_MS, StickerCollageDom, type CollagePlace } from '../../../packages/ui/components/sticker-collage-dom.ts';
import { boxObstacle, type Box, type CollageObstacle } from '../../../packages/ui/components/sticker-collage.ts';
import '../../../packages/ui/components/sticker.css';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';
import { hit, HIT_ATTACK } from '../model/moves.ts';
import { msToBar, type MusicSteps } from '../model/music-steps.ts';
import { STICKER_BEATS, stickerBeats } from '../model/sticker-beats.ts';

/** The scene was away if its last frame was this long ago. */
const STALE_TICK_MS = 500;

export class RoundStartScene implements SceneRenderer<RoundStartView> {
  readonly root = sceneRoot('roundStart');
  private readonly intro: HTMLElement;
  private readonly title = new RoundTitle('h1', 'round-start__title');
  private readonly special: HTMLElement;
  /** The Desgraciat round's hands-up nino, beside its name (null while the stage has no sticker for it). */
  private readonly standUp: HTMLImageElement | null;
  /** «Gireu el cartró!», on the round that plays the card's other side (body.turn), until its Shuffle starts. */
  private readonly turn: HTMLElement;
  private readonly turnCard = cardTurnElement('round-start__card');
  private readonly turnTo: HTMLElement;
  private readonly caption: HTMLElement;
  /** The round's sponsors as stickers round its name (hidden with none, and from the Shuffle on). */
  private readonly collage = new StickerCollageDom('projector', STAGE_TEXT.roundSponsors, 'round-start__collage');
  /** The sponsors drawn (the round and their names: a new set spreads again), and the box width they were spread over. */
  private sponsorsKey: string | null = null;
  private spreadWidth = 0;
  /** When the collage's page last turned (the scene's clock). */
  private pageAtMs: number | null = null;
  private body: RoundStartView | null = null;
  private phase: ShufflePhase | null = null;
  private readonly env: SceneEnv;
  private lastTickMs = Number.NEGATIVE_INFINITY;
  /** When the scene came on, or its round changed. */
  private sinceMs = 0;
  /** `sticker-beats`: when each sticker of the page lands (show clock), by its order, on which grid of the music; and
   * when the name answers the last one. Null until the page is drawn and its music heard. */
  private beats: { on: readonly HTMLElement[]; at: number[]; grid: number; answerMs: number } | null = null;

  constructor(env: SceneEnv) {
    this.env = env;
    this.special = h('p', { class: 'round-start__rule', hidden: true }, STAGE_TEXT.specialRule);
    this.standUp = stickerImage(STAGE.stickers.standUp, 'round-start__sticker');
    if (this.standUp) this.standUp.hidden = true;
    this.turnTo = h('p', 'round-start__turn-to');
    this.turn = h('div', { class: 'round-start__turn', hidden: true }, this.turnCard.root, h('div', 'round-start__turn-words', h('p', 'game-text round-start__turn-title', CA.turnCard), this.turnTo));
    // The special round's rule sits beside its name, not on a line of its own.
    this.intro = h('div', 'round-start__intro', h('div', 'round-start__head', this.title.root, this.standUp, this.special), this.turn);
    this.caption = h('p', { class: 'shuffle__caption', hidden: true }, STAGE_TEXT.shuffling);
    this.root.append(this.collage.root, this.intro, this.caption);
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
    this.showSponsors();
    setData(this.root, 'round', body.round?.desgraciat ? 'desgraciat' : null);
  }

  /** The turn of the card shows until the Shuffle starts, not from when it is scheduled, so the name doesn't jump just
   * before the covers rise over it. */
  private showTurn(): void {
    const turns = !!this.body?.turn && (this.phase === null || this.phase === 'before');
    setHidden(this.turn, !turns);
    setData(this.root, 'turn', turns ? 'true' : null);
  }

  /**
   * The round's sponsors while the intro has the screen (before the Shuffle starts): the name moves to the
   * screen's middle (`data-sponsors`) and the stickers spread round it, once the fonts are in (so they measure the name as
   * drawn); the same round and sponsors keep their collage. From the Shuffle on they are gone.
   */
  private showSponsors(): void {
    const sponsors = this.body?.sponsors ?? [];
    const on = sponsors.length > 0 && (this.phase === null || this.phase === 'before');
    const { few } = STAGE.introCollage;
    setData(this.root, 'sponsors', on ? (sponsors.length <= few.upTo ? 'few' : 'spread') : null);
    setVar(this.root, '--intro-few-band', `${few.band}px`);
    setHidden(this.collage.root, !on);
    const key = on ? `${this.body?.round?.number ?? 0}:${sponsors.map((s) => `${s.label}|${s.logo ?? ''}`).join(',')}` : null;
    if (key === this.sponsorsKey) return;
    // Another round's name in the same scene comes on now.
    if (this.sponsorsKey !== null) this.sinceMs = this.lastTickMs;
    this.sponsorsKey = key;
    this.spread();
  }

  /** Spread the stickers (again) over the box as it is now. */
  private spread(): void {
    const key = this.sponsorsKey;
    const sponsors = this.body?.sponsors ?? [];
    this.pageAtMs = null;
    this.collage.clear();
    if (key === null || !sponsors.length) return;
    const seed = `intro:${this.body?.round?.number ?? 0}`;
    void fontsFor(this.title.root).then(() => {
      if (this.sponsorsKey !== key) return;
      void this.collage.show(
        sponsors.map((s) => ({ name: s.label, logo: s.logo })),
        seed,
        () => (this.sponsorsKey === key ? this.collagePlace() : null),
      );
    });
  }

  /**
   * The screen's size changed (stage.ts layout): an intro on screen spreads its stickers again over the new box (F7), the
   * same seed's layout for that shape.
   */
  relayout(boxWidth: number): void {
    if (this.sponsorsKey === null || this.root.hidden || boxWidth === this.spreadWidth) return;
    this.spread();
  }

  /**
   * Where the stickers may go, in the box's px, from the layout (offsets, which `scene-enter`'s rise doesn't change): the
   * whole screen in from its edges, off the name, the Desgraciat's nino, the Especial's rule and the turning card with
   * its words; a few (`introCollage.few`) in a band under the name instead, centred. Null while the scene isn't laid out.
   */
  private collagePlace(): CollagePlace | null {
    const width = this.root.offsetWidth;
    const height = this.root.offsetHeight;
    if (!width || !height) return null;
    const { top, inset, margin: m, fill, ceiling, few } = STAGE.introCollage;
    const pieces = [this.title.root.firstElementChild, this.standUp, this.special, this.turnCard.root, this.turn.querySelector<HTMLElement>('.round-start__turn-words')];
    const obstacles: CollageObstacle[] = [];
    let below: number = top;
    for (const piece of pieces) {
      const box = piece instanceof HTMLElement ? boxIn(piece, this.root) : null;
      if (!box) continue;
      obstacles.push(boxObstacle({ x: box.x - m, y: box.y - m, width: box.width + 2 * m, height: box.height + 2 * m }));
      below = Math.max(below, box.y + box.height + m);
    }
    this.spreadWidth = width;
    const count = this.body?.sponsors.length ?? 0;
    const sizes = { fill, ceiling };
    if (count <= few.upTo) {
      const bandWidth = Math.min(width - 2 * inset, count * few.widthEach);
      return { region: { x: (width - bandWidth) / 2, y: below, width: bandWidth, height: Math.min(few.band, height - inset - below) }, obstacles, sizes: { ...sizes, fill: few.fill } };
    }
    return { region: { x: inset, y: top, width: width - 2 * inset, height: height - top - inset }, obstacles, sizes };
  }

  tick(nowMs: number): void {
    if (nowMs - this.lastTickMs > STALE_TICK_MS) this.sinceMs = nowMs;
    this.lastTickMs = nowMs;
    const shuffle = this.body?.shuffle ?? null;
    const phase = shuffle ? shufflePhaseAt(shuffle, nowMs) : null;
    if (phase !== this.phase) {
      this.phase = phase;
      setData(this.root, 'phase', phase);
      setHidden(this.caption, phase !== 'swirl');
      setHidden(this.intro, phase === 'swirl');
      this.showTurn();
      this.showSponsors();
    }
    const music = this.env.music(nowMs);
    this.landStickers(music, nowMs);
    this.answer(music, nowMs);
    this.turnPage(music, nowMs);
  }

  /** `sticker-beats`: the page's stickers land on the beats of the intro's music, each still to come again on the new
   * one's when it changes under them (the Welcome's giving way). With no music they come on as a Celebration's. */
  private landStickers(music: MusicSteps | null, nowMs: number): void {
    const on = this.collage.stickersOn;
    if (!music || !on.length || this.collage.root.hidden) return;
    const was = this.beats?.on === on ? this.beats : null;
    if (was && (was.grid === music.grid || music.gain < 1)) return;
    // The music is heard once the first page has come on by itself (its track was still loading): it stays as it is, and
    // the music takes over from the next.
    if (!this.beats && nowMs - this.sinceMs > STICKER_BEATS.ownMs) {
      this.beats = { on, at: on.map(() => nowMs), grid: music.grid, answerMs: nowMs + msToBar(music, music.stepMs) };
      return;
    }
    // Those down, or nearly, stay as they are.
    const kept = was ? was.at.filter((at) => at - nowMs < STICKER_BEATS.underWayMs) : [];
    if (was && kept.length === on.length) {
      was.grid = music.grid;
      return;
    }
    const from = Math.max(this.sinceMs + STICKER_BEATS.nameUpMs, kept.length ? kept.at(-1)! + music.stepMs / 2 : 0);
    const at = [...kept, ...stickerBeats(on.length - kept.length, from, nowMs, music)];
    this.collage.land(at.map((ms) => ms - nowMs));
    const last = at.at(-1)!;
    this.beats = { on, at, grid: music.grid, answerMs: nowMs + msToBar(music, last - nowMs + music.stepMs / 2) };
    this.pageAtMs = last;
  }

  /** Then the name answers, on the next bar's first beat, and on every phrase's from there. */
  private answer(music: MusicSteps | null, nowMs: number): void {
    const name = this.title.root.firstElementChild;
    if (!(name instanceof HTMLElement)) return;
    let swell = 0;
    if (music && this.beats && !this.collage.root.hidden && nowMs >= this.beats.answerMs - HIT_ATTACK * music.stepMs) {
      const since = Math.min((nowMs - this.beats.answerMs) / music.stepMs, music.at + HIT_ATTACK >= 4 * music.perBar ? music.at - 4 * music.perBar : music.at);
      if (since < 1 - HIT_ATTACK) swell = hit(since) * music.gain;
    }
    const scale = swell > 0.001 ? String(1 + STAGE.introCollage.answer * swell) : '';
    if (name.style.scale !== scale) name.style.scale = scale;
  }

  /** More stickers than fit at the floor make pages: the next every `introCollage.pageMs`, on a bar of the music. */
  private turnPage(music: MusicSteps | null, nowMs: number): void {
    if (this.collage.pageCount < 2 || this.collage.root.hidden) return;
    if (this.pageAtMs === null || nowMs < this.pageAtMs - STAGE.introCollage.pageMs) this.pageAtMs = nowMs;
    const left = this.pageAtMs + STAGE.introCollage.pageMs - nowMs;
    // Gone as the bar comes.
    if ((music ? msToBar(music, Math.max(0, left)) : left) > COLLAGE_LEAVE_MS || left > COLLAGE_LEAVE_MS) return;
    this.pageAtMs = nowMs + COLLAGE_LEAVE_MS;
    this.collage.turn({ still: this.env.reducedMotion() });
  }
}

/** `el`'s layout box in `root`'s px (offsets: no transform counts), or null when it isn't drawn (hidden, or no box). */
function boxIn(el: HTMLElement, root: HTMLElement): Box | null {
  if (!el.offsetWidth || !el.offsetHeight) return null;
  let x = 0;
  let y = 0;
  for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent as HTMLElement | null) {
    x += node.offsetLeft;
    y += node.offsetTop;
    if (node.offsetParent === null) return null;
  }
  return { x, y, width: el.offsetWidth, height: el.offsetHeight };
}
