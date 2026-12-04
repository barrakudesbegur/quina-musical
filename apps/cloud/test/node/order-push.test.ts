// The order push's message (packages/protocol/order-push.ts): its texts, its declarative JSON, and the service worker's
// reader. And the cloud's rules around it: which webhook pushes what, which endpoints and statuses mean what, the
// retry, the subscribe routes' rate limit and the current event they take.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildOrderPush, orderPushPath, readOrderPush, type OrderPushInput } from '../../../../packages/protocol/order-push.ts';
import { ORDER_PUSHES } from '../../src/ordering/push-config.ts';
import { CurrentEvent, type ComandesEventRef } from '../../src/ordering/current-event.ts';
import { base64UrlEncode, generateVapidKeys, importVapidKey, isOnCurve } from '../../src/ordering/push-crypto.ts';
import { ignoresTags, isAllowedPushEndpoint, pushServiceOf } from '../../src/ordering/push-endpoints.ts';
import { outcomeOf, pushTopic, sendPush, type SendDeps, type VapidSigner } from '../../src/ordering/push-send.ts';
import { addressKey, KeyedRate } from '../../src/ordering/subscriptions-rate.ts';
import { stillWorthPushing, verifyFromEither } from '../../src/ordering/webhooks.ts';
import { signWebhook } from '../../../../packages/comandes/webhooks.ts';
import { fakeBrowser } from '../support/push-browser.ts';

const ORIGIN = 'https://quina.barrakudesbegur.org';
const base: OrderPushInput = { status: 'ready', eventId: 'evt_1', orderId: 'ord_01JABC', number: 12, handover: 'pickup', atMs: 1_798_400_000_000 };

describe('buildOrderPush', () => {
  it('is a declarative push message: web_push 8030, a title, an absolute navigate URL, one tag per order', () => {
    assert.deepEqual(buildOrderPush(base, ORIGIN, '26'), {
      web_push: 8030,
      notification: {
        title: 'La 12 és llesta!',
        body: 'Passa a la barra',
        navigate: 'https://quina.barrakudesbegur.org/26/?order=ord_01JABC',
        lang: 'ca',
        tag: 'order-ord_01JABC',
        renotify: true,
        silent: false,
        timestamp: base.atMs,
        data: { v: 1, status: 'ready', eventId: 'evt_1', orderId: 'ord_01JABC', number: 12, url: '/26/?order=ord_01JABC' },
      },
    });
  });

  it('says each status in UX.md § 13.8’s words, with or without a number, and nothing more of the order', () => {
    const text = (input: Partial<OrderPushInput>) => {
      const { title, body } = buildOrderPush({ ...base, ...input }, ORIGIN, '26').notification;
      return [title, body];
    };
    assert.deepEqual(text({}), ['La 12 és llesta!', 'Passa a la barra']);
    assert.deepEqual(text({ handover: 'onTheSpot' }), ['La 12 és llesta!', 'Passa a la barra']);
    // Ready, a delivery waits for a waiter: no «now», which only order.taken's «on its way» says.
    assert.deepEqual(text({ handover: 'delivery' }), ['La 12 és llesta!', 'Te la portaran']);
    assert.deepEqual(text({ number: null }), ['La teva comanda és llesta!', 'Passa a la barra']);
    assert.deepEqual(text({ status: 'onItsWay', handover: 'delivery' }), ['La 12 és de camí', 'Arriba ara']);
    assert.deepEqual(text({ status: 'preparing' }), ['La 12 encara no és llesta', "T'avisarem quan ho sigui"]);
    assert.deepEqual(text({ status: 'cancelled' }), ["La 12 s'ha cancel·lat", 'Obre-la per veure-ho']);
    assert.deepEqual(text({ status: 'cancelled', number: null }), ["La teva comanda s'ha cancel·lat", 'Obre-la per veure-ho']);
  });

  it('says an order in parts with its products’ names, colon forms that agree with no gender, and the whole’s words without them', () => {
    const text = (input: Partial<OrderPushInput>) => {
      const { title, body } = buildOrderPush({ ...base, ...input }, ORIGIN, '26').notification;
      return [title, body];
    };
    const parts = { now: ['Cervesa'], later: ['Bikini'] };
    assert.deepEqual(text({ status: 'partReady', parts }), ['La 12: passa a recollir', "Cervesa. Bikini: t'avisarem."]);
    assert.deepEqual(text({ status: 'partReady', parts: { now: ['Cervesa', 'Aigua'], later: ['Bikini', 'Patates xips', 'Crispetes'] } }), ['La 12: passa a recollir', "Cervesa i Aigua. Bikini i 2 més: t'avisarem."]);
    assert.deepEqual(text({ status: 'partOnItsWay', handover: 'delivery', parts }), ['La 12: de camí', 'Cervesa. Bikini: després.']);
    assert.deepEqual(text({ status: 'partOnItsWay', handover: 'delivery' }), ['La 12: de camí', 'Una part arriba ara. La resta, després.']);
    assert.deepEqual(text({ status: 'partWithYou', ring: false, parts: { now: [], later: ['Bikini'] } }), ['La 12: ja en tens una part', "Bikini: t'avisarem."]);
    assert.deepEqual(text({ status: 'partWithYou', ring: false, handover: 'delivery', parts: { now: [], later: ['Bikini'] } }), ['La 12: ja en tens una part', 'Bikini: després.']);
    assert.deepEqual(text({ status: 'partReady', number: null, parts }), ['La teva comanda: passa a recollir', "Cervesa. Bikini: t'avisarem."]);
  });

  it('says a pickup a member brings (D497): where to, and «No t’hem vist» only when it had waited', () => {
    const text = (input: Partial<OrderPushInput>) => {
      const { title, body, renotify, tag } = buildOrderPush({ ...base, status: 'brought', handover: 'delivery', ...input }, ORIGIN, '26').notification;
      return [title, body, renotify, tag];
    };
    const B3 = { kind: 'table', label: 'B3' } as const;
    assert.deepEqual(text({ number: 23, brought: { to: B3, missed: false } }), ['La 23: te la portem', 'A la taula B3.', true, 'order-ord_01JABC']);
    assert.deepEqual(text({ number: 23, brought: { to: B3, missed: true } }), ['La 23: te la portem', "No t'hem vist: a la taula B3.", true, 'order-ord_01JABC']);
    assert.deepEqual(text({ number: 23, brought: { to: { kind: 'place', place: 'vora la porta' }, missed: false } }).slice(0, 2), ['La 23: te la portem', 'Vora la porta.']);
    assert.deepEqual(text({ number: 23, brought: { to: { kind: 'place', place: 'Al fons!' }, missed: true } }).slice(0, 2), ['La 23: te la portem', "No t'hem vist. Al fons!"]);
    assert.deepEqual(text({ number: null, brought: { to: null, missed: false } }).slice(0, 2), ['La teva comanda: te la portem', 'On ens has dit.']);
    assert.equal(readOrderPush(buildOrderPush({ ...base, status: 'brought', brought: { to: B3, missed: false } }, ORIGIN, '26'))?.notification.data.status, 'brought');
  });

  it('rings (renotify) or updates quietly (no renotify, silent), with the same tag', () => {
    const quiet = buildOrderPush({ ...base, status: 'partWithYou', ring: false, parts: { now: [], later: ['Bikini'] } }, ORIGIN, '26').notification;
    assert.deepEqual([quiet.renotify, quiet.silent, quiet.tag], [false, true, 'order-ord_01JABC']);
    const ring = buildOrderPush({ ...base, status: 'partReady', parts: { now: ['Cervesa'], later: ['Bikini'] } }, ORIGIN, '26').notification;
    assert.deepEqual([ring.renotify, ring.silent, ring.tag], [true, false, 'order-ord_01JABC']);
  });

  it('opens the order on the player’s origin, its id escaped', () => {
    assert.equal(orderPushPath('26', 'ord_1'), '/26/?order=ord_1');
    assert.equal(buildOrderPush({ ...base, orderId: 'ord_a&b' }, 'http://localhost:8787', '26').notification.navigate, 'http://localhost:8787/26/?order=ord_a%26b');
  });

  it('fits one push record many times over', () => {
    const longest = buildOrderPush({ ...base, eventId: `evt_${'x'.repeat(64)}`, orderId: `ord_${'y'.repeat(64)}` }, ORIGIN, '26');
    assert.ok(new TextEncoder().encode(JSON.stringify(longest)).length < 1000);
  });
});

describe('readOrderPush', () => {
  it('reads back what the cloud sends, through JSON', () => {
    for (const status of ['ready', 'onItsWay', 'cancelled', 'preparing', 'partReady', 'partOnItsWay', 'partWithYou'] as const) {
      for (const ring of [true, false]) {
        const message = buildOrderPush({ ...base, status, ring, number: status === 'ready' ? null : 3, parts: { now: ['Cervesa'], later: ['Bikini'] } }, ORIGIN, '26');
        assert.deepEqual(readOrderPush(JSON.parse(JSON.stringify(message))), message);
      }
    }
  });

  it('reads a message from before quiet updates (no `silent`) as a ring', () => {
    const message = buildOrderPush(base, ORIGIN, '26');
    const { silent: _silent, ...older } = message.notification;
    assert.deepEqual(readOrderPush({ web_push: 8030, notification: older }), message);
  });

  it('refuses anything else', () => {
    const good: unknown = JSON.parse(JSON.stringify(buildOrderPush(base, ORIGIN, '26')));
    const broken = (change: (m: { web_push: unknown; notification: Record<string, unknown> & { data: Record<string, unknown> } }) => void) => {
      const copy = structuredClone(good) as { web_push: unknown; notification: Record<string, unknown> & { data: Record<string, unknown> } };
      change(copy);
      return readOrderPush(copy);
    };
    assert.equal(readOrderPush(null), null);
    assert.equal(readOrderPush('La 12 és llesta'), null);
    assert.equal(readOrderPush({ title: 'x' }), null);
    assert.equal(broken((m) => (m.web_push = 8031)), null);
    assert.equal(broken((m) => (m.notification.data.status = 'frying')), null);
    assert.equal(broken((m) => (m.notification.data.number = 1.5)), null);
    assert.equal(broken((m) => (m.notification.data.v = 2)), null);
    assert.equal(broken((m) => delete m.notification.navigate), null);
    assert.equal(broken((m) => (m.notification.renotify = 'yes')), null);
    assert.equal(broken((m) => (m.notification.silent = 1)), null);
  });
});

describe('stillWorthPushing', () => {
  it('pushes a change only within its TTL', () => {
    const at = 1_000_000;
    assert.equal(stillWorthPushing('ready', at, at + 3600 * 1000), true);
    assert.equal(stillWorthPushing('ready', at, at + 3600 * 1000 + 1), false);
    assert.equal(stillWorthPushing('onItsWay', at, at + 16 * 60 * 1000), false);
    assert.equal(stillWorthPushing('partReady', at, at + 3600 * 1000), true);
    assert.equal(stillWorthPushing('partWithYou', at, at + 16 * 60 * 1000), false);
  });
});

describe('isAllowedPushEndpoint', () => {
  it('takes the browsers’ push services, each with its subscriptions’ path, and nothing else', () => {
    for (const [ok, service] of [
      ['https://fcm.googleapis.com/fcm/send/abc:APA91b', 'FCM'],
      ['https://fcm.googleapis.com/wp/abc', 'FCM'],
      ['https://fcm.googleapis.com:443/fcm/send/abc', 'FCM'],
      ['https://jmt17.google.com/fcm/send/abc:APA91b', 'FCM (Chrome Beta, Canary)'],
      ['https://updates.push.services.mozilla.com/wpush/v2/gAAAA', 'Mozilla'],
      ['https://updates.push.services.mozilla.com/wpush/v1/gAAAA', 'Mozilla'],
      ['https://web.push.apple.com/QGuQyavXutnMH', 'Apple'],
      ['https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB', 'WNS'],
    ] as const) {
      assert.equal(pushServiceOf(ok)?.name, service, ok);
      assert.equal(isAllowedPushEndpoint(ok), true, ok);
    }
    for (const bad of [
      'not a url',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://fcm.googleapis.com./fcm/send/x',
      'https://fcm.googleapis.com\\@evil.com/x',
      'https://android.googleapis.com/gcm/send/x',
      'https://storage.googleapis.com/x',
      'https://jmt17.google.com/wp/x',
      'https://jmt17.google.com/x',
      'https://push.apple.com/x',
      'https://evilpush.apple.com/x',
      'https://a@web.push.apple.com/x',
      'https://web.push.apple.com:444/x',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://10.0.0.1/x',
      'https://[::1]/x',
      `https://fcm.googleapis.com/fcm/send/${'a'.repeat(1024)}`,
      // A push service's host, but not its subscriptions' path (another API there, or none).
      'https://fcm.googleapis.com/x',
      'https://fcm.googleapis.com/fcm/send/',
      'https://fcm.googleapis.com/v1/projects/p/messages:send',
      'https://updates.push.services.mozilla.com/x',
      'https://updates.push.services.mozilla.com/wpush/v3/x',
      'https://api.push.apple.com/3/device/x',
      'https://web.push.apple.com/',
      'https://web.push.apple.com/a/b',
      'https://web.push.apple.com/x?y=1',
      'https://wns2-par02p.notify.windows.com/x',
      'https://wns2-par02p.notify.windows.com/w/',
      'https://wns2-par02p.notify.windows.com/w/x?token=1',
      'https://web.push.apple.com/x#frag',
    ]) {
      assert.equal(isAllowedPushEndpoint(bad), false, bad);
    }
  });

  it('knows which push service’s browser ignores a notification’s tag (WebKit): no quiet update goes there', () => {
    assert.equal(ignoresTags('https://web.push.apple.com/QGuQyavXutnMH'), true);
    for (const other of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.equal(ignoresTags(other), false, other);
  });
});

describe('isOnCurve', () => {
  it('takes a real p256dh key and refuses 65 bytes off the curve (the security review’s probe, r-scripts/offcurve.ts)', async () => {
    const real = (await fakeBrowser('https://fcm.googleapis.com/fcm/send/1')).subscription.keys.p256dh;
    const decoded = Uint8Array.from(atob(real.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    assert.equal(await isOnCurve(decoded), true);
    const off = new Uint8Array(65).fill(1);
    off[0] = 4;
    assert.equal(await isOnCurve(off), false);
    assert.equal(await isOnCurve(new Uint8Array(0)), false);
  });
});

describe('sendPush', () => {
  const vapid = async (): Promise<VapidSigner> => {
    const keys = await generateVapidKeys();
    const key = await importVapidKey(keys);
    assert.ok(key);
    return { key, publicKey: keys.publicKey, subject: ORIGIN };
  };
  const options = { ttlSec: 60, urgency: 'high' as const, topic: 'x' };
  const deps = (statuses: (number | Error)[], waits: number[]): SendDeps => ({
    fetcher: async () => {
      const next = statuses.shift() ?? 201;
      if (next instanceof Error) throw next;
      return new Response(null, { status: next, headers: next === 503 ? { 'retry-after': '3' } : {} });
    },
    sleep: async (ms) => void waits.push(ms),
    nowSec: () => 1_798_400_000,
  });

  it('maps the push service’s statuses', () => {
    assert.deepEqual([201, 202, 404, 410, 429, 500, 503, 400, 401, 403, 413, 301].map(outcomeOf), ['sent', 'sent', 'gone', 'gone', 'retry', 'retry', 'retry', 'refused', 'refused', 'refused', 'refused', 'refused']);
  });

  it('retries once, after Retry-After within its cap, and then gives up', async () => {
    const signer = await vapid();
    const target = (await fakeBrowser('https://fcm.googleapis.com/fcm/send/1')).subscription;
    const target2 = { endpoint: target.endpoint, ...target.keys };
    const waits: number[] = [];
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([503, 201], waits)), { outcome: 'sent', status: 201 });
    assert.deepEqual(waits, [3000]);
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([new Error('reset'), 500], waits)), { outcome: 'failed', status: 500 });
    assert.deepEqual(waits, [3000, ORDER_PUSHES.retryDelayMs]);
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([410], waits)), { outcome: 'gone', status: 410 });
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([403], waits)), { outcome: 'refused', status: 403 });
    assert.deepEqual(waits.length, 2);
  });

  it("a song's rule: tried again after a 429 or 5xx (not taken), never after no answer (it may have been)", async () => {
    const signer = await vapid();
    const target = (await fakeBrowser('https://fcm.googleapis.com/fcm/send/2')).subscription;
    const target2 = { endpoint: target.endpoint, ...target.keys };
    const waits: number[] = [];
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([503, 201], waits), 'answered'), { outcome: 'sent', status: 201 });
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([new Error('reset'), 201], waits), 'answered'), { outcome: 'failed', status: null });
    assert.equal(waits.length, 1, 'no wait, no second try, after no answer');
  });

  it('never sends to a stored subscription it may not send to', async () => {
    const signer = await vapid();
    const { keys } = (await fakeBrowser('https://fcm.googleapis.com/fcm/send/1')).subscription;
    const waits: number[] = [];
    const sent: number[] = [];
    const counting: SendDeps = { ...deps([], waits), fetcher: async () => (sent.push(1), new Response(null, { status: 201 })) };
    assert.deepEqual(await sendPush({ endpoint: 'https://example.com/push', ...keys }, '{}', options, signer, counting), { outcome: 'invalid', status: null });
    assert.deepEqual(await sendPush({ endpoint: 'https://fcm.googleapis.com/fcm/send/1', p256dh: 'AAAA', auth: keys.auth }, '{}', options, signer, counting), { outcome: 'invalid', status: null });
    assert.equal(sent.length, 0);
  });

  it('never throws for a key WebCrypto refuses as it encrypts (off the curve): it is invalid, so the link goes', async () => {
    const signer = await vapid();
    const off = new Uint8Array(65).fill(1);
    off[0] = 4;
    const target = { endpoint: 'https://fcm.googleapis.com/fcm/send/1', p256dh: base64UrlEncode(off), auth: base64UrlEncode(new Uint8Array(16)) };
    const sent: number[] = [];
    const counting: SendDeps = { ...deps([], []), fetcher: async () => (sent.push(1), new Response(null, { status: 201 })) };
    assert.deepEqual(await sendPush(target, '{}', options, signer, counting), { outcome: 'invalid', status: null });
    assert.equal(sent.length, 0);
  });

  it('makes a 32-character base64url Topic from any id, the same each time', async () => {
    const topic = await pushTopic('ord_01JABC');
    assert.match(topic, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(await pushTopic('ord_01JABC'), topic);
    assert.notEqual(await pushTopic('ord_01JABD'), topic);
  });
});

describe('addressKey', () => {
  it('counts an IPv4 address as it is and an IPv6 one by its /64, however it is written', () => {
    assert.equal(addressKey('203.0.113.5'), '203.0.113.5');
    for (const ip of ['2001:db8:abcd:12::1', '2001:0db8:abcd:0012:ffff:1:2:3', '2001:DB8:ABCD:12:0:0:0:9', '2001:db8:abcd:12::1%en0']) assert.equal(addressKey(ip), '2001:db8:abcd:12::/64', ip);
    assert.equal(addressKey('2001:db8:abcd:13::1'), '2001:db8:abcd:13::/64');
    assert.equal(addressKey('2001:db8::'), '2001:db8:0:0::/64');
    assert.equal(addressKey('::ffff:198.51.100.7'), '198.51.100.7', 'IPv4-mapped');
    // Not an address: its own key.
    for (const other of ['unknown', '1::2::3', '1:2:3:4:5:6:7:8:9', '2001:db8::zz']) assert.equal(addressKey(other), other);
  });
});

describe('CurrentEvent', () => {
  it('reads once per TTL, shares a read on its way, and keeps no failure', async () => {
    const current = new CurrentEvent(30_000);
    const reads: string[] = [];
    const a: ComandesEventRef = { eventId: 'evt_a', apiBase: 'https://comandes-staging.barrakudesbegur.org/v1', clientKey: 'cpk_a' };
    const b: ComandesEventRef = { eventId: 'evt_b', apiBase: 'https://comandes.barrakudesbegur.org/v1', clientKey: 'cpk_b' };
    let next: ComandesEventRef | null = a;
    const read = () => {
      reads.push('read');
      return Promise.resolve(next);
    };
    const t = 1_000_000;
    assert.deepEqual(await Promise.all([current.get(t, read), current.get(t, read)]), [a, a]);
    next = b;
    assert.equal(await current.get(t + 29_999, read), a);
    assert.equal(reads.length, 1);
    assert.equal(await current.get(t + 30_000, read), b, 'the next event, on production');
    next = null;
    assert.equal(await current.get(t + 60_000, read), null, 'ordering off');
    await assert.rejects(current.get(t + 90_000, () => Promise.reject(new Error('D1 down'))));
    assert.equal(await current.get(t + 90_001, read), null);
    assert.equal(reads.length, 4);
  });
});

describe('verifyFromEither (a webhook from either comandes environment)', () => {
  const PRODUCTION = 'whsec_cHJvZHVjdGlvbi1zZWNyZXQtZm9yLXRlc3Rz';
  const STAGING = 'whsec_c3RhZ2luZy1zZWNyZXQtZm9yLXRlc3Rz';
  const OTHER = 'whsec_c29tZW9uZS1lbHNlcy1zZWNyZXQ=';
  const BOTH = [{ environment: 'production', secret: PRODUCTION }, { environment: 'staging', secret: STAGING }] as const;
  const nowSec = 1_798_400_000;
  const body = new TextEncoder().encode('{"type":"order.ready"}');
  const signed = async (secret: string, timestampSec = nowSec) => ({
    'webhook-id': 'msg_1',
    'webhook-timestamp': String(timestampSec),
    'webhook-signature': await signWebhook({ id: 'msg_1', timestampSec, body, secret }),
  });

  it('names the environment whose secret signed it', async () => {
    assert.deepEqual(await verifyFromEither({ headers: await signed(PRODUCTION), body, secrets: BOTH, nowSec }), { ok: true, environment: 'production' });
    assert.deepEqual(await verifyFromEither({ headers: await signed(STAGING), body, secrets: BOTH, nowSec }), { ok: true, environment: 'staging' });
    // With one environment's secret only, the other's webhooks aren't taken.
    assert.deepEqual(await verifyFromEither({ headers: await signed(STAGING), body, secrets: [BOTH[0]], nowSec }), { ok: false, reason: 'badSignature' });
  });

  it('refuses a webhook neither signed, saying why when every secret says the same', async () => {
    assert.deepEqual(await verifyFromEither({ headers: await signed(OTHER), body, secrets: BOTH, nowSec }), { ok: false, reason: 'badSignature' });
    assert.deepEqual(await verifyFromEither({ headers: await signed(STAGING, nowSec - 600), body, secrets: BOTH, nowSec }), { ok: false, reason: 'tooOld' });
    assert.deepEqual(await verifyFromEither({ headers: {}, body, secrets: BOTH, nowSec }), { ok: false, reason: 'missingHeaders' });
    // A malformed secret (badSecret) beside a well-formed one that doesn't match: not signed by comandes.
    assert.deepEqual(await verifyFromEither({ headers: await signed(OTHER), body, secrets: [{ environment: 'production', secret: 'not-a-secret' }, BOTH[1]], nowSec }), { ok: false, reason: 'badSignature' });
  });
});

describe('KeyedRate', () => {
  it('counts each key over a sliding window, and forgets the oldest keys past its size', () => {
    const rate = new KeyedRate(3, 60_000, 2);
    const t = 1_000_000;
    assert.deepEqual([1, 2, 3, 4].map(() => rate.take('a', t)), [true, true, true, false]);
    assert.equal(rate.take('b', t), true);
    assert.equal(rate.take('a', t + 61_000), true);
    // A third key pushes out the least recently used one (b), whose count starts again.
    assert.equal(rate.take('c', t), true);
    assert.deepEqual([1, 2, 3].map(() => rate.take('b', t)), [true, true, true]);
  });
});
