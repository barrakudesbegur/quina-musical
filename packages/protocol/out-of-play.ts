// Out of play (F73): no round is in play at the doors, in a Break, at a round's intro before its Shuffle (F56's way
// back to the Break included) and after the night. A round is in play from its Shuffle until the Game leaves its
// Celebration. Out of play the Game knows two rounds: the round before (the last one played, the state's and the
// journal's `round`, whose Winners stay with the Game) and the round after (the intro's round, else the plan's next),
// which is what a Break is about: its name, card type, side, card price, countdown and the cards sold for it.
//
// Nothing of it is journaled: it is a pure reading of the scene, the intro, the round and the plan, so every journal
// already written means what it did. The engine sends it as `ShowState.outOfPlay`; `outOfPlayOf` reads it, and works it
// out for an engine that sends none. The screens ask two questions, and these helpers keep them apart: which round to
// name (`roundOnScreen`) and whether one is in play (`roundInPlay`). `state.round` answers neither: it is the last
// round started.
import { DEFAULT_SIDE, defaultCardType, type RoundKind } from './vocabulary.ts';
import { roundCardType, roundSide, type GamePlan, type RoundPlan, type SchedulePlan } from './plan.ts';
import type { ShowState } from './events.ts';

/** What the helpers read of a plan: its rounds (the Game plan's, or the public one's). */
export type PlannedRounds = { readonly rounds: readonly { number: number; kind: RoundKind; cardType?: string; side?: number }[] };

/** What the helpers read of a state (the engine's snapshot, or a stored one). */
export type OutOfPlayFields = Pick<ShowState, 'outOfPlay' | 'scene' | 'intro' | 'interval' | 'round' | 'queue'>;

/** A round named by what it plays (no Queue). */
export interface RoundRef {
  number: number;
  kind: RoundKind;
  cardType: string;
  side: number;
}

/** No round is in play (F73): at the doors, in a Break, at a round's intro before its Shuffle, after the night. */
export interface OutOfPlay {
  /** The round before: the last one played (= `state.round.number`). Null at the doors and at round 1's intro (also when
   * an older engine drew round 1's Queue at boot: its round is then the introduced round itself). */
  previous: number | null;
  /** The round after: the intro's round; else the plan's round `previous + 1` (round 1 at the doors); null after the
   * night (ended early too: no round comes once it is over) and past the plan's last round. Without a plan:
   * `previous + 1`, a normal round on its default card type, side 1. */
  next: RoundRef | null;
}

/** Round `number` as the plan has it (comingRound's rule for the round after); null when the plan lacks it. Without a
 * plan, a normal round on its default card type, side 1. */
export function comingRound(plan: PlannedRounds | null | undefined, number: number): RoundRef | null {
  if (!plan) return { number, kind: 'normal', cardType: defaultCardType('normal'), side: DEFAULT_SIDE };
  const planned = plan.rounds.find((r) => r.number === number);
  return planned ? { number, kind: planned.kind, cardType: roundCardType(planned), side: roundSide(planned) } : null;
}

/** A Break's countdown guide without a Game plan, in seconds (about 2.5 min): the engine's SCHEDULE.intervalSec. */
export const BREAK_GUIDE_SEC = 150;

/**
 * How long the Break after round `n` lasts, in seconds: a Throw planned there sets its length (the throw is inside it),
 * else the plan's Interval, else `fallbackSec` (no plan). The engine's countdown guide and the cloud's rebuilt one.
 */
export function breakSecAfter(plan: Pick<GamePlan, 'schedule'> | null | undefined, n: number, fallbackSec: number): number {
  if (!plan) return fallbackSec;
  const planned = plan.schedule.throws?.find((b) => b.afterRound === n);
  return 60 * (planned ? planned.minutes : plan.schedule.intervalMinutes);
}

/**
 * When the night's last round should end (Admin's «Final previst», the night's target): the plan's start + its rounds ×
 * roundMinutes + the Breaks between them (each one's breakSecAfter: a planned Throw's minutes in place of the Interval;
 * a Throw after the last round wouldn't count, and the plan doesn't allow one). Null without a planned start or rounds.
 */
export function plannedEndMs(plan: { rounds: readonly Pick<RoundPlan, 'number'>[]; schedule: SchedulePlan }): number | null {
  const { startAtMs, roundMinutes } = plan.schedule;
  if (startAtMs == null || !plan.rounds.length) return null;
  const breaksSec = plan.rounds.slice(0, -1).reduce((sum, r) => sum + breakSecAfter(plan, r.number, 0), 0);
  return startAtMs + plan.rounds.length * roundMinutes * 60_000 + breaksSec * 1000;
}

/**
 * Out of play as the state says (F73): `state.outOfPlay` when the engine sends it (null: a round is in play). An engine
 * from before it sends none: then it is worked out from the scene, the intro and the Break's `nextRound`, with the plan
 * for the round after's kind, card type and side. That branch goes once every laptop runs an engine that sends it.
 */
export function outOfPlayOf(state: OutOfPlayFields, plan?: PlannedRounds | null): OutOfPlay | null {
  if (state.outOfPlay !== undefined) return state.outOfPlay;
  // An older engine: a round was started once its Queue exists (none before the night's first Shuffle).
  const started = state.queue.length > 0 ? state.round.number : null;
  switch (state.scene) {
    case 'play':
    case 'check':
    case 'celebration':
      return null;
    case 'roundStart': {
      const intro = state.intro;
      if (!intro) return null; // its Shuffle: in play
      const next: RoundRef = { number: intro.round, kind: intro.kind, cardType: intro.cardType ?? defaultCardType(intro.kind), side: intro.side ?? DEFAULT_SIDE };
      return { previous: started === intro.round ? null : started, next };
    }
    case 'interval':
      return { previous: state.round.number, next: comingRound(plan, state.interval?.nextRound ?? state.round.number + 1) };
    case 'before':
      return { previous: null, next: comingRound(plan, 1) };
    case 'after':
      return { previous: started, next: null };
  }
}

/** A round is in play (F73): from its Shuffle until the Game leaves its Celebration. */
export function roundInPlay(state: OutOfPlayFields, plan?: PlannedRounds | null): boolean {
  return outOfPlayOf(state, plan) === null;
}

/**
 * The round the screens name: none at the doors, at the night's Welcome or after the night («Quina Musical», D365); at a
 * round's intro that round; in a Break the round after (F51, F67); in play (its Shuffle, its songs, a Check, a Celebration) the round in
 * play, `state.round`.
 */
export function roundOnScreen(state: OutOfPlayFields, plan?: PlannedRounds | null): Pick<RoundRef, 'number' | 'kind'> | null {
  const out = outOfPlayOf(state, plan);
  if (!out) return { number: state.round.number, kind: state.round.kind };
  if (state.scene === 'before' || state.scene === 'after' || state.intro?.welcome || !out.next) return null;
  return { number: out.next.number, kind: out.next.kind };
}
