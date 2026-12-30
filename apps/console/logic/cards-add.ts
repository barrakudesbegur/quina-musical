// «Cartrons venuts» (D234, part 1): the presenters add the cards sold on the night to the cards in play, a range
// («400-450») or single numbers («452, 460»), from the console's menu, and take out one entered by mistake («Treu»).
// `addCardsInPlay { ranges }` and `removeCardsInPlay { ranges }` carry only the typed cards and the engine merges them into
// its list or takes them out of it, so two consoles at once keep each other's changes. Each answer goes to the console
// that sent it: the state's `cards.lastAdd` (by `reqId`) says which joined and which were in play already,
// `cards.lastRemove` which were taken out and which weren't in; a number that isn't printed refuses the whole command
// (`invalid`, those numbers as ranges in its `detail`).
// Before sending, the preview says the same from what this console knows; a number that isn't a printed card (when the
// catalogue is known) is refused here already: a sold card is always a printed one, and a slip like 4500 for 450 must
// never reach the Check. Pure.
import { COMMANDS, formatCardRanges, parseCardRanges, type CardsInfo } from '@quina/protocol';

/** The longest ranges `addCardsInPlay` takes (the protocol's limit). */
export const CARDS_ADD_MAX: number = COMMANDS.addCardsInPlay.ranges.maxLength;
/** The longest list of cards in play: the engine refuses an add whose merged list would no longer fit in it. */
export const CARDS_IN_PLAY_MAX: number = COMMANDS.setCardsInPlay.ranges.maxLength;

export type CardsAddError =
  /** A piece that is neither a number nor a range ("12a", "1-"). */
  | { kind: 'token'; token: string }
  /** A range of too many numbers ("1-1000000"). */
  | { kind: 'tooLarge'; token: string }
  /** Numbers that aren't printed cards (or above `max` without the catalogue), as ranges: this console's check, or the
   * engine's refusal. */
  | { kind: 'unknown'; ranges: string; count: number }
  /** Every typed card is in play already (nothing for «Afegeix»). */
  | { kind: 'already' }
  /** None of the typed cards is in play (nothing for «Treu»), as ranges. */
  | { kind: 'notIn'; ranges: string; count: number }
  /** The typed cards, or the cards in play with them, would no longer fit in one command. */
  | { kind: 'tooLong' }
  /** The engine refused it for a reason the console can't name. */
  | { kind: 'refused' };

export interface CardsAdd {
  /** Nothing typed yet: no preview, no error. */
  empty: boolean;
  error: CardsAddError | null;
  /** The cards that would join, sorted, and as ranges. */
  added: number[];
  addedRanges: string;
  /** Typed cards that are in play already. */
  already: number;
  /** What to send: every typed card, as ranges (the engine merges them and says which were in); null when it can't be
   * sent. */
  ranges: string | null;
}

export interface CardsAddRules {
  /** Whether a number is a printed card; null when the catalogue isn't loaded. */
  known: (id: number) => boolean | null;
  /** The highest card number (CONSOLE.cardMax), the limit while the catalogue is unknown. */
  max: number;
}

/** What taking `typed` out of the cards in play would do («Treu»). */
export interface CardsRemove {
  /** Nothing typed yet: no preview, no error. */
  empty: boolean;
  error: CardsAddError | null;
  /** The typed cards in play, which would be taken out, sorted, and as ranges. */
  removed: number[];
  removedRanges: string;
  /** Typed cards that aren't in play. */
  notIn: number;
  /** What to send: every typed card, as ranges (the engine takes out the ones in play and says which weren't); null when
   * it can't be sent. */
  ranges: string | null;
}

const nothing = { added: [], addedRanges: '', already: 0, ranges: null } as const;

/**
 * The typed cards, or why they can't be sent (the same for «Afegeix» and «Treu»): a piece that isn't a number or a
 * range, a range too large, numbers that aren't printed cards. Null when nothing is typed.
 */
function typedCards(typed: string, rules: CardsAddRules): { ids: number[] } | { error: CardsAddError } | null {
  if (!typed.trim()) return null;
  let ids: number[];
  try {
    ids = parseCardRanges(typed);
  } catch (e) {
    return { error: typedError(e) };
  }
  const unknown = ids.filter((id) => id < 1 || (rules.known(id) ?? id <= rules.max) === false);
  if (unknown.length) return { error: { kind: 'unknown', ranges: formatCardRanges(unknown), count: unknown.length } };
  return { ids };
}

/** The errors «Afegeix» and «Treu» share (what's typed can't be read, or names cards that aren't printed): the ones that
 * show once the field is left, before either is pressed. */
export function typingError(error: CardsAddError | null): boolean {
  return error?.kind === 'token' || error?.kind === 'tooLarge' || error?.kind === 'unknown';
}

/** What adding `typed` to `inPlay` (the state's `cards.inPlay`) would do. Never throws. */
export function cardsToAdd(inPlay: string, typed: string, rules: CardsAddRules): CardsAdd {
  const read = typedCards(typed, rules);
  if (!read) return { empty: true, error: null, ...nothing, added: [] };
  if ('error' in read) return { empty: false, error: read.error, ...nothing, added: [] };
  const { ids } = read;
  // The engine merges into its own list, so one this console can't read only loses the preview's "already in".
  const current = readable(inPlay);
  const have = new Set(current);
  const added = ids.filter((id) => !have.has(id));
  const already = ids.length - added.length;
  const addedRanges = formatCardRanges(added);
  if (!added.length) return { empty: false, error: { kind: 'already' }, added, addedRanges, already, ranges: null };
  const ranges = formatCardRanges(ids);
  const merged = formatCardRanges([...current, ...added].sort((a, b) => a - b));
  if (ranges.length > CARDS_ADD_MAX || merged.length > CARDS_IN_PLAY_MAX) return { empty: false, error: { kind: 'tooLong' }, added, addedRanges, already, ranges: null };
  return { empty: false, error: null, added, addedRanges, already, ranges };
}

/** What taking `typed` out of `inPlay` (the state's `cards.inPlay`) would do («Treu»). Never throws. */
export function cardsToRemove(inPlay: string, typed: string, rules: CardsAddRules, excluded?: readonly number[]): CardsRemove {
  const none = { removed: [], removedRanges: '', notIn: 0, ranges: null };
  const read = typedCards(typed, rules);
  if (!read) return { empty: true, error: null, ...none };
  if ('error' in read) return { empty: false, error: read.error, ...none };
  const { ids } = read;
  // A list this console can't read (never the engine's own): it can't tell which are in, so the engine decides.
  const current = readableOrNull(inPlay) ?? ids;
  const have = new Set(current);
  // With detection on, the same control can exclude a number before a phone opens it.
  const removed = ids.filter((id) => excluded ? !excluded.includes(id) : have.has(id));
  const notIn = ids.length - removed.length;
  const removedRanges = formatCardRanges(removed);
  if (!removed.length) return { empty: false, error: { kind: 'notIn', ranges: formatCardRanges(ids), count: ids.length }, removed, removedRanges, notIn, ranges: null };
  const ranges = formatCardRanges(ids);
  const typedSet = new Set(ids);
  // Taking a card out of the middle of a range splits it, so what is left can grow.
  const left = formatCardRanges(current.filter((id) => !typedSet.has(id)));
  if (ranges.length > CARDS_ADD_MAX || left.length > CARDS_IN_PLAY_MAX) return { empty: false, error: { kind: 'tooLong' }, removed, removedRanges, notIn, ranges: null };
  return { empty: false, error: null, removed, removedRanges, notIn, ranges };
}

/** The engine's answer to this console's add or remove: what joined and what was in already, what was taken out and
 * what wasn't in, or why it was refused. */
export type CardsAddOutcome =
  | { kind: 'added'; added: string; addedCount: number; alreadyIn: string; alreadyCount: number }
  | { kind: 'removed'; removed: string; removedCount: number; notIn: string; notInCount: number }
  | { kind: 'refused'; error: CardsAddError };

/** The state's `cards.lastAdd` when it answers the add sent as `reqId`, else null. */
export function addAnswer(lastAdd: CardsInfo['lastAdd'], reqId: string | null): Extract<CardsAddOutcome, { kind: 'added' }> | null {
  if (!lastAdd || !reqId || lastAdd.reqId !== reqId) return null;
  return { kind: 'added', added: lastAdd.added, addedCount: countOf(lastAdd.added), alreadyIn: lastAdd.alreadyIn, alreadyCount: countOf(lastAdd.alreadyIn) };
}

/** The state's `cards.lastRemove` when it answers the remove sent as `reqId`, else null. */
export function removeAnswer(lastRemove: CardsInfo['lastRemove'], reqId: string | null): Extract<CardsAddOutcome, { kind: 'removed' }> | null {
  if (!lastRemove || !reqId || lastRemove.reqId !== reqId) return null;
  return { kind: 'removed', removed: lastRemove.removed, removedCount: countOf(lastRemove.removed), notIn: lastRemove.notIn, notInCount: countOf(lastRemove.notIn) };
}

/**
 * Why the engine refused an add or a remove as `invalid`, from its `detail`: the numbers that aren't printed, as ranges (the usual
 * one), or the cards in play that would no longer fit.
 */
export function refusalError(detail: string | null | undefined): CardsAddError {
  const ids = readable(detail ?? '');
  if (ids.length) return { kind: 'unknown', ranges: formatCardRanges(ids), count: ids.length };
  if (/no longer fit/i.test(detail ?? '')) return { kind: 'tooLong' };
  return { kind: 'refused' };
}

/** Card numbers from ranges, or none when they can't be read. */
function readable(ranges: string): number[] {
  return readableOrNull(ranges) ?? [];
}

/** Card numbers from ranges, or null when they can't be read. */
function readableOrNull(ranges: string): number[] | null {
  try {
    return parseCardRanges(ranges);
  } catch {
    return null;
  }
}

const countOf = (ranges: string): number => readable(ranges).length;

function typedError(e: unknown): CardsAddError {
  const message = e instanceof Error ? e.message : String(e);
  const token = /"(.*)"/.exec(message)?.[1] ?? '';
  return /too large/i.test(message) ? { kind: 'tooLarge', token } : { kind: 'token', token };
}
