// What ordering keeps on the phone, and how it learns it's on (apps/player/ordering/logic/config.ts, persist.ts,
// token-cookie.ts, table.ts; apps/player/logic/storage.ts and card-cookie.ts for the table): the cloud's config or the
// mock's (`&comandes=`), the customer token's cookie copy for an iPhone's Home Screen app, the cart and the choices per
// event, and the table (D406) with the player's data, its cookie copy included.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comandesHint, configDue, configFromMock, eventKey, mockControlUrl, nextConfig, readKeptConfig } from '../../../../../player/ordering/logic/config.ts';
import { MAX_EVENTS, emptyOrderingData, eventData, readOrderingData, withCheckout, withEventData, withPayMethod } from '../../../../../player/ordering/logic/persist.ts';
import { MAX_TOKEN_EVENTS, readTokenCookie, tokenCookieWrite, withCustomer } from '../../../../../player/ordering/logic/token-cookie.ts';
import { tableArrival, tableLabel, usableDestination } from '../../../../../player/ordering/logic/table.ts';
import { cardCookieValue, readCardCookie, readCookiePlace, readCookieTable } from '../../../../../player/logic/card-cookie.ts';
import { PlayerStorage, destinationOf, emptyData, readData, setDestination } from '../../../../../player/logic/storage.ts';
import { CONFIG, FakeCookies, MemoryStore, PROOF, TABLES, TOKEN, TOKEN_2 } from './fixtures.ts';

const SCOPE = { path: '/26/', secure: true };

test('the review hint names the mock\'s API; the mock\'s /_mock becomes the same config the cloud serves', () => {
  assert.equal(comandesHint('?comandes=http://localhost:8750/v1'), 'http://localhost:8750/v1');
  assert.equal(comandesHint('?demo=play&comandes=http://localhost:8750/v1/'), 'http://localhost:8750/v1');
  for (const bad of ['', '?comandes=', '?comandes=localhost:8750', '?comandes=ftp://x/v1', '?comandes=http://localhost:8750']) assert.equal(comandesHint(bad), null, bad);
  assert.equal(mockControlUrl('http://localhost:8750/v1'), 'http://localhost:8750/_mock');
  const mock = {
    apiUrl: 'http://localhost:8750/v1',
    eventId: 'evt_01mawhdag0n78tbxa1cn3hmepm',
    clientKey: 'cpk_qv1nam0ckc11entkey00000000000000',
    seed: { cards: { normal: { entryId: 'ent_n' }, special: { entryId: 'ent_e' } } },
  };
  assert.deepEqual(configFromMock(mock), {
    enabled: true,
    apiBase: 'http://localhost:8750/v1',
    clientKey: 'cpk_qv1nam0ckc11entkey00000000000000',
    eventId: 'evt_01mawhdag0n78tbxa1cn3hmepm',
    cardEntries: { normal: 'ent_n', especial: 'ent_e' },
    push: null,
  });
  assert.equal(configFromMock({ apiUrl: 'x' }), null);
});

test('the config is asked for at most once a minute, and an answer that fails keeps the last copy', () => {
  assert.equal(configDue(null, 0), true);
  assert.equal(configDue(0, 59_999), false);
  assert.equal(configDue(0, 60_000), true);
  assert.deepEqual(nextConfig(null, CONFIG), CONFIG, 'offline: the kept copy');
  assert.deepEqual(nextConfig({ enabled: false }, CONFIG), { enabled: false }, 'switched off: off');
  assert.equal(eventKey({ enabled: false }), null);
  assert.equal(eventKey(CONFIG), 'http://localhost:8750/v1 evt_1');
  assert.deepEqual(readKeptConfig(JSON.stringify(CONFIG)), CONFIG);
  assert.equal(readKeptConfig('{'), null);
  assert.equal(readKeptConfig(null), null);
});

test("the customer token's cookie copy, with its proof: newest event first, at most a few, bad parts skipped; Path=/26/, Strict, Secure", () => {
  let list = withCustomer([], { eventId: 'evt_assaig', token: TOKEN, customerId: 'cus_a', customerProof: PROOF });
  list = withCustomer(list, { eventId: 'evt_1', token: TOKEN_2, customerId: null, customerProof: null });
  const write = tokenCookieWrite(list, SCOPE);
  assert.match(write, /^quina_ct=1~evt_1\.ct_[^~]+\.\.~evt_assaig\.ct_[^~]+\.cus_a\.JQQz[\w-]{39}; Max-Age=\d+; Path=\/26\/; SameSite=Strict; Secure$/);
  const cookie = write.split(';')[0] ?? '';
  assert.deepEqual(readTokenCookie(`a=1; ${cookie}; b=2`), [
    { eventId: 'evt_1', token: TOKEN_2, customerId: null, customerProof: null },
    { eventId: 'evt_assaig', token: TOKEN, customerId: 'cus_a', customerProof: PROOF },
  ]);
  assert.deepEqual(readTokenCookie('quina_ct=1~evt_x.not-a-token.~evt_1.' + TOKEN + '.'), [{ eventId: 'evt_1', token: TOKEN, customerId: null, customerProof: null }]);
  assert.deepEqual(readTokenCookie('quina_ct=1~evt_1.' + TOKEN + '.cus_1'), [{ eventId: 'evt_1', token: TOKEN, customerId: 'cus_1', customerProof: null }], 'a copy from before proofs');
  assert.deepEqual(readTokenCookie('quina_ct=1~evt_1.' + TOKEN + '.cus_1.not-a-proof'), [{ eventId: 'evt_1', token: TOKEN, customerId: 'cus_1', customerProof: null }]);
  assert.deepEqual(readTokenCookie('quina_ct=1~evt_1.' + TOKEN + '..' + PROOF), [{ eventId: 'evt_1', token: TOKEN, customerId: null, customerProof: null }], 'a proof without its id');
  assert.deepEqual(readTokenCookie('quina_ct=2~evt_1.' + TOKEN + '.'), [], 'another format');
  for (let i = 0; i < 5; i++) list = withCustomer(list, { eventId: `evt_${String(i)}`, token: TOKEN, customerId: null, customerProof: null });
  assert.equal(list.length, MAX_TOKEN_EVENTS);
  assert.match(tokenCookieWrite([], SCOPE), /^quina_ct=; Max-Age=0; Path=\/26\/; SameSite=Strict; Secure$/);
  assert.doesNotMatch(tokenCookieWrite(list, { path: '/player/', secure: false }), /Secure/, 'a localhost page may lack it');
});

test('kept per event: the cart, the customer, the attempt; the choices for every event; the oldest event goes first', () => {
  let data = emptyOrderingData();
  data = withEventData(data, 'evt_assaig', { cart: [{ id: 'l', menuEntryId: 'e', variantId: 'v', optionIds: [], quantity: 1, note: null, seenUnitCents: 250 }] }, 1);
  data = withEventData(data, 'evt_1', { customer: { token: TOKEN, customerId: 'cus_1', customerProof: PROOF } }, 2);
  data = withCheckout(data, { handover: 'pickup', name: 'Laia' });
  const back = readOrderingData(JSON.stringify(data));
  assert.equal(eventData(back, 'evt_assaig').cart.length, 1);
  assert.deepEqual(eventData(back, 'evt_1').cart, [], "the rehearsal's cart never shows on the night");
  assert.deepEqual(eventData(back, 'evt_1').customer, { token: TOKEN, customerId: 'cus_1', customerProof: PROOF });
  const old = readOrderingData(`{"v":1,"events":{"evt_1":{"customer":{"token":"${TOKEN}","customerId":"cus_1"}}}}`);
  assert.deepEqual(eventData(old, 'evt_1').customer, { token: TOKEN, customerId: 'cus_1', customerProof: null }, 'kept before proofs');
  assert.deepEqual(back.checkout, { handover: 'pickup', name: 'Laia', payment: 'payNow' });
  for (let i = 0; i < 5; i++) data = withEventData(data, `evt_${String(i)}`, {}, 10 + i);
  assert.equal(Object.keys(data.events).length, MAX_EVENTS);
  assert.deepEqual(readOrderingData('{"v":1,"events":{"e":{"cart":[{"id":1}],"customer":{"token":"nope"}}}}').events['e'], {
    customer: null,
    cart: [],
    attempt: null,
    awaiting: null,
    bankReturns: {},
    usedAtMs: 0,
  });
  assert.deepEqual(readOrderingData('not json'), emptyOrderingData());
});

test('the way to pay now (D500): kept on the phone for every event; anything else reads as none', () => {
  assert.equal(emptyOrderingData().payMethod, null, 'none yet: the default');
  for (const method of ['applePay', 'googlePay', 'card'] as const) {
    assert.equal(readOrderingData(JSON.stringify(withPayMethod(emptyOrderingData(), method))).payMethod, method);
  }
  const card = withPayMethod(withCheckout(emptyOrderingData(), { payment: 'atHandover' }), 'card');
  assert.deepEqual([card.checkout.payment, card.payMethod], ['atHandover', 'card'], '«En rebre-ho» is the checkout choice; the method waits beside it');
  assert.equal(readOrderingData('{"v":1,"events":{}}').payMethod, null, 'kept before D500');
  assert.equal(readOrderingData('{"v":1,"payMethod":"paypal","events":{}}').payMethod, null);
  assert.equal(readOrderingData('{"v":1,"payMethod":7,"events":{}}').payMethod, null);
});

test("a table link (D406): comandes's id checked against the event's tables, saved for later while ordering is off", () => {
  assert.deepEqual(tableArrival('k7m2q', TABLES, true), { kind: 'saved', tableId: 'k7m2q', label: '🌵' });
  assert.deepEqual(tableArrival('m9t3r', TABLES, true), { kind: 'unknown' }, 'not this event\'s');
  assert.deepEqual(tableArrival('k7m2q', null, true), { kind: 'saved', tableId: 'k7m2q', label: null }, 'the list not here yet');
  assert.deepEqual(tableArrival('k7m2q', null, false), { kind: 'savedForLater', tableId: 'k7m2q' });
  for (const bad of ['K7M2Q', 'k7m2', 'k7m2qq', 'k7m2i', 'k7m2l', 'k7m2o', 'k7m2u', '123', '']) {
    assert.deepEqual(tableArrival(bad, TABLES, true), { kind: 'unknown' }, bad);
    assert.deepEqual(tableArrival(bad, null, false), { kind: 'unknown' }, `${bad}, off`);
  }
  assert.equal(tableArrival('12345', null, false).kind, 'savedForLater', 'all digits is a valid id, and never a card');
  assert.deepEqual(usableDestination({ kind: 'table', tableId: 'k7m2q' }), { kind: 'table', tableId: 'k7m2q' });
  assert.equal(usableDestination({ kind: 'table', tableId: 'edited!' }), null);
  assert.equal(tableLabel(TABLES, 'p4w8n'), '1');
  assert.equal(tableLabel(TABLES, 'm9t3r'), null);
});

test("the table lives with the player's data and its cookie copy, so a Home Screen app keeps it", () => {
  const data = setDestination(emptyData('26'), { kind: 'table', tableId: 'k7m2q' });
  assert.equal(data.table, 'k7m2q');
  assert.equal(setDestination(data, { kind: 'table', tableId: 'k7m2q' }), data, 'unchanged');
  assert.equal(setDestination(data, { kind: 'table', tableId: 'NOT A TABLE!' }).table, null);
  assert.equal(readData(JSON.stringify(data), '26').data.table, 'k7m2q');
  assert.equal(readData(JSON.stringify({ ...data, table: '<b>' }), '26').data.table, null);
  assert.equal(readData(JSON.stringify({ ...data, table: undefined }), '26').data.table, null, 'older data has none yet');
  const value = cardCookieValue('26', [{ id: 123, color: 3, name: 'Àvia' }], 'k7m2q');
  assert.equal(value, '1~26~t.k7m2q~123.3.%C3%80via');
  const cookies = `quina_cards=${value}`;
  assert.deepEqual(readCardCookie(cookies, '26'), [{ id: 123, color: 3, name: 'Àvia' }], 'the cards read as before (the table part is no card)');
  assert.equal(readCookieTable(cookies, '26'), 'k7m2q');
  assert.equal(readCookieTable('quina_cards=1~26~123.3.', '26'), null);
  // A Home Screen app: empty localStorage, the cookie's copy.
  const jar = new FakeCookies();
  const first = new PlayerStorage(new MemoryStore(), 'quina.player.v1', jar);
  first.save(setDestination(emptyData('26'), { kind: 'table', tableId: 'k7m2q' }));
  const homeScreen = new PlayerStorage(new MemoryStore(), 'quina.player.v1', jar);
  const restored = homeScreen.load('26');
  assert.equal(restored.outcome, 'restored');
  assert.equal(restored.data.table, 'k7m2q', 'a table with no cards comes back too');
});
