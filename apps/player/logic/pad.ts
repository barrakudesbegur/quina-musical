// "Afegir cartró"'s smart keypad (boards "App · calaix per afegir un cartró" and "afegir cartró: casos especials"):
// what typing a key does, which keys can still lead to a printed card's number (the DS's padDigits, shared with the
// console's keypads), when "Desar" saves, when the number is already one of the player's cards, when leaving asks
// first, and the keys after a QR. Pure.
import { PLAYER_CONFIG } from '../config.ts';
import { padDigits, type PadCatalog, type PadDigit } from '../../../packages/ui/components/number-pad.ts';

/** The longest number a card can have (cardIdMax's digits). */
const MAX_DIGITS = String(PLAYER_CONFIG.cardIdMax).length;

/** A number typed on the pad: digits only, no leading zero, at most as many digits as the highest card number. */
export function padValue(current: string, key: string): string {
  if (key === 'back') return current.slice(0, -1);
  if (key === 'clear') return '';
  if (!/^\d$/.test(key)) return current;
  const next = (current + key).replace(/^0+/, '');
  return next.length > MAX_DIGITS ? current : next;
}

/** Leaving "Afegir cartró" (close, back, a drag) asks first when a number has been typed; with nothing typed it just closes. */
export const leaveNeedsConfirm = (typed: string): boolean => typed.length > 0;

export interface PadRules {
  /** The digit keys that can still lead to a card number (the others take the dashed, disabled look). */
  digits: ReadonlySet<PadDigit>;
  /** Something is typed, so the delete key works. */
  canDelete: boolean;
  /** "Desar" lights up: the number is a printed card that isn't one of the player's cards yet. */
  canSave: boolean;
  /** The number typed is already one of the player's cards (the "Ja el tens" note). */
  owned: number | null;
}

const inRange = (n: number): boolean => Number.isInteger(n) && n >= PLAYER_CONFIG.cardIdMin && n <= PLAYER_CONFIG.cardIdMax;

const NO_DIGITS: ReadonlySet<PadDigit> = new Set();

/**
 * The keypad for what is typed. With the catalogue, a digit works only if the number it makes is the start of a
 * printed card's number; before the catalogue has loaded, any digit that keeps the number a possible card number
 * (no leading zero, not too long) works, and "Desar" trusts the number. A number the player already has never
 * saves, but its digits keep working, so a longer number that starts with it can still be typed (owning #1 must not
 * block #12).
 *
 * `scanned`: a card's QR filled the number in and no key has been pressed since. Every digit is disabled, as after the
 * longest card number, and only ⌫ works; from the first ⌫ on, the keys follow what is typed as usual (the user, 7 Dec:
 * "make the numebr keys disabled as if it was the last possible card id, and if he uses the backspace button, then it
 * works normally"). That is the pad's only sign of a QR.
 */
export function padRules(typed: string, ownIds: readonly number[], catalog: PadCatalog | null, scanned = false): PadRules {
  const digits = scanned ? NO_DIGITS : padDigits(typed, { catalog, min: PLAYER_CONFIG.cardIdMin, max: PLAYER_CONFIG.cardIdMax });
  const n = typed ? Number(typed) : null;
  const owned = n !== null && ownIds.includes(n) ? n : null;
  const real = n !== null && (catalog ? catalog.ids.has(n) : inRange(n));
  return { digits, canDelete: typed !== '', canSave: real && owned === null, owned };
}
