// The comandes event phones may subscribe to pushes for: the current Game's, as D1's `ordering_config` row says
// (public-config-store.ts, the phones' /ordering.json), or none while ordering is off. Kept in the Worker isolate's
// memory for currentEventTtlMs, so a flood of subscriptions reads D1 once per isolate that often, and a new event (the
// Assaig's, then the night's) is taken within it.

/** Reads the current event (null: ordering off); throws when D1 fails. */
export type ReadCurrentEvent = () => Promise<string | null>;

export class CurrentEvent {
  private readonly ttlMs: number;
  private cached: { atMs: number; eventId: string | null } | null = null;
  /** The read on its way, which callers at the same time share. */
  private reading: Promise<string | null> | null = null;

  constructor(ttlMs: number) {
    this.ttlMs = ttlMs;
  }

  /** The current event at `nowMs`, read again once the kept one is ttlMs old. A failed read isn't kept. */
  async get(nowMs: number, read: ReadCurrentEvent): Promise<string | null> {
    if (this.cached !== null && nowMs - this.cached.atMs < this.ttlMs) return this.cached.eventId;
    this.reading ??= read().then(
      (eventId) => {
        this.cached = { atMs: nowMs, eventId };
        this.reading = null;
        return eventId;
      },
      (error: unknown) => {
        this.reading = null;
        throw error;
      },
    );
    return this.reading;
  }
}
