// Admin's «Comandes» panel (D401, D403, D404): the link's form and its check (the cloud's own), what it shows of the
// cloud's status (where the Game stands, each card entry's price, availability and last sync, the problems), and its
// calls to the cloud. The cloud's side is apps/cloud/test/node/ordering-*.test.ts and test/worker/ordering.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GamePlan } from '@quina/protocol';
import type { OrderingStatus } from '../../../../cloud/src/ordering/api.ts';
import { apiBaseOf, apiTargets, bodyOf, cardEntriesFor, entryOptions, entryViews, eventOptions, environmentView, euros, eventText, fieldIssues, formOf, formSaved, momentText, problemTexts } from '../../../../admin/ordering/logic.ts';
import { COMANDES_API_BASES, COMANDES_CLIENT_KEYS } from '../../../../cloud/src/ordering/link.ts';
import { fetchStatus, saveLink, syncNow, type OrderingFetch } from '../../../../admin/ordering/data.ts';
import { C } from '../../../../admin/ordering/strings.ts';
import { routeFromHash } from '../../../../admin/logic/route.ts';
import { S } from '../../../../admin/strings.ts';
import { formatClock } from '../../../../../packages/rules/time.ts';
import type { PrintedCardType } from '../../../../../packages/ui/data/card-types.ts';

const LINK = {
  enabled: true,
  apiBase: 'https://comandes.barrakudesbegur.org/v1',
  clientKey: COMANDES_CLIENT_KEYS.production,
  eventId: 'evt_01kd8assag0000000000000000',
  cardEntries: { normal: 'ent_01kd8n0rma1000000000000000', especial: 'ent_01kd8espec1a10000000000000' },
};

const TYPES: PrintedCardType[] = [
  { type: 'normal', name: 'Cartró normal', shortName: 'Normal', color: '#cfe8ff', title: 'QUINA QUINA!', priceCents: 150, priceRule: 'perRegularRound', sides: [{ side: 1, pool: '1', checkLabel: 'Normal 1–5' }] },
  { type: 'especial', name: 'Cartró especial', shortName: 'Especial', color: '#ffd9e8', title: 'QUINA QUINA!', priceCents: 500, priceRule: 'fixed', sides: [{ side: 1, pool: '1', checkLabel: 'Desgraciat' }] },
];

const round = (number: number, kind: 'normal' | 'special' | 'desgraciat'): GamePlan['rounds'][number] => ({ number, kind, cardType: kind === 'normal' ? 'normal' : 'especial', line: [], bingo: [] });
const PLAN = {
  v: 3,
  edition: '26',
  title: 'Quina Quina 3',
  prizeReveal: 'perRound',
  rounds: [1, 2, 3, 4, 5].map((n) => round(n, 'normal')).concat([round(6, 'desgraciat')], [7, 8, 9, 10, 11].map((n) => round(n, 'normal')), [round(12, 'special')]),
  sponsors: [],
  schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3 },
  cheatSheet: { claimRules: [], specialRoundRules: [] },
} satisfies GamePlan;

const AT = Date.parse('2026-12-27T19:34:00Z');

/** A status as the cloud answers it during Quina 3: normal cards off sale, the especial at 5 €. */
function statusDuringQuina3(overrides: Partial<OrderingStatus> = {}): OrderingStatus {
  const target = (entryId: string) => ({ apiBase: LINK.apiBase, eventId: LINK.eventId, entryId });
  return {
    nowMs: AT,
    gameId: 'g-2026-12-27-night',
    link: LINK,
    environment: { name: 'production', secrets: { secretKey: true, webhookSecret: true, proofKey: true } },
    event: { ok: true, name: 'Quina Musical 2026', status: 'open', paused: false },
    windows: {
      moment: { kind: 'playing', round: 3, roundKind: 'normal', cardType: 'normal' },
      windows: [
        { cardType: 'normal', why: 'playing', availability: { kind: 'unavailable', reason: 'Durant la quina', audience: 'customers' }, priceRound: 4, priceCents: 1050, priceLabel: 'Des de la Quina 4' },
        { cardType: 'especial', why: 'onSale', availability: { kind: 'available' }, priceRound: 4, priceCents: 500, priceLabel: null },
      ],
    },
    problems: [],
    entries: [
      { cardType: 'normal', entryId: LINK.cardEntries.normal, pending: false, last: { atMs: AT, target: target(LINK.cardEntries.normal), values: { priceCents: 1050, priceLabel: 'Des de la Quina 4', availability: { kind: 'unavailable', reason: 'Durant la quina' } }, ok: true, status: 200, error: null, transient: false } },
      { cardType: 'especial', entryId: LINK.cardEntries.especial, pending: false, last: { atMs: AT, target: target(LINK.cardEntries.especial), values: { priceCents: 500, priceLabel: null, availability: { kind: 'available' } }, ok: true, status: 200, error: null, transient: false } },
    ],
    retry: null,
    syncing: false,
    configMirror: { behind: false, sinceMs: null },
    devHosts: false,
    ...overrides,
  };
}

test('the tab: #comandes, named «Comandes»', () => {
  assert.equal(routeFromHash('#comandes'), 'comandes');
  assert.equal(S.nav.comandes, 'Comandes');
});

test('the form: a new one is on, at «Producció» (D502); a saved link shows its environment and reads back the same', () => {
  assert.deepEqual(formOf(null), { enabled: true, target: 'production', localApiBase: '', clientKey: '', eventId: '', normal: '', especial: '' });
  assert.equal(apiBaseOf(formOf(null)), COMANDES_API_BASES.production);
  // A saved link keeps what it has: a staging one stays at «Proves».
  assert.equal(formOf({ ...LINK, apiBase: COMANDES_API_BASES.staging }).target, 'staging');
  const form = formOf(LINK);
  assert.equal(form.target, 'production');
  assert.deepEqual(bodyOf(form), LINK);
  assert.equal(formSaved(form, LINK), true);
  assert.equal(formSaved({ ...form, enabled: false }, LINK), false);
  assert.equal(formSaved({ ...form, target: 'staging' }, LINK), false, 'the other environment is a change');
  assert.equal(formSaved(form, null), false);
  // Each environment saves link.ts's own URL, and a saved one reads back as that choice.
  for (const environment of ['staging', 'production'] as const) {
    const body = bodyOf({ ...form, target: environment });
    assert.equal(body['apiBase'], COMANDES_API_BASES[environment]);
    assert.equal(formOf({ ...LINK, apiBase: COMANDES_API_BASES[environment] }).target, environment);
  }
  // The local mock (http on this machine): «Local» with its URL, kept as the cloud keeps it (trimmed, no trailing slash).
  const local = formOf({ ...LINK, apiBase: 'http://localhost:8710/v1' });
  assert.deepEqual([local.target, local.localApiBase], ['local', 'http://localhost:8710/v1']);
  assert.equal(formSaved({ ...local, localApiBase: ' http://localhost:8710/v1/ ' }, { ...LINK, apiBase: 'http://localhost:8710/v1' }), true);
});

test('the choices: «Proves» and «Producció», and «Local» only on a cloud that takes the local mock', () => {
  assert.deepEqual(apiTargets(false), ['staging', 'production']);
  assert.deepEqual(apiTargets(true), ['staging', 'production', 'local']);
  assert.deepEqual(apiTargets(true).map((t) => C.link.targets[t]), ['Proves', 'Producció', 'Local']);
  assert.deepEqual(C.environment.names, { production: 'Producció', staging: 'Proves' }, 'the status line uses the same names');
});

test('the fields the cloud would refuse, by its own check', () => {
  assert.deepEqual([...fieldIssues(formOf(LINK), false)], []);
  // comandes's environments bring their own client key: a new form misses only the event and its two entries.
  assert.deepEqual([...fieldIssues(formOf(null), false)].sort(), ['especial', 'eventId', 'normal']);
  const wrong = { ...formOf(LINK), clientKey: 'csk_live_oops', especial: 'ent_x' };
  assert.deepEqual([...fieldIssues(wrong, false)].sort(), ['especial']);
  assert.deepEqual([...fieldIssues({ ...wrong, target: 'local', localApiBase: 'http://localhost:8710/v1' }, true)].sort(), ['clientKey', 'especial'], '«Local» types it');
  // The environments' URLs always pass: the secret key goes only to comandes's two hosts.
  for (const target of ['staging', 'production'] as const) assert.deepEqual([...fieldIssues({ ...formOf(LINK), target }, false)], [], target);
  // «Local»: only on a cloud that takes it (its status's devHosts: wrangler dev, the tests), and only on this machine.
  const local = { ...formOf(LINK), target: 'local' as const };
  assert.deepEqual([...fieldIssues({ ...local, localApiBase: 'http://localhost:8711/v1' }, true)], [], 'the local mock');
  assert.deepEqual([...fieldIssues({ ...local, localApiBase: 'http://localhost:8711/v1' }, false)], ['localApiBase'], 'deployed');
  for (const localApiBase of ['', 'http://comandes.example.org/v1', 'http://192.168.1.5:8710/v1']) {
    assert.deepEqual([...fieldIssues({ ...local, localApiBase }, true)], ['localApiBase'], localApiBase);
  }
  assert.equal(C.link.errors.localApiBase, 'Ha de ser http a localhost o 127.0.0.1.');
});

test('the phones’ copy of the link, behind: one short line', () => {
  assert.equal(C.mirrorBehind, 'Els mòbils encara no ho veuen: reintentant');
});

test('prices as every screen writes them', () => {
  assert.equal(euros(1500), '15 €');
  assert.equal(euros(1050), '10,50 €');
  assert.equal(euros(500), '5 €');
});

test('where the Game stands, in round names', () => {
  assert.equal(momentText({ kind: 'playing', round: 3, roundKind: 'normal', cardType: 'normal' }, PLAN), 'En joc: Quina 3');
  assert.equal(momentText({ kind: 'playing', round: 6, roundKind: 'desgraciat', cardType: 'especial' }, PLAN), 'En joc: Quina del Desgraciat');
  assert.equal(momentText({ kind: 'between', comingRound: 7 }, PLAN), 'Entre quines · ve la Quina 6');
  assert.equal(momentText({ kind: 'between', comingRound: 12 }, PLAN), 'Entre quines · ve la Quina Especial');
  assert.equal(momentText({ kind: 'between', comingRound: 13 }, PLAN), C.now.noneLeft);
  assert.equal(momentText({ kind: 'over' }, PLAN), 'La nit s’ha acabat');
});

test('each card entry: its price for the coming round, whether it sells and why not, and its last sync', () => {
  const [normal, especial] = entryViews(statusDuringQuina3(), PLAN, TYPES);
  assert.deepEqual(normal, {
    cardType: 'normal',
    name: 'Cartró normal',
    entryId: LINK.cardEntries.normal,
    price: '10,50 €',
    priceFor: 'per a la Quina 4',
    onSale: false,
    // Off sale to the players only while a later round of its type remains: the staff sell it (D496).
    state: 'No es ven als mòbils: la barra sí',
    reason: 'Durant la quina',
    sync: `Enviat a les ${formatClock(AT)}`,
    syncTone: 'ok',
    syncNext: null,
  });
  assert.equal(especial?.state, 'A la venda');
  assert.equal(especial?.price, '5 €');
  assert.equal(especial?.reason, null);
  // Its last round (Quina 10), and after it: off sale to everyone.
  const last = statusDuringQuina3();
  const lastWindows = last.windows === null ? [] : last.windows.windows.map((w) => (w.cardType === 'normal' ? { ...w, availability: { kind: 'unavailable' as const, reason: 'Durant la quina' } } : w));
  const [lastNormal] = entryViews({ ...last, windows: last.windows === null ? null : { ...last.windows, windows: lastWindows } }, PLAN, TYPES);
  assert.equal(lastNormal?.state, 'No es ven');
  assert.equal(lastNormal?.reason, 'Durant la quina');
});

test('a sync that failed: when it is tried again, or that it needs a person; pending; the link off', () => {
  const failed = statusDuringQuina3();
  const [normalEntry, especialEntry] = failed.entries;
  assert.ok(normalEntry?.last && especialEntry?.last);
  const retrying = statusDuringQuina3({
    entries: [{ ...normalEntry, pending: true, last: { ...normalEntry.last, ok: false, status: 503, error: 'HTTP 503', transient: true } }, { ...especialEntry, pending: true, last: null }],
    retry: { attempt: 2, atMs: AT + 4000 },
  });
  const [normal, especial] = entryViews(retrying, PLAN, TYPES);
  assert.equal(normal?.sync, `Error a les ${formatClock(AT)}: HTTP 503`);
  assert.equal(normal?.syncTone, 'error');
  assert.equal(normal?.syncNext, `Ho torna a provar a les ${formatClock(AT + 4000)}`);
  assert.equal(especial?.sync, C.entry.pending);

  const wrongEntry = statusDuringQuina3({ entries: [{ ...normalEntry, pending: true, last: { ...normalEntry.last, ok: false, status: 404, error: 'HTTP 404', transient: false } }, especialEntry] });
  assert.equal(entryViews(wrongEntry, PLAN, TYPES)[0]?.syncNext, C.entry.needsPerson);

  const off = statusDuringQuina3({ link: { ...LINK, enabled: false } });
  assert.deepEqual(entryViews(off, PLAN, TYPES).map((e) => e.sync), [C.entry.off, C.entry.off]);

  const noPlan = statusDuringQuina3({ windows: null });
  assert.deepEqual(entryViews(noPlan, PLAN, TYPES).map((e) => [e.price, e.state]), [['—', '—'], ['—', '—']]);
});

test('the problems and the event, as sentences', () => {
  assert.deepEqual(problemTexts([{ code: 'noSecretKey', environment: 'staging' }, { code: 'noPrice', cardType: 'especial' }], TYPES), [
    'Falta el secret COMANDES_STAGING_SECRET_KEY al núvol: no s’envia res.',
    'card-types.json no té preu del Cartró especial: se n’envia només la disponibilitat.',
  ]);
  assert.deepEqual(problemTexts([{ code: 'noSecretKey', environment: 'production' }], TYPES), ['Falta el secret COMANDES_SECRET_KEY al núvol: no s’envia res.']);
  assert.deepEqual(eventText(statusDuringQuina3()), { text: 'Quina Musical 2026: obert a comandes, els mòbils poden demanar.', ok: true });
  // What the phones get when it isn't open, or is paused: the 19 Dec draft that looked like ordering was off.
  const event = (status: string, paused = false) => eventText(statusDuringQuina3({ event: { ok: true, name: 'Quina Musical', status, paused } }));
  assert.deepEqual(event('draft'), { text: 'Quina Musical és un esborrany a comandes: els mòbils veuen «La barra encara no ha obert». Obre’l a comandes.', ok: false });
  assert.deepEqual(event('closed'), { text: 'Quina Musical està tancat a comandes: els mòbils no hi poden demanar.', ok: false });
  assert.deepEqual(event('open', true), { text: 'Quina Musical és obert, però les comandes de clients estan pausades a comandes.', ok: false });
  assert.deepEqual(eventText(statusDuringQuina3({ event: { ok: false, error: 'HTTP 404' } })), { text: 'No s’ha pogut comprovar l’esdeveniment: HTTP 404', ok: false });
  assert.equal(eventText(statusDuringQuina3({ event: null })), null);
});

test('the link’s comandes environment and its three secrets, set or missing in words (never their values)', () => {
  assert.deepEqual(environmentView(statusDuringQuina3()), {
    name: 'Producció',
    secrets: [
      { name: 'COMANDES_SECRET_KEY', use: 'Cartrons', set: true, state: 'Posat' },
      { name: 'COMANDES_WEBHOOK_SECRET', use: 'Webhooks', set: true, state: 'Posat' },
      { name: 'COMANDES_PROOF_KEY', use: 'Avisos', set: true, state: 'Posat' },
    ],
  });
  const staging = environmentView(statusDuringQuina3({ environment: { name: 'staging', secrets: { secretKey: true, webhookSecret: false, proofKey: true } } }));
  assert.equal(staging?.name, 'Proves');
  assert.deepEqual(staging?.secrets.map((s) => [s.name, s.state]), [
    ['COMANDES_STAGING_SECRET_KEY', 'Posat'],
    ['COMANDES_STAGING_WEBHOOK_SECRET', 'Falta'],
    ['COMANDES_STAGING_PROOF_KEY', 'Posat'],
  ]);
  assert.equal(environmentView(statusDuringQuina3({ link: null, environment: null })), null);
});

test('the calls: the status read and checked with the cloud’s schema, the save, «Sincronitza ara»; never a throw', async () => {
  const calls: { path: string; method: string; body: unknown }[] = [];
  let answer: () => Response = () => Response.json(statusDuringQuina3());
  const fetchImpl: OrderingFetch = async (path, init) => {
    calls.push({ path, method: init.method, body: init.body === undefined ? undefined : (JSON.parse(init.body) as unknown) });
    return answer();
  };
  assert.deepEqual(await fetchStatus(fetchImpl), { ok: true, value: statusDuringQuina3() });
  assert.deepEqual(await syncNow(fetchImpl), { ok: true, value: statusDuringQuina3() });
  answer = () => Response.json({ ok: true, gameId: 'g-1', link: LINK });
  assert.deepEqual(await saveLink(fetchImpl, bodyOf(formOf(LINK))), { ok: true, link: LINK });
  assert.deepEqual(calls.map((c) => [c.method, c.path]), [['GET', '/api/ordering/status'], ['POST', '/api/ordering/sync'], ['PUT', '/api/ordering/link']]);
  assert.deepEqual(calls[2]?.body, LINK);

  answer = () => Response.json({ ok: false, issues: ['clientKey: …'] }, { status: 400 });
  assert.deepEqual(await saveLink(fetchImpl, {}), { ok: false, status: 400, issues: ['clientKey: …'] });
  answer = () => new Response('forbidden', { status: 403 });
  assert.deepEqual(await fetchStatus(fetchImpl), { ok: false, status: 403 });
  answer = () => Response.json({ not: 'a status' });
  assert.deepEqual(await fetchStatus(fetchImpl), { ok: false, status: 0 });
  const down: OrderingFetch = () => Promise.reject(new TypeError('offline'));
  assert.deepEqual(await syncNow(down), { ok: false, status: 0 });
  assert.deepEqual(await saveLink(down, {}), { ok: false, status: 0, issues: [] });
});

test('the pickers: events by name, date and status; card entries with price and illustration; the client key built in', () => {
  const choices = {
    events: { ok: true as const, events: [{ id: 'evt_a', name: 'Quina Musical', status: 'draft', startsAt: '2026-12-27T17:00:00.000Z', paused: false }, { id: 'evt_b', name: 'Assaig', status: 'closed', startsAt: null, paused: false }] },
    menu: {
      ok: true as const,
      entries: [
        { id: 'ent_n', name: 'Cartró normal', category: 'Cartrons', illustration: 'https://comandes.example/n.png', priceCents: 1500 },
        { id: 'ent_e', name: 'Cartró especial', category: 'Cartrons', illustration: null, priceCents: 2050 },
        { id: 'ent_x', name: 'Aigua', category: 'Begudes', illustration: null, priceCents: null },
      ],
    },
  };
  assert.deepEqual(eventOptions(choices), [{ id: 'evt_a', label: 'Quina Musical · 27 de des. 2026 · Esborrany' }, { id: 'evt_b', label: 'Assaig · Tancat' }]);
  assert.deepEqual(eventOptions({ events: { ok: false, error: 'HTTP 403' }, menu: null }), []);
  const entries = entryOptions(choices);
  assert.deepEqual(entries.map((e) => e.label), ['Cartró normal · 15 €', 'Cartró especial · 20,50 €', 'Aigua']);
  assert.equal(entries[0]?.illustration, 'https://comandes.example/n.png');
  // A new event: the entries named for each card; a chosen entry still on the menu stays.
  assert.deepEqual(cardEntriesFor(entries, { normal: '', especial: 'ent_old' }), { normal: 'ent_n', especial: 'ent_e' });
  assert.deepEqual(cardEntriesFor(entries, { normal: 'ent_x', especial: 'ent_e' }), { normal: 'ent_x', especial: 'ent_e' });
  assert.deepEqual(cardEntriesFor([], { normal: 'ent_n', especial: 'ent_e' }), { normal: '', especial: '' });
  // Each environment sends its own client key; «Local» the typed one.
  const form = formOf(LINK);
  assert.equal(bodyOf({ ...form, target: 'staging' })['clientKey'], COMANDES_CLIENT_KEYS.staging);
  assert.equal(bodyOf({ ...form, target: 'local', localApiBase: 'http://localhost:8710/v1', clientKey: 'cpk_mock' })['clientKey'], 'cpk_mock');
});
