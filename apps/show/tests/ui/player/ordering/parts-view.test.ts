// An order that comes in parts on the Order page, the «Ara» card, the ready pill and the corner (comandes ADR 0010;
// apps/player/ordering/logic/parts-view.ts, parts-words.ts; UX.md § 4.7.1, § 5): when the page groups the lines, the
// headline and sub-line of every mix (delivery and pickup, a part with the player, on its way, ready and being made,
// a line handed over straight from «Es prepara», the late part), the sections and their counts, what's still
// missing («Falta 1 Bikini», «Falten 3 productes»), «Afegeix el cartró» on the card line, the card's row, the pill's and the corner's words, which order the
// corner picks, and the moments a part makes (the shorter doorbell, the blip for a part handed over).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../../../../../../packages/comandes/index.ts';
import { wireOrder } from '../../../../../../packages/comandes/fixtures.test-data.ts';
import { barBadge, barCornerLabel } from '../../../../../player/ordering/logic/corner.ts';
import { liveOrder, noticeKey, partHandedOver, stillMaking } from '../../../../../player/ordering/logic/orders.ts';
import { LATE_PART_MS, missingText, partsStatus, partsView, showsParts } from '../../../../../player/ordering/logic/parts-view.ts';
import { namesOf, partPill } from '../../../../../player/ordering/logic/parts-words.ts';
import { orderProgress } from '../../../../../player/ordering/logic/line-progress.ts';
import { HAPTIC_PATTERNS } from '../../../../../player/ordering/haptics.ts';
import { order } from './fixtures.ts';

const T = (minute: number): string => `2026-12-27T20:${String(minute).padStart(2, '0')}:00.000Z`;
const AT_MS = (minute: number): number => Date.parse(T(minute));
const base = (wireOrder().lines as Record<string, unknown>[])[0] ?? {};
const DELIVERY = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } };
const PLACE = { kind: 'delivery', destination: { kind: 'place', place: 'Vora la porta' } };
const PICKUP = { kind: 'pickup' };
const CARDS = ['ent_cartro_normal'];

/** The line names comandes keeps on each line (ADR 0011), with their plurals; «Patates xips» has none of its own. */
const PLURALS: Readonly<Record<string, string>> = { Birra: 'Birres', Bikini: 'Bikinis', 'Cartró normal': 'Cartrons normals', 'Patates xips': 'Patates xips' };

/** A menu line named `name` (no options), and its marks. */
function line(id: string, name: string, marks: Record<string, unknown> = {}): Record<string, unknown> {
  const lineName = { one: name, other: PLURALS[name] ?? name };
  return { ...base, id, productName: name, lineName, otherPicks: [], menuEntryId: `ent_${name.toLowerCase()}`, options: [], quantity: 1, totalCents: 250, alcohol: false, ...marks };
}
const beer = (marks: Record<string, unknown> = {}) => line('a', 'Birra', { alcohol: true, ...marks });
const bikini = (marks: Record<string, unknown> = {}) => line('b', 'Bikini', marks);
const card = (marks: Record<string, unknown> = {}) => line('c', 'Cartró normal', { menuEntryId: 'ent_cartro_normal', ...marks });

/** An order with these lines (its tickets the lines still to hand over, as comandes's), placed at T(0). */
function parts(lines: Record<string, unknown>[], overrides: Record<string, unknown> = {}): Order {
  const left = lines.filter((l) => l['handedOver'] === undefined && l['removed'] === undefined);
  const ready = left.length > 0 && left.every((l) => l['readyAt'] !== undefined);
  const tickets = left.length === 0 ? [] : [{ stationId: 'sta_barra', status: ready ? 'ready' : 'preparing', lineIds: left.map((l) => l['id']) }];
  return order({ lines, tickets, number: 23, placedAt: T(0), createdAt: T(0), status: ready ? 'ready' : 'placed', handover: DELIVERY, ...overrides });
}
const handed = (minute: number) => ({ readyAt: T(minute - 1), handedOver: { memberId: 'mem_1', at: T(minute) } });
const taken = (minute: number) => ({ taken: { memberId: 'mem_1', at: T(minute) } });

/** The headline and the sub-line, at T(10) unless said. */
function say(o: Order, nowMinute = 10): [string, string] {
  const s = partsStatus(o, orderProgress(o), AT_MS(nowMinute));
  return [s.headline, s.sub];
}

test('the page groups the lines only while they differ; an order that moves as one block is shown as before', () => {
  assert.equal(showsParts(parts([beer(), bikini()])), false, 'all being made: «Rebuda» as before');
  assert.equal(showsParts(parts([beer({ readyAt: T(3) }), bikini({ readyAt: T(3) })])), false, 'all ready');
  assert.equal(showsParts(parts([card({ readyAt: T(0) }), beer()])), false, 'a card ready from the start beside the rest: still «Rebuda»');
  assert.equal(showsParts(parts([beer({ readyAt: T(3) }), bikini()])), true, 'a part made ready');
  assert.equal(showsParts(parts([beer(handed(4)), bikini()])), true, 'a part with the player');
  assert.equal(showsParts(parts([beer({ readyAt: T(3) }), bikini()], taken(4))), true, 'a part on its way');
  assert.equal(showsParts(order({ status: 'handedOver', handedOverAt: T(9) })), false, 'handed over whole');
  assert.equal(showsParts(parts([beer(handed(4)), bikini(handed(9))], { status: 'handedOver' })), true, 'handed over in two goes: the ✓ and times stay');
  assert.equal(partsView(parts([beer(), bikini()]), AT_MS(10), CARDS), null);
});

test('the headline says the newest thing, the sub-line what still comes: a delivery to a table', () => {
  assert.deepEqual(say(parts([beer({ readyAt: T(3) }), bikini()])), ['Llest: Birra', 'T’ho portaran. Es prepara: Bikini.']);
  assert.deepEqual(say(parts([beer({ readyAt: T(3) }), bikini()], taken(4))), ['De camí: Birra', 'Arriba a la taula B3. Es prepara: Bikini.']);
  assert.deepEqual(say(parts([beer(handed(4)), bikini()])), ['Ja tens: Birra', 'Es prepara: Bikini. T’ho portaran després.']);
  assert.deepEqual(say(parts([beer(handed(4)), bikini({ readyAt: T(6) })])), ['Llest: Bikini', 'T’ho portaran. La resta ja la tens.']);
  assert.deepEqual(say(parts([beer(handed(4)), bikini({ readyAt: T(6) })], taken(7))), ['De camí: Bikini', 'Arriba a la taula B3. La resta ja la tens.']);
  assert.deepEqual(
    say(parts([card(handed(2)), beer({ readyAt: T(3) }), bikini()], taken(4))),
    ['De camí: Birra', 'Arriba a la taula B3. Es prepara: Bikini.'],
    'with you + on its way + being made: the newest move leads',
  );
  assert.deepEqual(say(parts([beer({ readyAt: T(3) }), bikini()], { handover: PLACE, ...taken(4) })), ['De camí: Birra', 'Arriba ara. Es prepara: Bikini.'], 'a typed place');
});

test('a pickup: collect the part, the rest later', () => {
  const o = (lines: Record<string, unknown>[]) => parts(lines, { handover: PICKUP });
  assert.deepEqual(say(o([beer({ readyAt: T(3) }), bikini()])), ['Passa a recollir: Birra', 'A la barra, digues el 23. Es prepara: Bikini.']);
  assert.deepEqual(say(o([beer(handed(4)), bikini()])), ['Ja tens: Birra', 'Es prepara: Bikini. T’avisarem.']);
  assert.deepEqual(say(o([beer(handed(4)), bikini({ readyAt: T(6) })])), ['Passa a recollir: Bikini', 'A la barra, digues el 23. La resta ja la tens.']);
});

test('a line handed over straight from «Es prepara»; the late part; names, not counts', () => {
  const skipped = parts([beer({ handedOver: { at: T(4) } }), bikini()]);
  assert.equal(orderProgress(skipped).lines[0]?.state, 'withYou', 'never ready, already the player’s');
  assert.deepEqual(say(skipped), ['Ja tens: Birra', 'Es prepara: Bikini. T’ho portaran després.']);
  const waiting = parts([beer(handed(4)), bikini()]);
  assert.deepEqual(say(waiting, 4 + LATE_PART_MS / 60_000 - 1), ['Ja tens: Birra', 'Es prepara: Bikini. T’ho portaran després.'], 'not yet');
  assert.deepEqual(say(waiting, 12), ['Ja tens: Birra', 'Encara es prepara: Bikini. Si triga massa, digues-ho a un membre.'], '8 min after the first part: no time promised, a member to ask');
  const many = parts([beer({ readyAt: T(3) }), bikini(), line('d', 'Patates xips'), line('e', 'Crispetes'), line('f', 'Bikini')]);
  assert.deepEqual(say(many), ['Llest: Birra', 'T’ho portaran. Es prepara: Bikini i 2 més.'], 'each name once; «i 2 més» past two');
  assert.equal(namesOf(orderProgress(many).lines.slice(1, 3)), 'Bikini i Patates xips');
});

test('the sections: what to collect or what comes first, what the player has last with its ✓ time; units, what’s missing, the card', () => {
  const o = parts([line('a', 'Birra', { quantity: 2, ...handed(6) }), bikini(), card({ readyAt: T(0), handedOver: { at: T(6) } }), line('d', 'Patates xips', { readyAt: T(7) })], taken(8));
  const view = partsView(o, AT_MS(10), CARDS);
  assert.ok(view);
  assert.deepEqual(
    view.sections.map((s) => [s.title, s.units, s.lines.map((l) => [l.text, l.at])]),
    [
      ['De camí', 1, [['Patates xips', null]]],
      ['Es prepara', 1, [['Bikini', null]]],
      ['Ja ho tens', 3, [['2 Birres', '9:06 pm'], ['Cartró normal', '9:06 pm']]],
    ],
  );
  assert.equal(view.missing, 'Falten 2 productes', 'a bikini and crisps still to come: two kinds');
  assert.equal(view.addCardLineId, 'c', '«Afegeix el cartró» on the card line, while the bikini is still made');
  const pickup = partsView(parts([beer({ readyAt: T(3) }), bikini()], { handover: PICKUP }), AT_MS(10), CARDS);
  assert.deepEqual(pickup?.sections.map((s) => s.title), ['Passa a recollir', 'Es prepara']);
  assert.equal(pickup?.missing, null, 'nothing with the player yet: no «La resta»');
  const removed = partsView(parts([beer(handed(4)), bikini(), line('x', 'Vi blanc', { removed: { reason: 'idCheckFailed', memberId: 'mem_1', at: T(5) } })]), AT_MS(10), CARDS);
  assert.deepEqual(removed?.removed.map((l) => [l.text, l.removed]), [['Vi blanc', true]], 'struck through under the sections');
  assert.equal(removed?.missing, 'Falta 1 Bikini', 'a removed line is never missing');
  const done = partsView(parts([beer(handed(4)), bikini(handed(9))], { status: 'handedOver' }), AT_MS(10), CARDS);
  assert.deepEqual([done?.status, done?.missing, done?.sections.map((s) => s.title)], [null, null, ['Ja ho tens']], 'handed over: the usual «Lliurada.», the ✓ list kept');
});

test('what’s missing: one unit names it, more of one kind counts it, several kinds count the products (the user, 3 Dec)', () => {
  const missing = (o: Order): string | null => partsView(o, AT_MS(10), CARDS)?.missing ?? null;
  assert.equal(missing(parts([bikini(handed(4)), beer()])), 'Falta 1 Birra');
  // The line name's plural (comandes ADR 0011); a name with no plural of its own reads «2 × …», as comandes writes it.
  assert.equal(missing(parts([bikini(handed(4)), line('a', 'Birra', { quantity: 2 })])), 'Falten 2 Birres');
  assert.equal(missing(parts([bikini(handed(4)), line('a', 'Birra'), line('d', 'Birra', { readyAt: T(5) })])), 'Falten 2 Birres', 'one kind over two lines and two stages');
  assert.equal(missing(parts([bikini(handed(4)), line('d', 'Patates xips', { quantity: 2 })])), 'Falten 2 × Patates xips');
  assert.equal(missing(parts([bikini(handed(4)), beer(), line('d', 'Patates xips', { quantity: 2 })])), 'Falten 3 productes', 'units, over several kinds');
  assert.equal(missing(parts([beer({ readyAt: T(3) }), bikini()])), null, 'nothing with the player: no «La resta»');
  assert.equal(missingText([]), null);
});

test("the pill names the part and what's after it; the corner says «una part»; the whole order's words stay", () => {
  const partReady = parts([beer({ readyAt: T(3) }), bikini()]);
  assert.deepEqual(partPill(partReady), { label: 'Llest: Birra', sub: 'T’ho portaran', aria: 'Comanda 23, una part llesta: Birra. Obre-la' }, 'brought: never read as «walk to the bar»');
  const onItsWay = partPill(parts([beer({ readyAt: T(3) }), bikini()], taken(4)));
  assert.deepEqual([onItsWay?.label, onItsWay?.sub], ['De camí: Birra', 'Arriba ara']);
  assert.deepEqual(partPill(parts([beer({ readyAt: T(3) }), bikini()], { handover: PICKUP }))?.sub, 'La 23 · Passa a la barra', 'a pickup: walk');
  assert.equal(partPill(parts([beer({ readyAt: T(3) }), bikini({ readyAt: T(3) })])), null, 'the whole order: «La 23 és llesta!»');
  assert.equal(partPill(parts([beer(handed(4)), bikini()])), null, 'the ready part handed over: the pill goes');
  assert.equal(barCornerLabel(barBadge(partReady, 0)), 'Barra: comanda 23, una part llesta');
  assert.equal(barCornerLabel(barBadge(parts([beer({ readyAt: T(3) }), bikini()], taken(4)), 0)), 'Barra: comanda 23, una part de camí');
  assert.equal(barCornerLabel(barBadge(parts([beer(handed(4)), bikini()]), 0)), 'Barra: comanda 23, rebuda', 'only the rest being made: the paper disc again');
  assert.equal(barCornerLabel(barBadge(parts([beer({ readyAt: T(3) }), bikini({ readyAt: T(3) })]), 0)), 'Barra: comanda 23, llesta');
});

test('the corner picks what the player must act on: a pickup ready, then on its way, then a delivery ready', () => {
  const pickupReady = parts([beer({ readyAt: T(3) }), bikini()], { id: 'p', handover: PICKUP, createdAt: T(0) });
  const onItsWay = parts([beer({ readyAt: T(3) })], { id: 'w', createdAt: T(1), ...taken(4) });
  const deliveryReady = parts([beer({ readyAt: T(3) })], { id: 'd', createdAt: T(2) });
  assert.equal(liveOrder([deliveryReady, onItsWay, pickupReady], new Set())?.id, 'p');
  assert.equal(liveOrder([deliveryReady, onItsWay], new Set())?.id, 'w');
  assert.equal(liveOrder([deliveryReady, parts([bikini()], { id: 'm', createdAt: T(3) })], new Set())?.id, 'd');
});

test("a part's moments: the pill's key never goes back for a part handed over; the blip for a part handed over; a part's doorbell", () => {
  const bFirst = parts([beer({ readyAt: T(7) }), bikini({ readyAt: T(5) })], { id: 'o' });
  const bHanded = parts([beer({ readyAt: T(7) }), bikini({ readyAt: T(5), handedOver: { at: T(8) } })], { id: 'o' });
  assert.equal(noticeKey(bHanded), noticeKey(bFirst), 'the newest ready was seen already: no pill again');
  const placed = parts([beer(), bikini()]);
  const aHanded = parts([beer(handed(4)), bikini()]);
  assert.equal(partHandedOver(aHanded, placed), true);
  assert.equal(partHandedOver(aHanded, aHanded), false);
  assert.equal(partHandedOver(parts([beer(handed(4)), bikini(handed(9))], { status: 'handedOver' }), aHanded), false, 'the last part: no sound, as a whole order');
  assert.equal(stillMaking(parts([beer({ readyAt: T(3) }), bikini()])), true);
  assert.equal(stillMaking(parts([beer({ readyAt: T(3) }), bikini({ readyAt: T(4) })])), false);
  assert.deepEqual(HAPTIC_PATTERNS.readyPart, [40, 80, 120], 'shorter than the whole order’s 40-80-40-80-160');
});
