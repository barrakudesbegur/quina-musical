// «Avisa'm» end to end (D401; UX.md § 9), on the production path: the show's build served by the local cloud
// (`wrangler dev`, with a fresh VAPID key pair and a test webhook secret) at the site's root, so the player registers
// its service worker; the cloud's /ordering.json names the comandes mock's event (Admin's link saved for a Game); the
// mock sends its signed webhooks to the cloud's /hooks/comandes. A phone that ordered opens its order with
// notifications already allowed, and «Avisa'm» turns on by itself: its subscription goes to the cloud (201). The bar
// makes the order ready: the mock's webhook reaches the cloud, which decides the «ready» push. The worker then gets
// that push and shows it (nothing while the page is on screen), and the notification's page (/26/?order=<id>) opens
// the order.
//
// Headless Chrome has no push service: its pushManager.subscribe refuses («Registration failed - permission denied»
// with notifications granted), so the page's PushManager is a stand-in at the browser's boundary (a real P-256 key, an
// FCM-shaped endpoint the cloud accepts), and the push the cloud would send through FCM is delivered to the worker by
// DevTools (ServiceWorker.deliverPushMessage: a trusted push event, the message built as the cloud builds it). The
// cloud's encryption and sending are apps/cloud's tests; a tap on a notification can't be made headless, and its
// handler is apps/show/tests/ui/player/sw-push.test.ts's. Needs the show built (npm run build in apps/show).
//   npx playwright test tools/e2e/ordering/h-push.spec.ts
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { PROTOCOL_VERSION } from '../../../packages/protocol/index.ts';
import { buildOrderPush } from '../../../packages/protocol/order-push.ts';
import { signWebhook } from '../../../packages/comandes/webhooks.ts';
import { startDevServer, type DevServer } from '../../../apps/cloud/loadtest/dev-server.ts';
import { generateVapidKeys } from '../../../apps/cloud/src/ordering/push-crypto.ts';
import { NIGHT_PLAN, nightJournal } from '../../../apps/cloud/test/support/night-plan.ts';
import { savePlan } from '../../../apps/cloud/test/support/plan.ts';
import { MOCK_CLIENT_KEY, MOCK_SECRET_KEY, SEED } from '../../comandes-mock/seed.ts';
import { startMock, type MockServer } from '../../comandes-mock/server.ts';
import { Bar, REPO, shot, type Stack } from './h-support.ts';

test.use({ channel: 'chrome', headless: true, launchOptions: { args: ['--disable-audio-output'] } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const CLOUD_PORT = Number(process.env['H_CLOUD_PORT'] ?? 8804);
const MOCK_PORT = Number(process.env['H_PUSH_MOCK_PORT'] ?? 8805);
const GAME = 'g-h-push';
/** A test-only webhook secret, shared by the mock (it signs) and the Worker (it verifies). */
const WEBHOOK_SECRET = `whsec_${Buffer.from('quina-h-push-webhook-secret-test-only').toString('base64')}`;

let cloud: DevServer;
let mock: MockServer;
let assets: string;
let bar: Bar;
/** What the cloud answered each of the mock's webhooks. */
const hookAnswers: { type: string; status: number; body: Record<string, unknown> }[] = [];

/** The laptop's link on /ws/show: its hello for the Game, then the journal up to the doors. */
async function openTheDoors(server: DevServer): Promise<void> {
  const ws = new WebSocket(`${server.ws}/ws/show`);
  const inbox: { type: string }[] = [];
  ws.addEventListener('message', (event) => inbox.push(JSON.parse(String(event.data)) as { type: string }));
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const next = async (type: string) => {
    await expect.poll(() => inbox.some((m) => m.type === type), { timeout: 20_000 }).toBe(true);
    inbox.splice(0, inbox.findIndex((m) => m.type === type) + 1);
  };
  ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'link.hello', clientId: 'h-push-laptop', gameId: GAME, lastSeq: 0, sentAtMs: Date.now() }));
  await next('cloud.welcome');
  const { builder, at } = nightJournal(GAME);
  ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'link.journal', gameId: GAME, entries: builder.entries.slice(0, at.get('doors')), sentAtMs: Date.now() }));
  await next('cloud.ack');
  ws.close();
}

test.beforeAll(async () => {
  const dist = path.join(REPO, 'apps/show/dist');
  test.skip(!fs.existsSync(path.join(dist, 'player-sw.js')), 'build the show first: npm run build in apps/show');
  assets = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-h-push-assets-'));
  execFileSync(process.execPath, ['scripts/assets.ts', '--repertoire', 'default', '--ui', dist, '--out', assets], { cwd: path.join(REPO, 'apps/cloud'), stdio: 'ignore' });
  mock = await startMock({
    port: MOCK_PORT,
    designDir: null,
    payments: 'fake',
    webhook: { url: `http://127.0.0.1:${String(CLOUD_PORT)}/hooks/comandes`, secret: WEBHOOK_SECRET, sign: signWebhook },
    webhookRetryDelaysMs: [250, 500, 1000],
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      if (String(input).endsWith('/hooks/comandes') && typeof init?.body === 'string') {
        const { type } = JSON.parse(init.body) as { type: string };
        hookAnswers.push({ type, status: response.status, body: (await response.clone().json()) as Record<string, unknown> });
      }
      return response;
    },
  });
  const vapid = await generateVapidKeys();
  cloud = await startDevServer({
    port: CLOUD_PORT,
    assets,
    vars: { COMANDES_SECRET_KEY: MOCK_SECRET_KEY, COMANDES_WEBHOOK_SECRET: WEBHOOK_SECRET, VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey },
  });
  expect((await savePlan(cloud.http, NIGHT_PLAN)).status).toBe(200);
  await openTheDoors(cloud);
  const link = { enabled: true, apiBase: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY, eventId: SEED.eventId, cardEntries: { normal: SEED.cards.normal.entryId, especial: SEED.cards.special.entryId } };
  const saved = await fetch(`${cloud.http}/api/ordering/link`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(link) });
  expect(saved.status).toBe(200);
  const config = (await (await fetch(`${cloud.http}/ordering.json`)).json()) as { enabled: boolean; push: { vapidPublicKey: string } | null };
  expect(config.enabled).toBe(true);
  expect(config.push?.vapidPublicKey).toBe(vapid.publicKey);
  const stack: Stack = { mock, player: `${cloud.http}/26/`, api: `${mock.origin}/v1`, stop: async () => {} };
  bar = new Bar(stack);
});

test.afterAll(async () => {
  await cloud?.stop();
  await mock?.close();
  if (assets) fs.rmSync(assets, { recursive: true, force: true });
});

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
  const origin = cloud.http;
  const beer = await bar.entry('Cervesa');
  const placed = await bar.place([{ entry: beer, quantity: 2 }], { token: null });
  const n = String(placed.order.number);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.grantPermissions(['notifications'], { origin });
  const page = await context.newPage();
  const kept = { v: 1, checkout: {}, events: { [SEED.eventId]: { customer: placed.customer, cart: [], usedAtMs: 1 } } };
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
  expect([body.eventId, body.customerId]).toEqual([SEED.eventId, placed.customer?.customerId]);
  expect(body.subscription.endpoint).toMatch(/^https:\/\/fcm\.googleapis\.com\/fcm\/send\//);
  const notify = page.getByTestId('notify');
  await expect(notify).toHaveAttribute('aria-checked', 'true');
  await expect(notify).toContainText('T’avisarem');
  await page.waitForTimeout(400);
  await shot(page, '390-30-notify-on');

  // The bar makes it ready: the cloud takes the mock's webhook and decides the «ready» push for the customer.
  await bar.step(placed.order.id, 'ready');
  await expect.poll(() => hookAnswers.find((h) => h.type === 'order.ready'), { timeout: 20_000 }).toMatchObject({ status: 200, body: { ok: true, push: 'ready' } });

  // The push, as the cloud built it, delivered to the worker as the push service would (DevTools, from a page's session).
  const message = buildOrderPush({ status: 'ready', eventId: SEED.eventId, orderId: placed.order.id, number: placed.order.number ?? null, handover: 'pickup', atMs: Date.now() }, origin, '26');
  const deliver = async (from: Page): Promise<void> => {
    const cdp = await context.newCDPSession(from);
    const registrations: { registrationId: string; scopeURL: string }[] = [];
    cdp.on('ServiceWorker.workerRegistrationUpdated', (event: { registrations: { registrationId: string; scopeURL: string }[] }) => registrations.push(...event.registrations));
    await cdp.send('ServiceWorker.enable');
    await expect.poll(() => registrations.some((r) => r.scopeURL === `${origin}/`)).toBe(true);
    const registrationId = registrations.find((r) => r.scopeURL === `${origin}/`)?.registrationId ?? '';
    await cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId, data: JSON.stringify(message) });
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
  await deliver(blank);
  await expect.poll(notifications, { timeout: 20_000 }).toEqual([{ title: `La ${n} és llesta!`, body: 'Passa a la barra', tag: `order-${placed.order.id}`, url: `/26/?order=${placed.order.id}` }]);

  // Its page: the order, ready.
  await blank.goto(`${origin}/26/?order=${placed.order.id}`);
  await expect(blank.getByTestId('order-status')).toHaveText(`Llesta! Passa a la barra i digues el ${n}.`, { timeout: 30_000 });
  await blank.waitForTimeout(600);
  await shot(blank, '390-31-push-opens-the-order');
  await context.close();
});
