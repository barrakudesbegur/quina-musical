// The live order pill's alerts (apps/player/ordering/logic/pill-alerts.ts, ringer.ts, pill.svelte.ts; UX.md § 5.2–§ 5.3;
// the user, 3 Dec: what needs the player stays open and rings until they look, the rest opens a moment, each event its
// own sound and buzz): which event each order change is and its kind, the sound and Android pattern of each, the ring's
// schedule (10 s × 6, then every 30 s, none after 5 min), the quiet windows, the hidden page, looking at it, and an alert
// ending by itself when the order stops asking (a member brings the pickup, it's made a delivery, it's handed over).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../../../../../../packages/comandes/index.ts';
import { wireOrder } from '../../../../../../packages/comandes/fixtures.test-data.ts';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import { ORDER_CUES, CUE_PATIENCE_MS } from '../../../../../player/device/cue-wait.ts';
import { HAPTIC_PATTERNS } from '../../../../../player/ordering/haptics.ts';
import {
  ALERT_KIND,
  EVENT_FEEDBACK,
  PILL_EFFECT,
  PILL_EVENTS,
  PUFF_EVERY_MS,
  beamsWhile,
  infoAfterAttention,
  nextRepeatAt,
  pillEventOf,
  repeatOffsets,
  seenInBar,
  stillAsks,
  undoneLines,
  type PillAlert,
  type PillEvent,
} from '../../../../../player/ordering/logic/pill-alerts.ts';
import { attentionLabel, eventNews } from '../../../../../player/ordering/logic/pill.ts';
import { AlertRinger } from '../../../../../player/ordering/ringer.ts';
import { order } from './fixtures.ts';

registerSvelteModules();
const { OrderPillState } = await import('../../../../../player/ordering/pill.svelte.ts');

const T = (minute: number): string => `2026-12-27T20:${String(minute).padStart(2, '0')}:00.000Z`;
const { illustration: _art, ...base } = (wireOrder().lines as Record<string, unknown>[])[0] ?? {};
const DELIVERY = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } };
const PICKUP = { kind: 'pickup' };

function line(id: string, name: string, marks: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...base, id, productName: name, lineName: { one: name, other: `${name}s` }, otherPicks: [], menuEntryId: `ent_${name.toLowerCase()}`, options: [], quantity: 1, totalCents: 250, alcohol: false, ...marks };
}
const beer = (marks: Record<string, unknown> = {}) => line('a', 'Birra', marks);
const bikini = (marks: Record<string, unknown> = {}) => line('b', 'Bikini', marks);
const ready = (minute: number) => ({ readyAt: T(minute) });
const taken = (minute: number) => ({ readyAt: T(minute - 1), taken: { memberId: 'mem_1', at: T(minute) } });
const handed = (minute: number) => ({ readyAt: T(minute - 1), handedOver: { memberId: 'mem_1', at: T(minute) } });

/** An order with these lines (its ticket the lines still to hand over), placed at T(0), number 23. */
function parts(lines: Record<string, unknown>[], overrides: Record<string, unknown> = {}): Order {
  const left = lines.filter((l) => l['handedOver'] === undefined && l['removed'] === undefined);
  const allReady = left.length > 0 && left.every((l) => l['readyAt'] !== undefined);
  const tickets = left.length === 0 ? [] : [{ stationId: 'sta_barra', status: allReady ? 'ready' : 'preparing', lineIds: left.map((l) => l['id']) }];
  return order({ id: 'o', lines, tickets, number: 23, placedAt: T(0), createdAt: T(0), status: allReady ? 'ready' : 'placed', handover: PICKUP, ...overrides });
}

test('each order change is one event, and asks for the player or is news', () => {
  const making = parts([beer(), bikini()]);
  assert.equal(pillEventOf(parts([beer(ready(3)), bikini(ready(3))]), making), 'pickupReady');
  assert.equal(pillEventOf(parts([beer(ready(3)), bikini()]), making), 'pickupPartReady');
  assert.equal(pillEventOf(parts([beer(ready(3)), bikini()], { handover: DELIVERY }), parts([beer(), bikini()], { handover: DELIVERY })), 'deliveryReady');
  assert.equal(pillEventOf(parts([beer(taken(4)), bikini()], { handover: DELIVERY }), parts([beer(ready(3)), bikini()], { handover: DELIVERY })), 'onItsWay');
  assert.equal(pillEventOf(parts([beer(handed(5)), bikini()]), parts([beer(ready(3)), bikini()])), 'partHandedOver');
  assert.equal(pillEventOf(parts([beer(handed(5)), bikini(handed(5))], { status: 'handedOver' }), parts([beer(ready(3)), bikini(ready(3))])), 'handedOver');
  assert.equal(pillEventOf(making, parts([beer(ready(3)), bikini()])), 'backToMaking', 'a station undid «ready»');
  assert.equal(pillEventOf(parts([beer(), bikini()], { status: 'cancelled', cancellation: { kind: 'cancelled', by: 'member' } }), making), 'cancelled');
  assert.equal(pillEventOf(parts([beer(), bikini()], { status: 'cancelled', cancellation: { kind: 'rejected', by: 'member', reason: 'Tancat' } }), making), 'cancelled');
  assert.equal(pillEventOf(parts([beer(), bikini()], { status: 'cancelled', cancellation: { kind: 'cancelled', by: 'customer' } }), making), null, 'the player’s own cancel: their tap said it');
  assert.equal(pillEventOf(parts([beer()], { status: 'expired', number: undefined }), parts([beer()], { status: 'awaitingPayment', number: undefined })), 'expired');
  assert.equal(pillEventOf(making, making), null);

  const attention = PILL_EVENTS.filter((event) => ALERT_KIND[event] === 'attention');
  assert.deepEqual(attention, ['pickupReady', 'pickupPartReady', 'cancelled'], 'only what the player has to act on stays');
});

test('each event its own sound and Android buzz, the ones that ask longer and stronger', () => {
  const sounding = PILL_EVENTS.filter((event) => EVENT_FEEDBACK[event].cue !== null);
  assert.deepEqual(
    PILL_EVENTS.filter((event) => !sounding.includes(event)),
    ['handedOver'],
    'the whole handover is silent: its ✓ says it, with the player at the bar',
  );
  const cues = sounding.map((event) => EVENT_FEEDBACK[event].cue);
  for (const cue of cues) assert.ok(cue !== null && ORDER_CUES.includes(cue), `${String(cue)} is a cue sounds.ts synthesises`);
  assert.equal(new Set(cues).size, cues.length, 'every sound apart');
  const buzzing = PILL_EVENTS.flatMap((event) => {
    const kind = EVENT_FEEDBACK[event].haptic;
    return kind === null ? [] : [HAPTIC_PATTERNS[kind].join('-')];
  });
  assert.equal(new Set(buzzing).size, buzzing.length, 'every pattern apart');
  assert.equal(EVENT_FEEDBACK.partHandedOver.haptic, null, 'a handover never buzzes: the phone is often face down then');
  assert.deepEqual(HAPTIC_PATTERNS.ready, [40, 80, 40, 80, 160], 'a doorbell');
  assert.equal(EVENT_FEEDBACK.pickupReady.haptic, 'ready');
  assert.deepEqual(HAPTIC_PATTERNS[EVENT_FEEDBACK.pickupPartReady.haptic ?? 'add'], [40, 80, 120], 'the doorbell, shorter');
  assert.deepEqual(HAPTIC_PATTERNS[EVENT_FEEDBACK.cancelled.haptic ?? 'add'], [60, 90, 60], 'a double knock');
  assert.deepEqual(HAPTIC_PATTERNS[EVENT_FEEDBACK.expired.haptic ?? 'add'], [60]);
  for (const event of sounding) {
    const cue = EVENT_FEEDBACK[event].cue;
    if (cue === null) continue;
    assert.equal(CUE_PATIENCE_MS[cue], ALERT_KIND[event] === 'attention' ? 4000 : 1000, `${event}: what asks waits longer for the quiet`);
  }
});

test('the words of each event, and the name of an alert that waits for the player', () => {
  const part = parts([beer(handed(5)), bikini(ready(6))]);
  assert.deepEqual(eventNews(part, 'partHandedOver'), { headline: 'Ja tens: Birra', sub: 'Llest: Bikini · Passa a la barra i digues el 23' });
  assert.deepEqual(eventNews(parts([beer(handed(5)), bikini()]), 'partHandedOver'), { headline: 'Ja tens: Birra', sub: 'Bikini, després' });
  const undone = parts([beer(), bikini()]);
  assert.deepEqual(undoneLines(undone, parts([beer(ready(3)), bikini()])), ['a']);
  assert.deepEqual(eventNews(undone, 'backToMaking', ['a']), { headline: 'De nou en preparació: Birra', sub: 'T’avisarem' }, 'only the line undone');
  assert.equal(eventNews(parts([beer(handed(5))], { status: 'handedOver' }), 'handedOver'), null, 'the ✓ says it');
  const whole = parts([beer(ready(3))]);
  const news = eventNews(whole, 'pickupReady');
  assert.ok(news);
  assert.equal(attentionLabel(whole, news, 0), 'Comanda 23. Llest: Birra. Passa a la barra i digues el 23. Toca per veure-la.');
  assert.equal(attentionLabel(whole, news, 1), 'Comanda 23. Llest: Birra. Passa a la barra i digues el 23. Hi ha un altre avís. Toca per veure-la.');
  assert.equal(attentionLabel(whole, news, 2), 'Comanda 23. Llest: Birra. Passa a la barra i digues el 23. Hi ha 2 avisos més. Toca per veure-la.');
});

test('the ring’s schedule: every 10 s for a minute (6 times), then every 30 s, none after 5 minutes', () => {
  const offsets = repeatOffsets();
  assert.deepEqual(offsets.slice(0, 7), [10_000, 20_000, 30_000, 40_000, 50_000, 60_000, 90_000]);
  assert.equal(offsets.at(-1), 300_000);
  assert.equal(offsets.length, 6 + 8);
  assert.equal(nextRepeatAt(1000, 1000), 11_000);
  assert.equal(nextRepeatAt(1000, 61_000), 91_000);
  assert.equal(nextRepeatAt(1000, 301_000), null);
});

type Mocked = { mock: { timers: { enable: (o: object) => void; tick: (ms: number) => void } } };

/** Fake time runs on in 100 ms steps (node's mock clock reads the tick's end inside its callbacks otherwise). */
function run(context: Mocked, ms: number): void {
  for (let left = ms; left > 0; left -= 100) context.mock.timers.tick(Math.min(100, left));
}

/** A ringer on fake timers, counting its beats. */
function ringerAt(context: Mocked, env: { hidden?: boolean; quiet?: { fromMs: number; toMs: number }[] } = {}) {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const beats: number[] = [];
  const state = { hidden: env.hidden ?? false, quiet: env.quiet ?? [], ringing: false };
  const ringer = new AlertRinger({
    beat: () => beats.push(Date.now()),
    quiet: () => state.quiet,
    hidden: () => state.hidden,
    ringing: (on) => (state.ringing = on),
  });
  return { ringer, beats, state };
}

const alertOf = (event: PillEvent, orderId = 'o'): PillAlert => ({ orderId, event, sinceMs: Date.now() });

test('it rings: right away (with the alert), 10 s × 6, then every 30 s, and stops after 5 minutes', (context) => {
  const { ringer, beats, state } = ringerAt(context);
  ringer.follow(alertOf('pickupReady'), true);
  assert.equal(state.ringing, true);
  run(context, 60_000);
  assert.deepEqual(beats, [10_000, 20_000, 30_000, 40_000, 50_000, 60_000]);
  run(context, 30_000);
  assert.equal(beats.at(-1), 90_000);
  run(context, 10 * 60_000);
  assert.equal(beats.length, 14);
  assert.equal(beats.at(-1), 300_000);
  assert.equal(state.ringing, false, 'after 5 minutes only the pill stays open');
  ringer.stop();
});

test('a repeat waits out the game’s quiet windows (a landing, your-song, the ribbon)', (context) => {
  const { ringer, beats, state } = ringerAt(context, { quiet: [] });
  ringer.follow(alertOf('pickupReady'), true);
  state.quiet = [{ fromMs: 9000, toMs: 12_500 }];
  run(context, 15_000);
  assert.deepEqual(beats, [12_500], 'not inside the landing’s window: right after it');
  run(context, 5000);
  assert.deepEqual(beats, [12_500, 20_000], 'the schedule goes on');
  ringer.stop();
});

test('never while the page is hidden; once more when it shows again', (context) => {
  const { ringer, beats, state } = ringerAt(context, { hidden: true });
  ringer.follow(alertOf('cancelled'), false);
  run(context, 45_000);
  assert.deepEqual(beats, [], 'hidden: nothing');
  state.hidden = false;
  ringer.visible();
  assert.deepEqual(beats, [45_000], 'the page shows: once more, at once');
  run(context, 5000);
  assert.deepEqual(beats, [45_000, 50_000], 'and its repeats go on');
  run(context, 10 * 60_000);
  const after = beats.length;
  ringer.visible();
  assert.equal(beats.length, after + 1, 'past 5 minutes, showing the page still plays it once');
  run(context, 60_000);
  assert.equal(beats.length, after + 1, 'and nothing after');
  ringer.stop();
});

// The ladder of effects (UX.md § 5.2; the user, 4 Dec: "joyful, and meaningful animations … not all state ganges require
// so much atention, but we can show an effect anyways (the effect should end automatically if user is not required to
// do an action)").
test('each event its own effect on the pill: confetti only for good news, the big burst for the two moments a player waits for; beams only while a pickup waits', () => {
  assert.deepEqual(
    PILL_EVENTS.filter((event) => PILL_EFFECT[event].burst === 'big'),
    ['pickupReady', 'handedOver'],
    'the big burst: all of it waiting at the bar, all of it theirs',
  );
  for (const event of ['backToMaking', 'cancelled', 'expired'] as const) {
    assert.deepEqual([PILL_EFFECT[event].burst, PILL_EFFECT[event].motion], [null, 'shake'], `${event}: bad news shakes, no confetti`);
  }
  assert.deepEqual(PILL_EVENTS.filter(beamsWhile), ['pickupReady', 'pickupPartReady'], 'the beams turn only while the player has to go to the bar');
  for (const event of PILL_EVENTS.filter(beamsWhile)) assert.equal(ALERT_KIND[event], 'attention', `${event}: the beams last until the player looks, as its alert does`);
  assert.equal(beamsWhile('cancelled'), false, 'the bar’s cancel asks for the player too, but it is bad news: no beams');
  assert.ok(PUFF_EVERY_MS >= 3000, 'a puff now and then, not a stream');
});

test('the pill plays each event once (its key counts), whatever opens', () => {
  const pill = new OrderPillState();
  pill.play('a', 'handedOver');
  pill.play('a', 'onItsWay');
  assert.deepEqual(pill.played, { key: 2, orderId: 'a', event: 'onItsWay' });
});

test('the pill: one at a time, the oldest first; looking stops the sound at once and folds it', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const beats: string[] = [];
  const pill = new OrderPillState({ beat: (alert) => beats.push(`${alert.orderId}@${String(Date.now())}`), quiet: () => [], hidden: () => false });
  const a = parts([beer(ready(3))], { id: 'a' });
  const b = parts([beer(ready(3))], { id: 'b', number: 24 });
  pill.raise(a, 'pickupReady');
  run(context, 5000);
  pill.raise(b, 'pickupPartReady');
  assert.equal(pill.alerted, 'a', 'the oldest first');
  assert.equal(pill.waiting, 1, 'the pill says one more waits');
  run(context, 5000);
  assert.deepEqual(beats, ['a@10000'], 'only the open one rings');
  assert.equal(pill.ringing, true);
  pill.acknowledge('a');
  assert.equal(pill.alerted, 'b');
  assert.deepEqual(beats, ['a@10000', 'b@10000'], 'the next one opens and rings at once');
  run(context, 10_000);
  assert.deepEqual(beats, ['a@10000', 'b@10000', 'b@20000']);
  pill.acknowledgeAll();
  assert.equal(pill.alerted, null, 'Comandes seen: every alert ends');
  assert.equal(pill.ringing, false);
  run(context, 10 * 60_000);
  assert.equal(beats.length, 3, 'nothing rings after');
  pill.raise(a, 'pickupReady');
  pill.raise(b, 'cancelled');
  pill.acknowledgeAll();
  assert.equal(beats.length, 3, 'all seen at once: the next in line never rings on its way out');
  pill.stop();
});

test('a pickup the bar brings, or makes a delivery: its alert ends by itself, the sound the moment the lines are taken', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  let beats = 0;
  const pill = new OrderPillState({ beat: () => (beats += 1), quiet: () => [], hidden: () => false });
  const waiting = parts([beer(ready(3))]);
  pill.raise(waiting, 'pickupReady');
  run(context, 20_000);
  assert.equal(beats, 2);
  assert.equal(pill.orderChanged(waiting), false, 'still at the bar: it keeps asking');

  const brought = parts([beer(taken(4))]);
  assert.equal(stillAsks('pickupReady', brought), false);
  assert.equal(pill.orderChanged(brought), true, 'a member took it to the player');
  assert.equal(pill.alerted, null);
  assert.equal(pill.ringing, false);
  assert.equal(infoAfterAttention(brought), 'onItsWay', 'the app says it as news («De camí»)');
  run(context, 5 * 60_000);
  assert.equal(beats, 2, 'not one beat more');

  // comandes's `order.handover_changed` (D497): the same order, now a delivery (read from the order, not from an event).
  pill.raise(waiting, 'pickupReady');
  const delivery = { ...waiting, handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' }, fromPickup: { memberId: 'mem_1', at: T(5) } } } as unknown as Order;
  assert.equal(pill.orderChanged(delivery), true, 'made a delivery: nothing waits at the bar for the player');
  assert.equal(infoAfterAttention(delivery), 'brought', 'the app says it in comandes’s words («Te la portem»)');
  assert.equal(pillEventOf(delivery, waiting), 'brought', 'the change itself is the event');
  pill.raise(waiting, 'pickupReady');
  assert.equal(pill.orderChanged(parts([beer(handed(5))], { status: 'handedOver' })), true, 'handed over');
  pill.raise(waiting, 'pickupReady');
  assert.equal(pill.orderChanged(parts([beer()])), true, 'a station undid «ready»');
  assert.equal(stillAsks('cancelled', parts([beer()], { status: 'cancelled' })), true, 'the bar’s cancel asks until seen');
  pill.stop();
});

test('looking at the bar drawer: an order’s page sees that order, Comandes every order, Menú none', () => {
  assert.deepEqual(seenInBar({ tab: 'orders', pages: [] }), { all: true });
  assert.deepEqual(seenInBar({ tab: 'orders', pages: [{ kind: 'order', orderId: 'o' }] }), { all: false, orderId: 'o' });
  assert.deepEqual(seenInBar({ tab: 'menu', pages: [] }), { all: false, orderId: null });
  assert.deepEqual(seenInBar({ tab: 'menu', pages: [{ kind: 'cart' }] }), { all: false, orderId: null });
});
