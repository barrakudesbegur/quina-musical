// Private to the show and its consoles. Phone observations help find possible wins. They never
// establish a sale, an issue time or the right to claim a prize.
import { formatCardRanges, parseCardRanges } from './ranges.ts';
import { PUBLIC_FEED } from './public.ts';
import { PROTOCOL_VERSION } from './vocabulary.ts';

export interface LiveCards {
  edition: string;
  enabled: boolean;
  /** Journal sequence that started this run. Reject late deliveries after a pause and restart. */
  since: number;
  /** Distinct printed numbers seen, including any subsequently excluded. */
  seen: number[];
  /** Active numbers filled between phone observations, until observed or removed. */
  inferred?: number[];
  /** A phone can never undo a manual exclusion. */
  excluded: number[];
}

/** Cumulative for this Game. The link can replay it after either socket reconnects. */
export interface FollowedCards {
  v: typeof PROTOCOL_VERSION;
  type: 'cloud.followed';
  edition: string;
  gameId: string;
  since: number;
  cards: number[];
}

export function arePhoneCards(ids: unknown): ids is number[] {
  return Array.isArray(ids) && ids.length <= PUBLIC_FEED.maxCardNumber &&
    ids.every((id) => Number.isInteger(id) && id > 0 && id <= PUBLIC_FEED.maxCardNumber);
}

export function isFollowedCards(message: unknown): message is FollowedCards {
  if (!message || typeof message !== 'object') return false;
  const m = message as Partial<FollowedCards>;
  return m.v === PROTOCOL_VERSION && m.type === 'cloud.followed' && typeof m.gameId === 'string' &&
    typeof m.edition === 'string' && Number.isSafeInteger(m.since) && arePhoneCards(m.cards);
}

/** Fill at most four missing printed numbers. Only genuine observations anchor a span.
 * An exclusion or break in the printed type interrupts the run. */
export function supportedCards(ids: readonly number[], blocked: readonly number[], typeOf: (id: number) => string | undefined): number[] {
  const skip = new Set(blocked);
  const supported = new Set<number>();
  let previous: number | undefined;
  for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
    const type = typeOf(id);
    if (!type || skip.has(id)) {
      previous = undefined;
      continue;
    }
    if (previous !== undefined && id - previous <= 5) {
      let start = previous;
      while (start < id && !skip.has(start) && typeOf(start) === type) start++;
      if (start === id) for (let n = previous; n <= id; n++) supported.add(n);
    }
    previous = id;
  }
  return [...supported];
}

/** Replay the exact additions without a printed catalogue. Old entries admitted every non-deferred observation. */
export function includeFollowed(live: LiveCards, ranges: string, ids: readonly number[], added: readonly number[]) {
  const seen = new Set(live.seen);
  const excluded = new Set(live.excluded);
  const inPlay = new Set(parseCardRanges(ranges));
  const before = inPlay.size;
  for (const id of ids) seen.add(id);
  const inferred = new Set(live.inferred);
  for (const id of ids) inferred.delete(id);
  for (const id of added) {
    if (excluded.has(id) || inPlay.has(id)) continue;
    inPlay.add(id);
    if (!seen.has(id)) inferred.add(id);
  }
  const liveCards = { ...live, seen: [...seen].sort((a, b) => a - b) };
  if (inferred.size) liveCards.inferred = [...inferred].sort((a, b) => a - b);
  else delete liveCards.inferred;
  return {
    liveCards,
    cardsInPlay: before === inPlay.size ? ranges : formatCardRanges([...inPlay].sort((a, b) => a - b)),
  };
}
