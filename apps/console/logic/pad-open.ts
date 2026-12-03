// A pad open on a console, told to every console (Q33, Q34): while the claim pad («Comprovar cartró», F8) or the
// finalists' pad («Final a l'escenari», F74) is open on a console it holds the round in Aguanta (claim-pad.ts), and the
// engine knows it too (`padOpen`), so «Següent» is refused from every console and greyed on each, with the reason. The
// console with the pad says so (`padOpen { pad, ready }`) as it opens, changes whether its big button can send, and
// closes; and again every CONSOLE.padOpen.refreshMs while it stays open, since the engine forgets one it hasn't heard of
// for a while (a tablet that vanished never keeps «Següent» refused for long). Another console's open pad wins until it
// closes. The Wii remote on the Mac app has no pad of its own: its A presses the open pad's big button on the console
// that holds it (`padPress`), which runs the press its own A would, once for each press its snapshots show. Pure.
import type { CommandFields, ConsolePad, ShowState } from '@quina/protocol';

/** This console's open pad, as the engine hears of it: which, and whether its big button can send now. */
export interface OwnPad {
  pad: ConsolePad;
  ready: boolean;
}

/** What this console told the engine last, and when (its clock, ms). */
export interface PadOpenMemory {
  /** The `padOpen` sent last ('claim:true', 'closed'…), or null: nothing sent yet. */
  sent: string | null;
  atMs: number;
}

export const NO_PAD_OPEN: PadOpenMemory = Object.freeze({ sent: null, atMs: 0 });

export interface PadOpenRules {
  /** While the pad stays open and the engine shows it, say it again this often (under the engine's PAD_OPEN.timeoutSec). */
  refreshMs: number;
  /** Something sent that no snapshot has shown since is sent again after this long (a command lost on the way). */
  retryMs: number;
}

/** This console's open pad: the claim pad (ready with a number to claim), else the finalists' pad (ready once its big
 *  button can send); null with none open. */
export function ownPad(claimPad: { claimable: boolean } | null, finalePad: { sendable: boolean } | null): OwnPad | null {
  if (claimPad) return { pad: 'claim', ready: claimPad.claimable };
  if (finalePad) return { pad: 'finale', ready: finalePad.sendable };
  return null;
}

const keyOf = (pad: OwnPad | null): string => (pad ? `${pad.pad}:${pad.ready}` : 'closed');

/**
 * What to tell the engine now about this console's pad (null: nothing), and the memory after. `isOwn`: whether a holder's
 * clientId is this console's (two-level-lock.ts isOwnId).
 */
export function padOpenStep(
  own: OwnPad | null,
  shown: ShowState['padOpen'],
  isOwn: (clientId: string) => boolean,
  memory: PadOpenMemory,
  nowMs: number,
  rules: PadOpenRules,
): { send: CommandFields['padOpen'] | null; memory: PadOpenMemory } {
  const mine = shown && isOwn(shown.clientId) ? keyOf({ pad: shown.pad, ready: shown.ready }) : null;
  const want = keyOf(own);
  const send = (fields: CommandFields['padOpen']) => ({ send: fields, memory: { sent: want, atMs: nowMs } });
  const due = memory.sent !== want || nowMs - memory.atMs >= rules.retryMs;
  if (!own) {
    // Closed here: the engine still shows this console's pad until it hears so.
    return mine !== null && due ? send({ pad: null }) : { send: null, memory };
  }
  // Another console's pad is open: it holds the round until it closes; this one asks once the state shows none.
  if (shown && mine === null) return { send: null, memory };
  if (mine === want) return nowMs - memory.atMs >= rules.refreshMs ? send({ pad: own.pad, ready: own.ready }) : { send: null, memory };
  return due ? send({ pad: own.pad, ready: own.ready }) : { send: null, memory };
}

/** Another console's open pad, which the remote's A presses there (Q34), or null: none open, or this console's own. */
export function padElsewhere(state: Pick<ShowState, 'padOpen'> | null, isOwn: (clientId: string) => boolean): { pad: ConsolePad; ready: boolean } | null {
  const open = state?.padOpen;
  return open && !isOwn(open.clientId) ? { pad: open.pad, ready: open.ready } : null;
}

/** The remote's presses of this console's pad seen so far: of which pad (its `sinceMs`), and how many. */
export interface PadPressesSeen {
  sinceMs: number | null;
  presses: number;
}

export const NO_PAD_PRESSES: PadPressesSeen = Object.freeze({ sinceMs: null, presses: 0 });

/**
 * A snapshot: whether this console runs its pad's big button now (another console pressed it, Q34), and what it has
 * seen after. Only this console's pad, while it is still open here (`own`, the same pad); presses it saw before (a
 * reconnect, a pad that opened again) never run.
 */
export function padPressStep(
  shown: ShowState['padOpen'],
  own: OwnPad | null,
  isOwn: (clientId: string) => boolean,
  seen: PadPressesSeen,
): { run: boolean; seen: PadPressesSeen } {
  if (!shown || !isOwn(shown.clientId)) return { run: false, seen: NO_PAD_PRESSES };
  const next = { sinceMs: shown.sinceMs, presses: shown.presses };
  if (seen.sinceMs !== shown.sinceMs) return { run: false, seen: next };
  return { run: shown.presses > seen.presses && own?.pad === shown.pad, seen: next };
}
