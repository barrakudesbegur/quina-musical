// The winner forms' text on this console (F11, F12): each Winner's name and notes as typed here, kept apart from the
// engine's snapshots. A field drawn straight from a snapshot loses what's typed at the next one (a new snapshot brings
// new winner objects: a Celebration music change, any state at all); here the text stays until the engine has it, and
// across the form's re-renders (the Celebration's panel going, the menu closing). A field follows the engine's value
// (another console's edit) only while nothing typed here differs from the value it had; otherwise what's typed stays,
// and its save follows. ConsoleModel saves as it's typed (F12): a pause in the typing, or the field left; a save that
// couldn't leave, or got lost, goes again from a later snapshot. Pure.
import type { CommandFields, WinnerInfo } from '@quina/protocol';

export type WinnerField = 'name' | 'notes';

export const WINNER_FIELDS: readonly WinnerField[] = ['name', 'notes'];

/** One field: what it shows, and the engine's value as last seen ('' for none; the engine keeps it trimmed). */
export interface FieldDraft {
  readonly text: string;
  readonly engine: string;
}

export type WinnerDraft = Readonly<Record<WinnerField, FieldDraft> & { identity: string }>;

// A reset game can reuse a claim id while this console is disconnected.
const identity = (w: WinnerInfo) => [w.atMs, w.round, w.cardId, w.kind].join('/');

const engineText = (w: WinnerInfo, field: WinnerField): string => w[field] ?? '';

/** A Winner's fields as the engine has them. */
export function draftOf(w: WinnerInfo): WinnerDraft {
  const name = engineText(w, 'name');
  const notes = engineText(w, 'notes');
  return { identity: identity(w), name: { text: name, engine: name }, notes: { text: notes, engine: notes } };
}

/** A field typed in here. */
export const typed = (d: WinnerDraft, field: WinnerField, text: string): WinnerDraft => ({ ...d, [field]: { ...d[field], text } });

/**
 * The engine's value in a new snapshot. Nothing typed here differs from the value it had: the field follows the new
 * one (another console's edit). Else what's typed stays: this console's save coming back (it may be partial, typed on
 * since), or another console's edit that this one's save will overwrite (the last save wins).
 */
export function followField(d: FieldDraft, engine: string): FieldDraft {
  if (engine === d.engine) return d;
  if (d.text.trim() === d.engine) return { text: engine, engine };
  return { text: d.text, engine };
}

export const followWinner = (d: WinnerDraft, w: WinnerInfo): WinnerDraft => {
  const name = followField(d.name, engineText(w, 'name'));
  const notes = followField(d.notes, engineText(w, 'notes'));
  return name === d.name && notes === d.notes ? d : { ...d, name, notes };
};

/** What's typed here isn't the engine's yet: a save is due, or on its way. */
export const unsaved = (d: WinnerDraft): boolean => WINNER_FIELDS.some((f) => d[f].text.trim() !== d[f].engine);

/** Nothing typed here: the draft is the engine's values, letter for letter. */
const clean = (d: WinnerDraft): boolean => WINNER_FIELDS.every((f) => d[f].text === d[f].engine);

/**
 * Every draft after a snapshot: each follows its Winner; a clean one goes (the form reads the engine's again), and so
 * does one whose Winner is gone (a new Game). The same map when nothing changed.
 */
export function followWinners(drafts: ReadonlyMap<string, WinnerDraft>, winners: readonly WinnerInfo[]): ReadonlyMap<string, WinnerDraft> {
  if (drafts.size === 0) return drafts;
  const next = new Map<string, WinnerDraft>();
  let changed = false;
  for (const [claimId, d] of drafts) {
    const w = winners.find((x) => x.claimId === claimId);
    const followed = w && d.identity === identity(w) ? followWinner(d, w) : null;
    if (followed === null || clean(followed)) {
      changed = true;
      continue;
    }
    if (followed !== d) changed = true;
    next.set(claimId, followed);
  }
  return changed ? next : drafts;
}

/** Patch only edited fields. Another console may be saving the other field from the same snapshot. */
export function saveArgs(claimId: string, d: WinnerDraft): CommandFields['winnerInfo'] {
  const patch: CommandFields['winnerInfo'] = { claimId };
  for (const field of WINNER_FIELDS) {
    const value = d[field].text.trim();
    if (value !== d[field].engine) patch[field] = value;
  }
  return patch;
}

/** What the form says where its «Desa» was (F12): nothing to say yet, saving («Desant…»), saved («Desat»), or waiting
 *  for the connection (it's sent once a snapshot comes again). */
export type SaveStatus = 'empty' | 'saving' | 'saved' | 'offline';

export function saveStatus(d: WinnerDraft, online: boolean): SaveStatus {
  if (unsaved(d)) return online ? 'saving' : 'offline';
  return WINNER_FIELDS.some((f) => d[f].engine !== '') ? 'saved' : 'empty';
}

/**
 * Whether a draft's save goes out now, from a snapshot (a lost save, or one that couldn't leave while offline, is sent
 * again): something unsaved, no save waiting for the typing to pause, and none sent in the last `retryMs`.
 */
export function shouldResend(d: WinnerDraft, { waiting, sentAtMs, nowMs, retryMs }: { waiting: boolean; sentAtMs: number | null; nowMs: number; retryMs: number }): boolean {
  return unsaved(d) && !waiting && (sentAtMs === null || nowMs - sentAtMs >= retryMs);
}
