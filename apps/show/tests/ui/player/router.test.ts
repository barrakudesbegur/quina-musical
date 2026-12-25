// Opening the player app: this year's card links (path and dev hash), last year's ?c= links, other editions,
// the address after a link is taken in, the review hints, and which feed the URL picks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { devHints, homeHref, homePath, legacyCardIds, parseRoute, settledHref } from '../../../../player/logic/router.ts';
import { chooseFeed, isLocalHost } from '../../../../player/feed/feed.ts';

const opts = { edition: '26', base: '/player/' };
const url = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

test('a production card link adds that card', () => {
  assert.deepEqual(parseRoute(url('/26/123'), opts), { kind: 'card', edition: '26', cardId: 123 });
  assert.deepEqual(parseRoute(url('/26/123/'), opts), { kind: 'card', edition: '26', cardId: 123 });
  assert.deepEqual(parseRoute(url('/26/0007'), opts), { kind: 'card', edition: '26', cardId: 7 });
});

test('in development the same route works as a hash under /player/', () => {
  assert.deepEqual(parseRoute(url('/player/', '', '#/26/123'), opts), { kind: 'card', edition: '26', cardId: 123 });
  assert.deepEqual(parseRoute(url('/player/index.html', '?demo=play', '#/26/45'), opts), { kind: 'card', edition: '26', cardId: 45 });
  assert.deepEqual(parseRoute(url('/player/26/123'), opts), { kind: 'card', edition: '26', cardId: 123 });
});

test('no card, an edition without a card, or a bad number is just home', () => {
  assert.deepEqual(parseRoute(url('/'), opts), { kind: 'home' });
  assert.deepEqual(parseRoute(url('/player/'), opts), { kind: 'home' });
  assert.deepEqual(parseRoute(url('/26/'), opts), { kind: 'home' });
  assert.deepEqual(parseRoute(url('/26/abc'), opts), { kind: 'home' });
  assert.deepEqual(parseRoute(url('/26/0'), opts), { kind: 'home' });
  assert.deepEqual(parseRoute(url('/26/12345'), opts), { kind: 'home' });
});

test("last year's ?c= links are recognised (one or several cards)", () => {
  assert.deepEqual(parseRoute(url('/', '?c=123'), opts), { kind: 'legacy', cardIds: [123] });
  assert.deepEqual(parseRoute(url('/', '?c=101&c=205'), opts), { kind: 'legacy', cardIds: [101, 205] });
  assert.deepEqual(legacyCardIds('?c=101,205,101'), [101, 205]);
  assert.deepEqual(legacyCardIds('?c=junk'), []);
});

test("another edition's card link is flagged, older or not", () => {
  assert.deepEqual(parseRoute(url('/25/123'), opts), { kind: 'otherEdition', edition: '25', cardId: 123, older: true });
  assert.deepEqual(parseRoute(url('/27/9'), opts), { kind: 'otherEdition', edition: '27', cardId: 9, older: false });
});

test("a table's QR (D406): /26/t/<id>, never read as a card, whatever its id looks like", () => {
  assert.deepEqual(parseRoute(url('/26/t/k7m2q'), opts), { kind: 'table', edition: '26', tableId: 'k7m2q', code: null });
  assert.deepEqual(parseRoute(url('/26/t/k7m2q/'), opts), { kind: 'table', edition: '26', tableId: 'k7m2q', code: null });
  assert.deepEqual(parseRoute(url('/26/t/12345'), opts), { kind: 'table', edition: '26', tableId: '12345', code: null }, 'a numeric-looking id is a table, never card 12345');
  assert.deepEqual(parseRoute(url('/26/t/123'), opts), { kind: 'table', edition: '26', tableId: '123', code: null }, 'nor card 123: ordering checks the id (logic/table.ts)');
  assert.deepEqual(parseRoute(url('/26/123'), opts), { kind: 'card', edition: '26', cardId: 123 }, '/26/123 still adds card 123');
  assert.deepEqual(parseRoute(url('/26/t'), opts), { kind: 'home' }, 'no id: home');
  assert.deepEqual(parseRoute(url('/26/t/'), opts), { kind: 'home' });
  assert.deepEqual(parseRoute(url('/26/t/' + 'x'.repeat(33)), opts), { kind: 'home' }, 'a long tail is no table link');
  assert.deepEqual(parseRoute(url('/25/t/k7m2q'), opts), { kind: 'otherEdition', edition: '25', cardId: null, older: true });
  assert.deepEqual(parseRoute(url('/player/', '', '#/26/t/k7m2q'), opts), { kind: 'table', edition: '26', tableId: 'k7m2q', code: null }, 'the dev hash');
  assert.equal(homeHref(url('/26/t/k7m2q'), opts), '/26/', 'the address settles on the home');
  assert.equal(settledHref(url('/26/t/k7m2q'), { edition: '26' }), '/26/');
  assert.equal(settledHref(url('/player/', '?demo=play', '#/26/t/k7m2q'), opts), '/player/?demo=play');
});

test('the venue\'s printed QRs: /26/t/<code> does what the map says, looked up before comandes\'s id', () => {
  // A table's code is its table link: the map's comandes id (A1 = zaqts, read from comandes on 9 Dec).
  assert.deepEqual(parseRoute(url('/26/t/a1'), opts), { kind: 'table', edition: '26', tableId: 'zaqts', code: 'a1' });
  assert.deepEqual(parseRoute(url('/26/t/e5/'), opts), { kind: 'table', edition: '26', tableId: '7j48g', code: 'e5' });
  assert.deepEqual(parseRoute(url('/26/t/B3'), opts), { kind: 'table', edition: '26', tableId: 's0gmy', code: 'b3' }, 'a code typed in capitals');
  assert.deepEqual(parseRoute(url('/player/', '', '#/26/t/c2'), opts), { kind: 'table', edition: '26', tableId: 'cnxzc', code: 'c2' }, 'the dev hash');
  // «Exterior» (outside the tent) and the spares: the app's home, nothing saved (never «No trobem aquesta taula»).
  assert.deepEqual(parseRoute(url('/26/t/fora-1'), opts), { kind: 'venueQr', edition: '26', code: 'fora-1', qrKind: 'outside' });
  assert.deepEqual(parseRoute(url('/26/t/fora-3'), opts), { kind: 'venueQr', edition: '26', code: 'fora-3', qrKind: 'outside' });
  assert.deepEqual(parseRoute(url('/26/t/extra-8'), opts), { kind: 'venueQr', edition: '26', code: 'extra-8', qrKind: 'spare' });
  assert.deepEqual(parseRoute(url('/26/t/extra-4'), opts), { kind: 'venueQr', edition: '26', code: 'extra-4', qrKind: 'spare' });
  assert.deepEqual(parseRoute(url('/player/', '', '#/26/t/extra-1'), opts), { kind: 'venueQr', edition: '26', code: 'extra-1', qrKind: 'spare' });
  // The bar's price poster: its menu (with ordering on), no table.
  assert.deepEqual(parseRoute(url('/26/t/preus-barra'), opts), { kind: 'venueQr', edition: '26', code: 'preus-barra', qrKind: 'menu' });
  assert.deepEqual(parseRoute(url('/player/', '', '#/26/t/preus-barra'), opts), { kind: 'venueQr', edition: '26', code: 'preus-barra', qrKind: 'menu' }, 'the dev hash');
  assert.equal(settledHref(url('/26/t/preus-barra'), { edition: '26' }), '/26/');
  // comandes's own links keep working, and anything else still reaches ordering as it came.
  assert.deepEqual(parseRoute(url('/26/t/zaqts'), opts), { kind: 'table', edition: '26', tableId: 'zaqts', code: null }, 'A1 by its id');
  assert.deepEqual(parseRoute(url('/26/t/bar-1'), opts), { kind: 'table', edition: '26', tableId: 'bar-1', code: null }, 'not a code (the bar\'s, never printed, 10 Dec): ordering says it is no table');
  assert.deepEqual(parseRoute(url('/26/t/f1'), opts), { kind: 'table', edition: '26', tableId: 'f1', code: null });
  // A code belongs to its edition: another edition's link is that edition's.
  assert.deepEqual(parseRoute(url('/25/t/a1'), opts), { kind: 'otherEdition', edition: '25', cardId: null, older: true });
  assert.deepEqual(parseRoute(url('/27/t/fora-1'), { ...opts, edition: '27' }), { kind: 'table', edition: '27', tableId: 'fora-1', code: null }, "next year's app doesn't read this year's map");
  assert.equal(settledHref(url('/26/t/fora-1'), { edition: '26' }), '/26/', 'the address settles on the home');
  assert.equal(settledHref(url('/26/t/a1'), { edition: '26' }), '/26/');
});

test("an order's notification opens it (/26/?order=<id>), and the address drops it", () => {
  assert.deepEqual(parseRoute(url('/26/', '?order=ord_01abc'), opts), { kind: 'order', orderId: 'ord_01abc', payment: null });
  assert.deepEqual(parseRoute(url('/player/', '?order=ord_01abc&demo=play'), opts), { kind: 'order', orderId: 'ord_01abc', payment: null }, 'development');
  assert.deepEqual(parseRoute(url('/26/', '?order=<script>'), opts), { kind: 'home' }, 'not an id');
  assert.deepEqual(parseRoute(url('/26/123', '?order=ord_1'), opts), { kind: 'card', edition: '26', cardId: 123 }, 'a card link stays a card link');
  assert.equal(homeHref(url('/26/', '?order=ord_1'), opts), '/26/');
  assert.equal(homeHref(url('/player/', '?order=ord_1&feed=relay'), opts), '/player/?feed=relay');
});

test("back from the bank's page (?payment=ok|ko&orderId=<id>): that order, with how it went, and the address drops both", () => {
  assert.deepEqual(parseRoute(url('/26/', '?payment=ok&orderId=ord_01abc'), opts), { kind: 'order', orderId: 'ord_01abc', payment: 'ok' });
  assert.deepEqual(parseRoute(url('/player/', '?feed=relay&payment=ko&orderId=ord_01abc'), opts), { kind: 'order', orderId: 'ord_01abc', payment: 'ko' }, 'development');
  assert.deepEqual(parseRoute(url('/26/', '?order=ord_1&payment=ok&orderId=ord_2'), opts), { kind: 'order', orderId: 'ord_2', payment: 'ok' }, 'the bank wins over a push');
  assert.deepEqual(parseRoute(url('/26/', '?payment=maybe&orderId=ord_1'), opts), { kind: 'home' }, 'an outcome nobody sends');
  assert.deepEqual(parseRoute(url('/26/', '?payment=ok&orderId=<b>'), opts), { kind: 'home' }, 'not an id');
  assert.deepEqual(parseRoute(url('/26/', '?payment=ok'), opts), { kind: 'home' });
  assert.equal(homeHref(url('/26/', '?payment=ok&orderId=ord_1'), opts), '/26/');
  assert.equal(homeHref(url('/player/', '?feed=relay&payment=ko&orderId=ord_1'), opts), '/player/?feed=relay');
});

test('this year\'s path wins over a stray ?c=', () => {
  assert.deepEqual(parseRoute(url('/26/5', '?c=99'), opts), { kind: 'card', edition: '26', cardId: 5 });
});

test('after taking a link in, the address drops the card and c= but keeps dev hints', () => {
  assert.equal(homeHref(url('/26/123'), opts), '/26/');
  assert.equal(homeHref(url('/', '?c=123'), opts), '/26/');
  assert.equal(homeHref(url('/player/', '?demo=play', '#/26/123'), opts), '/player/?demo=play');
  assert.equal(homeHref(url('/player/', '?c=1&feed=relay'), opts), '/player/?feed=relay');
});

test('the app settles on this year’s home before it reads the cards, the root included (the cards’ cookie path)', () => {
  const prod = { edition: '26' };
  assert.equal(settledHref(url('/26/123'), prod), '/26/');
  assert.equal(settledHref(url('/'), prod), '/26/');
  assert.equal(settledHref(url('/index.html'), prod), '/26/');
  assert.equal(settledHref(url('/', '?c=123'), prod), '/26/');
  assert.equal(settledHref(url('/25/88'), prod), '/26/');
  assert.equal(settledHref(url('/26'), prod), '/26/');
  assert.equal(settledHref(url('/26/'), prod), null);
  assert.equal(settledHref(url('/26/', '?feed=relay'), prod), null);
  assert.equal(settledHref(url('/player/', '?demo=play'), opts), null);
  assert.equal(settledHref(url('/player/', '', '#/26/123'), opts), '/player/');
  assert.equal(homePath(url('/26/123'), prod), '/26/');
  assert.equal(homePath(url('/', '?feed=relay'), prod), '/26/');
  assert.equal(homePath(url('/player/', '?demo=play'), opts), '/player/');
});

test('review hints: the home screen\'s view, a drawer to open and demo cards', () => {
  const none = { view: null, open: null, tab: null, cards: null, install: null, mask: null, bpm: null, teach: null, prices: null, avisos: null, pace: false };
  assert.deepEqual(devHints('?open=pad&cards=123,57'), { ...none, open: 'pad', cards: [123, 57] });
  assert.deepEqual(devHints('?open=horari'), { ...none, open: 'horari' });
  assert.deepEqual(devHints('?open=info&tab=horari'), { ...none, open: 'info', tab: 'horari' });
  assert.deepEqual(devHints('?open=bar&tab=comandes'), { ...none, open: 'bar', tab: 'comandes' });
  assert.deepEqual(devHints('?open=ajustos&view=cartrons'), { ...none, view: 'cartrons', open: 'ajustos' });
  assert.deepEqual(devHints('?view=historial'), { ...none, view: 'historial' });
  assert.deepEqual(devHints('?open=menu&tab=premis'), none, 'the tabs and the menu are gone (no fallback, D84)');
  assert.deepEqual(devHints('?cards='), { ...none, cards: [] });
  // what installing the app offers (D221), for reviewing its screens
  assert.equal(devHints('?install=steps').install, 'steps');
  assert.equal(devHints('?install=prompt&open=install').open, 'install');
  assert.equal(devHints('?install=yes').install, null);
  // Ajustos › Notificacions's stand-in browser (device/song-push-demo.ts)
  assert.equal(devHints('?avisos=install').avisos, 'install');
  assert.equal(devHints('?avisos=maybe').avisos, null);
  // `mark-bob`'s demo beat (main.ts honours it only in development and demos).
  assert.equal(devHints('?demo=play&bpm=120').bpm, 120);
  assert.equal(devHints('?bpm=98.5').bpm, 98.5);
  assert.equal(devHints('?bpm=fast').bpm, null);
  assert.equal(devHints('?bpm=20').bpm, null, 'below 40');
  assert.equal(devHints('?bpm=400').bpm, null, 'above 240');
  assert.equal(devHints('?view=cartrons').bpm, null);
  // a demo phone not yet shown that a tile opens (T3, D289)
  assert.equal(devHints('?teach=peek').teach, 'peek');
  assert.equal(devHints('?teach=scribble').teach, 'scribble');
  assert.equal(devHints('?teach=yes').teach, null);
  // strip-fade's comparison (28 Nov): only `under`, the 27 Nov look
  assert.equal(devHints('?demo=play&mask=under').mask, 'under');
  assert.equal(devHints('?mask=fade').mask, null);
});

test('the feed comes from the URL: demo, relay, cloud; dev on this machine or the LAN defaults to the relay', () => {
  assert.deepEqual(chooseFeed({ search: '?demo=play', hostname: 'quina.barrakudesbegur.org', dev: false }), { kind: 'demo', demo: 'play' });
  // A production build never takes the relay (it hands out the full private state), whatever the URL says.
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: 'quina.barrakudesbegur.org', dev: false }), { kind: 'cloud', demo: null });
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: '192.168.1.20', dev: false }), { kind: 'cloud', demo: null });
  // …except on this machine itself, when asked: the laptop running the built show (`npm start`, the e2e test).
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: '127.0.0.1', dev: false }), { kind: 'relay', demo: null });
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: 'localhost', dev: false }), { kind: 'relay', demo: null });
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: '[::1]', dev: false }), { kind: 'relay', demo: null });
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: 'quina.local', dev: false }), { kind: 'cloud', demo: null }, 'the LAN never');
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: '127.0.0.1.evil.example', dev: false }), { kind: 'cloud', demo: null });
  assert.deepEqual(chooseFeed({ search: '?feed=relay', hostname: 'quina.example.org', dev: true }), { kind: 'relay', demo: null });
  assert.deepEqual(chooseFeed({ search: '', hostname: 'quina.barrakudesbegur.org', dev: false }), { kind: 'cloud', demo: null });
  assert.deepEqual(chooseFeed({ search: '', hostname: 'localhost', dev: true }), { kind: 'relay', demo: null });
  assert.deepEqual(chooseFeed({ search: '', hostname: 'localhost', dev: false }), { kind: 'cloud', demo: null });
  assert.deepEqual(chooseFeed({ search: '?feed=cloud', hostname: 'localhost', dev: true }), { kind: 'cloud', demo: null });
  assert.equal(isLocalHost('192.168.1.20'), true);
  assert.equal(isLocalHost('quina.barrakudesbegur.org'), false);
});
