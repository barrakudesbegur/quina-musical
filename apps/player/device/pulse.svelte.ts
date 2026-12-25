// The phone's beat pulse (packages/ui/motion/beat-pulse.ts, packages/rules/beat-glide.ts): one follower of the song's
// beat for every beat-driven animation on the phone, `mark-bob` (a loop of two sides) and the garland's `bulb-beat`
// (one pulse a side). It keeps moving through a change of song, gliding to the next song's beat, and swings to the slow
// idle pulse with no beat (the user, 4 Dec 2026). The model hears the beat (`hear`) on every feed update and clock tick;
// the home and the garland read the loops' CSS, which changes once per change of grid, and a few times a second
// only while a glide runs (`PHONE_STEP_MS`).
import { bulbPulseCss, pulseCss, type BulbPulseCss, type PulseCss, type PulseGrid } from '../../../packages/rules/beat-glide.ts';
import { BeatPulseDriver } from '../../../packages/ui/motion/beat-pulse.ts';

/** How often a glide retimes the loops here, ms: each write costs a slow phone a frame, and over a quarter of a second no
 *  speed of a glide is far from the next. */
const PHONE_STEP_MS = 250;

export class BeatPulse {
  /** `mark-bob`'s loop: a left-right swing, two sides. */
  bob = $state.raw<PulseCss | null>(null);
  /** `bulb-beat`'s loop: one pulse a side. */
  bulb = $state.raw<BulbPulseCss | null>(null);
  private readonly driver: BeatPulseDriver | null;

  constructor() {
    this.driver =
      typeof performance === 'undefined'
        ? null
        : new BeatPulseDriver((state, t) => {
            this.bob = pulseCss(state, t, 2);
            this.bulb = bulbPulseCss(state, t);
          }, undefined, PHONE_STEP_MS);
  }

  /** The grid heard now on the document timeline (logic/beat.ts pulseGrid), or null: no beat. */
  hear(grid: PulseGrid | null, clockMs: number): void {
    this.driver?.hear(grid, clockMs);
  }

  /** What plays isn't known (logic/beat.ts heardBeat): the next beat heard is taken at once, not glided to. */
  forget(): void {
    this.driver?.forget();
  }

  stop(): void {
    this.driver?.stop();
  }
}
