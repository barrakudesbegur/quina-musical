// Ordering through comandes end to end (D401, D403): the real Worker under `wrangler dev`, with the local comandes
// (tools/comandes-mock) as its comandes. Admin saves the Game's link to the mock's event; the laptop's journal goes
// through a round, and each window lands on the mock's two card entries (their price and availability, as phones read
// the menu); then an order is placed at the mock and made ready through its control API, and the mock's signed
// webhooks reach /hooks/comandes, which takes each one (no phone follows that customer here, so no push is decided: a
// dev server can't reach a fake push service, and the pushes are test/worker/ordering-push.test.ts's and the e2e's
// h-push.spec.ts's). The cloud's read of an order in parts with the secret key is checked against the mock.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PROTOCOL_VERSION, type JournalEntry } from '@quina/protocol';
import { createComandesClient, orderLineName, type MenuEntry } from '../../../../packages/comandes/index.ts';
import { signWebhook } from '../../../../packages/comandes/webhooks.ts';
import { MOCK_CLIENT_KEY, MOCK_SECRET_KEY, SEED } from '../../../../tools/comandes-mock/seed.ts';
import { startMock, type MockServer } from '../../../../tools/comandes-mock/server.ts';
import { freePort, startDevServer, type DevServer } from '../../loadtest/dev-server.ts';
import type { OrderingStatus } from '../../src/ordering/api.ts';
import { readOrder } from '../../src/ordering/comandes.ts';
import { pictureOfOrder } from '../../src/ordering/order-parts.ts';
import { generateVapidKeys } from '../../src/ordering/push-crypto.ts';
import { NIGHT_PLAN, nightJournal } from '../support/night-plan.ts';
import { savePlan } from '../support/plan.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const GAME = 'g-mock-e2e';
/** A test-only webhook secret, shared by the mock (it signs) and the Worker (it verifies). */
const WEBHOOK_SECRET = `whsec_${Buffer.from('quina-e2e-webhook-secret-test-only').toString('base64')}`;

async function until<T>(what: string, check: () => Promise<T | null>, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown = null;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value !== null) return value;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out waiting for ${what}${last === null ? '' : `: ${String(last)}`}`);
}

/** The laptop's link on /ws/show: its hello, then journal uploads, each acknowledged. */
async function laptopLink(server: DevServer) {
  const ws = new WebSocket(`${server.ws}/ws/show`);
  const inbox: { type: string }[] = [];
  ws.addEventListener('message', (event) => inbox.push(JSON.parse(String(event.data)) as { type: string }));
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const next = (type: string) =>
    until(type, () => {
      const at = inbox.findIndex((m) => m.type === type);
      return Promise.resolve(at < 0 ? null : (inbox.splice(0, at + 1).at(-1) ?? null));
    });
  ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'link.hello', clientId: 'e2e-laptop', gameId: GAME, lastSeq: 0, sentAtMs: Date.now() }));
  await next('cloud.welcome');
  return {
    async upload(entries: readonly JournalEntry[]): Promise<void> {
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'link.journal', gameId: GAME, entries, sentAtMs: Date.now() }));
      await next('cloud.ack');
    },
    close: () => ws.close(),
  };
}

describe('the cloud against the local comandes', () => {
  let server: DevServer;
  let mock: MockServer;
  let state: string;
  /** What /hooks/comandes answered each of the mock's webhooks, by type. */
  const answers: { type: string; status: number; body: unknown }[] = [];

  before(async () => {
    const port = await freePort();
    // The Worker's own throwaway state (startDevServer gives its local D1 quina-ordering's tables). It starts first: the
    // mock sends its first webhook (event.updated, its log's first entry) as it starts, and gives up after its three
    // quick retries here (1.75 s); started before the Worker listened, that one failed whenever wrangler dev took
    // longer to come up, as beside the gate's other steps (4 Dec 2026: «every webhook was taken» failed).
    state = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-cloud-mock-'));
    const vapid = await generateVapidKeys();
    // The local mock (http on localhost) is comandes's staging environment to the cloud: staging's secret names.
    server = await startDevServer({
      port,
      persistTo: state,
      assets: path.join(ROOT, 'test/fixtures/assets'),
      vars: { COMANDES_STAGING_SECRET_KEY: MOCK_SECRET_KEY, COMANDES_STAGING_WEBHOOK_SECRET: WEBHOOK_SECRET, VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey },
    });
    // The mock's webhooks go to the Worker; its fetch notes what the Worker answered each one.
    const observed: typeof fetch = async (input, init) => {
      const response = await fetch(input, init);
      if (String(input).endsWith('/hooks/comandes') && typeof init?.body === 'string') {
        const { type } = JSON.parse(init.body) as { type: string };
        answers.push({ type, status: response.status, body: await response.clone().json() });
      }
      return response;
    };
    mock = await startMock({
      port: 0,
      designDir: null,
      payments: 'fake',
      webhook: { url: `http://127.0.0.1:${String(port)}/hooks/comandes`, secret: WEBHOOK_SECRET, sign: signWebhook },
      fetch: observed,
      webhookRetryDelaysMs: [250, 500, 1000],
    });
  });

  after(async () => {
    await server.stop();
    await mock.close();
    fs.rmSync(state, { recursive: true, force: true });
  });

  const client = () => createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY });

  /** The two card entries as a phone reads them from the mock's menu: price and availability. */
  async function cardEntries(): Promise<{ normal: string; especial: string }> {
    const menu = await client().getMenu({ eventId: SEED.eventId });
    assert.ok(menu.ok, 'the mock answers its menu');
    const show = (entry: MenuEntry | undefined): string => {
      if (entry === undefined) return 'missing';
      const price = entry.variants.map((v) => v.priceCents).join('/');
      if (entry.availability.kind !== 'unavailable') return `${price} ${entry.availability.kind}`;
      const to = entry.availability.audience === 'customers' ? ' (players)' : '';
      return `${price} unavailable${to}: ${entry.availability.reason ?? ''}`;
    };
    return {
      normal: show(menu.value.entries.find((e) => e.id === SEED.cards.normal.entryId)),
      especial: show(menu.value.entries.find((e) => e.id === SEED.cards.special.entryId)),
    };
  }

  async function status(): Promise<OrderingStatus> {
    return (await (await fetch(`${server.http}/api/ordering/status`)).json()) as OrderingStatus;
  }

  /** Once the cloud has nothing left to send and nothing on its way. */
  const synced = () => until('the card entries’ sync', async () => {
    const now = await status();
    return !now.syncing && now.entries.every((e) => !e.pending && e.last?.ok === true) ? now : null;
  });

  it('saves the link to the mock’s event and keeps its card entries on the sale windows through a round', async () => {
    assert.equal((await savePlan(server.http, NIGHT_PLAN)).status, 200);
    const { builder, at } = nightJournal(GAME);
    const laptop = await laptopLink(server);
    try {
      await laptop.upload(builder.entries.slice(0, at.get('doors')));
      const link = {
        enabled: true,
        apiBase: `${mock.origin}/v1/`,
        clientKey: MOCK_CLIENT_KEY,
        eventId: SEED.eventId,
        cardEntries: { normal: SEED.cards.normal.entryId, especial: SEED.cards.special.entryId },
      };
      const saved = await fetch(`${server.http}/api/ordering/link`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(link) });
      assert.equal(saved.status, 200);
      assert.deepEqual(await saved.json(), { ok: true, gameId: GAME, link: { ...link, apiBase: `${mock.origin}/v1` } });

      // Phones learn the bar is open, at the mock's event (D1's row, which the save wrote before it answered).
      const config = (await (await fetch(`${server.http}/ordering.json`)).json()) as { enabled: boolean; apiBase?: string; eventId?: string };
      assert.deepEqual([config.enabled, config.apiBase, config.eventId], [true, `${mock.origin}/v1`, SEED.eventId]);

      // The doors: both on sale at their first price (card-types.json's, which the synced() above saw pushed; the seed's is 15 € too); Admin reads the mock's event name.
      const doors = await synced();
      assert.deepEqual(doors.event, { ok: true, name: 'Quina Musical 2026 (mock)', status: 'open', paused: false });
      assert.deepEqual(doors.problems, []);
      assert.deepEqual(await cardEntries(), { normal: '1500 available', especial: '500 available' });

      // A phone can order the active type at the next round's price, before Bingo.
      await laptop.upload(builder.entries.slice(at.get('doors'), at.get('play 1')));
      await until('new price at the mock', async () => ((await cardEntries()).normal === '1350 available' ? true : null));
      await synced();
      assert.deepEqual(await cardEntries(), { normal: '1350 available', especial: '500 available' });
      const { entryId, variantId } = SEED.cards.normal;
      const placed = await client().createOrder({
        eventId: SEED.eventId,
        idempotencyKey: crypto.randomUUID(),
        order: {
          lines: [{ kind: 'menuEntry', menuEntryId: entryId, variantId, optionIds: [], quantity: 1, expectedPriceLabel: 'Des de la Quina 2' }],
          handover: { kind: 'pickup' },
          paymentChoice: 'atHandover',
          expectedTotalCents: 1350,
        },
      });
      assert.ok(placed.ok, 'the mock accepts a customer order during play');
      await mock.webhooksIdle();

      await laptop.upload(builder.entries.slice(at.get('play 1'), at.get('won 1')));
      const won = await synced();
      assert.deepEqual(won.windows?.moment, { kind: 'between', comingRound: 2 });
      assert.deepEqual(await cardEntries(), { normal: '1350 available', especial: '500 available' });
    } finally {
      laptop.close();
    }
  });

  it('takes the mock’s signed webhooks: the menu changes ignored, an order’s acknowledged; and reads an order in parts with the secret key', async () => {
    const menu = await client().getMenu({ eventId: SEED.eventId });
    assert.ok(menu.ok);
    const water = menu.value.entries.find((e) => e.name === 'Aigua');
    const variant = water?.variants[0];
    assert.ok(water !== undefined && variant !== undefined, 'the mock sells water');
    const before = answers.length;
    const placed = await client().createOrder({
      eventId: SEED.eventId,
      idempotencyKey: crypto.randomUUID(),
      order: {
        lines: [{ kind: 'menuEntry', menuEntryId: water.id, variantId: variant.id, optionIds: [], quantity: 1 }],
        handover: { kind: 'pickup' },
        paymentChoice: 'atHandover',
        expectedTotalCents: variant.priceCents,
      },
    });
    assert.ok(placed.ok, 'the mock takes the order');
    const ready = await fetch(`${mock.origin}/_mock/orders/${placed.value.order.id}/ready`, { method: 'POST' });
    assert.equal(ready.status, 200);
    await mock.webhooksIdle();

    const deliveries = mock.webhookDeliveries();
    assert.ok(deliveries.length > 0);
    assert.deepEqual(deliveries.filter((d) => d.status !== 'delivered'), [], 'every webhook was taken');
    // The card entries' PATCHes came back as menu.entry_updated: nothing to do, acknowledged.
    assert.ok(answers.some((a) => a.type === 'menu.entry_updated' && a.status === 200 && JSON.stringify(a.body) === JSON.stringify({ ok: true, environment: 'staging', ignored: 'menu.entry_updated' })));
    // The order: taken, and nothing decided, as no phone follows its customer.
    assert.deepEqual(
      answers.slice(before).filter((a) => a.type.startsWith('order.')).map((a) => [a.type, a.status, a.body]),
      [
        ['order.placed', 200, { ok: true, environment: 'staging', push: null }],
        ['order.ready', 200, { ok: true, environment: 'staging', push: null }],
      ],
    );

    // An order in parts, as the cloud reads it for a push (comandes.ts readOrder, with the secret key): a beer ready
    // and handed over, the bikini still being made.
    const bikini = menu.value.entries.find((e) => e.name === 'Bikini');
    const beer = menu.value.entries.find((e) => e.name === 'Birra');
    assert.ok(bikini?.variants[0] !== undefined && beer?.variants[0] !== undefined, 'the mock sells beer and bikinis');
    const inParts = await client().createOrder({
      eventId: SEED.eventId,
      idempotencyKey: crypto.randomUUID(),
      order: {
        lines: [
          { kind: 'menuEntry', menuEntryId: beer.id, variantId: beer.variants[0].id, optionIds: [], quantity: 1 },
          { kind: 'menuEntry', menuEntryId: bikini.id, variantId: bikini.variants[0].id, optionIds: [], quantity: 1 },
        ],
        handover: { kind: 'pickup' },
        paymentChoice: 'atHandover',
        expectedTotalCents: beer.variants[0].priceCents + bikini.variants[0].priceCents,
      },
    });
    assert.ok(inParts.ok);
    const [beerLine, bikiniLine] = inParts.value.order.lines;
    assert.ok(beerLine?.kind === 'menuEntry' && bikiniLine?.kind === 'menuEntry');
    for (const step of ['ready', 'handed-over']) {
      const stepped = await fetch(`${mock.origin}/_mock/orders/${inParts.value.order.id}/${step}`, { method: 'POST', body: JSON.stringify({ lineIds: [beerLine.id] }) });
      assert.equal(stepped.status, 200, step);
    }
    const read = await readOrder(fetch, { apiBase: `${mock.origin}/v1`, eventId: SEED.eventId, orderId: inParts.value.order.id }, { clientKey: MOCK_CLIENT_KEY, secretKey: MOCK_SECRET_KEY }, 4_000, true);
    assert.ok(read.ok, read.ok ? '' : read.error);
    assert.deepEqual(
      pictureOfOrder(read.order).lines?.map((l) => [l.name, l.stage]),
      // Each line by its line name (comandes ADR 0011: «Estrella», the mock's; the product's name without one).
      [
        [orderLineName(beerLine).lineName, 'withYou'],
        [orderLineName(bikiniLine).lineName, 'making'],
      ],
    );
  });
});
