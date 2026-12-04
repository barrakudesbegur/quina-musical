// The live order pill's own state (UX.md § 5.2–§ 5.3; logic/pill.ts says what it shows, logic/pill-alerts.ts which
// event is which): the alert open on it, the orders that have just ended and stay on it a moment (the ✓ for 3 s, an
// expiry for 60 s, the bar's cancel until it's seen), and the one sentence the status region speaks per alert. Two kinds
// of alert (the user, 3 Dec):
// - **attention** (a pickup ready, whole or a part; the bar's cancel): the pill opens and stays open, ringing
//   (ringer.ts), until the player looks (a tap on it, that order's page or Comandes in the bar drawer) or the order
//   stops asking (logic/pill-alerts.ts stillAsks: taken to them, turned into a delivery, handed over). Several: one at a
//   time, the oldest first, and the pill says how many more wait;
// - **info** (the rest): it opens INFO_MS and folds by itself; a scroll of the home or a drawer opening folds it sooner.
//   While an attention alert is open, an info alert only speaks (its sound and sentence): the pill stays on what asks.
// PlayerApp drives it from the orders' changes, after the game's quiet window (§ 5.4); the shell's first chunk carries
// it (no ordering chunk needed to draw the pill).
import type { Order } from '../../../packages/comandes/index.ts';
import type { QuietWindow } from '../device/cue-wait.ts';
import { CANCELLED_MS, HANDED_OVER_MS, NO_ENDINGS, eventNews, pillSentence, withEnding, withoutEnding, type PillEnded, type PillEnding } from './logic/pill.ts';
import { ALERT_KIND, INFO_MS, stillAsks, type PillAlert, type PillEvent } from './logic/pill-alerts.ts';
import { AlertRinger } from './ringer.ts';

type Timer = ReturnType<typeof setTimeout>;

/** An event played on the pill: whose, which, and a count, so its effect plays once. */
export interface PlayedEvent {
  readonly key: number;
  readonly orderId: string;
  readonly event: PillEvent;
}

/** What the pill's alert needs from the app: the beat (its sound and buzz), the game's quiet, the page hidden. */
export interface PillHooks {
  readonly beat: (alert: PillAlert) => void;
  readonly quiet: () => readonly QuietWindow[];
  readonly hidden: () => boolean;
}

const NO_HOOKS: PillHooks = {
  beat: () => {
    // nothing plays (the gallery, tests)
  },
  quiet: () => [],
  hidden: () => false,
};

export class OrderPillState {
  /** Attention alerts the player hasn't looked at, oldest first: the first is open on the pill. */
  attention = $state.raw<readonly PillAlert[]>([]);
  /** The info alert open for INFO_MS, or null. */
  info = $state.raw<PillAlert | null>(null);
  /** Orders that have just ended, by id: the pill shows them a moment longer. */
  endings = $state.raw<ReadonlyMap<string, PillEnded>>(NO_ENDINGS);
  /** The status region's words: one sentence per alert (polite; it never moves focus). */
  news = $state('');
  /** The open attention alert's sound and buzz still repeat (its ring pulses). */
  ringing = $state(false);
  /** The last event played on the pill (its effect: logic/pill-alerts.ts PILL_EFFECT), or null; `key` counts them. */
  played = $state.raw<PlayedEvent | null>(null);

  /** The alert open on the pill: the oldest attention alert, else the info one, else null (compact). */
  readonly open: PillAlert | null = $derived(this.attention[0] ?? this.info);
  /** Its order, or null. */
  readonly alerted: string | null = $derived(this.open?.orderId ?? null);
  /** The open alert asks for the player (it stays until they look). */
  readonly sticky: boolean = $derived(this.attention.length > 0);
  /** Attention alerts waiting behind the open one. */
  readonly waiting: number = $derived(Math.max(0, this.attention.length - 1));

  private infoTimer: Timer | null = null;
  private endTimers: Partial<Record<string, Timer>> = {};
  private readonly ringer: AlertRinger;

  constructor(hooks: PillHooks = NO_HOOKS) {
    this.ringer = new AlertRinger({ ...hooks, ringing: (on) => (this.ringing = on) });
  }

  /**
   * An order's event (after the game's quiet). Attention: it joins the queue (an alert already there for that order is
   * replaced in its place), and rings once it's the oldest; `played`: its first beat played with it (else, the page
   * hidden, it plays when the page shows). Info: it opens INFO_MS, unless an attention alert holds the pill. Either way
   * the status region says it. Nothing for an event that opens no alert (the whole handover: the ✓).
   */
  raise(order: Order, event: PillEvent, played = true, lines: readonly string[] = []): void {
    const news = eventNews(order, event, lines);
    if (news === null) return;
    this.news = pillSentence(order, news);
    const alert: PillAlert = { orderId: order.id, event, sinceMs: Date.now(), lines };
    if (ALERT_KIND[event] === 'attention') {
      const at = this.attention.findIndex((a) => a.orderId === order.id);
      this.attention = at < 0 ? [...this.attention, alert] : this.attention.map((a, i) => (i === at ? alert : a));
      if (this.info?.orderId === order.id) this.foldInfo();
      // A cancel on the pill stays until it's seen, not 60 s.
      const ending = this.endings.get(order.id);
      if (ending !== undefined) this.timeEnding(order.id, ending.kind);
      this.follow(played);
      return;
    }
    this.foldInfo();
    if (this.attention.length > 0) return;
    this.info = alert;
    this.infoTimer = setTimeout(() => {
      this.foldInfo();
    }, INFO_MS);
  }

  /**
   * The order changed: an attention alert it no longer asks for (logic/pill-alerts.ts stillAsks: a member brings it, the
   * bar made it a delivery, it's handed over or undone) ends by itself, its sound and buzz at once, no tap. Returns
   * whether one ended (the app then says the new state as news).
   */
  orderChanged(order: Order): boolean {
    const asking = this.attention.find((a) => a.orderId === order.id);
    if (asking === undefined || stillAsks(asking.event, order)) return false;
    this.acknowledge(order.id, false);
    return true;
  }

  /**
   * The player looked at this order (they tapped the pill, or its page shows): its attention alert ends, its sound and
   * buzz stop at once, and a cancel they've now seen leaves the pill. The same when the order stopped asking by itself
   * (`seen` false: a cancel stays on the pill for its 60 s).
   */
  acknowledge(orderId: string, seen = true): void {
    const had = this.attention.some((a) => a.orderId === orderId);
    if (had) {
      this.attention = this.attention.filter((a) => a.orderId !== orderId);
      this.follow(false);
    }
    if (seen && this.endings.get(orderId)?.kind === 'cancelled') this.forget(orderId);
    else if (had && this.endings.get(orderId)?.kind === 'cancelled') this.timeEnding(orderId, 'cancelled');
  }

  /** The player looked at every order (Comandes's list): every attention alert ends. */
  acknowledgeAll(): void {
    const seen = this.attention.map((a) => a.orderId);
    // All at once: the next one in line never rings on its way out.
    this.attention = [];
    this.follow(false);
    for (const orderId of seen) if (this.endings.get(orderId)?.kind === 'cancelled') this.forget(orderId);
  }

  /** An event's beat plays on the pill now (with its sound and buzz: PlayerApp.alertPill), whether it opens or not. */
  play(orderId: string, event: PillEvent): void {
    this.played = { key: (this.played?.key ?? 0) + 1, orderId, event };
  }

  /** An info alert folds at once (a scroll of the home, a drawer opening); an attention alert stays. */
  fold(): void {
    this.foldInfo();
  }

  /** The page shows again: an attention alert still waiting plays once more. */
  visible(): void {
    this.ringer.visible();
  }

  /**
   * An order handed over or cancelled: it stays on the pill (the ✓ HANDED_OVER_MS; a cancel CANCELLED_MS, or while its
   * attention alert waits, until it's seen), then goes.
   */
  end(order: Order, kind: PillEnding): void {
    this.endings = withEnding(this.endings, { order, kind });
    this.timeEnding(order.id, kind);
  }

  /** The player opened it (a cancel is seen), or its time is up: off the pill. */
  forget(orderId: string): void {
    const timer = this.endTimers[orderId];
    if (timer !== undefined) clearTimeout(timer);
    this.endTimers = Object.fromEntries(Object.entries(this.endTimers).filter(([id]) => id !== orderId));
    if (this.endings.has(orderId)) this.endings = withoutEnding(this.endings, orderId);
    if (this.attention.some((a) => a.orderId === orderId)) {
      this.attention = this.attention.filter((a) => a.orderId !== orderId);
      this.follow(false);
    }
    if (this.info?.orderId === orderId) this.foldInfo();
  }

  /** Every timer stopped (the app stopping). */
  stop(): void {
    this.foldInfo();
    this.ringer.stop();
    for (const timer of Object.values(this.endTimers)) if (timer !== undefined) clearTimeout(timer);
    this.endTimers = {};
  }

  /** The ringer follows the oldest attention alert. */
  private follow(played: boolean): void {
    this.ringer.follow(this.attention[0] ?? null, played);
  }

  private foldInfo(): void {
    if (this.infoTimer !== null) clearTimeout(this.infoTimer);
    this.infoTimer = null;
    this.info = null;
  }

  /** An ending's time on the pill; a cancel the player still has to see has none (its attention alert holds it). */
  private timeEnding(orderId: string, kind: PillEnding): void {
    const before = this.endTimers[orderId];
    if (before !== undefined) clearTimeout(before);
    if (kind === 'cancelled' && this.attention.some((a) => a.orderId === orderId)) {
      this.endTimers = Object.fromEntries(Object.entries(this.endTimers).filter(([id]) => id !== orderId));
      return;
    }
    this.endTimers[orderId] = setTimeout(
      () => {
        this.forget(orderId);
      },
      kind === 'handedOver' ? HANDED_OVER_MS : CANCELLED_MS,
    );
  }
}
