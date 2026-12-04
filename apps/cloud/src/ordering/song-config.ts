// The song pushes' tunables (the user, 4 Dec 2026: a push when a song lands on one of a phone's cards, opted into in
// Ajustos › Avisos). The phones' links live in quina-ordering's D1 (song-links.ts); the queue of landings to push, in
// the GameRoom's SQLite with the journal (song-pushes.ts).
export const SONG_PUSHES = Object.freeze({
  /**
   * The subrequests one drain of the queue may make (pushes with their one retry, D1's reads and deletes): Workers Paid
   * allows 10,000 per invocation (developers.cloudflare.com/workers/platform/limits, «Subrequests»; D442), and the
   * GameRoom's own work (the journal, ordering, R2) shares them. A night of 600 subscribed phones, a third of them
   * holding a song, is about 600 per landing. Past it, the alarm drains on with a fresh budget.
   */
  subrequestsPerDrain: 2_000,
  /** Pushes in flight at once: Workers' six simultaneous connections per invocation (the same limits page). */
  concurrency: 6,
  /** A landing older than this when the cloud hears it (a journal catching up after the link was down) pushes nothing. */
  freshMs: 60_000,
  /** A queued landing not pushed this long after it landed (the cloud down meanwhile) is dropped: the song is long past. */
  staleMs: 5 * 60_000,
  /** How long a push service keeps it for an offline phone: a song is soon past. */
  ttlSec: 120,
  /** A link goes this long after its last use (the phone renews it each time the app opens), as an order's. */
  linkIdleMs: 24 * 60 * 60 * 1000,
  /** A renewal is written at most this often. */
  touchEveryMs: 60 * 60 * 1000,
  /** The largest subscribe or unsubscribe body. */
  maxBodyBytes: 4 * 1024,
});
