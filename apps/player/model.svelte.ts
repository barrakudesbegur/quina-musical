// The player app's model: Svelte 5 runes over the pure logic. It holds what came in (the feed, the player's
// saved data, the catalogue, the clock) and derives everything the components show, so components stay thin.
// Side effects (storage, sounds, vibration, the feed's cards) happen here, never in components.
import type { Catalog } from '../../packages/ui/data/catalog.ts';
import { knownCardTypes } from '../../packages/ui/data/card-types.ts';
import { touchRelease, touchTap } from '../../packages/ui/sounds/touch.ts';
import { buzz } from '../../packages/ui/sounds/delegate.ts';
import { untrack } from 'svelte';
import { PLAYER_CONFIG } from './config.ts';
import { InstallState } from './device/install.svelte.ts';
import { vibrate } from './device/screen.ts';
import type { Sounds } from './device/sounds.ts';
import type { FeedConnection, FeedUpdate, PlayerFeed } from './feed/feed.ts';
import type { PhoneMotionMode, PublicState } from './feed/public.ts';
import { budgetMarks, fallStagger, fallenKeys, isDesgraciat, standingIds } from './logic/desgraciat.ts';
import { buzzFor, feedbackFor, type FeedbackSnapshot } from './logic/feedback.ts';
import { nearKeys } from './logic/remaining.ts';
import { heatShown, nextHeatSamples, type PhoneHeat } from './logic/heat.ts';
import { heatInScene } from '../../packages/rules/heat.ts';
import { SONG_PUSH_TAG } from '../../packages/protocol/song-push.ts';
import { closeNotifications } from './device/notifications.ts';
import { SongPush } from './device/song-push.svelte.ts';
import { popDrawer, pushDrawer, readInfoTab, saveInfoTab, type Drawer, type InfoTab } from './logic/drawers.ts';
import { nextRibbon, type Ribbon } from './logic/ribbon.ts';
import type { Route } from './logic/router.ts';
import { NO_BANNER, homeShown, nextBanner, pauseOn, type BannerState } from './logic/status.ts';
import { gameLive } from './logic/awake.ts';
import { announceWinsOf, showsTiles } from './logic/collapsed.ts';
import {
  addCard,
  emptyData,
  noteEdition,
  moveCard,
  noteGame,
  removeCard,
  renameCard,
  renumberCard,
  setAraView,
  setIdentity,
  setMotion,
  setSounds,
  destinationOf,
  setDestination,
  setTilesTaught,
  setInstallHidden,
  soundsOn,
  type LoadOutcome,
  type PlayerData,
  type PlayerStorage,
  type StorageLike,
} from './logic/storage.ts';
import { printedQrOf, qrOpenedReport, type PrintedQrOpen } from './logic/qr-opened.ts';
import { motionInUse, type MotionAsk, type MotionChoice, type MotionInUse } from './logic/motion.ts';
import { saveBootState } from './logic/boot-cache.ts';
import { araViewFor, type AraView } from './logic/tabs.ts';
import { breakPage as breakPageOf, introLook } from './logic/break.ts';
import { heardBeat, pulseGrid, songBeat } from './logic/beat.ts';
import { BeatPulse } from './device/pulse.svelte.ts';
import { CardPricesFeed, pricesAskAt } from '../../packages/ui/data/card-prices.ts';
import type { CardPrices } from '@quina/protocol';
import { celebrationOf, cardViews, currentRound, focusRoundNumber, latestLanding, markedIdentities, markKeys, roundKindOf, viewPlan } from './logic/view.ts';
import { songsOnCards, yourSongOf } from './logic/your-song.ts';
import { S } from './strings.ts';
import { cueStart, landingWindows, type OrderCue, type QuietWindow } from './device/cue-wait.ts';
import type { BarTarget } from './ordering/logic/bar-nav.ts';
import { ALERT_KIND, EVENT_FEEDBACK, beamsWhile, infoAfterAttention, opensPill, pillEventOf, seenInBar, undoneLines, type PillEvent } from './ordering/logic/pill-alerts.ts';
import { PILL_LOOK, attentionLabel, coverPill, eventNews, pickPill, pillView, type PillNews, type PillView } from './ordering/logic/pill.ts';
import type { DestinationPort, OrderChange } from './ordering/model.svelte.ts';
import type { OrderingHost } from './ordering/screens/types.ts';
import { OrderPillState, type PlayedEvent } from './ordering/pill.svelte.ts';
import { OrderingShell } from './ordering/shell.svelte.ts';
import { SHELL_O as O } from './ordering/strings-shell.ts';

export interface PlayerAppOptions {
  feed: PlayerFeed;
  storage: PlayerStorage;
  sounds: Sounds;
  loadCatalog: () => Promise<Catalog>;
  edition?: string;
  /** The state this tab saw last (logic/boot-cache.ts): the app opens on it until the feed's first snapshot. */
  initialState?: PublicState | null;
  /** This tab's sessionStorage: each new state, for the next reload, and Info's last tab (null: nothing kept). */
  bootStore?: StorageLike | null;
  /** Installing the app (D221): what the browser offers. Without one, nothing is offered. */
  install?: InstallState;
  /** Ajustos › Notificacions's song pushes (the user, 4 Dec 2026); the browser's own unless a demo hands in a stand-in. */
  songs?: SongPush;
  /** Ordering from the bar (D401): made with where the player is (`destination`), so main.ts hands in its options. */
  ordering: (destination: DestinationPort) => OrderingShell;
  /** The cards' prices on comandes (the cloud's /card-prices.json, or a demo's `&prices=`), or null: none (a relay or a
   *  demo without one), so no price shows. */
  cardPricesUrl?: string | null;
}

/** your-song's flash keeps the game's moment (ordering's cues and moments wait: UX.md § 5.4). */
const YOUR_SONG_QUIET_MS = 600;
/** The Check's ribbon rising keeps its moment too. */
const RIBBON_QUIET_MS = 300;
/** A valid Check's green ribbon («Quina correcta!») keeps it longer: ordering's alert waits until it has shown 3 s. */
const CELEBRATION_QUIET_MS = 3000;
/** An ordering moment that starts by itself waits at most this long for the quiet (UX.md § 5.4). */
const MOMENT_PATIENCE_MS = 4000;
/** The ready beat's length (the pill's alert growing, and the ding-dong: UX.md § 5.2). */
const READY_BEAT_MS = 560;

/** The live order pill as the home draws it (App.svelte's OrderPill). */
export interface LivePill {
  readonly view: PillView;
  /** The open alert's words, or null: compact. */
  readonly news: PillNews | null;
  /** Other open orders: the «+1» disc. */
  readonly more: number;
  /** The open alert asks for the player: it stays until they look. */
  readonly sticky: boolean;
  /** Attention alerts waiting behind the open one. */
  readonly waiting: number;
  /** Its sound and buzz still repeat: the ring pulses. */
  readonly ringing: boolean;
  /** A pickup ready waits for the player: the light beams turn behind the pill (logic/pill-alerts.ts beamsWhile). */
  readonly beams: boolean;
  /** The last event played on this order, for its effect (PILL_EFFECT), or null. */
  readonly played: PlayedEvent | null;
}

/** The events whose new look waits for the game's quiet with their alert (`readyHeld`). */
const HELD_EVENTS: ReadonlySet<PillEvent> = new Set<PillEvent>(['pickupReady', 'pickupPartReady', 'deliveryReady', 'onItsWay']);
/**
 * An alert that came while the drawers were still sliding away (the app drops a drawer from its stack once its leave
 * has run) plays as they go: a drawer closed this soon after it still counts as leaving.
 */
const ALERT_AFTER_DRAWER_MS = 1500;

/** A toast: its words, and the identity of the card it is about (its icon), if any. */
export interface ToastNote {
  text: string;
  identity: number | null;
}

export class PlayerApp {
  // ---- inputs -------------------------------------------------------------------------------------------
  state = $state.raw<PublicState | null>(null);
  /** True until the first state is on screen (or, opened with none, the cards under «Sense connexió»): the screen
   *  paints it as it is, with no transition into it (no fade from a blank or welcome screen, no offline veil fading in
   *  at load; the user, 27 Nov). */
  booting = $state(true);
  connection = $state.raw<FeedConnection>({ online: false, sinceMs: Date.now(), lastOutageMs: 0 });
  data = $state.raw<PlayerData>(emptyData(PLAYER_CONFIG.edition));
  catalog = $state.raw<Catalog | null>(null);
  catalogFailed = $state(false);
  /** The cloud's clock and the local one, refreshed every PLAYER_CONFIG.tickMs while visible. */
  cloudNow = $state(Date.now());
  localNow = $state(Date.now());
  heatSamples = $state.raw<readonly PhoneHeat[]>([]);

  // ---- UI state -----------------------------------------------------------------------------------------
  /** Ara's view for this visit only, over the player's saved choice: a phone opened offline with no state shows its
   *  cards (and the demos' `&view=`). Every view the player sees on purpose is saved instead (`araView`). */
  araSession = $state<AraView | null>(null);
  /** The open drawers, bottom first (logic/drawers.ts); empty: the home screen. */
  #drawers = $state.raw<Drawer[]>([]);
  get drawers(): Drawer[] {
    return this.#drawers;
  }
  set drawers(next: Drawer[]) {
    const before = this.#drawers.length;
    this.#drawers = next;
    this.#covering = coverPill(this.#covering, before, next.length, untrack(() => this.livePill));
  }
  /** The live pill as it was when a drawer came over the home (none, if none was live), while one covers it. */
  #covering = $state.raw<{ readonly pill: LivePill | null } | null>(null);
  /** The add-card pad has a number typed in it: the app never reloads into an update then (logic/update-gate.ts). */
  padTyping = $state(false);
  /** Last year's link (or another edition's) that opened the app, until dismissed. */
  legacy = $state.raw<Extract<Route, { kind: 'legacy' | 'otherEdition' }> | null>(null);
  /** A short notice over the screen. About a card (one just added), it carries that card's identity: its icon. */
  toast = $state.raw<ToastNote | null>(null);
  /** The card the cards view points at (one just added, or the pad's "Veure'l"): ringed in gold for a moment. */
  highlightCard = $state<number | null>(null);
  /** What the phone itself asks for (device/screen.ts): less motion, whatever the player picked. */
  motionAsk = $state<MotionAsk | null>(null);
  /** The level in use and why (logic/motion.ts): the one place that says it. `data.motion` is only the pick made by hand. */
  // A feed's initial null says nothing about the room. Keep the recent boot snapshot's limit until a real update.
  motionMode = $state<PhoneMotionMode>('free');
  motionSlowed = $state(false);
  readonly motionInUse: MotionInUse = $derived(motionInUse({
    ask: this.motionAsk, picked: this.data.motion, mode: this.motionMode, slow: this.motionSlowed,
  }));
  /** How much moves. */
  readonly motion: MotionChoice = $derived(this.motionInUse.level);
  /** Nothing moves: the still looks. */
  readonly reducedMotion: boolean = $derived(this.motion === 'none');
  /** What moves for atmosphere runs too: the loops calm.css stops, and the parts that run from code. */
  readonly atmosphere: boolean = $derived(this.motion === 'all');
  /** A demo's beat (`&bpm=`, development and demos only: main.ts), while the feed sends none (`mark-bob`). */
  demoBpm = $state<number | null>(null);
  hidden = $state(false);
  /** Kernels that just dropped in ("cardId:songId"): the mark-in animation (a ✗ stamping, in the Desgraciat round). */
  freshMarks = $state.raw<ReadonlySet<string>>(new Set());
  /** Desgraciat round: the cards falling right now (`card-fall`), each with its place in the 120 ms stagger. */
  falls = $state.raw<ReadonlyMap<number, number>>(new Map());
  /** Desgraciat round: it just started, so the playing cards stand up (`stand-up`). */
  standUp = $state(false);
  /** The connection strip (offline, reconnecting, connected), stepped on every feed update and clock tick. */
  banner = $state.raw<BannerState>(NO_BANNER);
  /** The Check's ribbon (D315, D316: the Check and its result, on every phone; logic/ribbon.ts), or null. */
  ribbon = $state.raw<Ribbon | null>(null);
  /** Info's tab when it last closed, kept in this tab's sessionStorage (the user, 4 Dec 2026); Horari at first. */
  infoTab = $state<InfoTab>('horari');
  /**
   * Orders turned ready (or on their way) whose moment waits for the game's quiet (UX.md § 5.4): until it plays, the
   * live order pill keeps their last look and the drawers' banner stays away, so the pill's green, its alert, the
   * ding-dong and the buzz land as one beat.
   */
  readyHeld = $state.raw<ReadonlySet<string>>(new Set());
  /**
   * The live order pill's alerts (an attention alert rings until the player looks), its orders just ended, and the status
   * region's sentence (UX.md § 5.2–§ 5.3).
   */
  readonly pill = new OrderPillState({ beat: (alert) => this.orderBeat(alert.event), quiet: () => this.quietWindows(), hidden: () => this.hidden });

  // ---- derived ------------------------------------------------------------------------------------------
  /** planOf's plan, dressed by a demo feed (DemoFeed.dressPlan); a closure, as `feed` is set in the constructor. */
  plan = $derived.by(() => viewPlan(this.state, this.feed));
  round = $derived(currentRound(this.state));
  scene = $derived(this.state?.scene ?? 'before');
  focusRound = $derived(focusRoundNumber(this.state));
  /** The kind of the round the screens talk about ('desgraciat' names it "Quina del Desgraciat"). */
  focusKind = $derived(roundKindOf(this.focusRound, this.state, this.plan));
  /** The current round is the Desgraciat one: the cards stand or sit, and nothing is near a win. */
  desgraciat = $derived(isDesgraciat(this.round));
  latest = $derived(latestLanding(this.round));
  /** The beat of the song heard now (`mark-bob`, `bulb-beat`), or null: the feed's `beat`, or a demo's `&bpm=`. */
  beat = $derived(songBeat(this.state, this.latest, this.demoBpm));
  /** Every beat-driven animation's pulse, following `beat` through every change (device/pulse.svelte.ts). */
  readonly pulse = new BeatPulse();
  // Switching tabs saves a new preferences object but keeps the same cards.
  // Stop that update here instead of rebuilding every grid and marker.
  private savedCards = $derived(this.data.cards);
  views = $derived(cardViews(this.savedCards, this.catalog, this.round));
  marksBySong = $derived(markedIdentities(this.views));
  /** The printed card types' names and colours, from card-types.json (knownCardTypes). */
  cardTypes = $derived(knownCardTypes(this.catalog?.cardTypes));
  playingViews = $derived(this.views.filter((v) => v.valid));
  restingViews = $derived(this.views.filter((v) => !v.valid));
  /** Every song on the cards that play this round. */
  playingSongs = $derived(songsOnCards(this.playingViews));
  /** Cartrons collapses the playing cards into tiles (§8 Y2, option A): 2+ of them play, in every round (logic/collapsed.ts). */
  tiles = $derived(showsTiles(this.playingViews.length));
  /**
   * The presenters' setting: the tiles announce a Line or a Quina («LÍNIA!», «QUINA!»). The one place it is read
   * (`PublicState.announceWins`, default on: logic/collapsed.ts `announceWinsOf`).
   */
  announceWins = $derived(announceWinsOf(this.state));
  araView = $derived(araViewFor({ session: this.araSession, saved: this.data.araView, cardCount: this.data.cards.length }));
  /** The Celebration in the scene (the projector's; no screen on the phones, D315): its key plays the celebrate cue. */
  celebration = $derived(celebrationOf(this.state));
  /** The ribbon shows a result (red or green), not only «Comprovant». */
  ribbonResult = $derived(this.ribbon !== null && this.ribbon.result !== 'pending');
  /** Something covers the home (a drawer, the Check): the tiles' peek waits (`tile-peek`). */
  homeCovered = $derived(this.drawers.length > 0 || this.scene === 'check');
  /** Offline: the normal screen stays usable, greyed under the strip. */
  offline = $derived(this.banner.banner === 'offline');
  /** The home is drawn: a state is on screen, or the phone opened with none and says «Sense connexió» (its cards from
   * the static card data, with no round: logic/status.ts `homeShown`). Else the empty sky (D225). */
  home = $derived(homeShown(this.state, this.banner.banner));
  /** The presenters' technical pause: the meditating nino in the drum's place. */
  paused = $derived(pauseOn(this.state));
  /** In a Break, its page in Historial | Cartrons' place (Q38, logic/break.ts), and in the Intro of every round after
   *  the first; null otherwise. */
  /** The cards' prices on comandes now (packages/ui/data/card-prices.ts), or null: no price shows. */
  cardPrices = $state.raw<CardPrices | null>(null);
  private readonly prices: CardPricesFeed | null;
  /** The Break page was showing at the last step, and the round then (`stepPrices`). */
  /** When the Break page asks for the prices next, or null while it doesn't show (pricesAskAt). */
  private pricesAskAtMs: number | null = null;
  breakPage = $derived(breakPageOf(this.state, this.plan, this.catalog, this.data.cards, this.cardPrices));
  /** A round's Intro, before its Shuffle (the presenters speaking): the first round keeps the welcome, the others the
   *  Break page (logic/break.ts introLook); null otherwise. */
  intro = $derived(introLook(this.state, this.plan));
  /** When the plan says the night's first round starts (the doors' welcome and the header's countdown), or null. */
  nightStartMs = $derived(this.plan?.schedule.startAtMs ?? null);
  /** The latest landing is on a card that plays this round (not in the Desgraciat round): the gold your-song look
   * until the next Spin starts (ANIMATIONS.md `your-song`, D74). */
  yourSong = $derived(
    yourSongOf({
      scene: this.scene,
      paused: this.paused,
      offline: this.offline,
      round: this.round,
      latest: this.latest,
      spin: this.state?.spin ?? null,
      songs: this.playingSongs,
      nowMs: this.cloudNow,
    }),
  );
  soundsOn = $derived(soundsOn(this.data, this.state?.soundsDefault ?? true));
  heat = $derived(heatShown(this.heatSamples, this.cloudNow));
  /** No round is on (the Break, an Intro, the end, the doors): the bulbs are calm decoration, cooling if they were hot. */
  heatCalm = $derived(!heatInScene(this.scene));
  /** A game is live: the screen is kept on (logic/awake.ts, §8 Y4). */
  awake = $derived(gameLive(this.state));
  /** The open orders being paid on the bank's side now (P6: «Pagant»), as one string: the pill only follows its changes. */
  #paying = $derived.by(() => this.ordering.store?.payingKey(this.localNow) ?? '');
  /** A real, quiet intro, never doors, a regular break or a shuffle. The first welcome is for all cards.
   *  Later, use the incoming round's side and type. During catalogue load the home assumes every card
   *  plays, so verify there is a printed card before offering anything. */
  songNoticeIntro = $derived.by(() => {
    const state = this.state;
    if (!this.intro || !state?.gameId || state.gameId !== this.data.gameId || !state.link.online || !this.connection.online ||
        this.offline || this.paused || this.homeCovered || this.legacy || this.toast || this.highlightCard || state.notice ||
        this.ordering.store?.busy || this.#paying || this.livePill) return null;
    const cards = this.breakPage?.playing ?? this.savedCards;
    return cards.some(card => this.catalog?.cards.has(card.id)) ? `${state.gameId}/${this.focusRound}` : null;
  });
  // Leave this intro clear after dismissing. The install action remains available in settings.
  installHidden = $derived.by(() => this.data.installHidden || (this.intro !== null && (this.data.songNoticeSeen || this.songs.canSuggest)));

  noteSongNotice(): void {
    if (!this.data.songNoticeSeen) this.saveData({ ...this.data, songNoticeSeen: true }, false);
  }

  /**
   * The live order pill (UX.md § 5.2): the order to act on first (or the one whose alert is open), its words while the
   * alert is open, and how many more are open; null while no order is live (then «+ Cartró» is back). An order whose
   * moment waits for the game's quiet keeps its look from before (`readyHeld`).
   */
  livePill: LivePill | null = $derived.by(() => {
    const store = this.ordering.store;
    if (!store) return null;
    const open = store.openOrders;
    const ended = [...this.pill.endings.values()]
      .filter(({ order }) => !open.some((o) => o.id === order.id))
      .map(({ order, kind }) => ({ order: store.order(order.id) ?? order, ending: kind }));
    const pick = pickPill([...open.map((order) => ({ order, ending: null })), ...ended], this.pill.alerted);
    if (pick === null) return null;
    const { order, ending } = pick.lead;
    const view = pillView(order, { ending, paidHere: store.paidHere.has(order.id), paying: this.#paying.split(' ').includes(order.id) });
    if (view === null) return null;
    const held = this.readyHeld.has(order.id);
    const alert = this.pill.open;
    const news = !held && alert !== null && alert.orderId === order.id ? eventNews(order, alert.event, alert.lines) : null;
    const sticky = news !== null && this.pill.sticky;
    const waiting = sticky ? this.pill.waiting : 0;
    const making = PILL_LOOK.making;
    const shown: PillView = held ? { ...view, moment: 'making', color: making.color, pattern: making.pattern, word: making.word } : view;
    return {
      view: sticky ? { ...shown, label: attentionLabel(order, news, waiting) } : shown,
      news,
      more: pick.more,
      sticky,
      waiting,
      ringing: sticky && this.pill.ringing,
      beams: sticky && alert !== null && beamsWhile(alert.event),
      played: this.pill.played?.orderId === order.id ? this.pill.played : null,
    };
  });
  /**
   * The pill the home shows (UX.md § 5.2): the live one; while a drawer covers the home, the one it covered, as it was
   * (the user, 4 Dec: "i want the drawer to cover (so it becomes hidden) the order pill. so the pill is in the same place
   * when i open the drawer and when i close it (exept if it expanded, or finished fo course)"). What changed meanwhile (a
   * new pill, an alert, its end) plays with its own transition once the home shows again. «+ Cartró» follows it too.
   */
  homePill: LivePill | null = $derived(this.#covering === null ? this.livePill : this.#covering.pill);
  /** A drawer covers the home's pill (its beams and puffs wait). */
  pillCovered: boolean = $derived(this.#covering !== null);
  /** Root data-state: what the whole screen is in. */
  screenState = $derived(this.offline ? 'offline' : this.paused ? 'pause' : this.state ? 'live' : 'connecting');

  // ---- wiring -------------------------------------------------------------------------------------------
  private readonly feed: PlayerFeed;
  private readonly storage: PlayerStorage;
  private readonly sounds: Sounds;
  private readonly loadCatalog: () => Promise<Catalog>;
  private lastFeedback: FeedbackSnapshot | null = null;
  private stops: (() => void)[] = [];
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;
  private freshTimer: ReturnType<typeof setTimeout> | null = null;
  private standUpTimer: ReturnType<typeof setTimeout> | null = null;

  /** Installing the app (D221): Ajustos's row and the home's InstallPrompt read `install.offer`. */
  readonly install: InstallState;
  /** Ajustos › Notificacions's song pushes: their link to the cloud follows the cards. */
  readonly songs: SongPush;
  /** Ordering from the bar (D401): the config, the store once it's on, the bar drawer's pages. */
  readonly ordering: OrderingShell;
  private ribbonChangedAtMs: number | null = null;
  /** The pill's info alert held back by a drawer that was open (or leaving) when it came: its order, its event, when. */
  private pendingAlert: { readonly orderId: string; readonly event: PillEvent; readonly lines: readonly string[]; readonly atMs: number } | null = null;

  constructor({ feed, storage, sounds, loadCatalog, edition = PLAYER_CONFIG.edition, initialState = null, bootStore = null, install = new InstallState(), songs = new SongPush(edition), ordering, cardPricesUrl = null }: PlayerAppOptions) {
    const prices: CardPricesFeed | null = cardPricesUrl === null ? null : new CardPricesFeed(cardPricesUrl, PLAYER_CONFIG.cardPrices, () => (this.cardPrices = prices?.prices ?? null));
    this.prices = prices;
    this.install = install;
    this.songs = songs;
    this.feed = feed;
    this.storage = storage;
    this.sounds = sounds;
    this.loadCatalog = loadCatalog;
    const loaded = storage.load(edition);
    this.data = loaded.data;
    this.savedData = loaded.outcome;
    this.bootStore = bootStore;
    this.infoTab = readInfoTab(bootStore);
    this.state = initialState;
    this.motionMode = initialState?.phoneMotion ?? 'free';
    this.sounds.enabled = this.soundsOn;
    // Where the player is (a table or a typed place) is their data (logic/storage.ts), read and written by ordering
    // through this port.
    const app = this;
    this.ordering = ordering({
      get destination() {
        return destinationOf(app.data);
      },
      set: (destination) => this.saveData(setDestination(this.data, destination), false),
    });
    // The game's moments come first: ordering's cues wait for these windows (device/cue-wait.ts).
    sounds.quiet = () => this.quietWindows();
  }

  private readonly bootStore: StorageLike | null;
  /** What the phone had saved for the app as it opened (a printed QR's report says it: new players or returning). */
  private readonly savedData: LoadOutcome;

  /** The first state is painted: let transitions run again two frames later (after that paint has happened). */
  private settle(): void {
    if (!this.booting) return;
    if (typeof requestAnimationFrame !== 'function') {
      this.booting = false;
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(() => (this.booting = false)));
  }

  /** Start following the feed, the clock, the catalogue and other tabs. Returns a stop function. */
  start(): () => void {
    // A state saved by this tab opens the app quietly, as the first snapshot after opening would (no cues).
    if (this.state) {
      this.react();
      this.stepBanner();
      this.stepRibbon();
      this.settle();
    }
    this.feed.setCards(this.data.cards.map((c) => c.id));
    void this.songs.start(this.data.cards);
    this.stops.push(this.feed.subscribe((update) => this.onFeed(update)));
    this.feed.start();
    const tick = setInterval(() => {
      if (this.hidden) return;
      this.localNow = Date.now();
      this.cloudNow = this.feed.now();
      this.stepBanner();
      this.stepRibbon();
      this.stepPulse();
      this.stepPrices();
    }, PLAYER_CONFIG.tickMs);
    this.stops.push(() => clearInterval(tick));
    this.stops.push(() => this.pulse.stop());
    void this.fetchCatalog(0);
    this.stops.push(this.ordering.start());
    this.stops.push(this.followOrders());
    this.stops.push(() => this.pill.stop());
    if (typeof window !== 'undefined') {
      const onStorage = (e: StorageEvent) => {
        if (this.storage.isOurKey(e.key)) {
          this.data = this.storage.load(this.data.edition).data;
          this.sounds.enabled = this.soundsOn;
        }
      };
      const clearSongs = () => {
        if (this.feed.kind !== 'demo' && !document.hidden) void closeNotifications(SONG_PUSH_TAG);
      };
      this.hidden = document.hidden;
      clearSongs();
      const onVisibility = () => {
        clearSongs();
        this.hidden = document.hidden;
        if (!this.hidden) {
          this.localNow = Date.now();
          this.cloudNow = this.feed.now();
          this.stepBanner();
          this.stepRibbon();
          // An attention alert still waiting plays once more (UX.md § 5.3).
          this.pill.visible();
        }
      };
      const onFirstTap = () => this.sounds.unlock();
      window.addEventListener('focus', clearSongs);
      window.addEventListener('storage', onStorage);
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('pointerdown', onFirstTap, { passive: true });
      this.stops.push(() => {
        window.removeEventListener('focus', clearSongs);
        window.removeEventListener('storage', onStorage);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pointerdown', onFirstTap);
      });
    }
    return () => {
      this.feed.stop();
      for (const stop of this.stops) stop();
      this.stops = [];
    };
  }

  /** What the link that opened the app asks for. */
  openRoute(route: Route): void {
    const printed = printedQrOf(route);
    if (printed !== null) void this.reportQrOpened(printed);
    if (route.kind === 'card') {
      const error = this.addCard(route.cardId, false);
      if (error === S.addError.duplicate(route.cardId)) this.seeCard(route.cardId);
      else if (error) this.showToast(error);
    } else if (route.kind === 'legacy' || route.kind === 'otherEdition') {
      this.legacy = route;
    } else if (route.kind === 'table') {
      void this.arriveAtTable(route.tableId);
    } else if (route.kind === 'venueQr') {
      this.openVenueQr(route);
    } else if (route.kind === 'order') {
      void this.openOrderLink(route.orderId, route.payment);
    }
  }

  /**
   * Tell the cloud's activity log which printed QR opened the app (U303; logic/qr-opened.ts): what the phone had before
   * the link saves anything, then, once ordering's first answer is in, whether ordering is on. The feed sends it once
   * connected (CloudFeed.report).
   */
  private async reportQrOpened(printed: PrintedQrOpen): Promise<void> {
    const atMs = Date.now();
    const before = { savedData: this.savedData, cards: this.data.cards.length, destination: destinationOf(this.data) };
    await this.ordering.ready();
    const after = { standalone: this.install.standalone, installed: this.install.installed, ordering: this.ordering.on };
    this.feed.report?.(qrOpenedReport(printed, before, after), atMs);
  }

  /**
   * A printed QR that isn't a table's (logic/venue-qr.ts; the user, 9 Dec). None saves a table or says anything about
   * one (never «No trobem aquesta taula»): a player outside the tent or in a corner has no table to save.
   * - `menu`, the bar's price poster ("on the barra i also want a QR to order from the phone"): with ordering on, the bar
   *   drawer opens on Menú, as a table's QR opens it (Q5's (a)); with ordering off, the home, silently.
   * - `outside` («Exterior», the open area beside the tent; it replaced the bar's QRs on 10 Dec) and `spare`: there for
   *   players to discover and open the app, so for now its home ("for now it would not do anything special", said of
   *   the bar's). A kind that should do more gets its own case here.
   */
  private openVenueQr(route: Extract<Route, { kind: 'venueQr' }>): void {
    switch (route.qrKind) {
      case 'menu':
        void this.openMenuQr();
        return;
      case 'outside':
      case 'spare':
        return;
    }
  }

  /** The price poster's QR: the bar's menu once the config says ordering is on. */
  private async openMenuQr(): Promise<void> {
    await this.ordering.ready();
    if (this.ordering.store) this.openBar({ kind: 'tab', tab: 'menu' });
  }

  /**
   * A table's QR (D406; UX.md § 4.8), its printed code's comandes id or the id itself: with ordering on, the bar drawer opens on Menú at once (Q5's (a)) while the id
   * is checked against the event's tables and saved (the menu's chip stamps in: `table-saved`, the `added` cue and
   * buzz); an id that isn't the event's saves nothing («No trobem aquesta taula»). With ordering off, a table id is
   * saved for later («Taula desada»). A card's QR and a table's are separate: the table never replaces a card.
   */
  private async arriveAtTable(raw: string): Promise<void> {
    await this.ordering.ready();
    if (this.ordering.store) this.openBar({ kind: 'tab', tab: 'menu' });
    const arrival = await this.ordering.arriveAtTable(raw);
    switch (arrival.kind) {
      case 'unknown':
        // With the bar drawer open, its menu says it (store.arrival): a toast would sit under the drawer.
        if (!this.drawers.some((d) => d.kind === 'bar')) this.showToast(O.tableUnknown);
        return;
      case 'saved':
        this.sounds.play('added');
        this.ordering.live?.haptic('tableSaved');
        return;
      case 'savedForLater':
        this.showToast(O.tableSaved);
        return;
    }
  }

  /**
   * An order's notification (`?order=<id>`), or the bank's page sending the player back (`?payment=ok|ko&orderId=<id>`,
   * P6: its outcome kept with the order first): its page, if it's this phone's; else the orders.
   */
  private async openOrderLink(orderId: string, payment: 'ok' | 'ko' | null): Promise<void> {
    await this.ordering.ready();
    const store = this.ordering.store;
    if (!store) return;
    await store.loadOrders();
    if (payment !== null && store.order(orderId) !== null) store.bankReturned(orderId, payment);
    this.openBar(store.order(orderId) ? { kind: 'order', orderId } : { kind: 'tab', tab: 'orders' });
  }

  /**
   * The bar drawer, on `target` (the corner: Comandes while an order is open, else Menú). Open already (a push,
   * the drawers' banner), the drawers over it close and it goes there; from another drawer (its banner), the stack
   * closes and the bar drawer opens. `from` is where it grows out of: the corner, or the pill at the bottom's centre
   * (the user, 4 Dec: "it should come from the bottom center … because of the pill position").
   */
  openBar(target: BarTarget = { kind: 'auto' }, from: 'corner' | 'pill' = 'corner'): void {
    if (!this.ordering.store) return;
    // Opened: a cancel on the pill has been seen, and its alert ends.
    if (target.kind === 'order') this.pill.forget(target.orderId);
    // The corner while an alert waits for the player (a cancel leaves no order open): Comandes, where they see it.
    if (target.kind === 'auto' && this.pill.sticky) target = { kind: 'tab', tab: 'orders' };
    const at = this.drawers.findIndex((d) => d.kind === 'bar');
    if (at >= 0) {
      this.drawers = this.drawers.slice(0, at + 1);
      this.ordering.navigate(target, false);
      return;
    }
    this.ordering.navigate(target, true);
    if (this.drawers.length) this.drawers = [];
    this.open(from === 'pill' ? { kind: 'bar', from } : { kind: 'bar' });
  }

  /** Info's tab on screen: the next opening goes back to it (logic/drawers.ts readInfoTab). */
  noteInfoTab(tab: InfoTab): void {
    this.infoTab = tab;
    saveInfoTab(this.bootStore, tab);
  }

  /** An ordering cue (it waits for the game's quiet: device/sounds.ts, cue-wait.ts). */
  cue(cue: OrderCue): void {
    this.sounds.play(cue);
  }

  /**
   * The windows the game keeps for itself on this page's clock (UX.md § 5.4): 1.5 s either side of a landing (the
   * Spin's coming one and the latest), your-song's flash, the Check's ribbon rising, and a valid Check's green ribbon
   * for its first 3 s.
   */
  quietWindows(): QuietWindow[] {
    const cloudAhead = this.feed.now() - Date.now();
    const lands = [this.state?.spin?.landAtMs ?? null, this.latest?.atMs ?? null].filter((ms): ms is number => ms !== null).map((ms) => ms - cloudAhead);
    const windows = landingWindows(lands);
    if (this.yourSong) {
      const from = this.yourSong.atMs - cloudAhead;
      windows.push({ fromMs: from, toMs: from + YOUR_SONG_QUIET_MS });
    }
    if (this.ribbonChangedAtMs !== null) {
      const keep = this.ribbon?.result === 'valid' ? CELEBRATION_QUIET_MS : RIBBON_QUIET_MS;
      windows.push({ fromMs: this.ribbonChangedAtMs, toMs: this.ribbonChangedAtMs + keep });
    }
    return windows;
  }

  /** What the bar's screens use of the app (ordering/screens/types.ts). */
  get orderingHost(): OrderingHost {
    const app = this;
    return {
      cue: (cue) => app.cue(cue),
      get soundsOn() {
        return app.soundsOn;
      },
      toggleSounds: () => app.toggleSounds(),
      get reducedMotion() {
        return app.reducedMotion;
      },
      openInstall: () => app.open({ kind: 'install' }),
      openCardScan: () => app.open({ kind: 'pad', scan: true }),
      quietWindows: () => app.quietWindows(),
    };
  }

  /**
   * The home's view of a live order (UX.md § 5.2, § 5.3; logic/pill-alerts.ts): each change of an order is one event, and
   * each event is one beat, after the game's quiet window (at most 4 s): the pill's alert opening, the event's own sound
   * and Android buzz, and the status region's sentence. An event that asks for the player (a pickup ready, whole or a
   * part; the bar's cancel) keeps the pill open and rings (every 10 s, then 30 s, up to 5 min: ringer.ts) until they look:
   * a tap on the pill, that order's page or Comandes in the bar drawer (`seenInBar`), or until the order stops asking by
   * itself (`stillAsks`: a member brings it, it's turned into a delivery, handed over, undone), which then says its new
   * state as news. The rest is news: 3 s, then it folds. The whole handover is its ✓ for 3 s, silent. A cancel
   * or an expiry its own Order page shows plays there (OrderScreen). Hidden, only what asks is kept: it plays when the
   * page shows again (the push notification says it meanwhile).
   */
  private followOrders(): () => void {
    return $effect.root(() => {
      $effect(() => {
        const store = this.ordering.store;
        if (!store) return;
        return store.onOrderChange((change) => this.orderMoment(change));
      });
      // Looking counts: the bar drawer showing an order (its page, or every order on Comandes) ends their alerts.
      $effect(() => {
        if (!this.drawers.some((d) => d.kind === 'bar') || this.pill.attention.length === 0) return;
        const seen = seenInBar(this.ordering.bar);
        untrack(() => {
          if (seen.all) this.pill.acknowledgeAll();
          else if (seen.orderId !== null) this.pill.acknowledge(seen.orderId);
        });
      });
    });
  }

  private orderMoment({ order, previous }: OrderChange): void {
    // An alert the order no longer asks for ends by itself, sound and buzz at once, no tap needed.
    const stopped = this.pill.orderChanged(order);
    const event = pillEventOf(order, previous) ?? (stopped ? infoAfterAttention(order) : null);
    if (event === null) return;
    if (event === 'handedOver') this.pill.end(order, 'handedOver');
    if (event === 'cancelled' || event === 'expired') {
      // Its own page says it (and plays its notes and knock).
      if (this.ordering.store?.viewing === order.id) return;
      this.pill.end(order, 'cancelled');
    }
    if (this.hidden) {
      if (ALERT_KIND[event] === 'attention') this.pill.raise(order, event, false);
      return;
    }
    const id = order.id;
    const held = HELD_EVENTS.has(event);
    const lines = event === 'backToMaking' ? undoneLines(order, previous) : [];
    if (held) this.readyHeld = new Set([...this.readyHeld, id]);
    this.whenQuiet(() => {
      if (held) this.readyHeld = new Set([...this.readyHeld].filter((other) => other !== id));
      this.alertPill(id, event, lines);
    });
  }

  /** An event's sound and Android buzz, once (its cue waits for the game's quiet by itself: device/sounds.ts). */
  private orderBeat(event: PillEvent): void {
    const { cue, haptic } = EVENT_FEEDBACK[event];
    if (cue !== null) this.cue(cue);
    if (haptic !== null) this.ordering.live?.haptic(haptic);
  }

  /**
   * The beat of an order's event: its sound and buzz, its effect on the pill (`played`: PILL_EFFECT), and the pill's
   * alert. The pill is the home's: a drawer covers it (the user, 4 Dec), and the drawer's banner says what's ready. An
   * attention alert opens whatever is on screen (it waits under the drawer and is there on the home until the player
   * looks); an info alert only on the home: with a drawer still there it waits, and if the drawers go within
   * ALERT_AFTER_DRAWER_MS (they were leaving) it plays then. What changed under a drawer plays on the pill once the home
   * shows again (App.svelte holds the pill's look while covered).
   */
  private alertPill(orderId: string, event: PillEvent, lines: readonly string[] = []): void {
    const order = this.ordering.store?.order(orderId) ?? this.pill.endings.get(orderId)?.order;
    if (!order) return;
    if (this.hidden) {
      if (ALERT_KIND[event] === 'attention') this.pill.raise(order, event, false);
      return;
    }
    if (this.pendingAlert?.orderId !== orderId || this.pendingAlert.event !== event) {
      this.orderBeat(event);
      this.pill.play(orderId, event);
    }
    if (!opensPill(event)) return;
    if (ALERT_KIND[event] === 'info' && this.drawers.length > 0) {
      this.pendingAlert = { orderId, event, lines, atMs: Date.now() };
      return;
    }
    this.pendingAlert = null;
    this.pill.raise(order, event, true, lines);
  }

  /** The drawers are gone: an info alert they held back a moment ago opens now (its sound has played). */
  private drawersGone(): void {
    const pending = this.pendingAlert;
    if (pending !== null && Date.now() - pending.atMs <= ALERT_AFTER_DRAWER_MS) this.alertPill(pending.orderId, pending.event, pending.lines);
    this.pendingAlert = null;
  }

  /** Runs `then` once the game is quiet (UX.md § 5.4), or after MOMENT_PATIENCE_MS anyway. */
  private whenQuiet(then: () => void): void {
    const now = Date.now();
    const start = cueStart(now, READY_BEAT_MS, this.quietWindows(), now + MOMENT_PATIENCE_MS) ?? now + MOMENT_PATIENCE_MS;
    const wait = start - now;
    if (wait <= 0) then();
    else setTimeout(then, wait);
  }

  // ---- actions (components call these) ------------------------------------------------------------------
  /** The tiles' teaching (T3) has gone one step further on this phone: the peek has run, or a tile was tapped. */
  noteTilesTaught(step: 'peeked' | 'tapped'): void {
    const next = setTilesTaught(this.data, step);
    if (next !== this.data) this.saveData(next, false);
  }

  /** The home's «Instal·la l'app» hidden for good on this phone (Q22); a toast says where it still is (Ajustos). */
  hideInstall(): void {
    this.saveData(setInstallHidden(this.data), false);
    this.showToast(S.installHiddenToast);
  }

  /** Ara's Historial | Cartrons switch: remembered on this device. */
  selectAraView(view: AraView): void {
    this.araSession = null;
    this.saveData(setAraView(this.data, view), false);
  }

  /** Open a drawer over whatever is open (ANIMATIONS.md `drawer-open`, `drawer-stack`). */
  open(drawer: Drawer): void {
    // The trigger played its press (its release gives way): the drawer's own sound as it starts to move.
    touchRelease('drawerOpen');
    // A drawer covers the pill (the user, 4 Dec): an info alert open on the home folds.
    this.pill.fold();
    this.drawers = pushDrawer(this.drawers, drawer);
  }

  /** Close the top drawer ("‹", the back gesture, a swipe down): the one under it comes back. */
  closeTop(): void {
    this.drawers = popDrawer(this.drawers);
    if (this.drawers.length === 0) this.drawersGone();
  }

  setPadTyping(typing: boolean): void {
    this.padTyping = typing;
  }

  /** Close every drawer (✕ on a stacked drawer): back to the home screen. */
  closeAll(): void {
    this.drawers = [];
    this.drawersGone();
  }

  /** Move a card in the player's list (Ajustos, the grip): the home screen shows them in this order. */
  moveCard(id: number, to: number): void {
    const next = moveCard(this.data, id, to);
    if (next !== this.data) this.saveData(next, false);
  }

  /**
   * Add a card by number, with the icon and the name the pad gave it. With `checkCatalog`, a number that isn't a
   * printed card is refused (the pad); a scanned link is trusted. Returns the error to show, or null. `inPad`: the pad
   * saved it and stays open to confirm and ask for another (`pad-saved`, §8 Y3), so no toast and no trip home yet.
   */
  addCard(id: number, checkCatalog = true, identity?: number, name = '', inPad = false): string | null {
    if (checkCatalog && this.catalog && !this.catalog.cards.has(id)) return S.addError.unknown(id);
    const result = addCard(this.data, id, Date.now(), identity);
    if (!result.ok) return result.reason === 'duplicate' ? S.addError.duplicate(id) : result.reason === 'full' ? S.addError.full(PLAYER_CONFIG.maxCards) : S.addError.invalid;
    this.saveData(name ? renameCard(result.data, id, name) : result.data);
    if (inPad) {
      this.sounds.play('added');
      vibrate(PLAYER_CONFIG.vibrateAdded);
      return null;
    }
    // Added (board "afegir cartró: casos especials", the third frame): straight to the cards, never back to the
    // drawers it was opened from, with the new card ringed and a green toast with its icon.
    this.showToast(S.added(id), result.card.color);
    this.seeCard(id);
    return null;
  }

  /** One of the player's cards on the home screen ("Veure'l" in the pad): every drawer closes, the cards view
   * shows, and that card is ringed for a moment. */
  seeCard(id: number): void {
    this.drawers = [];
    this.showCards();
    this.highlightCard = id;
    if (this.highlightTimer) clearTimeout(this.highlightTimer);
    this.highlightTimer = setTimeout(() => (this.highlightCard = null), PLAYER_CONFIG.toastMs);
  }

  removeCard(id: number): void {
    this.saveData(removeCard(this.data, id));
    this.closeTop();
  }

  /** The card's edit drawer («Editar»): its number, its name and its icon. Returns the error to show, or null. */
  editCard(id: number, to: number, name: string, identity: number): string | null {
    const moved = renumberCard(this.data, id, to, this.catalog?.cards ?? null);
    if (!moved.ok) return moved.reason === 'duplicate' ? S.addError.duplicate(to) : moved.reason === 'unknown' ? S.addError.unknown(to) : S.addError.invalid;
    this.saveData(setIdentity(renameCard(moved.data, to, name), to, identity));
    this.closeTop();
    return null;
  }

  toggleSounds(): void {
    const on = !this.soundsOn;
    this.sounds.unlock();
    this.saveData(setSounds(this.data, on));
    this.sounds.enabled = on;
    // The switch plays its own sound (only turning on); the buzz comes either way (R4), as the delegate's would.
    buzz();
    if (on) touchTap('switchOn');
  }

  /** "Esborrar dades": everything of this app on this phone goes (ordering's cart and customer too); the app starts fresh. */
  wipeData(): void {
    this.storage.clear();
    this.ordering.store?.wipe();
    this.data = emptyData(this.data.edition);
    this.sounds.enabled = this.soundsOn;
    this.storage.save(this.data);
    this.feed.setCards([]);
    this.resetFeedback();
    this.drawers = [];
    this.araSession = null;
    this.showToast(S.wiped);
  }

  dismissLegacy(): void {
    this.legacy = null;
  }

  /** Ajustos › «Animacions». */
  setMotion(motion: MotionChoice | null): void {
    this.motionSlowed = false;
    this.saveData(setMotion(this.data, motion), false);
  }

  // ---- internals ----------------------------------------------------------------------------------------
  /** A card was just added (or its link opened, or «Veure'l»): the home screen with the cards, remembered as the open
   *  view like a tap on the switch, so coming back to the app (or a reload after the phone discarded the page) opens
   *  on the cards again (the user, 4 Dec: "it should remember the open tab and go back to it"). */
  private showCards(): void {
    this.araSession = null;
    this.saveData(setAraView(this.data, 'cartrons'), false);
  }

  /** The connection strip follows the feed and the clocks (assigned only when it changes). */
  private stepBanner(): void {
    const next = nextBanner(this.banner, { state: this.state, connection: this.connection, localNowMs: this.localNow, cloudNowMs: this.cloudNow });
    if (next === this.banner) return;
    this.banner = next;
    // Opened with no state and the feed never came: the home now shows the phone's cards (`home`), on Cartrons for
    // this visit, and as the first screen painted, the transitions run again after it (drawers slide as usual).
    if (this.state === null && next.banner === 'offline') {
      if (this.data.cards.length) this.araSession = 'cartrons';
      this.settle();
    }
  }

  private onFeed({ state, connection }: FeedUpdate): void {
    this.connection = connection;
    this.localNow = Date.now();
    this.cloudNow = this.feed.now();
    if (state !== this.state) {
      const first = this.state === null && state !== null;
      const from = this.state?.scene ?? null;
      if (state) {
        this.motionMode = state.phoneMotion ?? 'free';
        if (state.gameId !== this.state?.gameId || this.motionMode !== 'auto') this.motionSlowed = false;
      }
      this.state = state;
      this.sounds.enabled = this.soundsOn;
      if (state) {
        this.noteState(state, from);
        saveBootState(this.bootStore, this.data.edition, state, Date.now());
      }
      if (first) this.settle();
      this.react();
    }
    this.stepBanner();
    this.stepRibbon();
    this.stepPulse();
    this.stepPrices();
  }

  /**
   * The cards' prices are asked only while they can show: as the Break page shows (it carries the coming round's), and
   * every `refreshMs` while it shows on a visible page. As a Break begins, the whole room's pages show at once, so each
   * phone waits a random part of `spreadMs` (pricesAskAt); a price heard before that and too old by now goes at once.
   */
  private stepPrices(): void {
    if (!this.prices) return;
    const { refreshMs, spreadMs } = PLAYER_CONFIG.cardPrices;
    const shown = this.breakPage !== null && !this.hidden;
    const sinceMs = this.state?.interval?.sinceMs;
    const nowMs = Date.now();
    if (shown && this.pricesAskAtMs === null) this.prices.settle();
    this.pricesAskAtMs = pricesAskAt({ shown, askAtMs: this.pricesAskAtMs, nowMs, roomMs: sinceMs === undefined ? null : this.cloudNow - sinceMs, spreadMs, random: Math.random() });
    if (this.pricesAskAtMs === null || nowMs < this.pricesAskAtMs) return;
    this.pricesAskAtMs = nowMs + refreshMs;
    void this.prices.refresh();
  }

  /**
   * The pulse hears the beat on every feed update and clock tick (the clock's offset moves it a little; the same grid
   * within a few ms changes nothing), once the feed is live (logic/beat.ts heardBeat): the first beat heard after the
   * page's load or a link lost is taken at once, on its grid; with the laptop's link lost, the idle pulse.
   */
  private stepPulse(): void {
    const heard = heardBeat({ feedOnline: this.connection.online, state: this.state, beat: this.beat });
    if (heard === null) {
      this.pulse.forget();
      return;
    }
    const localNowMs = Date.now();
    const offsetMs = this.cloudNow - this.localNow;
    this.pulse.hear(pulseGrid(heard.beat, { offsetMs, localNowMs, timelineNowMs: performance.now() }), localNowMs + offsetMs);
    if (!heard.known) this.pulse.forget();
  }

  /** The Check's ribbon follows the feed and the clock (logic/ribbon.ts; assigned only when it changes). */
  private stepRibbon(): void {
    const next = nextRibbon(this.ribbon, this.state, this.cloudNow);
    if (next === this.ribbon) return;
    if (next?.result !== this.ribbon?.result || (next === null) !== (this.ribbon === null)) this.ribbonChangedAtMs = Date.now();
    this.ribbon = next;
  }

  /** Edition, Game and Heat bookkeeping for a new public state. */
  private noteState(state: PublicState, from: PublicState['scene'] | null): void {
    let data = this.data;
    const edition = noteEdition(data, state.edition);
    data = noteGame(edition.data, state.gameId);
    if (data !== this.data) this.saveData(data, false);
    if (edition.wiped) this.resetFeedback();
    this.heatSamples = nextHeatSamples(this.heatSamples, from, state, this.cloudNow);
  }

  /** Sounds, vibration, the mark-in cells, the falls and the stand-up for what just changed. */
  private react(): void {
    const next = this.feedbackSnapshot();
    const { cue, freshMarks, freshFalls, standUp } = feedbackFor(this.lastFeedback, next);
    this.lastFeedback = next;
    if (freshMarks.length || freshFalls.length) {
      // Within the phone budget: the falls first (each with its own ✗), then the other cells.
      const falls = fallStagger(freshFalls);
      this.falls = falls;
      this.freshMarks = new Set(budgetMarks(freshMarks, falls));
      if (this.freshTimer) clearTimeout(this.freshTimer);
      this.freshTimer = setTimeout(() => {
        this.freshMarks = new Set();
        this.falls = new Map();
      }, PLAYER_CONFIG.freshMs);
    }
    if (standUp) {
      this.standUp = true;
      if (this.standUpTimer) clearTimeout(this.standUpTimer);
      this.standUpTimer = setTimeout(() => (this.standUp = false), PLAYER_CONFIG.freshMs);
    }
    const buzz = buzzFor({ cue, freshMarks }, next.desgraciat);
    if (buzz) vibrate(buzz === 'fall' ? PLAYER_CONFIG.vibrateFall : buzz === 'nearWin' ? PLAYER_CONFIG.vibrateNearWin : PLAYER_CONFIG.vibrateYourSong);
    if (!cue) return;
    this.sounds.play(cue);
  }

  private feedbackSnapshot(): FeedbackSnapshot {
    const stands = this.playingViews.map((v) => ({ cardId: v.saved.id, stand: v.stand }));
    return {
      round: this.round?.number ?? null,
      landings: this.round?.landings.length ?? 0,
      marks: markKeys(this.views),
      near: nearKeys(this.playingViews.map((v) => ({ cardId: v.saved.id, card: v.card, marks: v.marks })), this.round),
      celebration: this.celebration?.key ?? null,
      desgraciat: this.desgraciat,
      standing: standingIds(stands),
      fallen: fallenKeys(stands),
      latest: this.latest?.position ?? null,
    };
  }

  /** Forget the last feedback snapshot, so a change of cards doesn't sound like new marks. */
  private resetFeedback(): void {
    this.lastFeedback = null;
    queueMicrotask(() => (this.lastFeedback = this.feedbackSnapshot()));
  }

  private saveData(data: PlayerData, cardsMayChange = true): void {
    const cardsChanged = cardsMayChange && data.cards.map((c) => c.id).join() !== this.data.cards.map((c) => c.id).join();
    // The song pushes follow the cards, their order (moved in Ajustos) and their names (the worker writes them in).
    const songCards = (d: PlayerData) => d.cards.map((c) => `${String(c.id)} ${c.name ?? ''}`).join('\n');
    const songCardsChanged = songCards(data) !== songCards(this.data);
    this.data = data;
    this.storage.save(data);
    this.sounds.enabled = this.soundsOn;
    if (cardsChanged) {
      this.feed.setCards(data.cards.map((c) => c.id));
      this.resetFeedback();
    }
    if (songCardsChanged) void this.songs.cardsChanged(data.cards);
  }

  private showToast(text: string, identity: number | null = null): void {
    this.toast = { text, identity };
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), PLAYER_CONFIG.toastMs);
  }

  private async fetchCatalog(attempt: number): Promise<void> {
    try {
      this.catalog = await this.loadCatalog();
      this.catalogFailed = false;
      this.resetFeedback();
    } catch {
      this.catalogFailed = true;
      const delays = PLAYER_CONFIG.catalogRetryMs;
      setTimeout(() => void this.fetchCatalog(attempt + 1), delays[Math.min(attempt, delays.length - 1)]);
    }
  }
}
