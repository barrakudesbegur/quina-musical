// The latest `drum` snapshot (D348), for a page that connects later: the relay keeps the one the show page sent last,
// as JSON text, and drops it when that page leaves (a closed page's drum is not the drum). Pure, so it is tested
// without a socket (tests/relay-drum-snapshot.test.ts); relay/server.ts keeps one, keyed by socket.
export class LatestDrum<K> {
  private latest: { page: K; text: string } | null = null;

  /** A show page sent a snapshot. */
  sent(page: K, text: string): void {
    this.latest = { page, text };
  }

  /** The snapshot a listener hears on its hello, or null. */
  current(): string | null {
    return this.latest?.text ?? null;
  }

  /** A socket closed: the snapshot goes with the page that sent it. */
  left(page: K): void {
    if (this.latest?.page === page) this.latest = null;
  }
}
