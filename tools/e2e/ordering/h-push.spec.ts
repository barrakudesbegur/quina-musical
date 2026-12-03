// «Avisa'm» end to end (D401; UX.md § 9), on the production path: the show's build served by the local cloud (stack.ts:
// `wrangler dev` with a fresh VAPID pair, the mock's webhook secret and its proof key) at the site's root, so the
// player registers its service worker; the cloud's /ordering.json names the comandes mock's event (Admin's link saved
// for a Game whose doors are open); the mock sends its signed webhooks to the cloud's /hooks/comandes. A phone that
// ordered opens its order with notifications already allowed, and «Avisa'm» turns on by itself: its subscription, with
// comandes's customer proof, goes to the cloud (201), which refuses a forged proof (403). The bar makes the order
// ready: the mock's webhook reaches the cloud, which decides the «ready» push. The worker then gets that push and
// shows it (nothing while the page is on screen), and the notification's page (/26/?order=<id>) opens the order. Then
// an order in parts (comandes ADR 0010): the bar makes the beer ready, hands it over, then makes the bikini ready and
// hands it over; the cloud reads the order with its secret key at each of the mock's webhooks and decides a ring for
// the part ready, a quiet update once it's collected, the whole order's «ready» for the rest, and nothing at the last
// handover; the worker shows the ring, and the quiet update replaces it under the same tag, with no sound.
//
// Headless Chrome has no push service: its pushManager.subscribe refuses («Registration failed - permission denied»
// with notifications granted), so the page's PushManager is a stand-in at the browser's boundary (a real P-256 key, an
// FCM-shaped endpoint the cloud accepts), and the push the cloud would send through FCM is delivered to the worker by
// DevTools (ServiceWorker.deliverPushMessage: a trusted push event, the message built as the cloud builds it). The
// cloud's encryption and sending are apps/cloud's tests; a tap on a notification can't be made headless, and its
// handler is apps/show/tests/ui/player/sw-push.test.ts's.
//   npm run test:e2e:ordering -- h-push
import { expect, test, type Page } from '@playwright/test';
import { countedLineName, orderLineName, type MenuEntryLine } from '../../../packages/comandes/index.ts';
import { buildOrderPush } from '../../../packages/protocol/order-push.ts';
import { SEED } from '../../comandes-mock/seed.ts';
import { Bar, shot, theNumber } from './h-support.ts';
import { CLOUD, MOCK } from './stack.ts';

test.describe.configure({ mode: 'serial' });

const bar = new Bar();

test.beforeEach(async () => {
  await bar.reset();
});

/** What the cloud answered the mock's webhook of this type about this order (the mock keeps its start). */
async function hookAnswer(orderId: string, type: string): Promise<{ status: number; body: unknown } | null> {
  const { deliveries } = (await (await fetch(`${MOCK}/_mock/webhooks`)).json()) as { deliveries: { type: string; orderId?: string; status: string; lastStatus: number; lastAnswer: string }[] };
  const found = deliveries.findLast((d) => d.orderId === orderId && d.type === type && d.status !== 'pending');
  return found === undefined ? null : { status: found.lastStatus, body: JSON.parse(found.lastAnswer) as unknown };
}

/** The page's PushManager, standing in for the push service headless Chrome lacks: a real P-256 key, an FCM-shaped endpoint. */
function standInPushManager(): void {
  let made: PushSubscription | null = null;
  const b64url = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  PushManager.prototype.subscribe = async function subscribe() {
    if (made) return made;
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const p256dh = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
    const auth = b64url(crypto.getRandomValues(new Uint8Array(16)));
    const endpoint = `https://fcm.googleapis.com/fcm/send/h-e2e-${crypto.randomUUID()}`;
    const json = { endpoint, expirationTime: null, keys: { p256dh, auth } };
    made = { endpoint, expirationTime: null, options: {}, toJSON: () => json, unsubscribe: async () => true, getKey: () => null } as unknown as PushSubscription;
    return made;
  };
  PushManager.prototype.getSubscription = async function getSubscription() {
    return made;
  };
}

test('«Avisa’m» follows the customer at the cloud; the bar’s «ready» reaches the worker, shown, and its page opens the order', async ({ browser }) => {
  const origin = CLOUD;
  const beer = await bar.entry('Birra');
  const placed = await bar.place([{ entry: beer, quantity: 2 }], { token: null });
  const n = String(placed.order.number);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.grantPermissions(['notifications'], { origin });
  const page = await context.newPage();
  const customer = placed.customer;
  if (customer === undefined) throw new Error('the first order made no customer');
  const kept = { v: 1, checkout: {}, events: { [SEED.eventId]: { customer, cart: [], usedAtMs: 1 } } };
  await page.addInitScript((data) => {
    if (localStorage.getItem('quina.ordering.v1') === null) localStorage.setItem('quina.ordering.v1', data);
  }, JSON.stringify(kept));
  await page.addInitScript(standInPushManager);
  await page.goto(`${origin}/26/`);
  await page.locator('[data-testid="corner-bar"]').waitFor({ timeout: 30_000 });
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.scriptURL)).toBe(`${origin}/player-sw.js`);

  // The order's page: notifications already allowed, so «Avisa'm» is on by itself, and the cloud follows the customer.
  const followed = page.waitForResponse((r) => r.url() === `${origin}/push/subscriptions` && r.request().method() === 'POST');
  await page.locator('[data-testid="corner-bar"]').click();
  await page.getByTestId('order-card').click();
  const answer = await followed;
  expect(answer.status()).toBe(201);
  const body = answer.request().postDataJSON() as { eventId: string; customerId: string; customerProof: string; subscription: { endpoint: string } };
  expect([body.eventId, body.customerId, body.customerProof]).toEqual([SEED.eventId, customer.customerId, customer.customerProof]);
  expect(body.subscription.endpoint).toMatch(/^https:\/\/fcm\.googleapis\.com\/fcm\/send\//);
  // comandes's proof is what lets the cloud link pushes to this customer: a forged one is refused.
  const forged = `${customer.customerProof.slice(0, -2)}${customer.customerProof.endsWith('AA') ? 'BB' : 'AA'}`;
  const refused = await fetch(`${origin}/push/subscriptions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, customerProof: forged }) });
  expect(refused.status).toBe(403);
  const notify = page.getByTestId('notify');
  await expect(notify).toHaveAttribute('aria-checked', 'true');
  await expect(notify).toContainText('T’avisarem');
  await page.waitForTimeout(400);
  await shot(page, '390-30-notify-on');

  // The bar makes it ready: the cloud takes the mock's webhook and decides the «ready» push for the customer.
  await bar.step(placed.order.id, 'ready');
  await expect.poll(() => hookAnswer(placed.order.id, 'order.ready'), { timeout: 20_000 }).toMatchObject({ status: 200, body: { ok: true, push: 'ready' } });

  // The push, as the cloud built it, delivered to the worker as the push service would (DevTools, from a page's session).
  const message = buildOrderPush({ status: 'ready', eventId: SEED.eventId, orderId: placed.order.id, number: placed.order.number ?? null, handover: 'pickup', atMs: Date.now() }, origin, '26');
  const deliver = async (from: Page, data: unknown = message): Promise<void> => {
    const cdp = await context.newCDPSession(from);
    const registrations: { registrationId: string; scopeURL: string }[] = [];
    cdp.on('ServiceWorker.workerRegistrationUpdated', (event: { registrations: { registrationId: string; scopeURL: string }[] }) => registrations.push(...event.registrations));
    await cdp.send('ServiceWorker.enable');
    await expect.poll(() => registrations.some((r) => r.scopeURL === `${origin}/`)).toBe(true);
    const registrationId = registrations.find((r) => r.scopeURL === `${origin}/`)?.registrationId ?? '';
    await cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId, data: JSON.stringify(data) });
  };
  const notifications = async () => {
    const worker = context.serviceWorkers().find((w) => w.url() === `${origin}/player-sw.js`);
    if (!worker) return null;
    return worker.evaluate(async () => {
      const scope = self as unknown as { registration: ServiceWorkerRegistration };
      return (await scope.registration.getNotifications()).map((note) => ({ title: note.title, body: note.body, tag: note.tag, url: (note.data as { url?: string } | null)?.url ?? null }));
    });
  };

  // On screen, the page's own ready moment says it: no notification.
  expect(await page.evaluate(() => document.hasFocus() && document.visibilityState === 'visible')).toBe(true);
  await deliver(page);
  await page.waitForTimeout(1500);
  expect(await notifications()).toEqual([]);

  // No player page open: shown as the message says.
  const blank = await context.newPage();
  await page.close();
  // The worker sees the closed page go a moment later (more under load): until then it's still the window on screen,
  // and the push would be the page's to say. Deliver once the worker has no window left.
  const windows = async () => {
    const worker = context.serviceWorkers().find((w) => w.url() === `${origin}/player-sw.js`);
    if (!worker) return null;
    return worker.evaluate(async () => (await (self as unknown as { clients: { matchAll(options: object): Promise<unknown[]> } }).clients.matchAll({ type: 'window', includeUncontrolled: true })).length);
  };
  await expect.poll(windows, { timeout: 10_000 }).toBe(0);
  await deliver(blank);
  // In two full runs of three (30 Nov), after every other spec, this saw no notification; it passes alone, after any one
  // spec, and in the third full run. Should it happen again, say what the worker had.
  await expect
    .poll(notifications, { timeout: 20_000 })
    .toEqual([{ title: `La ${n} és llesta!`, body: 'Passa a la barra', tag: `order-${placed.order.id}`, url: `/26/?order=${placed.order.id}` }])
    .catch(async (error: unknown) => {
      const worker = context.serviceWorkers().find((w) => w.url() === `${origin}/player-sw.js`);
      const seen = worker
        ? await worker.evaluate(async () => {
            const scope = self as unknown as { registration: ServiceWorkerRegistration; Notification?: { permission: string } };
            return JSON.stringify({ permission: scope.Notification?.permission ?? 'none', shown: (await scope.registration.getNotifications()).length, active: scope.registration.active?.state ?? null });
          })
        : 'no worker';
      console.log(`the worker after the push: ${String(context.serviceWorkers().length)} workers, ${seen}`);
      throw error;
    });

  // Its page: the order, ready.
  await blank.goto(`${origin}/26/?order=${placed.order.id}`);
  await expect(blank.getByTestId('order-status')).toHaveText(`Llesta! Passa a la barra i digues ${theNumber(Number(n))}.`, { timeout: 30_000 });
  await blank.waitForTimeout(600);
  await shot(blank, '390-31-push-opens-the-order');

  // The player pays at the bar and takes the beers: comandes lets a phone keep at most one open order unpaid, so the
  // next one, paid at handover too, needs this one closed. The mock sends its webhooks one at a time and the cloud
  // decides on the order as comandes has it when the webhook arrives, so each step below waits for the cloud's answer
  // to the one before: a webhook still queued would be read after the next step and decide that step's push.
  await bar.step(placed.order.id, 'pay');
  await bar.step(placed.order.id, 'handed-over');
  await expect.poll(() => hookAnswer(placed.order.id, 'order.handed_over'), { timeout: 20_000 }).toMatchObject({ status: 200, body: { ok: true, push: null } });

  // Each push the cloud sends goes to FCM itself, which doesn't know the stand-in's endpoints (404/410), so the cloud
  // drops that subscription as gone, as it should; with no phone left following the customer it would decide no push
  // at all. So before each step of the order in parts the phone follows its customer again, at a fresh endpoint (the
  // gone one may still be on its way out): the cloud decides for it, and its send drops only that one.
  const followAgain = async (): Promise<void> => {
    const subscription = { ...body.subscription, endpoint: `https://fcm.googleapis.com/fcm/send/h-e2e-${crypto.randomUUID()}` };
    const linked = await fetch(`${origin}/push/subscriptions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, subscription }) });
    expect(linked.status).toBe(201);
  };

  // An order in parts, by the same customer (the phone follows the customer, so every order of theirs pushes).
  await blank.goto('about:blank');
  await expect.poll(windows, { timeout: 10_000 }).toBe(0);
  const bikini = await bar.entry('Bikini');
  const parts = await bar.place([{ entry: beer, quantity: 1 }, { entry: bikini, quantity: 1 }], { token: customer.token });
  const { lines } = parts.order as unknown as { lines: MenuEntryLine[] };
  const [beerLine, bikiniLine] = lines;
  if (!beerLine || !bikiniLine) throw new Error('the order in parts has no two lines');
  // A push names each line as the cloud does: its line name (comandes ADR 0011; the product's name from a mock without
  // them), counted («2 Estrelles»).
  const [beerName, bikiniName] = [beerLine, bikiniLine].map((line) => countedLineName(line.quantity, orderLineName(line).lineName));
  if (beerName === undefined || bikiniName === undefined) throw new Error('the order in parts has no two names');
  const decided = (type: string, push: string | null) =>
    expect.poll(() => hookAnswer(parts.order.id, type), { timeout: 20_000 }).toMatchObject({ status: 200, body: { ok: true, push } });
  await decided('order.placed', null);
  await followAgain();
  await bar.step(parts.order.id, 'ready', { lineIds: [beerLine.id] });
  await decided('order.updated', 'partReady');
  await followAgain();
  await bar.step(parts.order.id, 'handed-over', { lineIds: [beerLine.id] });
  await decided('order.updated', 'partWithYou');
  await followAgain();
  await bar.step(parts.order.id, 'ready', { lineIds: [bikiniLine.id] });
  await decided('order.ready', 'ready');
  await followAgain();
  await bar.step(parts.order.id, 'handed-over', { lineIds: [bikiniLine.id] });
  await decided('order.handed_over', null);

  // The ring and the quiet update the cloud built for the first two, as the push service would deliver them: one
  // notification for the order, its words replaced, the second silent.
  const partsNumber = parts.order.number ?? null;
  const partPush = (status: 'partReady' | 'partWithYou', ring: boolean, partsNames: { now: string[]; later: string[] }) =>
    buildOrderPush({ status, eventId: SEED.eventId, orderId: parts.order.id, number: partsNumber, handover: 'pickup', atMs: Date.now(), ring, parts: partsNames }, origin, '26');
  const orderNotes = async () => {
    const worker = context.serviceWorkers().find((w) => w.url() === `${origin}/player-sw.js`);
    if (!worker) return null;
    return worker.evaluate(async (tag) => {
      const scope = self as unknown as { registration: ServiceWorkerRegistration };
      return (await scope.registration.getNotifications({ tag })).map((note) => ({ title: note.title, body: note.body, silent: note.silent === true, renotify: (note as Notification & { renotify?: boolean }).renotify === true }));
    }, `order-${parts.order.id}`);
  };
  const pn = String(partsNumber);
  await deliver(blank, partPush('partReady', true, { now: [beerName], later: [bikiniName] }));
  await expect
    .poll(orderNotes, { timeout: 20_000 })
    .toEqual([{ title: `La ${pn}: passa a recollir`, body: `${beerName}. ${bikiniName}: t'avisarem.`, silent: false, renotify: true }]);
  await deliver(blank, partPush('partWithYou', false, { now: [], later: [bikiniName] }));
  await expect
    .poll(orderNotes, { timeout: 20_000 })
    .toEqual([{ title: `La ${pn}: ja en tens una part`, body: `${bikiniName}: t'avisarem.`, silent: true, renotify: false }]);
  await context.close();
});
