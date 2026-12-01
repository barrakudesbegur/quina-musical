// The table map's logic (apps/player/ordering/logic/venue-map.ts, table.ts, place-saver.ts, persist.ts; and
// apps/player/logic/storage.ts and card-cookie.ts for where the player is): comandes's venue map as the plan MapPicker
// draws (labels, names, landmark icons, bands and points), the saved destination (a table, a typed place, or none) and
// how older data reads, a saved table dropped from a new map, «Un altre lloc» saving as it's typed, and the checkout's
// handover from before the map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Tables } from '../../../../../../packages/comandes/index.ts';
import { readOrderingData } from '../../../../../player/ordering/logic/persist.ts';
import { PlaceSaver, PLACE_SAVE_MS, type SaverTimer } from '../../../../../player/ordering/logic/place-saver.ts';
import { keptDestination, sameDestination, tablesStale, usableDestination } from '../../../../../player/ordering/logic/table.ts';
import { LANDMARK_LINE_ICONS, venuePlan } from '../../../../../player/ordering/logic/venue-map.ts';
import { cardCookieValue, readCardCookie, readCookiePlace, readCookieTable } from '../../../../../player/logic/card-cookie.ts';
import { PLACE_MAX, PlayerStorage, cleanPlace, destinationOf, emptyData, readData, setDestination } from '../../../../../player/logic/storage.ts';
import { FakeCookies, MemoryStore, TABLES } from './fixtures.ts';

/** Two touching tables, a round one alone, the three bands, a point, an area; and one table the map has that the list hasn't. */
const MAPPED: Tables = {
  tables: [
    { id: 'k7m2q', label: 'B3' },
    { id: '3hx9d', label: 'B4' },
    { id: 'p4w8n', label: 'Taula dels avis' },
  ],
  areas: [{ id: 'are_carpa', label: 'Carpa' }],
  version: 7,
  map: {
    width: 360,
    height: 388,
    tables: [
      { id: 'k7m2q', shape: 'rect', x: 110, y: 194, width: 56, height: 52, rotation: 0 },
      { id: '3hx9d', shape: 'rect', x: 110, y: 246, width: 56, height: 52, rotation: 0 },
      { id: 'p4w8n', shape: 'round', x: 300, y: 200, width: 60, height: 60, rotation: 0 },
      { id: 'zzzzz', shape: 'rect', x: 20, y: 20, width: 10, height: 10, rotation: 0 },
    ],
    landmarks: [
      { id: 'lmk_premis', label: 'Premis', icon: 'premis', x: 92, y: 28, width: 168, height: 40 },
      { id: 'lmk_escenari', label: 'Escenari', icon: 'stage', x: 268, y: 28, width: 168, height: 40 },
      { id: 'lmk_barra', label: 'Barra', icon: 'Barra', x: 180, y: 360, width: 344, height: 40 },
      { id: 'lmk_wc', label: 'Lavabos', icon: 'wc', x: 340, y: 340 },
      { id: 'lmk_half', label: 'Mig', x: 10, y: 10, width: 20 },
    ],
    areas: [{ id: 'are_carpa', label: 'Carpa', x: 60, y: 150, width: 120, height: 160 }],
  },
};

test("the plan: comandes's map with the list's labels, names for screen readers, the landmarks' icons", () => {
  const plan = venuePlan(MAPPED);
  assert.ok(plan !== null);
  assert.deepEqual([plan.width, plan.height], [360, 388]);
  assert.deepEqual(
    plan.pieces.map((piece) => [piece.id, piece.label, piece.name, piece.shape]),
    [
      ['k7m2q', 'B3', 'Taula B3', 'rect'],
      ['3hx9d', 'B4', 'Taula B4', 'rect'],
      ['p4w8n', 'Taula dels avis', 'Taula dels avis', 'round'],
    ],
    'the list names the tables; a map table the list hasn’t is no table to pick; «Taula …» is never doubled',
  );
  assert.deepEqual(
    plan.marks.map((mark) => [mark.label, mark.icon, mark.width, mark.height]),
    [
      ['Premis', 'gift', 168, 40],
      ['Escenari', 'music', 168, 40],
      ['Barra', 'glass', 344, 40],
      ['Lavabos', 'map-pin', null, null],
      ['Mig', 'map-pin', null, null],
    ],
    'prizes (and the Catalan «premis») the gift, the stage the music notes, the bar the glass, anything else the pin; a band needs both sizes',
  );
  assert.deepEqual(plan.areas, [{ id: 'are_carpa', label: 'Carpa', x: 60, y: 150, width: 120, height: 160 }]);
  assert.deepEqual(LANDMARK_LINE_ICONS, { stage: 'music', prizes: 'gift', bar: 'glass', entrance: 'map-pin', wc: 'map-pin', pin: 'map-pin' });
});

test('the empty state: a map with no table on it, or a list that names none of the map’s tables', () => {
  assert.notEqual(venuePlan(TABLES), null, 'the shared fixture’s map has its four tables');
  assert.equal(venuePlan({ ...MAPPED, map: { width: 360, height: 388, tables: [], landmarks: [], areas: [] } }), null);
  assert.equal(venuePlan({ ...MAPPED, tables: [] }), null, 'the list names none of the map’s tables');
});

test('where the player is: a table, a typed place, or none, kept with the player’s data and its cookie copy', () => {
  // Older data held only a table id: it reads as the player's table.
  const old = JSON.stringify({ ...emptyData('26'), place: undefined, table: 'k7m2q' });
  const before = readData(old, '26').data;
  assert.deepEqual([before.table, before.place], ['k7m2q', null]);
  assert.deepEqual(destinationOf(before), { kind: 'table', tableId: 'k7m2q' });
  // A place: cleaned, at most 40 characters; a table and a place never both.
  const placed = setDestination(before, { kind: 'place', place: '  al   costat de  la porta ' });
  assert.deepEqual([placed.table, placed.place], [null, 'al costat de la porta']);
  assert.deepEqual(destinationOf(placed), { kind: 'place', place: 'al costat de la porta' });
  assert.equal(setDestination(placed, { kind: 'place', place: 'x'.repeat(60) }).place?.length, PLACE_MAX);
  assert.equal(cleanPlace('   '), '');
  assert.deepEqual(destinationOf(setDestination(placed, { kind: 'place', place: '   ' })), null, 'no words: none');
  const none = setDestination(placed, null);
  assert.deepEqual([none.table, none.place], [null, null]);
  assert.equal(destinationOf(none), null);
  assert.equal(setDestination(none, null), none, 'unchanged');
  // Stored data with both (an edited storage): the table wins; an unusable table falls back to the place.
  assert.deepEqual(destinationOf(readData(JSON.stringify({ ...emptyData('26'), table: 'k7m2q', place: 'porta' }), '26').data), { kind: 'table', tableId: 'k7m2q' });
  assert.deepEqual(destinationOf(readData(JSON.stringify({ ...emptyData('26'), table: '<b>', place: 'porta' }), '26').data), { kind: 'place', place: 'porta' });
  // The cookie copy: a place too, URI-encoded; the cards read as before.
  const value = cardCookieValue('26', [{ id: 123, color: 3, name: 'Àvia' }], null, 'vora la porta. ~ sí');
  assert.equal(value, '1~26~p.vora%20la%20porta%2E%20%7E%20s%C3%AD~123.3.%C3%80via');
  const cookies = `quina_cards=${value}`;
  assert.equal(readCookiePlace(cookies, '26'), 'vora la porta. ~ sí');
  assert.equal(readCookieTable(cookies, '26'), null);
  assert.deepEqual(readCardCookie(cookies, '26'), [{ id: 123, color: 3, name: 'Àvia' }], 'the place part is no card');
  // A Home Screen app: empty localStorage, the cookie's copy, a place with no cards.
  const jar = new FakeCookies();
  new PlayerStorage(new MemoryStore(), 'quina.player.v1', jar).save(setDestination(emptyData('26'), { kind: 'place', place: 'vora la porta' }));
  const restored = new PlayerStorage(new MemoryStore(), 'quina.player.v1', jar).load('26');
  assert.equal(restored.outcome, 'restored');
  assert.deepEqual(destinationOf(restored.data), { kind: 'place', place: 'vora la porta' });
});

test('a saved destination as ordering uses it; a saved table that’s gone from a new map becomes none', () => {
  assert.deepEqual(usableDestination({ kind: 'table', tableId: 'k7m2q' }), { kind: 'table', tableId: 'k7m2q' });
  assert.equal(usableDestination({ kind: 'table', tableId: 'NOT-A-TABLE' }), null);
  assert.deepEqual(usableDestination({ kind: 'place', place: ' porta ' }), { kind: 'place', place: 'porta' });
  assert.equal(usableDestination({ kind: 'place', place: ' ' }), null);
  assert.equal(sameDestination({ kind: 'table', tableId: 'k7m2q' }, { kind: 'table', tableId: 'k7m2q' }), true);
  assert.equal(sameDestination({ kind: 'table', tableId: 'k7m2q' }, { kind: 'place', place: 'k7m2q' }), false);
  assert.equal(sameDestination(null, null), true);
  const b3 = { kind: 'table' as const, tableId: 'k7m2q' };
  assert.deepEqual(keptDestination(b3, MAPPED), b3, 'still there');
  assert.equal(keptDestination({ kind: 'table', tableId: 'm9t3r' }, MAPPED), null, 'gone from the new map');
  assert.deepEqual(keptDestination(b3, { ...MAPPED, tables: [] }), b3, 'a map with no tables yet drops nothing');
  assert.deepEqual(keptDestination({ kind: 'place', place: 'porta' }, MAPPED), { kind: 'place', place: 'porta' }, 'a place is never dropped');
  assert.equal(keptDestination(null, MAPPED), null);
  assert.equal(tablesStale(MAPPED, 8), true, 'the snapshot says the map is newer');
  assert.equal(tablesStale(MAPPED, 7), false);
  assert.equal(tablesStale(null, 8), false, 'nothing read yet: the first reading comes anyway');
  assert.equal(tablesStale(MAPPED, null), false, 'a comandes that doesn’t say');
});

/** Timers the test runs by hand. */
function fakeTimers() {
  let now = 0;
  const due = new Map<number, { at: number; run: () => void }>();
  let next = 1;
  const timer: SaverTimer = (run, ms) => {
    const handle = next++;
    due.set(handle, { at: now + ms, run });
    return () => {
      due.delete(handle);
    };
  };
  const advance = (ms: number): void => {
    now += ms;
    for (const [handle, timer] of [...due]) {
      if (timer.at > now) continue;
      due.delete(handle);
      timer.run();
    }
  };
  return { timer, advance, pending: () => due.size };
}

test('«Un altre lloc» saves as it’s typed: 300 ms after the last key, at once on leaving the field; a table picked cancels it', () => {
  const clock = fakeTimers();
  const saved: string[] = [];
  const saver = new PlaceSaver((text) => saved.push(text), clock.timer);
  assert.equal(PLACE_SAVE_MS, 300);
  saver.typed('v');
  clock.advance(200);
  saver.typed('vo');
  clock.advance(200);
  saver.typed('vora');
  assert.deepEqual(saved, [], 'not while the keys keep coming');
  assert.equal(saver.pending, true);
  clock.advance(299);
  assert.deepEqual(saved, []);
  clock.advance(1);
  assert.deepEqual(saved, ['vora'], '300 ms after the last key, once');
  assert.equal(saver.pending, false);
  // Leaving the field (blur, Done, the drawer leaving) saves what's waiting at once, and only that once.
  saver.typed('vora la porta');
  saver.flush();
  assert.deepEqual(saved, ['vora', 'vora la porta']);
  clock.advance(1000);
  assert.deepEqual(saved, ['vora', 'vora la porta'], 'its timer was cleared');
  saver.flush();
  assert.equal(saved.length, 2, 'a blur with nothing typed saves nothing');
  // Emptied: the empty field is saved (nothing chosen from it).
  saver.typed('');
  clock.advance(300);
  assert.deepEqual(saved.at(-1), '');
  // A table picked meanwhile: what was waiting is forgotten.
  saver.typed('porta');
  saver.cancel();
  clock.advance(1000);
  saver.flush();
  assert.equal(saved.length, 3);
  assert.equal(clock.pending(), 0);
});

test('the checkout from before the map: a table or a place handover reads as «Te la portem»; the place moved to the player’s data', () => {
  const kept = (handover: string) => readOrderingData(JSON.stringify({ v: 1, checkout: { handover, place: 'porta', name: 'Laia', payment: 'atHandover' }, events: {} })).checkout;
  assert.deepEqual(kept('table'), { handover: 'delivery', name: 'Laia', payment: 'atHandover' });
  assert.deepEqual(kept('place'), { handover: 'delivery', name: 'Laia', payment: 'atHandover' });
  assert.deepEqual(kept('pickup'), { handover: 'pickup', name: 'Laia', payment: 'atHandover' });
  assert.deepEqual(readOrderingData(null).checkout, { handover: 'delivery', name: '', payment: 'payNow' }, 'Q4: «Te la portem» first');
});
