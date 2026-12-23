// The client against a fake fetch: the headers and bodies it sends, how it reads answers (unknown fields, unknown
// enum values), and every failure as a typed Result (problems, network, timeout, abort, bad answers).
import assert from 'node:assert/strict';
import test from 'node:test';
import { createComandesClient, type ComandesClient } from './client.ts';
import { AT, combinat, refresc, wireOrder } from './fixtures.test-data.ts';
import type { ComandesError, Result } from './result.ts';
import type { MenuEntryPatch, OrderCreateInput } from './schemas.ts';

interface Sent {
  readonly url: URL;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
}

function json(status: number, body: unknown, contentType = 'application/json'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': contentType } });
}

function clientAnswering(answer: (sent: Sent, signal: AbortSignal) => Response | Promise<Response>): {
  client: ComandesClient;
  sent: Sent[];
} {
  const sent: Sent[] = [];
  const fetchFake: typeof fetch = async (input, init) => {
    const text = typeof init?.body === 'string' ? init.body : null;
    const parsed: unknown = text === null ? undefined : JSON.parse(text);
    const request: Sent = {
      url: new URL(input instanceof Request ? input.url : input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: parsed,
    };
    sent.push(request);
    return answer(request, init?.signal ?? new AbortController().signal);
  };
  return {
    client: createComandesClient({ baseUrl: 'https://comandes.test/v1/', clientKey: 'cpk_test', fetch: fetchFake }),
    sent,
  };
}

/** The `index`th item, which the test expects to be there. */
function nth<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) assert.fail(`no item ${String(index)}`);
  return item;
}

function errorOf<T>(result: Result<T>): ComandesError {
  if (result.ok) assert.fail('expected an error');
  return result.error;
}

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) assert.fail(`expected a value, got ${JSON.stringify(result.error)}`);
  return result.value;
}

const TOKEN = 'ct_0123456789abcdefghjkmnpqrstvwxyz';
/** comandes's first test vector (packages/contract/test/customer-proof.test.ts). */
const PROOF = 'JQQzlrCbqG426jfYIugCbXZ80UmNcHx2SxZ6pcDbIx8';

const publicEvent = {
  id: 'evt_1',
  slug: 'quina-2026',
  name: 'Quina Musical 2026',
  status: 'open',
  timeZone: 'Europe/Madrid',
  currency: 'eur',
  defaultVatRate: 10,
  customerOrdering: { paused: false },
  unpaidOrderLimits: { maxOpenOrders: 1, maxTotalCents: 3000 },
  seller: { name: 'Associació', taxId: 'G00000000', address: 'Begur', email: 'a@example.org' },
  notices: { ageRestriction: '+18', noWithdrawal: 'No hi ha dret de desistiment.', notAnInvoice: 'No és una factura.' },
  stripe: { publishableKey: 'pk_test_51Example', livemode: false, captureMethod: 'automatic_async', paymentMethodConfiguration: 'pmc_1Example' },
  somethingNew: { added: 'later in /v1' },
};

/** comandes's legal texts (c84b762, `GET …/legal`): «sale» and «privacy», plain blocks and spans. */
const legalTexts = {
  documents: [
    {
      id: 'sale',
      title: 'Qui ven i condicions',
      language: 'ca',
      updatedOn: '2026-12-04',
      blocks: [
        { type: 'facts', items: [{ label: 'Nom', spans: [{ text: 'Associació' }] }, { label: 'Contacte', spans: [{ text: 'a@example.org', href: 'mailto:a@example.org' }] }] },
        { type: 'heading', text: 'Condicions' },
        { type: 'paragraph', spans: [{ text: 'Sense dret de desistiment: ', strong: true }, { text: 'és per consumir ara.' }] },
        { type: 'list', items: [[{ text: 'Preus amb IVA.' }], [{ text: 'Telèfon: ' }, { text: '+34 600 000 000', href: 'tel:+34600000000' }]] },
        { type: 'paragraph', spans: [{ text: 'Falta el NIF.' }], note: true },
        { type: 'table', rows: [] },
      ],
    },
    { id: 'privacy', title: 'Privadesa', language: 'ca', updatedOn: '2026-12-01', blocks: [{ type: 'paragraph', spans: [{ text: 'Les teves dades…', href: 'https://example.org/privacitat' }] }] },
    { id: 'cookies', title: 'Galetes', language: 'ca', updatedOn: '2026-12-01', blocks: [{ type: 'heading', text: 'Galetes' }] },
  ],
};

test('getLegalTexts reads the legal documents; a document or block of a kind it does not know is skipped, not refused', async () => {
  const { client, sent } = clientAnswering(() => json(200, legalTexts));
  const value = valueOf(await client.getLegalTexts({ eventId: 'evt_1' }));
  const request = nth(sent, 0);
  assert.equal(request.url.href, 'https://comandes.test/v1/events/evt_1/legal');
  assert.equal(request.headers.get('Comandes-Client'), 'cpk_test');
  assert.deepEqual(
    value.documents.map((document) => document.id),
    ['sale', 'privacy'],
    'the unknown «cookies» is skipped',
  );
  const sale = nth(value.documents, 0);
  assert.deepEqual(
    sale.blocks.map((block) => block.type),
    ['facts', 'heading', 'paragraph', 'list', 'paragraph'],
    'the unknown «table» block is skipped',
  );
  assert.deepEqual(nth(sale.blocks, 4), { type: 'paragraph', spans: [{ text: 'Falta el NIF.' }], note: true });
});

test('getLegalTexts refuses a link that is not absolute (http, https, mailto, tel), an empty block, and a bad date', async () => {
  const bad = (document: Record<string, unknown>) => ({ documents: [{ ...nth(legalTexts.documents, 1), ...document }] });
  for (const href of ['/privacitat', 'javascript:alert(1)', 'https://']) {
    const { client } = clientAnswering(() => json(200, bad({ blocks: [{ type: 'paragraph', spans: [{ text: 'x', href }] }] })));
    assert.equal(errorOf(await client.getLegalTexts({ eventId: 'evt_1' })).kind, 'badResponse', href);
  }
  for (const change of [{ updatedOn: '4 Dec' }, { blocks: [] }, { blocks: [{ type: 'paragraph', spans: [] }] }]) {
    const { client } = clientAnswering(() => json(200, bad(change)));
    assert.equal(errorOf(await client.getLegalTexts({ eventId: 'evt_1' })).kind, 'badResponse', JSON.stringify(change));
  }
});

test('getEvent sends the client key and reads the event, dropping fields it does not know', async () => {
  const { client, sent } = clientAnswering(() => json(200, publicEvent));
  const value = valueOf(await client.getEvent({ eventId: 'evt_1' }));
  assert.equal(nth(sent, 0).url.href, 'https://comandes.test/v1/events/evt_1');
  assert.equal(nth(sent, 0).headers.get('Comandes-Client'), 'cpk_test');
  assert.equal(nth(sent, 0).headers.get('Accept'), 'application/json');
  assert.equal(nth(sent, 0).headers.get('Authorization'), null);
  assert.equal(value.stripe?.publishableKey, 'pk_test_51Example');
  assert.equal('somethingNew' in value, false);
});

test('an event without stripe (card payments off) still reads', async () => {
  const { stripe: _stripe, ...withoutStripe } = publicEvent;
  const { client } = clientAnswering(() => json(200, withoutStripe));
  assert.equal(valueOf(await client.getEvent({ eventId: 'evt_1' })).stripe, undefined);
});

test('a menu reads unknown availabilities, media types and tones as unknown', async () => {
  const menu = {
    categories: [{ id: 'cat_1', name: 'Combinats', sortOrder: 0, tone: 'neon', icon: { url: 'https://x.test/i.avif', mediaType: 'image/avif' } }],
    entries: [combinat, { ...refresc, availability: { kind: 'onlyAtTheBar', note: 'new in /v1' } }],
  };
  const { client } = clientAnswering(() => json(200, menu));
  const value = valueOf(await client.getMenu({ eventId: 'evt_1' }));
  assert.equal(nth(value.categories, 0).tone, 'unknown');
  assert.equal(nth(value.categories, 0).icon?.mediaType, 'unknown');
  assert.deepEqual(nth(value.entries, 1).availability, { kind: 'unknown' });
  assert.equal(nth(value.entries, 0).description, 'Gin, rom, vodka o whisky');
});

test('a known value in a broken shape is a bad response, not unknown', async () => {
  const { client } = clientAnswering(() => json(200, { categories: [], entries: [{ ...refresc, availability: { kind: 'limited' } }] }));
  assert.equal(errorOf(await client.getMenu({ eventId: 'evt_1' })).kind, 'badResponse');
});

test('an order with an unknown status, payment state, handover and payment method reads them as unknown', async () => {
  const payment = { id: 'pay_1', orderId: 'ord_1', amountCents: 1000, status: 'succeeded', createdAt: AT, method: 'bizum' };
  const { client } = clientAnswering(() =>
    json(200, wireOrder({ status: 'beingPrepared', paymentState: 'disputed', handover: { kind: 'drone' }, payments: [payment] })),
  );
  const order = valueOf(await client.getOrder({ eventId: 'evt_1', orderId: 'ord_1', auth: TOKEN }));
  assert.equal(order.status, 'unknown');
  assert.equal(order.paymentState, 'unknown');
  assert.deepEqual(order.handover, { kind: 'unknown' });
  assert.equal(nth(order.payments, 0).method, 'unknown');
  assert.equal(nth(order.payments, 0).amountCents, 1000);
});

test('an order handed over in parts reads each line’s readyAt and handedOver, and its members-only history is dropped', async () => {
  const wireLines = wireOrder()['lines'];
  assert.ok(Array.isArray(wireLines));
  const base: unknown = wireLines[0];
  assert.ok(typeof base === 'object' && base !== null);
  const lines = [
    { ...base, id: 'lin_1', readyAt: AT, handedOver: { memberId: 'mem_1', deviceId: 'dev_1', at: AT } },
    { ...base, id: 'lin_2', readyAt: AT },
    { ...base, id: 'lin_3', handedOver: { at: AT } },
  ];
  // The event log's types are an open list comandes grows (order.lines_handed_over, device.enrolled on 3 Dec): quina
  // never reads `history`, so no value in it can fail an order.
  const history = [
    { seq: 41, type: 'order.lines_handed_over', at: AT },
    { seq: 42, type: 'device.enrolled', at: AT },
    { seq: 43, type: 'order.teleported', at: AT },
  ];
  const { client } = clientAnswering(() => json(200, wireOrder({ lines, history, tickets: [{ stationId: 'sta_barra', status: 'ready', lineIds: ['lin_2'] }] })));
  const order = valueOf(await client.getOrder({ eventId: 'evt_1', orderId: 'ord_1', auth: TOKEN }));
  assert.equal('history' in order, false);
  const [one, two, three] = order.lines;
  assert.ok(one?.kind === 'menuEntry' && two?.kind === 'menuEntry' && three?.kind === 'menuEntry');
  assert.deepEqual(one.handedOver, { memberId: 'mem_1', deviceId: 'dev_1', at: AT });
  assert.equal(two.readyAt, AT);
  assert.equal(two.handedOver, undefined);
  assert.deepEqual(three.handedOver, { at: AT });
  assert.deepEqual(nth(order.tickets, 0).lineIds, ['lin_2']);
});

test('createOrder sends the body, the token and the idempotency key as a quoted string', async () => {
  const created = {
    order: wireOrder({ status: 'awaitingPayment', number: undefined, paymentChoice: 'payNow' }),
    payment: { paymentId: 'pay_1', clientSecret: 'pi_1_secret_2', amountCents: 1000, currency: 'eur' },
  };
  const { client, sent } = clientAnswering(() => json(201, created));
  const order: OrderCreateInput = {
    lines: [{ kind: 'menuEntry', menuEntryId: 'ent_combinat', variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_tonica'], quantity: 2 }],
    handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } },
    paymentChoice: 'payNow',
    expectedTotalCents: 1000,
  };
  const value = valueOf(await client.createOrder({ eventId: 'evt_1', order, customerToken: TOKEN, idempotencyKey: 'key-0000000000001' }));
  assert.equal(nth(sent, 0).method, 'POST');
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/orders');
  assert.equal(nth(sent, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.equal(nth(sent, 0).headers.get('Idempotency-Key'), '"key-0000000000001"');
  assert.equal(nth(sent, 0).headers.get('Content-Type'), 'application/json');
  assert.deepEqual(nth(sent, 0).body, order);
  assert.equal(value.order.number, undefined);
  assert.equal(value.customer, undefined);
  assert.deepEqual(value.payment, created.payment);
});

test('createOrder without a token sends no Authorization and returns the new customer', async () => {
  const { client, sent } = clientAnswering(() => json(201, { order: wireOrder(), customer: { customerId: 'cus_1', token: TOKEN, customerProof: PROOF } }));
  const value = valueOf(
    await client.createOrder({
      eventId: 'evt_1',
      order: {
        lines: [{ kind: 'menuEntry', menuEntryId: 'ent_refresc', variantId: 'var_cola', optionIds: [], quantity: 1 }],
        handover: { kind: 'pickup' },
        paymentChoice: 'atHandover',
        expectedTotalCents: 200,
      },
      idempotencyKey: 'key-0000000000002',
    }),
  );
  assert.equal(nth(sent, 0).headers.get('Authorization'), null);
  assert.equal(value.customer?.token, TOKEN);
  assert.equal(value.customer.customerProof, PROOF);
});

test('a new customer without its proof, or with a proof of the wrong shape, is a bad response', async () => {
  for (const customer of [
    { customerId: 'cus_1', token: TOKEN },
    { customerId: 'cus_1', token: TOKEN, customerProof: `${PROOF}=` },
    { customerId: 'cus_1', token: TOKEN, customerProof: PROOF.replace('J', '+') },
  ]) {
    const { client } = clientAnswering(() => json(201, customer));
    assert.equal(errorOf(await client.createCustomer({ eventId: 'evt_1', idempotencyKey: 'key-0000000000003' })).kind, 'badResponse');
  }
});

test('getMyCustomer sends the token and reads the customer id and its proof', async () => {
  const { client, sent } = clientAnswering(() => json(200, { customerId: 'cus_1', customerProof: PROOF, later: true }));
  const value = valueOf(await client.getMyCustomer({ eventId: 'evt_1', customerToken: TOKEN }));
  assert.equal(nth(sent, 0).method, 'GET');
  assert.equal(nth(sent, 0).url.href, 'https://comandes.test/v1/events/evt_1/customers/me');
  assert.equal(nth(sent, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.equal(nth(sent, 0).headers.get('Comandes-Client'), 'cpk_test');
  assert.deepEqual(value, { customerId: 'cus_1', customerProof: PROOF });
});

test('cancelOrder sends If-Match with the version as an entity tag, and no body', async () => {
  const { client, sent } = clientAnswering(() => json(200, wireOrder({ status: 'cancelled', version: 2 })));
  const order = valueOf(await client.cancelOrder({ eventId: 'evt_1', orderId: 'ord_1', customerToken: TOKEN, version: 1 }));
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/orders/ord_1/cancel');
  assert.equal(nth(sent, 0).headers.get('If-Match'), '"1"');
  assert.equal(nth(sent, 0).body, undefined);
  assert.equal(order.status, 'cancelled');
});

test('listOrders sends its query; updateMenuEntry sends the patch with the secret key', async () => {
  const entry = { ...refresc, id: 'ent_cartro' };
  const { client, sent } = clientAnswering((request) =>
    request.method === 'PATCH' ? json(200, entry) : json(200, { items: [wireOrder()], nextCursor: 'c2' }),
  );
  const page = valueOf(
    await client.listOrders({
      eventId: 'evt_1',
      auth: 'csk_test',
      status: ['placed', 'ready'],
      updatedSince: AT,
      limit: 50,
    }),
  );
  assert.deepEqual(nth(sent, 0).url.searchParams.getAll('status'), ['placed', 'ready']);
  assert.equal(nth(sent, 0).url.searchParams.get('updatedSince'), AT);
  assert.equal(nth(sent, 0).url.searchParams.get('limit'), '50');
  assert.equal(nth(sent, 0).url.searchParams.has('cursor'), false);
  assert.equal(nth(sent, 0).headers.get('Authorization'), 'Bearer csk_test');
  assert.equal(page.nextCursor, 'c2');
  const patch: MenuEntryPatch = {
    prices: { variants: [{ variantId: 'var_cola', priceCents: 750 }] },
    availability: { kind: 'unavailable', reason: 'Durant la quina' },
  };
  valueOf(await client.updateMenuEntry({ eventId: 'evt_1', entryId: 'ent_cartro', patch, secretKey: 'csk_test' }));
  assert.equal(nth(sent, 1).method, 'PATCH');
  assert.equal(nth(sent, 1).url.pathname, '/v1/events/evt_1/menu/entries/ent_cartro');
  assert.deepEqual(nth(sent, 1).body, patch);
});

test('ids are escaped into the path', async () => {
  const { client, sent } = clientAnswering(() => json(200, wireOrder()));
  await client.getOrder({ eventId: 'evt/1', orderId: 'ord?1', auth: TOKEN });
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt%2F1/orders/ord%3F1');
});

async function problemFor(body: unknown, status = 409): Promise<ComandesError> {
  const { client } = clientAnswering(() => json(status, body, 'application/problem+json'));
  return errorOf(await client.getEvent({ eventId: 'evt_1' }));
}

test('problems come back typed, with the HTTP status', async () => {
  const base = { type: 'https://comandes.barrakudesbegur.org/problems/sold-out', title: 'Sold out', status: 409 };
  assert.deepEqual(await problemFor({ ...base, code: 'soldOut', menuEntryId: 'ent_pizza', remaining: 2, requested: 3 }), {
    kind: 'problem',
    problem: { ...base, code: 'soldOut', menuEntryId: 'ent_pizza', remaining: 2, requested: 3, httpStatus: 409 },
  });
  const price = await problemFor({ ...base, code: 'priceChanged', totalCents: 1200, expectedTotalCents: 1000 });
  assert.ok(price.kind === 'problem' && price.problem.code === 'priceChanged' && price.problem.totalCents === 1200);
  const bar = await problemFor({ ...base, code: 'cancelNeedsBar', orderId: 'ord_1' });
  assert.ok(bar.kind === 'problem' && bar.problem.code === 'cancelNeedsBar');
  const invalid = await problemFor({ ...base, status: 400, code: 'validation', issues: [{ path: ['lines', 0, 'quantity'], message: 'Too big' }] }, 400);
  assert.ok(invalid.kind === 'problem' && invalid.problem.code === 'validation' && invalid.problem.issues[0]?.path[1] === 0);
  const transition = await problemFor({ ...base, code: 'invalidTransition', orderStatus: 'ready', command: 'cancel' });
  assert.ok(transition.kind === 'problem');
  assert.equal(transition.problem.httpStatus, 409);
  assert.ok(transition.problem.code === 'invalidTransition' && transition.problem.orderStatus === 'ready');
});

test('a problem with a code this client does not know (or none) reads as unknown', async () => {
  assert.deepEqual(await problemFor({ type: 'x', title: 'New', status: 409, code: 'barOnFire' }), {
    kind: 'problem',
    problem: { code: 'unknown', rawCode: 'barOnFire', title: 'New', httpStatus: 409 },
  });
  assert.deepEqual(await problemFor({ title: 'Server error' }, 500), {
    kind: 'problem',
    problem: { code: 'unknown', title: 'Server error', httpStatus: 500 },
  });
});

test('a known problem in a broken shape, an HTML error page and a non-JSON 200 are bad responses', async () => {
  const cases = [
    json(409, { type: 'x', title: 'x', status: 409, code: 'soldOut' }, 'application/problem+json'),
    new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }),
    new Response('not json', { status: 200, headers: { 'Content-Type': 'application/json' } }),
  ];
  const statuses: number[] = [];
  for (const response of cases) {
    const { client } = clientAnswering(() => response);
    const error = errorOf(await client.getEvent({ eventId: 'evt_1' }));
    assert.ok(error.kind === 'badResponse');
    statuses.push(error.status);
  }
  assert.deepEqual(statuses, [409, 502, 200]);
});

test('a fetch that fails is offline; one that takes too long is a timeout; the caller can abort', async () => {
  const offline = clientAnswering(() => Promise.reject(new TypeError('Failed to fetch')));
  assert.deepEqual(errorOf(await offline.client.getEvent({ eventId: 'evt_1' })), { kind: 'network', reason: 'offline' });

  const hang = (_sent: Sent, signal: AbortSignal): Promise<Response> =>
    new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        reject(new Error('aborted'));
      });
    });
  const slow = clientAnswering(hang);
  assert.deepEqual(errorOf(await slow.client.getEvent({ eventId: 'evt_1', timeoutMs: 20 })), { kind: 'network', reason: 'timeout' });

  const controller = new AbortController();
  const pending = slow.client.getEvent({ eventId: 'evt_1', signal: controller.signal });
  controller.abort();
  assert.deepEqual(errorOf(await pending), { kind: 'aborted' });
  assert.deepEqual(errorOf(await slow.client.getEvent({ eventId: 'evt_1', signal: AbortSignal.abort() })), { kind: 'aborted' });
});

// Paying on the bank's page (PAYCOMET, Redsys) and Bizum from quina's own page (comandes ADR 0015, 0017,
// docs/plan-bizum-rtp.md): the event's provider, the order's redirect, another try, and a Bizum request to pay.

const REDIRECT = {
  provider: 'redsys',
  paymentId: 'pay_2',
  url: 'https://comandes.test/v1/redsys/pay/ref_1',
  amountCents: 1000,
  currency: 'eur',
  expiresAt: AT,
};

test('an event on Redsys reads bizumRequest, savedCards and cardForm, absent as false; one on PAYCOMET reads its livemode', async () => {
  const read = async (extra: Record<string, unknown>) => {
    const { client } = clientAnswering(() => json(200, { ...publicEvent, ...extra }));
    return valueOf(await client.getEvent({ eventId: 'evt_1' }));
  };
  assert.deepEqual((await read({ redsys: { livemode: false, bizumRequest: true, savedCards: true, cardForm: true } })).redsys, { livemode: false, bizumRequest: true, savedCards: true, cardForm: true });
  assert.deepEqual((await read({ redsys: { livemode: true } })).redsys, { livemode: true, bizumRequest: false, savedCards: false, cardForm: false });
  assert.deepEqual((await read({ paycomet: { livemode: false } })).paycomet, { livemode: false });
  const stripeOnly = await read({});
  assert.equal(stripeOnly.redsys, undefined);
  assert.equal(stripeOnly.paycomet, undefined);
});

test('createOrder on Redsys sends paymentProvider and returnUrl, and reads the redirect', async () => {
  const created = { order: wireOrder({ status: 'awaitingPayment', number: undefined, paymentChoice: 'payNow' }), redirect: REDIRECT };
  const { client, sent } = clientAnswering(() => json(201, created));
  const order: OrderCreateInput = {
    lines: [{ kind: 'menuEntry', menuEntryId: 'ent_combinat', variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_tonica'], quantity: 2 }],
    handover: { kind: 'pickup' },
    paymentChoice: 'payNow',
    expectedTotalCents: 1000,
    paymentProvider: 'redsys',
    returnUrl: 'http://localhost:5173/26/comanda?tab=ordres',
  };
  const value = valueOf(await client.createOrder({ eventId: 'evt_1', order, customerToken: TOKEN, idempotencyKey: 'key-0000000000002' }));
  assert.deepEqual(nth(sent, 0).body, order);
  assert.equal(value.payment, undefined);
  assert.deepEqual(value.redirect, REDIRECT);
});

test('createPaymentRedirect posts the return URL (or an empty body) with the token and an idempotency key', async () => {
  const { client, sent } = clientAnswering(() => json(200, REDIRECT));
  const value = valueOf(
    await client.createPaymentRedirect({
      eventId: 'evt_1',
      orderId: 'ord_1',
      customerToken: TOKEN,
      idempotencyKey: 'key-0000000000003',
      returnUrl: 'http://localhost:5173/26/comanda',
    }),
  );
  assert.equal(nth(sent, 0).method, 'POST');
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/orders/ord_1/payment-redirect');
  assert.equal(nth(sent, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.equal(nth(sent, 0).headers.get('Idempotency-Key'), '"key-0000000000003"');
  assert.deepEqual(nth(sent, 0).body, { returnUrl: 'http://localhost:5173/26/comanda' });
  assert.deepEqual(value, REDIRECT);
  await client.createPaymentRedirect({ eventId: 'evt_1', orderId: 'ord_1', customerToken: TOKEN, idempotencyKey: 'key-0000000000004' });
  assert.deepEqual(nth(sent, 1).body, {});
});

test('requestBizumPayment posts the phone and reads sent, redirect, notBizum, and an outcome it does not know as unknown', async () => {
  const answers: unknown[] = [
    { outcome: 'sent', paymentId: 'pay_3', amountCents: 1000, currency: 'eur', expiresAt: AT },
    { outcome: 'redirect', reason: 'noRequestToPay', redirect: REDIRECT },
    { outcome: 'redirect', reason: 'smsFirst', redirect: REDIRECT },
    { outcome: 'notBizum' },
    { outcome: 'queued', paymentId: 'pay_4' },
  ];
  const { client, sent } = clientAnswering(() => json(200, answers[sent.length - 1]));
  const ask = async (returnUrl?: string) =>
    valueOf(
      await client.requestBizumPayment({
        eventId: 'evt_1',
        orderId: 'ord_1',
        customerToken: TOKEN,
        idempotencyKey: `key-000000000001${String(sent.length)}`,
        phone: '+34600000001',
        ...(returnUrl === undefined ? {} : { returnUrl }),
      }),
    );
  assert.deepEqual(await ask('http://localhost:5173/26/comanda'), answers[0]);
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/orders/ord_1/bizum-request');
  assert.equal(nth(sent, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.equal(nth(sent, 0).headers.get('Idempotency-Key'), '"key-0000000000010"');
  assert.deepEqual(nth(sent, 0).body, { phone: '+34600000001', returnUrl: 'http://localhost:5173/26/comanda' });
  const redirect = await ask();
  assert.deepEqual(nth(sent, 1).body, { phone: '+34600000001' });
  assert.ok(redirect.outcome === 'redirect' && redirect.reason === 'noRequestToPay' && redirect.redirect.url === REDIRECT.url);
  const later = await ask();
  assert.ok(later.outcome === 'redirect' && later.reason === 'unknown');
  assert.deepEqual(await ask(), { outcome: 'notBizum' });
  assert.deepEqual(await ask(), { outcome: 'unknown' });
});

test('createPaymentRedirect sends saveCard only when the customer ticked it', async () => {
  const { client, sent } = clientAnswering(() => json(200, REDIRECT));
  const ask = (saveCard?: boolean) =>
    client.createPaymentRedirect({
      eventId: 'evt_1',
      orderId: 'ord_1',
      customerToken: TOKEN,
      idempotencyKey: `key-000000000002${String(sent.length)}`,
      returnUrl: 'http://localhost:5173/26/',
      ...(saveCard === undefined ? {} : { saveCard }),
    });
  await ask(true);
  await ask(false);
  await ask();
  assert.deepEqual(nth(sent, 0).body, { returnUrl: 'http://localhost:5173/26/', saveCard: true });
  assert.deepEqual(nth(sent, 1).body, { returnUrl: 'http://localhost:5173/26/' });
  assert.deepEqual(nth(sent, 2).body, { returnUrl: 'http://localhost:5173/26/' });
});

test('the card kept: read with the token (a card, its fallbacks, none), forgotten with a 204', async () => {
  const answers: Response[] = [
    json(200, { card: { brand: 'visa', last4: '1234', expiry: '2028-08' } }),
    json(200, { card: { brand: 'discover', expiry: '2028-08' } }),
    json(200, { card: null }),
    new Response(null, { status: 204 }),
  ];
  const { client, sent } = clientAnswering(() => nth(answers, sent.length - 1));
  const read = () => client.getSavedCard({ eventId: 'evt_1', customerToken: TOKEN });
  assert.deepEqual(valueOf(await read()), { card: { brand: 'visa', last4: '1234', expiry: '2028-08' } });
  assert.equal(nth(sent, 0).method, 'GET');
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/customers/me/saved-card');
  assert.equal(nth(sent, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.deepEqual(valueOf(await read()), { card: { brand: 'unknown', expiry: '2028-08' } }, 'a brand it doesn’t know');
  assert.deepEqual(valueOf(await read()), { card: null });
  assert.equal(valueOf(await client.forgetSavedCard({ eventId: 'evt_1', customerToken: TOKEN })), null);
  assert.equal(nth(sent, 3).method, 'DELETE');
  assert.equal(nth(sent, 3).url.pathname, '/v1/events/evt_1/customers/me/saved-card');
  assert.equal(nth(sent, 3).body, undefined);
});

test('paySavedCard posts the browser and the return URL, and reads paid, confirm, pending, refused, unknown and notFound', async () => {
  const browser = { language: 'ca-ES', colorDepth: 24, screenWidth: 390, screenHeight: 844, timeZoneOffset: -60, javaEnabled: false };
  const answers: Response[] = [
    json(200, { outcome: 'paid', paymentId: 'pay_5', amountCents: 1250, currency: 'eur' }),
    json(200, { outcome: 'confirm', redirect: REDIRECT }),
    json(200, { outcome: 'pending', paymentId: 'pay_6', amountCents: 1250, currency: 'eur' }),
    json(200, { outcome: 'refused', forgotten: true }),
    json(200, { outcome: 'queued' }),
    json(404, { type: 'https://comandes.barrakudesbegur.org/problems/not-found', title: 'Not found', status: 404, code: 'notFound' }, 'application/problem+json'),
  ];
  const { client, sent } = clientAnswering(() => nth(answers, sent.length - 1));
  const pay = (returnUrl?: string) =>
    client.paySavedCard({
      eventId: 'evt_1',
      orderId: 'ord_1',
      customerToken: TOKEN,
      idempotencyKey: `key-000000000003${String(sent.length)}`,
      browser,
      ...(returnUrl === undefined ? {} : { returnUrl }),
    });
  assert.deepEqual(valueOf(await pay('http://localhost:5173/26/')), { outcome: 'paid', paymentId: 'pay_5', amountCents: 1250, currency: 'eur' });
  assert.equal(nth(sent, 0).method, 'POST');
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/orders/ord_1/saved-card-payment');
  assert.equal(nth(sent, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.equal(nth(sent, 0).headers.get('Idempotency-Key'), '"key-0000000000030"');
  assert.deepEqual(nth(sent, 0).body, { browser, returnUrl: 'http://localhost:5173/26/' });
  const confirm = valueOf(await pay());
  assert.deepEqual(nth(sent, 1).body, { browser });
  assert.ok(confirm.outcome === 'confirm' && confirm.redirect.url === REDIRECT.url);
  assert.equal(valueOf(await pay()).outcome, 'pending');
  assert.deepEqual(valueOf(await pay()), { outcome: 'refused', forgotten: true });
  assert.deepEqual(valueOf(await pay()), { outcome: 'unknown' });
  const missing = errorOf(await pay());
  assert.ok(missing.kind === 'problem' && missing.problem.code === 'notFound');
});

test('the card form: made with the client key alone, and a payment with the card typed reads each outcome', async () => {
  const browser = { language: 'ca-ES', colorDepth: 24, screenWidth: 390, screenHeight: 844, timeZoneOffset: -60, javaEnabled: false };
  const form = { frameUrl: 'https://sis-t.redsys.es:25443/sis/getInputNC', merchantCode: '999008881', terminal: '1', order: '0412ABCDEFGH', form: 'sealed' };
  const answers: Response[] = [
    json(200, form),
    json(200, { outcome: 'paid', paymentId: 'pay_5', amountCents: 1250, currency: 'eur' }),
    json(200, { outcome: 'confirm', redirect: REDIRECT }),
    json(200, { outcome: 'refused' }),
    json(200, { outcome: 'queued' }),
  ];
  const { client, sent } = clientAnswering(() => nth(answers, sent.length - 1));
  assert.deepEqual(valueOf(await client.createCardForm({ eventId: 'evt_1' })), form);
  assert.equal(nth(sent, 0).method, 'POST');
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/card-form');
  assert.equal(nth(sent, 0).headers.get('Authorization'), null);
  const pay = (saveCard: boolean) =>
    client.payCardForm({
      eventId: 'evt_1',
      orderId: 'ord_1',
      customerToken: TOKEN,
      idempotencyKey: `key-000000000004${String(sent.length)}`,
      form: 'sealed',
      operationId: 'a998ca443f05c8ff',
      browser,
      returnUrl: 'http://localhost:5173/26/',
      saveCard,
    });
  assert.equal(valueOf(await pay(false)).outcome, 'paid');
  assert.equal(nth(sent, 1).url.pathname, '/v1/events/evt_1/orders/ord_1/card-form-payment');
  assert.equal(nth(sent, 1).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.deepEqual(nth(sent, 1).body, { form: 'sealed', operationId: 'a998ca443f05c8ff', browser, returnUrl: 'http://localhost:5173/26/' });
  const confirm = valueOf(await pay(true));
  assert.ok(confirm.outcome === 'confirm' && confirm.redirect.url === REDIRECT.url);
  assert.deepEqual(nth(sent, 2).body, { form: 'sealed', operationId: 'a998ca443f05c8ff', browser, returnUrl: 'http://localhost:5173/26/', saveCard: true });
  assert.deepEqual(valueOf(await pay(false)), { outcome: 'refused' });
  assert.deepEqual(valueOf(await pay(false)), { outcome: 'unknown' });
});

test('a bank payment reads its provider, references and bizumRequest; a refund through Redsys reads its route', async () => {
  const base = { orderId: 'ord_1', amountCents: 1000, createdAt: AT, method: 'customerPhone' };
  const payments = [
    { ...base, id: 'pay_1', status: 'failed', provider: 'redsys', redsysOrder: '0001A2B3C4D5', bizumRequest: true, failureReason: 'Bizum: rebutjat' },
    { ...base, id: 'pay_2', status: 'succeeded', provider: 'paycomet', paycometOrder: 'P-1', succeededAt: AT },
    { ...base, id: 'pay_3', status: 'pending', provider: 'monei' },
  ];
  const refunds = [
    { id: 'ref_1', orderId: 'ord_1', paymentId: 'pay_2', method: 'customerPhone', route: 'redsys', amountCents: 1000, status: 'succeeded', lineIds: [], reason: 'orderCancelled', createdAt: AT },
  ];
  const { client } = clientAnswering(() => json(200, wireOrder({ payments, refunds })));
  const order = valueOf(await client.getOrder({ eventId: 'evt_1', orderId: 'ord_1', auth: TOKEN }));
  const [bizum, paycomet, other] = order.payments;
  assert.ok(bizum?.method === 'customerPhone' && paycomet?.method === 'customerPhone' && other?.method === 'customerPhone');
  assert.equal(bizum.provider, 'redsys');
  assert.equal(bizum.redsysOrder, '0001A2B3C4D5');
  assert.equal(bizum.bizumRequest, true);
  assert.equal(paycomet.paycometOrder, 'P-1');
  assert.equal(paycomet.bizumRequest, undefined);
  assert.equal(other.provider, 'unknown');
  assert.equal(nth(order.refunds, 0).route, 'redsys');
});

test('paymentProviderChanged and rateLimited come back typed; a reason it does not know reads as unknown', async () => {
  const base = { type: 'https://comandes.barrakudesbegur.org/problems/payment-provider-changed', title: 'Pay with Stripe', status: 409 };
  const changed = await problemFor({ ...base, code: 'paymentProviderChanged', provider: 'stripe', reason: 'switched' });
  assert.ok(changed.kind === 'problem' && changed.problem.code === 'paymentProviderChanged');
  assert.equal(changed.problem.provider, 'stripe');
  assert.equal(changed.problem.reason, 'switched');
  const later = await problemFor({ ...base, code: 'paymentProviderChanged', provider: 'stripe', reason: 'maintenance' });
  assert.ok(later.kind === 'problem' && later.problem.code === 'paymentProviderChanged' && later.problem.reason === 'unknown');
  const limited = await problemFor({ type: 'x', title: 'Too many', status: 429, code: 'rateLimited', retryAfterSeconds: 14 }, 429);
  assert.ok(limited.kind === 'problem' && limited.problem.code === 'rateLimited' && limited.problem.retryAfterSeconds === 14);
});

test('payOrderAtHandover posts with the token, with no body unless they said how they pay; setHandoverPayment puts it', async () => {
  const placed = wireOrder({ paymentChoice: 'atHandover', hold: { at: AT, memberId: 'mem_1' }, releasedAt: AT, handoverPayment: { method: 'cash', cashCents: 2000 } });
  const { client, sent } = clientAnswering(() => json(200, placed));
  const order = valueOf(await client.payOrderAtHandover({ eventId: 'evt_1', orderId: 'ord_1', customerToken: TOKEN }));
  assert.equal(nth(sent, 0).url.pathname, '/v1/events/evt_1/orders/ord_1/pay-at-handover');
  assert.equal(nth(sent, 0).method, 'POST');
  assert.equal(nth(sent, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.equal(nth(sent, 0).body, undefined);
  assert.deepEqual(order.hold, { at: AT, memberId: 'mem_1' });
  assert.deepEqual(order.handoverPayment, { method: 'cash', cashCents: 2000 });
  assert.ok('releasedAt' in order, 'read since comandes 4e997f2: «Pagada» as a step');
  await client.payOrderAtHandover({ eventId: 'evt_1', orderId: 'ord_1', customerToken: TOKEN, handoverPayment: { method: 'card' } });
  assert.deepEqual(nth(sent, 1).body, { handoverPayment: { method: 'card' } });
  await client.setHandoverPayment({ eventId: 'evt_1', orderId: 'ord_1', customerToken: TOKEN, handoverPayment: { method: 'cash' } });
  await client.setHandoverPayment({ eventId: 'evt_1', orderId: 'ord_1', customerToken: TOKEN, handoverPayment: null });
  assert.equal(nth(sent, 2).method, 'PUT');
  assert.equal(nth(sent, 2).url.pathname, '/v1/events/evt_1/orders/ord_1/handover-payment');
  assert.deepEqual(nth(sent, 2).body, { handoverPayment: { method: 'cash' } });
  assert.deepEqual(nth(sent, 3).body, { handoverPayment: null }, 'taken back');
});

test('payFirst and a way to pay this client doesn’t know read without failing; without them an event and an order read as before', async () => {
  const read = async (extra: Record<string, unknown>) => {
    const { client } = clientAnswering(() => json(200, { ...publicEvent, ...extra }));
    return valueOf(await client.getEvent({ eventId: 'evt_1' })).payFirst;
  };
  assert.equal(await read({}), undefined);
  assert.deepEqual(await read({ payFirst: { mode: 'above', aboveCents: 2000 } }), { mode: 'above', aboveCents: 2000 });
  assert.deepEqual(await read({ payFirst: { mode: 'sometimes', aboveCents: 3000 } }), { mode: 'unknown', aboveCents: 3000 });
  const { client } = clientAnswering(() => json(200, wireOrder({ handoverPayment: { method: 'bizum', phone: 'x' } })));
  assert.deepEqual(valueOf(await client.getOrder({ eventId: 'evt_1', orderId: 'ord_1', auth: TOKEN })).handoverPayment, { method: 'unknown' });
});
