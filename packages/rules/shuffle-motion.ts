// The Shuffle's clock, shared by the picture and its sound (packages/ui/ANIMATIONS.md `shuffle`): the covers rise, go
// round a drain that pulls them in, faster and faster, and it flattens out into the round's drum, which locks and slows
// down to rest on its first card. The projector draws it (apps/stage/model/vortex.ts), the engine plays its whoosh, its
// clack and the drum's last ticks (apps/show/engine/src/audio/synth/shuffle.ts), and both read the times and the turn
// from here, so they can't drift apart. Everything is in seconds from the Shuffle's start. Pure.
//
// The turn is the drum's own position, in cards along the round's drum order (packages/rules/drum-motion.ts): it comes
// up to 0, where the engine's drum waits for the first Spin (`drumReset`), and is at rest there as the Shuffle ends.

export const SHUFFLE_MOTION = Object.freeze({
  /** The whole Shuffle: the engine's `FLOW.shuffleSec`. */
  totalSec: 5.4,
  /** The covers are up, a wall across the screen. */
  upSec: 0.68,
  /** The plug is pulled: every cover starts to turn, from where it is. */
  pullSec: 0.72,
  /** The drain at its tightest, turning its fastest. */
  coreSec: 2.95,
  /** The ring locks: the drum is whole, still turning (the clack). */
  lockSec: 4,
  /** The turn's speed at its fastest and as the ring locks, in cards a second. */
  coreSpeed: 26,
  lockSpeed: 13,
});

const M = SHUFFLE_MOTION;
const PULL = M.coreSec - M.pullSec;
const FLATTEN = M.lockSec - M.coreSec;
const TAIL = M.totalSec - M.lockSec;
/** The cards that pass the window between the lock and the rest, and in each part before it. */
const TAIL_CARDS = (M.lockSpeed * TAIL) / 3;
const FLATTEN_CARDS = ((M.coreSpeed + M.lockSpeed) / 2) * FLATTEN;
const PULL_CARDS = (M.coreSpeed * PULL) / 2;

/** How fast the vortex (then the drum) turns at `t`, in cards a second. */
export function shuffleSpeedAt(t: number): number {
  if (t <= M.pullSec || t >= M.totalSec) return 0;
  if (t < M.coreSec) return M.coreSpeed * ((t - M.pullSec) / PULL);
  if (t < M.lockSec) {
    const u = (t - M.coreSec) / FLATTEN;
    return M.coreSpeed + (M.lockSpeed - M.coreSpeed) * u * u * (3 - 2 * u);
  }
  return M.lockSpeed * (1 - (t - M.lockSec) / TAIL) ** 2;
}

/** The drum's position at `t`, in cards: below 0 until it rests on card 0 as the Shuffle ends (shuffleSpeedAt's sum). */
export function shufflePositionAt(t: number): number {
  if (t >= M.totalSec) return 0;
  if (t >= M.lockSec) return -TAIL_CARDS * (1 - (t - M.lockSec) / TAIL) ** 3;
  if (t >= M.coreSec) {
    const u = (t - M.coreSec) / FLATTEN;
    const turned = FLATTEN * (M.coreSpeed * u + (M.lockSpeed - M.coreSpeed) * (u ** 3 - u ** 4 / 2));
    return turned - FLATTEN_CARDS - TAIL_CARDS;
  }
  const u = Math.max(0, (t - M.pullSec) / PULL);
  return PULL_CARDS * u * u - PULL_CARDS - FLATTEN_CARDS - TAIL_CARDS;
}

/** The card borders that pass the window from the lock to the rest: when, and how fast (the drum's ticks). */
export function shuffleTicks(): { t: number; speed: number }[] {
  const ticks: { t: number; speed: number }[] = [];
  for (let border = Math.ceil(-TAIL_CARDS - 0.5) + 0.5; border < 0; border++) {
    const t = M.lockSec + TAIL * (1 - Math.cbrt(-border / TAIL_CARDS));
    ticks.push({ t, speed: shuffleSpeedAt(t) });
  }
  return ticks;
}
