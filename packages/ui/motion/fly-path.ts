// The geometry of a flight into the cart (ANIMATIONS.md › Ordering `add-fly`, `reorder`), pure, so the tests read it:
// fly.ts measures the two boxes and plays these tracks on a clone. The clone lifts off its row and flies in an arc to
// the cart bar's count disc: it rises first (by `rise`, above the higher of the two ends: the arc's control point),
// then falls into the disc as it shrinks and turns, fading out in its last moments. The arc is two tracks on two
// nested boxes: X on the plain deceleration over the whole flight, Y up on the deceleration, then down on an ease-in.

/** A box in CSS px, in the viewport's coordinates (getBoundingClientRect). */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A WAAPI keyframe: CSS values, with its own offset and easing (lib.dom's `Keyframe`; only its type is used). */
export type FlyKeyframe = Keyframe;

/** The spec's numbers (ANIMATIONS.md › Ordering `add-fly`). */
export const FLY = {
  /** How far the clone rises above the higher end first, px. */
  rise: 40,
  /** The share of the flight spent rising. */
  riseShare: 0.3,
  /** Its size as it reaches the disc. */
  endScale: 0.32,
  /** How far it turns on the way, degrees. */
  turnDeg: 18,
  /** It fades out in its last this many ms. */
  fadeMs: 60,
  /** The flight's length when the token can't be read (`--dur-fly`). */
  durationMs: 520,
  /** At most this many clones fly at once; more taps just bump the bar (the phones' budget). */
  maxInFlight: 4,
  /** The fall's ease-in, after the rise. */
  fallEasing: 'cubic-bezier(0.55, 0, 1, 0.45)',
} as const;

export interface FlyPlan {
  /** The clone's box in the layer's coordinates: where the source is. */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** From the source's centre to the target's centre. */
  readonly dx: number;
  readonly dy: number;
  /** The arc's top (its control point), relative to the start: `rise` above the higher of the two ends. */
  readonly apex: number;
}

const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** A length in CSS px, as a keyframe writes it. */
const px = (n: number): string => `${String(n)}px`;

/** The flight from `from` to `to`, with the clone in a layer whose top-left corner is at `layer`. */
export function flyPlan(from: Box, to: Box, layer: { readonly x: number; readonly y: number }, rise: number = FLY.rise): FlyPlan {
  const a = centre(from);
  const b = centre(to);
  const dy = b.y - a.y;
  return {
    left: from.x - layer.x,
    top: from.y - layer.y,
    width: from.width,
    height: from.height,
    dx: b.x - a.x,
    dy,
    apex: Math.min(0, dy) - Math.max(0, rise),
  };
}

export interface FlyTracks {
  /** The outer box: across, decelerating. */
  readonly x: FlyKeyframe[];
  /** The inner box: up to the apex, then down into the target. */
  readonly y: FlyKeyframe[];
  /** The clone: still while it rises, then shrinking and turning as it falls. */
  readonly shrink: FlyKeyframe[];
  /** The clone: gone in the flight's last moments. */
  readonly fade: FlyKeyframe[];
}

export interface FlyLook {
  durationMs: number;
  /** The deceleration (the `--ease-out` token's value). */
  easeOut: string;
  riseShare?: number;
  endScale?: number;
  turnDeg?: number;
  fadeMs?: number;
}

/** The four tracks of a flight, each played over `durationMs`. */
export function flyTracks(plan: FlyPlan, look: FlyLook): FlyTracks {
  const { durationMs, easeOut, riseShare = FLY.riseShare, endScale = FLY.endScale, turnDeg = FLY.turnDeg, fadeMs = FLY.fadeMs } = look;
  const rise = Math.min(0.9, Math.max(0.05, riseShare));
  const fadeFrom = durationMs > 0 ? Math.min(1, Math.max(0, 1 - fadeMs / durationMs)) : 0;
  return {
    x: [
      { translate: '0px 0px', easing: easeOut },
      { translate: `${px(plan.dx)} 0px` },
    ],
    y: [
      { translate: '0px 0px', easing: easeOut },
      { offset: rise, translate: `0px ${px(plan.apex)}`, easing: FLY.fallEasing },
      { translate: `0px ${px(plan.dy)}` },
    ],
    shrink: [
      { scale: 1, rotate: '0deg', easing: 'linear' },
      { offset: rise, scale: 1, rotate: '0deg', easing: FLY.fallEasing },
      { scale: endScale, rotate: `${String(turnDeg)}deg` },
    ],
    fade: [{ opacity: 1 }, { offset: fadeFrom, opacity: 1 }, { opacity: 0 }],
  };
}
