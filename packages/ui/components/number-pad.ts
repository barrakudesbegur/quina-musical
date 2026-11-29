// B7 · NumberPad's keys, in reading order (NumberPad.svelte lays them in three columns, or in one row). Pure.
import type { PadKey } from './control-types.ts';

export const PAD_DIGIT_KEYS: readonly PadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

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
