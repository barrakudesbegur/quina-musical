// The song pushes (the user, 4 Dec 2026, packages/protocol/song-push.ts): at a landing the laptop journalled, the
// GameRoom pushes to the phones that opted in (song-links.ts) and hold a card that plays the round and has the song on
// the round's side. The cards come from the printed cards' own file, cards.json (the deploy copies the night's
// repertoire's to dist/cards/, scripts/assets.ts), read once per wake through the assets binding, as card-types.json
// is (card-types.ts). Only the fresh landings push (`freshMs`): a journal catching up after an outage stays quiet.
// Who gets one is pure (songTargets, pickTargets); SongPushRoom sends them after the upload is stored (waitUntil).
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

/** At most `max` of them, a random share when there are more (`random` in [0, 1)). */
export function pickTargets<T>(targets: readonly T[], max: number, random: () => number): T[] {
  const all = [...targets];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = all[i];
    const b = all[j];
    if (a !== undefined && b !== undefined) [all[i], all[j]] = [b, a];
  }
  return all.slice(0, max);
}

/** The fresh landings of an upload: those the cloud hears within freshMs of their time (cloud clock). */
export function freshLandings(entries: readonly JournalEntry[], toCloudMs: (ms: number) => number, nowMs: number): Extract<JournalEntry, { kind: 'song.landed' }>[] {
  return entries.flatMap((e) => (e.kind === 'song.landed' && nowMs - toCloudMs(e.atMs) <= SONG_PUSHES.freshMs ? [e] : []));
}

export interface SongPushDeps {
  /** The phones' links (D1). */
  store: SongLinks;
  edition: string;
  /** The player's origin (https://quina.barrakudesbegur.org): the push's tap opens it; null: no song pushes. */
  origin: string | null;
  fetchAsset(path: string): Promise<Response>;
  /** The VAPID identity, or null while pushes are off. */
  signer(): Promise<VapidSigner | null>;
  send(link: SongLink, message: string, topic: string, signer: VapidSigner): Promise<PushResult>;
  random(): number;
  log(kind: string, line: string): void;
}

/** The GameRoom's song pushes: cards.json once per wake, then a push round per fresh landing. */
export class SongPushRoom {
  private readonly deps: SongPushDeps;
  private cards: Promise<CardSongs | null> | null = null;

  constructor(deps: SongPushDeps) {
    this.deps = deps;
  }

  /** The pushes for these landings (after the upload is stored); never throws. */
  async landed(landings: readonly Extract<JournalEntry, { kind: 'song.landed' }>[], state: PublicState, toCloudMs: (ms: number) => number): Promise<void> {
    if (landings.length === 0) return;
    try {
      const { origin } = this.deps;
      const signer = await this.deps.signer();
      if (signer === null || origin === null) return;
      const cards = await this.cardSongs();
      if (cards === null) return;
      const { store } = this.deps;
      const links = await store.live(this.deps.edition, Date.now());
      if (links.length === 0) return;
      for (const landing of landings) {
        const round = landingRound(state, landing.round);
        if (round === null) continue;
        const targets = pickTargets(songTargets(links, cards, round, landing.songId), SONG_PUSHES.maxPerLanding, () => this.deps.random());
        const title = cards.titles.get(landing.songId) ?? `Cançó ${String(landing.songId)}`;
        const topic = await pushTopic(`song:${this.deps.edition}`);
        const results = await Promise.allSettled(
          targets.map(async (target) => {
            const message = buildSongPush({ songId: landing.songId, title, cardIds: target.cardIds, atMs: toCloudMs(landing.atMs) }, origin, this.deps.edition);
            return [target.link, await this.deps.send(target.link, JSON.stringify(message), topic, signer)] as const;
          }),
        );
        for (const settled of results) {
          if (settled.status !== 'fulfilled') continue;
          const [link, result] = settled.value;
          if (result.outcome === 'gone' || result.outcome === 'invalid') await store.remove(link.subId);
          else if (result.outcome !== 'sent') this.deps.log('song push', `a song push: ${result.outcome} (${result.status === null ? 'no answer' : String(result.status)})`);
        }
      }
    } catch (error) {
      this.deps.log('song push', `song pushes failed: ${error instanceof Error ? error.message : String(error)}`);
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

/** One song push, sent once (SONG_PUSHES: a landing within the minute replaces it anyway). */
export function sendSongPush(link: SongLink, message: string, topic: string, signer: VapidSigner): Promise<PushResult> {
  return sendPush(link, message, { ttlSec: SONG_PUSHES.ttlSec, urgency: 'high', topic }, signer, undefined, 1);
}
