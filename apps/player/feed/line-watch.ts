// Whether the feed's connection is alive. A line can die without a goodbye: a mobile network forgets a quiet connection,
// a phone changes network. The browser then goes on saying it's open, and the page stayed as it was, with no «Reconnectant»,
// for the rest of the night (24 Dec 2026: an iPhone page that had waited through the doors still said «Comencem de seguida!»
// with round 1 playing). So a connection that has said nothing for a while is asked something the cloud always answers (a
// clock ping), and given up when no answer comes; one that never opens is given up too. In play the songs come sooner
// than that, so nothing is asked. Asking also keeps the networks in between from forgetting the connection.
// Off screen nothing is asked: coming back decides (cloud-feed.ts onVisibility).
import type { Timers } from './cloud-feed.ts';

export const LINE_WATCH = Object.freeze({
  /** A connection that hasn't opened and sent its snapshot by then is tried again. */
  openMs: 15_000,
  /** Nothing heard for this long, plus up to `spreadMs` at random (a whole room falls quiet at once): ask. */
  quietMs: 30_000,
  spreadMs: 10_000,
  /** No answer by then: the line is dead. */
  answerMs: 8_000,
});

export interface LineWatchOptions {
  timers: Timers;
  random: () => number;
  hidden: () => boolean;
  /** Asks the cloud; false when it couldn't even be sent. */
  ask: () => boolean;
  dead: () => void;
}

export class LineWatch {
  private readonly o: LineWatchOptions;
  private timer: unknown = null;

  constructor(options: LineWatchOptions) {
    this.o = options;
  }

  /** A connection was asked for. */
  opening(): void {
    this.arm(LINE_WATCH.openMs, () => (this.o.hidden() ? this.opening() : this.o.dead()));
  }

  /** Something came, whatever it was. */
  heard(): void {
    this.arm(LINE_WATCH.quietMs + this.o.random() * LINE_WATCH.spreadMs, () => {
      if (this.o.hidden()) return this.heard();
      if (!this.o.ask()) return this.o.dead();
      this.arm(LINE_WATCH.answerMs, () => (this.o.hidden() ? this.heard() : this.o.dead()));
    });
  }

  /** The connection is over: nothing to watch. */
  stop(): void {
    if (this.timer !== null) this.o.timers.clear(this.timer);
    this.timer = null;
  }

  private arm(ms: number, then: () => void): void {
    this.stop();
    this.timer = this.o.timers.set(() => {
      this.timer = null;
      then();
    }, ms);
  }
}
