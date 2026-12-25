// The drum's motion, with no page: the cards in the round's drum order, where the drum rests, the motion it is
// replaying on the audible audio clock and the card it selects, and the ticks its border crossings make. The engine
// keeps one (apps/show/engine/src/runtime/) and schedules the ticks from it; a page only draws it (the show page's
// wheel/drum.ts today, the projector page later, D348). Every motion is one call to the shared solver
// (drum-solver.ts), written down as a `DrumSolve` (the call and its arguments, its seed included), so a page that is
// sent it solves the very same motion (`solveMotion`), as the phones replay a Spin from its public seed (D237).
// Pure: no DOM, no audio, no clock of its own. The call's type (DrumSolve) is the protocol's: the `drum` event carries it.
import { drumRandom, type DrumMotionKind, type DrumSnapshot, type DrumSolve, type DrumTrio, type FakeOutSide } from '@quina/protocol';
import { FIXED_STEP } from './drum-physics.ts';
export type { DrumMotionKind, DrumSolve } from '@quina/protocol';
import { brakeRest, brakeSpin, coastSpin, glideSpin, hoverSpin, landingBrake, positionAt, spinMotion, tickTimes, velocityAt, type Solution, type Tick } from './drum-solver.ts';

// drum-back (D249): a card that comes back (Back, a cancelled Spin or Suspense) goes to its own place in the round's
// drum order, and the drum moves onto it there with no speed-up and never more than half a lap.
/** A Back's turn onto the card: 0.9 s for one card, rising smoothly to 1.6 s for half a lap. */
const TURN_SEC: readonly [number, number] = [0.9, 1.6];
/** A cancel's glide onto the card, once its natural brake is nearly still: 0.8 s for one card, rising to the Back's
 * 1.6 s for half a lap. Capped at 1 s, a half-lap glide on a 70-card drum peaked at about 54 cards/s, faster than a
 * Spin, which read as a speed-up; at the Back's timing it peaks at about 34 cards/s, as a Back does. */
const GLIDE_SEC: readonly [number, number] = [0.8, 1.6];
/** Nearly still, in cards/s: a braking drum hands over to its glide at this speed, and a drum this slow just glides. */
const GLIDE_FROM_SPEED = 1;
/** The tick sounds (ticksDue): never two closer than this, scheduled this far ahead of the audio clock. */
const MIN_SECONDS_BETWEEN_TICKS = 0.022;
const TICK_LOOKAHEAD_SEC = 0.15;

const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** The shortest move, in cards, from `from` onto card `to` of `n`: at most half a lap either way. */
const shortest = (to: number, from: number, n: number): number => {
  const d = mod(to - from, n);
  return d > n / 2 ? d - n : d;
};
/** A move's length in seconds: `one` for a card or less, rising evenly to `half` for half a lap of `n` cards. */
const moveSec = (delta: number, n: number, [one, half]: readonly [number, number]): number =>
  one + (half - one) * (n / 2 > 1 ? Math.min(1, Math.max(0, (Math.abs(delta) - 1) / (n / 2 - 1))) : 0);

/** At rest exactly on its last card (the sampled motion ends a float's width off it). */
const pinned = (s: Solution): Solution => ({ ...s, traveled: Math.round(s.fromIndex + s.traveled) - s.fromIndex });

/**
 * One cubic glide from the drum's motion (`from`, `velocity`) onto card `target` of `cardCount`, the shortest way,
 * at rest on it after `range`'s time for its length. From rest the speed rises and falls once; it's continuous
 * throughout (hoverSpin's arrival, with no hover after it).
 */
export function glideOnto(cardCount: number, from: number, velocity: number, target: number, range: readonly [number, number]): Solution {
  const sec = moveSec(shortest(target, from, cardCount), cardCount, range);
  return pinned(hoverSpin({ cardCount, fromPosition: from, velocity, targetIndex: target, arriveSec: sec, durationSec: sec, sway: 0 }));
}

/** `first`'s samples before `at`, then all of `second` (which starts where `first` is at `at`), as one motion. */
export function chained(first: Solution, at: number, second: Solution): Solution {
  const offset = second.fromIndex - first.fromIndex;
  const length = at + second.positions.length;
  const positions = new Float32Array(length);
  const velocities = new Float32Array(length);
  positions.set(first.positions.subarray(0, at));
  velocities.set(first.velocities.subarray(0, at));
  second.positions.forEach((x, j) => (positions[at + j] = offset + x));
  velocities.set(second.velocities, at);
  const cut = at * first.dt;
  const ticks = [...first.ticks.filter((tick) => tick.t <= cut + 1e-9), ...second.ticks.map((tick) => ({ ...tick, t: cut + tick.t }))];
  const traveled = offset + second.traveled;
  return { ...first, positions, velocities, ticks, lockTime: cut + second.lockTime, durationSec: cut + second.durationSec, traveled,
    direction: Math.sign(traveled) || first.direction };
}

/**
 * A moving drum's return onto card `target` (null: no card comes back) of `cardCount`, from (`from`, `velocity`):
 * it brakes naturally, as a cancel always did (brakeRest's 1.2–2.5 s in its own direction, no target), and once it's
 * nearly still glides the short way onto the card (`range`'s time). A drum nearly still already just glides.
 */
export function returnOnto(cardCount: number, from: number, velocity: number, target: number | null, range: readonly [number, number]): Solution {
  if (target != null && Math.abs(velocity) <= GLIDE_FROM_SPEED) return glideOnto(cardCount, from, velocity, target, range);
  const rest = brakeRest(from, velocity);
  const brake = brakeSpin({ cardCount, fromPosition: from, velocity, restPosition: rest });
  if (target == null || mod(target - rest, cardCount) === 0) return pinned(brake); // it stops on the card
  const at = Math.max(0, brake.velocities.findIndex((v) => Math.abs(v) <= GLIDE_FROM_SPEED));
  const glide = glideOnto(cardCount, from + brake.positions[at]!, brake.velocities[at]!, target, range);
  return chained(brake, at, glide);
}

/** The motion a `DrumSolve` describes: the same call the engine made, so the same samples. */
export function solveMotion(call: DrumSolve): Solution {
  switch (call.solver) {
    case 'spin':
      // The physics from the public seed, or its fake-out as the engine drew it (drum-solver.ts spinMotion, F4, F61): the
      // phones' call too.
      return spinMotion({ cardCount: call.cardCount, fromIndex: call.fromIndex, targetIndex: call.targetIndex, durationSec: call.durationSec,
        isCalm: call.isCalm, minLaps: call.minLaps, seed: call.seed, fakeOut: call.fakeOut ?? null });
    case 'coast': {
      const random = drumRandom(call.seed);
      const stopIndex = Math.floor(random() * call.cardCount);
      const phase2 = random() * 2 * Math.PI;
      return coastSpin({ cardCount: call.cardCount, fromIndex: call.fromIndex, stopIndex, durationSec: call.durationSec, spinUpSec: call.spinUpSec,
        minLaps: call.minLaps, amp1: call.amp1, period1: call.period1, amp2: call.amp2, period2: call.period2, phase2 });
    }
    case 'hover':
      return hoverSpin({ cardCount: call.cardCount, fromPosition: call.fromPosition, velocity: call.velocity, targetIndex: call.targetIndex,
        arriveSec: call.arriveSec, durationSec: call.durationSec });
    case 'landingBrake':
      return landingBrake({ cardCount: call.cardCount, fromPosition: call.fromPosition, velocity: call.velocity, targetIndex: call.targetIndex, durationSec: call.durationSec });
    case 'return':
      return returnOnto(call.cardCount, call.from, call.velocity, call.target, GLIDE_SEC);
    case 'turn':
      return glideOnto(call.cardCount, call.from, call.velocity, call.target, TURN_SEC);
    case 'still':
      return glideSpin({ cardCount: call.cardCount, fromIndex: call.index, delta: 0, durationSec: FIXED_STEP });
  }
}

/**
 * The card that left the drum as a motion started (the last landing, `removeCard`; 29 Nov, F24, ANIMATIONS.md
 * `drum-depart`): the cards as they were with it, and its place among them. A page keeps drawing them so until the drum
 * has turned that place out of view (`departedView`): a Spin starts from the covers on screen.
 */
export interface DrumDeparture<C extends DrumMotionCard = DrumMotionCard> {
  cards: readonly C[];
  index: number;
}

/**
 * The drum as a page draws it with the drum at `position` (cards along today's order: the motion's) while `departure`
 * is in view: the cards before it left and the position along them; null once its place is out of view (more than
 * `reach` cards from the window, the page's look) and today's order is drawn as it is. `from` is where the motion started
 * along today's order (the card that was after the departed one). Turning away from the cards after it, the old order is
 * drawn as it was; turning towards them, it gains that one card over the first `reach − 1` cards of travel (a
 * smoothstep), so it meets today's order with no jump. A drum with every card in view (2 × reach + 1 or fewer) has none.
 */
export function departedView<T>(departure: { readonly cards: readonly T[]; readonly index: number }, from: number, position: number, reach: number): { cards: readonly T[]; position: number } | null {
  if (departure.cards.length <= 2 * reach + 1) return null;
  const travel = position - from;
  if (travel >= 0) {
    const ramp = reach - 1;
    if (travel >= ramp) return null;
    const u = travel / ramp;
    return { cards: departure.cards, position: departure.index + travel + u * u * (3 - 2 * u) };
  }
  if (-travel > reach) return null;
  return { cards: departure.cards, position: departure.index + travel };
}

/** `before` with exactly one card gone (`after`'s ids, in the same order), the one at `rest`: that departure, else null. */
function departureOf<C extends DrumMotionCard>(before: readonly C[], after: readonly number[], rest: number): DrumDeparture<C> | null {
  if (before.length !== after.length + 1) return null;
  const index = mod(Math.round(rest), before.length);
  return after.every((id, i) => before[i < index ? i : i + 1]!.id === id) ? { cards: before, index } : null;
}

/** The motion the drum is replaying, on the audible audio clock (context seconds). */
export interface DrumSpin {
  /** The solver call that made `solution`. */
  call: DrumSolve;
  solution: Solution;
  startCtx: number;
  landAt: number;
  /** The card selected when the motion stops, if any. */
  targetId: number | null;
  /** Border crossings, in replay seconds (tickTimes). */
  ticks: Tick[];
  /** The next tick to schedule as sound (ticksDue), and when the last one sounds. */
  audioTick: number;
  lastTickCtx: number;
  landed: boolean;
  /** Nobody is told when it stops (the page's `onLand`): a coast, a hover, a return with nothing selected. */
  quiet: boolean;
  kind: DrumMotionKind;
}

/** A Suspense's three songs in the drum's place (D683), on the motion's clock (context seconds). */
export interface Trio {
  songIds: DrumTrio['songIds'];
  openAt: number;
  jumps: readonly { to: number; at: number }[];
  /** Once released: the last look's end and the landing. */
  endAt: number | null;
  landAt: number | null;
}

/** A tick sound to schedule: at context time `when`, the drum turning at `speed` cards/s. */
export interface DueTick {
  when: number;
  speed: number;
}

/** What a card on the drum must have: its song id. The engine's cards carry their title and cover for the page. */
export interface DrumMotionCard {
  id: number;
}

export interface DrumMotionOptions {
  /** prefers-reduced-motion: a Spin is calm, a card that comes back is on its place at once. */
  reducedMotion: boolean;
}

export class DrumMotion<C extends DrumMotionCard = DrumMotionCard> {
  readonly reducedMotion: boolean;
  /** The cards, in the round's drum order (D237). A new list (never changed in place) on every change. */
  cards: readonly C[] = [];
  /** Counts the card lists, so a page knows when to draw the cards again. */
  cardsVersion = 0;
  /** Where the drum rests when no motion plays (cards along the drum). */
  restPosition = 0;
  spin: DrumSpin | null = null;
  /** The card the pointer has locked on, if any. */
  selectedId: number | null = null;
  /** The last Spin's direction (±1): a Back with no card to come back turns the other way. */
  lastDirection = 1;
  /** The last landing that left as the motion `spin` started (F24), while a page still draws it (`shown`). */
  departure: (DrumDeparture<C> & { spin: DrumSpin }) | null = null;
  /** The three songs that show in the drum's place, from a Suspense's opening until the next motion after it. */
  trio: Trio | null = null;
  /** The card `removeCard` took out, for the motion that starts next. */
  private leaving: DrumDeparture<C> | null = null;
  /** The snapshot motion `load` last took (its start and call), so the same one is never replayed. */
  private loaded: string | null = null;

  constructor({ reducedMotion }: DrumMotionOptions) {
    this.reducedMotion = reducedMotion;
  }

  setCards(cards: readonly C[], restIndex = 0): void {
    this.trio = null;
    this.departure = null;
    this.leaving = null;
    this.cards = [...cards];
    this.cardsVersion++;
    this.restPosition = restIndex;
  }

  indexOf(id: number): number {
    return this.cards.findIndex((card) => card.id === id);
  }

  get currentIndex(): number {
    const n = this.cards.length;
    return n ? mod(Math.round(this.restPosition), n) : 0;
  }

  // The drawn card leaves the drum as the next Spin starts; the drum keeps resting where it was, which
  // is now the card after it.
  removeCard(id: number): void {
    const index = this.indexOf(id);
    if (index < 0 || this.spin) return;
    const local = mod(Math.round(this.restPosition), this.cards.length);
    // The card under the window: the next motion starts from the covers on screen (`departure`).
    this.leaving = index === local ? { cards: this.cards, index } : null;
    this.cards = this.cards.filter((_, i) => i !== index);
    this.cardsVersion++;
    const m = this.cards.length;
    this.restPosition = m ? (index < local ? local - 1 : local) % m : 0;
    this.selectedId = null;
  }

  // Finish any brake or turn at once (a new Spin is about to start from where it would have stopped).
  settle(): void {
    if (!this.spin) return;
    this.restPosition = this.spin.solution.fromIndex + this.spin.solution.traveled;
    if (this.spin.targetId != null && !this.spin.landed) this.select(this.spin.targetId);
    this.spin = null;
  }

  // Where the drum is and how fast it turns right now (cards, cards/s), from the audible clock.
  motionAt(audible: number): { position: number; velocity: number } {
    const spin = this.spin;
    if (!spin) return { position: this.restPosition, velocity: 0 };
    const t = audible - spin.startCtx;
    return { position: positionAt(spin.solution, t), velocity: velocityAt(spin.solution, t) };
  }

  /**
   * What a page draws with the drum at `position` (the motion's, `motionAt`): today's cards, or, while the last landing
   * that left as the motion started is still in view (`departedView`, `reach` the page's cards each side of the window),
   * the cards as they were and the position along them, with that card (`leaving`). Once it is out of view the departure
   * ends, for every later frame.
   */
  shown(position: number, reach: number): { cards: readonly C[]; position: number; leaving: C | null } {
    const departure = this.departure;
    if (departure && departure.spin === this.spin) {
      const view = departedView(departure, departure.spin.solution.fromIndex, position, reach);
      if (view) return { ...view, leaving: departure.cards[departure.index] ?? null };
    }
    this.departure = null;
    return { cards: this.cards, position, leaving: null };
  }

  /** The motion just started takes the card `removeCard` took out as its departure. */
  private depart(): void {
    this.departure = this.leaving && this.spin ? { ...this.leaving, spin: this.spin } : null;
    this.leaving = null;
  }

  // A cancelled Spin or Suspense (Back, Hold, a backed-out Suspense). `cards` is the engine's order with `targetId`
  // (the last counted song, off the drum since the Spin started) back at its own place in the round's drum order
  // (D237), as the phones have it. The drum brakes naturally, as a cancel always did, then glides the short way onto
  // the card (drum-back, D249). Without a target it just brakes where it would stop.
  cancelSpin({ audible, cards, targetId = null, select = false }: { audible: number; cards: readonly C[]; targetId?: number | null; select?: boolean }): void {
    this.returnCard({ audible, cards, targetId, select, kind: 'brake' });
  }

  // Back: the landing before the undone one (`targetId`) comes back at its own place in `cards`, the engine's order
  // (the round's drum order, D237), and the drum turns the shortest way onto it, at most half a lap (drum-back, D249).
  // Usually it's the neighbouring card. A drum still moving brakes naturally first. Without a target (a Back to before
  // the first landing) it turns back one card, opposite to its last Spin, as it always did.
  turnBack({ audible, cards, targetId = null, select = false }: { audible: number; cards: readonly C[]; targetId?: number | null; select?: boolean }): void {
    this.returnCard({ audible, cards, targetId, select, kind: 'turn' });
  }

  private returnCard({ audible, cards, targetId, select, kind }: { audible: number; cards: readonly C[]; targetId: number | null; select: boolean; kind: 'brake' | 'turn' }): void {
    const { position, velocity } = this.motionAt(audible);
    this.spin = null;
    this.trio = null;
    if (!this.cards.length) {
      // An empty drum (its one card off for the Spin): nothing to move, the cards come back on the card.
      this.setCards(cards, Math.max(0, cards.findIndex((card) => card.id === targetId)));
      return this.restOnCard(audible, targetId, select, kind);
    }
    const from = this.reorder(cards, position);
    const m = this.cards.length;
    if (!m) return;
    const found = targetId == null ? -1 : this.indexOf(targetId);
    const target = found < 0 ? null : found;
    if (target != null && this.reducedMotion) {
      this.restPosition = target;
      return this.restOnCard(audible, targetId, select, kind);
    }
    // A Back from rest turns (TURN_SEC); a cancel, or a Back while the drum still moves, brakes and glides (GLIDE_SEC).
    const call: DrumSolve = kind === 'brake' || Math.abs(velocity) > GLIDE_FROM_SPEED
      ? { solver: 'return', cardCount: m, from, velocity, target }
      : { solver: 'turn', cardCount: m, from, velocity, target: target ?? mod(Math.round(from) - this.lastDirection, m) };
    this.play(call, audible, target == null || !select ? null : targetId, kind);
  }

  // Reduced motion (or nothing to turn): the drum is on the card at once, landing there on the next frame.
  private restOnCard(audible: number, targetId: number | null, select: boolean, kind: DrumMotionKind): void {
    const index = targetId == null ? -1 : this.indexOf(targetId);
    if (index < 0) return void (this.selectedId = null);
    this.play({ solver: 'still', cardCount: this.cards.length, index }, audible, select ? targetId : null, kind);
  }

  // Replay `call`'s motion from `audible`; `targetId` is selected (and the page told) when it stops.
  private play(call: DrumSolve, audible: number, targetId: number | null, kind: DrumMotionKind): void {
    this.selectedId = null;
    const solution = solveMotion(call);
    this.spin = this.motion(call, solution, audible, audible + solution.durationSec, targetId, kind, targetId == null);
  }

  private motion(call: DrumSolve, solution: Solution, startCtx: number, landAt: number, targetId: number | null, kind: DrumMotionKind, quiet: boolean): DrumSpin {
    return { call, solution, startCtx, landAt, targetId, ticks: tickTimes(solution), audioTick: 0, lastTickCtx: -1, landed: false, quiet, kind };
  }

  // The engine's order for the cards (`cards`), keeping the card under the pointer there: returns the pointer's
  // position among the new cards (the same card, the same fraction off it).
  private reorder(cards: readonly C[], position: number): number {
    const n = this.cards.length;
    const local = position - Math.floor(position / n) * n;
    const near = Math.round(local) % n;
    const id = this.cards[near]?.id;
    this.departure = null;
    this.leaving = null;
    this.cards = [...cards];
    this.cardsVersion++;
    const index = id == null ? -1 : this.indexOf(id);
    return (index < 0 ? Math.min(near, Math.max(0, cards.length - 1)) : index) + (local - Math.round(local));
  }

  private select(id: number): void {
    if (this.indexOf(id) >= 0) this.selectedId = id;
  }

  /**
   * A Spin onto `targetId`: from the card the drum rests on, landing at `landAt` after `durationSec`, solved from the
   * public `seed` (D237) with the engine's `fakeOut` (F61), so a phone replays this very Spin. Returns the solution (the
   * debug HUD shows how it solved).
   */
  startSpin({ targetId, startCtx, landAt, durationSec, minLaps, seed, fakeOut = null }: {
    targetId: number; startCtx: number; landAt: number; durationSec: number; minLaps: number; seed: number; fakeOut?: FakeOutSide | null;
  }): Solution {
    const cardCount = this.cards.length;
    const call: DrumSolve = { solver: 'spin', cardCount, fromIndex: this.currentIndex, targetIndex: this.indexOf(targetId), durationSec,
      isCalm: this.reducedMotion, minLaps: cardCount < 3 ? 0 : minLaps, seed, fakeOut };
    const solution = solveMotion(call);
    this.selectedId = null;
    this.lastDirection = solution.direction || 1;
    this.trio = null;
    this.spin = this.motion(call, solution, startCtx, landAt, targetId, 'spin', false);
    this.depart();
    return solution;
  }

  // Suspense: the drum coasts with slow ticks and near-stops, for as long as it may be held open. Where it waits is a
  // card drawn from `seed` (the engine draws it securely), unrelated to the target, so it gives nothing away.
  coast({ startCtx, durationSec, spinUpSec, amp1, period1, amp2, period2, seed }: {
    startCtx: number; durationSec: number; spinUpSec: number; amp1: number; period1: number; amp2: number; period2: number; seed: number;
  }): void {
    const n = this.cards.length;
    if (!n) return;
    this.selectedId = null;
    this.trio = null;
    this.lastDirection = 1;
    const call: DrumSolve = { solver: 'coast', cardCount: n, fromIndex: this.currentIndex, durationSec, spinUpSec, minLaps: n < 3 ? 0 : 1,
      amp1: Math.min(amp1, n / 3), period1, amp2: Math.min(amp2, n / 6), period2, seed };
    this.spin = this.motion(call, solveMotion(call), startCtx, startCtx + durationSec, null, 'coast', true);
    this.depart();
  }

  // Over a Suspense's loop: from wherever it is, swing to `targetId` (a pending song being teased) by `arriveAt`,
  // the shortest way, and hover around it until `until`. The release's brakeTo takes over from there.
  hoverTo({ audible, targetId, arriveAt, until }: { audible: number; targetId: number; arriveAt: number; until: number }): void {
    const n = this.cards.length;
    const targetIndex = this.indexOf(targetId);
    if (!n || targetIndex < 0) return;
    const { position, velocity } = this.motionAt(audible);
    const fromPosition = position - Math.floor(position / n) * n;
    const call: DrumSolve = { solver: 'hover', cardCount: n, fromPosition, velocity, targetIndex, arriveSec: Math.max(0.4, arriveAt - audible), durationSec: Math.max(1, until - audible) };
    this.selectedId = null;
    this.spin = this.motion(call, solveMotion(call), audible, until, null, 'coast', true);
  }

  // A released Suspense: from the coast, brake onto `targetId` exactly at `landAt` (the landing).
  brakeTo({ audible, targetId, landAt }: { audible: number; targetId: number; landAt: number }): void {
    const n = this.cards.length;
    const targetIndex = this.indexOf(targetId);
    if (!n || targetIndex < 0) return;
    const { position, velocity } = this.motionAt(audible);
    const fromPosition = position - Math.floor(position / n) * n;
    const call: DrumSolve = { solver: 'landingBrake', cardCount: n, fromPosition, velocity, targetIndex, durationSec: landAt - audible };
    this.spin = this.motion(call, solveMotion(call), audible, landAt, targetId, 'spin', false);
  }

  // Panic: freeze where it is.
  freeze(audible: number): void {
    if (this.spin) this.restPosition = positionAt(this.spin.solution, audible - this.spin.startCtx);
    this.restPosition = Math.round(this.restPosition);
    this.spin = null;
    this.trio = null;
  }

  /**
   * The drum as a `drum` snapshot says (D348): a page that only draws it (the projector page) keeps its copy this way.
   * The cards come from `cardOf` (a new list only when the ids change), the motion is solved again from its call
   * (solveMotion: the engine's very samples) and replayed on this clock, `toClock` turning the snapshot's sound-out
   * epoch ms into it. A snapshot of the motion already playing (the same call from the same start: a reconnection's)
   * keeps it as it is, so a landing is never replayed.
   */
  load(snapshot: Pick<DrumSnapshot, 'cards' | 'rest' | 'selectedId' | 'motion' | 'trio'>, cardOf: (id: number) => C, toClock: (epochMs: number) => number): void {
    const ids = snapshot.cards;
    let leaving: DrumDeparture<C> | null = null;
    if (ids.length !== this.cards.length || ids.some((id, i) => this.cards[i]!.id !== id)) {
      // The last landing taken out as a motion starts (a Spin's or a Suspense's snapshot): the card under the window,
      // where the drum rests or the motion playing comes to rest. It stays drawn until it turns out of view (F24).
      const rest = this.spin ? this.spin.solution.fromIndex + this.spin.solution.traveled : this.restPosition;
      leaving = departureOf(this.cards, ids, rest);
      this.setCards(ids.map(cardOf), snapshot.rest);
    }
    const m = snapshot.motion;
    const key = m && `${m.startMs}:${JSON.stringify(m.solve)}`;
    if (key && key === this.loaded) return; // already playing, or played to its end here
    this.loaded = key;
    this.restPosition = snapshot.rest;
    this.selectedId = snapshot.selectedId;
    this.spin = m && this.motion(m.solve, solveMotion(m.solve), toClock(m.startMs), toClock(m.landMs), m.targetId, m.kind, m.targetId == null);
    const t = snapshot.trio;
    this.trio = t ? {
      songIds: t.songIds, openAt: toClock(t.openMs), jumps: t.jumps.map((j) => ({ to: j.to, at: toClock(j.atMs) })),
      endAt: t.endMs === null ? null : toClock(t.endMs), landAt: t.landMs === null ? null : toClock(t.landMs),
    } : null;
    this.leaving = m && (m.kind === 'spin' || m.kind === 'coast') ? leaving : null;
    this.depart();
  }

  /** The tick sounds due by `now` + the look-ahead (the engine's 25 ms loop schedules them on the audio clock). */
  ticksDue(now: number): DueTick[] {
    const spin = this.spin;
    const due: DueTick[] = [];
    // Under a Trio the drum turns unseen: the window's jumps have their own peg.
    if (!spin || this.trio) return due;
    const horizon = now + TICK_LOOKAHEAD_SEC;
    while (spin.audioTick < spin.ticks.length) {
      const tick = spin.ticks[spin.audioTick]!;
      const when = spin.startCtx + tick.t;
      if (when > horizon) break;
      spin.audioTick++;
      if (when < now - 0.01 || when - spin.lastTickCtx < MIN_SECONDS_BETWEEN_TICKS) continue;
      spin.lastTickCtx = when;
      due.push({ when, speed: tick.speed });
    }
    return due;
  }

  /**
   * The motion at `audible` (the page's frame): once it reaches its landing it lands (its card selected), and once its
   * samples are over the drum rests where it ended. Returns the motion that landed now, if one did.
   */
  advance(audible: number): DrumSpin | null {
    const spin = this.spin;
    if (!spin) return null;
    let landed: DrumSpin | null = null;
    if (!spin.landed && audible >= spin.landAt) {
      spin.landed = true;
      if (spin.targetId != null) this.select(spin.targetId);
      landed = spin;
    }
    const t = audible - spin.startCtx;
    if (spin.landed && t > spin.solution.positions.length * spin.solution.dt * spin.solution.scale) {
      this.restPosition = spin.solution.fromIndex + spin.solution.traveled;
      this.spin = null;
    }
    return landed;
  }
}
