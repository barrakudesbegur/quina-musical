// The live order pill's alerts (UX.md § 5.2–§ 5.3; the user, 3 Dec: "when there's something that requires attention the
// phone should vibrate and make sound, and the order pill stay expanded until user acknowledges (and sound and vibration
// also stop) … the other info about the order, can expand and auto close shortly. different sounds for the events and
// vibrations are also nice"). Pure: which event an order's change is, whether it needs the player (`attention`: the pill
// stays open and rings until they look) or only tells them (`info`: it opens 3 s), the sound and the buzz of each, when a
// ringing alert repeats, and what the bar drawer shows the player (which counts as looking).
import type { Order } from '../../../../packages/comandes/index.ts';
import type { OrderCue } from '../../device/cue-wait.ts';
import type { HapticKind } from '../haptics.ts';
import type { BarNav } from './bar-nav.ts';
import { orderProgress } from './line-progress.ts';
import { broughtOf } from './parts-words.ts';
import { isOpen, liveStateOf, orderMoment, partHandedOver, stillMaking } from './orders.ts';

/**
 * What just happened to an order, as the home tells it:
 * - `pickupReady`: all of a pickup is ready at the bar («Passa a la barra»);
 * - `pickupPartReady`: part of a pickup is ready, the rest still made;
 * - `deliveryReady`: something ready that a member will bring (the whole or a part);
 * - `onItsWay`: a member took it (a delivery, or a pickup the bar brings to the player);
 * - `brought`: a member turned the pickup into a delivery to the player (D497, comandes's `order.handover_changed`):
 *   «Te la portem», «No t'hem vist: a la taula B3» when it had waited ready;
 * - `partHandedOver`: a part is the player's, more is to come;
 * - `handedOver`: all of it is the player's (the ✓);
 * - `backToMaking`: a station undid «ready»;
 * - `cancelled`: the bar cancelled or rejected it, or removed every line;
 * - `expired`: it wasn't paid in time.
 */
export type PillEvent = 'pickupReady' | 'pickupPartReady' | 'deliveryReady' | 'onItsWay' | 'brought' | 'partHandedOver' | 'handedOver' | 'backToMaking' | 'cancelled' | 'expired';

export const PILL_EVENTS: readonly PillEvent[] = Object.freeze(['pickupReady', 'pickupPartReady', 'deliveryReady', 'onItsWay', 'brought', 'partHandedOver', 'handedOver', 'backToMaking', 'cancelled', 'expired']);

/**
 * `attention`: the player has to do something (go to the bar, or learn their order is off): the pill stays open and
 * rings until they look. `info`: news with nothing to do now: it opens a moment and folds by itself. The whole handover
 * (`handedOver`) opens nothing: the pill shows its ✓ for 3 s (the player is at the bar with it in their hands).
 */
export type AlertKind = 'attention' | 'info';

export const ALERT_KIND: Readonly<Record<PillEvent, AlertKind>> = Object.freeze({
  pickupReady: 'attention',
  pickupPartReady: 'attention',
  cancelled: 'attention',
  deliveryReady: 'info',
  onItsWay: 'info',
  brought: 'info',
  partHandedOver: 'info',
  handedOver: 'info',
  backToMaking: 'info',
  expired: 'info',
});

/** The events that open the pill (every one but the whole handover, whose ✓ is its news). */
export const opensPill = (event: PillEvent): boolean => event !== 'handedOver';

/**
 * Each event's own sound (device/sounds.ts synthesises them) and Android buzz (haptics.ts): UX.md § 5.3. A handover
 * never buzzes (the phone is often face down while the player takes the glass: § 4.7.1), and the whole one is silent
 * too: its ✓ says it, with the player at the bar.
 */
export const EVENT_FEEDBACK: Readonly<Record<PillEvent, { readonly cue: OrderCue | null; readonly haptic: HapticKind | null }>> = Object.freeze({
  pickupReady: { cue: 'orderReady', haptic: 'ready' },
  pickupPartReady: { cue: 'partReady', haptic: 'readyPart' },
  deliveryReady: { cue: 'deliveryReady', haptic: 'brought' },
  onItsWay: { cue: 'onTheWay', haptic: 'onItsWay' },
  brought: { cue: 'pickupBrought', haptic: 'pickupBrought' },
  partHandedOver: { cue: 'handedOver', haptic: null },
  handedOver: { cue: null, haptic: null },
  backToMaking: { cue: 'backToMaking', haptic: 'backToMaking' },
  cancelled: { cue: 'orderGone', haptic: 'gone' },
  expired: { cue: 'orderExpired', haptic: 'expired' },
});

/**
 * What the pill does for each event (UX.md § 5.2's ladder; the user, 4 Dec: "when order changes state … we should have
 * joyful, and meaningful animations … not all state changes require so much atention, but we can show an effect anyways
 * (the effect should end automatically if user is not required to do an action)"):
 * - `burst`: confetti from the pill over the whole screen (motion/confetti-burst.ts): `big` for the two moments the
 *   player waits for (a pickup all ready, all of it theirs), `small` for good news, none for bad news;
 * - `motion`: the pill's own beat, `pop` (a springy swell, good news) or `shake` (a short no, bad news);
 * - `shine`: a light sweeps across the fill once.
 * Every effect ends by itself; what asks for the player (`beamsWhile`) keeps its light beams turning until they look.
 */
export interface PillEffect {
  readonly burst: 'big' | 'small' | null;
  readonly motion: 'pop' | 'shake';
  readonly shine: boolean;
}

export const PILL_EFFECT: Readonly<Record<PillEvent, PillEffect>> = Object.freeze({
  pickupReady: { burst: 'big', motion: 'pop', shine: true },
  pickupPartReady: { burst: 'small', motion: 'pop', shine: true },
  deliveryReady: { burst: 'small', motion: 'pop', shine: true },
  onItsWay: { burst: 'small', motion: 'pop', shine: true },
  brought: { burst: null, motion: 'pop', shine: true },
  partHandedOver: { burst: 'small', motion: 'pop', shine: false },
  handedOver: { burst: 'big', motion: 'pop', shine: true },
  backToMaking: { burst: null, motion: 'shake', shine: false },
  cancelled: { burst: null, motion: 'shake', shine: false },
  expired: { burst: null, motion: 'shake', shine: false },
});

/**
 * The attention alerts that call the player to the bar: while one waits, light beams turn behind the pill (the Quina
 * celebration's rays) and a small puff of confetti leaves it every PUFF_EVERY_MS, until they look. The bar's cancel asks
 * for them too, but it's bad news: no beams.
 */
export const beamsWhile = (event: PillEvent): boolean => event === 'pickupReady' || event === 'pickupPartReady';

/** How often a waiting pickup's pill puffs confetti (while its beams turn). */
export const PUFF_EVERY_MS = 4000;

/** How long an info alert stays open before it folds (UX.md § 5.2: shorter than the 4 s it was before 3 Dec). */
export const INFO_MS = 3000;

/** An order the bar cancelled (or that expired) ended: the event, or null for the player's own cancel. */
function endingEvent(order: Order): PillEvent | null {
  switch (order.status) {
    case 'handedOver':
      return 'handedOver';
    case 'expired':
      return 'expired';
    case 'cancelled':
      return order.cancellation?.by === 'customer' ? null : 'cancelled';
    case 'awaitingPayment':
    case 'placed':
    case 'ready':
    case 'unknown':
      return null;
    default:
      return order.status satisfies never;
  }
}

/** A station undid «ready»: more of the order is being made than before, and nothing new is the player's. */
export function backToMaking(order: Order, previous: Order | null): boolean {
  if (previous === null || !isOpen(order) || !isOpen(previous)) return false;
  const now = orderProgress(order).counts;
  const before = orderProgress(previous).counts;
  return now.making.lines > before.making.lines && now.withYou.lines === before.withYou.lines;
}

/** The lines a station undid «ready» on (being made now, ready or on its way before): what «De nou en preparació» names. */
export function undoneLines(order: Order, previous: Order | null): string[] {
  if (previous === null) return [];
  const before = new Map(orderProgress(previous).lines.map((line) => [line.lineId, line.state]));
  return orderProgress(order)
    .lines.filter((line) => line.state === 'making' && (before.get(line.lineId) === 'ready' || before.get(line.lineId) === 'onItsWay'))
    .map((line) => line.lineId);
}

/** The home's event for an order's change (UX.md § 5.3), or null when nothing the player should hear about happened. */
export function pillEventOf(order: Order, previous: Order | null): PillEvent | null {
  if (previous !== null && isOpen(previous) && !isOpen(order)) return endingEvent(order);
  if (!isOpen(order)) return null;
  // A pickup turned into a delivery (with what it took at once, `take`): one event, its own words.
  if (previous !== null && previous.handover.kind === 'pickup' && broughtOf(order) !== null) return 'brought';
  switch (orderMoment(order, previous)) {
    case 'ready':
      if (order.handover.kind !== 'pickup') return 'deliveryReady';
      return stillMaking(order) ? 'pickupPartReady' : 'pickupReady';
    case 'onItsWay':
      return 'onItsWay';
    case null:
      if (partHandedOver(order, previous)) return 'partHandedOver';
      return backToMaking(order, previous) ? 'backToMaking' : null;
    default:
      return null;
  }
}

/**
 * Whether an attention alert still asks the player for something, read from the order as it is now (its handover and its
 * lines' stages, never from the events that came: so a change comandes adds later ends it too). «Passa a la barra» asks
 * while the order is open, still a pickup, and something of it waits at the bar (a ready line no member has taken): a
 * member taking it to the player, the bar turning it into a delivery (comandes's `order.handover_changed`, D497), the
 * handover, a cancel or a station undoing «ready» each end it by themselves, with no tap. The bar's cancel asks until
 * the player has seen it.
 */
export function stillAsks(event: PillEvent, order: Order): boolean {
  switch (event) {
    case 'pickupReady':
    case 'pickupPartReady':
      return isOpen(order) && order.handover.kind === 'pickup' && orderProgress(order).counts.ready.lines > 0;
    case 'cancelled':
      return true;
    case 'deliveryReady':
    case 'onItsWay':
    case 'brought':
    case 'partHandedOver':
    case 'handedOver':
    case 'backToMaking':
    case 'expired':
      return false;
    default:
      return event satisfies never;
  }
}

/**
 * The info alert that says the new state when an attention alert ended by itself and the change brought no event of
 * its own: a pickup a member now brings says so («Te la portem», «No t'hem vist: a la taula B3»); else «De camí», or
 * «Llest … T'ho portaran».
 */
export function infoAfterAttention(order: Order): PillEvent | null {
  if (broughtOf(order) !== null) return 'brought';
  switch (liveStateOf(order)) {
    case 'onItsWay':
      return 'onItsWay';
    case 'ready':
      return order.handover.kind === 'pickup' ? null : 'deliveryReady';
    case 'placed':
    case 'held':
    case 'toPay':
    case null:
      return null;
    default:
      return null;
  }
}

/** An alert on the pill: its order, what happened, and since when (this page's clock). */
export interface PillAlert {
  readonly orderId: string;
  readonly event: PillEvent;
  readonly sinceMs: number;
  /** The lines it's about, when the order alone can't say (`backToMaking`: the ones undone); else all at its stage. */
  readonly lines?: readonly string[];
}

/**
 * When a ringing alert sounds again, after its start (ms): every 10 s for the first minute (6 times), then every 30 s,
 * and no more after 5 minutes (the pill stays open; only the sound and the buzz stop). UX.md § 5.3.
 */
export const REPEAT = Object.freeze({ firstEveryMs: 10_000, firstUntilMs: 60_000, thenEveryMs: 30_000, stopAfterMs: 300_000 });

/** Every repeat's offset from the alert's start, in order. */
export function repeatOffsets(): number[] {
  const first = Math.floor(REPEAT.firstUntilMs / REPEAT.firstEveryMs);
  const then = Math.floor((REPEAT.stopAfterMs - REPEAT.firstUntilMs) / REPEAT.thenEveryMs);
  return [
    ...Array.from({ length: first }, (_, i) => (i + 1) * REPEAT.firstEveryMs),
    ...Array.from({ length: then }, (_, i) => REPEAT.firstUntilMs + (i + 1) * REPEAT.thenEveryMs),
  ];
}

const OFFSETS = repeatOffsets();

/** The next repeat after `afterMs` for an alert that started ringing at `startMs`, or null when they're over. */
export function nextRepeatAt(startMs: number, afterMs: number): number | null {
  for (const offset of OFFSETS) if (startMs + offset > afterMs) return startMs + offset;
  return null;
}

/**
 * Which orders the open bar drawer shows the player (looking counts as acknowledging, UX.md § 5.2): an order's page
 * shows that order; Comandes's list shows all of them; Menú, the Cistella and a product page show none.
 */
export function seenInBar(nav: BarNav): { readonly all: true } | { readonly all: false; readonly orderId: string | null } {
  const top = nav.pages.at(-1);
  if (top === undefined) return nav.tab === 'orders' ? { all: true } : { all: false, orderId: null };
  return { all: false, orderId: top.kind === 'order' ? top.orderId : null };
}
