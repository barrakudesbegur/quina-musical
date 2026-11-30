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
//
// The same hang began earlier, with the main thread still alive (the verify run of 30 Nov): the render thread stalled
// (the decoded audio paged out), the engine's watchdog (D284) said so, and for about 3 minutes the show answered
// everything, heartbeats and HTTP included, while its clock stood still and the Check on screen never ended; E8's
// «Torna a engegar el so» answered «restarted» and changed nothing. So the stall the show reports (`audioStall`) is a
// hang of its own (StallWatch): stalled for STALL_SOUND_MS, the supervisor restarts the sound itself, as E8's button
// does; still stalled STALL_RESTART_MS after a restart (its own, or a person's), the show is hung and goes as above.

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
/**
 * The show has said its audio clock is stalled for this long (the supervisor's own time, from the first look that heard
 * it): the supervisor sends «Torna a engegar el so» itself, as E8's button does. The show says it about 3 s after its
 * clock slowed (AUDIO_WATCHDOG: slow for 2 s, then a resume() and one more sample) and takes it back after 2 s of a
 * clock that runs. The stalls that ended by themselves in the soaks and verify runs of 29–30 Nov (memory pressure, the
 * clock at 2–45 % of wall time) stayed said for about 10 s at most, and the Output moves a device that stopped pulling
 * audio to no device within 2 s, where the clock runs on its own: 15 s rides those out. The hang of 30 Nov (0 %) lasted
 * 3 minutes.
 */
export const STALL_SOUND_MS = 15_000;
/**
 * A «Torna a engegar el so» during a stall (the supervisor's own or a person's) that hasn't brought the clock back this
 * long after it was sent: the show is hung. Its answer takes up to SOUND_ANSWER_MS (none at all is a hang already), then
 * the clock must run well for AUDIO_WATCHDOG's 2 s window, sampled each second, before the show takes the stall back:
 * 8 s, and 2 s more.
 */
export const STALL_RESTART_MS = 10_000;

/** A clock reading: monotonic (performance.now(), stands still while the Mac sleeps) and wall (Date.now()). */
export interface WatchTime {
  monoMs: number;
  wallMs: number;
}

/** Whether a look came much later than due: the supervisor didn't run meanwhile (paged out, or the Mac asleep). */
const lateTick = (last: WatchTime, now: WatchTime, tickMs: number): boolean => {
  const due = tickMs + SHOW_WATCH_LATE_MS;
  return now.monoMs - last.monoMs > due || now.wallMs - last.wallMs > due;
};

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
    if (lateTick(this.last, now, this.tickMs)) this.fromMs = now.monoMs;
    this.last = now;
    return now.monoMs - Math.max(this.fromMs, lastHeardMs) >= this.silentMs;
  }
}

/** What the stall asks of the supervisor at a look: restart the sound, take the show as hung, or nothing yet. */
export type StallStep = 'restartSound' | 'hung' | null;

/** One adopted show's audio-clock stall (its `audioStall`), in the supervisor's own time, as ShowWatch counts silence: a
 * late look starts the counts again, so a stall the show took back while the supervisor was paused never kills it. */
export class StallWatch {
  private readonly soundMs: number;
  private readonly restartMs: number;
  private readonly tickMs: number;
  /** Since when the show has said its clock is stalled (monotonic ms: the first look that heard it, else the last late
   * look), or null while it advances. */
  private fromMs: number | null = null;
  /** When the last «Torna a engegar el so» was sent (monotonic ms; a late look moves it to that look), or null: none
   * during this stall. */
  private soundAtMs: number | null = null;
  private last: WatchTime;

  constructor(now: WatchTime, o: { soundMs?: number; restartMs?: number; tickMs?: number } = {}) {
    this.soundMs = o.soundMs ?? STALL_SOUND_MS;
    this.restartMs = o.restartMs ?? STALL_RESTART_MS;
    this.tickMs = o.tickMs ?? SHOW_WATCH_TICK_MS;
    this.last = now;
  }

  /** A «Torna a engegar el so» sent now: a person's (E8's button) or the supervisor's after a 'restartSound'. One sent
   * while the clock advances is forgotten at the next look. */
  soundRestarted(now: WatchTime): void {
    this.soundAtMs = now.monoMs;
  }

  /** How long the stall has lasted in the supervisor's own time, or null while the clock advances. */
  stalledForMs(now: WatchTime): number | null {
    return this.fromMs === null ? null : now.monoMs - this.fromMs;
  }

  /**
   * One look, `stalled` the show's last word on its clock: 'restartSound' once it has been stalled for soundMs with no
   * restart sent, 'hung' once it has been stalled that long and the restart sent restartMs ago didn't bring it back.
   */
  tick(now: WatchTime, stalled: boolean): StallStep {
    const late = lateTick(this.last, now, this.tickMs);
    this.last = now;
    if (!stalled) {
      this.fromMs = this.soundAtMs = null;
      return null;
    }
    if (this.fromMs === null || late) this.fromMs = now.monoMs;
    if (late && this.soundAtMs !== null) this.soundAtMs = now.monoMs;
    if (now.monoMs - this.fromMs < this.soundMs) return null;
    if (this.soundAtMs === null) return 'restartSound';
    return now.monoMs - this.soundAtMs >= this.restartMs ? 'hung' : null;
  }
}
