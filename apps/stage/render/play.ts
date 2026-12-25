// In play, as the agreed board (D294, Abans-28nov-Projector-Joc; the Desgraciat's play screen follows it): the drum
// owns the top of the screen (its band, edge to edge), the round's name on its gold plate in the top-left corner over
// the Heat garland, the current song's ink-stroked title and gold artist under the drum, and a row of the three songs
// before it, fading along the row. No QR or URL here. A song is named only from its landing time (`visibleSongs`). In
// the Desgraciat's finale the drum's band is smaller and the row gives way to the finalists' stage (render/finale.ts).
//
// As a Spin starts the title becomes the newest played card (29 Nov, F3; ANIMATIONS.md `spin`, model/songs.ts
// `playLayout`): its words fly down into the row's first tile and its cover flies there from the drum's window (the
// drum's leaving card, render/drum.ts `data-leaving`), the other tiles slide one place on; while the drum turns there is
// no title, and the landed song's slams in at the landing (`landing`). A cancelled Spin plays it backwards. The flights
// are copies in a layer of their own (`.play__ghosts`), moved by the Web Animations API, transform and opacity only.
import { STAGE } from '../config.ts';
import type { GarlandLook } from '../model/garland.ts';
import type { AnimDetail } from '../model/moments.ts';
import { breathPeriodMs, motionAt, spinPending, type MotionPhase } from '../model/motion.ts';
import { layoutKey, playLayout, visibleSongs, type PlayLayout, type StageSong } from '../model/songs.ts';
import { parseCssTime } from '../model/timing.ts';
import { STAGE_TEXT } from '../strings.ts';
import type { PlayView, StageView } from '../view.ts';
import { h, playAnim, setData, setHidden, setText, setVar } from './dom.ts';
import { Garland } from './garland.ts';
import type { BulbPulseCss } from '../../../packages/rules/beat-glide.ts';
import { FinaleStage } from './finale.ts';
import { FitLine } from './text-fit.ts';
import { DanceFollower, drumPose, landingKnock, songDance } from '../model/song-dance.ts';
import { letterWave } from '../model/moves.ts';
import { Letters } from './letters.ts';
import { RoundTitle, SongTile } from './parts.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';

/** A box in the scene's own px (the 1440 × 1080 box's, before it is scaled to the screen). */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A line of the title as it was: the element's box, its words' box and its font size (scene px). */
interface Words {
  el: Box;
  text: Box;
  fontPx: number;
}

/** The drum's card in the window as it was: its box, its cover image and its frame (scene px). */
interface Cover {
  box: Box;
  image: string;
  border: number;
  radius: number;
}

/** Where things were before a change (`measure`): each tile by song, and the title's words and cover. */
interface Before {
  tiles: Map<number, { box: Box; opacity: number }>;
  title: { songId: number; title: Words; artist: Words; cover: Cover | null } | null;
}

const centre = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** The motion's times and easings, from stage.css (`--stage-dur-fly`, …). */
interface Timing {
  flyMs: number;
  fly: string;
  leaveMs: number;
  leave: string;
  enterMs: number;
  enter: string;
  fadeMs: number;
}

/** The end of a flight into the row in which its copies and the tile's own words and cover cross-fade (`flyDown`). */
const LAND = 0.08;

/** How far past the screen's right edge a tile pushed out of the row goes before it is taken away (its drop shadow and
 * frame wholly gone), in scene px. */
const LEAVE_CLEAR_PX = 24;

/** A change met after a gap this long between frames (the scene was away, or it is the first) shows without moving. */
const STALE_TICK_MS = 500;

export class PlayScene implements SceneRenderer<PlayView> {
  readonly root = sceneRoot('play');
  /** G2's plate, gold, as every round name on the projector (the Celebration's too). */
  private readonly round = new RoundTitle('p', 'plate play__round');
  private readonly garland: Garland;
  private readonly now: HTMLElement;
  private readonly title: HTMLElement;
  private readonly artist: HTMLElement;
  /** The title and artist shrink to fit, then wrap, never «…» (D344). */
  private readonly titleFit: FitLine;
  private readonly artistFit: FitLine;
  /** `title-wave`: the title's letters, off their line on the beat. */
  private readonly letters: Letters;
  /** What of the screen dances while the song plays (model/song-dance.ts). */
  private readonly dance = new DanceFollower();
  private readonly suspense: HTMLElement;
  private readonly recent: HTMLElement;
  /** The flying copies (`spin`): above everything in the scene, never hit by the pointer. */
  private readonly ghosts: HTMLElement;
  /** The tiles on their way out of the row: under it, so the tiles sliding into their places pass over them. */
  private readonly outgoing: HTMLElement;
  /** The row's tiles by song: a tile keeps its song (and its cover) as it moves along the row. */
  private readonly tiles = new Map<number, SongTile>();
  private readonly spareTiles: SongTile[] = [];
  private readonly finale: FinaleStage;
  private readonly env: SceneEnv;
  /** The drum's band (test hook `drum`, with the landed song's id). */
  private band!: HTMLElement;
  private songs: StageSong[] = [];
  private body: PlayView | null = null;
  private shown: PlayLayout | null = null;
  private shownKey: string | null = null;
  private lastTickMs = Number.NEGATIVE_INFINITY;
  /** When the scene last came on screen (show clock), and whether it came in with a Spin about to start (`tick`). */
  private enteredAtMs = Number.NEGATIVE_INFINITY;
  private waitForSpin = false;
  /** When the row's entrance after a Line's Celebration or a Check ends (`celebrate-end`: it slides up from under the
   * screen), on the page's clock (performance.now()): a flight into it lands as it arrives. */
  private rowArrivesAt = Number.NEGATIVE_INFINITY;
  private motion: MotionPhase = 'idle';
  private breathMs = 0;
  private finaleOn = false;

  constructor(env: SceneEnv) {
    this.env = env;
    this.garland = new Garland(STAGE.garland);
    this.round.root.dataset.color = 'gold';
    this.title = h('p', 'play__title');
    this.artist = h('p', 'play__artist');
    this.titleFit = new FitLine(this.title);
    this.artistFit = new FitLine(this.artist);
    this.letters = new Letters(this.title);
    // The fonts may load after a title is fitted on a fallback's widths.
    document.fonts.addEventListener('loadingdone', () => this.refit());
    this.now = h('div', { class: 'play__now', attrs: { 'aria-live': 'polite' } }, this.title, this.artist);
    this.suspense = h('p', { class: 'play__suspense', hidden: true, attrs: { 'aria-hidden': 'true' } }, STAGE_TEXT.suspense);
    this.recent = h('ol', 'play__recent');
    this.ghosts = h('div', { class: 'play__ghosts', attrs: { 'aria-hidden': 'true' } });
    this.outgoing = h('div', { class: 'play__ghosts play__ghosts--under', attrs: { 'aria-hidden': 'true' } });
    const band = h('div', { class: 'play__band', data: { testid: 'drum', landedId: '' } }, this.now, this.suspense);
    this.band = band;
    this.finale = new FinaleStage(env);
    this.root.append(this.finale.root, this.garland.root, this.round.root, band, this.outgoing, this.recent, this.ghosts);
  }

  render(body: PlayView, view: StageView): void {
    this.body = body;
    this.songs = view.songs;
    this.round.set(body.round);
    setData(this.root, 'finale', body.finale ? 'on' : null);
    this.finale.render(body.finale);
    // The finale's title has its own largest size.
    if (Boolean(body.finale) !== this.finaleOn) {
      this.finaleOn = Boolean(body.finale);
      this.refit();
    }
  }

  tick(nowMs: number): void {
    const motion = this.body?.motion ?? null;
    // A change seen as it happens moves; one met as the scene comes back (or at the first frame) just shows.
    const live = nowMs - this.lastTickMs < STALE_TICK_MS;
    this.lastTickMs = nowMs;
    if (!live) this.enteredAtMs = nowMs;
    // The screen comes in with a Spin about to start (Següent ends a Line's Celebration, or a failed Check's Hold, and
    // starts one about 100 ms later): no title from its first frame, the current song already the row's newest card;
    // the title never comes in only to leave. Until that motion is over.
    if (!motion) this.waitForSpin = false;
    else if (spinPending(motion, nowMs) && nowMs - this.enteredAtMs < STAGE.celebrateEndMs) this.waitForSpin = true;
    // The landed songs, newest first: the title and the row, or, while the drum turns, the row alone (F3).
    const layout = playLayout(this.songs, motion, nowMs, STAGE.recentSongs, this.waitForSpin);
    const key = layoutKey(layout);
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.show(layout, live, visibleSongs(this.songs, nowMs, 1)[0] ?? null);
    }
    this.setMotion(motionAt(motion, nowMs), nowMs);
    this.finale.tick(nowMs, this.shown?.title && motionAt(motion, nowMs) === 'idle' ? this.shown.title.atMs : null);
    if (!live) this.dance.stop();
    this.move(nowMs);
  }

  /** `landing-knock` on the landing's own bar, for one seen as it comes; then `window-beat`, `title-wave` and `drum-dance`:
   * one at a time, while the song on screen plays and the drum rests; on the finale's stage only its finalists dance
   * (render/finale.ts). */
  private move(nowMs: number): void {
    const music = this.env.music(nowMs);
    const song = this.shown?.title ?? null;
    const motion = this.body?.motion ?? null;
    const danced = song && this.motion === 'idle' && !this.finaleOn && !this.env.still() ? { songId: song.songId, landedAtMs: song.atMs, spinAtMs: motion?.startAtMs ?? null } : null;
    const knocked = danced && song && song.atMs > this.enteredAtMs ? landingKnock(danced, music, nowMs) : null;
    const dance = knocked ?? (danced && music ? songDance(danced, music, nowMs, this.env.heat) : null);
    const now = this.dance.follow(dance, music, nowMs);
    this.env.dance(drumPose(now));
    if (now?.move === 'wave' && song) this.letters.pose((i, n) => letterWave(now.step, i, n, now.perBar), now.gain * STAGE.letters.title.up, STAGE.letters.title.tilt);
    else this.letters.rest();
  }

  /** Draw `layout`, moving from the one shown (`spin`, a cancel, a landing whose Spin wasn't seen) when `live`. */
  private show(layout: PlayLayout, live: boolean, newest: StageSong | null): void {
    const from = this.shown;
    this.shown = layout;
    // The title itself from here: it flies, or another takes its place.
    this.letters.rest();
    const before = live && from ? this.measure(from) : null;
    // The title: the landed song's words, or none while the drum turns (the box keeps the last words, unseen, so the
    // band keeps its height and the Suspense's «?» its place).
    const title = layout.title;
    setData(this.band, 'landedId', title ? String(title.songId) : '');
    if (title) {
      setText(this.title, title.title ?? '');
      setText(this.artist, title.artist ?? '');
      this.titleFit.fit(title.title ?? '');
      this.artistFit.fit(title.artist ?? '');
    }
    setData(this.now, 'gone', title ? null : '');
    setHidden(this.now, title === null && newest === null);
    // The row: a tile per song, in order; a tile whose song left is a spare again (after its way out, `animate`).
    const left: [songId: number, tile: SongTile][] = [];
    const keep = new Set(layout.row.map((s) => s.songId));
    for (const [songId, tile] of this.tiles) {
      if (keep.has(songId)) continue;
      this.tiles.delete(songId);
      left.push([songId, tile]);
    }
    const row = layout.row.map((song) => {
      let tile = this.tiles.get(song.songId);
      if (!tile) {
        tile = this.spareTiles.pop() ?? new SongTile('li');
        this.tiles.set(song.songId, tile);
      }
      tile.set(song);
      return tile.root;
    });
    this.recent.replaceChildren(...row);
    if (before && from) this.animate(before, from, layout, left);
    else for (const [, tile] of left) this.retire(tile);
  }

  /** The row's gap between tiles (scene px): a place along the row is a tile's width and this. */
  private slotGap(): number {
    return parseFloat(getComputedStyle(this.recent).columnGap) || 0;
  }

  /** A tile back with the spares, empty and in no place. */
  private retire(tile: SongTile): void {
    tile.set(null);
    tile.root.remove();
    tile.root.removeAttribute('style');
    if (!this.spareTiles.includes(tile)) this.spareTiles.push(tile);
  }

  // ------------------------------------------------------------------------------------------- the motion (F3)
  /** The scene's px of a rect on screen. */
  private box(rect: DOMRect): Box {
    const own = this.root.getBoundingClientRect();
    const scale = this.root.offsetWidth > 0 ? own.width / this.root.offsetWidth : 1;
    return { x: (rect.left - own.left) / scale, y: (rect.top - own.top) / scale, w: rect.width / scale, h: rect.height / scale };
  }

  /** The words' own box in an element (their glyphs, not the line's full width). */
  private textBox(el: HTMLElement): Box {
    const range = document.createRange();
    range.selectNodeContents(el);
    return this.box(range.getBoundingClientRect());
  }

  /** Where the tiles and the title are now, before `from` changes. */
  private measure(from: PlayLayout): Before {
    const tiles = new Map<number, { box: Box; opacity: number }>();
    for (const song of from.row) {
      const tile = this.tiles.get(song.songId);
      if (!tile || tile.root.hidden) continue;
      tiles.set(song.songId, { box: this.box(tile.root.getBoundingClientRect()), opacity: Number(getComputedStyle(tile.root).opacity) });
    }
    let title: Before['title'] = null;
    if (from.title && !this.now.hidden && this.now.dataset.gone === undefined) {
      // The cover in the drum's window: the drum's leaving card (render/drum.ts `data-leaving`), when it is this song's.
      const card = document.querySelector<HTMLElement>(`.drum-band .card[data-leaving][data-song-id="${from.title.songId}"]`);
      const art = card?.querySelector<HTMLElement>('.art');
      const rect = card?.getBoundingClientRect();
      let cover: Cover | null = null;
      if (card && art && rect && rect.width > 0 && this.inBand(card, rect)) {
        const box = this.box(rect);
        const style = getComputedStyle(card);
        // The card's frame, from its own px (the band's scale) to the scene's.
        const k = box.w / rect.width;
        cover = { box, image: art.style.backgroundImage, border: parseFloat(style.borderTopWidth) * k, radius: parseFloat(style.borderTopLeftRadius) * k };
      }
      title = {
        songId: from.title.songId,
        title: { el: this.box(this.title.getBoundingClientRect()), text: this.textBox(this.title), fontPx: parseFloat(getComputedStyle(this.title).fontSize) },
        artist: { el: this.box(this.artist.getBoundingClientRect()), text: this.textBox(this.artist), fontPx: parseFloat(getComputedStyle(this.artist).fontSize) },
        cover,
      };
    }
    return { tiles, title };
  }

  /**
   * Whether the drum's card is wholly where the band shows it: the band clips the drum (its slot, stage.css), and while
   * the drum slides back down into it after a Line's Celebration or a Check (`celebrate-end`) a card can be above it, out
   * of sight. A cover flies only from where it can be seen, never from over the garland; otherwise the tile's own cover
   * just shows with the tile.
   */
  private inBand(card: HTMLElement, rect: DOMRect): boolean {
    const band = card.closest('.stage__drum-slot') ?? card.closest('.drum-band');
    if (!band) return false;
    const clip = band.getBoundingClientRect();
    return rect.top >= clip.top - 1 && rect.bottom <= clip.bottom + 1 && rect.left >= clip.left - 1 && rect.right <= clip.right + 1;
  }

  private timing(): Timing {
    const style = getComputedStyle(this.root);
    const ease = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    return {
      flyMs: parseCssTime(style.getPropertyValue('--stage-dur-fly'), 650),
      fly: ease('--stage-ease-in-out', 'ease-in-out'),
      leaveMs: parseCssTime(style.getPropertyValue('--stage-dur-tile-leave'), 400),
      leave: ease('--stage-ease-in', 'ease-in'),
      enterMs: parseCssTime(style.getPropertyValue('--stage-dur-tile-slide'), 220),
      enter: ease('--ease-out', 'ease-out'),
      fadeMs: parseCssTime(style.getPropertyValue('--stage-dur-fly-fade'), 300),
    };
  }

  /**
   * How far the row is drawn from its place now: its entrance's offset while one runs (`celebrate-end` slides it up from
   * under the screen), else none (scene px). Its box on screen against its layout box (`offsetLeft`/`offsetTop`, which
   * no transform moves; the scene is the row's offset parent): read, never parsed from the `translate` it runs on (a
   * transition's value can still hold its `calc(100% + …)`).
   */
  private rowShift(): { x: number; y: number } {
    const drawn = this.box(this.recent.getBoundingClientRect());
    if (this.recent.offsetParent !== this.root) return { x: 0, y: 0 };
    return { x: drawn.x - this.recent.offsetLeft, y: drawn.y - this.recent.offsetTop };
  }

  /**
   * From `before` (as `from` was drawn) to what the DOM shows now (`to`; `left`, the tiles whose songs left the row): the
   * tiles slide to their new places, the title flies into the row's first tile (its cover from the drum) or a cancel's
   * tile flies back up into the title, a tile that left slides out to the right. Reduced motion: cross-fades in place.
   */
  private animate(before: Before, from: PlayLayout, to: PlayLayout, left: [number, SongTile][]): void {
    const t = this.timing();
    const reduced = this.env.reducedMotion();
    // A flight into the row lands where the tiles end, not where the row's entrance has them now, and as the row
    // arrives: it lasts until the entrance ends when that is later (the two motions end together, `celebrate-end`).
    const shift = this.rowShift();
    const landMs = Math.max(t.flyMs, this.rowArrivesAt - performance.now());
    /** `el` fades in to its own opacity, from `startAt` of `ms`. */
    const appear = (el: HTMLElement, ms: number, startAt: number) =>
      el.animate([{ opacity: 0 }, { opacity: 0, offset: startAt }, { opacity: getComputedStyle(el).opacity }], { duration: ms, easing: 'linear' });
    to.row.forEach((song, i) => {
      const el = this.tiles.get(song.songId)?.root;
      if (!el) return;
      const last = this.box(el.getBoundingClientRect());
      if (last.w <= 0) return; // no row (the finale)
      const was = before.tiles.get(song.songId);
      if (was) {
        if (Math.abs(was.box.x - last.x) < 0.5 && Math.abs(was.box.y - last.y) < 0.5) return;
        if (reduced) return void appear(el, t.fadeMs, 0);
        el.animate([{ transform: `translate(${was.box.x - last.x}px, ${was.box.y - last.y}px)`, opacity: was.opacity }, { transform: 'none', opacity: getComputedStyle(el).opacity }], { duration: t.flyMs, easing: t.fly });
      } else if (before.title?.songId === song.songId) {
        // The title becomes this card: the tile's paper fades in under the flying copies.
        if (reduced) return void appear(el, t.fadeMs, 0);
        appear(el, landMs, 0.4);
        this.flyDown(before.title, el, t, landMs, shift);
      } else if (i === 0 && !reduced) {
        // A landing whose Spin this page didn't see start: the new tile slides in from the left (`landing`).
        el.animate([{ transform: `translateX(calc(-100% - ${getComputedStyle(this.recent).columnGap}))`, opacity: 0 }, { transform: 'none', opacity: getComputedStyle(el).opacity }], { duration: t.enterMs, easing: t.enter });
      } else appear(el, reduced ? t.fadeMs : t.enterMs, 0);
    });
    const backToTitle = to.title && from.row.some((s) => s.songId === to.title!.songId) ? to.title.songId : null;
    for (const [songId, tile] of left) {
      const was = before.tiles.get(songId);
      if (!was) {
        this.retire(tile);
        continue;
      }
      // The tile itself goes on as its own copy: out of the row, where it was, under the tiles that slide on.
      const el = tile.root;
      Object.assign(el.style, { position: 'absolute', left: `${was.box.x}px`, top: `${was.box.y}px`, width: `${was.box.w}px`, height: `${was.box.h}px`, margin: '0' });
      this.outgoing.append(el);
      let out: Animation;
      if (songId === backToTitle && !reduced) {
        // A cancelled Spin: the card's words grow back up into the title (the title's own copy, from the tile's words
        // to its place), the title shows as they arrive, and the card fades where it is.
        const words = el.querySelector<HTMLElement>('.song-tile__title');
        if (words) this.flyUp(this.title, words, t);
        const by = el.querySelector<HTMLElement>('.song-tile__artist');
        if (by && !by.hidden) this.flyUp(this.artist, by, t);
        appear(this.now, t.flyMs, 0.95);
        out = el.animate([{ opacity: was.opacity }, { opacity: 0 }], { duration: t.leaveMs, easing: t.leave });
      } else if (reduced) {
        out = el.animate([{ opacity: was.opacity }, { opacity: 0 }], { duration: t.fadeMs, easing: 'linear' });
        if (songId === backToTitle) appear(this.now, t.fadeMs, 0);
      } else {
        // F71: pushed out by the row: it moves right with the row's shift (the same length and easing as the tiles moving
        // one place), at its own opacity all the way, until it is wholly past the screen's right edge, and goes there.
        const off = Math.max(was.box.w + this.slotGap(), this.root.offsetWidth - was.box.x + LEAVE_CLEAR_PX);
        el.style.opacity = String(was.opacity);
        out = el.animate([{ transform: 'none' }, { transform: `translateX(${off}px)` }], { duration: t.flyMs, easing: t.fly });
      }
      void out.finished.catch(() => {}).finally(() => this.retire(tile));
    }
    // The title leaving with reduced motion: its words fade out where they were.
    if (reduced && before.title && !to.title) {
      for (const [line, was] of [[this.title, before.title.title], [this.artist, before.title.artist]] as const) {
        if (was.text.w <= 0) continue;
        const ghost = this.ghostOf(line, was.el);
        void ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t.fadeMs, easing: 'linear' }).finished.catch(() => {}).finally(() => ghost.remove());
      }
    }
  }

  /** A copy of `el` (its words, classes and inline fit), at `at` in the ghosts' layer. */
  private ghostOf(el: HTMLElement, at: Box): HTMLElement {
    const ghost = el.cloneNode(true) as HTMLElement;
    ghost.classList.add('play__ghost');
    Object.assign(ghost.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px`, textAlign: getComputedStyle(el).textAlign });
    this.ghosts.append(ghost);
    return ghost;
  }

  /**
   * The title flies down into the row's new first tile: its words onto the tile's, its cover from the drum onto the
   * tile's. The tile's own words and cover stay hidden until the copies are there (the last `LAND` of the flight, a
   * cross-fade), so nothing shows twice. The copies move with the flight's easing; their fade and the tile's are on
   * time, so the cross-fade comes when they are a pixel or two away.
   */
  private flyDown(from: NonNullable<Before['title']>, tile: HTMLElement, t: Timing, ms: number, shift: { x: number; y: number }): void {
    /** Where `el` ends: its box now, less the row's entrance offset. */
    const final = (b: Box): Box => ({ ...b, x: b.x - shift.x, y: b.y - shift.y });
    /** `ghost` moves to `to` and fades as it lands; the tile's `own` part shows as it does. */
    const land = (ghost: HTMLElement, to: string, own: HTMLElement) => {
      void ghost
        .animate([{ transform: 'none' }, { transform: to }], { duration: ms, easing: t.fly })
        .finished.catch(() => {})
        .finally(() => ghost.remove());
      ghost.animate([{ opacity: 1 }, { opacity: 1, offset: 1 - LAND }, { opacity: 0 }], { duration: ms, easing: 'linear' });
      own.animate([{ opacity: 0 }, { opacity: 0, offset: 1 - LAND }, { opacity: 1 }], { duration: ms, easing: 'linear' });
    };
    const text = tile.querySelector<HTMLElement>('.song-tile__text');
    /** A copy of `source` from where its words were onto `target`'s words, shrinking by their font sizes. */
    const words = (source: HTMLElement, was: Words, target: HTMLElement | null) => {
      if (!target || target.hidden || !text || was.text.w <= 0) return;
      const ghost = this.ghostOf(source, was.el);
      const onto = final(this.textBox(target));
      const k = parseFloat(getComputedStyle(target).fontSize) / Math.max(1, was.fontPx);
      ghost.style.transformOrigin = `${centre(was.text).x - was.el.x}px ${centre(was.text).y - was.el.y}px`;
      land(ghost, `translate(${centre(onto).x - centre(was.text).x}px, ${centre(onto).y - centre(was.text).y}px) scale(${k})`, target);
    };
    words(this.title, from.title, tile.querySelector<HTMLElement>('.song-tile__title'));
    words(this.artist, from.artist, tile.querySelector<HTMLElement>('.song-tile__artist'));
    const cover = tile.querySelector<HTMLElement>('.song-tile__cover');
    const c = from.cover;
    // A tile with its cover missing shows none: nothing for the drum's cover to land on.
    if (!c || !cover || cover.dataset.state === 'missing') return;
    const onto = final(this.box(cover.getBoundingClientRect()));
    const ghost = h('div', 'play__ghost-cover');
    Object.assign(ghost.style, { left: `${c.box.x}px`, top: `${c.box.y}px`, width: `${c.box.w}px`, height: `${c.box.h}px`, backgroundImage: c.image, borderWidth: `${c.border}px`, borderRadius: `${c.radius}px` });
    this.ghosts.append(ghost);
    land(ghost, `translate(${onto.x - c.box.x}px, ${onto.y - c.box.y}px) scale(${onto.w / Math.max(1, c.box.w)})`, cover);
  }

  /** A copy of the title's line `line` from the tile's words `from` (their size and place) up to its own place, growing. */
  private flyUp(line: HTMLElement, from: HTMLElement, t: Timing): void {
    const text = this.textBox(line);
    const el = this.box(line.getBoundingClientRect());
    if (text.w <= 0) return;
    const start = this.textBox(from);
    const k = parseFloat(getComputedStyle(from).fontSize) / Math.max(1, parseFloat(getComputedStyle(line).fontSize));
    const ghost = this.ghostOf(line, el);
    ghost.style.transformOrigin = `${centre(text).x - el.x}px ${centre(text).y - el.y}px`;
    void ghost
      .animate([{ transform: `translate(${centre(start).x - centre(text).x}px, ${centre(start).y - centre(text).y}px) scale(${k})`, opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }], { duration: t.flyMs, easing: t.fly })
      .finished.catch(() => {})
      .finally(() => ghost.remove());
  }

  /** `suspense` swaps the title for a breathing "?"; the Spin's start has already taken the title away (F3). */
  private setMotion(motion: MotionPhase, nowMs: number): void {
    if (motion === 'suspense') {
      // Quantised to 100 ms: changing the animation's duration restarts its cycle.
      const ms = Math.round(breathPeriodMs(this.body?.motion ?? null, nowMs, STAGE.suspenseBreath) / 100) * 100;
      if (ms !== this.breathMs) {
        this.breathMs = ms;
        setVar(this.suspense, '--breath-ms', `${ms}ms`);
      }
    }
    if (motion === this.motion) return;
    this.motion = motion;
    setData(this.root, 'motion', motion);
    setHidden(this.suspense, motion !== 'suspense');
    if (motion === 'suspense') setData(this.suspense, 'anim', 'suspense');
  }

  private refit(): void {
    this.titleFit.refit();
    this.artistFit.refit();
    for (const tile of this.tiles.values()) tile.refit();
  }

  /** The garland's `bulb-beat` loop (render/garland.ts `pulse`). */
  paintPulse(css: BulbPulseCss | null): void {
    this.garland.pulse(css);
  }

  paintHeat(look: GarlandLook, nowMs: number): void {
    this.garland.paint(look, nowMs);
  }

  onAnim(detail: AnimDetail): void {
    if (detail.name === 'celebrate-end' && detail.scene === 'play' && !this.env.reducedMotion()) {
      // The row slides up into place from under the screen (stage.css): it is there this long after now.
      const style = getComputedStyle(this.root);
      this.rowArrivesAt = performance.now() + parseCssTime(style.getPropertyValue('--stage-delay-row-return'), 240) + parseCssTime(style.getPropertyValue('--stage-dur-row-return'), 600);
    }
    if (detail.name === 'landing') {
      playAnim(this.now, 'landing');
    } else if (detail.name === 'heat') {
      playAnim(this.garland.root, 'heat');
    } else {
      this.finale.onAnim(detail);
    }
  }
}
