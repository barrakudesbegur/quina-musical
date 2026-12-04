// The song pushes (the user, 4 Dec 2026, packages/protocol/song-push.ts): at a landing the laptop journalled, the
// GameRoom pushes to every phone that opted in (song-links.ts) and holds a card that plays the round and has the song on
// the round's side. The cards come from the printed cards' own file, cards.json (the deploy copies the night's
// repertoire's to dist/cards/, scripts/assets.ts), read once per wake through the assets binding, as card-types.json
// is (card-types.ts). Only the fresh landings push (`freshMs`): a journal catching up after an outage stays quiet.
//
// Every matching phone gets its push, once, in the order the songs landed (the lead, 4 Dec: no share left out):
// - A fresh landing is queued in the GameRoom's SQLite in the same transaction as the journal entries that carry it
//   (`queuedLandings`), so a crash or a deploy never loses it.
// - SongPushRoom.drain sends the queue in landing order, to each landing's phones in subscription id order, six at a
//   time (Workers' six simultaneous connections), and keeps a cursor (the last phone done) after each six: a drain
//   that stops (out of its subrequest budget, or the room restarting) resumes after it. Only a stop in the middle of six
//   can send those (at most six) again; their Topic and tag then replace the first where it wasn't shown yet.
// - Each drain spends at most `subrequestsPerDrain` subrequests (pushes, their retries, D1): on Workers Paid an
//   invocation may make 10,000 (developers.cloudflare.com/workers/platform/limits, «Subrequests»), and the GameRoom's
//   own work needs some. Out of budget, it asks for the alarm at once and the alarm's drain goes on with a fresh one.
// - A push is tried again only when its service answered 429 or 5xx (it surely didn't take it), never after no answer.
// Who gets one is pure (songTargets).
import * as z from 'zod';
import { DEFAULT_SIDE, defaultCardType, type JournalEntry, type PublicState } from '@quina/protocol';
import { buildSongPush } from '../../../../packages/protocol/song-push.ts';
import { pushTopic, sendPush, type PushResult, type VapidSigner } from './push-send.ts';
import { SONG_PUSHES } from './song-config.ts';

/** One phone's song pushes (D1's song_links, song-links.ts). */
export interface SongLink {
  /** The endpoint's SHA-256, base64url (subscriptionId). */
  subId: string;
  edition: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  cards: number[];
  /** Made or renewed by the phone (written at most every touchEveryMs). */
  usedAtMs: number;
}

/** What a landing needs of the links (song-links.ts SongLinkStore). */
export interface SongLinks {
  /** The edition's links used within the idle time. */
  live(edition: string, nowMs: number): Promise<SongLink[]>;
  /** A link gone: whether there was one. */
  remove(subId: string): Promise<boolean>;
}

/** Where the static file is served (the Worker's assets, as phones fetch it). */
export const CARDS_PATH = '/cards/cards.json';

/** What a landing needs of the printed cards: each card's type and its songs by side, and the songs' titles. */
export interface CardSongs {
  cards: ReadonlyMap<number, { type: string; sides: ReadonlyMap<number, ReadonlySet<number>> }>;
  titles: ReadonlyMap<number, string>;
}

const Song = z.union([z.int(), z.looseObject({ id: z.int(), title: z.string().optional() })]);
const Lines = z.array(z.array(Song));
const CardsFile = z.array(
  z.looseObject({
    id: z.int(),
    type: z.string(),
    sides: z.array(z.looseObject({ side: z.int(), lines: Lines })).optional(),
    lines: Lines.optional(),
  }),
);

/** cards.json (apps/cards' format: packages/ui/data/catalog.ts parseCards), or null when it isn't that. */
export function readCardSongs(json: unknown): CardSongs | null {
  const parsed = CardsFile.safeParse(json);
  if (!parsed.success) return null;
  const cards = new Map<number, { type: string; sides: Map<number, Set<number>> }>();
  const titles = new Map<number, string>();
  for (const card of parsed.data) {
    const sides = new Map<number, Set<number>>();
    for (const { side, lines } of card.sides ?? (card.lines ? [{ side: DEFAULT_SIDE, lines: card.lines }] : [])) {
      const ids = new Set<number>();
      for (const song of lines.flat()) {
        const id = typeof song === 'number' ? song : song.id;
        ids.add(id);
        if (typeof song !== 'number' && song.title !== undefined && !titles.has(id)) titles.set(id, song.title);
      }
      sides.set(side, ids);
    }
    cards.set(card.id, { type: card.type, sides });
  }
  return { cards, titles };
}

/** The round a landing counts in, as phones see it: the printed card type it plays and its side. */
export interface LandingRound {
  cardType: string;
  side: number;
}

/** The round of a landing, from the public state (an older cloud's round: its kind's defaults). */
export function landingRound(state: PublicState, round: number): LandingRound | null {
  const r = state.rounds.find((x) => x.number === round);
  return r ? { cardType: r.cardType ?? defaultCardType(r.kind), side: r.side ?? DEFAULT_SIDE } : null;
}

/** A phone to push, and its cards that hold the song in this round (in the order the phone sent them). */
export interface SongTarget {
  link: SongLink;
  cardIds: number[];
}

/** The phones with a card that plays this round (its type) and has the song on the round's side. */
export function songTargets(links: readonly SongLink[], cards: CardSongs, round: LandingRound, songId: number): SongTarget[] {
  return links.flatMap((link) => {
    const cardIds = link.cards.filter((id) => {
      const card = cards.cards.get(id);
      return card?.type === round.cardType && card.sides.get(round.side)?.has(songId) === true;
    });
    return cardIds.length > 0 ? [{ link, cardIds }] : [];
  });
}

/** The fresh landings of an upload: those the cloud hears within freshMs of their time (cloud clock). */
export function freshLandings(entries: readonly JournalEntry[], toCloudMs: (ms: number) => number, nowMs: number): Extract<JournalEntry, { kind: 'song.landed' }>[] {
  return entries.flatMap((e) => (e.kind === 'song.landed' && nowMs - toCloudMs(e.atMs) <= SONG_PUSHES.freshMs ? [e] : []));
}

/** A queued landing (the GameRoom's `song_push_queue`): the round's card type and side as the landing found them, and
 * the last phone (subscription id) already pushed: '' for none. */
export interface QueuedLanding {
  gameId: string;
  seq: number;
  cardType: string;
  side: number;
  songId: number;
  /** When it landed (the cloud's clock). */
  atMs: number;
  cursor: string;
}

/** The fresh landings of an upload as the queue keeps them, with their rounds from the public state after it. */
export function queuedLandings(entries: readonly JournalEntry[], state: PublicState, toCloudMs: (ms: number) => number, nowMs: number): QueuedLanding[] {
  return freshLandings(entries, toCloudMs, nowMs).flatMap((e) => {
    const round = landingRound(state, e.round);
    return round ? [{ gameId: e.gameId, seq: e.seq, cardType: round.cardType, side: round.side, songId: e.songId, atMs: toCloudMs(e.atMs), cursor: '' }] : [];
  });
}

/** The queue, kept by the GameRoom (its SQLite): the landings still to push, oldest first. */
export interface SongPushQueue {
  pending(): QueuedLanding[];
  /** The phones up to `cursor` (subscription ids, in order) have had this landing's push. */
  advance(landing: QueuedLanding, cursor: string): void;
  done(landing: QueuedLanding): void;
}

export interface SongPushDeps {
  /** The phones' links (D1). */
  store: SongLinks;
  queue: SongPushQueue;
  edition: string;
  /** The player's origin (https://quina.barrakudesbegur.org): the push's tap opens it; null: no song pushes. */
  origin: string | null;
  fetchAsset(path: string): Promise<Response>;
  /** The VAPID identity, or null while pushes are off. */
  signer(): Promise<VapidSigner | null>;
  send(link: SongLink, message: string, topic: string, signer: VapidSigner): Promise<PushResult>;
  /** Ask for the alarm now: the queue isn't empty and this drain's budget is spent. */
  later(): void;
  now(): number;
  log(kind: string, line: string): void;
  /** Subrequests one drain may make (SONG_PUSHES.subrequestsPerDrain; tests set fewer). */
  budget?: number;
}

/** Subrequests one push may take (a try and its one retry). */
const PER_PUSH = 2;

/** The GameRoom's song pushes: cards.json once per wake, then the queue, drained in landing order. */
export class SongPushRoom {
  private readonly deps: SongPushDeps;
  private cards: Promise<CardSongs | null> | null = null;
  private running: Promise<void> | null = null;

  constructor(deps: SongPushDeps) {
    this.deps = deps;
  }

  /** Push what the queue holds (one drain at a time: a call during one waits for it). Never throws. */
  drain(): Promise<void> {
    this.running ??= this.run()
      .catch((error: unknown) => {
        this.deps.log('song push', `song pushes failed: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  private async run(): Promise<void> {
    let left = this.deps.budget ?? SONG_PUSHES.subrequestsPerDrain;
    const { queue, store, origin } = this.deps;
    const signer = await this.deps.signer();
    const cards = await this.cardSongs();
    for (;;) {
      const landing = queue.pending()[0];
      if (!landing) return;
      // Pushes off, the cards unreadable, or a landing gone stale while it waited: nothing to send for it.
      if (signer === null || origin === null || cards === null || this.deps.now() - landing.atMs > SONG_PUSHES.staleMs) {
        queue.done(landing);
        continue;
      }
      if (left < 1 + PER_PUSH) {
        this.deps.later();
        return;
      }
      const links = await store.live(this.deps.edition, this.deps.now());
      left -= 1;
      const targets = songTargets(links, cards, landing, landing.songId)
        .filter((t) => t.link.subId > landing.cursor)
        .sort((a, b) => (a.link.subId < b.link.subId ? -1 : 1));
      const title = cards.titles.get(landing.songId) ?? `Cançó ${String(landing.songId)}`;
      const topic = await pushTopic(`song:${this.deps.edition}`);
      for (let i = 0; i < targets.length; i += SONG_PUSHES.concurrency) {
        const six = targets.slice(i, i + SONG_PUSHES.concurrency);
        // The pushes, and a D1 delete for each that may come back gone.
        if (left < six.length * (PER_PUSH + 1)) {
          this.deps.later();
          return;
        }
        left -= six.length * (PER_PUSH + 1);
        const results = await Promise.all(
          six.map(async (target) => {
            const message = buildSongPush({ songId: landing.songId, title, cardIds: target.cardIds, atMs: landing.atMs }, origin, this.deps.edition);
            return [target.link, await this.deps.send(target.link, JSON.stringify(message), topic, signer)] as const;
          }),
        );
        for (const [link, result] of results) {
          if (result.outcome === 'gone' || result.outcome === 'invalid') await store.remove(link.subId);
          else if (result.outcome !== 'sent') this.deps.log('song push', `a song push: ${result.outcome} (${result.status === null ? 'no answer' : String(result.status)})`);
        }
        const last = six.at(-1);
        if (last) queue.advance(landing, last.link.subId);
      }
      queue.done(landing);
    }
  }

  private cardSongs(): Promise<CardSongs | null> {
    this.cards ??= (async () => {
      try {
        const response = await this.deps.fetchAsset(CARDS_PATH);
        return response.ok ? readCardSongs(await response.json()) : null;
      } catch {
        return null;
      }
    })();
    return this.cards;
  }
}

/** The site's own origin from the VAPID subject (wrangler.jsonc: https://quina.barrakudesbegur.org), or null for any
 * other subject (a mailto:): a push's tap needs the player's address. */
export function siteOrigin(subject: string): string | null {
  try {
    const url = new URL(subject);
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

/** One song push: tried again only when its service answered 429 or 5xx (never twice on the phone). */
export function sendSongPush(link: SongLink, message: string, topic: string, signer: VapidSigner): Promise<PushResult> {
  return sendPush(link, message, { ttlSec: SONG_PUSHES.ttlSec, urgency: 'high', topic }, signer, undefined, 'answered');
}
