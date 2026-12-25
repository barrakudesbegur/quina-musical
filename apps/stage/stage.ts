// The projector stage: the audience screen's scenes, mounted on any element. It listens to the show (the show
// page's own Bus, or a ShowClient), keeps the latest snapshot, turns it into a privacy-safe view
// (`stageView`) and draws that view with one small renderer per scene. Clock-driven moments (landings, Check
// steps, the Shuffle, Heat) are computed on every frame from the show's timestamps (`momentsOf`), set
// `data-anim` hooks and are announced as `quina:anim` events on the root, for a theme script.
//
// Read-only: the stage never sends a command. Layout: the box the scenes are laid out in is the whole screen (F7): the
// 1440×1080 reference box scaled to just fit, and as wide (or tall) as the screen at that scale, with the drum's band
// across it. In the show page the band is left open so the real drum shows through; on the projector page (main.ts,
// D348) the page draws the drum in it; standalone (a demo fixture), a labelled placeholder stands in for it.
import type { ShowState } from '@quina/protocol';
import type { Bus } from '../show/engine/src/net/bus.ts';
import type { ShowClient } from '../../packages/ui/client/show-client.ts';
import { flowOf } from '../../packages/ui/flow.ts';
import { loadCatalog, type Catalog } from '../../packages/ui/data/catalog.ts';
import { loadPlanForPage, planStoreForPage, type PlanStore } from '../../packages/ui/data/plan-store.ts';
import type { GamePlan } from '../../packages/ui/plan.ts';
import { heatOnScene, type HeatSample } from '../../packages/rules/heat.ts';
import { keepScreenOn } from '../../packages/ui/client/wake-lock.ts';
import '../../packages/ui/tokens.css';
import './stage.css';
import { STAGE } from './config.ts';
import { activeHeatSample, garlandLook, heatDisplay, heatSamplesForRound } from './model/garland.ts';
import { bandOnScreen, fitBox } from './model/layout.ts';
import { diffMoments, momentsOf, type AnimDetail, type Moments } from './model/moments.ts';
import { pruneSpinNote, type SpinNote } from './model/motion.ts';
import { NO_CHECK_MEMORY, rememberCheck, type CheckMemory } from './model/check.ts';
import { drumShown } from './model/scene.ts';
import { noteOf, pruneNotes, undoNotes, type LandedNote } from './model/songs.ts';
import { linkLost, nearLanding, parseCssTime } from './model/timing.ts';
import { busSource, clientSource, type LinkState, type StageEvent, type StageSource } from './source.ts';
import { STAGE_TEXT } from './strings.ts';
import { stageView, type AfterView, type BeforeView, type RoundStartView, type StageScene, type StageView, type WelcomeView } from './view.ts';
import { h, playAnim, setData, setHidden, setVar } from './render/dom.ts';
import { ninoFor } from '../../packages/ui/concepts.ts';
import { ninoElement } from '../../packages/ui/components/nino-dom.ts';
import type { SceneEnv, SceneRenderer } from './render/scene.ts';
import { AfterScene } from './render/after.ts';
import { BeforeScene } from './render/before.ts';
import { WelcomeScene } from './render/welcome.ts';
import { CelebrationScene } from './render/celebration.ts';
import { CheckScene } from './render/check.ts';
import { IntervalScene } from './render/interval.ts';
import { PlayScene } from './render/play.ts';
import { RoundStartScene } from './render/round-start.ts';
import { ShuffleVortex } from './render/vortex.ts';
import { CardPricesFeed } from '../../packages/ui/data/card-prices.ts';
import { StepClock } from './model/music-steps.ts';
import type { DrumPose } from './model/song-dance.ts';
import { BeatPulseDriver } from '../../packages/ui/motion/beat-pulse.ts';
import { bulbPulseCss, sidePulseGrid } from '../../packages/rules/beat-glide.ts';

/**
 * Where the stage's events come from: the show page's Bus; a ShowClient (a demo fixture); or the projector page's
 * (D348): its ShowClient and its clock (`now`: the show clock as this screen draws it, its delay later), with the drum
 * drawn by the page in the band (`handle.drumSlot`).
 */
export type StageInput = { bus: Bus<unknown> } | { client: ShowClient } | { projector: { client: ShowClient; now: () => number } };
type StageMode = 'overlay' | 'standalone' | 'projector';

export interface StageOptions {
  /** Where the Game plan lives (prizes, sponsors, schedule). Default: this browser's local store. */
  planStore?: PlanStore;
  /** cards.json (card grids, titles, the Shuffle's covers). Default: `/cards/cards.json`. */
  catalogUrl?: string;
  /** The cards' prices on comandes (packages/ui/data/card-prices.ts), or null for none (a demo without `&prices=`). Default: the cloud's. */
  cardPricesUrl?: string | null;
  /** Draws the drum's dance (render/drum.ts `pose`): called on each frame it dances, and with null as it rests. */
  drumPose?: (pose: DrumPose | null) => void;
  /** Random source for purely visual choices. Default: crypto-backed. */
  random?: () => number;
}

export interface StageHandle {
  readonly root: HTMLElement;
  /** Where the projector page draws the drum: the band's rail, the whole width of the screen, which slides the drum back
   * down after a Line's Celebration or a failed Check (`celebrate-end`). In the show page, place the drum over its rect. */
  readonly drumSlot: HTMLElement;
  /** The scene on screen. */
  readonly scene: StageScene;
  destroy(): void;
}

/** The `quina:anim` event's detail (see ANIMATIONS.md). */
export type { AnimDetail } from './model/moments.ts';
export const ANIM_EVENT = 'quina:anim';
/** Fired on the root when the layout changes: `detail.band` is the drum band's rect on screen. */
export const LAYOUT_EVENT = 'quina:layout';

/**
 * Mount the projector stage on `root`. With `{ bus }` it overlays the show page; with `{ client }` it stands alone; with
 * `{ projector }` it is the projector page's, around the page's own drum.
 */
export function mountStage(root: HTMLElement, input: StageInput, options: StageOptions = {}): StageHandle {
  if ('bus' in input) return new Stage(root, busSource(input.bus), 'overlay', options).handle;
  if ('client' in input) return new Stage(root, clientSource(input.client), 'standalone', options).handle;
  return new Stage(root, clientSource(input.projector.client, input.projector.now), 'projector', options).handle;
}

function secureRandom(): number {
  const word = new Uint32Array(1);
  crypto.getRandomValues(word);
  return word[0] / 2 ** 32;
}

interface Renderers {
  before: SceneRenderer<BeforeView>;
  welcome: SceneRenderer<WelcomeView> & Pick<WelcomeScene, 'paintPulse'>;
  roundStart: SceneRenderer<RoundStartView> & Pick<RoundStartScene, 'relayout'>;
  play: PlayScene;
  check: CheckScene;
  celebration: CelebrationScene;
  interval: IntervalScene;
  after: SceneRenderer<AfterView>;
}

class Stage {
  readonly handle: StageHandle;
  private readonly root: HTMLElement;
  private readonly source: StageSource;
  private readonly mode: StageMode;
  private readonly random: () => number;
  private readonly box: HTMLElement;
  private readonly slot: HTMLElement;
  /** Inside the band: what holds the drum (the page's) or its placeholder, and slides (`celebrate-end`). */
  private readonly rail: HTMLElement;
  /** While a `celebrate-end` entrance runs (`data-enter` on the root). */
  private enterTimer: ReturnType<typeof setTimeout> | null = null;
  /** While a `round-leave` runs (`data-leave` on the root). */
  private leaveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly pause: HTMLElement;
  private readonly link: HTMLElement;
  private readonly scenes: Renderers;
  /** The Shuffle (`shuffle`): over the drum's band and the sky, under the scenes. */
  private readonly vortex = new ShuffleVortex();
  /** The engine's Heat samples (`heat.sample`), newest last: the same ones the phones ease through. */
  private heatSamples: readonly HeatSample[] = [];
  /** The round of the last snapshot: a new one drops the last round's Heat samples (heatSamplesForRound). */
  private heatRound: number | null = null;
  private readonly planStore: PlanStore;
  private readonly cleanups: (() => void)[] = [];
  private readonly motionQuery: MediaQueryList | null;
  private state: ShowState | null;
  private landed: LandedNote[] = [];
  private spin: SpinNote | null = null;
  /** The Check between snapshots (the last one on screen, a review's start, a step back). */
  private checkMemory: CheckMemory = NO_CHECK_MEMORY;
  private plan: GamePlan | null;
  private catalog: Catalog | null = null;
  private readonly prices: CardPricesFeed | null;
  /** `bulb-beat`: the garlands' pulse, following the beat heard through every change (packages/ui/motion/beat-pulse.ts). */
  private readonly pulse: BeatPulseDriver;
  /** The steps the scenes dance on, from the same beat. */
  private readonly steps = new StepClock();
  private readonly drumPose: (pose: DrumPose | null) => void;
  /** The window's wave (`window-beat`), over the drum's band and not cut by it. */
  private readonly wave = h('div', { class: 'stage__drum-wave', hidden: true, attrs: { 'aria-hidden': 'true' } });
  private dancing = false;
  private view: StageView;
  private active: StageScene | null = null;
  private moments: Moments | null = null;
  private linkDownSinceMs: number | null = null;
  private lastHeatPaint = Number.NEGATIVE_INFINITY;
  /** The drum's band in the box: smaller and higher during the Desgraciat's finale (`finale-enter`). */
  private band: { readonly top: number; readonly height: number } = STAGE.drumBand;
  private bandTimer: ReturnType<typeof setTimeout> | null = null;
  /** The box in box px: the whole screen (`layout`). */
  private boxSize: { width: number; height: number } = { width: STAGE.box.width, height: STAGE.box.height };
  private leaveMs = 480;
  private frame = 0;
  private destroyed = false;

  constructor(root: HTMLElement, source: StageSource, mode: StageMode, options: StageOptions) {
    this.root = root;
    this.source = source;
    this.mode = mode;
    this.random = options.random ?? secureRandom;
    this.drumPose = options.drumPose ?? (() => {});
    this.motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.planStore = options.planStore ?? planStoreForPage();
    this.plan = loadPlanForPage(this.planStore);
    this.state = source.latest();
    this.checkMemory = rememberCheck(NO_CHECK_MEMORY, this.state?.check);

    const env: SceneEnv = {
      random: this.random,
      reducedMotion: () => this.reducedMotion,
      box: () => this.boxSize,
      still: () => this.still,
      music: (nowMs) => (this.still ? null : this.steps.at(nowMs)),
      heat: (nowMs) => heatDisplay(this.heatSamples, nowMs, this.reducedMotion),
      dance: (pose) => this.dance(pose),
    };
    this.scenes = {
      before: new BeforeScene(),
      welcome: new WelcomeScene(env),
      roundStart: new RoundStartScene(env),
      play: new PlayScene(env),
      check: new CheckScene(),
      celebration: new CelebrationScene(env),
      interval: new IntervalScene(env),
      after: new AfterScene(env),
    };

    // Layers: backdrop (everything but the drum's band) · the band · its cover · the Shuffle · the scaled box · the link dot.
    this.rail = h('div', 'stage__drum-rail', h('p', 'stage__drum-label', STAGE_TEXT.drumPlaceholder));
    this.slot = h('div', { class: 'stage__drum-slot', attrs: { 'aria-hidden': 'true' } }, this.rail);
    // The Pausa (ANIMATIONS.md › pause): the meditating nino breathes over «Tornem de seguida» (still with reduced motion).
    const pauseMoment = STAGE.stickers.pause;
    const pauseNino = pauseMoment ? ninoElement({ pose: ninoFor(pauseMoment, 0), motion: 'breathe' }, 'sticker stage__pause-nino') : null;
    this.pause = h('div', { class: 'stage__pause', hidden: true }, pauseNino, h('p', 'stage__pause-text', STAGE_TEXT.pause));
    this.box = h('div', 'stage__box', ...Object.values(this.scenes).map((s) => s.root), this.pause);
    this.link = h('div', { class: 'stage__link', hidden: true, attrs: { role: 'status' } }, h('span', 'stage__link-text'));
    root.classList.add('stage-root');
    // The design system's density and ground (packages/ui/ds): the projector's scale, on the night sky.
    root.dataset.density = 'projector';
    root.dataset.ground = 'night';
    root.dataset.mode = mode;
    root.setAttribute('aria-live', 'off');
    root.replaceChildren(h('div', { class: 'stage__backdrop', attrs: { 'aria-hidden': 'true' } }), this.slot, h('div', { class: 'stage__drum-cover', attrs: { 'aria-hidden': 'true' } }), this.vortex.root, this.wave, this.box, this.link);
    setVar(root, '--box-w', `${STAGE.box.width}px`);
    setVar(root, '--box-h', `${STAGE.box.height}px`);
    setVar(root, '--band-top-ref', `${STAGE.drumBand.top}px`);
    setVar(root, '--band-end-ref', `${STAGE.drumBand.top + STAGE.drumBand.height}px`);
    setVar(root, '--finale-band-end-ref', `${STAGE.finale.band.top + STAGE.finale.band.height}px`);

    this.pulse = new BeatPulseDriver((state, t) => {
      const css = bulbPulseCss(state, t);
      this.scenes.play.paintPulse(css);
      this.scenes.welcome.paintPulse(css);
      this.scenes.celebration.paintPulse(css);
    });
    this.cleanups.push(() => this.pulse.stop());
    this.view = this.computeView();
    this.cleanups.push(
      source.onEvent((event) => this.onEvent(event)),
      source.onLink((link) => this.onLink(link)),
      this.planStore.subscribe(() => {
        this.plan = loadPlanForPage(this.planStore);
        this.update();
      }),
    );
    this.onLink(source.link());
    this.loadCatalog(options.catalogUrl ?? STAGE.catalogUrl);
    const pricesUrl = options.cardPricesUrl === undefined ? STAGE.cardPrices.url : options.cardPricesUrl;
    this.prices = pricesUrl === null ? null : new CardPricesFeed(pricesUrl, STAGE.cardPrices, () => this.update());
    this.prices?.start();
    this.cleanups.push(() => this.prices?.stop());

    const resize = new ResizeObserver(() => this.layout());
    resize.observe(root);
    this.cleanups.push(() => resize.disconnect());
    // The projector's screen never sleeps while the stage shows (§8 Y4): a Screen Wake Lock, taken again whenever the page
    // is visible again. Both the show page (which mounts the stage) and the standalone /stage/ get it; where the browser
    // refuses it (plain http on another device in split mode), the screen follows the device's own settings.
    this.cleanups.push(keepScreenOn());
    this.leaveMs = parseCssTime(getComputedStyle(root).getPropertyValue('--dur-slow'), this.leaveMs);
    this.layout();
    this.update();
    this.loop();

    const self = this;
    this.handle = {
      root,
      drumSlot: this.rail,
      get scene() {
        return self.view.body.scene;
      },
      destroy: () => this.destroy(),
    };
  }

  private get reducedMotion(): boolean {
    return this.motionQuery?.matches ?? false;
  }

  // ------------------------------------------------------------------------------------------- input
  private onEvent(event: StageEvent): void {
    switch (event.kind) {
      case 'state':
        this.state = event.state;
        this.landed = pruneNotes(this.landed, event.state);
        this.spin = pruneSpinNote(this.spin, event.state);
        this.checkMemory = rememberCheck(this.checkMemory, event.state.check);
        this.heatSamples = heatSamplesForRound(this.heatSamples, this.heatRound, event.state.round.number);
        this.heatRound = event.state.round.number;
        break;
      case 'reviewing':
        this.checkMemory = { ...this.checkMemory, review: { claimId: event.claimId, atMs: event.atMs } };
        break;
      case 'unrevealed':
        this.checkMemory = { ...this.checkMemory, unrevealed: { claimId: event.claimId, index: event.index, atMs: event.atMs } };
        break;
      case 'spin':
        this.spin = { id: event.id, spinStartAtMs: event.spinStartAtMs, landAtMs: event.landAtMs, autoReleaseAtMs: event.autoReleaseAtMs };
        break;
      case 'landed':
        this.landed = [...this.landed.filter((n) => n.position !== event.position), noteOf(event)];
        if (this.spin?.id === event.id) this.spin = null;
        break;
      case 'cancelled':
        if (this.spin?.id === event.id) this.spin = null;
        break;
      case 'undone':
        this.landed = undoNotes(this.landed, event);
        break;
      case 'heat':
        this.heatSamples = [...this.heatSamples, { value: event.value, fromMs: event.fromMs, toMs: event.toMs }].slice(-STAGE.heatSamplesKept);
        break;
      case 'plan':
        // The relay's push: the store checks it and, when it changed, its subscription above redraws.
        this.planStore.receive?.(event.plan, event.savedAtMs);
        return;
    }
    this.update();
  }

  private onLink(link: LinkState): void {
    setData(this.root, 'link', link);
    // Down, what plays isn't known; back (or online only after the first state came), the beat heard now is taken at once.
    if (link === 'online') this.hearBeat();
    else {
      this.pulse.forget();
      this.steps.hear(null, this.source.now());
    }
    this.linkDownSinceMs = link === 'online' ? null : (this.linkDownSinceMs ?? Date.now());
  }

  private loadCatalog(url: string): void {
    loadCatalog(url)
      .then((catalog) => {
        this.catalog = catalog;
        setData(this.root, 'catalog', 'loaded');
        this.update();
      })
      .catch((error: unknown) => {
        // Titles still come from the snapshot; covers come from /covers by id.
        console.warn('[stage] cards.json not available: no card grids beyond the played songs', error);
        setData(this.root, 'catalog', 'missing');
      });
  }

  // ------------------------------------------------------------------------------------------ render
  private computeView(): StageView {
    return stageView(this.state, flowOf(this.state), this.plan, this.catalog, { landed: this.landed, spin: this.spin, check: this.checkMemory }, this.prices?.prices ?? null);
  }

  /** The beat heard, put on the document timeline from the show clock as this screen draws it (its delay included).
   *  Not before the first state, nor while the link is down: the first beat heard then is taken at once, on its grid. */
  private hearBeat(): void {
    if (this.state === null || this.source.link() !== 'online') {
      this.pulse.forget();
      this.steps.hear(null, this.source.now());
      return;
    }
    const beat = this.view.beat;
    const now = this.source.now();
    const downbeatMs = beat ? beat.downbeatAtMs - now + performance.now() : 0;
    this.steps.hear(beat, now);
    this.pulse.hear(beat ? sidePulseGrid({ bpm: beat.bpm, beatsPerBar: beat.beatsPerBar, downbeatMs }) : null, now);
  }

  /** Nothing may dance: Parlem, Pausa, reduced motion. */
  private get still(): boolean {
    return this.reducedMotion || this.view.paused || this.view.talking;
  }

  /** `window-beat`, `drum-dance` and `landing-knock`: the drum's own view draws the covers and the window, this its wave. */
  private dance(pose: DrumPose | null): void {
    if (pose || this.dancing) this.drumPose(pose);
    this.dancing = pose !== null;
    const wave = pose?.wave ?? null;
    setHidden(this.wave, wave === null);
    if (!wave) return;
    this.wave.style.scale = (1 + wave.reach * (1 - (1 - wave.out) ** 3)).toFixed(4);
    this.wave.style.opacity = (wave.gain * (1 - wave.out) ** 1.4).toFixed(3);
  }

  /** Recompute the view and draw it, then run one step right away (no frame shows a half-entered scene). */
  private update(): void {
    if (this.destroyed) return;
    this.view = this.computeView();
    this.hearBeat();
    const body = this.view.body;
    this.show(body.scene);
    switch (body.scene) {
      case 'before':
        this.scenes.before.render(body, this.view);
        break;
      case 'welcome':
        this.scenes.welcome.render(body, this.view);
        break;
      case 'roundStart':
        this.scenes.roundStart.render(body, this.view);
        break;
      case 'play':
        this.scenes.play.render(body, this.view);
        break;
      case 'check':
        this.scenes.check.render(body);
        break;
      case 'celebration':
        this.scenes.celebration.render(body);
        break;
      case 'interval':
        this.scenes.interval.render(body);
        break;
      case 'after':
        this.scenes.after.render(body, this.view);
        break;
    }
    // The round is in play as the Shuffle's sound ends, which the state says a little before a screen hears and draws it
    // (the output's latency, the screen's delay): the vortex runs to its own end.
    if (body.scene !== 'play') this.vortex.set(body.scene === 'roundStart' ? body.shuffle : null);
    setData(this.root, 'scene', body.scene);
    setData(this.root, 'paused', this.view.paused ? 'true' : null);
    this.setBand(body.scene === 'play' && body.finale ? STAGE.finale.band : STAGE.drumBand);
    if (this.view.paused) this.enter(this.pause);
    else if (!this.pause.hidden) this.leave(this.pause, () => !this.view.paused);
    this.step();
  }

  /**
   * Swap scenes: the old one fades out, the new one enters (its `scene-enter` or `celebrate-end` comes from the moments).
   * The Celebration cuts in under its flash instead (`celebrate` ①, F9): the old scene goes at once, with no cross-fade.
   * The round leaving for a Check or a Celebration goes as it comes back after one, backwards (`round-leave`, F65),
   * under the scene that comes in at once, so the Check, the flash, the fanfare's shout and its sound keep their times.
   */
  private show(scene: StageScene): void {
    if (scene === this.active) return;
    const from = this.active;
    const previous = from ? this.scenes[from].root : null;
    this.active = scene;
    // Only the round's screen dances, and it no longer ticks: what it had moving would stay so (the window's gold wave,
    // through a Check, a Celebration and the Break after it).
    if (from === 'play') this.dance(null);
    // The round back from a Check or a Celebration: its garland shows the Heat as it is now, painted at once.
    const settled = heatOnScene(this.heatSamples, from, scene, this.source.now());
    if (settled !== this.heatSamples) {
      this.heatSamples = settled;
      this.lastHeatPaint = Number.NEGATIVE_INFINITY;
    }
    // The scenes with prices ask comandes's again as they come on (the Break's are the coming round's, D403).
    if (scene === 'before' || scene === 'interval') void this.prices?.refresh();
    this.enter(this.scenes[scene].root);
    if (!previous) return;
    if (from === 'play' && (scene === 'check' || scene === 'celebration') && !this.reducedMotion) this.roundLeave(previous, scene);
    else if (scene === 'celebration' && !this.reducedMotion) {
      previous.classList.remove('is-leaving');
      setHidden(previous, true);
    } else this.leave(previous, () => this.active !== null && this.scenes[this.active].root !== previous);
  }

  private enter(el: HTMLElement): void {
    el.classList.remove('is-leaving');
    if (el.dataset.anim === 'round-leave') delete el.dataset.anim;
    setHidden(el, false);
  }

  /**
   * `round-leave` (F65): the round's screen (`play`) leaves for `scene` as `celebrate-end` brings it back after a Line
   * or a failed Check, backwards: the last-3 row slides down off the screen's bottom edge, the drum slides up out of its band (cut at its
   * top edge, behind the garland), and the rest fades where it stands (stage.css). The band's cover stays off until the
   * drum is out (`data-leave`); the drum waits out of its band until it is shown again (`step`: at once under the cover,
   * or by `celebrate-end`'s slide back down). Then the scene hides.
   */
  private roundLeave(el: HTMLElement, scene: StageScene): void {
    playAnim(el, 'round-leave');
    playAnim(this.rail, 'round-leave');
    if (this.leaveTimer) clearTimeout(this.leaveTimer);
    setData(this.root, 'leave', 'round');
    this.leaveTimer = setTimeout(() => {
      this.leaveTimer = null;
      setData(this.root, 'leave', null);
      if (el.dataset.anim !== 'round-leave') return;
      delete el.dataset.anim;
      if (this.active !== null && this.scenes[this.active].root !== el) setHidden(el, true);
    }, STAGE.roundLeaveMs);
    const detail: AnimDetail = { name: 'round-leave', scene };
    this.root.dispatchEvent(new CustomEvent<AnimDetail>(ANIM_EVENT, { detail, bubbles: true }));
  }

  /** Fade `el` out (`is-leaving`, `--dur-slow`), then hide it if it should still go by then. */
  private leave(el: HTMLElement, stillGoing: () => boolean): void {
    if (el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    setTimeout(() => {
      if (!el.classList.contains('is-leaving')) return;
      el.classList.remove('is-leaving');
      if (stillGoing()) setHidden(el, true);
    }, this.reducedMotion ? 0 : this.leaveMs);
  }

  private loop(): void {
    this.frame = requestAnimationFrame(() => {
      if (this.destroyed) return;
      this.step();
      this.loop();
    });
  }

  /** One frame: the clock-driven parts of the scene, the drum band, the Heat, then the moments. */
  private step(): void {
    const now = this.source.now();
    const body = this.view.body;
    const active = this.active ? this.scenes[this.active] : null;
    active?.tick(now);
    const shuffle = this.vortex.tick(now, this.reducedMotion);

    const drum = drumShown(body.scene, shuffle, this.view.paused);
    setData(this.root, 'drum', drum ? 'shown' : 'hidden');
    // The drum shown again after `round-leave` took it up out of its band: back in its place, under the band's cover as
    // it fades (a new round's Shuffle), or slid back down by `celebrate-end` (fired below: after a Line's Celebration
    // and after a Check, U258).
    if (drum && this.rail.dataset.anim === 'round-leave') delete this.rail.dataset.anim;

    const landAtMs = body.scene === 'play' ? (body.motion?.landAtMs ?? null) : null;
    if (now - this.lastHeatPaint >= STAGE.heatRepaintMs && !nearLanding(landAtMs, now, STAGE.quietBeforeLandingMs)) {
      this.lastHeatPaint = now;
      const heat = heatDisplay(this.heatSamples, now, this.reducedMotion);
      // Only the scene on screen: a hidden scene's garland neither shows nor runs.
      if (this.active === 'celebration') this.scenes.celebration.paintHeat(garlandLook(heat, 'win'), now);
      else this.scenes.play.paintHeat(garlandLook(heat), now);
    }

    const next = momentsOf(this.view, {
      nowMs: now,
      heat: activeHeatSample(this.heatSamples, now),
      linkLost: linkLost(this.linkDownSinceMs, Date.now(), STAGE.linkLostAfterMs),
      checkMarkAt: STAGE.checkMarkAt,
      checkTypeLeadMs: STAGE.checkTypeLeadMs,
      countdown: STAGE.countdown,
    });
    // The drum band's own hook follows the motion: `spin` while it spins, `suspense` while one is held open.
    setData(this.slot, 'anim', next.motion === 'idle' ? null : next.motion);
    const fired = diffMoments(this.moments, next);
    this.moments = next;
    for (const detail of fired) this.fire(detail);
  }

  /** A moment: the stage's own hooks, the scene's, then the event for a theme script. */
  private fire(detail: AnimDetail): void {
    switch (detail.name) {
      case 'scene-enter':
        this.entering(null);
        playAnim(this.scenes[detail.scene].root, 'scene-enter');
        break;
      case 'celebrate-end':
        // The next screen comes in from its edges (F9); back to the round (after a Line, or a Check: U258) the drum slides
        // back down into its band.
        this.entering('celebrate-end');
        playAnim(this.scenes[detail.scene].root, 'celebrate-end');
        if (detail.scene === 'play') playAnim(this.rail, 'celebrate-end');
        break;
      case 'pause':
        if (detail.on) playAnim(this.pause, 'pause');
        break;
      case 'link-lost':
        setHidden(this.link, !detail.lost);
        setData(this.link, 'anim', detail.lost ? 'link-lost' : null);
        this.link.firstElementChild?.replaceChildren(detail.lost ? STAGE_TEXT.link[this.source.link() === 'noShow' ? 'noShow' : 'offline'] : '');
        break;
      default:
        break;
    }
    const scene = this.active ? this.scenes[this.active] : null;
    scene?.onAnim?.(detail);
    this.root.dispatchEvent(new CustomEvent<AnimDetail>(ANIM_EVENT, { detail, bubbles: true }));
  }

  /** Mark the root while an entrance from the edges runs (stage.css: the band's cover goes at once), for its length. */
  private entering(name: 'celebrate-end' | null): void {
    if (this.enterTimer) clearTimeout(this.enterTimer);
    this.enterTimer = null;
    setData(this.root, 'enter', name);
    if (name) this.enterTimer = setTimeout(() => setData(this.root, 'enter', null), STAGE.celebrateEndMs);
  }

  /** The finale shrinks the drum's band and back: it glides (`is-band-moving`, 500 ms), then the layout is plain again. */
  private setBand(band: { readonly top: number; readonly height: number }): void {
    if (band === this.band) return;
    this.band = band;
    this.root.classList.add('is-band-moving');
    if (this.bandTimer) clearTimeout(this.bandTimer);
    this.bandTimer = setTimeout(() => this.root.classList.remove('is-band-moving'), 600);
    this.layout();
  }

  /** Fit the box to the screen (it is the whole screen, F7) and stretch the drum band across it. */
  private layout(): void {
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    const fit = fitBox(width, height, STAGE.box.width, STAGE.box.height);
    const band = bandOnScreen(fit, this.band);
    this.boxSize = { width: fit.width, height: fit.height };
    setVar(this.root, '--box-w', `${fit.width}px`);
    setVar(this.root, '--box-h', `${fit.height}px`);
    setVar(this.root, '--box-scale', String(fit.scale));
    // Wider than the boards' 1440 px (16:10, 16:9 and wider: D276): the garland's wings show.
    setData(this.root, 'wide', fit.width > STAGE.box.width ? '' : null);
    setVar(this.root, '--band-top', `${band.top}px`);
    setVar(this.root, '--band-h', `${band.height}px`);
    if (this.mode === 'overlay') {
      // The show page's drum CSS can read the band from :root (see stage/README.md › Integration).
      document.documentElement.style.setProperty('--stage-band-top', `${band.top}px`);
      document.documentElement.style.setProperty('--stage-band-height', `${band.height}px`);
    }
    this.root.dispatchEvent(new CustomEvent(LAYOUT_EVENT, { detail: { band: this.slot.getBoundingClientRect(), scale: fit.scale }, bubbles: true }));
    // A Celebration or a round's intro on screen spreads its stickers again over a box of another width.
    this.scenes.celebration.relayout(fit.width);
    this.scenes.roundStart.relayout(fit.width);
    this.vortex.relayout(this.boxSize, fit.scale);
  }

  private destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    if (this.bandTimer) clearTimeout(this.bandTimer);
    if (this.enterTimer) clearTimeout(this.enterTimer);
    if (this.leaveTimer) clearTimeout(this.leaveTimer);
    for (const off of this.cleanups.splice(0)) off();
    this.source.dispose();
    this.root.replaceChildren();
    this.root.classList.remove('stage-root');
    for (const key of ['mode', 'scene', 'drum', 'link', 'paused', 'catalog', 'density', 'ground', 'wide', 'enter', 'leave']) delete this.root.dataset[key];
    if (this.mode === 'overlay') {
      document.documentElement.style.removeProperty('--stage-band-top');
      document.documentElement.style.removeProperty('--stage-band-height');
    }
  }
}
