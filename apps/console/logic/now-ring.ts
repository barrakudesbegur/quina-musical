// The ring next to "Ara sona" (the Consola-Anell board): what the show is doing about the next song, at a
// glance. It counts down to the next auto-advance, spins with a transition (the seconds to the landing in its centre,
// the user's F17), shows the coming Spin's length at its bottom-right while a song plays («+7 s»), counts a Suspense down to its
// auto-release, says "press Següent" when nothing will advance by itself, and shows why the show is waiting
// (Parlem, Aguanta, a Check, a failed Check, a technical pause). A badge on its corner names the mode (auto,
// auto off, the Desgraciat's end, Parlem, Aguanta, held), and a chip under the song says the state in words.
// Pure: the snapshot, its show-flow fields and the clock come in as arguments.
import type { ShowState } from '@quina/protocol';
import type { FlowFields } from '../../../packages/ui/flow.ts';
import { autoAdvanceCountdown, autoAdvanceStatus, autoModeOn, landingCountdown, suspenseCountdown, type Countdown } from './countdown.ts';
import { activeHoldMode } from './hold-modes.ts';
import { secondsLeft } from '../../../packages/rules/time.ts';

export const RING_STATES = [
  'auto',
  'autoLast',
  'spinning',
  'suspense',
  'manual',
  'lastStanding',
  'finaleWinner',
  'talk',
  'stay',
  'checking',
  'checkFailed',
  'paused',
  'waiting',
] as const;
/**
 * - auto: counting down to the next auto-advance; autoLast: its last seconds;
 * - spinning: a transition runs, the next song lands at `landAtMs`: its seconds in the ring's centre (F17);
 * - suspense: a Suspense is open, counting down to its auto-release;
 * - manual: auto-advance is off, so a presenter must press Següent (the final Phase no longer turns it off, D387);
 * - lastStanding: a Desgraciat round with one card left standing. Auto-advance never takes it out, and the
 *   presenters' next step is to check that card (the Dempeus tab's "Comprovar #N", the default action), not Següent;
 * - finaleWinner: the Desgraciat's finale has its winner (D180): no more songs land until the presenters' «Celebrem!»;
 * - talk (Parlem: ducked) and stay (Aguanta: full volume): a Hold;
 * - checking: a Claim is being checked; checkFailed: the last Check found no valid card, error music until Resume;
 * - paused: the technical pause;
 * - waiting: auto-advance applies but isn't scheduled yet (before the first song, the Celebration…).
 */
export type RingState = (typeof RING_STATES)[number];

/** The badge on the ring's corner: the auto-advance mode, or the kind of wait (`final`: the Desgraciat's end, where
 *  nothing lands by itself: its last card standing, the finale's winner). Null: no badge. */
export type RingBadge = 'auto' | 'autoOff' | 'final' | 'talk' | 'stay' | 'held' | null;

export interface RingView {
  state: RingState;
  /** What the ring empties to (auto, autoLast, spinning, suspense); null otherwise. */
  countdown: Countdown | null;
  badge: RingBadge;
  /** When the Hold or the pause started, for "des de fa 0:42"; null when not waiting. */
  sinceMs: number | null;
  /** Hold music (or the error music of a failed Check) plays instead of the song. */
  holdMusic: boolean;
  /** The card being checked (state checking), when known. */
  cardId: number | null;
  /** The coming Spin's length, in whole seconds, for the ring's bottom-right («+7 s», the user's F17): while a song
   *  plays in a round, the Queue has a next one and no Spin runs yet; null otherwise. When the Spin starts it becomes the
   *  countdown to the landing, in the centre. It is the Spin the engine has already planned (`comingSpin`: the plan its
   *  press then plays), from auto-advance's press, or from a press now (it changes as the song plays), rounded up as the
   *  countdown rounds its seconds, so the Spin's countdown starts from the same number. */
  spinSec: number | null;
}

/** The ring states that can show the coming Spin's length: a song playing that a Spin will take over (auto-advance's
 *  countdown, «press Següent», a Hold that Següent or its release ends). */
const SPIN_AHEAD: ReadonlySet<RingState> = new Set(['auto', 'autoLast', 'manual', 'waiting', 'talk', 'stay']);

/**
 * The coming Spin's length for the ring's corner (RingView.spinSec): from its press (auto-advance's, or now) to where the
 * engine's plan lands it (`comingSpin.lands`, the entry for that press). Null until the engine has planned it (the next
 * song still decoding): nothing rather than a guess (F17: the Pace's target was 11 s off a 4 s Spin).
 */
export function comingSpinSec(state: ShowState, ring: RingState, nowMs: number): number | null {
  if (state.scene !== 'play' || !state.current || state.holdMusic || !state.next || !SPIN_AHEAD.has(ring)) return null;
  const coming = state.comingSpin;
  if (!coming) return null;
  const pressMs = coming.pressAtMs ?? nowMs;
  const land = coming.lands.findLast((l) => l.fromMs <= pressMs) ?? coming.lands[0];
  return land ? Math.max(1, secondsLeft(land.landAtMs, pressMs) ?? 1) : null;
}

export interface RingInput {
  state: ShowState;
  flow: Pick<FlowFields, 'pause' | 'check' | 'claims' | 'celebration'>;
  nowMs: number;
  /** The last seconds of an auto-advance countdown, drawn in red (CONSOLE.ringLastSec). */
  lastSec: number;
}

/** The auto-advance mode's badge: on or off (D387: the same in the final Phase). */
export function modeBadge(state: Pick<ShowState, 'game'>): 'auto' | 'autoOff' {
  return autoModeOn(state) ? 'auto' : 'autoOff';
}

/** The ring's state, most pressing first: a pause, a Hold (by kind), a Suspense, a Spin, then auto-advance. */
export function nowRing(input: RingInput): RingView {
  const view = ringState(input);
  return { ...view, spinSec: comingSpinSec(input.state, view.state, input.nowMs) };
}

function ringState({ state, flow, nowMs, lastSec }: RingInput): Omit<RingView, 'spinSec'> {
  const base = { countdown: null, sinceMs: null, holdMusic: state.holdMusic, cardId: null };
  if (flow.pause) return { ...base, state: 'paused', badge: null, sinceMs: flow.pause.sinceMs, holdMusic: true };

  if (state.status === 'hold' && state.hold) {
    const sinceMs = state.hold.sinceMs;
    if (state.hold.reason === 'checkFailed') return { ...base, state: 'checkFailed', badge: 'held', sinceMs, holdMusic: true };
    // A Claim's Hold lasts through the Celebration too: only a Check in progress reads as checking.
    const checkingClaim = flow.claims.find((c) => c.status === 'checking') ?? null;
    if (flow.check || checkingClaim || (state.hold.reason === 'claim' && !flow.celebration)) {
      return { ...base, state: 'checking', badge: 'held', sinceMs, cardId: flow.check?.cardId ?? checkingClaim?.cardId ?? null };
    }
    const mode = activeHoldMode(state);
    // The show flow's own Hold (a round's intro, the Interval, the end, a Celebration without its Parlem) is no Parlem
    // (whats-left 2.3): the scene's music plays and the ring waits.
    if (mode === null) return { ...base, state: 'waiting', badge: null };
    return { ...base, state: mode, badge: mode, sinceMs, holdMusic: state.holdMusic || state.hold.holdMusic };
  }

  const badge = modeBadge(state);
  if (state.suspense) return { ...base, state: 'suspense', badge, countdown: suspenseCountdown(state, nowMs) };
  if (state.status === 'transition') return { ...base, state: 'spinning', badge, countdown: landingCountdown(state, nowMs) };

  // The finale's winner waits for the cue, like the default action; while the finale is on, its finalists decide.
  if (state.finale?.winner && !state.finale.cued) return { ...base, state: 'finaleWinner', badge: 'final', cardId: state.finale.winner.cardId };
  // The Desgraciat's last card standing: the ring points at the Check, like the default action does, only while the
  // round is played (it goes with the round: not in its Celebration).
  if (state.scene === 'play' && state.round.kind === 'desgraciat' && !state.finale && state.standing?.count === 1) return { ...base, state: 'lastStanding', badge: 'final', cardId: state.standing.cardIds?.[0] ?? null };

  const why = autoAdvanceStatus(state);
  if (why === 'running') {
    const countdown = autoAdvanceCountdown(state, nowMs);
    const last = countdown !== null && !countdown.done && countdown.secondsLeft <= lastSec;
    return { ...base, state: last ? 'autoLast' : 'auto', badge, countdown };
  }
  if (why === 'off') return { ...base, state: 'manual', badge };
  return { ...base, state: 'waiting', badge };
}
