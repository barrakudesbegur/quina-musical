// Ordering inside the GameRoom (src/ordering/room.ts) with fake I/O: the links per Game, the card entries' PATCHes
// through a whole night (and the rows they cost), retries, only the latest values, what Admin reads, and the phones'
// config mirrored into D1 (one write per change, retried when D1 refuses it).
// The real GameRoom runs the same code in workerd (test/worker/ordering.test.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { replayJournal, type GamePlan, type GameRecord, type JournalEntry } from '@quina/protocol';
import { problemType } from '../../../../packages/comandes/index.ts';
import { OrderingRoom, type OrderingDeps } from '../../src/ordering/room.ts';
import { comandesSecret, type ComandesSecretsEnv } from '../../src/ordering/secrets.ts';
import { SALE_REASONS } from '../../src/ordering/strings.ts';
import { ASSAIG_EVENT, IDS, MENU, NIGHT_PLAN, ORDERING_LINK as LINK, nightJournal } from '../support/night-plan.ts';

const CARD_TYPES_JSON = readFileSync(new URL('../fixtures/assets/cards/card-types.json', import.meta.url), 'utf8');


interface Sent {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fake comandes: records each request; `answer` decides each PATCH's response (200 by default). */
function fakeComandes() {
  const requests: Sent[] = [];
  /** The GETs: the event's menu (its variants) and its info (Admin's check). */
  const reads: string[] = [];
  let menuStatus = 200;
  let answer: (request: Sent) => Promise<Response> | Response = () => new Response(null, { status: 200 });
  const fetch: OrderingDeps['fetch'] = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const request: Sent = { method: init?.method ?? 'GET', url, headers, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null };
    if (request.method === 'GET') reads.push(url);
    if (request.method === 'GET' && url.endsWith('/menu') && menuStatus !== 200) return new Response(null, { status: menuStatus });
    if (request.method === 'GET') return url.endsWith('/menu') ? Response.json(MENU) : Response.json(ASSAIG_EVENT);
    requests.push(request);
    return answer(request);
  };
  return {
    fetch,
    requests,
    reads,
    patches: () => requests.filter((r) => r.method === 'PATCH'),
    answerWith(fn: typeof answer) {
      answer = fn;
    },
    failMenu(status: number) {
      menuStatus = status;
    },
  };
}

/**
 * D1's `ordering_config` row, faked as public-config.ts's put keeps it: every statement is counted, a row is written only
 * when the JSON differs, and `down` makes D1 refuse.
 */
function fakeConfigRow() {
  const d1 = { row: null as unknown, statements: 0, written: [] as unknown[], down: false };
  const publishConfig: OrderingDeps['publishConfig'] = (json) => {
    d1.statements += 1;
    if (d1.down) return Promise.reject(new Error('D1_ERROR: the database is unavailable'));
    const value: unknown = JSON.parse(json);
    if (JSON.stringify(value) !== JSON.stringify(d1.row)) {
      d1.row = value;
      d1.written.push(value);
    }
    return Promise.resolve();
  };
  return { d1, publishConfig };
}

/** The GameRoom's side, faked: its `ordering` rows, D1's config row, its record and plan, its alarm and its waitUntil. */
/** The Worker's comandes secrets in the fake rooms: staging's (LINK is on staging), with production's set apart. */
const SECRETS: ComandesSecretsEnv = { COMANDES_STAGING_SECRET_KEY: 'csk_test_secret', COMANDES_STAGING_WEBHOOK_SECRET: 'whsec_c3RhZ2luZw==', COMANDES_STAGING_PROOF_KEY: 'cpr_staging' };

function fakeRoom({ plan = NIGHT_PLAN as GamePlan | null, secrets = SECRETS, cardTypes = CARD_TYPES_JSON, devHosts = false } = {}) {
  const rows = new Map<string, string>();
  const config = fakeConfigRow();
  const writes: string[] = [];
  const alarms: number[] = [];
  const pending: Promise<unknown>[] = [];
  const comandes = fakeComandes();
  let record: GameRecord | null = null;
  let nowMs = 1_800_000_000_000;
  const deps: OrderingDeps = {
    store: {
      read: (key) => rows.get(key) ?? null,
      write: (key, body) => {
        writes.push(key);
        rows.set(key, body);
      },
    },
    game: () => record,
    plan: () => plan,
    fetchAsset: () => Promise.resolve(new Response(cardTypes, { headers: { 'content-type': 'application/json' } })),
    fetch: comandes.fetch,
    secret: (environment, kind) => comandesSecret(secrets, environment, kind),
    devHosts: () => devHosts,
    publishConfig: config.publishConfig,
    scheduleAlarm: (atMs) => {
      alarms.push(atMs);
      return Promise.resolve();
    },
    waitUntil: (promise) => void pending.push(promise),
    now: () => nowMs,
    random: () => 0.5,
    log: () => {},
  };
  const ordering = new OrderingRoom(deps);
  return {
    ordering,
    deps,
    rows,
    writes,
    alarms,
    comandes,
    /** D1's config row. */
    d1: config.d1,
    /** Every background sync started so far, done. */
    async settle() {
      while (pending.length) await pending.shift();
    },
    setRecord(next: GameRecord | null) {
      record = next;
    },
    advance(ms: number) {
      nowMs += ms;
    },
    get now() {
      return nowMs;
    },
  };
}

const patchFor = (room: ReturnType<typeof fakeRoom>, entryId: string) => room.comandes.patches().filter((p) => p.url.endsWith(`/menu/entries/${entryId}`));

describe('a Game’s comandes link (D404)', () => {
  it('none yet: phones see ordering off, nothing is sent or written', async () => {
    const room = fakeRoom();
    room.ordering.journalled([]);
    room.ordering.planChanged();
    await room.settle();
    assert.deepEqual(room.ordering.linkNow(), { gameId: null, link: null });
    assert.equal(room.comandes.requests.length, 0);
    assert.deepEqual(room.writes, []);
    // A wake puts the phones' config in D1: ordering off.
    room.ordering.called();
    await room.settle();
    assert.deepEqual(room.d1.written, [{ enabled: false }]);
  });

  it('a body that doesn’t pass is refused with every issue; nothing is written', async () => {
    const room = fakeRoom();
    const saved = await room.ordering.saveLink({ ...LINK, apiBase: 'http://comandes.barrakudesbegur.org', clientKey: 'csk_live_oops', cardEntries: { normal: 'x' } });
    assert.equal(saved.ok, false);
    assert.ok(!saved.ok);
    assert.deepEqual(saved.issues, [
      'apiBase: https on comandes.barrakudesbegur.org or comandes-staging.barrakudesbegur.org only (or http on localhost)',
      'clientKey: the client key: cpk_ and 32 lowercase letters and digits (never the secret csk_ key)',
      'cardEntries.normal: a comandes ent_ id: ent_ and 26 lowercase letters and digits',
      'cardEntries.especial: Invalid input: expected string, received undefined',
    ]);
    assert.deepEqual(room.writes, []);
  });

  it('the local mock (http on localhost) only where the env takes dev hosts (wrangler dev, the tests), never deployed', async () => {
    const mock = { ...LINK, apiBase: 'http://127.0.0.1:8711/v1' };
    const deployed = fakeRoom();
    assert.deepEqual(await deployed.ordering.saveLink(mock), { ok: false, issues: ['apiBase: https on comandes.barrakudesbegur.org or comandes-staging.barrakudesbegur.org only'] });
    assert.deepEqual(deployed.writes, []);
    assert.equal((await deployed.ordering.status()).devHosts, false);
    const dev = fakeRoom({ devHosts: true });
    assert.equal((await dev.ordering.saveLink(mock)).ok, true);
    assert.equal((await dev.ordering.status()).devHosts, true);
  });

  it('saved for the current Game (one row), normalised, and in D1 for the phones (without the push key: the Worker adds it)', async () => {
    const room = fakeRoom();
    room.setRecord(replayJournal([], 'g-assaig'));
    const saved = await room.ordering.saveLink({ ...LINK, apiBase: ' https://comandes-staging.barrakudesbegur.org/v1/ ' });
    assert.deepEqual(saved, { ok: true, gameId: 'g-assaig', link: LINK });
    await room.settle();
    assert.deepEqual(room.writes, ['link:g-assaig', 'sync']);
    assert.deepEqual(room.d1.written, [{ enabled: true, apiBase: LINK.apiBase, clientKey: LINK.clientKey, eventId: LINK.eventId, cardEntries: LINK.cardEntries }]);
    // The same link again writes nothing, not even to D1 (and still syncs: nothing differs, so nothing is sent).
    await room.ordering.saveLink(LINK);
    await room.settle();
    assert.deepEqual(room.writes, ['link:g-assaig', 'sync']);
    assert.equal(room.d1.statements, 1);
  });

  it('switched off: phones see ordering off, and nothing is sent', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink({ ...LINK, enabled: false });
    await room.settle();
    assert.deepEqual(room.d1.written, [{ enabled: false }]);
    assert.equal(room.comandes.requests.length, 0);
  });

  it('a new Game starts with the Game the cloud was on (one row); an older Game keeps its own', async () => {
    const room = fakeRoom();
    room.setRecord(replayJournal([], 'g-rehearsal'));
    await room.ordering.saveLink(LINK);
    await room.settle();
    room.setRecord(replayJournal([], 'g-night'));
    room.ordering.gameSwitched('g-rehearsal', 'g-night');
    assert.equal(room.rows.get('link:g-night'), room.rows.get('link:g-rehearsal'));
    // The tech points the night's Game at the Quina's event; the rehearsal's keeps «Assaig».
    await room.ordering.saveLink({ ...LINK, eventId: IDS.quina });
    await room.settle();
    room.setRecord(replayJournal([], 'g-rehearsal'));
    room.ordering.gameSwitched('g-night', 'g-rehearsal');
    assert.equal(room.ordering.linkNow().link?.eventId, LINK.eventId);
    room.setRecord(replayJournal([], 'g-night'));
    room.ordering.gameSwitched('g-rehearsal', 'g-night');
    assert.equal(room.ordering.linkNow().link?.eventId, IDS.quina);
    await room.settle();
    // Each switch re-sent the card entries to that Game's event.
    assert.ok(room.comandes.patches().some((p) => p.url.includes(`/events/${IDS.quina}/`)));
  });

  it('a link saved before any Game is the first Game’s', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink(LINK);
    room.setRecord(replayJournal([], 'g-first'));
    room.ordering.gameSwitched(null, 'g-first');
    assert.deepEqual(room.ordering.linkNow(), { gameId: 'g-first', link: LINK });
  });
});

describe('the card entries’ PATCHes (D403)', () => {
  it('the request: the entry’s path, the secret key, the client key, the absolute values', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink(LINK);
    await room.settle();
    const [normal] = patchFor(room, IDS.normal);
    assert.ok(normal);
    assert.equal(normal.url, `https://comandes-staging.barrakudesbegur.org/v1/events/${IDS.assaig}/menu/entries/${IDS.normal}`);
    assert.equal(normal.headers['authorization'], 'Bearer csk_test_secret');
    assert.equal(normal.headers['comandes-client'], IDS.clientKey);
    assert.equal(normal.headers['content-type'], 'application/json');
    // The price with its label (comandes ADR 0013) in the same PATCH: the normal card's «Des de la Quina 1», the especial
    // card's the rounds it plays (D81).
    assert.deepEqual(normal.body, { prices: { variants: [{ variantId: IDS.normalVariant, priceCents: 1500 }] }, priceLabel: 'Des de la Quina 1', availability: { kind: 'available' } });
    assert.deepEqual(patchFor(room, IDS.especial)[0]?.body, { prices: { variants: [{ variantId: IDS.especialVariant, priceCents: 500 }] }, priceLabel: 'Desgraciat i Quina Especial', availability: { kind: 'available' } });
    // The variants came from the event's menu, read once.
    assert.deepEqual(room.comandes.reads.filter((url) => url.endsWith('/menu')), [`https://comandes-staging.barrakudesbegur.org/v1/events/${IDS.assaig}/menu`]);
  });

  it('a whole night: one PATCH per entry whose window changed, one row per change, no alarm; about 25 rows a Game', async () => {
    const room = fakeRoom();
    const { builder, at } = nightJournal('g-night');
    room.setRecord(replayJournal([], 'g-night'));
    await room.ordering.saveLink(LINK);
    await room.settle();
    let done = 0;
    for (const [, count] of [...at].sort((a, b) => a[1] - b[1])) {
      const entries: JournalEntry[] = builder.entries.slice(done, count);
      done = count;
      room.setRecord(replayJournal(builder.entries.slice(0, count), 'g-night'));
      room.ordering.journalled(entries);
      await room.settle();
    }
    const bodies = (entryId: string) => patchFor(room, entryId).map((p) => p.body);
    // While a round of its type is on, off sale to the players only (D496: the staff sell it); in its last round and for
    // good, to everyone (`cents` null: no price left to send).
    const body = (variantId: string) => (cents: number | null, reason: string | null, label: number | string | null = null) => ({
      ...(cents === null ? {} : { prices: { variants: [{ variantId, priceCents: cents }] }, priceLabel: typeof label === 'number' ? `Des de la Quina ${String(label)}` : label }),
      availability: reason === null ? { kind: 'available' } : reason === SALE_REASONS.playing && cents !== null ? { kind: 'unavailable', reason, audience: 'customers' } : { kind: 'unavailable', reason },
    });
    const normal = body(IDS.normalVariant);
    const especial = body(IDS.especialVariant);
    const during = SALE_REASONS.playing;
    // The normal card's label is the Quina its price starts from: while Quina n plays (off sale) and after it, Quina
    // n + 1's. After Quina 5 the Desgraciat (round 6) is no Quina, so Quina 6 is round 7: the label didn't change with it.
    assert.deepEqual(bodies(IDS.normal), [
      normal(1500, null, 1),
      ...[1350, 1200, 1050, 900, 750].flatMap((c, i) => [normal(c, during, i + 2), normal(c, null, i + 2)]),
      ...[600, 450, 300, 150].flatMap((c, i) => [normal(c, during, i + 7), normal(c, null, i + 7)]),
      normal(null, during),
      normal(null, SALE_REASONS.offSale),
    ]);
    const both = 'Desgraciat i Quina Especial';
    const only = 'Només la Quina Especial';
    assert.deepEqual(bodies(IDS.especial), [especial(500, null, both), especial(500, during, only), especial(500, null, only), especial(null, during), especial(null, SALE_REASONS.offSale)]);
    // Rows: the link, then one `sync` row per change (25: the doors, each round's Intro and Bingo, the Desgraciat's and
    // the Especial's only for their card). No retry, so no alarm.
    assert.equal(room.writes.filter((k) => k === 'sync').length, 25);
    assert.deepEqual(room.writes.filter((k) => k !== 'sync'), ['link:g-night']);
    assert.deepEqual(room.alarms, []);
  });

  it('landings, Lines and Checks inside a round send nothing', async () => {
    const room = fakeRoom();
    const { builder, at } = nightJournal('g-quiet');
    room.setRecord(replayJournal(builder.entries.slice(0, at.get('play 3')), 'g-quiet'));
    await room.ordering.saveLink(LINK);
    await room.settle();
    const before = room.comandes.patches().length;
    for (const name of ['check 3']) {
      room.setRecord(replayJournal(builder.entries.slice(0, at.get(name)), 'g-quiet'));
      room.ordering.journalled(builder.entries.slice(at.get('play 3'), at.get(name)));
      await room.settle();
    }
    assert.equal(room.comandes.patches().length, before);
  });

  it('a failure that may pass is retried with the alarm, with backoff, until comandes takes it', async () => {
    const room = fakeRoom();
    let up = false;
    room.comandes.answerWith(() => (up ? new Response(null, { status: 204 }) : Response.json({ type: problemType('internal'), title: 'Down', status: 503, code: 'internal' }, { status: 503, headers: { 'content-type': 'application/problem+json' } })));
    await room.ordering.saveLink(LINK);
    await room.settle();
    // First retry about 2 s later (equal jitter: between 1 and 2 s; the fake random gives the middle).
    assert.deepEqual(room.alarms, [room.now + 1500]);
    let status = await room.ordering.status();
    assert.deepEqual(status.retry, { attempt: 1, atMs: room.now + 1500 });
    assert.equal(status.entries[0]?.last?.error, 'HTTP 503: internal · Down');
    assert.equal(status.entries[0]?.pending, true);
    // The alarm before it's due (the laptop's silence check): nothing sent, the retry's time back.
    assert.equal(await room.ordering.alarm(room.now), room.now + 1500);
    assert.equal(room.comandes.patches().length, 2);
    room.advance(1500);
    assert.equal(await room.ordering.alarm(room.now), room.now + 3000);
    assert.equal(room.comandes.patches().length, 4);
    room.advance(3000);
    up = true;
    assert.equal(await room.ordering.alarm(room.now), null);
    assert.equal(room.comandes.patches().length, 6);
    status = await room.ordering.status();
    assert.equal(status.retry, null);
    assert.deepEqual(status.entries.map((e) => [e.last?.ok, e.pending]), [[true, false], [true, false]]);
  });

  it('while a retry waits, entries that change nothing wait for it too; a new window goes at once', async () => {
    const room = fakeRoom();
    const { builder, at } = nightJournal('g-outage');
    room.comandes.answerWith(() => new Response(null, { status: 503 }));
    room.setRecord(replayJournal(builder.entries.slice(0, at.get('play 1')), 'g-outage'));
    await room.ordering.saveLink(LINK);
    await room.settle();
    assert.equal(room.comandes.patches().length, 2);
    // A Check in the round: its scene entries move no window, so nothing goes before the retry's alarm.
    room.setRecord(replayJournal(builder.entries.slice(0, at.get('check 1')), 'g-outage'));
    room.ordering.journalled(builder.entries.slice(at.get('play 1'), at.get('check 1')));
    room.ordering.planChanged();
    await room.settle();
    assert.equal(room.comandes.patches().length, 2);
    // The Bingo: normal cards on sale again, sent at once (the especial, still owed, goes with it).
    room.setRecord(replayJournal(builder.entries.slice(0, at.get('won 1')), 'g-outage'));
    room.ordering.journalled(builder.entries.slice(at.get('check 1'), at.get('won 1')));
    await room.settle();
    assert.equal(room.comandes.patches().length, 4);
    assert.equal((await room.ordering.status()).retry?.attempt, 2);
  });

  it('comandes’s Retry-After is honoured', async () => {
    const room = fakeRoom();
    room.comandes.answerWith(() => new Response(null, { status: 429, headers: { 'retry-after': '30' } }));
    await room.ordering.saveLink(LINK);
    await room.settle();
    assert.deepEqual(room.alarms, [room.now + 30_000]);
  });

  it('a failure that needs a person (a wrong entry) isn’t retried by itself; «Sincronitza ara» sends again', async () => {
    const room = fakeRoom();
    room.comandes.answerWith((r) => new Response(null, { status: r.url.endsWith(IDS.normal) ? 404 : 200 }));
    await room.ordering.saveLink(LINK);
    await room.settle();
    assert.deepEqual(room.alarms, []);
    const status = await room.ordering.status();
    assert.deepEqual(status.entries.map((e) => [e.last?.ok, e.last?.transient, e.pending]), [[false, false, true], [true, false, false]]);
    room.comandes.answerWith(() => new Response(null, { status: 200 }));
    const after = await room.ordering.syncNow();
    // Both again, forced; both taken now.
    assert.equal(room.comandes.patches().length, 4);
    assert.deepEqual(after.entries.map((e) => [e.last?.ok, e.pending]), [[true, false], [true, false]]);
  });

  it('an entry that isn’t on the event’s menu can’t be priced (a person fixes it); the menu down is retried', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink({ ...LINK, cardEntries: { ...LINK.cardEntries, normal: 'ent_01kd8n0tth3re0000000000000' } });
    await room.settle();
    let status = await room.ordering.status();
    assert.deepEqual(status.entries.map((e) => [e.last?.ok, e.last?.transient]), [[false, false], [true, false]]);
    assert.equal(status.entries[0]?.last?.error, "ent_01kd8n0tth3re0000000000000 is not on the event's menu (a wrong id, or not visible to customers)");
    assert.equal(patchFor(room, 'ent_01kd8n0tth3re0000000000000').length, 0);
    assert.equal(status.retry, null);

    const down = fakeRoom();
    down.comandes.failMenu(503);
    await down.ordering.saveLink(LINK);
    await down.settle();
    status = await down.ordering.status();
    assert.equal(down.comandes.patches().length, 0);
    assert.deepEqual(status.entries.map((e) => [e.last?.status, e.last?.transient]), [[503, true], [503, true]]);
    assert.equal(status.retry?.attempt, 1);
  });

  it('no answer (offline, a timeout) is retried', async () => {
    const room = fakeRoom();
    room.comandes.answerWith(() => Promise.reject(new TypeError('fetch failed')));
    await room.ordering.saveLink(LINK);
    await room.settle();
    const status = await room.ordering.status();
    assert.equal(status.entries[0]?.last?.status, null);
    assert.equal(status.entries[0]?.last?.error, 'no answer: fetch failed');
    assert.equal(status.retry?.attempt, 1);
  });

  it('only the latest wanted values count: a change while a PATCH is on its way is sent once it’s back', async () => {
    const room = fakeRoom();
    const { builder, at } = nightJournal('g-race');
    const release: (() => void)[] = [];
    room.comandes.answerWith(() => new Promise<Response>((resolve) => release.push(() => resolve(new Response(null, { status: 200 })))));
    room.setRecord(replayJournal(builder.entries.slice(0, at.get('doors')), 'g-race'));
    await room.ordering.saveLink(LINK);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(release.length, 2);
    // Quina 1 is introduced, then won, while the doors' PATCHes are still out.
    for (const name of ['intro 1', 'won 1']) {
      room.setRecord(replayJournal(builder.entries.slice(0, at.get(name)), 'g-race'));
      room.ordering.journalled(builder.entries);
    }
    for (const r of release.splice(0)) r();
    await new Promise((resolve) => setImmediate(resolve));
    for (const r of release.splice(0)) r();
    await room.settle();
    // The doors' two, then only the latest (Quina 1 won: 13.50 € on sale); the Intro's values were never sent.
    const normal = patchFor(room, IDS.normal).map((p) => p.body);
    assert.deepEqual(normal, [
      { prices: { variants: [{ variantId: IDS.normalVariant, priceCents: 1500 }] }, priceLabel: 'Des de la Quina 1', availability: { kind: 'available' } },
      { prices: { variants: [{ variantId: IDS.normalVariant, priceCents: 1350 }] }, priceLabel: 'Des de la Quina 2', availability: { kind: 'available' } },
    ]);
  });

  it('a link switched off drops a retry that was due', async () => {
    const room = fakeRoom();
    room.comandes.answerWith(() => new Response(null, { status: 502 }));
    await room.ordering.saveLink(LINK);
    await room.settle();
    assert.ok((await room.ordering.status()).retry);
    await room.ordering.saveLink({ ...LINK, enabled: false });
    await room.settle();
    assert.equal((await room.ordering.status()).retry, null);
    assert.equal(await room.ordering.alarm(room.now + 60_000), null);
  });

  it('a link to another entry sends again; a wake (a new OrderingRoom on the same rows) sends nothing it already sent', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink(LINK);
    await room.settle();
    await room.ordering.saveLink({ ...LINK, cardEntries: { ...LINK.cardEntries, normal: IDS.otherNormal } });
    await room.settle();
    assert.equal(patchFor(room, IDS.otherNormal).length, 1);
    assert.equal(patchFor(room, IDS.especial).length, 1);
    // A wake: the GameRoom's memory is gone, its rows are not. Its first look sends nothing comandes already has.
    const pending: Promise<unknown>[] = [];
    const woken = new OrderingRoom({
      store: { read: (key) => room.rows.get(key) ?? null, write: (key, body) => room.rows.set(key, body) },
      game: () => null,
      plan: () => NIGHT_PLAN,
      fetchAsset: () => Promise.resolve(new Response(CARD_TYPES_JSON)),
      fetch: room.comandes.fetch,
      secret: (environment, kind) => comandesSecret(SECRETS, environment, kind),
      devHosts: () => false,
      publishConfig: room.deps.publishConfig,
      scheduleAlarm: () => Promise.resolve(),
      waitUntil: (promise) => void pending.push(promise),
      now: () => room.now,
      random: () => 0.5,
      log: () => {},
    });
    const sent = room.comandes.patches().length;
    woken.planChanged();
    await Promise.all(pending);
    assert.equal(room.comandes.patches().length, sent);
  });
});

describe('the phones’ config in D1 (/ordering.json never wakes the GameRoom)', () => {
  const on = (eventId: string) => ({ enabled: true, apiBase: LINK.apiBase, clientKey: LINK.clientKey, eventId, cardEntries: LINK.cardEntries });
  const RETRY_MS = 30_000;

  it('a save writes it once; a new Game that copies the link writes nothing; Admin’s resume of an older Game writes its own', async () => {
    const room = fakeRoom();
    room.setRecord(replayJournal([], 'g-assaig'));
    await room.ordering.saveLink(LINK);
    assert.deepEqual(room.d1.written, [on(IDS.assaig)]);
    // The night's Game starts with the rehearsal's link: the same config, so not even a statement.
    room.setRecord(replayJournal([], 'g-nit'));
    room.ordering.gameSwitched('g-assaig', 'g-nit');
    await room.settle();
    assert.equal(room.d1.statements, 1);
    await room.ordering.saveLink({ ...LINK, eventId: IDS.quina });
    // Admin resumes the rehearsal: its own link («Assaig») goes back to the phones.
    room.setRecord(replayJournal([], 'g-assaig'));
    room.ordering.gameSwitched('g-nit', 'g-assaig');
    await room.settle();
    assert.deepEqual(room.d1.written, [on(IDS.assaig), on(IDS.quina), on(IDS.assaig)]);
    assert.equal(room.d1.statements, 3);
    // Calls into the GameRoom, the journal and a plan save change nothing of it: no statement, no alarm.
    room.ordering.called();
    room.ordering.journalled(nightJournal('g-assaig').builder.entries.slice(0, 3));
    room.ordering.planChanged();
    await room.settle();
    assert.equal(room.d1.statements, 3);
    assert.deepEqual(room.alarms, []);
  });

  it('a wake puts it with one statement, which writes nothing when D1 already has it', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink(LINK);
    const pending: Promise<unknown>[] = [];
    const woken = new OrderingRoom({ ...room.deps, waitUntil: (promise) => void pending.push(promise) });
    woken.called();
    woken.called();
    await Promise.all(pending);
    assert.equal(room.d1.statements, 2);
    assert.deepEqual(room.d1.written, [on(IDS.assaig)]);
  });

  it('D1 down: the save still succeeds, and the alarm set for it tries again until D1 takes it', async () => {
    const room = fakeRoom();
    room.setRecord(replayJournal([], 'g-assaig'));
    room.d1.down = true;
    const failedAt = room.now;
    const saved = await room.ordering.saveLink(LINK);
    assert.deepEqual(saved, { ok: true, gameId: 'g-assaig', link: LINK });
    assert.ok(room.rows.has('link:g-assaig'));
    assert.deepEqual(room.alarms, [room.now + RETRY_MS]);
    // Admin hears the phones don't see it yet, since the first refusal.
    assert.deepEqual((await room.ordering.status()).configMirror, { behind: true, sinceMs: failedAt });
    // Calls into the GameRoom before it's due don't hammer D1.
    room.ordering.called();
    await room.settle();
    assert.equal(room.d1.statements, 1);
    // The alarm with D1 still down: tried, and it wants the alarm again.
    room.advance(RETRY_MS);
    assert.equal(await room.ordering.alarm(room.now), room.now + RETRY_MS);
    assert.equal(room.d1.statements, 2);
    assert.deepEqual((await room.ordering.status()).configMirror, { behind: true, sinceMs: failedAt });
    // D1 back: the next alarm writes it, and wants no other.
    room.d1.down = false;
    room.advance(RETRY_MS);
    assert.equal(await room.ordering.alarm(room.now), null);
    assert.deepEqual(room.d1.written, [on(IDS.assaig)]);
    await room.settle();
    assert.equal(room.d1.statements, 3);
    assert.deepEqual((await room.ordering.status()).configMirror, { behind: false, sinceMs: null });
  });

  it('D1 down: a call into the GameRoom once the retry is due writes it', async () => {
    const room = fakeRoom();
    room.d1.down = true;
    await room.ordering.saveLink(LINK);
    room.d1.down = false;
    room.advance(RETRY_MS - 1);
    room.ordering.called();
    await room.settle();
    assert.deepEqual(room.d1.written, []);
    room.advance(1);
    room.ordering.called();
    await room.settle();
    assert.deepEqual(room.d1.written, [on(IDS.assaig)]);
  });

  it('D1 down, then the GameRoom evicted: its next wake writes it', async () => {
    const room = fakeRoom();
    room.d1.down = true;
    await room.ordering.saveLink(LINK);
    room.d1.down = false;
    const pending: Promise<unknown>[] = [];
    const woken = new OrderingRoom({ ...room.deps, waitUntil: (promise) => void pending.push(promise) });
    woken.called();
    await Promise.all(pending);
    assert.deepEqual(room.d1.written, [on(IDS.assaig)]);
  });

  it('a save while D1 is still writing the last one goes once that’s done, so the newest is D1’s', async () => {
    const room = fakeRoom();
    let release: () => void = () => {};
    const order: string[] = [];
    const slow = new OrderingRoom({
      ...room.deps,
      publishConfig: async (json) => {
        const { eventId } = JSON.parse(json) as { eventId: string };
        order.push(`start ${eventId}`);
        if (eventId === IDS.assaig) await new Promise<void>((resolve) => (release = resolve));
        order.push(`done ${eventId}`);
        await room.deps.publishConfig(json);
      },
    });
    const first = slow.saveLink(LINK);
    const second = slow.saveLink({ ...LINK, eventId: IDS.quina });
    release();
    await Promise.all([first, second]);
    assert.deepEqual(order, [`start ${IDS.assaig}`, `done ${IDS.assaig}`, `start ${IDS.quina}`, `done ${IDS.quina}`]);
    assert.deepEqual(room.d1.written.at(-1), on(IDS.quina));
  });
});

describe('comandes’s two environments: the link’s apiBase picks the secret key', () => {
  const PRODUCTION = { ...LINK, apiBase: 'https://comandes.barrakudesbegur.org/v1' };
  const BOTH: ComandesSecretsEnv = { ...SECRETS, COMANDES_SECRET_KEY: 'csk_production', COMANDES_WEBHOOK_SECRET: 'whsec_cHJvZHVjdGlvbg==' };
  const authorizations = (room: ReturnType<typeof fakeRoom>) => room.comandes.patches().map((p) => [new URL(p.url).hostname, p.headers.authorization]);

  it('a staging link PATCHes with staging’s key; moved to production, with production’s, at production’s host', async () => {
    const room = fakeRoom({ secrets: BOTH });
    await room.ordering.saveLink(LINK);
    await room.settle();
    assert.deepEqual(authorizations(room), [
      ['comandes-staging.barrakudesbegur.org', 'Bearer csk_test_secret'],
      ['comandes-staging.barrakudesbegur.org', 'Bearer csk_test_secret'],
    ]);
    assert.deepEqual((await room.ordering.status()).environment, { name: 'staging', secrets: { secretKey: true, webhookSecret: true, proofKey: true } });

    await room.ordering.saveLink(PRODUCTION);
    await room.settle();
    assert.deepEqual(authorizations(room).slice(2), [
      ['comandes.barrakudesbegur.org', 'Bearer csk_production'],
      ['comandes.barrakudesbegur.org', 'Bearer csk_production'],
    ]);
    const status = await room.ordering.status();
    assert.deepEqual(status.environment, { name: 'production', secrets: { secretKey: true, webhookSecret: true, proofKey: false } });
    assert.deepEqual(status.problems, []);
  });

  it('a production link with only staging’s secrets sends nothing, and says production’s key is missing', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink(PRODUCTION);
    await room.settle();
    assert.equal(room.comandes.patches().length, 0);
    const status = await room.ordering.status();
    assert.deepEqual(status.problems, [{ code: 'noSecretKey', environment: 'production' }]);
    assert.deepEqual(status.environment, { name: 'production', secrets: { secretKey: false, webhookSecret: false, proofKey: false } });
  });

  it('the local mock (dev hosts) is staging; no link has no environment, and no missing key', async () => {
    const dev = fakeRoom({ devHosts: true });
    await dev.ordering.saveLink({ ...LINK, apiBase: 'http://127.0.0.1:8711/v1' });
    await dev.settle();
    assert.deepEqual(authorizations(dev), [
      ['127.0.0.1', 'Bearer csk_test_secret'],
      ['127.0.0.1', 'Bearer csk_test_secret'],
    ]);
    assert.equal((await dev.ordering.status()).environment?.name, 'staging');

    const none = fakeRoom({ secrets: {} });
    const status = await none.ordering.status();
    assert.equal(status.environment, null);
    assert.deepEqual(status.problems, []);
  });
});

describe('what Admin reads (GET /api/ordering/status)', () => {
  it('the windows now, the event’s name, each entry’s last result', async () => {
    const room = fakeRoom();
    await room.ordering.saveLink(LINK);
    await room.settle();
    const status = await room.ordering.status();
    assert.deepEqual(status.event, { ok: true, name: 'Assaig', status: 'open', paused: false });
    assert.deepEqual(status.windows?.moment, { kind: 'between', comingRound: 1 });
    assert.deepEqual(status.windows?.windows.map((w) => [w.cardType, w.priceCents, w.availability.kind]), [['normal', 1500, 'available'], ['especial', 500, 'available']]);
    assert.deepEqual(status.problems, []);
    assert.deepEqual(status.entries.map((e) => [e.cardType, e.entryId, e.last?.ok, e.pending]), [['normal', IDS.normal, true, false], ['especial', IDS.especial, true, false]]);
    assert.equal(status.syncing, false);
  });

  it('says why nothing can be sent: no secret key, no plan, no card types', async () => {
    const noSecret = fakeRoom({ secrets: { ...SECRETS, COMANDES_STAGING_SECRET_KEY: undefined, COMANDES_SECRET_KEY: 'csk_production_only' } });
    await noSecret.ordering.saveLink(LINK);
    await noSecret.settle();
    assert.equal(noSecret.comandes.patches().length, 0);
    const status = await noSecret.ordering.status();
    assert.deepEqual(status.problems, [{ code: 'noSecretKey', environment: 'staging' }]);
    assert.deepEqual(status.environment, { name: 'staging', secrets: { secretKey: false, webhookSecret: true, proofKey: true } });
    assert.deepEqual(status.entries.map((e) => e.pending), [true, true]);
    // A secret that isn't comandes's (a Stripe key pasted by mistake) is as good as none: never sent.
    const wrongSecret = fakeRoom({ secrets: { ...SECRETS, COMANDES_STAGING_SECRET_KEY: 'sk_test_not_comandes' } });
    await wrongSecret.ordering.saveLink(LINK);
    await wrongSecret.settle();
    assert.equal(wrongSecret.comandes.patches().length, 0);
    assert.deepEqual((await wrongSecret.ordering.status()).problems, [{ code: 'noSecretKey', environment: 'staging' }]);

    const noPlan = fakeRoom({ plan: null });
    await noPlan.ordering.saveLink(LINK);
    await noPlan.settle();
    assert.equal(noPlan.comandes.patches().length, 0);
    assert.deepEqual((await noPlan.ordering.status()).problems, [{ code: 'noPlan' }]);

    // card-types.json missing (the SPA fallback answers the player's page): availability alone is still sent.
    const noTypes = fakeRoom({ cardTypes: '<!doctype html><title>Quina</title>' });
    await noTypes.ordering.saveLink(LINK);
    await noTypes.settle();
    const problems = (await noTypes.ordering.status()).problems;
    assert.equal(problems[0]?.code, 'cardTypes');
    assert.deepEqual(noTypes.comandes.patches().map((p) => p.body), [{ availability: { kind: 'available' } }, { availability: { kind: 'available' } }]);

    const noPrice = fakeRoom({ cardTypes: JSON.stringify([{ type: 'normal', priceCents: 150 }, { type: 'especial', priceCents: null }]) });
    assert.deepEqual((await noPrice.ordering.status()).problems, [{ code: 'noPrice', cardType: 'especial' }]);
  });
});
