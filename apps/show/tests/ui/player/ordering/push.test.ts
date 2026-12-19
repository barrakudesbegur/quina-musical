// «Avisa'm» on the page (apps/player/ordering/logic/push-offer.ts, push.svelte.ts; UX.md § 9, § 6): which row shows
// where push can work, and the follow with a fake browser and cloud: the switch on (the browser's subscription, then
// the cloud's link with the customer and its proof), refused by the prompt or the cloud (back off), off (DELETE, and
// the subscription goes with the last follow), renewed as the app opens, on by itself once notifications are allowed
// unless the player turned it off at this event, nothing at all without the customer's proof, and a proof the cloud
// refuses asked of comandes again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import { pushOffer, type PushFacts } from '../../../../../player/ordering/logic/push-offer.ts';
import type { PushFollow } from '../../../../../player/sw/push.ts';

registerSvelteModules();
const { OrderPush, closesNotification } = await import('../../../../../player/ordering/push.svelte.ts');
type Port = NonNullable<ConstructorParameters<typeof OrderPush>[0]['port']>;

test('the row: the switch where push works, the install steps in an iPhone’s tab, a line when blocked, none elsewhere', () => {
  const android: PushFacts = { key: 'BPkey', ios: false, standalone: false, worker: true, pushApi: true, permission: 'default' };
  assert.equal(pushOffer(android), 'switch', 'Android Chrome, a tab');
  assert.equal(pushOffer({ ...android, permission: 'granted' }), 'switch');
  assert.equal(pushOffer({ ...android, permission: 'denied' }), 'blocked');
  assert.equal(pushOffer({ ...android, ios: true, standalone: true }), 'switch', 'an iPhone’s Home Screen app');
  assert.equal(pushOffer({ ...android, ios: true, worker: false, pushApi: false }), 'install', 'an iPhone’s Safari tab');
  assert.equal(pushOffer({ ...android, worker: false }), 'none', 'no worker: development, a demo, the laptop');
  assert.equal(pushOffer({ ...android, pushApi: false }), 'none', 'an in-app browser');
  assert.equal(pushOffer({ ...android, key: null }), 'none', 'the cloud has no VAPID key');
  assert.equal(pushOffer({ ...android, key: null, ios: true }), 'none');
});

const KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

function fakeBrowser(options: { permission?: NotificationPermission; follows?: PushFollow[]; subscribed?: boolean; refuse?: 'prompt' | 'cloud'; proofsTaken?: readonly string[]; visible?: boolean; closeFails?: boolean; songsOn?: boolean } = {}) {
  const state = {
    visible: options.visible ?? true,
    /** The worker's notifications on screen, by tag. */
    shown: ['order-ord_1', 'order-ord_2'],
    closedTags: [] as string[],
    permission: options.permission ?? 'default',
    follows: options.follows ?? [],
    subscribed: options.subscribed ?? false,
    sent: [] as { method: string; body: Readonly<Record<string, unknown>> }[],
    unsubscribed: 0,
  };
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', expirationTime: null, keys: { p256dh: 'p256', auth: 'auth' } }),
    unsubscribe: async () => {
      state.subscribed = false;
      state.unsubscribed += 1;
      return true;
    },
  };
  const port: Port = {
    ios: false,
    pushApi: true,
    standalone: () => false,
    pushManager: async () => ({
      getSubscription: async () => (state.subscribed ? subscription : null),
      subscribe: async () => {
        if (options.refuse === 'prompt') {
          state.permission = 'denied';
          throw new DOMException('denied', 'NotAllowedError');
        }
        state.permission = 'granted';
        state.subscribed = true;
        return subscription;
      },
    }),
    permission: () => state.permission,
    readFollows: async () => state.follows,
    writeFollows: async (follows) => {
      state.follows = [...follows];
    },
    send: async (method, body) => {
      state.sent.push({ method, body });
      if (options.refuse === 'cloud') return 'failed';
      return options.proofsTaken === undefined || options.proofsTaken.includes(String(body['customerProof'])) ? 'ok' : 'badProof';
    },
    visible: () => state.visible,
    closeNotifications: async (tag) => {
      if (options.closeFails === true) throw new Error('no worker');
      state.closedTags.push(tag);
      const closing = state.shown.filter((shown) => shown === tag);
      state.shown = state.shown.filter((shown) => shown !== tag);
      return closing.length;
    },
    songsOn: async () => options.songsOn === true,
  };
  return { port, state };
}

const customer = { customerId: 'cus_1', customerProof: 'proof_1' };
const make = (port: Port, who: typeof customer | null = customer, key: string | null = KEY, refreshProof: () => Promise<string | null> = async () => null) =>
  new OrderPush({ eventId: 'evt_1', key, customer: () => who, refreshProof, port });
const subscriptionJson = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p256', auth: 'auth' } };

test('on: the browser’s subscription, then the cloud’s link with the customer and its proof, kept for the event', async () => {
  const { port, state } = fakeBrowser();
  const push = make(port);
  await push.start();
  assert.equal(push.offer, 'switch');
  assert.equal(push.on, false);
  const turning = push.set(true);
  assert.equal(push.on, true, 'optimistic: on at once');
  await turning;
  assert.deepEqual(state.sent, [{ method: 'POST', body: { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof_1', subscription: subscriptionJson } }]);
  assert.deepEqual(state.follows, [{ eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof_1', on: true, key: KEY }]);
  assert.deepEqual([push.on, push.failed, push.busy], [true, false, false]);
});

test('refused by the prompt: back off, and the row says where to change it; refused by the cloud: «No s’ha pogut activar l’avís.»', async () => {
  const prompt = fakeBrowser({ refuse: 'prompt' });
  const a = make(prompt.port);
  await a.start();
  await a.set(true);
  assert.deepEqual([a.on, a.offer, a.failed], [false, 'blocked', false]);
  assert.deepEqual(prompt.state.sent, []);

  const cloud = fakeBrowser({ refuse: 'cloud' });
  const b = make(cloud.port);
  await b.start();
  await b.set(true);
  assert.deepEqual([b.on, b.offer, b.failed], [false, 'switch', true]);
  assert.deepEqual(cloud.state.follows, [], 'nothing kept');
});

test('off: the cloud forgets this phone for the customer, the choice is kept, and the last follow takes the subscription with it', async () => {
  const kept: PushFollow = { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof_1', on: true, key: KEY };
  const { port, state } = fakeBrowser({ permission: 'granted', follows: [kept], subscribed: true });
  const push = make(port);
  await push.start();
  assert.equal(push.on, true);
  state.sent = [];
  await push.set(false);
  assert.deepEqual(state.sent, [{ method: 'DELETE', body: { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof_1', endpoint: subscriptionJson.endpoint } }]);
  assert.deepEqual(state.follows, [{ ...kept, on: false }]);
  assert.equal(state.unsubscribed, 1);
  // Another event still followed keeps the subscription.
  const other: PushFollow = { ...kept, eventId: 'evt_2' };
  const two = fakeBrowser({ permission: 'granted', follows: [kept, other], subscribed: true });
  const p2 = make(two.port);
  await p2.start();
  await p2.set(false);
  assert.equal(two.state.unsubscribed, 0);
  // The song pushes on (Ajustos › Notificacions) keep it too.
  const songs = fakeBrowser({ permission: 'granted', follows: [kept], subscribed: true, songsOn: true });
  const p3 = make(songs.port);
  await p3.start();
  await p3.set(false);
  assert.equal(songs.state.unsubscribed, 0);
});

test('the app opening renews the event’s follow (the cloud’s link goes 24 h after its last use), for the customer the phone is now', async () => {
  const kept: PushFollow = { eventId: 'evt_1', customerId: 'cus_old', customerProof: 'proof_old', on: true, key: KEY };
  const { port, state } = fakeBrowser({ permission: 'granted', follows: [kept], subscribed: true });
  const push = make(port);
  await push.start();
  assert.equal(push.on, true);
  assert.deepEqual(
    state.sent.map((s) => [s.method, s.body['customerId']]),
    [
      ['DELETE', 'cus_old'],
      ['POST', 'cus_1'],
    ],
  );
  assert.equal(state.follows[0]?.customerId, 'cus_1');
  // Started twice (the shell and a page): renewed once.
  await push.start();
  assert.equal(state.sent.length, 2);
});

test('a follow kept but notifications no longer allowed: off, nothing sent', async () => {
  const kept: PushFollow = { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof_1', on: true, key: KEY };
  const { port, state } = fakeBrowser({ permission: 'default', follows: [kept] });
  const push = make(port);
  await push.start();
  assert.deepEqual([push.on, state.sent.length], [false, 0]);
});

test('with notifications allowed, an order’s page turns it on by itself, unless the player turned it off at this event', async () => {
  const granted = fakeBrowser({ permission: 'granted' });
  const a = make(granted.port);
  await a.auto();
  assert.equal(a.on, true);
  assert.equal(granted.state.sent.length, 1);

  const chosenOff = fakeBrowser({ permission: 'granted', follows: [{ eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof_1', on: false, key: KEY }] });
  const b = make(chosenOff.port);
  await b.auto();
  assert.deepEqual([b.on, chosenOff.state.sent.length], [false, 0]);

  const notYet = fakeBrowser({ permission: 'default' });
  const c = make(notYet.port);
  await c.auto();
  assert.deepEqual([c.on, notYet.state.sent.length], [false, 0], 'never asks by itself');
});

test('pre-order opt-in persists, links once after the first order, and honours an early opt-out', async () => {
  const { port, state } = fakeBrowser({ permission: 'granted' });
  let choice: boolean | null = null;
  const before = { ...port, choice: () => choice, saveChoice: (on: boolean) => { choice = on; } };
  const push = make(before, null);
  await push.start();
  assert.equal(push.canFollow(), false);
  await push.set(true);
  await push.auto();
  assert.deepEqual([push.on, state.sent.length, state.subscribed], [true, 0, true]);
  const reload = make(before, null);
  await reload.start();
  assert.equal(reload.on, true);
  await reload.set(false);
  await make(before).auto();
  assert.equal(state.sent.length, 0);
  await reload.set(true);
  const first = make(before);
  await first.auto();
  await first.auto();
  assert.deepEqual(state.sent.map((s) => s.method), ['POST']);
});

test('the cloud refuses the kept proof (403): comandes is asked for it again, and the follow is sent once more with the new one', async () => {
  const { port, state } = fakeBrowser({ proofsTaken: ['proof_2'] });
  let asked = 0;
  const push = make(port, customer, KEY, async () => {
    asked += 1;
    return 'proof_2';
  });
  await push.start();
  await push.set(true);
  assert.equal(asked, 1);
  assert.deepEqual(
    state.sent.map((s) => [s.method, s.body['customerProof']]),
    [
      ['POST', 'proof_1'],
      ['POST', 'proof_2'],
    ],
  );
  assert.deepEqual(state.follows, [{ eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof_2', on: true, key: KEY }], 'the proof that worked is kept');
  assert.deepEqual([push.on, push.failed], [true, false]);

  // No new proof (comandes didn't answer, or gave the same): off, «No s'ha pogut activar l'avís.», sent once.
  const stuck = fakeBrowser({ proofsTaken: [] });
  const again = make(stuck.port, customer, KEY, async () => 'proof_1');
  await again.start();
  await again.set(true);
  assert.deepEqual([again.on, again.failed, stuck.state.sent.length], [false, true, 1]);
});

test('an order that closes takes its notification off the lock screen: handed over always, cancelled only while on screen', async () => {
  const placed = { status: 'placed' } as const;
  assert.equal(closesNotification({ status: 'handedOver' }, { status: 'ready' }, false), true, 'the last part: no push says it');
  assert.equal(closesNotification({ status: 'handedOver' }, null, false), true, 'read closed for the first time (a page opened later)');
  assert.equal(closesNotification({ status: 'cancelled' }, placed, true), true, 'on screen: the page says it');
  assert.equal(closesNotification({ status: 'cancelled' }, placed, false), false, 'in the background the push is how they hear it');
  assert.equal(closesNotification({ status: 'expired' }, placed, true), true);
  assert.equal(closesNotification({ status: 'ready' }, placed, true), false, 'still open');
  assert.equal(closesNotification({ status: 'handedOver' }, { status: 'handedOver' }, true), false, 'closed already: once');

  const { port, state } = fakeBrowser();
  const push = make(port);
  assert.equal(await push.orderChanged({ id: 'ord_1', status: 'handedOver' }, { status: 'ready' }), 1);
  assert.deepEqual([state.closedTags, state.shown], [['order-ord_1'], ['order-ord_2']], 'only that order’s tag (packages/protocol orderPushTag)');
  assert.equal(await push.orderChanged({ id: 'ord_2', status: 'placed' }, null), 0);
  const failing = fakeBrowser({ closeFails: true });
  assert.equal(await make(failing.port).orderChanged({ id: 'ord_1', status: 'handedOver' }, { status: 'ready' }), 0, 'no worker: nothing, never a throw');
});
