// The Standard Webhooks signer and verifier against the spec's own test vectors. The known answers come from the
// reference libraries in github.com/standard-webhooks/standard-webhooks at 4a8ee40c (23 Nov 2026):
// libraries/javascript/src/webhook.test.ts («sign function works», the binary payload, the multi-signature and
// malformed-signature lists) and libraries/rust/src/lib.rs (test_sign).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { signWebhook, verifyWebhook, WEBHOOK_TOLERANCE_SEC } from './webhooks.ts';

/** libraries/javascript/src/webhook.test.ts: the default secret, message id and payload, and «sign function works». */
const JS = Object.freeze({
  secret: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
  id: 'msg_p5jXN8AQM9LWM0D4loKWxJek',
  timestampSec: 1614265330,
  body: '{"test": 2432232314}',
  signature: 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
});

/** libraries/rust/src/lib.rs, test_sign. */
const RUST = Object.freeze({
  secret: 'whsec_C2FVsBQIhrscChlQIMV+b5sSYspob7oD',
  id: 'msg_27UH4WbU6Z5A5EzD8u03UvzRbpk',
  timestampSec: 1649367553,
  body: '{"email":"test@example.com","username":"test_user"}',
  signature: 'v1,tZ1I4/hDygAJgO5TYxiSd6Sd0kDW6hPenDe+bTa3Kkw=',
});

/** libraries/javascript/src/webhook.test.ts: every byte value (not UTF-8), signed by the Go library with JS's defaults. */
const BINARY = Object.freeze({ body: Uint8Array.from({ length: 256 }, (_, i) => i), signature: 'v1,sEcZ042G8Crqgxbybb3y0eDxQR3TcfYsk11I1XULhSI=' });

function headersOf(id: string, timestampSec: number, signature: string): Record<string, string> {
  return { 'webhook-id': id, 'webhook-timestamp': String(timestampSec), 'webhook-signature': signature };
}

void describe('signWebhook', () => {
  void it('matches the JavaScript library’s known answer', async () => {
    assert.equal(await signWebhook({ id: JS.id, timestampSec: JS.timestampSec, body: JS.body, secret: JS.secret }), JS.signature);
  });

  void it('matches the Rust library’s known answer', async () => {
    assert.equal(await signWebhook({ id: RUST.id, timestampSec: RUST.timestampSec, body: RUST.body, secret: RUST.secret }), RUST.signature);
  });

  void it('signs a binary body byte for byte', async () => {
    assert.equal(await signWebhook({ id: JS.id, timestampSec: JS.timestampSec, body: BINARY.body, secret: JS.secret }), BINARY.signature);
  });

  void it('signs a string as its UTF-8 bytes', async () => {
    const body = '{"test": "ünïcödé ✓"}';
    const asText = await signWebhook({ id: JS.id, timestampSec: JS.timestampSec, body, secret: JS.secret });
    const asBytes = await signWebhook({ id: JS.id, timestampSec: JS.timestampSec, body: new TextEncoder().encode(body), secret: JS.secret });
    assert.equal(asText, asBytes);
  });

  void it('refuses a secret without whsec_, or that is not base64, and a timestamp that is not whole seconds', async () => {
    await assert.rejects(signWebhook({ id: JS.id, timestampSec: JS.timestampSec, body: JS.body, secret: JS.secret.slice('whsec_'.length) }));
    await assert.rejects(signWebhook({ id: JS.id, timestampSec: JS.timestampSec, body: JS.body, secret: 'whsec_not base64!' }));
    await assert.rejects(signWebhook({ id: JS.id, timestampSec: JS.timestampSec, body: JS.body, secret: 'whsec_' }));
    await assert.rejects(signWebhook({ id: JS.id, timestampSec: 1.5, body: JS.body, secret: JS.secret }));
  });
});

void describe('verifyWebhook', () => {
  const at = JS.timestampSec;
  const good = headersOf(JS.id, at, JS.signature);

  void it('accepts the known answer, from a record or from Headers, whatever the names’ case', async () => {
    assert.deepEqual(await verifyWebhook({ headers: good, body: JS.body, secret: JS.secret, nowSec: at }), { ok: true });
    assert.deepEqual(await verifyWebhook({ headers: new Headers(good), body: JS.body, secret: JS.secret, nowSec: at }), { ok: true });
    const shouting = { 'Webhook-Id': JS.id, 'WEBHOOK-TIMESTAMP': String(at), 'Webhook-Signature': JS.signature };
    assert.deepEqual(await verifyWebhook({ headers: shouting, body: JS.body, secret: JS.secret, nowSec: at }), { ok: true });
    assert.deepEqual(await verifyWebhook({ headers: headersOf(RUST.id, RUST.timestampSec, RUST.signature), body: RUST.body, secret: RUST.secret, nowSec: RUST.timestampSec }), { ok: true });
    assert.deepEqual(await verifyWebhook({ headers: good, body: BINARY.body, secret: JS.secret, nowSec: at }), { ok: false, reason: 'badSignature' });
    assert.deepEqual(await verifyWebhook({ headers: headersOf(JS.id, at, BINARY.signature), body: BINARY.body, secret: JS.secret, nowSec: at }), { ok: true });
  });

  void it('accepts a list with other versions, wrong and malformed signatures in it (a secret’s rotation)', async () => {
    const multi = ['v1,Ceo5qEr07ixe2NLpvHk3FH9bwy/WavXrAFQ/9tdO6mc=', 'v2,Ceo5qEr07ixe2NLpvHk3FH9bwy/WavXrAFQ/9tdO6mc=', JS.signature, 'v1,Ceo5qEr07ixe2NLpvHk3FH9bwy/WavXrAFQ/9tdO6mc='].join(' ');
    assert.deepEqual(await verifyWebhook({ headers: headersOf(JS.id, at, multi), body: JS.body, secret: JS.secret, nowSec: at }), { ok: true });
    const malformed = ['v1', 'v1,not-base64!', JS.signature].join(' ');
    assert.deepEqual(await verifyWebhook({ headers: headersOf(JS.id, at, malformed), body: JS.body, secret: JS.secret, nowSec: at }), { ok: true });
  });

  void it('refuses the right signature under another version, and a partial one', async () => {
    const v2 = `v2,${JS.signature.slice(3)}`;
    assert.deepEqual(await verifyWebhook({ headers: headersOf(JS.id, at, v2), body: JS.body, secret: JS.secret, nowSec: at }), { ok: false, reason: 'badSignature' });
    for (const partial of ['v1,', 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE', 'v1,g0hM9SsE+OTP', 'v1,dawfeoifkpqwoekfpqoekf']) {
      assert.deepEqual(await verifyWebhook({ headers: headersOf(JS.id, at, partial), body: JS.body, secret: JS.secret, nowSec: at }), { ok: false, reason: 'badSignature' }, partial);
    }
  });

  void it('refuses any change to the body, the id or the timestamp, and another secret', async () => {
    const refused = { ok: false, reason: 'badSignature' };
    assert.deepEqual(await verifyWebhook({ headers: good, body: '{"test": 2432232315}', secret: JS.secret, nowSec: at }), refused);
    assert.deepEqual(await verifyWebhook({ headers: good, body: `${JS.body} `, secret: JS.secret, nowSec: at }), refused);
    assert.deepEqual(await verifyWebhook({ headers: { ...good, 'webhook-id': `${JS.id}x` }, body: JS.body, secret: JS.secret, nowSec: at }), refused);
    assert.deepEqual(await verifyWebhook({ headers: { ...good, 'webhook-timestamp': String(at + 1) }, body: JS.body, secret: JS.secret, nowSec: at }), refused);
    assert.deepEqual(await verifyWebhook({ headers: good, body: JS.body, secret: RUST.secret, nowSec: at }), refused);
    // The Rust library's negative case: a signature that isn't this payload's.
    const wrong = headersOf(RUST.id, RUST.timestampSec, 'v1,R3PTzyfHASBKHH98a7yexTwaJ4yNIcGhFQc1yuN+BPU=');
    assert.deepEqual(await verifyWebhook({ headers: wrong, body: RUST.body, secret: RUST.secret, nowSec: RUST.timestampSec }), refused);
  });

  void it('keeps the timestamp within the tolerance, 5 minutes by default, either way', async () => {
    const check = (nowSec: number, toleranceSec?: number) =>
      verifyWebhook({ headers: good, body: JS.body, secret: JS.secret, nowSec, ...(toleranceSec === undefined ? {} : { toleranceSec }) });
    assert.equal(WEBHOOK_TOLERANCE_SEC, 300);
    assert.deepEqual(await check(at + 300), { ok: true });
    assert.deepEqual(await check(at - 300), { ok: true });
    assert.deepEqual(await check(at + 301), { ok: false, reason: 'tooOld' });
    assert.deepEqual(await check(at - 301), { ok: false, reason: 'tooNew' });
    assert.deepEqual(await check(at + 61, 60), { ok: false, reason: 'tooOld' });
    assert.deepEqual(await check(at + 60, 60), { ok: true });
  });

  void it('refuses missing or malformed headers and a malformed secret', async () => {
    for (const name of ['webhook-id', 'webhook-timestamp', 'webhook-signature']) {
      const headers = Object.fromEntries(Object.entries(good).filter(([key]) => key !== name));
      assert.deepEqual(await verifyWebhook({ headers, body: JS.body, secret: JS.secret, nowSec: at }), { ok: false, reason: 'missingHeaders' }, name);
      assert.deepEqual(await verifyWebhook({ headers: { ...good, [name]: '' }, body: JS.body, secret: JS.secret, nowSec: at }), { ok: false, reason: 'missingHeaders' }, name);
    }
    for (const timestamp of ['1614265330.5', '-1614265330', 'soon', '1e9']) {
      assert.deepEqual(await verifyWebhook({ headers: { ...good, 'webhook-timestamp': timestamp }, body: JS.body, secret: JS.secret, nowSec: at }), { ok: false, reason: 'badTimestamp' }, timestamp);
    }
    for (const secret of [JS.secret.slice('whsec_'.length), 'whsec_', 'whsec_***']) {
      assert.deepEqual(await verifyWebhook({ headers: good, body: JS.body, secret, nowSec: at }), { ok: false, reason: 'badSecret' }, secret);
    }
  });

  void it('accepts what signWebhook signs', async () => {
    const id = 'msg_2Lq9Bxq8sA1mS3dQ';
    const body = JSON.stringify({ type: 'order.ready', eventId: 'evt_1', seq: 7, createdAt: '2026-12-27T20:15:00.000Z', data: { order: { id: 'ord_1' } } });
    const signature = await signWebhook({ id, timestampSec: 1798402500, body, secret: JS.secret });
    assert.deepEqual(await verifyWebhook({ headers: headersOf(id, 1798402500, signature), body, secret: JS.secret, nowSec: 1798402510 }), { ok: true });
  });
});
