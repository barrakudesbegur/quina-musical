// The default action: "go ahead" in the current context (docs/show-ui-and-platform-decisions.md › the Wii
// remote follows the screen's default action). The console draws that control as the primary one, and the
// Wii's A sends exactly it, resolved at the moment of the press; a press just after it changed to another step is
// ignored (DefaultSettle: one press is one step). Pure.
//   - the claim pad, while it's open: «Comprovar» its numbers (nothing while it has none);
//   - the finalists' pad, while it's open: «Començar final» (or «Afegir a la final») once it can send (D184);
//   - a pad open on another console (Q34: the remote on the Mac app, the pad on the tablet): that pad's big button,
//     pressed there (`padPress`) once it can send. No control on this screen is the default then (none wears A), and
//     the → key and the clicker send nothing (ConsoleModel.keyDefaultAction): only the remote's A presses another
//     console's pad;
//   - the technical pause (Pausa): end it (the resume button);
//   - a Check (D107): the big button. «Destapa» reveals the next song (`checkNext` with the step it expects, so a
//     press that comes twice reveals once), then the cue («Celebrem!», «Vàlid · següent» or «Fallada»), or the shared
//     Celebration's press (`celebrationNext`); while «Seguides» reveals in a row, a press stops it. Nothing under
//     review (D135: the review's choices are the tablet's only) or between two cards;
//   - play: Següent;
//   - the Welcome (the night's first intro's first step): on to round 1's prizes (`roundIntro` again), the cluster's big
//     button;
//   - round start: Barreja once the round is introduced (the cluster's big button, in Següent's place: the user's F2),
//     nothing while the Shuffle runs, then Següent;
//   - the Desgraciat round with one card left standing: "Comprovar #57" (`claim` for the last card standing,
//     ANIMATIONS.md › standing-last); the engine's auto-advance stops there;
//   - the Desgraciat's finale: Següent while it goes on (D187: A never opens it), then «Celebrem!» (`finaleCue`) once
//     one finalist is left, with no public Check (D166, D169);
//   - a Line's Celebration: Següent (back to the round); a Bingo's or the last card standing's: the Interval («Passa al
//     descans», the cluster's big button in Següent's place: F22), except
//     after the night's last round, where nothing: its big button is «Acabar la nit», a long press on the tablet only
//     (D364), so neither a tap nor a hold of A ends the night;
//   - the Interval: start the round after it (F73: the protocol's roundOnScreen, the round the header names);
//   - before the night and after it: nothing. The doors' «Començar la nit» is a tap only, on purpose (D304): an A pressed
//     while testing the remote mustn't start the show.
import { roundOnScreen, type CommandFields, type ShowState } from '@quina/protocol';
import type { AnyCommandArgs, AnyCommandName, FlowFields, ShowScene } from '../../../packages/ui/flow.ts';
import type { GamePlan } from '../../../packages/ui/plan.ts';
import { checkPress } from './check.ts';
import { shuffleCountdown } from './countdown.ts';
import { roundIntroArgs } from './show-data.ts';
import { standingSummary } from './standing.ts';

/** The console control that does it (each carries `data-default` when it's the one). */
export type DefaultControl = 'next' | 'check' | 'claimPad' | 'finalePad' | 'padElsewhere' | 'finaleCue' | 'shuffle' | 'interval' | 'roundIntro' | 'toPrizes' | 'endPause' | 'claimLast';

export type DefaultCommand =
  | { cmd: 'next' }
  | { cmd: 'checkNext'; args: CommandFields['checkNext'] }
  | { cmd: 'checkAuto'; args: CommandFields['checkAuto'] }
  | { cmd: 'newRound' }
  | { cmd: 'interval' }
  | { cmd: 'roundIntro'; args: CommandFields['roundIntro'] }
  | { cmd: 'pause'; args: CommandFields['pause'] }
  | { cmd: 'claim'; args: CommandFields['claim'] }
  | { cmd: 'finale'; args: CommandFields['finale'] }
  | { cmd: 'padPress' }
  | { cmd: 'finaleCue' };

export interface DefaultAction {
  control: DefaultControl;
  command: DefaultCommand;
  /** The control is enabled now. A disabled default stays highlighted, but sends nothing. */
  enabled: boolean;
}

export interface DefaultActionInput {
  state: ShowState | null;
  flow: FlowFields;
  nowMs: number;
  plan: GamePlan | null;
  /** Next as the default action is enabled (logic/scene.ts controlsModel's `next.byDefault`: not during a Spin, a
   *  Suspens or Aguanta; the screen's Següent takes a press during Aguanta, F41, the remote's A doesn't). */
  nextEnabled: boolean;
  /** Whether a command would be accepted now (ConsoleModel.can). */
  can: (cmd: AnyCommandName) => boolean;
  /** The claim pad is open, with the claim its «Comprovar» would send (null: nothing to claim yet). */
  pad?: { claim: CommandFields['claim'] | null } | null;
  /** The finalists' pad is open, with what its big button would send (null: not yet). */
  finalePad?: { command: CommandFields['finale'] | null } | null;
  /** A pad open on another console (the state's `padOpen`, pad-open.ts padElsewhere), whose big button the Wii remote's A
   *  presses there (Q34). `ready`: its big button can send now. */
  padElsewhere?: { ready: boolean } | null;
}

const next = (input: DefaultActionInput): DefaultAction => ({ control: 'next', command: { cmd: 'next' }, enabled: input.nextEnabled });

export function defaultAction(input: DefaultActionInput): DefaultAction | null {
  const { state, flow, nowMs, plan, can, pad, finalePad, padElsewhere } = input;
  if (!state) return null;
  // The pad covers the screen: A claims its numbers, never what's underneath (a Check's next reveal).
  if (pad) return pad.claim ? { control: 'claimPad', command: { cmd: 'claim', args: pad.claim }, enabled: can('claim') } : null;
  if (finalePad) return finalePad.command ? { control: 'finalePad', command: { cmd: 'finale', args: finalePad.command }, enabled: can('finale') } : null;
  // The remote with a pad open on another console (Q34): A is that pad's big button, as on the pad's own console.
  if (padElsewhere) return { control: 'padElsewhere', command: { cmd: 'padPress' }, enabled: padElsewhere.ready && can('padPress') };
  if (flow.pause) return { control: 'endPause', command: { cmd: 'pause', args: { on: false } }, enabled: can('pause') };

  switch (flow.scene) {
    case 'check': {
      const press = checkPress(flow);
      return press ? { control: 'check', command: press, enabled: can(press.cmd) } : null;
    }
    case 'play': {
      // The finale has its winner: the cue starts the fanfare and the Celebration (Next is refused until then).
      if (state.finale) return state.finale.winner && !state.finale.cued ? { control: 'finaleCue', command: { cmd: 'finaleCue' }, enabled: can('finaleCue') } : next(input);
      // The Desgraciat's end: the last card standing (a landing never takes out everyone left, D180).
      const last = lastStanding(state);
      if (last !== null) return { control: 'claimLast', command: { cmd: 'claim', args: { cardId: last, kind: 'standing' } }, enabled: can('claim') };
      return next(input);
    }
    case 'roundStart':
      if (flow.intro?.welcome) return { control: 'toPrizes', command: { cmd: 'roundIntro', args: roundIntroArgs(plan, flow.intro.round) }, enabled: can('roundIntro') };
      if (flow.intro !== null) return { control: 'shuffle', command: { cmd: 'newRound' }, enabled: can('newRound') };
      if (shuffleCountdown(flow.shuffle, nowMs)) return null;
      return next(input);
    case 'celebration':
      if (flow.celebration?.kind === 'line') return next(input);
      // The night's last round has no Interval after it (whats-left 1.2): «Acabar la nit», on the tablet only (D364).
      if (state.lastRound) return null;
      if (flow.celebration?.kind === 'bingo' || flow.celebration?.kind === 'standing') return { control: 'interval', command: { cmd: 'interval' }, enabled: can('interval') };
      return null;
    case 'interval': {
      const after = roundOnScreen(state, plan);
      if (!after) return null;
      return { control: 'roundIntro', command: { cmd: 'roundIntro', args: roundIntroArgs(plan, after.number) }, enabled: can('roundIntro') };
    }
    case 'before':
    case 'after':
      return null;
  }
}

/** What the → key and the clicker send (keys.ts): the default action this screen draws, never another console's pad (Q34:
 *  only the remote's A presses it there). */
export const keyDefault = (action: DefaultAction | null): DefaultAction | null => (action?.control === 'padElsewhere' ? null : action);

/** The step a press of the default action takes: its control and the command it sends (not the command's fields: each
 *  «Destapa» reveals the next song, the same step). Null: nothing to press. The doors are a step of their own though A does
 *  nothing there: «Començar la nit» is in the big place, and «Premis» takes it. A second tap that skipped the Welcome would
 *  unlock round 1's prizes on the phones, for good. */
export const defaultStep = (action: DefaultAction | null, scene: ShowScene | null = null): string | null =>
  action ? `${action.control}:${action.command.cmd}` : scene === 'before' ? 'doors' : null;

/**
 * One press is one step (the combined verify of 4 Dec: «Passa al descans» pressed 207 ms after the Bingo's Celebration
 * passed to the Break by itself landed on «Introducció», which had just taken its place, and round 3's intro started
 * instead of the Break). When the default action changes from one step to another (`defaultStep`: «Passa al descans» to
 * «Introducció», Següent to «Destapa» as a claim starts a Check, «Destapant…»'s stop to the cue), a press within
 * `settleMs` of the change is ignored, wherever it comes from: the big button, the → key and the clicker, the Wii
 * remote's A, the Mac's ⏭. A change from nothing to press starts no wait (the Shuffle's countdown ending into Següent,
 * the pad's first number): a press there meant nothing else. The hosts note each step as a snapshot changes it (`see`),
 * so the wait runs from when the change reached them. Not reactive.
 */
export class DefaultSettle {
  private readonly settleMs: number;
  private step: string | null = null;
  private changedMs = Number.NEGATIVE_INFINITY;

  constructor(settleMs: number) {
    this.settleMs = settleMs;
  }

  /** When the default action last changed from one step to another (−∞: never). */
  get changedAtMs(): number {
    return this.changedMs;
  }

  /** The default action's step (`defaultStep`) as it stands at `nowMs`. */
  see(step: string | null, nowMs: number): void {
    if (step === this.step) return;
    if (this.step !== null) this.changedMs = nowMs;
    this.step = step;
  }

  /** Whether a press of the default action, whose step is `step`, goes through at `nowMs`. */
  settled(step: string | null, nowMs: number): boolean {
    this.see(step, nowMs);
    return nowMs - this.changedMs >= this.settleMs;
  }
}

/** The Desgraciat round's last card standing, when exactly one is left (its number, from the private `standing`). */
function lastStanding(state: ShowState): number | null {
  if (state.round.kind !== 'desgraciat') return null;
  return standingSummary(state.standing, state.cards.validCount)?.last ?? null;
}

/** How a command leaves the console (ConsoleModel.act). */
export type Act = <C extends AnyCommandName>(cmd: C, ...args: AnyCommandArgs<C>) => string | null;

/** Send a default action's command, exactly as its console control does. Null when there is nothing to send. */
export function sendDefault(act: Act, action: DefaultAction | null): string | null {
  if (!action?.enabled) return null;
  const c = action.command;
  switch (c.cmd) {
    case 'next':
      return act('next');
    case 'newRound':
      return act('newRound');
    case 'interval':
      return act('interval');
    case 'checkNext':
      return act('checkNext', c.args);
    case 'checkAuto':
      return act('checkAuto', c.args);
    case 'roundIntro':
      return act('roundIntro', c.args);
    case 'pause':
      return act('pause', c.args);
    case 'claim':
      return act('claim', c.args);
    case 'finale':
      return act('finale', c.args);
    case 'padPress':
      return act('padPress');
    case 'finaleCue':
      return act('finaleCue');
  }
}
