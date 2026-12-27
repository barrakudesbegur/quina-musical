// `npm run edition -- qr`'s check (qr.ts), on a table list written here: no network in tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkQrMap, readLiveTables } from './qr.ts';

const MAP = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../data/editions/2026.qr.json'), 'utf8')) as { codes: { code: string; kind: string; label: string | null; tableId?: string; backup?: boolean }[] };
/** The event's tables: every table card's but the backups'. */
const LIVE = MAP.codes.filter((entry) => entry.kind === 'table' && entry.backup !== true).map((entry) => ({ id: entry.tableId ?? '', label: entry.label ?? '' }));

test("the shipped map against the tables it was read from: every table code matches; menu, outside and spare codes are no tables", () => {
  assert.ok(MAP.codes.some((entry) => entry.kind === 'menu'), 'the price poster\'s code is in the map');
  assert.ok(MAP.codes.some((entry) => entry.kind === 'outside'), '«Exterior»\'s codes are in the map');
  assert.deepEqual(checkQrMap(MAP, LIVE), { errors: [], warnings: [], matched: 34, unplaced: 15 });
});

test('a table gone, renamed or never printed is said', () => {
  const live = LIVE.filter((table) => table.label !== 'A1').map((table) => (table.label === 'B3' ? { ...table, label: 'Taula B3' } : table));
  live.push({ id: 'zzzzz', label: 'H1' });
  const check = checkQrMap(MAP, live);
  assert.deepEqual(check.errors, ['a1: zaqts is no table of the event (labelled A1 in the map)', 'b3: s0gmy is Taula B3 in comandes, B3 in the map']);
  assert.deepEqual(check.warnings, ['H1 (zzzzz) has no printed QR']);
  assert.equal(check.matched, 32);
});

test('C5 is a placed table, so its absence from the live venue is an error', () => {
  const withoutC5 = LIVE.filter((table) => table.label !== 'C5');
  assert.deepEqual(checkQrMap(MAP, withoutC5).errors, ['c5: ktjck is no table of the event (labelled C5 in the map)']);
});

test('a backup card put on the map is checked like any other', () => {
  const g1 = MAP.codes.find((entry) => entry.label === 'G1')?.tableId ?? '';
  assert.deepEqual(checkQrMap(MAP, [...LIVE, { id: g1, label: 'G1' }]), { errors: [], warnings: [], matched: 35, unplaced: 14 });
  assert.deepEqual(checkQrMap(MAP, [...LIVE, { id: g1, label: 'G2' }]).errors, [`g1: ${g1} is G2 in comandes, G1 in the map`]);
});

test("comandes's answer is read for its tables, anything else is null", () => {
  assert.deepEqual(readLiveTables({ tables: [{ id: 'zaqts', label: 'A1', areaId: 'are_1' }], areas: [], version: 3, map: null }), [{ id: 'zaqts', label: 'A1' }]);
  assert.equal(readLiveTables({ error: 'nope' }), null);
  assert.equal(readLiveTables({ tables: [{ id: 1 }] }), null);
  assert.deepEqual(checkQrMap({}, LIVE).errors, ['the map has no `codes` list']);
});
