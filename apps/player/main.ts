// The player app's entry: pick the feed from the URL, take in the link that opened the app, clear last year's
// leftovers, and mount. The relay and demo feeds load on demand, so production phones never download them.
import '../../packages/ui/tokens.css';
import '../../packages/ui/base.css';
import './player.css';
import './home.css';
import './dance.css';
import './calm.css';
import { mount } from 'svelte';
import { loadCatalog } from '../../packages/ui/data/catalog.ts';
import App from './App.svelte';
import { SongPush } from './device/song-push.svelte.ts';
import { keepNightImages, showsJxl } from './device/precache.ts';
import { playerCovers } from './device/covers.ts';
import { coverKept } from './device/covers-here.svelte.ts';
import { roundSongs } from './logic/drum.ts';
import { nightImages, type NightImageList } from './logic/precache.ts';
import { PlayerApp } from './model.svelte.ts';
import { PLAYER_CONFIG } from './config.ts';
import { watchMotionAsk } from './device/screen.ts';
import { Sounds } from './device/sounds.ts';
import { PLAYER_TOUCH } from './device/touch-rules.ts';
import { wireTouchSounds } from '../../packages/ui/sounds/delegate.ts';
import { registerTouchSounds } from '../../packages/ui/sounds/touch.ts';
import { CloudFeed, defaultFeedBase } from './feed/cloud-feed.ts';
import { chooseFeed, type FeedChoice, type PlayerFeed } from './feed/feed.ts';
import { CARD_PRICES_PATH, DEFAULT_SIDE } from '@quina/protocol';
import { DEFAULT_CLEANUP, browserCleanupEnv, cleanupLegacy } from './logic/cleanup.ts';
import { watchPace } from './device/pace.ts';
import { watchUpdates } from './device/updates.ts';
import { saveAfterUpdate, takeAfterUpdate, type AfterUpdate } from './logic/update-restore.ts';
import type { UpdateWatch } from '../../packages/ui/client/update-watch.ts';
import type { PageBuild } from '@quina/protocol';
import { InstallState } from './device/install.svelte.ts';
import { devHints, homePath, parseRoute, settledHref, type DevHints } from './logic/router.ts';
import { hintDrawer } from './logic/drawers.ts';
import { comandesHint } from './ordering/logic/config.ts';
import { OrderingShell } from './ordering/shell.svelte.ts';
import { MemoryStorage, PlayerStorage, addCard, documentCookies, emptyData, renameCard, setTilesTaught, type StorageLike } from './logic/storage.ts';
import { loadBootState } from './logic/boot-cache.ts';

const edition = PLAYER_CONFIG.edition;

function localStore(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** This tab's own store: the last state, for a reload (logic/boot-cache.ts). */
function sessionStore(): StorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** The player builds the feed's snapshots name (the cloud's), for the updates once they start (device/updates.ts). */
interface BuildsHeard {
  last: PageBuild | null;
  watch: UpdateWatch | null;
  heard(build: PageBuild): void;
}
const builds: BuildsHeard = {
  last: null,
  watch: null,
  heard(build) {
    this.last = build;
    this.watch?.served(build);
  },
};

async function createFeed(choice: FeedChoice): Promise<PlayerFeed> {
  if (choice.kind === 'demo') {
    const { DemoFeed } = await import('./feed/demo-feed.ts');
    return new DemoFeed(choice.demo ?? 'play');
  }
  if (choice.kind === 'relay') {
    const { DevRelayFeed } = await import('./feed/relay-feed.ts');
    return new DevRelayFeed();
  }
  return new CloudFeed({ url: defaultFeedBase(location), visibility: document, onBuild: (build) => builds.heard(build) });
}

/** A demo runs on memory storage holding the demo's cards, so it never touches the player's real ones. */
async function demoStorage(name: string, hints: DevHints): Promise<PlayerStorage> {
  const { DEMO_CARDS, demoFor } = await import('./feed/demo-feed.ts');
  const storage = new PlayerStorage(new MemoryStorage());
  const cards = demoFor(name).cards;
  const ids = hints.cards ?? (cards === 'none' ? [] : cards === 'default' ? DEMO_CARDS.map((c) => c.id) : cards);
  let data = emptyData(edition);
  for (const id of ids) {
    const added = addCard(data, id, Date.now());
    if (!added.ok) continue;
    data = added.data;
    const label = demoFor(name).names?.[id] ?? DEMO_CARDS.find((c) => c.id === id)?.name;
    if (label) data = renameCard(data, id, label);
  }
  // A demo phone has seen the tiles open (no peek, no scribble) unless `&teach=` asks for them (T3, D289).
  if (hints.teach !== 'peek') data = setTilesTaught(data, hints.teach === 'scribble' ? 'peeked' : 'tapped');
  storage.save(data);
  return storage;
}

/** Run when the page is idle after its first paint (Safari has no requestIdleCallback: a short timeout). */
function whenIdle(run: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}

/**
 * The night's images kept in the background (logic/precache.ts: which and how slowly), in the format this browser shows.
 * The lists are made again only when the cards, the plan, the round or the phone's cards change.
 */
async function precacheWhenIdle(app: PlayerApp): Promise<void> {
  const covers = playerCovers();
  // The format the covers' <picture> picks (App.svelte's provider: JPEG XL is offered only off the laptop's own pages).
  const jxl = covers.jxl && (await showsJxl());
  let made: { of: readonly unknown[]; list: NightImageList } | null = null;
  const wanted = (): NightImageList | null => {
    const { catalog, plan, data } = app;
    if (!catalog) return null;
    // The round being introduced, coming after a Break or in play; before the night, its first.
    const planned = plan?.rounds.find((r) => r.number === (app.state?.interval?.nextRound ?? plan.rounds[0]?.number));
    const round = app.state?.intro ?? (app.state?.interval ? null : app.round) ?? planned ?? null;
    const of = [catalog, plan, data.cards, round?.cardType, round?.side];
    if (made === null || made.of.some((value, i) => value !== of[i])) {
      const songs = round?.cardType === undefined ? [] : roundSongs(catalog, round.cardType, round.side ?? DEFAULT_SIDE);
      made = { of, list: nightImages({ catalog, plan, ownCards: data.cards.map((c) => c.id), roundSongs: songs, covers, jxl }) };
    }
    return made.list;
  };
  await keepNightImages({ wanted, all: () => (app.plan ? wanted() : null), onKept: coverKept });
}

/**
 * After a reload into a new build: the drawers and the bar drawer's tab and pages it showed (logic/update-restore.ts).
 * The bar drawer comes back once ordering is ready (its store holds the cart and the orders), else the stack stops below it.
 */
async function restoreAfterUpdate(app: PlayerApp, view: AfterUpdate): Promise<void> {
  const bar = view.drawers.findIndex((d) => d.kind === 'bar');
  if (bar < 0) {
    app.drawers = view.drawers;
    return;
  }
  await app.ordering.ready();
  const store = app.ordering.store;
  if (store === null) {
    app.drawers = view.drawers.slice(0, bar);
    return;
  }
  if (view.bar.pages.some((p) => p.kind === 'order')) void store.loadOrders();
  app.ordering.setBar(view.bar);
  app.drawers = view.drawers;
}

function themeColor(): void {
  const meta = document.querySelector('meta[name="theme-color"]');
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim();
  if (meta && bg) meta.setAttribute('content', bg);
}

async function main(): Promise<void> {
  const choice = chooseFeed({ search: location.search, hostname: location.hostname, dev: import.meta.env.DEV });
  const hints = devHints(location.search);
  const route = parseRoute(location, { edition });
  // The address settles on this year's home (/26/) as the app opens: a reload never adds a removed card again, and an
  // iPhone adds /26/ to its Home Screen, the path of the cards' cookie (logic/router.ts settledHref).
  const loadPath = location.pathname;
  const settled = settledHref(location, { edition });
  if (settled) history.replaceState(null, '', settled);
  // The cards live in localStorage, with a copy in a cookie for an iPhone's Home Screen app (logic/card-cookie.ts),
  // scoped to the home's path, so it never rides on /api/ or /feed. Ordering's customer token has its own copy there.
  const cookies = documentCookies(homePath(location, { edition }), loadPath);
  const storage = choice.kind === 'demo' ? await demoStorage(choice.demo ?? 'play', hints) : new PlayerStorage(localStore(), PLAYER_CONFIG.storageKey, cookies);
  // Ordering (D401): the cloud's /ordering.json, or in development and demos the local mock (`&comandes=`).
  const mockApi = import.meta.env.DEV || choice.kind === 'demo' ? comandesHint(location.search) : null;
  const feed = await createFeed(choice);
  const sounds = new Sounds();
  registerTouchSounds(sounds);
  wireTouchSounds(document, PLAYER_TOUCH);
  // A reload opens on the state this tab saw a moment ago, not on the before-the-night screen (never in a demo).
  const bootStore = choice.kind === 'demo' ? null : sessionStore();
  const initialState = loadBootState(bootStore, edition, Date.now());
  // Installing the app (D221): Chrome's prompt can come at any time, so this listens before the app mounts. A review
  // link's ?install= stands in for the browser in development and demos.
  const install = new InstallState({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, forced: import.meta.env.DEV || choice.kind === 'demo' ? hints.install : null });
  install.watch(window);
  // Ajustos › Notificacions: a review link's ?avisos= stands in for the browser in development and demos.
  const demoAvisos = (import.meta.env.DEV || choice.kind === 'demo') && hints.avisos ? hints.avisos : null;
  const songs = demoAvisos ? new SongPush(edition, (await import('./device/song-push-demo.ts')).demoSongPort(demoAvisos)) : new SongPush(edition);
  const app = new PlayerApp({
    feed,
    songs,
    storage,
    sounds,
    edition,
    initialState,
    bootStore,
    install,
    loadCatalog: () => loadCatalog(PLAYER_CONFIG.catalogUrl),
    // A demo keeps its cart and customer in memory, as it keeps its cards (never the phone's real ones).
    // The cards' prices on comandes, at the page's own origin (the cloud's route, or the relay's, which forwards to its
    // linked cloud); a demo asks no cloud: only `&prices=`.
    cardPricesUrl: choice.kind === 'demo' ? hints.prices : CARD_PRICES_PATH,
    ordering: (destination) => new OrderingShell({ storage: choice.kind === 'demo' ? new MemoryStorage() : localStore(), cookies: choice.kind === 'demo' ? null : cookies, destination, mockApi }),
  });

  app.openRoute(route);
  // A reload into a new build: what this tab showed comes back (never in a demo).
  const after = choice.kind === 'demo' ? null : takeAfterUpdate(bootStore, edition, Date.now(), PLAYER_CONFIG.update.restoreMaxAgeMs);
  if (after) void restoreAfterUpdate(app, after);
  if (hints.view) app.araSession = hints.view;
  if (hints.open) {
    const drawer = hintDrawer(hints.open, hints.tab);
    if (drawer.kind === 'bar') void app.ordering.ready().then(() => app.openBar(drawer.target));
    else app.drawers = [drawer];
  }
  // `strip-fade`'s comparison (ANIMATIONS.md): the 27 Nov look, in development and demos only.
  if ((import.meta.env.DEV || choice.kind === 'demo') && hints.mask) document.documentElement.dataset.homeMask = hints.mask;
  // `mark-bob`'s beat before the feed sends one (ANIMATIONS.md): development and demos only.
  if ((import.meta.env.DEV || choice.kind === 'demo') && hints.bpm) app.demoBpm = hints.bpm;

  app.motionAsk = watchMotionAsk((ask) => (app.motionAsk = ask)).ask;
  const target = document.getElementById('app');
  if (!target) throw new Error('player: #app is missing');
  target.replaceChildren();
  mount(App, { target, props: { app } });
  app.start();
  themeColor();
  // A phone that can't keep up, or is saving its battery, goes down to «Poques» by itself (logic/pace.ts).
  if (choice.kind !== 'demo' || hints.pace) {
    watchPace({ wanted: () => app.motionInUse.why === 'default', calm: () => app.settledFor(2500), onSlow: () => app.stepMotionDown() });
  }
  // The touch sounds' file, once the first screen is up (it decodes at the first tap).
  whenIdle(() => sounds.prefetch());
  // Last year's service worker, caches and keys: once per edition, never in a demo.
  if (choice.kind !== 'demo') void cleanupLegacy(browserCleanupEnv(), { ...DEFAULT_CLEANUP, edition });
  // The installable app (D222): its worker, and the reload into each new build the cloud serves, by itself, at the
  // first moment it loses nothing (the user, 5 Dec 2026). Built pages only, never a demo (device/updates.ts also skips
  // the laptop's /player/ pages).
  if (import.meta.env.PROD && choice.kind !== 'demo') {
    builds.watch = watchUpdates({
      moment: () => ({
        padTyping: app.padTyping,
        ordering: app.ordering.store?.busy ?? false,
        choosing: app.drawers.at(-1)?.kind === 'bar' && app.ordering.bar.pages.at(-1)?.kind === 'product',
        bigMoment: app.ribbonResult || app.yourSong !== null,
      }),
      beforeReload: () => saveAfterUpdate(bootStore, edition, { drawers: app.drawers, bar: app.ordering.bar }, Date.now()),
    });
    if (builds.last) builds.watch?.served(builds.last);
    // The covers and logos in the background, so none shows loading the first time (the user, 4 Dec 2026).
    whenIdle(() => void precacheWhenIdle(app));
  }
}

main().catch((error: unknown) => {
  console.error(error);
  const target = document.getElementById('app');
  if (target) target.textContent = 'No s’ha pogut obrir la Quina Musical. Torna-ho a provar.';
});
