// Where the music is, for what moves with it on the projector (ANIMATIONS.md › On the beat): the steps danced since the
// 4-bar phrase began, from the beat heard (`state.beat`). A step is what the bulbs pulse on: a beat, or two of a very fast
// song's (packages/rules/beat-glide.ts `beatsPerSide`). A beat that moves a little on the same bars (a song's drift)
// glides, as the bulbs do; one on other bars (another song, a Repeat's seam, silence) fades the dance out on the bars it
// was on and in again on the new ones, so nothing ever jumps. Pure: tests/ui/stage/music-steps.test.ts.
import { PHRASE_BARS, type BeatInfo } from '@quina/protocol';
import { BEAT_PULSE, beatsPerSide } from '../../../packages/rules/beat-glide.ts';

export interface MusicSteps {
  /** Steps since the phrase began, 0 ≤ `at` < PHRASE_BARS × `perBar`; whole on a beat. */
  at: number;
  /** Steps in a bar. */
  perBar: number;
  stepMs: number;
  /** The engine says where its phrases start; without it `at` counts from any bar. */
  phrased: boolean;
  /** 0..1: how much to dance (a change of music fades it out and in). */
  gain: number;
  /** Another number for each grid danced on: what was timed on the one before is timed again. */
  grid: number;
}

interface Grid {
  stepMs: number;
  perBar: number;
  anchorMs: number;
  /** The step of the phrase at the anchor. */
  base: number;
  phrased: boolean;
}

/** The dance's fade out of one grid, and then into another. */
export const STEP_FADE_MS = 300;
/** A new grid this close (in steps) to the one danced on is the same one, drifted. */
const SAME_STEPS = 0.2;

const mod = (a: number, n: number) => ((a % n) + n) % n;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number): number => {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
};

function gridOf(beat: BeatInfo): Grid {
  const beats = beatsPerSide(beat.bpm, beat.beatsPerBar, BEAT_PULSE.maxSidesPerMinute);
  const perBar = Math.max(1, Math.round(beat.beatsPerBar / beats));
  return { stepMs: (beats * 60_000) / beat.bpm, perBar, anchorMs: beat.downbeatAtMs, base: (beat.phraseBar ?? 0) * perBar, phrased: beat.phraseBar !== undefined };
}

const stepAt = (g: Grid, t: number) => g.base + (t - g.anchorMs) / g.stepMs;

export class StepClock {
  private grid: Grid | null = null;
  private count = 0;
  private sinceMs = Number.NEGATIVE_INFINITY;
  /** The grid's own drift, gliding away: steps still added at `fromMs`. */
  private skew = { steps: 0, fromMs: 0 };
  /** The grid danced on before a change, still fading out. */
  private leaving: { grid: Grid; skew: number; untilMs: number } | null = null;
  private heard: BeatInfo | null = null;

  /** The beat heard at `nowMs` (the show's clock, as `beat`). */
  hear(beat: BeatInfo | null, nowMs: number): void {
    const last = this.heard;
    if (beat === last || (beat && last && beat.bpm === last.bpm && beat.beatsPerBar === last.beatsPerBar && beat.downbeatAtMs === last.downbeatAtMs && beat.phraseBar === last.phraseBar)) return;
    this.heard = beat;
    // A fade out nobody looked at (a Check, Parlem) is over all the same.
    if (this.leaving && nowMs >= this.leaving.untilMs) this.leaving = null;
    const next = beat && gridOf(beat);
    const was = this.grid;
    if (next && was && next.perBar === was.perBar && next.phrased === was.phrased && Math.abs(next.stepMs / was.stepMs - 1) < 0.05) {
      const all = PHRASE_BARS * next.perBar;
      const cycle = next.phrased ? all : next.perBar;
      const off = mod(stepAt(was, nowMs) + this.skewAt(nowMs) - stepAt(next, nowMs) + cycle / 2, cycle) - cycle / 2;
      if (Math.abs(off) < SAME_STEPS) {
        // Without phrases any bar may be the first: the ones danced on go on.
        if (!next.phrased) next.base += Math.round((stepAt(was, nowMs) - stepAt(next, nowMs)) / next.perBar) * next.perBar;
        this.grid = next;
        this.skew = { steps: off, fromMs: nowMs };
        return;
      }
    }
    if (was && !this.leaving) this.leaving = { grid: was, skew: this.skewAt(nowMs), untilMs: nowMs + STEP_FADE_MS };
    this.grid = next;
    this.count++;
    this.skew = { steps: 0, fromMs: nowMs };
    this.sinceMs = this.leaving ? this.leaving.untilMs : nowMs;
  }

  at(nowMs: number): MusicSteps | null {
    if (this.leaving && nowMs < this.leaving.untilMs) {
      const { grid, skew, untilMs } = this.leaving;
      return this.steps(grid, stepAt(grid, nowMs) + skew, smooth((untilMs - nowMs) / STEP_FADE_MS), this.count - 1);
    }
    this.leaving = null;
    const { grid } = this;
    if (!grid) return null;
    return this.steps(grid, stepAt(grid, nowMs) + this.skewAt(nowMs), smooth((nowMs - this.sinceMs) / STEP_FADE_MS), this.count);
  }

  private skewAt(nowMs: number): number {
    return this.skew.steps * (1 - smooth((nowMs - this.skew.fromMs) / BEAT_PULSE.regridMs));
  }

  private steps(grid: Grid, step: number, gain: number, count: number): MusicSteps {
    return { at: mod(step, PHRASE_BARS * grid.perBar), perBar: grid.perBar, stepMs: grid.stepMs, phrased: grid.phrased, gain, grid: count };
  }
}

/** How long until the next bar's first beat, no sooner than `afterMs` from now. */
export function msToBar(steps: MusicSteps, afterMs = 0): number {
  const at = steps.at + afterMs / steps.stepMs;
  return (Math.ceil(at / steps.perBar - 1e-6) * steps.perBar - steps.at) * steps.stepMs;
}
