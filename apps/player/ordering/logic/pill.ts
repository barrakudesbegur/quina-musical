// The home's live order pill (UX.md § 5.2; research cards-and-pill.md › Question 2): the order's state between the
// corners, in «+ Cartró»'s slot, the way a phone's live activity shows a delivery; a drawer covers it and closing finds
// it where it was (the user, 4 Dec: "i want the drawer to cover (so it becomes hidden) the order pill"). Compact, it says the moment with the sticker, a
// short status word in the middle («En marxa», «A la barra!») and the number, on a solid fill that pans R3's stripes
// while the order is on its way to the player (the user, 4 Dec: "a solid color pill and a animated bg, like the hold
// buttons in console"); for an order's event (logic/pill-alerts.ts) it opens
// into the alert, the same shape grown, with a headline and a sub-line: until the player looks when it asks for them (a
// pickup ready, the bar's cancel), 3 s when it's news. Its words also make the drawers' banner, the status region's
// sentence and the pill's accessible name. Which order it shows when there are several: the one to
// act on first (logic/orders.ts actRank), with a «+1» for the rest. Pure; the words are strings-shell.ts's.
import { collectedWhereTheyAre, type Illustration, type Order } from '../../../../packages/comandes/index.ts';
import { SHELL_O as O } from '../strings-shell.ts';
import { orderProgress, type LineProgress, type LineStage, type OrderProgress } from './line-progress.ts';
import { actRank, liveStateOf } from './orders.ts';
import { broughtNote, broughtOf, broughtWhere, linesAt, namesOf } from './parts-words.ts';
import type { PillEvent } from './pill-alerts.ts';

/**
 * What the pill shows (UX.md § 5.2's table):
 * - `toPay`: awaiting payment («!»);
 * - `held`: placed, but nobody prepares it until it's paid (logic/orders.ts isHeld);
 * - `making`: placed, nothing to collect or bring yet (a part may be with the player already);
 * - `readyPickup`: something to collect at the bar (the whole order or a part);
 * - `readyDelivery`: something ready that a member will bring;
 * - `onItsWay`: a member is bringing it;
 * - `handedOver`: all of it is the player's (the ✓, for HANDED_OVER_MS);
 * - `cancelled`: the bar cancelled it, or it expired unpaid (for CANCELLED_MS, or until opened).
 */
export type PillMoment = 'toPay' | 'held' | 'making' | 'readyPickup' | 'readyDelivery' | 'onItsWay' | 'handedOver' | 'cancelled';

/** An order that has just ended, kept on the pill a moment (PlayerApp's `pillEndings`). */
export type PillEnding = 'handedOver' | 'cancelled';

/** An order that has just ended, as it was then (PlayerApp's `pill.endings`). */
export interface PillEnded {
  readonly order: Order;
  readonly kind: PillEnding;
}

/** The endings with this one added (or replaced). */
export const withEnding = (endings: ReadonlyMap<string, PillEnded>, ended: PillEnded): ReadonlyMap<string, PillEnded> =>
  new Map([...endings, [ended.order.id, ended]]);

/** The endings without this order's. */
export const withoutEnding = (endings: ReadonlyMap<string, PillEnded>, orderId: string): ReadonlyMap<string, PillEnded> =>
  new Map([...endings].filter(([id]) => id !== orderId));

/** None. */
export const NO_ENDINGS: ReadonlyMap<string, PillEnded> = new Map();

/**
 * How long an ending stays: the ✓ 3 s (then it shrinks away), an expiry 60 s unless opened, the bar's cancel until it's
 * seen (its attention alert holds it), then gone (UX.md § 5.2).
 */
export const HANDED_OVER_MS = 3000;
export const CANCELLED_MS = 60_000;

/**
 * The pill's fill (a palette), as the Order page's steps (actions.ts ORDER_STEPS): orange while it's to pay or being
 * made, green when something is ready or coming and once it's all the player's, slate when cancelled.
 */
export type PillColor = 'green' | 'orange' | 'slate';

/** R3's on pattern over the fill (panning stripes) while the bar is working on it, or none. */
export type PillPattern = 'stripes' | null;

export interface PillView {
  readonly orderId: string;
  readonly moment: PillMoment;
  /** Only a part is at this moment (the rest still made or with the player): the same look, its own words. */
  readonly part: boolean;
  /**
   * «23», or «··» while a payment this phone confirmed waits for its number; empty while it awaits payment (`numberIcon`
   * says it) and for one that ended without ever getting one (expired unpaid: a «!» there read as a cut-off number, the
   * fix round of 4 Dec).
   */
  readonly number: string;
  /**
   * An icon in the number's place while the order has no number to show: the bank card while it awaits payment (the
   * user, 5 Dec 2026: "When order pill has !, i preffer you use a icon, not a "!" character"). Null otherwise.
   */
  readonly numberIcon: 'card-pay' | null;
  readonly color: PillColor;
  /** The fill's stripes while the order is on its way to the player (being made, ready to bring, on its way). */
  readonly pattern: PillPattern;
  /** The status word in the middle of the compact pill («En marxa», «A la barra!»): the moment in one or two words. */
  readonly word: string;
  /** The sticker: the line the moment is about (the menu's own art), or null for the placeholder. */
  readonly sticker: Illustration | null;
  /** The sticker's key, for its tilt and its swap. */
  readonly stickerKey: string;
  /** A mark over the sticker: ✓ handed over, ✕ cancelled. */
  readonly mark: 'check' | 'close' | null;
  /** Its accessible name: the whole sentence, ending «Obre-la.». */
  readonly label: string;
}

/** The alert's words (also the drawer banner's and, joined, the status region's sentence). */
export interface PillNews {
  readonly headline: string;
  readonly sub: string;
}

/** The order's number as the pill writes it at this moment (none to pay: the card icon says it, `numberIcon`). */
function numberOf(order: Order, paidHere: boolean): string {
  if (order.number !== undefined) return String(order.number);
  return paidHere ? '··' : '';
}

/** The icon in the number's place: the bank card while it awaits payment with no number. */
const numberIconOf = (order: Order, moment: PillMoment, paidHere: boolean): PillView['numberIcon'] =>
  order.number === undefined && !paidHere && moment === 'toPay' ? 'card-pay' : null;

/** Who the order is to the screen reader: «Comanda 23», «La teva comanda». */
const titleOf = (order: Order): string => (order.number === undefined ? O.pillTitlePending : O.pillTitle(order.number));

/**
 * What a moment looks like (UX.md § 5.2's table): the fill, its stripes and the status word (it took the glyph's place
 * at the end, 4 Dec). The stripes pan while the bar is on it and nothing waits for the player; a pickup ready waits for
 * them, still, with the light beams behind it instead (OrderPill's attention look).
 */
export const PILL_LOOK: Readonly<Record<PillMoment, { readonly color: PillColor; readonly pattern: PillPattern; readonly word: string }>> = Object.freeze({
  toPay: { color: 'orange', pattern: null, word: O.pillWordToPay },
  held: { color: 'orange', pattern: null, word: O.pillWordToPay },
  making: { color: 'orange', pattern: 'stripes', word: O.pillWordMaking },
  readyPickup: { color: 'green', pattern: null, word: O.pillWordPickup },
  readyDelivery: { color: 'green', pattern: 'stripes', word: O.pillWordReady },
  onItsWay: { color: 'green', pattern: 'stripes', word: O.pillWordOnItsWay },
  handedOver: { color: 'green', pattern: null, word: O.pillWordAllYours },
  cancelled: { color: 'slate', pattern: null, word: O.pillWordCancelled },
});

/** An order being paid on the bank's side (Bizum waiting, a payment being confirmed): `toPay`'s fill, moving. */
export const PILL_PAYING: { readonly color: PillColor; readonly pattern: PillPattern; readonly word: string } = Object.freeze({ color: 'orange', pattern: 'stripes', word: O.pillWordPaying });

/** The status word: the moment's, an expiry's own («Caducada»). */
const wordOf = (order: Order, moment: PillMoment): string => (moment === 'cancelled' && order.status === 'expired' ? O.pillWordExpired : PILL_LOOK[moment].word);

/** The moment of an open order, or of one that just ended; null when there's nothing to show. */
export function pillMoment(order: Order, ending: PillEnding | null = null): PillMoment | null {
  if (ending !== null) return ending;
  switch (liveStateOf(order)) {
    case 'toPay':
      return 'toPay';
    case 'held':
      return 'held';
    case 'placed':
      return 'making';
    case 'ready':
      return order.handover.kind === 'pickup' ? 'readyPickup' : 'readyDelivery';
    case 'onItsWay':
      return 'onItsWay';
    case null:
      return null;
    default:
      return null;
  }
}

/** The stage the moment is about (its lines are named and its sticker shown), or null for the whole order. */
function stageOf(moment: PillMoment): LineStage | null {
  switch (moment) {
    case 'readyPickup':
    case 'readyDelivery':
      return 'ready';
    case 'onItsWay':
      return 'onItsWay';
    case 'making':
      return 'making';
    case 'toPay':
    case 'held':
    case 'handedOver':
    case 'cancelled':
      return null;
    default:
      return moment satisfies never;
  }
}

/** Lines that count: not removed, of a kind this client knows. */
const shownLines = (progress: OrderProgress): readonly LineProgress[] => progress.lines.filter((line) => line.state !== 'removed');

/** The sticker's line: the first line at the moment's stage, else the order's first line. */
function stickerLine(progress: OrderProgress, moment: PillMoment): LineProgress | null {
  const stage = stageOf(moment);
  const at = stage === null ? [] : linesAt(progress, stage);
  return at[0] ?? shownLines(progress)[0] ?? null;
}

/**
 * Where it's brought: «Arriba a la taula B3», or «Arriba ara» for a place typed in; for a pickup a member brings instead
 * (D497), comandes's words for it: «Te la portem a la taula B3», «No t’hem vist: te la portem a la taula B3».
 */
function arrives(order: Order): string {
  const brought = broughtOf(order);
  if (brought !== null) return broughtNote(brought);
  const to = order.handover.kind === 'delivery' ? order.handover.destination : null;
  return to?.kind === 'table' ? O.pillArrivesTable(to.tableLabel) : O.pillArrives;
}

/** A delivery's «T'ho portaran», or a brought pickup's own words (arrives). */
function willBring(order: Order): string {
  return broughtOf(order) === null ? O.pillBrought : arrives(order);
}

/** What's still being made, said after the news: «Bikini, després». */
function later(progress: OrderProgress): string | null {
  const making = linesAt(progress, 'making');
  return making.length === 0 ? null : O.pillLater(namesOf(making));
}

const joinSub = (...parts: readonly (string | null)[]): string => parts.filter((part): part is string => part !== null).join(' · ');

/**
 * The alert's headline and sub-line for an order's moment (UX.md § 5.2), or null for a moment that changes silently
 * (placed, paid, back to being made, handed over). Colon forms («Llest: Birra»): nothing has to agree with a product's
 * gender, which comandes doesn't send.
 */
export function pillNews(order: Order, moment: PillMoment): PillNews | null {
  const progress = orderProgress(order);
  switch (moment) {
    case 'readyPickup':
      return { headline: O.partOf(O.stageReady, namesOf(linesAt(progress, 'ready'))), sub: order.number === undefined ? O.pillSubPickup : O.pillSayNumber(order.number) };
    case 'readyDelivery':
      return { headline: O.partOf(O.stageReady, namesOf(linesAt(progress, 'ready'))), sub: joinSub(willBring(order), later(progress)) };
    case 'onItsWay':
      return { headline: O.partOf(O.stageOnItsWay, namesOf(linesAt(progress, 'onItsWay'))), sub: joinSub(arrives(order), later(progress)) };
    case 'cancelled': {
      if (order.status === 'expired') return { headline: O.pillExpired, sub: O.pillExpiredSub };
      const reason = order.cancellation?.reason;
      return { headline: order.number === undefined ? O.pillCancelledPending : O.pillCancelled(order.number), sub: reason === undefined ? O.pillCancelledSub : O.pillBarSays(reason) };
    }
    case 'toPay':
    case 'held':
    case 'making':
    case 'handedOver':
      return null;
    default:
      return moment satisfies never;
  }
}

/**
 * The alert's words for an order's event (UX.md § 5.2), or null for one that opens no alert (the whole handover: its ✓).
 * A part handed over says what's the player's now and what's still to come; a station's «not yet» what's made again
 * (`lines`: the ones undone; without them, everything being made).
 */
export function eventNews(order: Order, event: PillEvent, lines: readonly string[] = []): PillNews | null {
  const progress = orderProgress(order);
  switch (event) {
    case 'pickupReady':
    case 'pickupPartReady':
      return pillNews(order, 'readyPickup');
    case 'deliveryReady':
      return pillNews(order, 'readyDelivery');
    case 'onItsWay':
      return pillNews(order, 'onItsWay');
    case 'brought': {
      // The push's words (D497): «Te la portem», then where and «No t'hem vist» when it had waited.
      const brought = broughtOf(order);
      return { headline: O.broughtTitle, sub: (brought === null ? null : broughtWhere(brought)) ?? later(progress) ?? O.pillWeTellYou };
    }
    case 'cancelled':
    case 'expired':
      return pillNews(order, 'cancelled');
    case 'partHandedOver':
      return { headline: O.partOf(O.stageWithYou, namesOf(linesAt(progress, 'withYou'))), sub: comingSub(order, progress) };
    case 'backToMaking': {
      const making = linesAt(progress, 'making');
      const undone = making.filter((line) => lines.includes(line.lineId));
      return { headline: O.partOf(O.pillBackToMaking, namesOf(undone.length > 0 ? undone : making)), sub: O.pillWeTellYou };
    }
    case 'handedOver':
      return null;
    default:
      return event satisfies never;
  }
}

/** After a part handed over: what's still to come, by stage («Llest: Bikini · Passa a la barra», «Bikini, després»). */
function comingSub(order: Order, progress: OrderProgress): string {
  const ready = linesAt(progress, 'ready');
  if (ready.length > 0) {
    const todo = order.handover.kind === 'pickup' ? (order.number === undefined ? O.pillSubPickup : O.pillSayNumber(order.number)) : willBring(order);
    return joinSub(O.partOf(O.stageReady, namesOf(ready)), todo);
  }
  const coming = linesAt(progress, 'onItsWay');
  if (coming.length > 0) return O.partOf(O.stageOnItsWay, namesOf(coming));
  return later(progress) ?? O.pillWeTellYou;
}

/**
 * The pill's name while an attention alert holds it open: the alert's sentence, how many more wait, and what a tap does
 * («Comanda 23. Llest: Birra. Passa a la barra i digues el 23. Toca per veure-la.»).
 */
export function attentionLabel(order: Order, news: PillNews, waiting: number): string {
  const sentence = pillSentence(order, news);
  return [sentence, ...(waiting > 0 ? [O.pillWaiting(waiting)] : []), O.pillTapToSee].join(' ');
}

/** The pill's accessible name: who, where each part is, what to do, «Obre-la.» (never a bare «23»). */
function labelOf(order: Order, moment: PillMoment, progress: OrderProgress): string {
  const title = titleOf(order);
  switch (moment) {
    case 'toPay':
      return O.pillName([O.pillToPay(title)]);
    case 'held':
      return O.pillName([title, collectedWhereTheyAre(order.handover) ? O.heldThere : O.heldAtBar, O.heldThen.slice(0, -1)]);
    case 'handedOver':
      return O.pillName([O.pillAllYours(title)]);
    case 'cancelled':
      return O.pillName([pillNews(order, 'cancelled')?.headline ?? title]);
    case 'making':
    case 'readyPickup':
    case 'readyDelivery':
    case 'onItsWay': {
      const parts = (['onItsWay', 'ready', 'making', 'withYou'] as const)
        .map((stage) => ({ stage, lines: linesAt(progress, stage) }))
        .filter(({ lines }) => lines.length > 0)
        .map(({ stage, lines }) => O.partOf(stage === 'ready' ? O.stageReady : stage === 'onItsWay' ? O.stageOnItsWay : stage === 'making' ? O.stageMaking : O.stageWithYou, namesOf(lines)));
      const todo = moment === 'making' ? (broughtOf(order) === null ? null : arrives(order)) : moment === 'readyPickup' ? (order.number === undefined ? O.pillSubPickup : O.pillSayNumber(order.number)) : moment === 'readyDelivery' ? willBring(order) : arrives(order);
      return O.pillName([title, ...parts, ...(todo === null ? [] : [todo])]);
    }
    default:
      return moment satisfies never;
  }
}

/**
 * The compact pill for an order (open, or just ended), or null when it has nothing to show. `paying` (P6): a Bizum
 * request waits in the bank's app, or the bank's payment is being confirmed: «Pagant» on its stripes, never «Per pagar».
 */
export function pillView(order: Order, options: { readonly ending?: PillEnding | null; readonly paidHere?: boolean; readonly paying?: boolean } = {}): PillView | null {
  const moment = pillMoment(order, options.ending ?? null);
  if (moment === null) return null;
  const progress = orderProgress(order);
  const look = PILL_LOOK[moment];
  const line = stickerLine(progress, moment);
  const stage = stageOf(moment);
  const part = (stage === 'ready' || stage === 'onItsWay') && progress.partial;
  const toPay = moment === 'toPay' || moment === 'held';
  const paidHere = options.paidHere === true && toPay;
  // A payment this phone confirmed is being made as far as the player knows (the number comes with comandes's word).
  const paying = options.paying === true && toPay && !paidHere;
  const shown = paidHere ? PILL_LOOK.making : paying ? PILL_PAYING : look;
  return {
    orderId: order.id,
    moment: paidHere ? 'making' : moment,
    part,
    number: numberOf(order, paidHere),
    numberIcon: numberIconOf(order, moment, paidHere),
    color: shown.color,
    pattern: shown.pattern,
    word: paidHere || paying ? shown.word : wordOf(order, moment),
    sticker: line?.line.kind === 'menuEntry' ? (line.line.illustration ?? null) : null,
    stickerKey: line?.lineId ?? order.id,
    mark: moment === 'handedOver' ? 'check' : moment === 'cancelled' ? 'close' : null,
    label: paying ? O.pillName([O.pillPaying(titleOf(order))]) : labelOf(order, paidHere ? 'making' : moment, progress),
  };
}

/**
 * Where an order that has just ended stands in the pick (logic/orders.ts actRank: pickup ready 0, on its way 1, delivery
 * ready 2, held 2.9, placed 3, awaiting payment 4): a cancel or the ✓ after anything ready or coming, before what's still made.
 */
export const ENDING_RANK: Readonly<Record<PillEnding, number>> = Object.freeze({ cancelled: 2.3, handedOver: 2.6 });

/** An order the pill could show, with its ending if it has just ended. */
export interface PillCandidate {
  readonly order: Order;
  readonly ending: PillEnding | null;
}

export interface PillPick {
  /** The order the pill shows. */
  readonly lead: PillCandidate;
  /** How many other orders are open: the «+1» disc (0: none). */
  readonly more: number;
}

/**
 * Which order the pill shows: the one whose alert is open (`alerted`), else the one to act on first (actRank and
 * ENDING_RANK; the first among equals, so pass them newest first), and how many more are open for «+1». Null: nothing
 * live.
 */
export function pickPill(candidates: readonly PillCandidate[], alerted: string | null = null): PillPick | null {
  let best: { candidate: PillCandidate; rank: number } | null = null;
  for (const candidate of candidates) {
    const own = candidate.ending === null ? actRank(candidate.order) : ENDING_RANK[candidate.ending];
    if (own === null) continue;
    const rank = candidate.order.id === alerted ? -1 : own;
    if (best === null || rank < best.rank) best = { candidate, rank };
  }
  if (best === null) return null;
  const lead = best.candidate;
  const more = candidates.filter((c) => c.ending === null && c.order.id !== lead.order.id && actRank(c.order) !== null).length;
  return { lead, more };
}

/** The status region's sentence for an alert: «Comanda 23. Llest: Birra. Passa a la barra i digues el 23.» */
export function pillSentence(order: Order, news: PillNews): string {
  const title = titleOf(order);
  return news.headline.startsWith(title) ? O.pillSentence([news.headline, news.sub]) : O.pillSentence([title, news.headline, news.sub]);
}

/** The «+1» disc's name. */
export const moreLabel = (more: number): string => O.pillMore(more);

/**
 * What the home keeps of the pill while drawers cover it (UX.md § 5.2; the user, 4 Dec: "i want the drawer to cover (so
 * it becomes hidden) the order pill. so the pill is in the same place when i open the drawer and when i close it"): the
 * first drawer coming over the home keeps the live pill as it is (or none); more drawers keep that; the last one gone,
 * nothing is kept and the live pill shows again, what changed meanwhile playing then.
 */
export function coverPill<P>(kept: { readonly pill: P } | null, drawersBefore: number, drawersNow: number, live: P): { readonly pill: P } | null {
  if (drawersNow === 0) return null;
  if (drawersBefore === 0) return { pill: live };
  return kept;
}

/**
 * The drawers' banner (UX.md § 5.2; the user, 5 Dec 2026: "that banner needs to be redesigned to have vetter information
 * hyerarchy and layout"): the order's number on its disc, the one thing to do or to expect first and big, what is ready
 * or coming quieter under it, and its link's name.
 */
export interface BannerView {
  /** The number on the disc, «23»; null (the disc's «··») in the rare case it hasn't come yet. */
  readonly number: string | null;
  /** The disc's colour: the moment's (green while something is ready or coming). */
  readonly color: PillColor;
  /** What to do or what to expect: «Passa a la barra i digues el 23», «T'ho portaran», «Arriba a la taula B3». */
  readonly text: string;
  /** What it is about: «Llest: Estrelles i Patates Ruedas», «De camí: Vi blanc i Bikini». */
  readonly sub: string;
  /** «Veure ›»'s name: «Veure la comanda 23». */
  readonly link: string;
}

/** What the banner asks or promises for an order's moment: walk to the bar and say the number, or where it's brought. */
function bannerText(order: Order, moment: PillMoment): string | null {
  switch (moment) {
    case 'readyPickup':
      return order.number === undefined ? O.pillSubPickup : O.pillSayNumber(order.number);
    case 'readyDelivery':
      return willBring(order);
    case 'onItsWay':
      return arrives(order);
    case 'toPay':
    case 'held':
    case 'making':
    case 'handedOver':
    case 'cancelled':
      return null;
    default:
      return moment satisfies never;
  }
}

/** The banner for an order ready or on its way (the store's `readyNotice`), or null when it has nothing to say. */
export function bannerView(order: Order): BannerView | null {
  const view = pillView(order);
  const news = view === null ? null : pillNews(order, view.moment);
  const text = view === null ? null : bannerText(order, view.moment);
  if (view === null || news === null || text === null) return null;
  return {
    number: order.number === undefined ? null : String(order.number),
    color: view.color,
    text,
    sub: news.headline,
    link: order.number === undefined ? O.bannerSeePending : O.bannerSee(order.number),
  };
}
