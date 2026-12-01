// Whether ordering is on (apps/player/ordering/shell.svelte.ts): the cloud's /ordering.json (or the mock's /_mock),
// the last copy kept, the store loaded only once an event is named, a new store for a new event, the bar drawer's
// pages, and a table link with ordering off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import { CONFIG, EVENT, MENU, MemoryStore, TABLES, fakeClient, ok, order } from './fixtures.ts';

registerSvelteModules();
const { OrderingShell, CONFIG_KEY } = await import('../../../../../player/ordering/shell.svelte.ts');
const { OrderingStore } = await import('../../../../../player/ordering/model.svelte.ts');
const { tableArrival } = await import('../../../../../player/ordering/logic/table.ts');

function shell(answers: unknown[], storage = new MemoryStore(), mockApi: string | null = null) {
  const asked: string[] = [];
  let destination: { kind: 'table'; tableId: string } | { kind: 'place'; place: string } | null = null;
  let loads = 0;
  const fake = fakeClient({ getEvent: ok(EVENT), getMenu: ok(MENU), listTables: ok(TABLES), listOrders: ok({ items: [order({ status: 'placed' })] }) });
  const fetchImpl = async (url: string | URL | Request) => {
    asked.push(String(url));
    const next = answers.length > 1 ? answers.shift() : answers[0];
    return { ok: next !== 'down', json: async () => next } as Response;
  };
  let clock = 0;
  const s = new OrderingShell({
    storage,
    cookies: null,
    destination: { get destination() { return destination; }, set: (next) => (destination = next) },
    mockApi,
    fetch: fetchImpl as typeof fetch,
    now: () => clock,
    load: async () => {
      loads += 1;
      return {
        tableArrival,
        createOrderingStore: (options: ConstructorParameters<typeof OrderingStore>[0]) => new OrderingStore({ ...options, client: fake.client }),
        followPush: () => {},
      } as never;
    },
  });
  return { s, asked, loads: () => loads, table: () => (destination?.kind === 'table' ? destination.tableId : null), tick: (ms: number) => (clock += ms), storage };
}

test('off: no store, nothing of comandes loaded; on: the store, loaded once', async () => {
  const off = shell([{ enabled: false }]);
  off.s.start();
  await off.s.ready();
  assert.equal(off.s.on, false);
  assert.equal(off.loads(), 0, 'a Game without ordering never downloads the client');
  assert.deepEqual(off.asked, ['/ordering.json']);

  const on = shell([CONFIG]);
  on.s.start();
  await on.s.ready();
  assert.equal(on.s.on, true);
  assert.equal(on.s.store?.eventId, 'evt_1');
  assert.equal(on.loads(), 1);
  assert.deepEqual(JSON.parse(on.storage.getItem(CONFIG_KEY) ?? 'null'), CONFIG, 'the last copy is kept');
});

test('asked again at most once a minute; a new event makes a new store; switched off, it goes', async () => {
  const t = shell([CONFIG, CONFIG, { ...CONFIG, eventId: 'evt_2' }, { enabled: false }]);
  t.s.start();
  await t.s.ready();
  const first = t.s.store;
  await t.s.ask();
  assert.equal(t.asked.length, 1, 'too soon');
  t.tick(60_000);
  await t.s.ask();
  assert.equal(t.s.store, first, 'the same event: the same store');
  t.tick(60_000);
  await t.s.ask();
  assert.equal(t.s.store?.eventId, 'evt_2');
  assert.notEqual(t.s.store, first);
  t.tick(60_000);
  await t.s.ask();
  assert.equal(t.s.store, null);
});

test('offline at the start: the kept copy keeps ordering on', async () => {
  const storage = new MemoryStore();
  storage.setItem(CONFIG_KEY, JSON.stringify(CONFIG));
  const t = shell(['down'], storage);
  t.s.start();
  await t.s.ready();
  assert.equal(t.s.on, true);
});

test("the review hint asks the mock's /_mock instead of the cloud", async () => {
  const mock = { apiUrl: 'http://localhost:8750/v1', eventId: 'evt_1', clientKey: CONFIG.clientKey, seed: { cards: { normal: { entryId: 'n' }, special: { entryId: 'e' } } } };
  const t = shell([mock], new MemoryStore(), 'http://localhost:8750/v1');
  t.s.start();
  await t.s.ready();
  assert.deepEqual(t.asked, ['http://localhost:8750/_mock']);
  assert.equal(t.s.store?.config.push, null, 'no push without a cloud');
});

test("the bar drawer opens on Comandes while an order is open, else Menú; open, it goes to an order's page", async () => {
  const t = shell([CONFIG]);
  t.s.start();
  await t.s.ready();
  await t.s.store?.refresh();
  t.s.navigate({ kind: 'auto' }, true);
  assert.deepEqual(t.s.bar, { tab: 'menu', pages: [] }, 'no customer yet: no orders');
  t.s.navigate({ kind: 'order', orderId: 'ord_1' }, false);
  assert.deepEqual(t.s.bar, { tab: 'orders', pages: [{ kind: 'order', orderId: 'ord_1' }] });
  t.s.navigate({ kind: 'auto' }, false);
  assert.equal(t.s.bar.pages.length, 1, 'the corner while open changes nothing');
});

test('a table link with ordering off: an id is saved for later; a bad one is not', async () => {
  const t = shell([{ enabled: false }]);
  t.s.start();
  assert.deepEqual(await t.s.arriveAtTable('k7m2q'), { kind: 'savedForLater', tableId: 'k7m2q' });
  assert.equal(t.table(), 'k7m2q');
  assert.deepEqual(await t.s.arriveAtTable('K7M2Q'), { kind: 'unknown' });
  assert.equal(t.table(), 'k7m2q');
});
