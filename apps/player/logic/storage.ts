// The player's own data, kept only on the phone (localStorage), tagged with the edition: the cards they
// follow (each with its colour and optional name), their sound choice, Ara's Historial | Cartrons choice, and the
// round view of the current Game.
// - Data of another edition is wiped automatically (on load, and when the feed reports a new edition).
// - A new gameId (a rehearsal, then the real night) resets the round view and the song suggestion, never the cards.
// - The card list is also copied to a first-party cookie (logic/card-cookie.ts): an iPhone's Home Screen app starts
//   with empty storage but a copy of the cookies, so it restores the cards from there (D221).
// - Where the player is (D406, the table map): comandes's table id (from the table link `/26/t/<id>`, or picked on the
//   map) or a place typed in («Un altre lloc»), kept the same way, cookie copy included; ordering shows it and brings
//   orders there (apps/player/ordering/logic/table.ts).
// The transforms are pure; PlayerStorage is the thin I/O wrapper around a Storage and the cookie.
import { PLAYER_CONFIG } from '../config.ts';
import type { Destination } from '../ordering/logic/table.ts';
import { cardCookieClear, cardCookieWrite, readCardCookie, readCookiePlace, readCookieTable, type CookieScope } from './card-cookie.ts';
import { isTilesTaught, type TilesTaught } from './collapsed.ts';
import { isAraView, type AraView } from './tabs.ts';
import { isMotionChoice, type MotionChoice } from './motion.ts';

export const DATA_VERSION = 1;

export interface SavedCard {
  id: number;
  /** 1..cardColors: the --card-color-N token. */
  color: number;
  name: string | null;
  addedAtMs: number;
}

export interface PlayerData {
  v: typeof DATA_VERSION;
  edition: string;
  /** In the order they were added. */
  cards: SavedCard[];
  /** The player's own choice for interface sounds; null until they toggle (Admin's default applies). */
  sounds: boolean | null;
  /** How much moves on this phone (logic/motion.ts); null until they pick. Added within version 1, as `araView`. */
  motion: MotionChoice | null;
  /**
   * Ara's Historial | Cartrons switch, as the player last left it on this device; null until they tap it.
   * Added within version 1: older data simply has no choice yet (an additive field needs no new version).
   */
  araView: AraView | null;
  /**
   * How far this phone has been shown that a collapsed card's tile opens (T3: the peek, then the scribble until a tile
   * is tapped; logic/collapsed.ts `teachStep`); null until the peek. Added within version 1, as `araView`.
   */
  tilesTaught: TilesTaught | null;
  /**
   * The player hid the home's «Instal·la l'app» (Q22, 3 Dec: "maybe someone doesnt want to install, we should allow to
   * hide the button in the homescreen for him"): it never shows on the home again on this phone; Ajustos keeps its
   * row. Added within version 1, as `araView`: older data hasn't hidden it.
   */
  installHidden: boolean;
  /** One song notification suggestion per Game, independent of the notification settings. */
  songNoticeSeen: boolean;
  /** The Game the phone last followed. */
  gameId: string | null;
  /**
   * The player's table (D406): comandes's table id from the table link, or picked on the table map; null for none. Kept
   * across Games and comandes events (the «Assaig» rehearsal copies the venue map). Added within version 1, as `araView`.
   */
  table: string | null;
  /**
   * A place typed in instead of a table («Un altre lloc», at most 40 characters); null for none. Never set with
   * `table` (logic/table.ts `storedDestination`). Added within version 1: older data has none, so a table it holds
   * still reads as the player's table.
   */
  place: string | null;
}

/** A card's display name: the player's own name for it, else only its number («#123»). Never a generated name, such
 *  as its icon's (the user, 27 Nov): the icon is shown beside it, not read as its name. */
export const cardLabel = (card: Pick<SavedCard, 'id' | 'name'>): string => card.name ?? `#${card.id}`;

export const emptyData = (edition: string): PlayerData => ({ v: DATA_VERSION, edition, cards: [], sounds: null, motion: null, araView: null, tilesTaught: null, installHidden: false, songNoticeSeen: false, gameId: null, table: null, place: null });

/** A table id as it's kept: short lowercase letters and digits (comandes's isTableId checks it where it's used). */
const cleanTable = (table: unknown): string | null => (typeof table === 'string' && /^[0-9a-z]{1,16}$/.test(table) ? table : null);

/** A typed place's length on the phone («Un altre lloc»; comandes takes up to 80). */
export const PLACE_MAX = 40;

/** A typed place as it's kept and sent: spaces collapsed, trimmed, at most PLACE_MAX characters ('' for none). */
export function cleanPlace(text: string): string {
  return [...text.replace(/\s+/gu, ' ').trim()].slice(0, PLACE_MAX).join('').trim();
}

/** The table and the place as they're kept: a usable table wins, else a place with words in it, else neither. */
function keptSpot(table: unknown, place: unknown): Pick<PlayerData, 'table' | 'place'> {
  const id = cleanTable(table);
  if (id !== null) return { table: id, place: null };
  const words = typeof place === 'string' ? cleanPlace(place) : '';
  return { table: null, place: words === '' ? null : words };
}

/** `restored`: localStorage was empty, and the cards came back from the cookie's copy (an iPhone's Home Screen app). */
export type LoadOutcome = 'fresh' | 'kept' | 'restored' | 'otherEdition' | 'corrupt';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

const cleanName = (name: unknown): string | null => {
  if (typeof name !== 'string') return null;
  const t = name.replace(/\s+/g, ' ').trim().slice(0, PLAYER_CONFIG.maxNameLength);
  return t || null;
};

const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) >= PLAYER_CONFIG.cardIdMin && (id as number) <= PLAYER_CONFIG.cardIdMax;

/** Read stored data for this edition. Anything unreadable starts fresh; another edition's data is wiped. */
export function readData(raw: string | null, edition: string): { data: PlayerData; outcome: LoadOutcome } {
  if (raw === null) return { data: emptyData(edition), outcome: 'fresh' };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { data: emptyData(edition), outcome: 'corrupt' };
  }
  if (!isRec(json) || json.v !== DATA_VERSION || typeof json.edition !== 'string' || !Array.isArray(json.cards)) return { data: emptyData(edition), outcome: 'corrupt' };
  if (json.edition !== edition) return { data: emptyData(edition), outcome: 'otherEdition' };
  const cards: SavedCard[] = [];
  for (const c of json.cards) {
    if (!isRec(c) || !validId(c.id) || cards.some((o) => o.id === c.id)) continue;
    const color = Number.isInteger(c.color) && (c.color as number) >= 1 && (c.color as number) <= PLAYER_CONFIG.cardColors ? (c.color as number) : nextColor(cards);
    cards.push({ id: c.id, color, name: cleanName(c.name), addedAtMs: typeof c.addedAtMs === 'number' ? c.addedAtMs : 0 });
    if (cards.length >= PLAYER_CONFIG.maxCards) break;
  }
  return {
    data: {
      v: DATA_VERSION,
      edition,
      cards,
      sounds: typeof json.sounds === 'boolean' ? json.sounds : null,
      motion: isMotionChoice(json.motion) ? json.motion : null,
      araView: isAraView(json.araView) ? json.araView : null,
      tilesTaught: isTilesTaught(json.tilesTaught) ? json.tilesTaught : null,
      installHidden: json.installHidden === true,
      songNoticeSeen: json.songNoticeSeen === true,
      gameId: typeof json.gameId === 'string' ? json.gameId : null,
      ...keptSpot(json.table, json.place),
    },
    outcome: 'kept',
  };
}

/** The colour for a new card: the first --card-color-N no card uses yet, in order; once all are used, they cycle. */
export function nextColor(cards: readonly Pick<SavedCard, 'color'>[], colors = PLAYER_CONFIG.cardColors): number {
  const used = new Set(cards.map((c) => c.color));
  for (let n = 1; n <= colors; n++) if (!used.has(n)) return n;
  return (cards.length % colors) + 1;
}

/**
 * Can a card use this identity (icon and colour)? Each card gets its own while any is free; once all are
 * used (a phone can follow more cards than there are icons), any can repeat. `others` excludes the card itself.
 */
export function identityFree(others: readonly Pick<SavedCard, 'color'>[], identity: number, colors = PLAYER_CONFIG.cardColors): boolean {
  if (!Number.isInteger(identity) || identity < 1 || identity > colors) return false;
  const used = new Set(others.map((c) => c.color));
  return !used.has(identity) || used.size >= colors;
}

export type AddResult = { ok: true; data: PlayerData; card: SavedCard } | { ok: false; reason: 'invalid' | 'duplicate' | 'full' };

/** Adds a card with the identity the player picked, or the first free one when the pick isn't available. */
export function addCard(data: PlayerData, id: number, nowMs: number, identity?: number): AddResult {
  if (!validId(id)) return { ok: false, reason: 'invalid' };
  if (data.cards.some((c) => c.id === id)) return { ok: false, reason: 'duplicate' };
  if (data.cards.length >= PLAYER_CONFIG.maxCards) return { ok: false, reason: 'full' };
  const color = identity !== undefined && identityFree(data.cards, identity) ? identity : nextColor(data.cards);
  const card: SavedCard = { id, color, name: null, addedAtMs: nowMs };
  return { ok: true, data: { ...data, cards: [...data.cards, card] }, card };
}

/** Gives a card another identity, if no other card has it (or every identity is already in use). */
export function setIdentity(data: PlayerData, id: number, identity: number): PlayerData {
  const others = data.cards.filter((c) => c.id !== id);
  if (!data.cards.some((c) => c.id === id) || !identityFree(others, identity)) return data;
  return { ...data, cards: data.cards.map((c) => (c.id === id ? { ...c, color: identity } : c)) };
}

export type RenumberResult = { ok: true; data: PlayerData } | { ok: false; reason: 'invalid' | 'duplicate' | 'unknown' };

/**
 * The card's edit drawer gives it another number (a typo, or the QR of the right card): the card keeps its place, its
 * name and its icon. Refused when the number can't be a card's, is another of the player's cards, or isn't printed
 * (`printed`, once the catalogue has loaded).
 */
export function renumberCard(data: PlayerData, id: number, to: number, printed: { has(id: number): boolean } | null = null): RenumberResult {
  if (to === id) return { ok: true, data };
  if (!validId(to)) return { ok: false, reason: 'invalid' };
  if (data.cards.some((c) => c.id === to)) return { ok: false, reason: 'duplicate' };
  if (printed && !printed.has(to)) return { ok: false, reason: 'unknown' };
  if (!data.cards.some((c) => c.id === id)) return { ok: false, reason: 'invalid' };
  return { ok: true, data: { ...data, cards: data.cards.map((c) => (c.id === id ? { ...c, id: to } : c)) } };
}

export const removeCard = (data: PlayerData, id: number): PlayerData => ({ ...data, cards: data.cards.filter((c) => c.id !== id) });

/** Moves a card to place `to` (0-based, clamped) in the player's list: the home screen shows the cards in this order. */
export function moveCard(data: PlayerData, id: number, to: number): PlayerData {
  const from = data.cards.findIndex((c) => c.id === id);
  if (from < 0) return data;
  const place = Math.max(0, Math.min(data.cards.length - 1, Math.round(to)));
  if (place === from) return data;
  const cards = [...data.cards];
  const [card] = cards.splice(from, 1);
  cards.splice(place, 0, card);
  return { ...data, cards };
}

export const renameCard = (data: PlayerData, id: number, name: string): PlayerData => ({
  ...data,
  cards: data.cards.map((c) => (c.id === id ? { ...c, name: cleanName(name) } : c)),
});

export const setSounds = (data: PlayerData, on: boolean): PlayerData => ({ ...data, sounds: on });

export const setMotion = (data: PlayerData, motion: MotionChoice | null): PlayerData => (data.motion === motion ? data : { ...data, motion });

export const setAraView = (data: PlayerData, view: AraView): PlayerData => (data.araView === view ? data : { ...data, araView: view });

/** The phone has been shown that a tile opens this far (never back: `tapped` stays). */
export const setTilesTaught = (data: PlayerData, taught: TilesTaught): PlayerData =>
  data.tilesTaught === taught || data.tilesTaught === 'tapped' ? data : { ...data, tilesTaught: taught };

/** The home's «Instal·la l'app» hidden for good on this phone (Q22). */
export const setInstallHidden = (data: PlayerData): PlayerData => (data.installHidden ? data : { ...data, installHidden: true });

/** Where the player is: a table (a link's, the map's pick), a place typed in, or none. */
export const setDestination = (data: PlayerData, destination: Destination | null): PlayerData => {
  const next = destination === null ? keptSpot(null, null) : destination.kind === 'table' ? keptSpot(destination.tableId, null) : keptSpot(null, destination.place);
  return data.table === next.table && data.place === next.place ? data : { ...data, ...next };
};

/** The player's saved destination, as ordering reads it (a table id from before the map reads as a table). */
export function destinationOf(data: Pick<PlayerData, 'table' | 'place'>): Destination | null {
  if (data.table !== null) return { kind: 'table', tableId: data.table };
  return data.place === null ? null : { kind: 'place', place: data.place };
}

/** Interface sounds: the player's choice wins over Admin's default. */
export const soundsOn = (data: PlayerData, adminDefault: boolean): boolean => data.sounds ?? adminDefault;

/** The feed's Game: a different gameId is noted, never touching the cards. */
export function noteGame(data: PlayerData, gameId: string | null): PlayerData {
  if (gameId === null || gameId === data.gameId) return data;
  return { ...data, gameId, songNoticeSeen: false };
}

/** The feed's edition: a different one wipes everything (last year's cards are of no use). */
export function noteEdition(data: PlayerData, edition: string): { data: PlayerData; wiped: boolean } {
  if (!edition || edition === data.edition) return { data, wiped: false };
  return { data: emptyData(edition), wiped: true };
}

/** The Storage methods PlayerStorage uses (localStorage, or a Map-backed fake in tests and demos). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** An in-memory Storage: demos use it so they never touch the player's real cards. */
export class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** The page's cookies (document.cookie), or a fake in tests, and where ours lives. */
export interface CookieJarLike extends CookieScope {
  /** Every cookie the page sees, `a=1; b=2`. */
  read(): string;
  /** One `document.cookie = …` assignment. */
  write(assignment: string): void;
  /**
   * The page can see our cookie: it was loaded under its path. A page loaded elsewhere (the root, `/`) still writes it,
   * but never an empty list over a copy it can't see.
   */
  readonly readable: boolean;
}

/**
 * document.cookie, with our cookie under `path` (the app's home, '/26/'), if there is a document. `loadPath`: the path
 * the page was loaded at, before the address settled (the browser keeps it for document.cookie).
 */
export function documentCookies(path: string, loadPath: string): CookieJarLike | null {
  if (typeof document === 'undefined') return null;
  return {
    read: () => document.cookie,
    write: (assignment) => void (document.cookie = assignment),
    path,
    secure: location.protocol === 'https:',
    readable: loadPath.startsWith(path),
  };
}

/** The cards (and the table or place) kept in the cookie, as this edition's data (cleaned like any stored data), or null if it holds none. */
export function restoreFromCookie(cookies: string, edition: string, nowMs: number): PlayerData | null {
  const cards = readCardCookie(cookies, edition) ?? [];
  const table = readCookieTable(cookies, edition);
  const place = readCookiePlace(cookies, edition);
  if (!cards.length && table === null && place === null) return null;
  const raw = JSON.stringify({ ...emptyData(edition), cards: cards.map((c) => ({ ...c, addedAtMs: nowMs })), table, place });
  const { data } = readData(raw, edition);
  return data.cards.length || data.table !== null || data.place !== null ? data : null;
}

/** Loads and saves PlayerData. Storage and cookies may be missing or throw (private mode, quota): it never throws. */
export class PlayerStorage {
  private readonly storage: StorageLike | null;
  private readonly key: string;
  private readonly cookies: CookieJarLike | null;

  constructor(storage: StorageLike | null, key = PLAYER_CONFIG.storageKey, cookies: CookieJarLike | null = null) {
    this.storage = storage;
    this.key = key;
    this.cookies = cookies;
  }

  load(edition: string, nowMs = Date.now()): { data: PlayerData; outcome: LoadOutcome } {
    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
    } catch {
      raw = null;
    }
    if (raw === null) {
      const restored = this.cookies ? restoreFromCookie(this.readCookies(), edition, nowMs) : null;
      if (restored) {
        this.save(restored);
        return { data: restored, outcome: 'restored' };
      }
    }
    const result = readData(raw, edition);
    // Another edition's or unreadable data is replaced; kept data refreshes the cookie's copy (cards added before
    // the copy existed).
    if (result.outcome !== 'fresh') this.save(result.data);
    return result;
  }

  save(data: PlayerData): boolean {
    this.mirror(data);
    try {
      this.storage?.setItem(this.key, JSON.stringify(data));
      return Boolean(this.storage);
    } catch {
      return false;
    }
  }

  /** "Esborrar dades": forget everything of this app on this phone, the cookie's copy too. */
  clear(): void {
    try {
      this.storage?.removeItem(this.key);
    } catch {
      // nothing to clear
    }
    try {
      if (this.cookies) this.cookies.write(cardCookieClear(this.cookies));
    } catch {
      // no cookies here
    }
  }

  private readCookies(): string {
    try {
      return this.cookies?.read() ?? '';
    } catch {
      return '';
    }
  }

  /** The card list's (and the table's or place's) copy in the cookie (logic/card-cookie.ts). */
  private mirror(data: PlayerData): void {
    if (!this.cookies || (!this.cookies.readable && !data.cards.length && data.table === null && data.place === null)) return;
    try {
      this.cookies.write(cardCookieWrite(data.edition, data.cards, this.cookies, data.table, data.place));
    } catch {
      // no cookies here (a sandboxed page): localStorage still has them
    }
  }

  /** Is this the key another tab changed (a StorageEvent's key; null means the whole storage was cleared). */
  isOurKey(key: string | null): boolean {
    return key === null || key === this.key;
  }
}
