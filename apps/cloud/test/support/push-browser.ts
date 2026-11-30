// A browser's side of Web Push, for the tests: a subscription's keys, and reading a push body back (RFC 8291 §3.4 from
// the user agent's end) as a browser would before its service worker sees the JSON. WebCrypto only (Node and workerd).
import { base64UrlEncode, exportRaw, type PushKeys } from '../../src/ordering/push-crypto.ts';

const utf8 = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(text));

export interface FakeBrowser {
  /** As `PushSubscription.toJSON()` gives it. */
  subscription: { endpoint: string; expirationTime: null; keys: { p256dh: string; auth: string } };
  /** The push body's plaintext, or a thrown error when it doesn't decrypt or its padding is wrong. */
  read(body: Uint8Array<ArrayBuffer>): Promise<Uint8Array>;
}

/** A new subscription at `endpoint`, with fresh keys. */
export async function fakeBrowser(endpoint: string): Promise<FakeBrowser> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  if (!('privateKey' in pair)) throw new Error('no key pair');
  const keys: PushKeys = { p256dh: await exportRaw(pair.publicKey), auth: crypto.getRandomValues(new Uint8Array(16)) };
  return {
    subscription: { endpoint, expirationTime: null, keys: { p256dh: base64UrlEncode(keys.p256dh), auth: base64UrlEncode(keys.auth) } },
    read: (body) => decryptPush(body, pair.privateKey, keys),
  };
}

/** What a user agent does with a push body: its header, the shared secrets, then AES-GCM and the 0x02 delimiter. */
export async function decryptPush(body: Uint8Array<ArrayBuffer>, uaPrivate: CryptoKey, keys: PushKeys): Promise<Uint8Array> {
  const salt = body.slice(0, 16);
  const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16);
  if (recordSize !== 4096 || body[20] !== 65) throw new Error(`header: record size ${recordSize}, key id length ${String(body[20])}`);
  const asPublicBytes = body.slice(21, 86);
  const asPublic = await crypto.subtle.importKey('raw', asPublicBytes, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  const ecdh = { name: 'ECDH', public: asPublic };
  const secret = new Uint8Array(await crypto.subtle.deriveBits(ecdh, uaPrivate, 256));
  const keyInfo = new Uint8Array([...utf8('WebPush: info\0'), ...keys.p256dh, ...asPublicBytes]);
  const ikm = await hkdf(keys.auth, secret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const padded = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, body.slice(86)));
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end--;
  if (padded[end] !== 0x02) throw new Error('no 0x02 padding delimiter');
  return padded.slice(0, end);
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}
