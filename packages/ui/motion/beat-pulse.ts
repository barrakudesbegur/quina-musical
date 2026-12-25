// The browser's side of the beat's pulse (packages/rules/beat-glide.ts), for every beat-driven animation: the phones'
// `mark-bob` and the garland's `bulb-beat` on the projector and the phones (ANIMATIONS.md). Each is a CSS loop whose
// start time is pinned to the document timeline's zero (`pinToTimelineZero`, as it starts), so its period and delay set
// as custom properties put it in phase; on a steady grid they are written once and the compositor runs it. Through a
// change (a transition, a new grid, the idle pulse) the driver writes them again every `stepMs` until the glide has
// settled: each write keeps the loop where it is and gives it the speed of the moment, so the speed changes in small
// steps and the place never jumps. The first beat heard after a page's load or a link lost is taken at once (`forget`).
import { gridPhase, PulseFollower, type PulseGrid, type PulseState } from '../../rules/beat-glide.ts';

/** How often the loop is retimed while a glide runs, ms: about ten speeds a second, smooth to the eye. */
export const PULSE_STEP_MS = 100;

/**
 * Follows the grid heard and calls `onStep` with the pulse's state and time: at once on every change, every
 * `stepMs` (by the glide's length) while it glides, and once more as it settles. Times are the document timeline's (`performance.now()`).
 */
export class BeatPulseDriver {
  private readonly follower: PulseFollower;
  private readonly onStep: (state: PulseState, t: number) => void;
  private readonly now: () => number;
  private readonly stepMs: (glideMs: number) => number;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(onStep: (state: PulseState, t: number) => void, now: () => number = () => performance.now(), stepMs: (glideMs: number) => number = () => PULSE_STEP_MS) {
    this.now = now;
    this.stepMs = stepMs;
    this.follower = new PulseFollower(undefined, now());
    this.onStep = onStep;
    this.step();
  }

  /** The grid heard now, on the document timeline (null: no beat, the idle pulse). */
  hear(grid: PulseGrid | null, clockMs: number): void {
    const t = this.now();
    // In silence, keep both screens on the same gentle pulse irrespective of their mount times.
    if (!this.follower.hear(grid, t, t - clockMs)) return;
    this.step();
  }

  /** The beat heard is no longer known (a link lost): the next one heard is taken at once (PulseFollower.forget). */
  forget(): void {
    this.follower.forget();
  }

  stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private step(): void {
    this.stop();
    const t = this.now();
    const state = this.follower.at(t);
    // A glide can add whole beats. At rest use the actual grid index so a late joiner lights the same group.
    const grid = this.follower.heard;
    if (grid && t >= this.follower.settlesAt) state.phase = gridPhase(grid, t);
    this.onStep(state, t);
    const left = this.follower.settlesAt - t;
    if (left > 0) this.timer = setTimeout(() => this.step(), Math.min(this.stepMs(this.follower.glideMs), left + 1));
  }
}

/**
 * An animation named `name` has started (`animationstart`, on the element or its pseudo-element): pin its start time
 * to the document timeline's zero, the time its delay is in, so one that comes later runs in step with the rest. Every
 * other animation is left alone. Uses the event's own animation where the browser gives it (Chrome, Safari 18).
 */
export function pinToTimelineZero(event: AnimationEvent, name: string): void {
  if (event.animationName !== name) return;
  const own = (event as AnimationEvent & { animation?: Animation }).animation;
  const target = event.target;
  const named = (a: Animation) => (a as CSSAnimation).animationName === name;
  const animations = own ? [own] : target instanceof Element ? target.getAnimations({ subtree: true }).filter(named) : [];
  for (const a of animations) if (a.startTime !== 0) a.startTime = 0;
}
