// The cards' prices on comandes, for the projector (the user, 4 Dec 2026: "make sure they use the prices from
// comandes"): the cloud's public `/card-prices.json` (protocol card-prices.ts), asked every `STAGE.cardPrices.refreshMs`
// and again as soon as a scene that shows prices comes on. An answer is used for `maxAgeMs` after it came: a cloud or a
// comandes that stops answering (no internet at the venue) leaves no price on screen rather than an old one.
import { readCardPrices, type CardPrices } from '@quina/protocol';

export interface CardPricesTiming {
  refreshMs: number;
  maxAgeMs: number;
}

/** The last answer, when it came (ms, this page's clock). */
export interface PricesHeard {
  prices: CardPrices;
  atMs: number;
}

/** What the screen shows now: the last answer while it's fresh, else none. Pure. */
export function pricesNow(heard: PricesHeard | null, nowMs: number, maxAgeMs: number): CardPrices | null {
  return heard !== null && nowMs - heard.atMs <= maxAgeMs ? heard.prices : null;
}

/** Asks `url` on a timer and on `refresh()`, and calls `onChange` whenever what the screen shows changes. */
export class CardPricesFeed {
  private heard: PricesHeard | null = null;
  private shown: CardPrices | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private asking = false;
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

  /** Ask now (one at a time); a failed or odd answer keeps the last one until it is too old. */
  async refresh(): Promise<void> {
    if (!this.asking) {
      this.asking = true;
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
    const now = pricesNow(this.heard, Date.now(), this.timing.maxAgeMs);
    if (JSON.stringify(now) === JSON.stringify(this.shown)) return;
    this.shown = now;
    this.onChange();
  }
}
