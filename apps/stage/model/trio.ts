// A Suspense's three songs on the projector (D683, ANIMATIONS.md `trio`): the drum opens into three covers side by side,
// the gold window jumps from one to another as each one's record is heard, the one it is on lit and the others in the dark.
// Nothing moves in the silence before the landing; then the window is on the song that lands, the other two drop out of the
// band, that one slides to the middle and the drum closes round it. Pure: where everything is at a time; the drum's view
// (render/drum.ts) draws it. Sizes are the board's px, as the drum's (render/drum.css `--drum-unit`).
import type { Trio } from '../../../packages/rules/drum-motion.ts';

export const TRIO_LOOK = Object.freeze({
  /** Between two covers' middles, and how small and dark the ones the window isn't on are. */
  spread: 432,
  scale: 0.86,
  shade: 0.5,
  /** The drum opens into them in this long, from the press. */
  openSec: 0.5,
  /** A jump takes this share of the look before it, within these limits, and arrives as the record starts. */
  jumpShare: 0.4,
  jumpSec: [0.06, 0.19] as const,
  arc: 34,
  /** The cover the window arrives on jumps out by this, and is back this long after. */
  knock: 0.05,
  knockSec: 0.16,
  /** The lights go down in this long as the silence starts. */
  hushSec: 0.12,
  /** After the landing: the other two fall, the song slides to the middle, and then the drum closes round it. */
  fallSec: 0.45,
  fallPx: 620,
  fallTilt: 26,
  slideSec: 0.32,
  closeAfterSec: 0.6,
  closeSec: 0.6,
  /** How far apart the drum's own covers go as it opens (a share of their angle). */
  part: 0.45,
});

/** A cover of the three: from the middle of the band (board px), its tilt in degrees and how dark it is (0 lit). */
export interface TrioCover {
  songId: number;
  x: number;
  y: number;
  tilt: number;
  scale: number;
  shade: number;
  opacity: number;
  /** Over the others where they cross. */
  front: boolean;
}

export interface TrioPose {
  /** How open the drum is: 0 the drum, 1 only the three. */
  open: number;
  /** Where the window is from the middle (board px). */
  window: { x: number; y: number };
  covers: TrioCover[];
}

const clamp = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => { const u = clamp(x); return u * u * (3 - 2 * u); };
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
/** Past its end by a little, and back. */
const back = (x: number): number => { const u = clamp(x) - 1; return 1 + 2.2 * u ** 3 + 1.2 * u ** 2; };

/** The place the window is over at `now`, in places from the middle (−1, 0, 1), and how high its jump has it (0–1). */
function windowAt(stops: readonly { to: number; at: number }[], now: number, still: boolean): { place: number; lit: number; height: number; since: number } {
  let i = 0;
  while (i + 1 < stops.length && stops[i + 1]!.at <= now) i++;
  const here = stops[i]!;
  const next = stops[i + 1];
  const at = { place: here.to - 1, lit: here.to, height: 0, since: now - here.at };
  if (!next || still) return at;
  const [least, most] = TRIO_LOOK.jumpSec;
  const sec = Math.min(most, Math.max(least, TRIO_LOOK.jumpShare * (next.at - here.at)));
  const u = clamp((now - next.at + sec) / sec);
  if (u <= 0) return at;
  return { place: mix(here.to - 1, next.to - 1, smooth(u)), lit: u > 0.5 ? next.to : here.to, height: here.to === next.to ? 0 : Math.sin(Math.PI * u), since: at.since };
}

/**
 * The three at `now` (the trio's own clock, seconds), or null before they open and once the drum has closed again.
 * `landsOn`: the song that lands, once it is known. `still`: reduced motion (no arcs, no falls: they fade).
 */
export function trioPose(trio: Trio, landsOn: number | null, now: number, still = false): TrioPose | null {
  const L = TRIO_LOOK;
  if (now < trio.openAt || !trio.jumps.length) return null;
  const winner = landsOn === null ? -1 : trio.songIds.indexOf(landsOn);
  const landed = trio.landAt !== null && winner >= 0 ? now - trio.landAt : Number.NEGATIVE_INFINITY;
  if (landed >= L.closeAfterSec + L.closeSec) return null;
  const open = landed >= L.closeAfterSec ? 1 - smooth((landed - L.closeAfterSec) / L.closeSec) : smooth((now - trio.openAt) / L.openSec);
  const stops = trio.landAt !== null && winner >= 0 ? [...trio.jumps, { to: winner, at: trio.landAt }] : trio.jumps;
  // Until the first record the window waits in the middle, where the drum had it.
  const first = trio.jumps[0]!;
  const w = now < first.at
    ? { place: mix(0, first.to - 1, smooth((now - trio.openAt) / Math.max(0.05, first.at - trio.openAt))), lit: first.to, height: 0, since: 0 }
    : windowAt(stops, now, still);
  const hush = trio.endAt !== null && landed < 0 ? smooth((now - trio.endAt) / L.hushSec) : 0;
  const slide = landed >= 0 ? back(landed / L.slideSec) : 0;
  const fall = landed >= 0 ? clamp(landed / L.fallSec) : 0;
  const knock = still ? 0 : L.knock * (1 - clamp(w.since / L.knockSec)) ** 2;
  const covers = trio.songIds.flatMap((songId, k): TrioCover[] => {
    const x = (k - 1) * L.spread;
    if (landed >= 0 && k === winner) return [{ songId, x: mix(x, 0, slide), y: 0, tilt: 0, scale: 1 + knock, shade: 0, opacity: 1, front: true }];
    if (landed >= L.closeAfterSec) return []; // back on the drum
    const lit = k === w.lit && landed < 0 ? 1 - hush : 0;
    return [{
      songId, x: x * open, y: still ? 0 : L.fallPx * fall * fall, tilt: still ? 0 : (k - 1 || (winner === 0 ? 0.7 : -0.7)) * -L.fallTilt * fall,
      scale: mix(L.scale, 1 + knock, lit), shade: mix(L.shade, 0, lit), opacity: open * (still ? 1 - fall : 1), front: lit > 0,
    }];
  });
  return { open, window: { x: (landed >= 0 ? mix(winner - 1, 0, slide) : w.place) * L.spread, y: -L.arc * w.height * (landed >= 0 ? 0 : 1) }, covers };
}

/** The three giving way to the drum after a cancel: `pose` as it was, `u` of the way (0–1). */
export function trioLeaving(pose: TrioPose, u: number): TrioPose | null {
  if (u >= 1) return null;
  const left = 1 - smooth(u);
  return { open: pose.open * left, window: { x: pose.window.x * left, y: pose.window.y * left }, covers: pose.covers.map((c) => ({ ...c, x: c.x * left, opacity: c.opacity * left })) };
}
