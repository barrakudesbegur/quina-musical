// Whether a page's WebSocket is alive. A line can die without a goodbye: a mobile network forgets a quiet connection, a
// phone changes network, the laptop drops off the hotspot's Wi-Fi. The browser then goes on saying it's open, and the page
// stays as it was with no «Reconnectant»: on 24 Dec 2026 an iPhone page that had waited through the doors still said
// «Comencem de seguida!» with round 1 playing, and a console kept its buttons lit with nobody at the other end. So a
// connection that has said nothing for a while is asked something the other end always answers (a `clock.ping`), and given
// up when no answer comes; one that never opens is given up too. Asking also keeps the networks in between from
// forgetting the connection. Off screen nothing is asked: a page's timers sleep there.

export interface LineTimes {
  /** A connection that isn't there by then is tried again. */
  readonly openMs: number;
  /** Nothing heard for this long, plus up to `spreadMs` at random (a whole room falls quiet at once): ask. */
  readonly quietMs: number;
  readonly spreadMs: number;
  /** No answer by then: the line is dead. */
  readonly answerMs: number;
}

export const LINE_TIMES = Object.freeze({
  /** To the cloud, where an ask is a billed message. In play the songs come sooner, so little is asked. */
  cloud: Object.freeze({ openMs: 15_000, quietMs: 30_000, spreadMs: 10_000, answerMs: 8_000 }),
  /** To the laptop, which speaks every 5 s while the show runs (`engine.health`). It carries the presenters' console, so a
   *  dead one says so within about 11 s. */
  lan: Object.freeze({ openMs: 5_000, quietMs: 7_000, spreadMs: 0, answerMs: 4_000 }),
} satisfies Record<string, LineTimes>);

export interface LineTimers {
  set(run: () => void, ms: number): unknown;
  clear(id: unknown): void;
}

export interface LineWatchOptions {
  times: LineTimes;
  timers: LineTimers;
  random: () => number;
  hidden: () => boolean;
  /** Asks the other end; false when it couldn't even be sent. */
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
    this.arm(this.o.times.openMs, () => (this.o.hidden() ? this.opening() : this.o.dead()));
  }

  /** Something came, whatever it was. */
  heard(): void {
    this.arm(this.o.times.quietMs + this.o.random() * this.o.times.spreadMs, () => {
      if (this.o.hidden()) return this.heard();
      if (!this.o.ask()) return this.o.dead();
      this.arm(this.o.times.answerMs, () => (this.o.hidden() ? this.heard() : this.o.dead()));
    });
  }

  /** Nothing to watch: the connection is over, or it's open and hasn't spoken yet. */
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
