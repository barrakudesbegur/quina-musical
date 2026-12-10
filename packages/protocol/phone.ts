// What a phone sends the cloud on the public feed (public.ts), and the only thing it sends: one `phone.qrOpened` when it
// opens one of the venue's printed QRs (`/26/t/<code>`, the edition's QR map, D601). The cloud keeps each as one row of
// the activity log (activity.ts, tools/activity/README.md), so the analysis after the night can tell which printed QR
// brought players in (U303; the user, 10 Dec 2026: "U303 yes").
//
// Anonymous, as the whole activity log is: never a card number, a name, a typed place, a phone id or anything that tells
// one phone from another; counts and kinds only. The cloud copies only the fields checked here, never the socket's cards.
// An older cloud ignores whatever a phone sends (it only counts it), so a newer phone breaks nothing there; an older
// phone sends nothing.
import { PROTOCOL_VERSION, type ProtocolVersion } from './vocabulary.ts';

export const PHONE_MESSAGES = Object.freeze({
  /** The longest message the cloud reads, as JSON text (one is about 300 bytes); a longer one is ignored. */
  maxBytes: 2_048,
  /**
   * `phone.qrOpened` messages one feed connection may send: the cloud stores no more from it, and the phone holds no more
   * for its connection. A phone opens one printed QR per page load (the address then settles on the home, so a reload
   * opens none), so one is all a working phone sends; the rest is headroom.
   */
  qrOpenedPerConnection: 3,
});

/** A printed QR's code as the map writes it (lowercase letters, digits and dashes) and the table link reads it. */
const CODE_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
/** A kind, as the map's (`table`, `menu`, `outside`, `spare`) and a later one would be. */
const WORD_RE = /^[a-z][A-Za-z]{0,23}$/;
const TABLE_ID_RE = /^[0-9a-z]{1,16}$/;
const EDITION_RE = /^\d{2}$/;
/** The longest label the cloud keeps (the map's are «A1», «Exterior»). */
const LABEL_MAX = 40;

/** The phone opened a printed QR. */
export interface PhoneQrOpened {
  v: ProtocolVersion;
  type: 'phone.qrOpened';
  /** The edition the code is printed for ('26'). */
  edition: string;
  /** The printed code, lowercase ('a1', 'fora-2', 'preus-barra'). */
  code: string;
  /**
   * What the map says it opens: `table`, `menu`, `outside` or `spare` (a later kind passes). Not `kind`: an activity
   * row's `kind` is the row's own ('phone.qrOpened').
   */
  qrKind: string;
  /** The label printed on its card ('A1', 'Exterior'); null for none. */
  label: string | null;
  /** A table's comandes id (orders carry it, so they join by table); null for the other kinds. */
  tableId: string | null;
  /** How long before the message went out the QR was opened (ms): about 0, unless the phone waited for its connection. */
  agoMs: number;
  /**
   * What the phone had saved for the app as it opened (the player's logic/storage.ts LoadOutcome): `fresh` (nothing: a
   * first visit in this browser), `kept`, `restored` (from the cards' cookie, an iPhone's Home Screen app),
   * `otherEdition` (last year's), `corrupt`.
   */
  savedData: string;
  /** Cards saved on the phone before it opened the QR: a count, never which. */
  cards: number;
  /** Where the player had said they were before it: a table, a typed place (never its words), or neither. */
  destination: 'table' | 'place' | null;
  /** The table saved before was this QR's own (a second scan, not a move); null unless both are tables. */
  sameTable: boolean | null;
  /** The page runs as the installed app (display-mode standalone). */
  standalone: boolean;
  /** The browser says the app is installed on this phone (Android Chrome only: false where it can't tell). */
  installed: boolean;
  /** Ordering was on as the phone opened it (the bar's corner showed). */
  ordering: boolean;
}

export type PhoneMessage = PhoneQrOpened;

/** A phone's message before it goes out: the feed adds `agoMs` as it sends it. */
export type PhoneReport = Omit<PhoneQrOpened, 'agoMs'>;

export type PhoneMessageCheck = { ok: true; message: PhoneMessage } | { ok: false; error: string };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);
const nullOr = <T>(value: unknown, test: (v: unknown) => v is T): value is T | null => value === null || test(value);
const isString = (v: unknown): v is string => typeof v === 'string';
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
const matches = (re: RegExp) => (v: unknown): v is string => typeof v === 'string' && re.test(v);
const isCount = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;

/**
 * Check a phone's message as the cloud reads it, field by field. The message it returns holds only these fields (a
 * field it doesn't know is dropped, never stored). Never throws.
 */
export function checkPhoneMessage(value: unknown): PhoneMessageCheck {
  if (!isRecord(value)) return { ok: false, error: 'not an object' };
  if (value['v'] !== PROTOCOL_VERSION) return { ok: false, error: `v must be ${PROTOCOL_VERSION}` };
  if (value['type'] !== 'phone.qrOpened') return { ok: false, error: `unknown type ${String(value['type'])}` };
  const { edition, code, qrKind, label, tableId, agoMs, savedData, cards, destination, sameTable, standalone, installed, ordering } = value;
  if (!matches(EDITION_RE)(edition)) return { ok: false, error: 'edition must be two digits' };
  if (!matches(CODE_RE)(code)) return { ok: false, error: 'code must be a printed code' };
  if (!matches(WORD_RE)(qrKind)) return { ok: false, error: 'qrKind must be a word' };
  if (!nullOr(label, isString) || (label !== null && (label.length === 0 || label.length > LABEL_MAX))) return { ok: false, error: `label must be 1–${LABEL_MAX} characters or null` };
  if (!nullOr(tableId, matches(TABLE_ID_RE))) return { ok: false, error: 'tableId must be a table id or null' };
  if (!isCount(agoMs, Number.MAX_SAFE_INTEGER)) return { ok: false, error: 'agoMs must be a duration' };
  if (!matches(WORD_RE)(savedData)) return { ok: false, error: 'savedData must be a word' };
  if (!isCount(cards, 999)) return { ok: false, error: 'cards must be a count' };
  if (destination !== null && destination !== 'table' && destination !== 'place') return { ok: false, error: 'destination must be table, place or null' };
  if (!nullOr(sameTable, isBoolean)) return { ok: false, error: 'sameTable must be a boolean or null' };
  if (!isBoolean(standalone) || !isBoolean(installed) || !isBoolean(ordering)) return { ok: false, error: 'standalone, installed and ordering must be booleans' };
  return {
    ok: true,
    message: { v: PROTOCOL_VERSION, type: 'phone.qrOpened', edition, code, qrKind, label, tableId, agoMs, savedData, cards, destination, sameTable, standalone, installed, ordering },
  };
}
