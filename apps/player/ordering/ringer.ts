// The attention alert's ring (UX.md § 5.3; logic/pill-alerts.ts REPEAT): while the pill's attention alert waits for the
// player, its sound and its buzz come again, every 10 s for the first minute, then every 30 s, and stop after 5 minutes
// (the pill stays open). A repeat waits out the game's quiet windows (§ 5.4: a landing, your-song's flash, the Check's
// ribbon) and never plays while the page is hidden; when the page shows again with the alert still there, it plays once
// more. One alert at a time: the pill's oldest; when it's acknowledged (or ends by itself) the next one rings from the
// start. Plain timers (no runes), so the tests drive it with fake ones.
import { cueStart, type QuietWindow } from '../device/cue-wait.ts';
import { nextRepeatAt, type PillAlert } from './logic/pill-alerts.ts';

export interface RingerHooks {
  /** The alert's sound and buzz, once. */
  readonly beat: (alert: PillAlert) => void;
  /** The windows the game keeps for itself now (this page's clock). */
  readonly quiet: () => readonly QuietWindow[];
  /** The page is hidden. */
  readonly hidden: () => boolean;
  /** Whether it's ringing changed (the pill's ring pulses while it is). */
  readonly ringing?: (on: boolean) => void;
}

/** A beat's length, for the quiet windows: the alert's grow and its longest sound (the ding-dong). */
export const BEAT_MS = 560;
/** How long a beat may wait for the quiet before that repeat is skipped (the windows last at most a few seconds). */
const QUIET_PATIENCE_MS = 10_000;

type Timer = ReturnType<typeof setTimeout>;

export class AlertRinger {
  private head: PillAlert | null = null;
  private startMs = 0;
  private timer: Timer | null = null;
  private on = false;
  private readonly hooks: RingerHooks;

  constructor(hooks: RingerHooks) {
    this.hooks = hooks;
  }

  /** It's ringing: the head has repeats to come. */
  get ringing(): boolean {
    return this.on;
  }

  /**
   * The alert to ring (the pill's oldest attention alert), or null. `played`: its first beat has just played (it came now,
   * and the app played it with the pill's grow); else it plays at once (it waited behind another, or the page was
   * hidden). The same alert again changes nothing.
   */
  follow(head: PillAlert | null, played: boolean): void {
    if (same(head, this.head)) return;
    this.clear();
    this.head = head;
    if (head === null) {
      this.setRinging(false);
      return;
    }
    this.startMs = Date.now();
    this.setRinging(true);
    if (played) this.schedule(Date.now());
    else this.ring();
  }

  /** The page shows again: an alert still waiting plays once more now, and its repeats go on (if any are left). */
  visible(): void {
    if (this.head === null) return;
    this.clear();
    this.ring(true);
  }

  /** Every timer stopped (the app stopping). */
  stop(): void {
    this.follow(null, false);
  }

  /** Play a beat once the game is quiet (hidden: none), then wait for the next repeat. `extra`: the page just showed. */
  private ring(extra = false): void {
    const head = this.head;
    if (head === null) return;
    const now = Date.now();
    if (this.hooks.hidden()) {
      this.schedule(now);
      return;
    }
    const start = cueStart(now, BEAT_MS, this.hooks.quiet(), now + QUIET_PATIENCE_MS);
    if (start === null) {
      this.schedule(now);
      return;
    }
    if (start > now) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.play(head, extra);
      }, start - now);
      return;
    }
    this.play(head, extra);
  }

  private play(head: PillAlert, extra: boolean): void {
    if (this.head !== head) return;
    if (!this.hooks.hidden()) this.hooks.beat(head);
    // The page showing again is one more beat; the schedule itself goes on from where it was.
    if (extra && !this.on) return;
    this.schedule(Date.now());
  }

  /** Wait for the next repeat after `afterMs`; none left: it stops ringing (the pill stays open). */
  private schedule(afterMs: number): void {
    const next = nextRepeatAt(this.startMs, afterMs);
    if (next === null) {
      this.setRinging(false);
      return;
    }
    this.setRinging(true);
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.ring();
      },
      Math.max(0, next - Date.now()),
    );
  }

  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private setRinging(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.hooks.ringing?.(on);
  }
}

const same = (a: PillAlert | null, b: PillAlert | null): boolean =>
  a === b || (a !== null && b !== null && a.orderId === b.orderId && a.event === b.event && a.sinceMs === b.sinceMs);
