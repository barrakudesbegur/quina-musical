// The supervisor's watchdog on the show process (E1 for a hung show). On 30 Nov the show's main thread blocked for good
// inside node-web-audio-api 2.3.0: its render thread had stopped (the clock froze; the binding prints no panic), so the
// control channel to it (256 messages) filled, and the next message, a node's GC finalizer, waited on it forever. The
// audio stopped, its HTTP port and socket went silent, it ignored SIGTERM, and only a person restarting it by hand
// brought it back. Nothing in the process can revive that render thread: the process must go. The show says
// `heartbeat` every SHOW_HEARTBEAT_MS from its main thread (night/ipc.ts), and it says much else besides (the meter ten
// times a second, health every 5 s): any line it writes is a sign of life. A show adopted by the supervisor that says
// nothing for SHOW_SILENT_MS is hung: SIGTERM, SIGKILL after SHOW_TERM_GRACE_MS, and E1's restart from its journal
// (with its cap and E1b). Never before the show is up (its start has its own timeout), never while it stops, and the
// silence counts only time the supervisor itself was awake and on time: a tick much later than due (the laptop slept,
// or this process was paged out under memory pressure and the show's lines wait unread in the socket) starts the count
// again, so a show is never killed for the supervisor's own pause.

/** The show says nothing at all for this long: it is hung. A GC pause, or pages read back in under memory pressure, take
 * far less; long rather than short, as a wrong kill sends a round back to Pausa (D366). */
export const SHOW_SILENT_MS = 8000;
/** After SIGTERM, a show still running this long later gets SIGKILL (a blocked main thread never runs its handler). */
export const SHOW_TERM_GRACE_MS = 2000;
/** «Torna a engegar el so» (E8) unanswered for this long: the show is hung, and restarts as above. */
export const SOUND_ANSWER_MS = 5000;
/** How often the supervisor looks. */
export const SHOW_WATCH_TICK_MS = 1000;
/** A look this much later than due means the supervisor didn't run meanwhile: the count starts again. */
export const SHOW_WATCH_LATE_MS = 2000;

/** A clock reading: monotonic (performance.now(), stands still while the Mac sleeps) and wall (Date.now()). */
export interface WatchTime {
  monoMs: number;
  wallMs: number;
}

/** One adopted show's silence, in the supervisor's own time. */
export class ShowWatch {
  private readonly silentMs: number;
  private readonly tickMs: number;
  /** Where the silence counts from: the adoption, else the supervisor's last late tick (monotonic ms). */
  private fromMs: number;
  private last: WatchTime;

  constructor(now: WatchTime, o: { silentMs?: number; tickMs?: number } = {}) {
    this.silentMs = o.silentMs ?? SHOW_SILENT_MS;
    this.tickMs = o.tickMs ?? SHOW_WATCH_TICK_MS;
    this.fromMs = now.monoMs;
    this.last = now;
  }

  /** One look, `lastHeardMs` the monotonic time of the show's last line: true once it has been silent long enough. */
  tick(now: WatchTime, lastHeardMs: number): boolean {
    const due = this.tickMs + SHOW_WATCH_LATE_MS;
    if (now.monoMs - this.last.monoMs > due || now.wallMs - this.last.wallMs > due) this.fromMs = now.monoMs;
    this.last = now;
    return now.monoMs - Math.max(this.fromMs, lastHeardMs) >= this.silentMs;
  }
}
