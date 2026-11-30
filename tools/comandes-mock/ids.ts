// Ids and tokens in comandes's formats (@comandes/domain › ids.ts): prefixed lowercase ULIDs (`ord_01kdgc…`), and
// tokens of a prefix and 32 Crockford base32 characters (`ct_…`). Seeded data gets stable ids derived from a name, so
// the README, the tests and the other agents can rely on them.
import { createHash, randomBytes } from 'node:crypto';

const CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz';

function base32(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD.charAt((buffer >> bits) & 31);
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += CROCKFORD.charAt((buffer << (5 - bits)) & 31);
  return out;
}

function ulid(timeMs: number, random: Uint8Array): string {
  let time = '';
  let rest = timeMs;
  for (let index = 0; index < 10; index += 1) {
    time = CROCKFORD.charAt(rest % 32) + time;
    rest = Math.floor(rest / 32);
  }
  return time + base32(random.subarray(0, 10));
}

/** A new id: `<prefix>_<ULID>` from the clock. */
export function newId(prefix: string, now: number): string {
  return `${prefix}_${ulid(now, randomBytes(10))}`;
}

/** A stable id for seeded data: the same name always gives the same id (a valid ULID, from a fixed time). */
export function seedId(prefix: string, name: string): string {
  const hash = createHash('sha256').update(`${prefix}:${name}`).digest();
  return `${prefix}_${ulid(Date.UTC(2026, 11, 27, 20), hash)}`;
}

/** A new token: `<prefix>_` and 32 base32 characters (160 random bits). */
export function newToken(prefix: string): string {
  return `${prefix}_${base32(randomBytes(20))}`;
}
