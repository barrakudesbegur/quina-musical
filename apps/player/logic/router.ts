// Opening the app: which card, table or order a link names. Pure: it reads only the URL parts passed in.
// - Production links: quina.barrakudesbegur.org/<edition>/<cardId>, for example /26/123 (the printed QR).
// - The venue's printed QRs (amending D406): /<edition>/t/<code>, for example /26/t/a1 or /26/t/fora-1. The code is
//   looked up in the edition's map (logic/venue-qr.ts) first: a table's code reads as a table link with its comandes
//   id; the others are a `venueQr` route (the bar's menu, «Exterior» outside the tent, the spares: PlayerApp.openVenueQr). The printed QRs carry codes so what each opens can
//   change without reprinting, and so places that aren't tables can have QRs too.
// - A table link with comandes's own id (D406): /<edition>/t/<tableId>, for example /26/t/k7m2q, as comandes builds
//   them. The `t/` keeps any id from being read as a card; the id itself is checked with comandes's own rule where it's
//   used (ordering/logic/table.ts), so the router stays free of comandes's client. A last part that is neither a code
//   nor a table id reaches ordering the same way, which says «No trobem aquesta taula».
// - An order's push notification: /<edition>/?order=<orderId> (@quina/protocol order-push.ts) opens that order.
// - Back from the bank's page (P6): /<edition>/?payment=ok|ko&orderId=<orderId> (comandes adds both to the return
//   address) opens that order, which says how the payment went.
// - Development: the app lives at /player/, so the same routes also work as a hash: /player/#/26/123, #/26/t/k7m2q.
// - Last year's links: /?c=123 (several c= allowed). They get "Aquest cartró és de l'any passat".
// - Development hints, for reviewing screens: &view=historial|cartrons (the home screen's switch),
//   &open=info|premis|horari|bar|ajustos|pad|install (a drawer) with &tab= (Info's horari, the bar's comandes),
//   &cards=123,57 (demo cards), &install=prompt|steps|installed (what installing the app offers, D221), &comandes=<the
//   mock's /v1 URL> (ordering without a cloud: ordering/logic/config.ts); development and demos only.
import { LEGACY, PLAYER_CONFIG } from '../config.ts';
import { isOpenable, type OpenableDrawer } from './drawers.ts';
import { isInstallOffer, type InstallOffer } from './install.ts';
import { isAraView, type AraView } from './tabs.ts';
import { venueQr, type VenueQrKind } from './venue-qr.ts';

export type Route =
  /** No card in the link. */
  | { kind: 'home' }
  /** This year's card link: add the card. */
  | { kind: 'card'; edition: string; cardId: number }
  /** A card link of another edition (`older`: last year's or before). */
  | { kind: 'otherEdition'; edition: string; cardId: number | null; older: boolean }
  /** Last year's `?c=` link. */
  | { kind: 'legacy'; cardIds: number[] }
  /** A table link (D406): a printed table code's comandes id, or the last part as it came; ordering checks it's a
   *  table id (logic/table.ts). `code`: the printed code the link carried (the activity log's `phone.qrOpened`), null
   *  for comandes's own id. */
  | { kind: 'table'; edition: string; tableId: string; code: string | null }
  /** A printed QR that isn't a table's (the bar's price poster's menu, «Exterior» outside the tent, a spare): its code and
   *  kind. */
  | { kind: 'venueQr'; edition: string; code: string; qrKind: Exclude<VenueQrKind, 'table'> }
  /** An order's notification, or the bank's page sending the player back (`payment`: how it went there; null: a
   *  notification): open that order (if it's this phone's). */
  | { kind: 'order'; orderId: string; payment: 'ok' | 'ko' | null };

export interface UrlParts {
  pathname: string;
  search: string;
  hash: string;
}

export interface RouterOptions {
  /** This year's tag ('26'). */
  edition: string;
  /** Where the development pages serve the app ('/player/'). */
  base?: string;
}

const EDITION_RE = /^\d{2}$/;
const CARD_RE = /^\d{1,4}$/;
/** The table link's own path segment: `/26/t/<code or tableId>`. */
export const TABLE_SEGMENT = 't';
/** What a table link's last part may be at most: a printed code (logic/venue-qr.ts) or comandes's id (5 characters),
 *  the same 32 the service worker (sw/routing.ts) serves as the app. */
const TABLE_RAW_MAX = 32;
/** The push's `?order=`: comandes's opaque id, letters, digits, `_` and `-`. */
export const ORDER_PARAM = 'order';
/** comandes's return from the bank's page: how it went, and the order. */
export const PAYMENT_PARAM = 'payment';
export const PAYMENT_ORDER_PARAM = 'orderId';
const ORDER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const cardId = (text: string | undefined): number | null => {
  if (!text || !CARD_RE.test(text)) return null;
  const id = Number(text);
  return id >= PLAYER_CONFIG.cardIdMin && id <= PLAYER_CONFIG.cardIdMax ? id : null;
};

/** The route's path segments: from the hash when it holds a route (#/26/123), else the path minus the base. */
function segments({ pathname, hash }: UrlParts, base: string): string[] {
  let path = hash.startsWith('#/') ? hash.slice(1) : pathname;
  if (!hash.startsWith('#/') && base !== '/' && (path === base.replace(/\/$/, '') || path.startsWith(base))) path = path.slice(base.length);
  return path
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== 'index.html');
}

/** Last year's `?c=` card numbers (each `c` may also hold a comma list). */
export function legacyCardIds(search: string): number[] {
  const ids: number[] = [];
  for (const value of new URLSearchParams(search).getAll(LEGACY.cardParam)) {
    for (const part of value.split(/\D+/)) {
      const id = cardId(part);
      if (id !== null && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

/** What the link asks for. */
export function parseRoute(url: UrlParts, { edition, base = PLAYER_CONFIG.devBase }: RouterOptions): Route {
  const [first, second, third] = segments(url, base);
  if (first && EDITION_RE.test(first)) {
    if (second === TABLE_SEGMENT) {
      if (first !== edition) return { kind: 'otherEdition', edition: first, cardId: null, older: Number(first) < Number(edition) };
      if (!third || third.length > TABLE_RAW_MAX) return { kind: 'home' };
      // A printed code before comandes's id: no code has an id's shape (the map's tests check it), so neither hides
      // the other, and a code always does what the map says.
      const printed = venueQr(first, third);
      if (printed === null) return { kind: 'table', edition: first, tableId: third, code: null };
      return printed.kind === 'table' ? { kind: 'table', edition: first, tableId: printed.tableId, code: printed.code } : { kind: 'venueQr', edition: first, code: printed.code, qrKind: printed.kind };
    }
    if (first === edition && second === undefined) return orderRoute(url.search) ?? { kind: 'home' };
    const id = cardId(second);
    if (first === edition) return id === null ? { kind: 'home' } : { kind: 'card', edition: first, cardId: id };
    return { kind: 'otherEdition', edition: first, cardId: id, older: Number(first) < Number(edition) };
  }
  const legacy = legacyCardIds(url.search);
  if (legacy.length) return { kind: 'legacy', cardIds: legacy };
  // The home without an edition (development's /player/): an order's link still opens it.
  return (first === undefined ? orderRoute(url.search) : null) ?? { kind: 'home' };
}

/** The bank's return (`?payment=ok|ko&orderId=<orderId>`) or the push's `?order=<orderId>`, or null. */
function orderRoute(search: string): Route | null {
  const params = new URLSearchParams(search);
  const payment = params.get(PAYMENT_PARAM);
  const paid = params.get(PAYMENT_ORDER_PARAM);
  if ((payment === 'ok' || payment === 'ko') && paid !== null && ORDER_ID_RE.test(paid)) return { kind: 'order', orderId: paid, payment };
  const order = params.get(ORDER_PARAM);
  return order !== null && ORDER_ID_RE.test(order) ? { kind: 'order', orderId: order, payment: null } : null;
}

/**
 * The address to show once a link has been taken in, so reloading doesn't add a removed card (or save a table, or
 * open an order) again: the card, the table or printed code, `c=`, `order=` and the bank's `payment=` and `orderId=` are dropped, everything else (dev hints such as
 * ?demo=) stays.
 */
export function homeHref(url: UrlParts, { edition, base = PLAYER_CONFIG.devBase }: RouterOptions): string {
  const params = new URLSearchParams(url.search);
  params.delete(LEGACY.cardParam);
  params.delete(ORDER_PARAM);
  params.delete(PAYMENT_PARAM);
  params.delete(PAYMENT_ORDER_PARAM);
  const query = params.toString() ? `?${params.toString()}` : '';
  const devPath = url.pathname === base.replace(/\/$/, '') || url.pathname.startsWith(base);
  const path = devPath ? base : url.hash.startsWith('#/') ? url.pathname : `/${edition}/`;
  return `${path}${query}`;
}

/**
 * The address the app settles on as it opens: this year's home (`/26/`, or `/player/` in development) whatever link
 * opened it, the root (`/`) and last year's `/?c=` included. So an iPhone adds `/26/` to its Home Screen, the path of
 * the cards' cookie (logic/card-cookie.ts), and the Home Screen app, loaded there, can read it. (The browser keeps the
 * load's own path for document.cookie: a page loaded at `/` writes the cookie but can't read it.) Null when the
 * address is already it.
 */
export function settledHref(url: UrlParts, options: RouterOptions): string | null {
  const href = homeHref(url, options);
  return href === `${url.pathname}${url.search}${url.hash}` ? null : href;
}

/** The cookie path the app's home lives under ('/26/', or '/player/' in development). */
export const homePath = (url: UrlParts, options: RouterOptions): string => homeHref(url, options).replace(/\?.*$/, '');

export interface DevHints {
  /** The home screen's view (the switch under the drum). */
  view: AraView | null;
  /** A drawer to open (logic/drawers.ts hintDrawer). */
  open: OpenableDrawer | null;
  /** Its tab: `horari` for Info, `comandes` for the bar. */
  tab: string | null;
  /** Demo cards: null to use the demo's own, [] for none. */
  cards: number[] | null;
  /** What installing the app offers, whatever the browser says (main.ts honours it only in development and demos). */
  install: InstallOffer | null;
  /** `&mask=under`: the home's content runs on under the drum's strip, the 27 Nov look, to compare with `strip-fade`
   *  on a phone (main.ts honours it only in development and demos). */
  mask: 'under' | null;
  /** `&bpm=120`: a beat for `mark-bob` while the feed has none (a 4-beat bar from the latest landing; main.ts honours it
   *  only in development and demos). 40–240, else null. */
  bpm: number | null;
  /** `&teach=peek|scribble`: a demo phone that hasn't been shown yet that a tile opens (T3, D289): `peek` opens the card
   *  by itself, `scribble` shows the note at once. Without it a demo phone has been shown (no peek, no scribble). */
  teach: 'peek' | 'scribble' | null;
  /** `&prices=<url>`: a /card-prices.json for a demo's Break price (a data: URL will do); a demo asks no cloud, so
   *  without it no price shows (main.ts honours it only in development and demos). */
  prices: string | null;
  /** `&avisos=switch|on|install|blocked`: what Ajustos › Notificacions offers, whatever the browser says (main.ts honours it
   *  only in development and demos, with a stand-in browser: device/song-push-demo.ts). */
  avisos: DemoAvisos | null;
  /** `&pace=on`: a demo steps down to «Poques» too when the phone can't keep up (device/pace.ts); without it a demo always
   *  shows all its motion. */
  pace: boolean;
}

/** The review link's Avisos: the switch off or on, an iPhone's Safari tab, notifications denied. */
export type DemoAvisos = 'switch' | 'on' | 'install' | 'blocked';
const DEMO_AVISOS: readonly DemoAvisos[] = ['switch', 'on', 'install', 'blocked'];
const isDemoAvisos = (v: unknown): v is DemoAvisos => DEMO_AVISOS.some((a) => a === v);

/** Review hints in the query (development and demos). */
export function devHints(search: string): DevHints {
  const params = new URLSearchParams(search);
  const view = params.get('view');
  const open = params.get('open');
  const cards = params.get('cards');
  const install = params.get('install');
  const bpm = Number(params.get('bpm') ?? NaN);
  const avisos = params.get('avisos');
  return {
    avisos: isDemoAvisos(avisos) ? avisos : null,
    bpm: Number.isFinite(bpm) && bpm >= 40 && bpm <= 240 ? bpm : null,
    install: isInstallOffer(install) ? install : null,
    mask: params.get('mask') === 'under' ? 'under' : null,
    teach: params.get('teach') === 'peek' ? 'peek' : params.get('teach') === 'scribble' ? 'scribble' : null,
    view: isAraView(view) ? view : null,
    open: isOpenable(open) ? open : null,
    tab: isOpenable(open) ? params.get('tab') : null,
    cards: cards === null ? null : cards.split(/\D+/).map(cardId).filter((id): id is number => id !== null),
    prices: params.get('prices'),
    pace: params.get('pace') === 'on',
  };
}
