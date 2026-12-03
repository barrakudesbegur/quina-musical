// The live order pill's own state (UX.md § 5.2; logic/pill.ts says what it shows): which order's alert is open and
// until when, the orders that have just ended and stay on it a moment (the ✓ for 3 s, a cancel for 60 s or until
// opened), and the one sentence the status region speaks per alert. PlayerApp drives it from the orders' moments, after
// the game's quiet window (§ 5.4); the shell's first chunk carries it (no ordering chunk needed to draw the pill).
import type { Order } from '../../../packages/comandes/index.ts';
import {
  ALERT_MS,
  CANCELLED_MS,
  HANDED_OVER_MS,
  NO_ENDINGS,
  pillMoment,
  pillNews,
  pillSentence,
  withEnding,
  withoutEnding,
  type PillEnded,
  type PillEnding,
} from './logic/pill.ts';

type Timer = ReturnType<typeof setTimeout>;

export class OrderPillState {
  /** The order whose alert is open (the pill grown, its words showing), or null: compact. */
  alerted = $state<string | null>(null);
  /** Orders that have just ended, by id: the pill shows them a moment longer. */
  endings = $state.raw<ReadonlyMap<string, PillEnded>>(NO_ENDINGS);
  /** The status region's words: one sentence per alert (polite; it never moves focus). */
  news = $state('');

  private alertTimer: Timer | null = null;
  private endTimers: Partial<Record<string, Timer>> = {};

  /**
   * The order's alert opens for ALERT_MS (another's folds), and the status region says it. Nothing for a moment with no
   * words (placed, back to being made, handed over).
   */
  alert(order: Order): void {
    const moment = pillMoment(order, this.endings.get(order.id)?.kind ?? null);
    const news = moment === null ? null : pillNews(order, moment);
    if (news === null) return;
    if (this.alertTimer !== null) clearTimeout(this.alertTimer);
    this.alerted = order.id;
    this.news = pillSentence(order, news);
    this.alertTimer = setTimeout(() => {
      this.fold();
    }, ALERT_MS);
  }

  /** Back to compact: the 4 s are up, the player scrolled, opened the order, or a drawer opened. */
  fold(): void {
    if (this.alertTimer !== null) clearTimeout(this.alertTimer);
    this.alertTimer = null;
    this.alerted = null;
  }

  /** An order handed over or cancelled: it stays on the pill (HANDED_OVER_MS, CANCELLED_MS), then goes. */
  end(order: Order, kind: PillEnding): void {
    this.endings = withEnding(this.endings, { order, kind });
    const before = this.endTimers[order.id];
    if (before !== undefined) clearTimeout(before);
    this.endTimers[order.id] = setTimeout(
      () => {
        this.forget(order.id);
      },
      kind === 'handedOver' ? HANDED_OVER_MS : CANCELLED_MS,
    );
  }

  /** The player opened it (a cancel is seen), or its time is up: off the pill. */
  forget(orderId: string): void {
    const timer = this.endTimers[orderId];
    if (timer !== undefined) clearTimeout(timer);
    this.endTimers = Object.fromEntries(Object.entries(this.endTimers).filter(([id]) => id !== orderId));
    if (this.endings.has(orderId)) this.endings = withoutEnding(this.endings, orderId);
    if (this.alerted === orderId) this.fold();
  }

  /** Every timer stopped (the app stopping). */
  stop(): void {
    this.fold();
    for (const timer of Object.values(this.endTimers)) if (timer !== undefined) clearTimeout(timer);
    this.endTimers = {};
  }
}
