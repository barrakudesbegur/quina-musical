// The cards' prices on comandes, for every screen that shows one (the user, 4 Dec 2026: "make sure they use the prices
// from comandes"): the projector's start screen and Break, and the phone's Break page. `/card-prices.json` at the
// page's own origin (protocol card-prices.ts: the cloud's route, or the laptop relay's, which forwards to the cloud its
// link is connected to) is the one source: card-types.json's price rules only set comandes's
// prices (the cloud, D403), never a screen's. An answer is used for `maxAgeMs` after it came, so a cloud or a comandes
// that stops answering (no internet at the venue) leaves no price on screen rather than an old one. The projector asks
// on a timer (`start`); the phone only while its Break page shows a price, and at a round's change (`refresh`).
import { CARD_ENTRY_TYPES, readCardPrices, type CardPrices } from '@quina/protocol';

export interface CardPricesTiming {
  refreshMs: number;
  maxAgeMs: number;
}

/** The last answer, when it came (ms, this page's clock). */
export interface PricesHeard {
  prices: CardPrices;
  atMs: number;
}

/**
 * What a printed card type costs players now, from comandes's menu, or null: comandes not linked or not read (`prices`
 * null), a type comandes doesn't sell, or one off sale. Pure.
 */
export function cardPriceOf(prices: CardPrices | null, type: string): number | null {
  if (!prices?.linked) return null;
  const entry = CARD_ENTRY_TYPES.find((t) => t === type);
  return entry === undefined ? null : prices.prices[entry];
}

/**
 * Whether a screen that asks only when it must (the phone) should ask now: as the page with a price comes into view, at
 * every round's change (comandes's prices move with the rounds, D403), and every `refreshMs` while that page shows. Pure.
 */
export function pricesDue(input: { shown: boolean; wasShown: boolean; round: number | null; lastRound: number | null; nowMs: number; askedAtMs: number; refreshMs: number }): boolean {
  const { shown, wasShown, round, lastRound, nowMs, askedAtMs, refreshMs } = input;
  return round !== lastRound || (shown && (!wasShown || nowMs - askedAtMs >= refreshMs));
}

/** What the screen shows now: the last answer while it's fresh, else none. Pure. */
export function pricesNow(heard: PricesHeard | null, nowMs: number, maxAgeMs: number): CardPrices | null {
  return heard !== null && nowMs - heard.atMs <= maxAgeMs ? heard.prices : null;
}

/** Asks `url` on `refresh()` (and on a timer from `start()`), and calls `onChange` whenever what the screen shows changes. */
export class CardPricesFeed {
  private heard: PricesHeard | null = null;
  private shown: CardPrices | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private asking = false;
  /** When it last asked (ms, `Date.now()`), or −∞. */
  askedAtMs = Number.NEGATIVE_INFINITY;
  private readonly url: string;
  private readonly timing: CardPricesTiming;
  private readonly onChange: () => void;

  constructor(url: string, timing: CardPricesTiming, onChange: () => void) {
    this.url = url;
    this.timing = timing;
    this.onChange = onChange;
  }

  start(): void {
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), this.timing.refreshMs);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /** The prices to draw now. */
  get prices(): CardPrices | null {
    return this.shown;
  }

  /** Ask now (one at a time); a failed or odd answer keeps the last one until it is too old, and one already too old is
   * dropped before asking, so a screen coming back never shows it while the answer is on its way. */
  async refresh(): Promise<void> {
    this.settle();
    if (!this.asking) {
      this.asking = true;
      this.askedAtMs = Date.now();
      try {
        const response = await fetch(this.url, { cache: 'no-store' });
        const prices = response.ok ? readCardPrices(await response.json()) : null;
        if (prices) this.heard = { prices, atMs: Date.now() };
      } catch {
        // Offline or not JSON: as no answer.
      } finally {
        this.asking = false;
      }
    }
    this.settle();
  }

  /** What shows now (the last answer while fresh), telling `onChange` when it changed. */
  private settle(): void {
    const now = pricesNow(this.heard, Date.now(), this.timing.maxAgeMs);
    if (JSON.stringify(now) === JSON.stringify(this.shown)) return;
    this.shown = now;
    this.onChange();
  }
}
