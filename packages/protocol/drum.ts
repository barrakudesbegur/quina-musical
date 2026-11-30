// The drum's tile order and Spin seeds, shared by the projector and the phones (D237: "the phone's drum matches the
// projector's"). A round's tiles are its Queue's songs, which are its pool's (public), in the order a public per-round
// `drumSeed` gives them; each Spin's trajectory comes from the engine's solver (apps/show/engine/src/wheel/solver.ts,
// pure) with the public `spinSeed`. Neither seed tells anything about the Queue: drumSeed is drawn on its own.

/** A seeded random source (mulberry32, as the engine's rng.ts): the same seed gives the same numbers everywhere. */
export function drumRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The drum's tiles for a round: its songs sorted by id, then shuffled (Fisher–Yates) from `drumSeed`. The drum shows
 * the ones still to play (and the last landing) in this order, so a phone that knows the round's songs and the seed
 * lays out the same drum.
 */
export function drumOrder(songIds: readonly number[], drumSeed: number): number[] {
  const out = [...songIds].sort((a, b) => a - b);
  const random = drumRandom(drumSeed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * A Spin's fake-out (F4, F61; ANIMATIONS.md `fake-out`), as the engine draws it and every screen hears it with the Spin:
 * the side of the card the drum nearly lands on, −1 the card before the song along the drum's order, +1 the one past it.
 * The engine draws it from the Spin's private plan seed and the round's Phase (packages/rules/drum-solver.ts `fakeOutOf`),
 * so only the outcome is public, which the screens show anyway: never the Phase.
 */
export type FakeOutSide = -1 | 1;

/**
 * One drum motion as the solver call that makes it (packages/rules/drum-motion.ts `solveMotion`), with every argument
 * and its seed, so a page solves the very motion the engine plays (D348: the projector page re-solves, as the phones do,
 * D237). Positions are in cards along the drum's order, times in seconds.
 * - `spin`: a Spin onto card `targetIndex` in `durationSec`, from the public spinSeed, with its `fakeOut` or none (null;
 *   absent from an engine before F61);
 * - `coast`: a Suspense's coast, its resting card and second wander's phase drawn from `seed`;
 * - `hover`: over a Suspense's loop, swing onto a teased card by `arriveSec` and hover there;
 * - `landingBrake`: a released Suspense brakes onto its card at the landing;
 * - `return`: a cancel, or a Back while the drum moves: it brakes, then glides onto `target`;
 * - `turn`: a Back from rest: it glides the short way onto `target`;
 * - `still`: on card `index` at once (reduced motion, or nothing to move).
 */
export type DrumSolve =
  | { solver: 'spin'; cardCount: number; fromIndex: number; targetIndex: number; durationSec: number; isCalm: boolean; minLaps: number; seed: number; fakeOut?: FakeOutSide | null }
  | { solver: 'coast'; cardCount: number; fromIndex: number; durationSec: number; spinUpSec: number; minLaps: number; amp1: number; period1: number; amp2: number; period2: number; seed: number }
  | { solver: 'hover'; cardCount: number; fromPosition: number; velocity: number; targetIndex: number; arriveSec: number; durationSec: number }
  | { solver: 'landingBrake'; cardCount: number; fromPosition: number; velocity: number; targetIndex: number; durationSec: number }
  | { solver: 'return'; cardCount: number; from: number; velocity: number; target: number | null }
  | { solver: 'turn'; cardCount: number; from: number; velocity: number; target: number }
  | { solver: 'still'; cardCount: number; index: number };

/** A Spin lands on its target; a brake (a cancelled Spin) or a turn (Back) stops on a card; a coast never lands. */
export type DrumMotionKind = 'spin' | 'brake' | 'turn' | 'coast';
