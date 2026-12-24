// The Shuffle's vortex (ANIMATIONS.md `shuffle`): where every cover of the round is at each moment, from the wall they
// rise into, through the spiral that pulls them in, to their own places on the drum. Everything lives in the drum's own
// space (render/drum.css: the board's px, the drum's axis 980 px behind the window, seen from 1900 px in front of it), so
// the end of the vortex IS the drum: `card` at `position` cards past the window sits exactly where render/drum.ts draws it.
//
// The covers lie on one disc round the drum's axis. It starts facing the room (the wall), becomes a whirlpool as its
// middle sinks and the covers wind into a spiral, and then tips over until its axis stands upright, which is the drum:
// its first turn is the ring's front, the rest wind up inside it, out of sight, where the drum keeps the cards that wait.
// The turn is packages/rules/shuffle-motion.ts's, shared with the sound. Which cover goes where is the round's public
// drum order (drumOrder), never the Queue's, which the stage doesn't know. Pure.
import { SHUFFLE_MOTION as M, shufflePositionAt } from '../../../packages/rules/shuffle-motion.ts';
import { drumRandom } from '@quina/protocol';
import { DRUM_LOOK, shadeAt } from './drum-look.ts';
import { gridTiles, type Rect } from './shuffle.ts';

/** The drum's geometry, in the board's px (render/drum.css). */
const RADIUS = 980;
const CAMERA = 1900;
const CARD = 380;
/** How small the room sees things at the drum's axis, where the disc turns. */
const AXIS_SCALE = CAMERA / (CAMERA + RADIUS);
const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
const STEP = DRUM_LOOK.stepDeg * RAD;

/** The vortex's look. Lengths in the board's px, angles in degrees, times in seconds (SHUFFLE_MOTION's clock). */
export const VORTEX = Object.freeze({
  /** ① One cover's rise and how deep it starts: the middle ones first, all up by SHUFFLE_MOTION's `upSec`. */
  riseSec: 0.46,
  riseDepth: 2600,
  /** The wall swells by this share just before the pull takes it. */
  swell: 0.05,
  /** ② One cover's way from the wall into the spiral, the outermost leaving `pullSpread` after the innermost. */
  pullSec: 0.95,
  pullSpread: 0.5,
  /** The spiral's arms, its cards overlapping along each like a fanned deck, and their size against the drum's. */
  arms: 3,
  size: 0.62,
  /** From wide to its tightest over `tightenSec`: the spiral's radius at its middle and its end, how many turns its arms
   * wind (its middle runs ahead), how far its middle sinks and the slope its cards lie on (degrees). */
  tightenSec: 1.45,
  wide: { inner: 210, outer: 1420, turns: 0.55, sink: 900, slope: 18 },
  tight: { inner: 120, outer: 800, turns: 1.35, sink: 2600, slope: 36 },
  /** How far the disc leans back while it swirls (90: facing the room). */
  lean: 66,
  /** How much of that lean its cards take: less than all of it, so none goes edge-on as the disc tips over. */
  lies: 0.4,
  /** ③ The disc tips over and opens into the ring over this long, up to the lock. */
  flattenSec: 1.2,
  /** The ring opens this much too far and snaps back as it locks. */
  overshoot: 0.05,
  /** Each turn inside the ring sits this much deeper than the one before it, a card at a time. */
  coil: 9,
  /** How many covers sweep by near the camera, and how near. */
  flybys: 9,
  flybyReach: 1500,
});

/** One cover as it is drawn: its matrix (column by column, from the drum's axis, lengths in the board's px), how dark it
 * is, how opaque, and whether it is drawn at all. */
export interface Pose {
  matrix: Float64Array;
  shade: number;
  opacity: number;
  visible: boolean;
}

interface Cover {
  /** Its place on the ring: cards from the one the drum rests on, −n/2 to n/2. */
  place: number;
  /** Its arm of the spiral, and how far out along it: 0 the middle, 1 its end. */
  arm: number;
  rank: number;
  /** Its cell of the wall, polar on the disc, and its size against the drum's card. */
  wallRadius: number;
  wallAngle: number;
  wallSize: number;
  /** When the pull takes it. */
  leaves: number;
  /** Whole turns, so that no blend unwinds any: from the ring's angle to the one nearest the window as the ring opens
   * (so the covers turn to it each their own way, never all edge-on together), from the ring's to the spiral's, and in
   * its roll as the ring locks. */
  laps: number;
  ahead: number;
  rolls: number;
  /** Its tumble: an axis, whole flips on the way in, a wobble. */
  axis: readonly [number, number, number];
  flips: number;
  wobble: number;
  phase: number;
  /** Its own little distance off the spiral. */
  lift: number;
  /** When it sweeps by the camera (seconds), or null. */
  flyby: number | null;
}

export interface VortexLayout {
  covers: readonly Cover[];
  /** The disc's centre while it faces the room: the screen's, below the drum's band (the board's px). */
  centre: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const span = (t: number, from: number, sec: number): number => clamp01((t - from) / sec);
const smooth = (u: number): number => u * u * (3 - 2 * u);
const smoother = (u: number): number => u * u * u * (u * (6 * u - 15) + 10);
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
/** Out past 1 and back. */
const outBack = (u: number): number => 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2;
/** A hump over [from, from + sec], 1 in its middle. */
const hump = (t: number, from: number, sec: number): number => Math.sin(Math.PI * span(t, from, sec)) ** 2;

/** How tight the spiral is at `t`, 0 to 1. */
const tightAt = (t: number): number => smooth(span(t, M.coreSec - VORTEX.tightenSec, VORTEX.tightenSec));
/** The spiral's angle at `t`, `rank` of the way out along `arm`: its outer end trails its turn. */
const spiralAngle = (arm: number, rank: number, t: number): number =>
  (arm / VORTEX.arms + mix(VORTEX.wide.turns, VORTEX.tight.turns, tightAt(t)) * rank ** 0.8) * TAU - shufflePositionAt(t) * STEP;

/**
 * Every cover's part, for a drum of `count` cards in its order (`covers[i]` is the drum's card i), on a screen of
 * `box` board px whose band is centred at `bandMiddle`; the wall fills `area`. The same `seed`, the same vortex.
 */
export function vortexLayout(count: number, box: { width: number; height: number }, area: Rect, bandMiddle: number, seed: number): VortexLayout {
  const random = drumRandom(seed);
  const middle = { x: box.width / 2, y: box.height / 2 };
  const cells = gridTiles(count, area)
    .map((c) => {
      const x = (c.x + c.size / 2 - middle.x) / AXIS_SCALE;
      const y = (c.y + c.size / 2 - middle.y) / AXIS_SCALE;
      return { radius: Math.hypot(x, y), angle: Math.atan2(x, y), size: c.size / AXIS_SCALE / CARD };
    })
    .sort((a, b) => a.radius - b.radius);
  const half = Math.floor(count / 2);
  const flyEvery = Math.max(2, Math.floor(count / VORTEX.flybys));
  const covers: Cover[] = new Array<Cover>(count);
  for (let k = 0; k < count; k++) {
    const place = k - half;
    const rank = count > 1 ? k / (count - 1) : 0;
    const leaves = M.pullSec + VORTEX.pullSpread * rank;
    const arm = k % VORTEX.arms;
    const leavesAngle = spiralAngle(arm, rank, leaves);
    // Among the free cells about as far out, the one the spiral reaches soonest, turning its own way.
    let best = 0;
    let bestWait = Infinity;
    for (let i = 0; i < Math.min(6, cells.length); i++) {
      const wait = waitFor(cells[i]!.angle, leavesAngle);
      if (Math.abs(wait) < bestWait) [best, bestWait] = [i, Math.abs(wait)];
    }
    const cell = cells.splice(best, 1)[0]!;
    const z = random() * 2 - 1;
    const turn = random() * TAU;
    const flat = Math.sqrt(1 - z * z);
    const wallAngle = leavesAngle + waitFor(cell.angle, leavesAngle);
    covers[(place + count) % count] = {
      place,
      arm,
      rank,
      wallRadius: cell.radius,
      wallAngle,
      wallSize: cell.size,
      leaves,
      laps: Math.round(((place - shufflePositionAt(M.lockSec - VORTEX.flattenSec / 2)) * STEP) / TAU),
      ahead: Math.round((spiralAngle(arm, rank, M.totalSec) - place * STEP) / TAU),
      rolls: Math.round((spiralAngle(arm, rank, M.lockSec) - wallAngle) / TAU),
      axis: [flat * Math.cos(turn), flat * Math.sin(turn), z * 0.4],
      flips: random() < 0.25 ? (random() < 0.5 ? -1 : 1) : 0,
      wobble: 0.1 + 0.25 * random(),
      phase: random() * TAU,
      lift: random() * 2 - 1,
      flyby: k % flyEvery === flyEvery - 1 ? mix(1.9, 3, random()) : null,
    };
  }
  return { covers, centre: (middle.y - bandMiddle) / AXIS_SCALE };
}

/** How far ahead of the spiral's angle a wall cell's is: it turns the spiral's way (down) to meet it, a little back at most. */
function waitFor(cell: number, spiral: number): number {
  const wait = (((cell - spiral) % TAU) + TAU) % TAU;
  return wait > TAU * 0.8 ? wait - TAU : wait;
}

export const newPose = (): Pose => ({ matrix: new Float64Array(16), shade: 0, opacity: 0, visible: false });

/** Cover `index` (the drum's card) at `t` seconds into the Shuffle, written into `out`. */
export function vortexPose({ covers, centre }: VortexLayout, index: number, t: number, out: Pose): Pose {
  const c = covers[index]!;
  const position = shufflePositionAt(t);
  const locked = t >= M.lockSec;
  // The drum has each card once, the shortest way round (drum-look.ts cardsInView).
  const count = covers.length;
  const reach = Math.min(DRUM_LOOK.reach, (count - 1) / 2);
  const offset = c.place - position - (locked ? count * Math.round((c.place - position) / count) : 0);
  const ringAngle = offset * STEP;

  // How far each move is: up on the wall, into the spiral, into the ring.
  const rise = span(t, (M.upSec - VORTEX.riseSec) * c.rank, VORTEX.riseSec);
  const pull = smooth(span(t, c.leaves, VORTEX.pullSec));
  const tight = tightAt(t);
  const flatten = smoother(span(t, M.lockSec - VORTEX.flattenSec, VORTEX.flattenSec));
  const loose = 1 - flatten;

  // On the disc: from its cell of the wall, round the spiral, onto the ring.
  const up = outBack(rise);
  const wall = c.wallRadius * mix(0.1, 1, up) * (1 + VORTEX.swell * hump(t, M.upSec - 0.05, 0.6));
  const { wide, tight: core } = VORTEX;
  const spiral = mix(mix(wide.inner, core.inner, tight), mix(wide.outer, core.outer, tight), c.rank ** 1.2);
  const inside = Math.max(0, Math.abs(offset) - DRUM_LOOK.reach) * VORTEX.coil;
  const ring = (RADIUS - inside) * (1 + VORTEX.overshoot * hump(t, M.lockSec - 0.4, 0.4));
  const radius = mix(mix(wall, spiral, pull), ring, flatten);
  const swirlAngle = mix(c.wallAngle, spiralAngle(c.arm, c.rank, t), pull);
  const angle = mix(swirlAngle, ringAngle + c.ahead * TAU, flatten);

  // Off the disc: up from the deep, the whirlpool's throat, its own lift, a sweep by the camera.
  const throat = -mix(wide.sink, core.sink, tight) * (1 - c.rank) ** 1.5 * pull;
  const flyby = c.flyby === null ? 0 : VORTEX.flybyReach * hump(t, c.flyby - 0.5, 1);
  const height = -VORTEX.riseDepth * (1 - rise) ** 3 + (throat + c.lift * 60 * pull + flyby) * loose;

  // The disc: facing the room, leaning back as it swirls, then over until its axis is the drum's.
  const lean = mix(mix(90, VORTEX.lean, smooth(span(t, M.pullSec, 1.4))), 0, flatten) * RAD;
  const cosLean = Math.cos(lean);
  const sinLean = Math.sin(lean);
  const front = radius * Math.cos(angle);
  const x = radius * Math.sin(angle);
  const y = centre * loose + front * sinLean - height * cosLean;
  const z = front * cosLean + height * sinLean;

  // Turned: on the ring facing out of it; before, lying on the whirlpool's slope and turning with it, some flipping.
  const m = out.matrix;
  const size = mix(mix(c.wallSize * mix(0.3, 1, up), VORTEX.size, pull), 1, flatten);
  const facing = ringAngle - c.laps * TAU;
  turned(m, facing * flatten, lean * flatten + VORTEX.lies * (lean - 90 * RAD) * loose);
  const swirled = mix(swirlAngle - c.wallAngle, c.rolls * TAU, flatten);
  const tumble = c.flips * TAU * smooth(span(t, c.leaves, M.lockSec - 0.35 - c.leaves)) + c.wobble * Math.sin(c.phase + 5 * t) * pull * loose;
  if (loose > 0) {
    spin(m, FACE, -swirled - 0.9 * (1 - up) * Math.sign(c.lift));
    const slope = mix(wide.slope, core.slope, tight) * RAD * pull * loose;
    if (slope !== 0) spin(m, [Math.cos(c.wallAngle), -Math.sin(c.wallAngle), 0], slope);
    if (tumble !== 0) spin(m, c.axis, tumble);
  }
  // A cover's back never shows: past edge-on it turns its face to the room, at the very moment it is a line.
  const faces = m[8]! * -x + m[9]! * -y + m[10]! * (CAMERA + RADIUS - z) > 0;
  if (!faces) for (const i of [0, 1, 2, 8, 9, 10]) m[i] = -m[i]!;
  for (let i = 0; i < 11; i++) m[i]! *= size;
  m[3] = m[7] = m[11] = 0;
  m[12] = x;
  m[13] = y;
  m[14] = z;
  m[15] = 1;

  // Dark as it goes deep in the swirl; on the ring, the drum's own shade by how far round it is.
  const round = Math.abs(ringAngle - Math.round(ringAngle / TAU) * TAU) / STEP;
  out.shade = mix(clamp01((-z - 100) / 2600) * 0.85 * pull, shadeAt(round), flatten);
  out.opacity = clamp01(rise * 5);
  out.visible = locked ? faces && offset > -reach && offset <= reach : rise > 0;
  return out;
}

/**
 * The same cover under reduced motion: still on the wall, which fades in and out, then still in its place on the drum at
 * rest, which fades in by the lock.
 */
export function calmPose({ covers, centre }: VortexLayout, index: number, t: number, out: Pose): Pose {
  const c = covers[index]!;
  const ring = t >= CALM.swapSec;
  const angle = ring ? c.place * STEP : 0;
  const m = out.matrix;
  turned(m, angle, 0);
  const size = ring ? 1 : c.wallSize;
  for (let i = 0; i < 11; i++) m[i]! *= size;
  m[12] = ring ? RADIUS * Math.sin(angle) : c.wallRadius * Math.sin(c.wallAngle);
  m[13] = ring ? 0 : centre + c.wallRadius * Math.cos(c.wallAngle);
  m[14] = ring ? RADIUS * Math.cos(angle) : 0;
  m[15] = 1;
  out.shade = ring ? shadeAt(c.place) : 0;
  out.opacity = ring ? smooth(span(t, CALM.swapSec, M.lockSec - CALM.swapSec)) : smooth(span(t, 0, CALM.fadeSec)) * (1 - smooth(span(t, CALM.swapSec - CALM.fadeSec, CALM.fadeSec)));
  // (Past 70° a card of the drum shows its back, which is hidden: drum.css.)
  out.visible = !ring || Math.abs(c.place) <= DRUM_LOOK.reach;
  return out;
}
const CALM = { fadeSec: 0.5, swapSec: 3.6 };

/** The drum's floor shadow, window and pointer at `t`: how much of the floor shows as the ring forms, then the window
 * slamming onto the card at the front as the ring locks, its pointer dropping in over it (`drop`: its height above its
 * place, in its own heights). Under reduced motion they fade in with the ring. */
export function lockAt(t: number, calm: boolean): { floor: number; window: number; windowScale: number; drop: number } {
  if (calm) {
    const shown = smooth(span(t, CALM.swapSec, M.lockSec - CALM.swapSec));
    return { floor: shown, window: shown, windowScale: 1, drop: 0 };
  }
  const slam = span(t, M.lockSec - LOCK.slamSec, LOCK.slamSec) ** 2;
  const rebound = LOCK.squash * hump(t, M.lockSec, LOCK.reboundSec);
  return { floor: smooth(span(t, M.lockSec - 0.7, 0.7)), window: Math.min(1, slam * 2), windowScale: mix(LOCK.from, 1, slam) - rebound, drop: slam - 1 };
}
const LOCK = { slamSec: 0.16, from: 1.45, squash: 0.035, reboundSec: 0.18 };

const FACE = [0, 0, 1] as const;

/** `m`'s turn: `yaw` round the drum's axis, on a disc leaning `lean` towards the room. */
function turned(m: Float64Array, yaw: number, lean: number): void {
  const [cy, sy, cl, sl] = [Math.cos(yaw), Math.sin(yaw), Math.cos(lean), Math.sin(lean)];
  m[0] = cy;
  m[1] = -sy * sl;
  m[2] = -sy * cl;
  m[4] = 0;
  m[5] = cl;
  m[6] = -sl;
  m[8] = sy;
  m[9] = cy * sl;
  m[10] = cy * cl;
}

/** `m` turned by `angle` round one of its own axes (a unit vector). */
function spin(m: Float64Array, [ax, ay, az]: readonly [number, number, number], angle: number): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const k = 1 - cos;
  for (let row = 0; row < 3; row++) {
    const a = m[row]!;
    const b = m[4 + row]!;
    const c = m[8 + row]!;
    m[row] = a * (cos + ax * ax * k) + b * (ay * ax * k + az * sin) + c * (az * ax * k - ay * sin);
    m[4 + row] = a * (ax * ay * k - az * sin) + b * (cos + ay * ay * k) + c * (az * ay * k + ax * sin);
    m[8 + row] = a * (ax * az * k + ay * sin) + b * (ay * az * k - ax * sin) + c * (cos + az * az * k);
  }
}
