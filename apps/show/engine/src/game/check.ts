// The Check (GLOSSARY): what a claimed card shows when its songs are revealed one by one. Pure: the show
// computes it from the card, the kind claimed, the round and the counted landings; the presenters pace the
// reveals (D107), and the cue after the last one decides.
//
// API
//   computeCheck(input)        → { outcome, row, otherRows, steps: [{ songId, landed }], revealUntil, markedCard, completeSince, warnings }
//   stepSound(song, kind, timing) → what one revealed song sounds like, and how long its reveal lasts (a ✓'s song plays
//                                   on past it until it is cut: audio/check.ts)
//
// Rules (docs/show-ui-and-platform-decisions.md › Check):
//   - unknownCard: a number outside the generated cards; wrongType: a card of another type than the round's
//     (an especial card in a normal round, say). Neither has steps: the result shows at once.
//   - notSold (a warning only): the card is not among the cards in play. Its Check still runs.
//   - A Line plays its completed row (the first to complete, top on a tie), else the row with most landed
//     songs (top on a tie); the other completed rows are listed. A Bingo plays all 12 songs, row by row.
//   - The reveals stop at the first ✗ (D117): a Line's or Bingo's first song that hasn't landed (`revealUntil`).
//   - 'standing' (the Desgraciat round) proves that no counted landing took the card out (standingRun over the
//     round's valid cards in play, the claimed one with them: a landing that would take out every card left counts
//     for none of them, D180). Its songs play in card order: a card still standing plays all 12 (`complete`), and is
//     `completeSince` the landing that left it the last one; a card taken out stops at the song that did it
//     (`fallen`). In a standing Check `landed` means counted against the card: a landing that didn't count shows as
//     not landed. There is never a shared win.
import type { CheckOutcome, ClaimWarning, WinKind } from '@quina/protocol';
import { cardFace, cardSongIds, completionIndex, queuePositions, standingRun, type LineEligible, type PrintedCard } from './cards.ts';

export interface CheckInput {
  /** Every generated card (cards.json), not only the cards in play. */
  allCards: readonly PrintedCard[];
  cardId: number;
  kind: WinKind;
  /** The round's card type (`RoundInfo.cardType`): a card of another type fails as `wrongType`. */
  cardType: string;
  /** The round's side (D178): its lines are checked; a card without it fails as `wrongType`. Default 1. */
  side?: number;
  /** The cards in play (ids). */
  cardsInPlay: ReadonlySet<number>;
  lineEligible?: LineEligible;
  /** The round's Queue and the Queue index of the last counted landing: queue[0..position] have landed. */
  queue: readonly number[];
  position: number;
}

export interface CheckSong {
  songId: number;
  landed: boolean;
}

export interface CheckResult {
  outcome: CheckOutcome;
  row: number | null;
  otherRows: number[];
  /** The songs its Check may reveal, in order (a Line's row, a Bingo's 12, a standing Check's up to the one that sank it). */
  steps: CheckSong[];
  /** The index of the last step its Check reveals: the last one, or a Line's or Bingo's first ✗. Null: none (the cue at once). */
  revealUntil: number | null;
  /** The whole card in its grid order, each song landed or not (the console's private view, D108); empty for a card of
   * another type or an unknown number. */
  markedCard: CheckSong[];
  /** The Queue index at which the card first completed this kind, or null. */
  completeSince: number | null;
  warnings: ClaimWarning[];
}

export interface CheckTiming {
  /** A ✓'s reveal: it paces the automatic reveal; its song plays on until the next reveal, a step back or the cue. */
  stepSec: number;
  /** Leave time for a missing song’s tape to break before an automatic cue. */
  missSec: number;
  /** A standing Check's ✓ (a song that hasn't landed): a short knock. */
  stillSec: number;
}

// A miss plays its hook and the separately timed buzzer. Only unlanded misses get the tape effect.
export type StepSound = 'snippet' | 'miss' | 'still';

export interface TimedStep extends CheckSong {
  /** Suspense only, from transitionAt until at: when its heart beats, from its start. Resolution has its own effect,
   * cancellable before it sounds. */
  suspense?: readonly number[];
  /** Fade the previous hook as the reveal starts, before any suspense build. */
  transitionAt?: number;
  at: number;
  /** How long the reveal lasts (a ✓'s song sounds on until it is cut). */
  durationSec: number;
  sound: StepSound;
}

/** Always build to a real miss, with the same heartbeat on some successes. A line gets one;
 * longer checks can fit more. Space them apart and prefer rare songs outside the last five landings.
 * Stable choices preserve the plan on Back, Review and a journal restart, without touching the game's RNG. */
export function suspenseSteps(result: CheckResult, kind: WinKind, queue: readonly number[], counts: ReadonlyMap<number, number>): number[] {
  const end = result.revealUntil;
  if (end == null) return [];
  const miss = kind === 'standing' ? result.steps[end].landed : !result.steps[end].landed;
  const chosen = miss ? [end] : [];
  // Plan the whole grid, even beyond a miss. Clipping the plan to the last reachable slot could give
  // away an early failure. The presenter sees only a schedule. The Check still stops at the miss.
  const grid = kind === 'standing' ? result.markedCard : result.steps;
  const candidates = grid.map(({ songId }, index) => ({
    index, songId, plays: counts.get(songId) ?? 0, ago: queue.length - 1 - queue.lastIndexOf(songId),
  }));
  // Two or three on a long card, varying with the card rather than the result.
  const target = kind === 'line' ? 1 : 2 + grid.reduce((n, s) => n + s.songId, 0) % 2;
  candidates.sort((a, b) => Number(a.ago < 5) - Number(b.ago < 5) || a.plays - b.plays || b.ago - a.ago || a.songId - b.songId);
  for (const { index, ago } of candidates) {
    if (chosen.length >= target) break;
    if (chosen.length && (ago < 5 || chosen.some((i) => Math.abs(i - index) < 3))) continue;
    chosen.push(index);
  }
  return chosen.sort((a, b) => a - b);
}

export function computeCheck({ allCards, cardId, kind, cardType, side = 1, cardsInPlay, queue, position, lineEligible }: CheckInput): CheckResult {
  const printed = allCards.find((c) => c.id === cardId);
  const none = { row: null, otherRows: [], steps: [], revealUntil: null, markedCard: [], completeSince: null };
  if (!printed) return { outcome: 'unknownCard', ...none, warnings: [] };
  const warnings: ClaimWarning[] = cardsInPlay.has(cardId) ? [] : ['notSold'];
  const card = printed.type === cardType ? cardFace(printed, side) : null;
  if (!card) return { outcome: 'wrongType', ...none, warnings };

  // Only the counted landings: a song later in the Queue has not landed yet.
  const landedAt = queuePositions(queue.slice(0, Math.max(0, position + 1)));
  const rows = cardSongIds(card);
  const steps = (songs: number[]) => songs.map((songId) => ({ songId, landed: landedAt.has(songId) }));
  const markedCard = steps(rows.flat());
  // A Line or Bingo stops at its first ✗; a standing Check's steps already end at the song that sank it.
  const until = (list: CheckSong[], stopAtMiss: boolean): number | null => {
    if (!list.length) return null;
    const miss = stopAtMiss ? list.findIndex((s) => !s.landed) : -1;
    return miss >= 0 ? miss : list.length - 1;
  };

  if (kind === 'standing') {
    const counted = queue.slice(0, Math.max(0, position + 1));
    const field = allCards.filter((c) => c.type === cardType && (cardsInPlay.has(c.id) || c.id === cardId)).flatMap((c) => cardFace(c, side) ?? []);
    const run = standingRun(field, counted);
    const fellAt = run.fallAt.get(cardId);
    const songs = rows.flat();
    const against = (list: number[]) => list.map((songId) => ({ songId, landed: fellAt != null && counted[fellAt] === songId }));
    const marked = against(songs);
    if (fellAt != null) {
      const shown = against(songs.slice(0, songs.indexOf(counted[fellAt]) + 1));
      return { outcome: 'fallen', row: null, otherRows: [], steps: shown, revealUntil: until(shown, false), markedCard: marked, completeSince: null, warnings };
    }
    const shown = against(songs);
    const last = run.lastCardId === cardId ? run.lastStandingAt : null;
    return { outcome: 'complete', row: null, otherRows: [], steps: shown, revealUntil: until(shown, false), markedCard: marked, completeSince: last, warnings };
  }
  const rowEnd = (row: number[]) => Math.max(...row.map((id) => landedAt.get(id) ?? Infinity));
  const ends = rows.map(rowEnd);
  const since = completionIndex(card, landedAt, kind, lineEligible);
  const completeSince = Number.isFinite(since) ? since : null;
  const outcome: CheckOutcome = completeSince == null ? 'incomplete' : 'complete';

  if (kind === 'bingo') return { outcome, row: null, otherRows: [], steps: markedCard, revealUntil: until(markedCard, true), markedCard, completeSince, warnings };

  const eligible = rows.map((_, i) => i).filter((i) => !lineEligible || lineEligible(cardId, i));
  if (!eligible.length) return { ...none, outcome, markedCard, warnings };
  const completed = eligible.filter((i) => Number.isFinite(ends[i]));
  let row: number;
  if (completed.length) {
    // The row that completed first; the top one when two completed on the same landing.
    row = completed.reduce((best, i) => (ends[i] < ends[best] ? i : best));
  } else {
    const landedCount = rows.map((r) => r.filter((id) => landedAt.has(id)).length);
    row = eligible.reduce((best, i) => (landedCount[i] > landedCount[best] ? i : best));
  }
  const shown = steps(rows[row]);
  return { outcome, row, otherRows: completed.filter((i) => i !== row), steps: shown, revealUntil: until(shown, true), markedCard, completeSince, warnings };
}

/** What one revealed song sounds like: a landed song always plays from its hook (in a standing Check, as the proof that
 * sank the card); a Line's or Bingo's missing one too, its tape breaking; a standing Check's song that hasn't landed a
 * knock. */
export function stepSound(song: CheckSong, kind: WinKind, timing: CheckTiming): { sound: StepSound; durationSec: number } {
  const sound: StepSound = kind === 'standing' ? (song.landed ? 'miss' : 'still') : song.landed ? 'snippet' : 'miss';
  return { sound, durationSec: sound === 'snippet' ? timing.stepSec : sound === 'still' ? timing.stillSec : timing.missSec };
}
