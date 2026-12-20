// Which controls the console offers right now. The engine is the authority: it checks every command against
// the scene rules in @quina/protocol and rejects the rest (`wrongScene`), and the console shows that as a
// toast. The console reads the same shared rules only to grey out what would be refused anyway. Pure.
import { BREAK_SETS, sceneAllows, type BreakSet, type MusicSet, type SceneContext, type ShowScene, type ShowState } from '@quina/protocol';
import type { AnyCommandName, FlowFields } from '../../../packages/ui/flow.ts';

/** The engine's scene rules, shared through @quina/protocol (protocol/scenes.ts), so the console can't drift. */
export { SCENE_RULES, sceneAllows, type SceneContext } from '@quina/protocol';

export function sceneContext(flow: FlowFields, state: ShowState | null = null): SceneContext {
  return {
    scene: flow.scene,
    celebrating: flow.scene === 'celebration' ? (flow.celebration?.kind ?? null) : null,
    introduced: flow.scene === 'roundStart' && flow.intro !== null,
    // That intro came out of a Break: Enrere goes back to it (F56).
    introAfterBreak: flow.intro?.afterBreak === true,
    introAfterDoors: flow.intro?.afterDoors === true,
    paused: flow.pause !== null,
    ...(state?.soundTest ? { soundTest: true } : {}),
    // The Interval playlist is playing: exactly the engine's own test for `intervalSkip`.
    ...(state && 'intervalMusic' in state ? { intervalMusic: state.intervalMusic != null } : {}),
    // The night's last round is in play: the corn-seed storm's button shows (D155).
    ...(state ? { lastRound: state.lastRound === true } : {}),
  };
}

export interface ControlsInput {
  state: ShowState | null;
  flow: FlowFields;
  /** The relay is connected and the show page is on it. */
  online: boolean;
}

/** The thumb cluster's buttons. */
export interface ControlsModel {
  /** Commands can reach a running show at all. */
  live: boolean;
  /**
   * Següent: `enabled` is the cluster's button on the screen, which Aguanta doesn't block (the user's F41: Aguanta stops
   * the auto-advance, not a press; the engine takes the press and ends Aguanta). `byDefault` is Next as the default
   * action (logic/default-action.ts: the Wii's A, the → key, the Mac's ⏭), which Aguanta still blocks, so the remote
   * sends what it sent before F41 (B held is Aguanta, and A with it Suspens, D145, D148).
   */
  next: { enabled: boolean; byDefault: boolean };
  hold: { enabled: boolean; holding: boolean };
  /** Aguanta: as Parlem, but a Celebration, a Check, the doors, the Break and the end have nothing for it to hold
   *  (nothing lands there). */
  stay: { enabled: boolean };
  suspense: { enabled: boolean; open: boolean };
  back: { enabled: boolean };
  claim: { enabled: boolean };
}

/** Whether a command can be sent now: the show is reachable and running, and the scene allows it. */
export function canSend(cmd: AnyCommandName, { state, flow, online }: ControlsInput): boolean {
  if (!online || !state || state.status === 'locked') return false;
  return sceneAllows(cmd, sceneContext(flow, state));
}

/**
 * Next is refused while a Suspens is on (`nextBlocked`): it lands when B is let go (D133); and while a console has its
 * claim pad or finalists' pad open (`padOpen`, Q33): the pad holds the round until it closes. Parlem doesn't block it
 * (Next ends Parlem), nor does Aguanta since F41 (a press ends Aguanta and starts the Spin). During Pausa Next plays the
 * transition (D128).
 */
export function nextBlocked(state: Pick<ShowState, 'suspense'> & Partial<Pick<ShowState, 'padOpen'>> | null): boolean {
  return state?.suspense != null || state?.padOpen != null;
}

/** Aguanta is on (the Stay: a Hold that doesn't duck), outside Pausa. */
export function stayOn(state: Pick<ShowState, 'status' | 'hold' | 'pause'> | null): boolean {
  return state != null && state.pause == null && state.status === 'hold' && state.hold?.ducked === false;
}

/** Where the helpers' tabs show: while a round is on. Not at the doors, at a round's intro (F58), in a break (Q25) nor
 *  after the night (the user, 4 and 17 Dec 2026): the doors panel, the prizes or the winners take the column. */
export function hasTabs({ scene, intro }: Pick<FlowFields, 'scene' | 'intro'>): boolean {
  return scene !== 'before' && scene !== 'interval' && scene !== 'after' && !(scene === 'roundStart' && intro !== null);
}

/** Where Aguanta has nothing to hold: nothing lands there by itself, and the music already plays on at full volume
 *  (Parlem only ducks it). */
const NOTHING_TO_STAY: readonly ShowScene[] = ['celebration', 'check', 'before', 'interval', 'after'];

/** In a Check, Enrere acts only while revealing (D127, D134): never once its cue is on screen, nor while a shared
 * Celebration waits for its press (the engine refuses it). */
const checkCued = (flow: Pick<FlowFields, 'scene' | 'check' | 'celebrationNext'>): boolean =>
  flow.scene === 'check' && (flow.check?.cue != null || flow.celebrationNext !== null);

export function controlsModel(input: ControlsInput): ControlsModel {
  const { state } = input;
  const live = input.online && state !== null && state.status !== 'locked';
  const suspenseOpen = state?.suspense != null;
  // A normal Spin is running: Next would be refused as `busy`.
  const spinning = state?.status === 'transition' && !suspenseOpen;
  const somethingToUndo = state !== null && (state.queue.position >= 0 || state.transition !== null || suspenseOpen);
  const next = canSend('next', input) && !spinning && !nextBlocked(state);
  return {
    live,
    next: { enabled: next, byDefault: next && !stayOn(state) },
    hold: { enabled: canSend('hold', input), holding: state?.status === 'hold' },
    stay: { enabled: canSend('hold', input) && !NOTHING_TO_STAY.includes(input.flow.scene) },
    // No Suspens opens while a console has a pad open (Q33): its let-go would land a song.
    suspense: { enabled: canSend('suspense', input) && !spinning && state?.padOpen == null, open: suspenseOpen },
    // At an intro out of a Break there is nothing to undo in the round, but Enrere goes back to the Break (F56).
    back: { enabled: canSend('back', input) && (somethingToUndo || (input.flow.scene === 'roundStart' && input.flow.intro !== null)) && !checkCued(input.flow) },
    claim: { enabled: canSend('claim', input) },
  };
}

/** One of the two sets a break can play (D228: the Descans' picker shows while one of them plays, never the end's). */
export const isBreakSet = (set: MusicSet): set is BreakSet => (BREAK_SETS as readonly MusicSet[]).includes(set);
