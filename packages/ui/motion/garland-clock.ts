// The lamps' wave, chase and colour patterns loop independently of the beat-driven halos. Starting the same
// CSS at mount on each device leaves these patterns permanently out of phase. Use the shared clock, preserving
// each lamp's own CSS delay. Alternating animations need a full out-and-back cycle.
import { pinToTimelineZero } from './beat-pulse.ts';

export function patternStart(timelineMs: number, clockMs: number, durationMs: number): number {
  return timelineMs - (clockMs % (2 * durationMs)) - 2 * durationMs;
}

export class GarlandClock {
  private originMs: number | null = null;

  /** Only revisit running animations when clock calibration moves. New lamps align on animationstart. */
  update(root: HTMLElement, nowMs: number): void {
    const timeline = performance.now();
    const origin = nowMs - timeline;
    if (this.originMs !== null && Math.abs(origin - this.originMs) < 8) return;
    this.originMs = origin;
    if (root.getAnimations) for (const animation of root.getAnimations({ subtree: true })) this.align(animation);
  }

  started(event: AnimationEvent): void {
    if (/^(?:player|stage)-garland-(?:wave|chase|party|win)$/u.test(event.animationName)) {
      pinToTimelineZero(event, event.animationName);
      return;
    }
    if (!isPattern(event.animationName)) return;
    const animation = (event as AnimationEvent & { animation?: Animation }).animation;
    if (animation) this.align(animation);
    else if (event.target instanceof Element) {
      for (const a of event.target.getAnimations()) this.align(a);
    }
  }

  private align(animation: Animation): void {
    if (this.originMs === null || !isPattern((animation as CSSAnimation).animationName)) return;
    const duration = animation.effect?.getTiming().duration;
    if (typeof duration !== 'number' || duration <= 0) return;
    const timeline = performance.now();
    animation.startTime = patternStart(timeline, this.originMs + timeline, duration);
  }
}

function isPattern(name?: string): boolean {
  return !!name && /^(?:player|stage)-garland-(?:breathe|flicker|flame)$/u.test(name);
}
