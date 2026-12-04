// The song pushes' tunables (the user, 4 Dec 2026: a push when a song lands on one of a phone's cards, opted into in
// Ajustos › Avisos). Their rows live in quina-ordering's D1 (song-links.ts), never in the GameRoom's Durable Object.
export const SONG_PUSHES = Object.freeze({
  /**
   * The most phones one landing pushes to: the Workers Free plan allows 50 subrequests per invocation (each laptop
   * message to the GameRoom is one), and each push is one POST to its push service, sent once (no retry: the next
   * landing comes within a minute). Over it, a random share of them, so nobody is always left out; the Paid plan's
   * 1,000 would lift it.
   */
  maxPerLanding: 40,
  /** A landing older than this when the cloud hears it (a journal catching up after the link was down) pushes nothing. */
  freshMs: 60_000,
  /** How long a push service keeps it for an offline phone: a song is soon past. */
  ttlSec: 120,
  /** A link goes this long after its last use (the phone renews it each time the app opens), as an order's. */
  linkIdleMs: 24 * 60 * 60 * 1000,
  /** A renewal is written at most this often. */
  touchEveryMs: 60 * 60 * 1000,
  /** The largest subscribe or unsubscribe body. */
  maxBodyBytes: 4 * 1024,
});
