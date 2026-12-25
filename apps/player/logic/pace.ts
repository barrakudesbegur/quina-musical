// Whether this phone keeps up with the page's motion (ANIMATIONS.md › Principles 8; the browser's side is device/pace.ts).
// Now and then the page times a second and a half of frames, a look. A phone that can't keep up, or that holds the page at
// 30 frames a second (an iPhone in low power mode, a phone too hot), shows it in several looks in a row; then the app
// goes down to «Poques» by itself, for the rest of the visit. Pure.
import { isMotionChoice, type MotionChoice } from './motion.ts';
import type { StorageLike } from './storage.ts';

export const PACE = Object.freeze({
  /** One look: this long, and never judged by fewer frames than this. */
  lookMs: 1500,
  minFrames: 24,
  /** The usual frame is this long or longer: under 40 a second. */
  slowFrameMs: 25,
  /** A late frame: this many times the phone's own usual one (60, 90 or 120 a second), and longer than one at 60. */
  lateShare: 1.6,
  lateMs: 20,
  /** A look with this share of late frames stutters. */
  stutter: 0.2,
  /** A pause (the phone's own dialog, a call, the app switcher): the look says nothing. */
  pauseMs: 600,
  /** This many looks in a row, with a second between, and the app steps down: about seven seconds. */
  looks: 3,
  /** Until the next look: after a slow one, one that says nothing, the first good ones, and the rest. */
  againMs: 1000,
  retryMs: 3000,
  firstMs: 10_000,
  firstLooks: 4,
  restMs: 60_000,
});

export type Look = 'smooth' | 'slow' | 'nothing';

/** What a look's frames say: the times between them, in ms. */
export function lookAt(frames: readonly number[]): Look {
  if (frames.length < PACE.minFrames || frames.some((ms) => ms > PACE.pauseMs)) return 'nothing';
  const sorted = [...frames].sort((a, b) => a - b);
  const usual = sorted[Math.floor(sorted.length / 4)]!;
  const middle = sorted[Math.floor(sorted.length / 2)]!;
  const late = frames.filter((ms) => ms > PACE.lateMs && ms > usual * PACE.lateShare).length;
  return middle >= PACE.slowFrameMs || late / frames.length >= PACE.stutter ? 'slow' : 'smooth';
}

/** Follows the looks: whether to step down, and when to look again. */
export class Pace {
  private slow = 0;
  private smooth = 0;

  saw(look: Look): { down: boolean; nextMs: number } {
    if (look === 'nothing') return { down: false, nextMs: PACE.retryMs };
    if (look === 'slow') {
      this.slow++;
      return { down: this.slow >= PACE.looks, nextMs: PACE.againMs };
    }
    this.slow = 0;
    this.smooth++;
    return { down: false, nextMs: this.smooth < PACE.firstLooks ? PACE.firstMs : PACE.restMs };
  }
}

/** The level the app stepped down to, for this visit: kept in the tab's sessionStorage, as the app reloads into its updates. */
export const MOTION_AUTO_KEY = 'quina-musical:motion-auto';

export function readMotionAuto(store: StorageLike | null): MotionChoice | null {
  try {
    const kept = store?.getItem(MOTION_AUTO_KEY) ?? null;
    return isMotionChoice(kept) ? kept : null;
  } catch {
    return null;
  }
}

export function saveMotionAuto(store: StorageLike | null, level: MotionChoice): void {
  try {
    store?.setItem(MOTION_AUTO_KEY, level);
  } catch {
    // Privacy mode or a full store: after a reload the page looks again.
  }
}
