// Web Push's cryptography on WebCrypto, so it runs in the Worker (and in Node for the tests):
// - VAPID (RFC 8292): an ES256 JWT naming the push service's origin, signed with the cloud's P-256 key, sent as
//   `Authorization: vapid t=<jwt>, k=<public key>`.
// - Message encryption (RFC 8291 with RFC 8188's `aes128gcm`): ECDH between a fresh key pair and the subscription's
//   p256dh key, mixed with its auth secret, then one AES-128-GCM record behind an 86-byte header.
// Checked against both RFCs' worked examples (test/node/push-crypto.test.ts). No library: the maintained ones either
// still send the legacy `aesgcm` coding or take no salt and key pair, which the RFC's known answer needs.

/** The P-256 curve, for ECDH (encryption) and ECDSA (VAPID). */
const P256 = 'P-256';

/** RFC 8291 §4: one record; the header is salt (16) + record size (4) + key id length (1) + the 65-byte key. */
const SALT_BYTES = 16;
const AUTH_SECRET_BYTES = 16;
const PUBLIC_KEY_BYTES = 65;
const HEADER_BYTES = SALT_BYTES + 4 + 1 + PUBLIC_KEY_BYTES;
/** The record size the header announces: the most a push service must take (RFC 8030 §7.2). */
export const RECORD_SIZE = 4096;
/** The longest plaintext one 4,096-byte record holds: 4096 − 86 (header) − 16 (tag) − 1 (the 0x02 delimiter). */
export const MAX_PLAINTEXT_BYTES = RECORD_SIZE - HEADER_BYTES - 16 - 1;
/** RFC 8292 §2: a token may not live more than 24 h after the request. */
const MAX_JWT_LIFETIME_SEC = 24 * 60 * 60;

const encoder = new TextEncoder();

/** A string's UTF-8, in bytes of their own (WebCrypto's typings want an ArrayBuffer behind them). */
function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(encoder.encode(text));
}

/** base64url without padding (RFC 4648 §5), as Web Push writes keys, salts and JWTs. */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** The bytes of base64url text (padding optional), or null when it isn't base64url. */
export function base64UrlDecode(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(text)) return null;
  const plain = text.replace(/=+$/, '');
  if (plain.length % 4 === 1) return null;
  let binary: string;
  try {
    binary = atob(plain.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Whether these are an uncompressed P-256 point's bytes (65, starting 0x04), as p256dh keys and VAPID public keys are. */
export function isUncompressedPoint(bytes: Uint8Array): boolean {
  return bytes.length === PUBLIC_KEY_BYTES && bytes[0] === 0x04;
}

/** A subscription's keys, decoded: the browser's ECDH public key and its 16-byte auth secret. */
export interface PushKeys {
  p256dh: Uint8Array<ArrayBuffer>;
  auth: Uint8Array<ArrayBuffer>;
}

/** The keys of a `PushSubscription.toJSON()`, decoded and checked, or null. */
export function decodePushKeys(keys: { p256dh: string; auth: string }): PushKeys | null {
  const p256dh = base64UrlDecode(keys.p256dh);
  const auth = base64UrlDecode(keys.auth);
  if (!p256dh || !auth || !isUncompressedPoint(p256dh) || auth.length !== AUTH_SECRET_BYTES) return null;
  return { p256dh, auth };
}

/**
 * Whether a p256dh key is a point on P-256, as WebCrypto imports it: 65 bytes starting 0x04 can still be off the curve,
 * and such a key fails only when a push is encrypted for it. Checked when a subscription is stored.
 */
export async function isOnCurve(p256dh: Uint8Array<ArrayBuffer>): Promise<boolean> {
  try {
    await crypto.subtle.importKey('raw', p256dh, { name: 'ECDH', namedCurve: P256 }, true, []);
    return true;
  } catch {
    return false;
  }
}

/** An ECDH key pair (Workers' typings have no CryptoKeyPair). */
export interface EcdhKeyPair {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

/** The application server's side of one message: its ECDH key pair and the salt (both fresh for every message). */
export interface SenderSecrets {
  keyPair: EcdhKeyPair;
  salt: Uint8Array<ArrayBuffer>;
}

/** A fresh ECDH key pair and salt for one message (RFC 8291 §3.1, §3.4). */
export async function freshSenderSecrets(): Promise<SenderSecrets> {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: P256 }, false, ['deriveBits']);
  if (!('privateKey' in keyPair)) throw new Error('ECDH gave a single key, not a pair');
  return { keyPair, salt: crypto.getRandomValues(new Uint8Array(SALT_BYTES)) };
}

/** The intermediate values RFC 8291 §3.4 derives (Appendix A lists them for its example). */
export interface DerivedKeys {
  ecdhSecret: Uint8Array<ArrayBuffer>;
  ikm: Uint8Array<ArrayBuffer>;
  cek: Uint8Array<ArrayBuffer>;
  nonce: Uint8Array<ArrayBuffer>;
}

/** RFC 8291 §3.3–3.4: the content encryption key and nonce for one message. */
export async function deriveKeys(keys: PushKeys, sender: SenderSecrets, senderPublic: Uint8Array<ArrayBuffer>): Promise<DerivedKeys> {
  const uaPublic = await crypto.subtle.importKey('raw', keys.p256dh, { name: 'ECDH', namedCurve: P256 }, true, []);
  // Workers' types name the ECDH member `$public`; the runtime, like every other, reads `public`.
  const ecdh = { name: 'ECDH', public: uaPublic };
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(ecdh, sender.keyPair.privateKey, 256));
  // key_info = "WebPush: info" || 0x00 || ua_public || as_public
  const keyInfo = concat(utf8('WebPush: info\0'), keys.p256dh, senderPublic);
  const ikm = await hkdf(keys.auth, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(sender.salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sender.salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  return { ecdhSecret, ikm, cek, nonce };
}

/**
 * One push message's body (RFC 8291, `aes128gcm`): the header (salt, record size, the sender's public key as the key
 * id), then the plaintext with its 0x02 delimiter, sealed with AES-128-GCM. `sender` defaults to fresh secrets; the tests
 * pass the RFC's.
 */
export async function encryptPushMessage(plaintext: Uint8Array, keys: PushKeys, sender?: SenderSecrets): Promise<Uint8Array<ArrayBuffer>> {
  if (plaintext.length > MAX_PLAINTEXT_BYTES) throw new Error(`a push message holds at most ${String(MAX_PLAINTEXT_BYTES)} bytes, not ${String(plaintext.length)}`);
  const secrets = sender ?? (await freshSenderSecrets());
  const senderPublic = await exportRaw(secrets.keyPair.publicKey);
  const { cek, nonce } = await deriveKeys(keys, secrets, senderPublic);
  const key = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plaintext, Uint8Array.of(0x02))));
  return concat(encryptionHeader(secrets.salt, senderPublic), sealed);
}

/** RFC 8188 §2.1: salt, the record size as a 32-bit big-endian number, the key id's length and the key id. */
function encryptionHeader(salt: Uint8Array, senderPublic: Uint8Array): Uint8Array {
  const header = new Uint8Array(HEADER_BYTES);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(SALT_BYTES, RECORD_SIZE);
  header[SALT_BYTES + 4] = PUBLIC_KEY_BYTES;
  header.set(senderPublic, SALT_BYTES + 5);
  return header;
}

/** HKDF-SHA-256 (RFC 5869) of `length` bytes. */
async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** The cloud's VAPID key pair, as stored: base64url of the 65-byte public point and of the 32-byte private scalar. */
export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/** A new VAPID key pair (scripts/vapid-keys.ts makes the deploy's). */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: P256 }, true, ['sign', 'verify']);
  if (!('privateKey' in pair)) throw new Error('ECDSA gave a single key, not a pair');
  const publicKey = base64UrlEncode(await exportRaw(pair.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  if (jwk instanceof ArrayBuffer || typeof jwk.d !== 'string') throw new Error('the private key did not export as a JWK');
  return { publicKey, privateKey: jwk.d };
}

/** The VAPID signing key from the stored pair, or null when the pair is malformed. */
export async function importVapidKey(keys: VapidKeys): Promise<CryptoKey | null> {
  const point = base64UrlDecode(keys.publicKey);
  const d = base64UrlDecode(keys.privateKey);
  if (point === null || !isUncompressedPoint(point) || d?.length !== 32) return null;
  const jwk = { kty: 'EC', crv: P256, x: base64UrlEncode(point.slice(1, 33)), y: base64UrlEncode(point.slice(33)), d: keys.privateKey, ext: false };
  try {
    return await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: P256 }, false, ['sign']);
  } catch {
    return null;
  }
}

export interface VapidClaims {
  /** The push service's origin (RFC 8292 §2: the push resource URL's). */
  aud: string;
  /** Expiry, in seconds: at most 24 h after the request. */
  exp: number;
  /** Contact for the push service: an https: or mailto: URI (§2.1). */
  sub: string;
}

/** The JWT's two first parts, `base64url(header).base64url(claims)`: what ES256 signs. */
export function vapidSigningInput(claims: VapidClaims): string {
  const part = (value: unknown) => base64UrlEncode(utf8(JSON.stringify(value)));
  return `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: claims.aud, exp: claims.exp, sub: claims.sub })}`;
}

/** A signed VAPID JWT. WebCrypto's ECDSA signature is already JWS's r‖s form (RFC 7518 §3.4). */
export async function vapidJwt(claims: VapidClaims, key: CryptoKey, nowSec: number): Promise<string> {
  if (claims.exp > nowSec + MAX_JWT_LIFETIME_SEC) throw new Error('a VAPID token may not outlive 24 hours');
  const input = vapidSigningInput(claims);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(input));
  return `${input}.${base64UrlEncode(new Uint8Array(signature))}`;
}

/** RFC 8292 §3: the Authorization header value. */
export function vapidAuthorization(jwt: string, publicKey: string): string {
  return `vapid t=${jwt}, k=${publicKey}`;
}

/** A public key's raw bytes (the uncompressed point). */
export async function exportRaw(key: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  const raw = await crypto.subtle.exportKey('raw', key);
  if (!(raw instanceof ArrayBuffer)) throw new Error('the key did not export as raw bytes');
  return new Uint8Array(raw);
}

/** Some byte arrays, one after the other. */
function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
