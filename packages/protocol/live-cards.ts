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

/** Cumulative since activation. The link can replay it after either socket reconnects. */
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

/** Shared by the engine and replay. A delayed observation never undoes a manual exclusion. */
export function includeFollowed(live: LiveCards, ranges: string, ids: readonly number[], deferred = false) {
  const seen = new Set(live.seen);
  const excluded = new Set(live.excluded);
  const inPlay = new Set(parseCardRanges(ranges));
  const before = inPlay.size;
  for (const id of ids) {
    seen.add(id);
    if (!deferred && !excluded.has(id)) inPlay.add(id);
  }
  return {
    liveCards: { ...live, seen: [...seen].sort((a, b) => a - b) },
    cardsInPlay: before === inPlay.size ? ranges : formatCardRanges([...inPlay].sort((a, b) => a - b)),
  };
}
