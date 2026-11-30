// Web Push's cryptography against the RFCs' worked examples: RFC 8291 §5 and Appendix A (message encryption, every
// intermediate value and the final body, byte for byte) and RFC 8292 §2.4 (the VAPID JWT and its key). WebCrypto in
// Node, the same API the Worker uses.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  base64UrlDecode,
  base64UrlEncode,
  decodePushKeys,
  deriveKeys,
  encryptPushMessage,
  exportRaw,
  generateVapidKeys,
  importVapidKey,
  MAX_PLAINTEXT_BYTES,
  vapidAuthorization,
  vapidJwt,
  vapidSigningInput,
  type PushKeys,
  type SenderSecrets,
} from '../../src/ordering/push-crypto.ts';
import { decryptPush } from '../support/push-browser.ts';

/** RFC 8291 §5 and Appendix A, with the line breaks and spaces removed. */
const RFC8291 = Object.freeze({
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  ecdhSecret: 'kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs',
  ikm: 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg',
  cek: 'oIhVW04MRdy2XN9CiKLxTg',
  nonce: '4h_95klXJ5E_qnoN',
  header: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
  /** §5: the whole body, header then ciphertext. */
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
});

/** RFC 8292 §2.4, Figures 1 and 2. */
const RFC8292 = Object.freeze({
  jwt: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1haWx0bzpwdXNoQGV4YW1wbGUuY29tIn0.i3CYb7t4xfxCDquptFOepC9GAu_HLGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA',
  k: 'BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs',
  claims: { aud: 'https://push.example.net', exp: 1453523768, sub: 'mailto:push@example.com' },
  x: 'DUfHPKLVFQzVvnCPGyfucbECzPDa7rWbXriLcysAjEc',
  y: 'F6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs',
});

function bytes(text: string): Uint8Array<ArrayBuffer> {
  const decoded = base64UrlDecode(text);
  if (!decoded) throw new Error(`not base64url: ${text}`);
  return decoded;
}

/** A P-256 private key from its scalar and public point, as a JWK (WebCrypto imports no raw private EC keys). */
function privateJwk(d: string, point: string) {
  const p = bytes(point);
  return { kty: 'EC', crv: 'P-256', d, x: base64UrlEncode(p.slice(1, 33)), y: base64UrlEncode(p.slice(33)) };
}

async function rfcSender(): Promise<SenderSecrets> {
  const privateKey = await crypto.subtle.importKey('jwk', privateJwk(RFC8291.asPrivate, RFC8291.asPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('raw', bytes(RFC8291.asPublic), { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  return { keyPair: { privateKey, publicKey }, salt: bytes(RFC8291.salt) };
}

const RFC_KEYS: PushKeys = { p256dh: bytes(RFC8291.uaPublic), auth: bytes(RFC8291.auth) };

describe('base64url', () => {
  it('round-trips without padding and refuses other alphabets', () => {
    for (const length of [0, 1, 2, 3, 16, 65]) {
      const data = Uint8Array.from({ length }, (_, i) => (i * 37 + 250) % 256);
      const text = base64UrlEncode(data);
      assert.doesNotMatch(text, /[+/=]/);
      assert.deepEqual(base64UrlDecode(text), data);
    }
    assert.deepEqual(base64UrlDecode('AQI='), Uint8Array.of(1, 2));
    assert.equal(base64UrlDecode('a+b/'), null);
    assert.equal(base64UrlDecode('abcde'), null);
    assert.equal(base64UrlDecode('ab cd'), null);
  });
});

describe('RFC 8291 message encryption', () => {
  it('derives every intermediate value of Appendix A', async () => {
    const derived = await deriveKeys(RFC_KEYS, await rfcSender(), bytes(RFC8291.asPublic));
    assert.equal(base64UrlEncode(derived.ecdhSecret), RFC8291.ecdhSecret);
    assert.equal(base64UrlEncode(derived.ikm), RFC8291.ikm);
    assert.equal(base64UrlEncode(derived.cek), RFC8291.cek);
    assert.equal(base64UrlEncode(derived.nonce), RFC8291.nonce);
  });

  it('produces §5’s body byte for byte: the 86-byte header, then the ciphertext', async () => {
    const body = await encryptPushMessage(bytes(RFC8291.plaintext), RFC_KEYS, await rfcSender());
    assert.equal(base64UrlEncode(body.slice(0, 86)), RFC8291.header);
    assert.equal(base64UrlEncode(body.slice(86)), RFC8291.ciphertext);
    assert.equal(base64UrlEncode(body), RFC8291.body);
    assert.equal(new TextDecoder().decode(bytes(RFC8291.plaintext)), 'When I grow up, I want to be a watermelon');
  });

  it('with fresh secrets, makes a body the receiver of §5 decrypts, different every time', async () => {
    const uaPrivate = await crypto.subtle.importKey('jwk', privateJwk(RFC8291.uaPrivate, RFC8291.uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const message = new TextEncoder().encode(JSON.stringify({ web_push: 8030, notification: { title: 'La 12 és llesta 🎉' } }));
    const first = await encryptPushMessage(message, RFC_KEYS);
    const second = await encryptPushMessage(message, RFC_KEYS);
    assert.notDeepEqual(first, second);
    assert.equal(first.length, 86 + message.length + 1 + 16);
    assert.deepEqual(await decryptPush(first, uaPrivate, RFC_KEYS), message);
    assert.deepEqual(await decryptPush(second, uaPrivate, RFC_KEYS), message);
  });

  it('holds at most 3,993 bytes in its one record', async () => {
    assert.equal(MAX_PLAINTEXT_BYTES, 3993);
    const full = await encryptPushMessage(new Uint8Array(MAX_PLAINTEXT_BYTES), RFC_KEYS);
    assert.equal(full.length, 4096);
    await assert.rejects(encryptPushMessage(new Uint8Array(MAX_PLAINTEXT_BYTES + 1), RFC_KEYS));
  });

  it('decodes a subscription’s keys, and refuses keys of the wrong size or shape', () => {
    assert.deepEqual(decodePushKeys({ p256dh: RFC8291.uaPublic, auth: RFC8291.auth }), RFC_KEYS);
    assert.equal(decodePushKeys({ p256dh: RFC8291.uaPublic.slice(0, -4), auth: RFC8291.auth }), null);
    assert.equal(decodePushKeys({ p256dh: base64UrlEncode(Uint8Array.of(0x02, ...new Uint8Array(64))), auth: RFC8291.auth }), null);
    assert.equal(decodePushKeys({ p256dh: RFC8291.uaPublic, auth: base64UrlEncode(new Uint8Array(15)) }), null);
    assert.equal(decodePushKeys({ p256dh: RFC8291.uaPublic, auth: 'not/base64url+' }), null);
  });
});

describe('RFC 8292 VAPID', () => {
  it('writes the header and claims exactly as §2.4’s token, and that token verifies with its key', async () => {
    const [header = '', claims = '', signature = ''] = RFC8292.jwt.split('.');
    assert.equal(vapidSigningInput(RFC8292.claims), `${header}.${claims}`);
    const point = bytes(RFC8292.k);
    assert.equal(base64UrlEncode(point.slice(1, 33)), RFC8292.x);
    assert.equal(base64UrlEncode(point.slice(33)), RFC8292.y);
    const key = await crypto.subtle.importKey('raw', point, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(signature), new TextEncoder().encode(`${header}.${claims}`));
    assert.equal(ok, true, 'WebCrypto reads the RFC’s r‖s signature: the JWS form vapidJwt writes');
  });

  it('signs a token its public key verifies, and says so in the Authorization header', async () => {
    const keys = await generateVapidKeys();
    assert.equal(bytes(keys.publicKey).length, 65);
    assert.equal(bytes(keys.privateKey).length, 32);
    const signer = await importVapidKey(keys);
    assert.ok(signer);
    const nowSec = 1_798_400_000;
    const claims = { aud: 'https://fcm.googleapis.com', exp: nowSec + 12 * 3600, sub: 'https://quina.barrakudesbegur.org' };
    const jwt = await vapidJwt(claims, signer, nowSec);
    const [header = '', body = '', signature = ''] = jwt.split('.');
    assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes(header))), { typ: 'JWT', alg: 'ES256' });
    assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes(body))), claims);
    assert.equal(bytes(signature).length, 64);
    const verifier = await crypto.subtle.importKey('raw', bytes(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifier, bytes(signature), new TextEncoder().encode(`${header}.${body}`)), true);
    assert.equal(vapidAuthorization(jwt, keys.publicKey), `vapid t=${jwt}, k=${keys.publicKey}`);
    await assert.rejects(vapidJwt({ ...claims, exp: nowSec + 24 * 3600 + 1 }, signer, nowSec));
  });

  it('refuses a malformed key pair', async () => {
    const keys = await generateVapidKeys();
    const other = await generateVapidKeys();
    assert.equal(await importVapidKey({ publicKey: keys.publicKey.slice(0, -2), privateKey: keys.privateKey }), null);
    assert.equal(await importVapidKey({ publicKey: keys.publicKey, privateKey: 'short' }), null);
    // A private scalar with another key's public point: WebCrypto checks the pair.
    assert.equal(await importVapidKey({ publicKey: other.publicKey, privateKey: keys.privateKey }), null);
  });

  it('exports a key’s raw point', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    assert.equal((await exportRaw(pair.publicKey)).length, 65);
  });
});
