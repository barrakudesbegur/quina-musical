// Parlem's chime switch, «Anunci» (the user, 5 Dec 2026: "while not in a round, every time we click parlem, we want the
// chime. shange the button icon and label to be anunci while not in a round. and remove the current anunci button. In
// case they dont want the chime, can you add a small switch with an icon (or 1 word label) that enables/disables the
// chime, on the button corner itself. it changes the icon and label when toggled"):
//   - the switch is the engine's (the state's `announce`, `setAnnounce`): one for every console and the remote, on by
//     default outside a round and off in one, back to that default whenever the scene crosses between the two;
//   - on, Parlem's button reads «Anunci» with the bell, and the engine rings the chime whenever Parlem's tap turns
//     Parlem on (from off, or from Aguanta); releasing it, or holding it for Pausa, never does;
//   - while the chime rings the bell swings for its length; a tap on the button lets Parlem go as ever, and the engine
//     fades the chime out (the user, 7 Dec 2026: "i should be able to toggle off at any point, even before the chime
//     finihes. it should simply fade the chime");
//   - the switch is locked whenever Parlem's button is (D234's hold elsewhere, Q33's open pad).
// Pure.
import type { ShowState } from '@quina/protocol';

/** The swing's length until the laptop knows the chime's (the user's chime is 6.0 s). */
export const DEFAULT_CHIME_MS = 6000;

export interface AnnounceInput {
  /** The engine's switch and its chime: the state's `announce` and `chime`. */
  state: Pick<ShowState, 'announce' | 'chime'> | null;
  /** The engine takes `setAnnounce` now (the console's `can`: online, the show unlocked). */
  canSet: boolean;
  /** Parlem's button is locked here (D234, Q33). */
  locked: boolean;
}

export interface AnnounceView {
  /** The switch is on: Parlem's button is «Anunci», the bell and the word. */
  on: boolean;
  /** The switch takes a press now. */
  enabled: boolean;
  /** The chime rings: the bell swings (a tap on the button still lets Parlem go, fading the chime out). */
  ringing: boolean;
  /** How long the swing lasts (the chime's length). */
  swingMs: number;
}

export function announceView({ state, canSet, locked }: AnnounceInput): AnnounceView {
  const chime = state?.chime ?? null;
  return {
    on: state?.announce === true,
    enabled: canSet && !locked,
    ringing: chime !== null,
    swingMs: chime?.durationMs ?? DEFAULT_CHIME_MS,
  };
}
