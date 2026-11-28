// In play, as the agreed board (D294, Abans-28nov-Projector-Joc; the Desgraciat's play screen follows it): the drum
// owns the top of the screen (its band, edge to edge), the round's name on its gold plate in the top-left corner over
// the Heat garland, the current song's ink-stroked title and gold artist under the drum, and a row of the three songs
// before it, fading along the row. No QR or URL here. A song is named only from its landing time (`visibleSongs`). In
// the Desgraciat's finale the drum's band is smaller and the row gives way to the finalists' stage (render/finale.ts).
import { STAGE } from '../config.ts';
import type { GarlandLook } from '../model/garland.ts';
import type { AnimDetail } from '../model/moments.ts';
import { breathPeriodMs, motionAt, type MotionPhase } from '../model/motion.ts';
import { songsKey, visibleSongs, type StageSong } from '../model/songs.ts';
import { STAGE_TEXT } from '../strings.ts';
import type { PlayView, StageView } from '../view.ts';
import { h, playAnim, setData, setHidden, setText, setVar } from './dom.ts';
import { Garland } from './garland.ts';
import { FinaleStage } from './finale.ts';
import { FitLine } from './text-fit.ts';
import { RoundTitle, SongTile } from './parts.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';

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
  private readonly suspense: HTMLElement;
  private readonly recent: HTMLElement;
  private readonly tiles: SongTile[];
  private readonly finale: FinaleStage;
  /** The drum's band (test hook `drum`, with the landed song's id). */
  private band!: HTMLElement;
  private songs: StageSong[] = [];
  private body: PlayView | null = null;
  private shownKey: string | null = null;
  private motion: MotionPhase = 'idle';
  private breathMs = 0;
  private finaleOn = false;

  constructor(env: SceneEnv) {
    this.garland = new Garland(STAGE.garland, env.random);
    this.round.root.dataset.color = 'gold';
    this.title = h('p', 'play__title');
    this.artist = h('p', 'play__artist');
    this.titleFit = new FitLine(this.title);
    this.artistFit = new FitLine(this.artist);
    // The fonts may load after a title is fitted on a fallback's widths.
    document.fonts.addEventListener('loadingdone', () => this.refit());
    this.now = h('div', { class: 'play__now', attrs: { 'aria-live': 'polite' } }, this.title, this.artist);
    this.suspense = h('p', { class: 'play__suspense', hidden: true, attrs: { 'aria-hidden': 'true' } }, STAGE_TEXT.suspense);
    this.tiles = Array.from({ length: STAGE.recentSongs }, () => new SongTile('li'));
    this.recent = h('ol', 'play__recent', ...this.tiles.map((t) => t.root));
    const band = h('div', { class: 'play__band', data: { testid: 'drum', landedId: '' } }, this.now, this.suspense);
    this.band = band;
    this.finale = new FinaleStage(env);
    this.root.append(this.finale.root, this.garland.root, this.round.root, band, this.recent);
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
    // The current song, then the ones before it for the row.
    const visible = visibleSongs(this.songs, nowMs, STAGE.recentSongs + 1);
    const key = songsKey(visible);
    if (key !== this.shownKey) {
      this.shownKey = key;
      const current = visible[0] ?? null;
      setData(this.band, 'landedId', current ? String(current.songId) : '');
      setText(this.title, current?.title ?? '');
      setText(this.artist, current?.artist ?? '');
      setHidden(this.now, current === null);
      this.titleFit.fit(current?.title ?? '');
      this.artistFit.fit(current?.artist ?? '');
      this.tiles.forEach((tile, i) => tile.set(visible[i + 1] ?? null));
    }
    this.setMotion(motionAt(this.body?.motion ?? null, nowMs), nowMs);
    this.finale.tick(nowMs);
  }

  /** `spin` dims the title; `suspense` swaps it for a breathing "?"; idle brings it back. */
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
    if (motion === 'spin') setData(this.now, 'anim', 'spin');
    else if (motion === 'suspense') {
      setData(this.now, 'anim', 'spin');
      setData(this.suspense, 'anim', 'suspense');
    } else if (this.now.dataset.anim === 'spin') setData(this.now, 'anim', null);
  }

  private refit(): void {
    this.titleFit.refit();
    this.artistFit.refit();
  }

  paintHeat(look: GarlandLook): void {
    this.garland.paint(look);
  }

  onAnim(detail: AnimDetail): void {
    if (detail.name === 'landing') {
      playAnim(this.now, 'landing');
      playAnim(this.recent, 'landing');
    } else if (detail.name === 'heat') {
      playAnim(this.garland.root, 'heat');
    } else {
      this.finale.onAnim(detail);
    }
  }
}
