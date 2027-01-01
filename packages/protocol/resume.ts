// Plan B resume tokens (`resumeAt`, the state's `resume`): the round, its Shuffle seed and how far it got, as a
// short code a person can note on paper and type back in, e.g. `Q3N-4K7XM2P-17-S41-L12`:
//   Q<round><N|E|D> round number, then N (normal), E (especial, the special round) or D (the Desgraciat round)
//   <7 chars>      the Shuffle seed, Crockford base32 (no I, L, O or U; reading is case-insensitive and
//                  forgives O→0 and I/L→1)
//   <position>     the Queue index of the last counted song (−1 before the first)
//   S<song id>     that song, so the console can show it and the engine can check it (optional)
//   L<index>       where the Bingo climb started, if a Line was confirmed (optional)
//   A<attempts>    the Shuffle's draw number, when it is not 0 (optional)
//   T<card type>   the round's card type, when it is not its kind's default (optional; read in lowercase)
//   C<side>        the card's side the round plays, when it is not 1 (optional, D178: "cara")
import { DEFAULT_SIDE, defaultCardType, isCardTypeId, isSide, type RoundKind } from './vocabulary.ts';
import type { LiveCards } from './live-cards.ts';
import { formatCardRanges, parseCardRanges } from './ranges.ts';
import type { ResumeToken } from './events.ts';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const KIND_LETTER: Readonly<Record<RoundKind, string>> = { normal: 'N', special: 'E', desgraciat: 'D' };

/** A 32-bit seed as 7 Crockford base32 characters. */
export function seedCode(seed: number): string {
  let n = seed >>> 0;
  let out = '';
  for (let i = 0; i < 7; i++) {
    out = ALPHABET[n % 32] + out;
    n = Math.floor(n / 32);
  }
  return out;
}

/** The seed in a code from `seedCode`, or null when it isn't one. */
export function parseSeedCode(code: string): number | null {
  const clean = code.trim().toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{7}$/.test(clean)) return null;
  let n = 0;
  for (const ch of clean) n = n * 32 + ALPHABET.indexOf(ch);
  return n <= 0xffffffff ? n : null;
}

export type ResumePoint = Omit<ResumeToken, 'text'>;

export function formatResumeToken(t: ResumePoint): string {
  const parts = [`Q${t.round}${KIND_LETTER[t.kind]}`, seedCode(t.shuffleSeed), String(t.position)];
  if (t.lastSongId != null) parts.push(`S${t.lastSongId}`);
  if (t.lineConfirmedFrom != null) parts.push(`L${t.lineConfirmedFrom}`);
  if (t.shuffleAttempts) parts.push(`A${t.shuffleAttempts}`);
  if (t.cardType && t.cardType !== defaultCardType(t.kind)) parts.push(`T${t.cardType.toUpperCase()}`);
  if (t.side != null && t.side !== DEFAULT_SIDE) parts.push(`C${t.side}`);
  return parts.join('-');
}

/** A token's fields from its text (as `formatResumeToken` writes it, any case, spaces ignored), or null. */
export function parseResumeToken(text: string): ResumePoint | null {
  const parts = text.replace(/\s+/g, '').toUpperCase().split('-');
  const head = /^Q(\d{1,2})([NED])$/.exec(parts[0] ?? '');
  const shuffleSeed = parseSeedCode(parts[1] ?? '');
  // The position may be −1: "Q1N-XXXXXXX--1" splits into an empty part before "1".
  let rest = parts.slice(2);
  let position: number | null = null;
  if (rest[0] === '' && /^1$/.test(rest[1] ?? '')) {
    position = -1;
    rest = rest.slice(2);
  } else if (/^\d{1,3}$/.test(rest[0] ?? '')) {
    position = Number(rest[0]);
    rest = rest.slice(1);
  }
  if (!head || shuffleSeed == null || position == null) return null;
  const kind: RoundKind = head[2] === 'E' ? 'special' : head[2] === 'D' ? 'desgraciat' : 'normal';
  const point: ResumePoint = {
    round: Number(head[1]), kind, cardType: defaultCardType(kind),
    shuffleSeed, shuffleAttempts: 0, position, lastSongId: null, lineConfirmedFrom: null,
  };
  for (const part of rest) {
    const type = /^T([A-Z][A-Z0-9]*)$/.exec(part)?.[1]?.toLowerCase();
    if (type !== undefined) {
      if (!isCardTypeId(type)) return null;
      point.cardType = type;
      continue;
    }
    const m = /^([SLAC])(\d{1,4})$/.exec(part);
    if (!m) return null;
    const value = Number(m[2]);
    if (m[1] === 'C') {
      if (!isSide(value)) return null;
      point.side = value;
    } else if (m[1] === 'S') point.lastSongId = value;
    else if (m[1] === 'L') point.lineConfirmedFrom = value;
    else point.shuffleAttempts = value;
  }
  return point.round >= 1 ? point : null;
}

// Keep normal copies readable. Even alternating numbers across the entire printed
// domain fit in 2,500 hex digits, without making the command accept unbounded text.
function compactIds(ids: readonly number[]) {
  const ranges = formatCardRanges(ids).replaceAll(' ', '');
  if (ranges.length <= 2500) return ranges;
  const bits = new Uint8Array(2500);
  for (const id of ids) bits[id >> 2] = (bits[id >> 2] ?? 0) | 1 << (id % 4);
  return '~' + Array.from(bits, n => n.toString(16)).join('');
}

function expandIds(text: string): number[] {
  if (/^~[0-9a-f]{2500}$/.test(text)) {
    const ids: number[] = [];
    for (let id = 0; id <= 9999; id++) if (parseInt(text.charAt(1 + (id >> 2)), 16) & (1 << (id % 4))) ids.push(id);
    return ids;
  }
  if (text.length > 2500 || /\d{5}/.test(text)) throw new Error('Invalid recovery ranges');
  const ids = parseCardRanges(text);
  if (compactIds(ids) !== text) throw new Error('Invalid recovery ranges');
  return ids;
}

type DetectionCopy = Omit<LiveCards, 'since'>;

/** The paper code stays short. Only the private paste carries ranges and the detection
 * decision. Never copy a Game ID, activation number or any connection details. */
export function recoveryWithCards(code: string, shuffle: string, current: string, live?: DetectionCopy, spared: readonly number[] = []): string {
  const parts = [code, shuffle, current];
  if (live) parts.push(live.edition + (live.enabled ? '+' : '-'), compactIds(live.seen),
    compactIds(live.excluded), compactIds(live.inferred ?? []), compactIds(spared));
  return parts.join('|');
}

export function readRecoveryCards(raw: string) {
  const parts = raw.split('|');
  if (parts.length !== 3 && parts.length !== 8) return null;
  const [code, shuffle, current, activation] = parts;
  if (!code || shuffle === undefined || current === undefined) return null;
  const point = parseResumeToken(code);
  if (!point || formatResumeToken(point) !== code || (point.position >= 0) !== (point.lastSongId !== null)) return null;
  try {
    for (const ranges of [shuffle, current]) {
      if (ranges.length > 2000 || /\d{5}/.test(ranges)) return null;
      const ids = parseCardRanges(ranges);
      if (ids.includes(0) || (ranges && !ids.length)) return null;
    }
    const basic = { point, code, shuffle, current };
    if (parts.length === 3) return { ...basic, live: undefined, spared: undefined };
    if (!activation || !/^\d{2}[+-]$/.test(activation)) return null;
    const [seen, excluded, inferred, spared] = parts.slice(4).map(expandIds);
    if (!seen || !excluded || !inferred || !spared) return null;
    const active = new Set(parseCardRanges(current));
    const observed = new Set(seen);
    if (observed.has(0) || excluded.some(id => !id || active.has(id)) ||
        inferred.some(id => !active.has(id) || observed.has(id)) ||
        spared.some(p => point.kind !== 'desgraciat' || p > point.position)) return null;
    const live: DetectionCopy = { edition: activation.slice(0, 2), enabled: activation.endsWith('+'),
      seen, excluded, ...(inferred.length ? { inferred } : {}) };
    return { ...basic, live, spared };
  } catch {
    return null;
  }
}
