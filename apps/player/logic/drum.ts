// The phone's drum is the projector's (D237; §8 Y1, the user's second production test: "make sure the drum uses the
// same effects as the projector"; ANIMATIONS.md `reel-spin`, `landing`). Pure.
//
// - **The tiles:** the round's songs (printed on that side of its card type: its pool) in `drumOrder(songs, drumSeed)`,
//   the songs still to come plus the last landing, as the engine's `drumReset` gives the projector.
// - **A Spin:** the last landing leaves the ring as it starts (the projector's `removeCard`), and the ring turns by the
//   projector's solver (packages/rules/drum-solver.ts `spinMotion`, its fake-out included, F4) with the same tile count,
//   start tile, duration, laps, the Spin's public `spinSeed` and its `fakeOut` (F61: the engine's draw, public with the
//   Spin). The picture keeps the last landing's tile at its place
//   until the drum has turned it out of view (the projector's `departedView`, F24): the Spin starts from the tiles on
//   screen. Since D277 (U206 answered) the Spin's landing song is public from its start
//   (`spin.targetId`): the phone solves the projector's very Spin onto that tile and rests on it at `landAtMs`, as the
//   projector does. The song shows only at the public landing (the selection here, the words in Reel.svelte).
// - **Without `targetId`** (an older feed, a Spin turned into a held Suspense): the phone solves towards a stand-in
//   (where that seed's spin rests by itself) and never comes to rest on it: under `creepFromSpeed` it creeps on,
//   slowing towards `creepFloor`, blurred at least `veilPx`, until the landing is public.
// - **A Suspense** coasts (the projector's `coastSpin`); released with a `targetId`, it brakes onto that tile at
//   `landAtMs` (the projector's `landingBrake`).
// - **The landing** after a stand-in (or a Back, or a cancelled Spin: whenever the last landing's tile changes and the
//   drum isn't already resting there): the drum glides from its position and speed to that tile by the shortest way
//   round (the solver's `hoverSpin` with no sway).
import { drumOrder, drumRandom, type FakeOutSide, type PublicLanding, type PublicSpin } from '../feed/public.ts';
import { coastSpin, hoverSpin, landingBrake, positionAt, simulate, spinMotion, velocityAt, type Solution } from '../../../packages/rules/drum-solver.ts';
import { departedView } from '../../../packages/rules/drum-motion.ts';
import type { Catalog } from '../../../packages/ui/data/catalog.ts';

export const DRUM = Object.freeze({
  /** The full drum's tile (player.css `--tile`, 7.5rem), for the motion blur's px per frame. */
  tilePx: 120,
  /** The gap between tiles, a share of a tile (the projector's ring had it until D294's curved drum). */
  gap: 0.08,
  /** The perspective, in tiles (the projector's ring had `--card-size × 5` until D294's curved drum). */
  perspectiveTiles: 5,
  /** The projector's motion blur (wheel/drum.ts): from 6 px per frame, 0.2 of it, at 60 frames a second. */
  blurMinPxPerFrame: 6,
  blurStrength: 0.2,
  /** While a Spin runs and its landing isn't public, the blur never drops under this (px). */
  veilPx: 3,
  /** Under this speed (tiles/s), after its peak, the stand-in Spin stops following the solver and creeps on… */
  creepFromSpeed: 2.5,
  /** …its speed easing (time constant `creepEaseSec`) towards this one, never stopping. */
  creepFloor: 0.6,
  creepEaseSec: 0.8,
  /** The glide to the landed tile: `glideBaseSec + glidePerTileSec × tiles`, within [glideMinSec, glideMaxSec]. */
  glideBaseSec: 0.45,
  glidePerTileSec: 0.03,
  glideMinSec: 0.5,
  glideMaxSec: 1.4,
  /** The last landing's tile stays drawn while it is this many tiles or fewer from the window (`drum-depart`, the
   * projector's DRUM_LOOK.reach: the phone shows fewer, so it is out of view well before). */
  departReach: 4.5,
  /** The tiles that show to each side of the window while the drum rests (a phone's width). */
  restReach: 2,
  /** A Suspense: the projector's coast (SUSPENSE in the engine's config), a bar taken as 2 s (the phone has no bpm). */
  coast: { spinUpSec: 3, wanderTiles: [3, 1.5] as const, wanderSec: [8, 22] as const, lastsSec: 120 },
});

const mod = (value: number, n: number): number => ((value % n) + n) % n;

/** The round's songs: every song printed on side `side` of the cards of type `cardType` (the side's pool), sorted. */
export function roundSongs(catalog: Catalog | null, cardType: string, side: number): number[] {
  const ids = new Set<number>();
  for (const card of catalog?.cards.values() ?? []) {
    if (card.type !== cardType) continue;
    for (const line of card.sides.find((s) => s.side === side)?.lines ?? []) for (const id of line) ids.add(id);
  }
  return [...ids].sort((a, b) => a - b);
}

/** The round's drum order: `drumOrder` from its public `drumSeed`, or from its number when an older engine sent none. */
export function roundOrder(songs: readonly number[], drumSeed: number | undefined, roundNumber: number): number[] {
  return drumOrder(songs, drumSeed ?? roundNumber);
}

/** The latest landing (by Queue position), or null. */
export function lastLanding(landings: readonly PublicLanding[]): PublicLanding | null {
  let last: PublicLanding | null = null;
  for (const l of landings) if (!last || l.position > last.position) last = l;
  return last;
}

/** The ring: the order's songs not landed yet, plus `keep` (the last landing, under the window) where it sits. */
export function ringOf(order: readonly number[], landings: readonly PublicLanding[], keep: number | null): number[] {
  const landed = new Set(landings.map((l) => l.songId));
  return order.filter((id) => !landed.has(id) || id === keep);
}

/** Both rings belong to a single public snapshot. The last landing stays visible until it turns out of view. */
function drumLayout(order: readonly number[], landings: readonly PublicLanding[]) {
  const last = lastLanding(landings);
  const cards = ringOf(order, landings, last?.songId ?? null);
  const index = last ? cards.indexOf(last.songId) : 0;
  const ring = last ? cards.filter((id) => id !== last.songId) : cards;
  const fromIndex = ring.length ? mod(index, ring.length) : 0;
  return { order, landings, landingCount: landings.length, last, before: { cards, index }, ring, fromIndex };
}
type DrumLayout = ReturnType<typeof drumLayout>;

/** Where a Spin starts: the ring without the last landing, and the tile the drum then rests on (the projector's
 * `removeCard`: the drum stays where it was, which is now the next tile). */
export function spinStart(order: readonly number[], landings: readonly PublicLanding[]): { ring: number[]; fromIndex: number } {
  const { ring, fromIndex } = drumLayout(order, landings);
  return { ring, fromIndex };
}

/** What the projector solves a Spin from (main.ts › startTransition). */
export interface SpinInputs {
  cardCount: number;
  fromIndex: number;
  durationSec: number;
  spinSeed: number;
  /** The landing tile (the Spin's public targetId's place in the ring); absent: the stand-in. */
  targetIndex?: number;
  /** The Spin's fake-out (F61, PublicSpin.fakeOut); absent: none. */
  fakeOut?: FakeOutSide;
}

/**
 * The projector's Spin for `targetIndex` (exactly the engine's call, packages/rules/drum-motion.ts `startSpin`: not calm,
 * a lap at least from 3 tiles, `spinMotion` with the public seed and the Spin's fake-out), or, with no target, the
 * stand-in: the tile where this seed's spin would rest by itself (the solver's first draw).
 */
export function spinSolution({ cardCount, fromIndex, durationSec, spinSeed, targetIndex, fakeOut }: SpinInputs): Solution {
  const target = targetIndex ?? mod(fromIndex + simulate({ cardCount, seed: Math.floor(drumRandom(spinSeed)() * 2 ** 32) >>> 0 }).traveled, cardCount);
  return spinMotion({ cardCount, fromIndex, targetIndex: target, durationSec, minLaps: cardCount < 3 ? 0 : 1, seed: spinSeed, fakeOut: fakeOut ?? null });
}

/** When (replay seconds) a stand-in Spin, past its top speed, first turns slower than `creepFromSpeed`. */
export function creepStart(solution: Solution): number {
  const { velocities, dt, scale } = solution;
  let peak = 0;
  for (let i = 1; i < velocities.length; i++) if (Math.abs(velocities[i]) > Math.abs(velocities[peak])) peak = i;
  for (let i = peak; i < velocities.length; i++) if (Math.abs(velocities[i]) / scale < DRUM.creepFromSpeed) return i * dt * scale;
  return solution.durationSec;
}

/** A stand-in Spin at `t` s: the solver's curve until `creepStart`, then the creep that never stops. */
export function standInMotion(solution: Solution, creepAt: number, t: number): { position: number; velocity: number } {
  if (t < creepAt) return { position: positionAt(solution, t), velocity: velocityAt(solution, t) };
  const x0 = positionAt(solution, creepAt);
  const v0 = velocityAt(solution, creepAt);
  const dir = Math.sign(v0) || solution.direction || 1;
  const extra = Math.max(0, Math.abs(v0) - DRUM.creepFloor);
  const k = DRUM.creepEaseSec;
  const u = t - creepAt;
  const fade = Math.exp(-u / k);
  return { position: x0 + dir * (DRUM.creepFloor * u + extra * k * (1 - fade)), velocity: dir * (DRUM.creepFloor + extra * fade) };
}

/** A Suspense's coast (the projector's `coastSpin`), its stop tile and phase drawn from the Spin's start time. */
export function coastSolution(cardCount: number, fromIndex: number, startAtMs: number): Solution {
  const random = drumRandom(startAtMs >>> 0);
  const c = DRUM.coast;
  return coastSpin({
    cardCount, fromIndex, stopIndex: Math.floor(random() * cardCount), durationSec: c.lastsSec, spinUpSec: c.spinUpSec,
    minLaps: cardCount < 3 ? 0 : 1, amp1: Math.min(c.wanderTiles[0], cardCount / 3), period1: c.wanderSec[0],
    amp2: Math.min(c.wanderTiles[1], cardCount / 6), period2: c.wanderSec[1], phase2: random() * 2 * Math.PI,
  });
}

/** The glide's length for a distance of `tiles`. */
export function glideSec(tiles: number): number {
  return Math.min(DRUM.glideMaxSec, Math.max(DRUM.glideMinSec, DRUM.glideBaseSec + DRUM.glidePerTileSec * Math.abs(tiles)));
}

/** The whole position showing tile `index` nearest to `position` (positions count whole turns: no turn is lost). */
export function nearestTurn(index: number, position: number, cardCount: number): number {
  return index + cardCount * Math.round((position - index) / cardCount);
}

/** From a motion (position, speed) to rest exactly on `targetIndex` by the shortest way round. */
export function glideSolution(cardCount: number, position: number, velocity: number, targetIndex: number): Solution {
  const sec = glideSec(nearestTurn(targetIndex, position, cardCount) - position);
  return hoverSpin({ cardCount, fromPosition: position, velocity, targetIndex, arriveSec: sec, durationSec: sec, sway: 0 });
}

/** The projector's motion blur for a speed (tiles/s): its px at the phone's tile. */
export function motionBlurPx(velocity: number, tilePx: number = DRUM.tilePx): number {
  const perFrame = (Math.abs(velocity) * tilePx) / 60;
  return perFrame >= DRUM.blurMinPxPerFrame ? Math.round(perFrame * DRUM.blurStrength) : 0;
}

/** The songs round `ring[index]`, itself among them, up to `reach` tiles to each side: what a drum resting there shows. */
export function ringRound(ring: readonly number[], index: number, reach: number = DRUM.restReach): number[] {
  if (!ring.length || index < 0) return [];
  const steps = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
  return [...new Set(steps.map((step) => ring[mod(index + step, ring.length)] as number))];
}

/** What the drum is doing: still with nothing landed, turning (a Spin or a Suspense), creeping while it waits for the
 * landing, gliding to the landed tile, or resting on it. */
export type DrumPhase = 'idle' | 'spinning' | 'waiting' | 'gliding' | 'landed';

export interface DrumInput {
  /** The round's drum order (roundOrder). */
  order: readonly number[];
  /** The round's public landings. */
  landings: readonly PublicLanding[];
  spin: PublicSpin | null;
  /** The cloud's clock. */
  nowMs: number;
  /** Reduced motion: the ring jumps, never turns. */
  reduced: boolean;
}

export interface DrumFrame {
  ring: readonly number[];
  /** Tiles turned (the window shows tile `position mod ring.length`). */
  position: number;
  /** Tiles per second. */
  velocity: number;
  phase: DrumPhase;
  /** The landed song, selected (the projector's `is-selected`), once the drum rests on it. */
  selectedId: number | null;
  /** The motion blur's width (px at the full drum's tile). */
  blurPx: number;
}

interface Motion {
  /** `spin`: the solver's (onto `targetId`, or the stand-in); `coast`: a Suspense; `brake`: a released Suspense onto
   * `targetId`; `glide`: onto the last landing's tile. */
  kind: 'spin' | 'coast' | 'brake' | 'glide';
  /** The Spin it belongs to (its start time), or the landing it glides to. */
  key: string;
  ring: readonly number[];
  solution: Solution;
  startMs: number;
  /** A stand-in Spin's creep start (replay seconds). */
  creepAt: number;
  /** The song it rests on at the Spin's `landAtMs` (the Spin's public targetId), or null (a stand-in, a coast). */
  targetId: number | null;
}

/**
 * The landing the drum's words show (ANIMATIONS.md `landing`, §13): the latest once the drum rests on its tile, else the
 * one they showed, so the title changes as the drum comes to rest, never while it still turns or glides to the landed
 * tile (a Back or a cancelled Spin the same). With reduced motion the drum rests on the tile at once. No landing: none.
 */
export function wordsLanding(frame: Pick<DrumFrame, 'phase' | 'selectedId'>, latest: PublicLanding | null, shown: PublicLanding | null): PublicLanding | null {
  if (!latest) return null;
  const resting = frame.phase === 'landed' || frame.phase === 'idle';
  return resting && (frame.selectedId === null || frame.selectedId === latest.songId) ? latest : shown;
}

/** The words are the drum's last ones, faded, while it turns or glides (`reel-spin`, `landing`). */
export function wordsStale(phase: DrumPhase): boolean {
  return phase === 'spinning' || phase === 'waiting' || phase === 'gliding';
}

/**
 * Solves a Spin (spinSolution: onto its target, or the stand-in), or answers null while its solution is still being worked out elsewhere
 * (the app solves off the main thread: device/drum-solver.ts); the drum asks again on its next frame.
 */
export type SpinSolver = (inputs: SpinInputs) => Solution | null;

/**
 * The drum's motion over time. Stateful only in what the phone has seen: the motion running (a Spin's stand-in curve
 * or coast, a glide) and the last frame, so a landing, a Back or a cancelled Spin glides on from where the drum is.
 * A Spin is solved once (`solve`, spinSolution here and now by default); every frame only samples the solved curve.
 * Until the solution is there, the ring waits on its start tile, veiled, as a Spin's first instant looks anyway.
 */
export class PhoneDrum {
  private motion: Motion | null = null;
  private last: DrumFrame | null = null;
  private layout: DrumLayout | null = null;
  /** The Spin (its start and tile count) whose last landing has turned out of view (`shown`). */
  private departed: string | null = null;
  private readonly solve: SpinSolver;

  constructor(solve: SpinSolver = (inputs) => spinSolution(inputs)) {
    this.solve = solve;
  }

  frame(input: DrumInput): DrumFrame {
    // The feed replaces its arrays; the projector sync harness also appends landings in place.
    // Keep the same tile arrays between updates so Reel doesn't reconcile them every frame.
    if (this.layout?.order !== input.order || this.layout.landings !== input.landings || this.layout.landingCount !== input.landings.length) {
      this.layout = drumLayout(input.order, input.landings);
    }
    const frame = this.compute(input, this.layout);
    this.last = frame;
    return this.shown(frame, input.spin, this.layout);
  }

  /**
   * The frame as drawn: while a Spin or a Suspense turns from its start, the last landing's tile stays at its place until
   * the drum has turned it out of view (`drum-depart`, the projector's `departedView`): the ring as it was before the Spin
   * and the position along it. The motion's own frame (`last`) keeps today's ring, for what follows.
   */
  private shown(frame: DrumFrame, spin: PublicSpin | null, { last, before, fromIndex }: DrumLayout): DrumFrame {
    // Only a Spin's (or a Suspense's) own turn from its start: not once its landing is public, not a released Suspense's brake.
    if (frame.phase === 'landed' || !spin || !last || last.atMs >= spin.startAtMs || this.motion?.kind === 'brake' || this.motion?.kind === 'glide') return frame;
    const key = `${spin.startAtMs}:${frame.ring.length}`;
    if (this.departed === key) return frame;
    const view = departedView(before, fromIndex, frame.position, DRUM.departReach);
    if (!view) {
      this.departed = key;
      return frame;
    }
    return { ...frame, ring: view.cards, position: view.position };
  }

  private compute({ spin, nowMs, reduced }: DrumInput, layout: DrumLayout): DrumFrame {
    const { last, before } = layout;
    const spinning = spin !== null && !(last && last.atMs >= spin.startAtMs);
    if (spinning) return this.spinFrame(layout, spin, nowMs, reduced);
    const ring = before.cards;
    // At rest a clock tick alone changes nothing. A scheduled target may still be awaiting confirmation.
    if (this.last?.ring === ring && (this.last.phase === 'idle' || this.last.phase === 'landed') && this.last.selectedId === (last?.songId ?? null)) return this.last;
    const target = Math.max(0, before.index);
    const key = `${last?.position ?? -1}:${last?.songId ?? ''}:${ring.length}`;
    const rest = (): DrumFrame => {
      this.motion = null;
      const position = this.last?.ring.length === ring.length ? nearestTurn(target, this.last.position, ring.length) : target;
      return { ring, position, velocity: 0, phase: last ? 'landed' : 'idle', selectedId: last?.songId ?? null, blurPx: 0 };
    };
    if (reduced || !ring.length) return rest();
    // The Spin landed where it was going (its public targetId): the drum is already on the tile at landAtMs (the solver
    // leaves it within 0.03 of a tile there), so it rests now; a landing seen before landAtMs (a clock a little ahead)
    // lets the Spin finish first.
    const m0 = this.motion;
    if (m0 && (m0.kind === 'spin' || m0.kind === 'brake') && m0.targetId !== null && m0.targetId === last?.songId && m0.ring.length === ring.length) {
      const t = (nowMs - m0.startMs) / 1000;
      if (t >= m0.solution.durationSec) return rest();
      const velocity = velocityAt(m0.solution, t);
      return { ring, position: positionAt(m0.solution, t), velocity, phase: 'spinning', selectedId: null, blurPx: motionBlurPx(velocity) };
    }
    if (this.motion?.kind !== 'glide' || this.motion.key !== key) {
      // Where the drum is now, in this ring: the tile under the window keeps its place (a cancelled Spin or a Back puts
      // a song back), and the drum glides on to the last landing's tile.
      const from = this.last ? this.positionIn(ring, this.last) : null;
      if (from === null) return rest();
      const settled = this.last?.phase === 'landed' || this.last?.phase === 'idle';
      if (settled && Math.abs(from - nearestTurn(target, from, ring.length)) < 1e-6) return rest();
      this.motion = { kind: 'glide', key, ring, solution: glideSolution(ring.length, from, this.last?.velocity ?? 0, target), startMs: nowMs, creepAt: Infinity, targetId: null };
    }
    const m = this.motion;
    const t = (nowMs - m.startMs) / 1000;
    if (t >= m.solution.durationSec) return rest();
    const velocity = velocityAt(m.solution, t);
    return { ring, position: positionAt(m.solution, t), velocity, phase: 'gliding', selectedId: null, blurPx: motionBlurPx(velocity) };
  }

  private spinFrame({ ring, fromIndex }: DrumLayout, spin: PublicSpin, nowMs: number, reduced: boolean): DrumFrame {
    // The target was published with this spin. Draw the landing at its deadline, even when the solver is still
    // loading or motion is reduced. History, cards and winners still come exclusively from confirmed landings.
    if (spin.landAtMs !== null && nowMs >= spin.landAtMs && spin.targetId !== undefined) {
      const index = ring.indexOf(spin.targetId);
      if (index >= 0) {
        this.motion = null;
        const position = nearestTurn(index, this.last?.position ?? index, ring.length);
        return { ring, position, velocity: 0, phase: 'landed', selectedId: spin.targetId, blurPx: 0 };
      }
    }
    const still: DrumFrame = { ring, position: fromIndex, velocity: 0, phase: 'spinning', selectedId: null, blurPx: DRUM.veilPx };
    if (!ring.length || reduced) {
      this.motion = null;
      return still;
    }
    // The landing tile, when the Spin's song is public (D277): its place in the ring after the start's removal.
    const targetIndex = spin.targetId === undefined ? -1 : ring.indexOf(spin.targetId);
    const targetId = targetIndex >= 0 ? (spin.targetId as number) : null;
    const key = `${spin.startAtMs}:${ring.length}`;
    if (this.motion?.key !== key) {
      // A Suspense (landAtMs null) coasts. A Spin turns by the solver: onto its target, or the stand-in without one.
      if (spin.landAtMs === null) {
        this.motion = { kind: 'coast', key, ring, solution: coastSolution(ring.length, fromIndex, spin.startAtMs), startMs: spin.startAtMs, creepAt: Infinity, targetId: null };
      } else {
        const solution = this.solve({
          cardCount: ring.length, fromIndex, durationSec: Math.max(0.5, (spin.landAtMs - spin.startAtMs) / 1000), spinSeed: spin.spinSeed ?? spin.startAtMs >>> 0,
          ...(targetId !== null ? { targetIndex } : {}), ...(spin.fakeOut !== undefined ? { fakeOut: spin.fakeOut } : {}),
        });
        if (!solution) {
          this.motion = null;
          return still;
        }
        this.motion = { kind: 'spin', key, ring, solution, startMs: spin.startAtMs, creepAt: targetId !== null ? Infinity : creepStart(solution), targetId };
      }
    } else if (this.motion.kind === 'coast' && spin.landAtMs !== null && targetId !== null && this.last) {
      // A released Suspense: from where the coast is, brake onto the landing tile exactly at landAtMs (the projector's
      // landingBrake from its own coast).
      const { position, velocity } = this.last;
      const solution = landingBrake({ cardCount: ring.length, fromPosition: position, velocity, targetIndex, durationSec: Math.max(0.05, (spin.landAtMs - nowMs) / 1000) });
      this.motion = { ...this.motion, kind: 'brake', solution, startMs: nowMs, targetId };
    }
    const m = this.motion;
    const t = Math.max(0, (nowMs - m.startMs) / 1000);
    // On its way to the public target: the projector's curve, no veil. Otherwise (a stand-in, or a target dropped by a
    // Spin turned Suspense) it creeps on, veiled, never resting.
    if ((m.kind === 'spin' || m.kind === 'brake') && m.targetId !== null && m.targetId === spin.targetId) {
      const velocity = velocityAt(m.solution, t);
      return { ring, position: positionAt(m.solution, t), velocity, phase: 'spinning', selectedId: null, blurPx: motionBlurPx(velocity) };
    }
    const creepAt = m.kind === 'spin' && m.creepAt === Infinity ? creepStart(m.solution) : m.creepAt;
    if (creepAt !== m.creepAt) m.creepAt = creepAt;
    const { position, velocity } = m.kind === 'coast' ? { position: positionAt(m.solution, t), velocity: velocityAt(m.solution, t) } : standInMotion(m.solution, m.creepAt, t);
    const phase: DrumPhase = m.kind !== 'coast' && t >= m.creepAt ? 'waiting' : 'spinning';
    return { ring, position, velocity, phase, selectedId: null, blurPx: Math.max(DRUM.veilPx, motionBlurPx(velocity)) };
  }

  /** The last frame's position in `ring`: the song under the window keeps its place (its fraction of a tile and its
   * whole turns too). */
  private positionIn(ring: readonly number[], frame: DrumFrame): number | null {
    const n = frame.ring.length;
    if (!n || !ring.length) return null;
    const whole = Math.round(frame.position);
    const id = frame.ring[mod(whole, n)];
    const index = id === undefined ? -1 : ring.indexOf(id);
    return index < 0 ? null : index + ring.length * Math.floor(whole / n) + (frame.position - whole);
  }
}
