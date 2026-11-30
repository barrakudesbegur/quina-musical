// Ordering inside the GameRoom (src/ordering/room.ts) with fake I/O: the links per Game, the card entries' PATCHes
// through a whole night (and the rows they cost), retries, only the latest values, and what Admin and phones read.
// The real GameRoom runs the same code in workerd (test/worker/ordering.test.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { replayJournal, type GamePlan, type GameRecord, type JournalEntry } from '@quina/protocol';
import { problemType } from '../../../../packages/comandes/index.ts';
import { OrderingRoom, type OrderingDeps } from '../../src/ordering/room.ts';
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

/** The GameRoom's side, faked: its `ordering` rows, its record and plan, its alarm and its waitUntil. */
function fakeRoom({ plan = NIGHT_PLAN as GamePlan | null, secretKey = 'csk_test_secret' as string | null, cardTypes = CARD_TYPES_JSON } = {}) {
  const rows = new Map<string, string>();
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
    secretKey: () => secretKey,
    vapidPublicKey: () => 'BPublicVapidKey',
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
    rows,
    writes,
    alarms,
    comandes,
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
    assert.deepEqual(room.ordering.config(), { enabled: false });
    assert.deepEqual(room.ordering.linkNow(), { gameId: null, link: null });
    assert.equal(room.comandes.requests.length, 0);
    assert.deepEqual(room.writes, []);
  });

  it('a body that doesn’t pass is refused with every issue; nothing is written', () => {
    const room = fakeRoom();
    const saved = room.ordering.saveLink({ ...LINK, apiBase: 'http://comandes.barrakudesbegur.org', clientKey: 'csk_live_oops', cardEntries: { normal: 'x' } });
    assert.equal(saved.ok, false);
    assert.ok(!saved.ok);
    assert.deepEqual(saved.issues, [
      'apiBase: https on *.barrakudesbegur.org only (http just for localhost)',
      'clientKey: the client key: cpk_ and 32 lowercase letters and digits (never the secret csk_ key)',
      'cardEntries.normal: a comandes ent_ id: ent_ and 26 lowercase letters and digits',
      'cardEntries.especial: Invalid input: expected string, received undefined',
    ]);
    assert.deepEqual(room.writes, []);
  });

  it('saved for the current Game (one row), normalised, and served to phones with the push key', async () => {
    const room = fakeRoom();
    room.setRecord(replayJournal([], 'g-assaig'));
    const saved = room.ordering.saveLink({ ...LINK, apiBase: ' https://comandes-staging.barrakudesbegur.org/v1/ ' });
    assert.deepEqual(saved, { ok: true, gameId: 'g-assaig', link: LINK });
    await room.settle();
    assert.deepEqual(room.writes, ['link:g-assaig', 'sync']);
    assert.deepEqual(room.ordering.config(), {
      enabled: true,
      apiBase: LINK.apiBase,
      clientKey: LINK.clientKey,
      eventId: LINK.eventId,
      cardEntries: LINK.cardEntries,
      push: { vapidPublicKey: 'BPublicVapidKey' },
    });
    // The same link again writes nothing (and still syncs: nothing differs, so nothing is sent).
    room.ordering.saveLink(LINK);
    await room.settle();
    assert.deepEqual(room.writes, ['link:g-assaig', 'sync']);
  });

  it('switched off: phones see ordering off, and nothing is sent', async () => {
    const room = fakeRoom();
    room.ordering.saveLink({ ...LINK, enabled: false });
    await room.settle();
    assert.deepEqual(room.ordering.config(), { enabled: false });
    assert.equal(room.comandes.requests.length, 0);
  });

  it('a new Game starts with the Game the cloud was on (one row); an older Game keeps its own', async () => {
    const room = fakeRoom();
    room.setRecord(replayJournal([], 'g-rehearsal'));
    room.ordering.saveLink(LINK);
    await room.settle();
    room.setRecord(replayJournal([], 'g-night'));
    room.ordering.gameSwitched('g-rehearsal', 'g-night');
    assert.equal(room.rows.get('link:g-night'), room.rows.get('link:g-rehearsal'));
    // The tech points the night's Game at the Quina's event; the rehearsal's keeps «Assaig».
    room.ordering.saveLink({ ...LINK, eventId: IDS.quina });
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

  it('a link saved before any Game is the first Game’s', () => {
    const room = fakeRoom();
    room.ordering.saveLink(LINK);
    room.setRecord(replayJournal([], 'g-first'));
    room.ordering.gameSwitched(null, 'g-first');
    assert.deepEqual(room.ordering.linkNow(), { gameId: 'g-first', link: LINK });
  });
});

describe('the card entries’ PATCHes (D403)', () => {
  it('the request: the entry’s path, the secret key, the client key, the absolute values', async () => {
    const room = fakeRoom();
    room.ordering.saveLink(LINK);
    await room.settle();
    const [normal] = patchFor(room, IDS.normal);
    assert.ok(normal);
    assert.equal(normal.url, `https://comandes-staging.barrakudesbegur.org/v1/events/${IDS.assaig}/menu/entries/${IDS.normal}`);
    assert.equal(normal.headers['authorization'], 'Bearer csk_test_secret');
    assert.equal(normal.headers['comandes-client'], IDS.clientKey);
    assert.equal(normal.headers['content-type'], 'application/json');
    assert.deepEqual(normal.body, { prices: { variants: [{ variantId: IDS.normalVariant, priceCents: 1500 }] }, availability: { kind: 'available' } });
    assert.deepEqual(patchFor(room, IDS.especial)[0]?.body, { prices: { variants: [{ variantId: IDS.especialVariant, priceCents: 500 }] }, availability: { kind: 'available' } });
    // The variants came from the event's menu, read once.
    assert.deepEqual(room.comandes.reads.filter((url) => url.endsWith('/menu')), [`https://comandes-staging.barrakudesbegur.org/v1/events/${IDS.assaig}/menu`]);
  });

  it('a whole night: one PATCH per entry whose window changed, one row per change, no alarm; about 25 rows a Game', async () => {
    const room = fakeRoom();
    const { builder, at } = nightJournal('g-night');
    room.setRecord(replayJournal([], 'g-night'));
    room.ordering.saveLink(LINK);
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
    const body = (variantId: string) => (cents: number | null, reason: string | null) => ({
      ...(cents === null ? {} : { prices: { variants: [{ variantId, priceCents: cents }] } }),
      availability: reason ? { kind: 'unavailable', reason } : { kind: 'available' },
    });
    const normal = body(IDS.normalVariant);
    const especial = body(IDS.especialVariant);
    const during = SALE_REASONS.playing;
    assert.deepEqual(bodies(IDS.normal), [
      normal(1500, null),
      ...[1350, 1200, 1050, 900, 750].flatMap((c) => [normal(c, during), normal(c, null)]),
      ...[600, 450, 300, 150].flatMap((c) => [normal(c, during), normal(c, null)]),
      normal(null, during),
      normal(null, SALE_REASONS.offSale),
    ]);
    assert.deepEqual(bodies(IDS.especial), [especial(500, null), especial(500, during), especial(500, null), especial(null, during), especial(null, SALE_REASONS.offSale)]);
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
    room.ordering.saveLink(LINK);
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
    room.ordering.saveLink(LINK);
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
    room.ordering.saveLink(LINK);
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
    room.ordering.saveLink(LINK);
    await room.settle();
    assert.deepEqual(room.alarms, [room.now + 30_000]);
  });

  it('a failure that needs a person (a wrong entry) isn’t retried by itself; «Sincronitza ara» sends again', async () => {
    const room = fakeRoom();
    room.comandes.answerWith((r) => new Response(null, { status: r.url.endsWith(IDS.normal) ? 404 : 200 }));
    room.ordering.saveLink(LINK);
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
    room.ordering.saveLink({ ...LINK, cardEntries: { ...LINK.cardEntries, normal: 'ent_01kd8n0tth3re0000000000000' } });
    await room.settle();
    let status = await room.ordering.status();
    assert.deepEqual(status.entries.map((e) => [e.last?.ok, e.last?.transient]), [[false, false], [true, false]]);
    assert.equal(status.entries[0]?.last?.error, "ent_01kd8n0tth3re0000000000000 is not on the event's menu (a wrong id, or not visible to customers)");
    assert.equal(patchFor(room, 'ent_01kd8n0tth3re0000000000000').length, 0);
    assert.equal(status.retry, null);

    const down = fakeRoom();
    down.comandes.failMenu(503);
    down.ordering.saveLink(LINK);
    await down.settle();
    status = await down.ordering.status();
    assert.equal(down.comandes.patches().length, 0);
    assert.deepEqual(status.entries.map((e) => [e.last?.status, e.last?.transient]), [[503, true], [503, true]]);
    assert.equal(status.retry?.attempt, 1);
  });

  it('no answer (offline, a timeout) is retried', async () => {
    const room = fakeRoom();
    room.comandes.answerWith(() => Promise.reject(new TypeError('fetch failed')));
    room.ordering.saveLink(LINK);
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
    room.ordering.saveLink(LINK);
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
      { prices: { variants: [{ variantId: IDS.normalVariant, priceCents: 1500 }] }, availability: { kind: 'available' } },
      { prices: { variants: [{ variantId: IDS.normalVariant, priceCents: 1350 }] }, availability: { kind: 'available' } },
    ]);
  });

  it('a link switched off drops a retry that was due', async () => {
    const room = fakeRoom();
    room.comandes.answerWith(() => new Response(null, { status: 502 }));
    room.ordering.saveLink(LINK);
    await room.settle();
    assert.ok((await room.ordering.status()).retry);
    room.ordering.saveLink({ ...LINK, enabled: false });
    await room.settle();
    assert.equal((await room.ordering.status()).retry, null);
    assert.equal(await room.ordering.alarm(room.now + 60_000), null);
  });

  it('a link to another entry sends again; a wake (a new OrderingRoom on the same rows) sends nothing it already sent', async () => {
    const room = fakeRoom();
    room.ordering.saveLink(LINK);
    await room.settle();
    room.ordering.saveLink({ ...LINK, cardEntries: { ...LINK.cardEntries, normal: IDS.otherNormal } });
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
      secretKey: () => 'csk_test_secret',
      vapidPublicKey: () => null,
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
    assert.deepEqual(woken.config(), { enabled: true, apiBase: LINK.apiBase, clientKey: LINK.clientKey, eventId: LINK.eventId, cardEntries: { ...LINK.cardEntries, normal: IDS.otherNormal }, push: null });
  });
});

describe('what Admin reads (GET /api/ordering/status)', () => {
  it('the windows now, the event’s name, each entry’s last result', async () => {
    const room = fakeRoom();
    room.ordering.saveLink(LINK);
    await room.settle();
    const status = await room.ordering.status();
    assert.deepEqual(status.event, { ok: true, name: 'Assaig' });
    assert.deepEqual(status.windows?.moment, { kind: 'between', comingRound: 1 });
    assert.deepEqual(status.windows?.windows.map((w) => [w.cardType, w.priceCents, w.availability.kind]), [['normal', 1500, 'available'], ['especial', 500, 'available']]);
    assert.deepEqual(status.problems, []);
    assert.deepEqual(status.entries.map((e) => [e.cardType, e.entryId, e.last?.ok, e.pending]), [['normal', IDS.normal, true, false], ['especial', IDS.especial, true, false]]);
    assert.equal(status.syncing, false);
  });

  it('says why nothing can be sent: no secret key, no plan, no card types', async () => {
    const noSecret = fakeRoom({ secretKey: null });
    noSecret.ordering.saveLink(LINK);
    await noSecret.settle();
    assert.equal(noSecret.comandes.patches().length, 0);
    const status = await noSecret.ordering.status();
    assert.deepEqual(status.problems, [{ code: 'noSecretKey' }]);
    assert.deepEqual(status.entries.map((e) => e.pending), [true, true]);
    // A secret that isn't comandes's (a Stripe key pasted by mistake) is as good as none: never sent.
    const wrongSecret = fakeRoom({ secretKey: 'sk_test_not_comandes' });
    wrongSecret.ordering.saveLink(LINK);
    await wrongSecret.settle();
    assert.equal(wrongSecret.comandes.patches().length, 0);
    assert.deepEqual((await wrongSecret.ordering.status()).problems, [{ code: 'noSecretKey' }]);

    const noPlan = fakeRoom({ plan: null });
    noPlan.ordering.saveLink(LINK);
    await noPlan.settle();
    assert.equal(noPlan.comandes.patches().length, 0);
    assert.deepEqual((await noPlan.ordering.status()).problems, [{ code: 'noPlan' }]);

    // card-types.json missing (the SPA fallback answers the player's page): availability alone is still sent.
    const noTypes = fakeRoom({ cardTypes: '<!doctype html><title>Quina</title>' });
    noTypes.ordering.saveLink(LINK);
    await noTypes.settle();
    const problems = (await noTypes.ordering.status()).problems;
    assert.equal(problems[0]?.code, 'cardTypes');
    assert.deepEqual(noTypes.comandes.patches().map((p) => p.body), [{ availability: { kind: 'available' } }, { availability: { kind: 'available' } }]);

    const noPrice = fakeRoom({ cardTypes: JSON.stringify([{ type: 'normal', priceCents: 150 }, { type: 'especial', priceCents: null }]) });
    assert.deepEqual((await noPrice.ordering.status()).problems, [{ code: 'noPrice', cardType: 'especial' }]);
  });
});
