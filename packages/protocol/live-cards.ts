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

/**
 * Only a different observed number of the same printed type within three can support a card.
 * Check the whole Game, so a new observation can also admit an earlier, disconnected phone's card.
 * The result contains observed IDs only. It never fills the gap between a pair.
 */
export function supportedCards(ids: readonly number[], excluded: readonly number[], typeOf: (id: number) => string | undefined): number[] {
  const candidates = new Set(ids);
  for (const id of excluded) candidates.delete(id);
  return [...candidates].filter((id) => {
    const type = typeOf(id);
    if (!type) return false;
    for (let other = id - 3; other <= id + 3; other++) {
      if (other !== id && candidates.has(other) && typeOf(other) === type) return true;
    }
    return false;
  });
}

/** Replay the exact additions without a printed catalogue. Old entries admitted every non-deferred observation. */
export function includeFollowed(live: LiveCards, ranges: string, ids: readonly number[], added: readonly number[]) {
  const seen = new Set(live.seen);
  const excluded = new Set(live.excluded);
  const inPlay = new Set(parseCardRanges(ranges));
  const before = inPlay.size;
  for (const id of ids) seen.add(id);
  for (const id of added) if (seen.has(id) && !excluded.has(id)) inPlay.add(id);
  return {
    liveCards: { ...live, seen: [...seen].sort((a, b) => a - b) },
    cardsInPlay: before === inPlay.size ? ranges : formatCardRanges([...inPlay].sort((a, b) => a - b)),
  };
}
