// The home's live order pill and the drawers' banner (apps/player/ordering/logic/pill.ts, pill.svelte.ts; UX.md § 5.2;
// the user, 3 Dec): what the compact pill draws for each moment (its fill, number, glyph, sticker, mark and status ring),
// its accessible name, the alert's words, which order it shows when there are several (and the «+1»), the banner's
// lines, and the alerts' timing (news 3 s, then it folds; what asks for the player until they look; the ✓ 3 s; an
// expiry 60 s or until opened; the bar's cancel until seen). The ring's repeats: pill-alerts.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../../../../../../packages/comandes/index.ts';
import { wireOrder } from '../../../../../../packages/comandes/fixtures.test-data.ts';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import { orderProgress } from '../../../../../player/ordering/logic/line-progress.ts';
import { CANCELLED_MS, HANDED_OVER_MS, bannerView, eventNews, pickPill, pillNews, pillSentence, pillView, ringOf } from '../../../../../player/ordering/logic/pill.ts';
import { INFO_MS, infoAfterAttention, pillEventOf } from '../../../../../player/ordering/logic/pill-alerts.ts';
import { NO_CONTEXT, statusLine } from '../../../../../player/ordering/logic/order-view.ts';
import { partsStatus } from '../../../../../player/ordering/logic/parts-view.ts';
import { theNumber } from '../../../../../player/ordering/strings-shell.ts';
import { order } from './fixtures.ts';

registerSvelteModules();
const { OrderPillState } = await import('../../../../../player/ordering/pill.svelte.ts');

const T = (minute: number): string => `2026-12-27T20:${String(minute).padStart(2, '0')}:00.000Z`;
const { illustration: _art, ...base } = (wireOrder().lines as Record<string, unknown>[])[0] ?? {};
const DELIVERY = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } };
const PLACE = { kind: 'delivery', destination: { kind: 'place', place: 'Vora la porta' } };
const PICKUP = { kind: 'pickup' };
const BEER_ART = { url: 'https://comandes.test/illustrations/product-cervesa.svg', mediaType: 'image/svg+xml' };

function line(id: string, name: string, marks: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...base, id, productName: name, lineName: { one: name, other: `${name}s` }, otherPicks: [], menuEntryId: `ent_${name.toLowerCase()}`, options: [], quantity: 1, totalCents: 250, alcohol: false, ...marks };
}
const beer = (marks: Record<string, unknown> = {}) => line('a', 'Birra', { illustration: BEER_ART, ...marks });
const bikini = (marks: Record<string, unknown> = {}) => line('b', 'Bikini', marks);
const handed = (minute: number) => ({ readyAt: T(minute - 1), handedOver: { memberId: 'mem_1', at: T(minute) } });
const taken = (minute: number) => ({ taken: { memberId: 'mem_1', at: T(minute) } });

/** An order with these lines (its ticket the lines still to hand over), placed at T(0), number 23, brought to B3. */
function parts(lines: Record<string, unknown>[], overrides: Record<string, unknown> = {}): Order {
  const left = lines.filter((l) => l['handedOver'] === undefined && l['removed'] === undefined);
  const ready = left.length > 0 && left.every((l) => l['readyAt'] !== undefined);
  const tickets = left.length === 0 ? [] : [{ stationId: 'sta_barra', status: ready ? 'ready' : 'preparing', lineIds: left.map((l) => l['id']) }];
  return order({ lines, tickets, number: 23, placedAt: T(0), createdAt: T(0), status: ready ? 'ready' : 'placed', handover: DELIVERY, ...overrides });
}

/** The compact pill's look in one line: moment, fill, number, glyph, mark, ring stages. */
function look(o: Order, options: Parameters<typeof pillView>[1] = {}): string {
  const view = pillView(o, options);
  if (view === null) return 'none';
  return [view.moment, view.color, view.number, view.glyph ?? '-', view.mark ?? '-', view.ring.map((s) => s.stage).join('+') || '-'].join(' ');
}

test('each moment has its compact look: the fill, the number in Londrina, one glyph, no words', () => {
  assert.equal(look(parts([beer(), bikini()], { status: 'awaitingPayment', number: undefined })), 'toPay orange ! - - -', 'awaiting payment: no number yet');
  assert.equal(look(parts([beer(), bikini()], { status: 'awaitingPayment', number: undefined }), { paidHere: true }), 'making snow ·· - - making', 'paid on this phone: being made, the number on its way');
  assert.equal(look(parts([beer(), bikini()])), 'making snow 23 - - making', 'being made: paper, the running dashes all round');
  assert.equal(look(parts([beer({ readyAt: T(3) }), bikini()], { handover: PICKUP })), 'readyPickup green 23 bell - done+making', 'a part to collect: green, the bell, one segment each');
  assert.equal(look(parts([beer({ readyAt: T(3) }), bikini()])), 'readyDelivery green 23 table - done+making', 'a part a member will bring: the table');
  assert.equal(look(parts([beer({ readyAt: T(3) }), bikini()], taken(4))), 'onItsWay green 23 chevron-right - done+making', 'on its way: ›');
  assert.equal(look(parts([beer({ readyAt: T(3) }), bikini({ readyAt: T(3) })], { handover: PICKUP })), 'readyPickup green 23 bell - done', 'all ready: the full green ring');
  assert.equal(look(parts([beer(handed(4)), bikini()])), 'making snow 23 - - making', 'the ready part collected: back to paper, only the rest in the ring');
  const done = parts([beer(handed(4)), bikini(handed(9))], { status: 'handedOver' });
  assert.equal(look(done, { ending: 'handedOver' }), 'handedOver snow 23 check check -', 'handed over: the ✓ over the faded sticker');
  const gone = order({ status: 'cancelled', number: 23, cancellation: { kind: 'rejected', by: 'member', reason: 'No queda birra' } });
  assert.equal(look(gone, { ending: 'cancelled' }), 'cancelled slate 23 - close -');
  assert.equal(look(done), 'none', 'an ended order with no ending kept: nothing');
});

test('the sticker is the line the moment is about; the accessible name is the whole sentence', () => {
  const partReady = parts([bikini(), beer({ readyAt: T(3) })], { handover: PICKUP });
  const view = pillView(partReady);
  assert.deepEqual([view?.sticker, view?.stickerKey, view?.part], [BEER_ART, 'a', true], 'the beer is ready: its sticker');
  assert.equal(view?.label, 'Comanda 23. Llest: Birra. Es prepara: Bikini. Passa a la barra i digues el\u00a023. Obre-la.');
  assert.equal(pillView(parts([beer({ readyAt: T(3) }), bikini()], taken(4)))?.label, 'Comanda 23. De camí: Birra. Es prepara: Bikini. Arriba a la taula B3. Obre-la.');
  assert.equal(pillView(parts([beer(handed(4)), bikini()]))?.label, 'Comanda 23. Es prepara: Bikini. Ja tens: Birra. Obre-la.');
  assert.equal(pillView(parts([beer()], { status: 'awaitingPayment', number: undefined }))?.label, 'La teva comanda: per pagar. Obre-la.');
  assert.equal(pillView(parts([beer(handed(4))], { status: 'handedOver' }), { ending: 'handedOver' })?.label, 'Comanda 23: ja ho tens tot. Obre-la.');
  assert.equal(pillView(parts([bikini()]))?.sticker, null, 'no illustration: the placeholder');
});

test('the ring: one full ring for one stage, one segment per line with even gaps, in proportion from 5 lines', () => {
  assert.deepEqual(ringOf(orderProgress(parts([beer(), bikini()]))), [{ stage: 'making', from: 0, to: 1 }]);
  const two = ringOf(orderProgress(parts([beer({ readyAt: T(3) }), bikini()])));
  assert.deepEqual(two.map((s) => s.stage), ['done', 'making'], 'what is coming first, then what is made');
  const gaps = two.map((s, i) => round((two[(i + 1) % two.length]?.from ?? 0) + (i === two.length - 1 ? 1 : 0) - s.to));
  assert.deepEqual(gaps, [0.04, 0.04], 'the same gap between every two segments');
  const five = ['a', 'b', 'c', 'd', 'e'].map((id, i) => line(id, `P${id}`, i < 4 ? { readyAt: T(3) } : {}));
  const proportional = ringOf(orderProgress(parts(five)));
  assert.deepEqual(proportional.map((s) => s.stage), ['done', 'making'], 'five lines: one segment per stage');
  const share = (i: number) => (proportional[i]?.to ?? 0) - (proportional[i]?.from ?? 0);
  assert.equal(round(share(0) / share(1)), 4, 'four ready to one being made');
  assert.deepEqual(ringOf(orderProgress(parts([beer(handed(4)), bikini(handed(9))], { status: 'handedOver' }))), [], 'nothing to come: no ring');
});

const round = (n: number): number => Math.round(n * 100) / 100;

test("the alert's words: the newest thing, then what to do or what's after it", () => {
  const say = (o: Order, moment: Parameters<typeof pillNews>[1]) => {
    const news = pillNews(o, moment);
    return news === null ? null : [news.headline, news.sub];
  };
  assert.deepEqual(say(parts([beer({ readyAt: T(3) }), bikini()], { handover: PICKUP }), 'readyPickup'), ['Llest: Birra', 'Passa a la barra i digues el\u00a023']);
  assert.deepEqual(say(parts([beer({ readyAt: T(3) }), bikini()]), 'readyDelivery'), ['Llest: Birra', 'T’ho portaran · Bikini, després']);
  assert.deepEqual(say(parts([beer({ readyAt: T(3) }), bikini({ readyAt: T(3) })]), 'readyDelivery'), ['Llest: Birra i Bikini', 'T’ho portaran']);
  assert.deepEqual(say(parts([beer({ readyAt: T(3) })], taken(4)), 'onItsWay'), ['De camí: Birra', 'Arriba a la taula B3']);
  assert.deepEqual(say(parts([beer({ readyAt: T(3) })], { ...taken(4), handover: PLACE }), 'onItsWay'), ['De camí: Birra', 'Arriba ara']);
  const rejected = order({ status: 'cancelled', number: 23, cancellation: { kind: 'rejected', by: 'member', reason: 'No queda birra' } });
  assert.deepEqual(say(rejected, 'cancelled'), ['Comanda 23 cancel·lada', 'La barra diu: No queda birra']);
  assert.deepEqual(say(order({ status: 'cancelled', number: 23, cancellation: { kind: 'cancelled', by: 'member' } }), 'cancelled'), ['Comanda 23 cancel·lada', 'Toca-la per veure-ho']);
  assert.deepEqual(say(order({ status: 'expired', number: undefined }), 'cancelled'), ['Comanda caducada', 'No s’ha pagat a temps']);
  assert.equal(say(parts([beer(), bikini()]), 'making'), null, 'placed, paid, back to being made: silent');
  assert.equal(say(parts([beer(handed(4))], { status: 'handedOver' }), 'handedOver'), null, 'handed over: the ✓ only');
  const pickup = parts([beer({ readyAt: T(3) })], { handover: PICKUP });
  assert.equal(pillSentence(pickup, pillNews(pickup, 'readyPickup') ?? { headline: '', sub: '' }), 'Comanda 23. Llest: Birra. Passa a la barra i digues el\u00a023.');
  assert.equal(pillSentence(rejected, pillNews(rejected, 'cancelled') ?? { headline: '', sub: '' }), 'Comanda 23 cancel·lada. La barra diu: No queda birra.');
});

test('several orders: the one to act on first, the alert’s over all, and «+1» for the others still open', () => {
  const open = (id: string, extra: Record<string, unknown>, lines = [beer({ readyAt: T(3) })]) => ({ order: parts(lines, { id, ...extra }), ending: null });
  const pickupReady = open('p', { handover: PICKUP });
  const onItsWay = open('w', taken(4));
  const deliveryReady = open('d', {});
  const making = open('m', {}, [bikini()]);
  const toPay = open('t', { status: 'awaitingPayment', number: undefined }, [bikini()]);
  const handedOver = { order: parts([beer(handed(4))], { id: 'h', status: 'handedOver' }), ending: 'handedOver' as const };
  const cancelled = { order: order({ id: 'c', status: 'cancelled', number: 9 }), ending: 'cancelled' as const };
  const lead = (candidates: Parameters<typeof pickPill>[0], alerted: string | null = null) => pickPill(candidates, alerted)?.lead.order.id ?? null;
  assert.equal(lead([toPay, making, deliveryReady, onItsWay, pickupReady, handedOver, cancelled]), 'p', 'walk to the bar first');
  assert.equal(lead([toPay, making, deliveryReady, onItsWay, handedOver, cancelled]), 'w', 'then look up: it is coming');
  assert.equal(lead([toPay, making, deliveryReady, handedOver, cancelled]), 'd');
  assert.equal(lead([toPay, making, handedOver, cancelled]), 'c', 'a cancel before what is still made');
  assert.equal(lead([toPay, making, handedOver]), 'h', 'the ✓ for its 3 s, then the next');
  assert.equal(lead([toPay, making]), 'm');
  assert.equal(lead([toPay]), 't');
  assert.equal(lead([pickupReady, making], 'm'), 'm', 'the order whose alert is open, while it is');
  assert.equal(lead([]), null, 'nothing live: «+ Cartró» is back');
  assert.equal(pickPill([pickupReady, making, toPay, handedOver])?.more, 2, '«+2»: the other open orders, not the ended ones');
  assert.equal(pickPill([handedOver, making])?.more, 1, 'the ✓ leads for its 3 s; «+1» is the order still made');
});

test("the drawers' banner: «Comanda 23 · Llest: Birra», the sub-line, «Veure la comanda 23»", () => {
  const banner = bannerView(parts([beer({ readyAt: T(3) }), bikini()], { handover: PICKUP }));
  assert.deepEqual([banner?.title, banner?.sub, banner?.link], ['Comanda 23 · Llest: Birra', 'Passa a la barra i digues el\u00a023', 'Veure la comanda 23']);
  assert.equal(bannerView(parts([beer(), bikini()])), null, 'nothing new: no banner');
  assert.equal(bannerView(parts([beer({ readyAt: T(3) })], taken(4)))?.title, 'Comanda 23 · De camí: Birra');
});

test('news opens for 3 s and folds; what asks stays until looked at; the ✓ 3 s; an expiry 60 s; one sentence per alert', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const pill = new OrderPillState();
  const coming = parts([beer({ readyAt: T(3) })], { id: 'w', ...taken(4), number: 24 });
  pill.raise(coming, 'onItsWay');
  assert.equal(pill.alerted, 'w');
  assert.equal(pill.sticky, false);
  assert.equal(pill.news, 'Comanda 24. De camí: Birra. Arriba a la taula B3.');
  context.mock.timers.tick(INFO_MS - 1);
  assert.equal(pill.alerted, 'w');
  context.mock.timers.tick(1);
  assert.equal(pill.alerted, null, 'news folds back after 3 s');
  assert.equal(pill.news, 'Comanda 24. De camí: Birra. Arriba a la taula B3.', 'the region keeps its last sentence (it speaks each change once)');

  pill.raise(parts([beer(handed(4))], { id: 'h', status: 'handedOver' }), 'handedOver');
  assert.equal(pill.alerted, null, 'the whole handover opens nothing: its ✓ says it');

  const ready = parts([beer({ readyAt: T(3) })], { id: 'r', handover: PICKUP });
  pill.raise(ready, 'pickupReady');
  assert.equal(pill.alerted, 'r');
  assert.equal(pill.sticky, true);
  assert.equal(pill.news, 'Comanda 23. Llest: Birra. Passa a la barra i digues el\u00a023.');
  context.mock.timers.tick(10 * 60_000);
  assert.equal(pill.alerted, 'r', 'a pickup ready stays open until the player looks');
  pill.fold();
  assert.equal(pill.alerted, 'r', 'a scroll or a drawer folds news, never what asks');
  pill.raise(coming, 'onItsWay');
  assert.equal(pill.alerted, 'r', 'news meanwhile only speaks: the pill stays on what asks');
  assert.equal(pill.news, 'Comanda 24. De camí: Birra. Arriba a la taula B3.');
  pill.acknowledge('r');
  assert.equal(pill.alerted, null, 'looked at: it folds at once');

  const done = parts([beer(handed(4))], { id: 'h', status: 'handedOver' });
  pill.end(done, 'handedOver');
  assert.equal(pill.endings.get('h')?.kind, 'handedOver');
  context.mock.timers.tick(HANDED_OVER_MS);
  assert.equal(pill.endings.has('h'), false, 'the ✓ for 3 s, then it shrinks away');

  const expired = parts([beer()], { id: 'x', status: 'expired', number: undefined });
  pill.end(expired, 'cancelled');
  pill.raise(expired, 'expired');
  assert.equal(pill.sticky, false, 'an expiry is news');
  context.mock.timers.tick(CANCELLED_MS - 1);
  assert.equal(pill.endings.has('x'), true);
  context.mock.timers.tick(1);
  assert.equal(pill.endings.has('x'), false, 'an expiry stays 60 s');
  pill.end(expired, 'cancelled');
  pill.forget('x');
  assert.equal(pill.endings.has('x'), false, 'or until opened');

  const gone = order({ id: 'c', status: 'cancelled', number: 9, cancellation: { kind: 'rejected', by: 'member', reason: 'Tancat' } });
  pill.end(gone, 'cancelled');
  pill.raise(gone, 'cancelled');
  assert.equal(pill.news, 'Comanda 9 cancel·lada. La barra diu: Tancat.');
  assert.equal(pill.sticky, true, 'the bar’s cancel asks for the player');
  context.mock.timers.tick(CANCELLED_MS * 3);
  assert.equal(pill.endings.has('c'), true, 'it stays until seen, not 60 s');
  assert.equal(pill.alerted, 'c');
  pill.acknowledge('c');
  assert.equal(pill.endings.has('c'), false, 'seen: off the pill');
  assert.equal(pill.alerted, null);
  pill.stop();
});

test('the number after «el» as Catalan says it: elided before a vowel, kept with «el» by a no-break space', () => {
  assert.deepEqual([1, 11, 23, 101, 111, 11_500].map(theNumber), ['l’1', 'l’11', 'el\u00a023', 'el\u00a0101', 'el\u00a0111', 'l’11500']);
  const first = parts([beer({ readyAt: T(3) })], { handover: PICKUP, number: 1 });
  assert.equal(pillNews(first, 'readyPickup')?.sub, 'Passa a la barra i digues l’1');
});

// A pickup a member brings instead (D497, comandes ADR 0014): comandes's words for it wherever the order shows, with
// «No t'hem vist» only when something of it had waited ready a minute (packages/comandes broughtAfterWaiting).
test('a pickup a member brings: «Te la portem» on the pill’s alert, the banner, the Order page and the «Ara» card; «No t’hem vist» only after it waited', () => {
  const broughtAt = (minute: number, destination: unknown = DELIVERY['destination']) => ({ kind: 'delivery', destination, fromPickup: { memberId: 'mem_1', at: T(minute) } });
  const context = { ...NO_CONTEXT, nowMs: Date.parse(T(10)) };
  const waiting = parts([beer({ readyAt: T(3) }), bikini({ readyAt: T(3) })], { handover: PICKUP });
  // Waited ready from :03, brought at :09 and taken in the same step.
  const missed = parts([beer({ readyAt: T(3), ...taken(9) }), bikini({ readyAt: T(3), ...taken(9) })], { handover: broughtAt(9) });
  // Brought straight away, nothing ready yet.
  const straight = parts([beer(), bikini()], { handover: broughtAt(2) });

  assert.equal(pillEventOf(missed, waiting), 'brought', 'one event for the switch and the take');
  assert.equal(pillEventOf(straight, parts([beer(), bikini()], { handover: PICKUP })), 'brought');
  assert.equal(infoAfterAttention(missed), 'brought');
  assert.deepEqual(eventNews(missed, 'brought'), { headline: 'Te la portem', sub: 'No t’hem vist: a la taula B3' });
  assert.deepEqual(eventNews(straight, 'brought'), { headline: 'Te la portem', sub: 'A la taula B3' });
  const toPlace = parts([beer()], { handover: broughtAt(2, { kind: 'place', place: 'vora la porta' }) });
  assert.deepEqual(eventNews(toPlace, 'brought'), { headline: 'Te la portem', sub: 'Vora la porta' });

  // The banner and the pill's name: the delivery's «Arriba a la taula B3» / «T'ho portaran» become comandes's words.
  assert.equal(bannerView(missed)?.sub, 'No t’hem vist: te la portem a la taula B3');
  assert.equal(pillNews(parts([beer({ readyAt: T(3) }), bikini()], { handover: broughtAt(2) }), 'readyDelivery')?.sub, 'Te la portem a la taula B3 · Bikini, després');
  assert.match(pillView(straight)?.label ?? '', /Te la portem a la taula B3\. Obre-la\.$/u);

  // The Order page (and the «Ara» card, which shows its status line or its parts' headline).
  assert.equal(statusLine(missed, context), 'No t’hem vist: te la portem a la taula B3.');
  assert.equal(statusLine(straight, context), 'Te la portem a la taula B3.');
  assert.equal(statusLine(toPlace, context), 'Te la portem: vora la porta.');
  const missedPlace = parts([beer({ readyAt: T(3) })], { handover: { kind: 'delivery', destination: { kind: 'place', place: 'vora la porta' }, fromPickup: { memberId: 'mem_1', at: T(9) } } });
  assert.equal(statusLine(missedPlace, context), 'No t’hem vist. Te la portem: vora la porta.');
  const inParts = parts([beer({ readyAt: T(3), ...taken(9) }), bikini()], { handover: broughtAt(9) });
  assert.deepEqual(partsStatus(inParts, orderProgress(inParts), Date.parse(T(10))), {
    headline: 'De camí: Birra',
    sub: 'No t’hem vist: te la portem a la taula B3. Es prepara: Bikini.',
  });
  // Handed over: nothing more to say about it.
  assert.equal(statusLine(parts([beer(handed(10))], { status: 'handedOver', handover: broughtAt(9) }), context), 'Lliurada.');
  // A delivery placed as one says what it always said.
  assert.equal(statusLine(parts([beer({ readyAt: T(3) })]), context), 'Llesta! Te la portaran.');
});
