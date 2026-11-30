// B7 · NumberPad's keys, in reading order (NumberPad.svelte lays them in three columns, or in one row), and the smart
// keypad every surface shares (the player's «Afegir cartró», and the console's claim pad, finalists' pad and Cerca since
// the user's F43): which digit keys can still lead to a card number. Pure.
import type { PadKey } from './control-types.ts';

export const PAD_DIGIT_KEYS: readonly PadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** A digit key. */
export type PadDigit = Exclude<PadKey, 'back' | 'enter'>;
const DIGITS: readonly PadDigit[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

/** The printed cards' numbers, and every start of one ("4", "41", "412"), so each key is one lookup. */
export interface PadCatalog {
  ids: ReadonlySet<number>;
  starts: ReadonlySet<string>;
}

export function padCatalog(ids: Iterable<number>): PadCatalog {
  const all = new Set<number>();
  const starts = new Set<string>();
  for (const id of ids) {
    all.add(id);
    const s = String(id);
    for (let i = 1; i <= s.length; i++) starts.add(s.slice(0, i));
  }
  return { ids: all, starts };
}

/** The numbers a pad can type: the printed cards' (`catalog`), or before the catalogue loads any from `min` to `max`. */
export interface PadNumbers {
  catalog: PadCatalog | null;
  min: number;
  max: number;
}

/**
 * The digit keys that can still lead to a card number after `typed` (the others take the dashed, disabled look): with
 * the catalogue, a digit works only if the number it makes starts a printed card's number; without it, any digit that
 * keeps the number possible (no leading zero, at most `max`).
 */
export function padDigits(typed: string, { catalog, min, max }: PadNumbers): ReadonlySet<PadDigit> {
  const usable = new Set<PadDigit>();
  for (const d of DIGITS) {
    const next = typed + d;
    if (next.startsWith('0')) continue;
    if (catalog ? catalog.starts.has(next) : Number(next) >= min && Number(next) <= max) usable.add(d);
  }
  return usable;
}

export interface PadLayout {
  /** ↵ at the end: the last row is ⌫ 0 ↵, ↵ under the 9 (the classic phone pad: the finalists' pad, the claim pad). */
  enter?: boolean;
  /** Without ↵, ⌫ at the last row's start (⌫ 0 ·) or its end (· 0 ⌫, the phone's). */
  deleteKey?: 'start' | 'end';
  /** One row of 12: the digits, 0, ⌫ (and ↵). */
  row?: boolean;
}

/** The keys in reading order; null is an empty cell. */
export function numpadKeys({ enter = false, deleteKey = 'end', row = false }: PadLayout = {}): readonly (PadKey | null)[] {
  if (row) return [...PAD_DIGIT_KEYS, '0', 'back', ...(enter ? (['enter'] as const) : [])];
  const last: readonly (PadKey | null)[] = enter ? ['back', '0', 'enter'] : deleteKey === 'start' ? ['back', '0', null] : [null, '0', 'back'];
  return [...PAD_DIGIT_KEYS, ...last];
}
