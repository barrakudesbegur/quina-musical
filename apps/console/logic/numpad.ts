// The console's number pads (the claim pad, the finalists' pad, Cerca's card): the digits typed so far, as a string.
// A smart keypad, as the player's (the user's F43): a digit that can't lead to a card number isn't typed, and its key is
// disabled (padEnabled: the DS's padDigits, with the printed cards once cards.json has loaded). Pure.
import { padDigits, type PadCatalog } from '../../../packages/ui/components/number-pad.ts';

export const PAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;
export type PadDigit = (typeof PAD_DIGITS)[number];
export type PadKey = PadDigit | 'back' | 'clear';

export interface PadLimits {
  maxDigits: number;
  max: number;
  /** The printed cards' numbers (the DS's padCatalog); null or absent before cards.json loads: any number up to `max`. */
  catalog?: PadCatalog | null;
}

/** The digit keys that can still lead to a card number after `digits` (the pad's `enabled`). */
export const padEnabled = (digits: string, limits: PadLimits): ReadonlySet<PadDigit> => padDigits(digits, { catalog: limits.catalog ?? null, min: 1, max: limits.max });

const isDigit = (key: string): key is PadDigit => (PAD_DIGITS as readonly string[]).includes(key);

/** The digits after pressing `key`: no leading zero, at most `maxDigits`, and only a digit that can still lead to a card
 * number (padEnabled). */
export function padPress(digits: string, key: PadKey, limits: PadLimits): string {
  if (key === 'clear') return '';
  if (key === 'back') return digits.slice(0, -1);
  if (digits.length >= limits.maxDigits) return digits;
  if (!padEnabled(digits, limits).has(key)) return digits;
  return digits + key;
}

/** The card number typed, or null when it isn't a valid one (1..max). */
export function padValue(digits: string, { max }: PadLimits): number | null {
  if (!/^[1-9][0-9]*$/.test(digits)) return null;
  const n = Number(digits);
  return n >= 1 && n <= max ? n : null;
}

/** A physical key as a pad key: digits, Backspace, Delete. Enter and Escape are the dialog's. */
export function padKeyFromKeyboard(key: string): PadKey | null {
  if (isDigit(key)) return key;
  if (key === 'Backspace') return 'back';
  if (key === 'Delete') return 'clear';
  return null;
}
