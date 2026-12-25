// The Shuffle's vortex (ANIMATIONS.md `shuffle`): where every cover of the round is at each moment, from the wall they
// rise onto, round the drain that pulls them in, to their own places on the drum. Everything lives in the drum's own
// space (render/drum.css: the board's px, the drum's axis 980 px behind the window, seen from 1900 px in front of it),
// so the end of the vortex IS the drum: a card so many cards past the window sits exactly where render/drum.ts draws
// it.
//
// The covers lie on one disc round the drum's axis, facing the room: the wall. The plug is pulled and they all turn
// from where they are, as one flow: how fast a cover turns and comes in depends only on how far out it is (the closer,
// the faster; on the wall, on its square ring), so nothing crosses the flow or strays, and their different speeds do
// the mixing. The middle sinks into a funnel; then the disc tips over until its axis stands upright and the covers come
// round the drain up into the ring, which is the drum: the outer ones its front, the inner ones inside it, out of
// sight, where the drum keeps the cards that wait.
//
// Which cover starts where on the wall is chosen so that the flow itself brings each one to its place on the drum:
// every place's cover is one the flow lands there, to a few degrees, which it makes up all the way round. The order on
// the drum is the round's public drumOrder, never the Queue's, which the stage doesn't know. The turn is
// packages/rules/shuffle-motion.ts's, shared with the sound. Pure, with no chance in it.
import { SHUFFLE_MOTION as M, shufflePositionAt, shuffleSpeedAt } from '../../../packages/rules/shuffle-motion.ts';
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
  /** The wave across the wall (left to right, leaning), so the songs can be read: the covers it hasn't reached are this
   * dark; as it passes, each lights up, grows this much (its cell has room for it) and tilts this far there and back, for
   * this long. */
  dim: 0.34,
  flick: 0.09,
  tilt: 26,
  flickSec: 0.45,
  /** Before the plug comes out the wall draws back this far and trembles by this angle, this many times a second. */
  brace: 210,
  tremble: 0.9,
  trembleHz: 11,
  /** ② The flow's fastest turn, at its very middle (turns a second), and how far out it is half that: beyond it the speed
   * along the way falls as in a real vortex. */
  spin: 3,
  eye: 320,
  /** The wall is drawn in to the round disc of its shorter side over this long, each of its square rings to a round one, so
   * nothing trails in arms from its corners; then all of it to this share. */
  roundSec: 1.2,
  tight: 0.93,
  /** The covers' size in it against the drum's. */
  size: 0.52,
  /** How far its middle sinks, how far it leans back as it does (90: facing the room), and how much its covers lean into
   * the funnel. */
  sink: 3600,
  lean: 68,
  slope: 30,
  /** ③ The disc tips over and opens into the ring over this long, up to the lock; its middle leaves this much later than
   * its rim. */
  flattenSec: 1.25,
  flattenSpread: 0.15,
  /** The ring opens this much too far and snaps back as it locks. */
  overshoot: 0.05,
  /** Each turn inside the ring sits this much deeper than the one before it, a card at a time. */
  coil: 9,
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
  /** How far out it starts, 0 the middle to 1 the wall's edge. */
  out: number;
  /** Its cell of the wall, polar on the disc, and its size against the drum's card. */
  wallRadius: number;
  wallAngle: number;
  wallSize: number;
  /** When the wave across the wall reaches it, 0 first to 1 last. */
  wave: number;
  /** Its distance from the middle once the wall has been drawn round. */
  roundRadius: number;
  /** How far the flow has turned it since the plug was pulled, a sample every `SAMPLE_SEC` until the lock (radians). */
  turned: Float64Array;
  /** So that no blend unwinds a turn: the half turns from its angle to the window's plane or the one behind it, as the ring
   * opens (a card always shows its face, so half a turn looks the same), and the whole turns of its roll at the lock. */
  halves: number;
  rolls: number;
}

export interface VortexLayout {
  covers: readonly Cover[];
  /** The disc's centre while it faces the room: the screen's, below the drum's band (the board's px). */
  centre: number;
}

const SAMPLE_SEC = 1 / 240;
const SAMPLES = Math.round((M.lockSec - M.pullSec) / SAMPLE_SEC);

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const span = (t: number, from: number, sec: number): number => clamp01((t - from) / sec);
const smooth = (u: number): number => u * u * (3 - 2 * u);
const smoother = (u: number): number => u * u * u * (u * (6 * u - 15) + 10);
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
/** Out past 1 and back. */
const outBack = (u: number): number => 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2;
/** A hump over [from, from + sec], 1 in its middle. */
const hump = (t: number, from: number, sec: number): number => Math.sin(Math.PI * span(t, from, sec)) ** 2;
/** `angle` a whole number of turns nearer 0. */
const nearest = (angle: number): number => angle - TAU * Math.round(angle / TAU);

/** How far down the drain the covers are at `t`, 0 to 1. */
const drawnAt = (t: number): number => smooth(span(t, M.pullSec, M.coreSec + 0.1 - M.pullSec));
/** The distance from the middle at `t` of a cover that starts at `wall`: it only shrinks. */
const radiusAt = (wall: number, round: number, t: number): number =>
  mix(wall, round, smooth(span(t, M.pullSec, VORTEX.roundSec))) * mix(1, VORTEX.tight, drawnAt(t));
/** How far a cover that started `out` of the way out has come into the ring at `t`, 0 to 1: the rim first. */
const ringAt = (out: number, t: number): number => {
  const late = VORTEX.flattenSpread * (1 - out);
  return smoother(span(t, M.lockSec - VORTEX.flattenSec + late, VORTEX.flattenSec - late));
};
/** The flow's turn at `radius` at `t`, in radians a second: the closer to the middle, the faster. */
const flowSpeed = (radius: number, t: number): number =>
  (VORTEX.spin * TAU * (shuffleSpeedAt(t) / M.coreSpeed)) / (1 + (radius / VORTEX.eye) ** 2);

/** How far the flow turns a cover from the pull to the lock, sampled: the turn of its ring of the disc, then the drum's.
 * On the wall the whole of a square ring turns at its round one's speed, as water does in a square basin, so a ring stays
 * evenly filled. */
function turnOf(roundRadius: number, out: number): Float64Array {
  const turned = new Float64Array(SAMPLES + 1);
  for (let i = 0; i < SAMPLES; i++) {
    const t = M.pullSec + (i + 0.5) * SAMPLE_SEC;
    const speed = mix(flowSpeed(radiusAt(roundRadius, roundRadius, t), t), shuffleSpeedAt(t) * STEP, ringAt(out, t));
    turned[i + 1] = turned[i]! + speed * SAMPLE_SEC;
  }
  return turned;
}

/** What matters as a wall cell is given a place on the drum: that the flow lands it there (radians off, squared), then, far
 * less, that the rim's covers get the ring's front and the middle's the turns inside it. */
const KEEP = { angle: 1, depth: 0.03 };

/**
 * Every cover's part, for a drum of `count` cards in its order (`covers[i]` is the drum's card i), on a screen of
 * `box` board px whose band is centred at `bandMiddle`; the wall fills `area`.
 */
export function vortexLayout(count: number, box: { width: number; height: number }, area: Rect, bandMiddle: number): VortexLayout {
  const middle = { x: box.width / 2, y: box.height / 2 };
  const [halfWidth, halfHeight] = [area.width / 2 / AXIS_SCALE, area.height / 2 / AXIS_SCALE];
  const cells = gridTiles(count, area)
    .map((c) => {
      const x = (c.x + c.size / 2 - middle.x) / AXIS_SCALE;
      const y = (c.y + c.size / 2 - middle.y) / AXIS_SCALE;
      const radius = Math.hypot(x, y);
      const angle = Math.atan2(x, y);
      // Its place on the round disc: its square ring's, evenly along it (never further out than on the wall).
      const u = x / halfWidth;
      const v = y / halfHeight;
      const across = Math.abs(u) >= Math.abs(v);
      const ring = Math.max(Math.abs(u), Math.abs(v));
      const along = ring > 0 ? ((across ? v : u) / ring) * (Math.PI / 4) : 0;
      const even = across ? Math.atan2(Math.sign(u) * Math.cos(along), Math.sin(along)) : Math.atan2(Math.sin(along), Math.sign(v) * Math.cos(along));
      const round = Math.min(radius, ring * Math.min(halfWidth, halfHeight));
      const turned = turnOf(ring * Math.min(halfWidth, halfHeight), ring);
      return { radius, angle, size: c.size / AXIS_SCALE / CARD, wave: 0.5 + (u + 0.5 * v) / 3, out: ring, round, turned, lands: angle + nearest(even - angle) - turned[SAMPLES]! };
    });
  const lock = shufflePositionAt(M.lockSec);
  const half = Math.floor(count / 2);
  const slots = Array.from({ length: count }, (_, k) => {
    const place = k - half;
    return { place, angle: (place - lock) * STEP, inside: Math.abs(place - lock) / (half + Math.abs(lock) || 1) };
  });
  const cost = (cell: (typeof cells)[number], slot: (typeof slots)[number]): number =>
    KEEP.angle * nearest(cell.lands - slot.angle) ** 2 + KEEP.depth * (1 - cell.out - slot.inside) ** 2;
  // In the order they come round, then any two that would both be better off swapped, until none would.
  const byAngle = (a: number, b: number): number => nearest(a) - nearest(b);
  const taken = [...cells].sort((a, b) => byAngle(a.lands, b.lands));
  slots.sort((a, b) => byAngle(a.angle, b.angle));
  for (let swapped = true, pass = 0; swapped && pass < 40; pass++) {
    swapped = false;
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const [a, b, p, q] = [taken[i]!, taken[j]!, slots[i]!, slots[j]!];
        if (cost(a, q) + cost(b, p) < cost(a, p) + cost(b, q) - 1e-9) {
          [taken[i], taken[j]] = [b, a];
          swapped = true;
        }
      }
    }
  }
  const covers: Cover[] = new Array<Cover>(count);
  slots.forEach(({ place, angle }, i) => {
    const c = taken[i]!;
    // What the flow leaves to turn: evenly along the round disc, and the last few degrees onto its place. Always a small
    // part of its speed, most of it early.
    const whole = c.turned[SAMPLES]!;
    const rest = nearest(c.angle - whole - angle);
    const turned = c.turned.map((v) => v + rest * (1 - (1 - v / whole) ** 2));
    const opening = turned[Math.round((M.lockSec - VORTEX.flattenSec * 0.5 - M.pullSec) / SAMPLE_SEC)]!;
    covers[(place + count) % count] = {
      place,
      out: c.out,
      wallRadius: c.radius,
      wallAngle: c.angle,
      wallSize: c.size,
      wave: c.wave,
      roundRadius: c.round,
      turned,
      halves: Math.round((c.angle - opening) / Math.PI),
      rolls: Math.round(turned[SAMPLES]! / TAU),
    };
  });
  return { covers, centre: (middle.y - bandMiddle) / AXIS_SCALE };
}

/** How far the flow has turned `cover` at `t` (radians), from the pull to the lock. */
function turnedAt({ turned }: Cover, t: number): number {
  const at = Math.min(SAMPLES, Math.max(0, (t - M.pullSec) / SAMPLE_SEC));
  const i = Math.min(SAMPLES - 1, Math.floor(at));
  return mix(turned[i]!, turned[i + 1]!, at - i);
}

/** Where cover `index` is on the disc at `t`, up to the lock: its angle, always turning the same way, and its distance
 * from the middle, which only shrinks until the ring starts to form. */
export function flowAt({ covers }: VortexLayout, index: number, t: number): { angle: number; radius: number } {
  const c = covers[index]!;
  return { angle: c.wallAngle - turnedAt(c, t), radius: radiusAt(c.wallRadius, c.roundRadius, t) };
}

export const newPose = (): Pose => ({ matrix: new Float64Array(16), shade: 0, opacity: 0, visible: false });

/** Cover `index` (the drum's card) at `t` seconds into the Shuffle, written into `out`. */
export function vortexPose(layout: VortexLayout, index: number, t: number, out: Pose): Pose {
  const { covers, centre } = layout;
  const c = covers[index]!;
  const position = shufflePositionAt(t);
  const locked = t >= M.lockSec;
  // The drum has each card once, the shortest way round (drum-look.ts cardsInView).
  const count = covers.length;
  const reach = Math.min(DRUM_LOOK.reach, (count - 1) / 2);
  const offset = c.place - position - (locked ? count * Math.round((c.place - position) / count) : 0);

  // How far each move is: up on the wall, down the drain, the disc over, this cover into the ring.
  const rise = span(t, (M.upSec - VORTEX.riseSec) * c.out, VORTEX.riseSec);
  const up = outBack(rise);
  const drawn = drawnAt(t);
  const over = ringAt(1, t);
  const inRing = ringAt(c.out, t);
  const loose = 1 - inRing;

  // On the disc: up onto its cell of the wall, round and in with the flow, out onto the ring.
  const flow = flowAt(layout, index, t);
  // The whole wall trembles as one before the plug comes out.
  const braced = t < M.pullSec ? span(t, M.braceSec, M.pullSec - M.braceSec) : 0;
  const tremble = VORTEX.tremble * RAD * braced * Math.sin(TAU * VORTEX.trembleHz * (M.pullSec - t));
  const angle = locked ? offset * STEP : flow.angle + tremble;
  const inside = Math.max(0, Math.abs(offset) - DRUM_LOOK.reach) * VORTEX.coil;
  const ring = (RADIUS - inside) * (1 + VORTEX.overshoot * hump(t, M.lockSec - 0.4, 0.4));
  const radius = mix(flow.radius * mix(0.1, 1, up), ring, inRing);
  // Off it: up from the deep, then down the funnel.
  const height = -VORTEX.riseDepth * (1 - rise) ** 3 - VORTEX.brace * hump(t, M.braceSec, 2 * (M.pullSec - M.braceSec)) - VORTEX.sink * drawn * (1 - c.out) ** 1.4 * loose;

  // The disc: facing the room, leaning back as it sinks, then over until its axis is the drum's.
  const lean = mix(mix(90, VORTEX.lean, drawn), 0, over) * RAD;
  const cosLean = Math.cos(lean);
  const sinLean = Math.sin(lean);
  const front = radius * Math.cos(angle);
  const x = radius * Math.sin(angle);
  const y = centre * (1 - over) + front * sinLean - height * cosLean;
  const z = front * cosLean + height * sinLean;

  // Turned: before the ring, turning with the flow and leaning into the funnel; on it, facing out.
  const m = out.matrix;
  // The wave: each cover flicks as it passes.
  const passes = mix(M.waveSec, M.waveEndSec - VORTEX.flickSec, c.wave);
  const flick = hump(t, passes, VORTEX.flickSec);
  const size = mix(mix(c.wallSize * mix(0.3, 1, up) * (1 + VORTEX.flick * flick), VORTEX.size, drawn), 1, inRing);
  setTurn(m, locked ? angle : (angle - c.halves * Math.PI) * inRing, lean * inRing);
  if (loose > 0) {
    const rolled = mix(c.wallAngle - angle, c.rolls * TAU, inRing);
    spin(m, FACE, rolled - 0.6 * (1 - up));
    spin(m, [Math.cos(c.wallAngle), -Math.sin(c.wallAngle), 0], VORTEX.slope * RAD * drawn * (1 - c.out * 0.5) * loose);
  }
  if (flick > 0) spin(m, UPRIGHT, VORTEX.tilt * RAD * Math.sin(TAU * span(t, passes, VORTEX.flickSec)));
  // A cover's back never shows: past edge-on it turns its face to the room, at the very moment it is a line.
  const faces = m[8]! * -x + m[9]! * -y + m[10]! * (CAMERA + RADIUS - z) > 0;
  if (!faces) for (const i of [0, 1, 2, 8, 9, 10]) m[i] = -m[i]!;
  for (let i = 0; i < 11; i++) m[i]! *= size;
  m[3] = m[7] = m[11] = 0;
  m[12] = x;
  m[13] = y;
  m[14] = z;
  m[15] = 1;

  // Dark until the wave lights it, and again as it goes down the drain; on the ring, the drum's own shade by how far
  // round it is.
  const unlit = VORTEX.dim * smooth(span(t, M.waveSec - 0.25, 0.25)) * (1 - smooth(span(t, passes, 0.2)));
  out.shade = mix(Math.max(unlit, clamp01((-z - 100) / 2600) * 0.85 * drawn), shadeAt(Math.abs(nearest(angle)) / STEP), inRing);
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
  setTurn(m, angle, 0);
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
const CALM = { fadeSec: 0.5, swapSec: M.lockSec - 0.4 };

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
const UPRIGHT = [0, 1, 0] as const;

/** `m`'s turn: `yaw` round the drum's axis, on a disc leaning `lean` towards the room. */
function setTurn(m: Float64Array, yaw: number, lean: number): void {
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
