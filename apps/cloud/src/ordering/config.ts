// The tunables of the cloud's side of ordering through comandes (D401, D403, D404): the card entries' sync and the
// phones' /ordering.json. The phones' cache time is the protocol's (ORDERING_CONFIG_MAX_AGE_S), since the player shares it.

export const ORDERING = Object.freeze({
  /** One request to comandes gives up after this long; a timeout is a failure that may pass, so it is retried. */
  requestTimeoutMs: 10_000,
  /**
   * A sync that failed in a way that may pass (no answer, a timeout, HTTP 408, 425, 429 or 5xx) is tried again with the
   * GameRoom's alarm: the first retry about 2 s later, doubling up to a minute, each one between half and all of its step
   * (jitter). A minute's cap keeps a comandes outage at about 120 rows written an hour (each retry writes its result and
   * sets the alarm), and the card entries at most a minute behind once comandes is back. A new round's windows don't wait
   * for the step: they are sent at once (only the latest wanted values count).
   */
  retryFirstMs: 2_000,
  retryCapMs: 60_000,
  /** comandes's `Retry-After` (429, 503) is honoured, up to this long. */
  retryAfterCapMs: 5 * 60_000,
  /**
   * The phones' config (/ordering.json) D1 refused is tried again this long after, on the GameRoom's alarm or a call into
   * it: one alarm (a Durable Object row) per try while D1 is down, about 120 an hour, and phones at most this long behind
   * once it's back (they keep theirs ORDERING_CONFIG_MAX_AGE_S).
   */
  configRetryMs: 30_000,
  /** How long the comandes event's name, shown in Admin to check the link (the «Assaig» event or the Quina's), is kept in memory. */
  eventNameTtlMs: 10 * 60_000,
  /** The longest error text kept for Admin. */
  maxErrorLength: 300,
});
