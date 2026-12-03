// The comandes event phones may subscribe to pushes for: the current Game's, as D1's `ordering_config` row says
// (public-config-store.ts, the phones' /ordering.json), with the API base that names its comandes environment, or none
// while ordering is off. Kept in the Worker isolate's memory for currentEventTtlMs, so a flood of subscriptions (and
// webhooks) reads D1 once per isolate that often, and a new event (the Assaig's, then the night's) is taken within it.

/**
 * The current Game's comandes event, the API base of its link (link.ts environmentOf names its environment) and its
 * client key (`cpk_…`, which the order read sends beside the secret key).
 */
export interface ComandesEventRef {
  eventId: string;
  apiBase: string;
  clientKey: string;
}

/** Reads the current event (null: ordering off); throws when D1 fails. */
export type ReadCurrentEvent = () => Promise<ComandesEventRef | null>;

export class CurrentEvent {
  private readonly ttlMs: number;
  private cached: { atMs: number; event: ComandesEventRef | null } | null = null;
  /** The read on its way, which callers at the same time share. */
  private reading: Promise<ComandesEventRef | null> | null = null;

  constructor(ttlMs: number) {
    this.ttlMs = ttlMs;
  }

  /** The current event at `nowMs`, read again once the kept one is ttlMs old. A failed read isn't kept. */
  async get(nowMs: number, read: ReadCurrentEvent): Promise<ComandesEventRef | null> {
    if (this.cached !== null && nowMs - this.cached.atMs < this.ttlMs) return this.cached.event;
    this.reading ??= read().then(
      (event) => {
        this.cached = { atMs: nowMs, event };
        this.reading = null;
        return event;
      },
      (error: unknown) => {
        this.reading = null;
        throw error;
      },
    );
    return this.reading;
  }
}
