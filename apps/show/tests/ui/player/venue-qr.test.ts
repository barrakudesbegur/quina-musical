// The venue's printed QRs (data/editions/2026.qr.json, logic/venue-qr.ts; the user, 9 Dec): the shipped map is whole
// and well formed, every code reads as the router needs it, and no code can be mistaken for comandes's table id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isTableId } from '../../../../../packages/comandes/schemas.ts';
import { PLAYER_CONFIG } from '../../../../player/config.ts';
import { TABLE_SEGMENT } from '../../../../player/logic/router.ts';
import { isPlayerPage } from '../../../../player/sw/routing.ts';
import { VENUE_QR_MAP, readVenueQrMap, venueQr } from '../../../../player/logic/venue-qr.ts';
import { tableArrival } from '../../../../player/ordering/logic/table.ts';
import { parseRoute } from '../../../../player/logic/router.ts';
import { TABLES } from './ordering/fixtures.ts';

const FILE = path.resolve(import.meta.dirname, '../../../../../data/editions/2026.qr.json');
const raw = JSON.parse(fs.readFileSync(FILE, 'utf8')) as { edition: string; link: string; codes: { code: string; kind: string; label: string | null; tableId?: string; backup?: boolean }[] };

test("the map is this year's edition, and its link is the router's table link", () => {
  assert.equal(raw.edition, PLAYER_CONFIG.edition, "a new edition needs its own map: change the import in logic/venue-qr.ts");
  assert.equal(VENUE_QR_MAP.edition, PLAYER_CONFIG.edition);
  assert.equal(raw.link, `https://quina.barrakudesbegur.org/${raw.edition}/${TABLE_SEGMENT}/{code}`);
});

test('every entry of the shipped file is read, once', () => {
  assert.equal(VENUE_QR_MAP.codes.size, raw.codes.length, 'an entry the app can\'t read, or a code twice');
  assert.deepEqual(
    raw.codes.map((entry) => entry.code).sort(),
    [...VENUE_QR_MAP.codes.keys()].sort(),
  );
  const kinds = raw.codes.reduce<Record<string, number>>((count, entry) => ({ ...count, [entry.kind]: (count[entry.kind] ?? 0) + 1 }), {});
  assert.equal(raw.codes.length, 61);
  assert.deepEqual(kinds, { table: 49, outside: 3, spare: 8, menu: 1 }, 'A1–G7, three «Exterior», eight spares and the price poster\'s');
});

test('the tables on the venue map (27 Dec): A to F, numbered from the bar, uneven; the other table cards are backups', () => {
  const placed = raw.codes.filter((entry) => entry.kind === 'table' && entry.backup !== true).map((entry) => entry.label ?? '');
  const rows = Object.entries(Object.groupBy(placed, (label) => label.charAt(0))).map(([column, labels]) => [column, labels?.map((label) => label.slice(1)).join('')]);
  assert.deepEqual(rows, [['A', '12345'], ['B', '12345'], ['C', '12345'], ['D', '123456'], ['E', '123456'], ['F', '1234567']]);
  assert.deepEqual(venueQr('26', 'f7'), { code: 'f7', kind: 'table', label: 'F7', tableId: 'h63z2' });
  assert.deepEqual(venueQr('26', 'c5'), { code: 'c5', kind: 'table', label: 'C5', tableId: 'ktjck' }, "a new id: comandes never takes back a removed table's");
});

test("no code has the shape of comandes's table id, so a code never hides a table link (nor one a code)", () => {
  for (const code of VENUE_QR_MAP.codes.keys()) assert.equal(isTableId(code), false, code);
});

test('every code is lowercase, short enough and URL-safe, so the printed link opens the app online and offline', () => {
  for (const code of VENUE_QR_MAP.codes.keys()) {
    assert.match(code, /^[a-z0-9-]{1,32}$/u, code);
    assert.equal(isPlayerPage(`/${raw.edition}/${TABLE_SEGMENT}/${code}`), true, `${code}: the service worker serves it as the app`);
  }
});

test("every table code names a comandes id of the right shape, and tables' ids and labels are each used once", () => {
  const tables = [...VENUE_QR_MAP.codes.values()].filter((entry) => entry.kind === 'table');
  for (const entry of tables) {
    assert.equal(isTableId(entry.tableId), true, `${entry.code}: ${entry.tableId}`);
    assert.equal(entry.label.toLowerCase(), entry.code, `${entry.code}: the code is its label in lowercase`);
  }
  assert.equal(new Set(tables.map((entry) => entry.tableId)).size, tables.length, 'two codes for one table');
  assert.deepEqual(venueQr('26', 'a1'), { code: 'a1', kind: 'table', label: 'A1', tableId: 'zaqts' });
  assert.deepEqual(venueQr('26', 'e5'), { code: 'e5', kind: 'table', label: 'E5', tableId: '7j48g' });
});

test("a lookup: the edition's codes only, any case; an unknown code is null", () => {
  assert.deepEqual(venueQr('26', 'FORA-2'), { code: 'fora-2', kind: 'outside', label: 'Exterior' });
  assert.deepEqual(venueQr('26', 'extra-8'), { code: 'extra-8', kind: 'spare', label: null });
  assert.equal(venueQr('26', 'bar-1'), null, 'the bar\'s QRs were never printed: replaced by «Exterior» (10 Dec)');
  assert.deepEqual(venueQr('26', 'extra-3'), { code: 'extra-3', kind: 'spare', label: null });
  assert.deepEqual(venueQr('26', 'preus-barra'), { code: 'preus-barra', kind: 'menu', label: null }, "the bar's price poster");
  assert.equal(venueQr('25', 'a1'), null);
  assert.equal(venueQr('26', 'zaqts'), null, "comandes's id isn't a code");
  assert.equal(venueQr('26', 'fora-9'), null);
});

test("a table's code arrives as a table link with its id does (ordering's tableArrival); the code itself never would", () => {
  const route = parseRoute({ pathname: '/26/t/b3', search: '', hash: '' }, { edition: '26', base: '/' });
  assert.deepEqual(route, { kind: 'table', edition: '26', tableId: 's0gmy', code: 'b3' });
  const tableId = route.kind === 'table' ? route.tableId : '';
  const [first] = TABLES.tables;
  assert.ok(first);
  const tables = { ...TABLES, tables: [...TABLES.tables, { ...first, id: 's0gmy', label: 'B3' }] };
  assert.deepEqual(tableArrival(tableId, tables, true), { kind: 'saved', tableId: 's0gmy', label: 'B3' });
  assert.deepEqual(tableArrival(tableId, null, false), { kind: 'savedForLater', tableId: 's0gmy' }, 'ordering off: saved for later («Taula desada»)');
  assert.deepEqual(tableArrival(tableId, TABLES, true), { kind: 'unknown' }, 'not the event\'s: «No trobem aquesta taula», as for its id');
  assert.deepEqual(tableArrival('b3', null, false), { kind: 'unknown' }, 'the code as an id: why the router looks it up first');
});

test('an entry the app cannot read is left out, never an error', () => {
  const map = readVenueQrMap({
    edition: '26',
    codes: [
      { code: 'a1', kind: 'table', label: 'A1', tableId: 'zaqts' },
      { code: 'a2', kind: 'table', label: 'A2' },
      { code: 'x', kind: 'stage' },
      { code: 'bar-1', kind: 'bar', label: 'Barra' },
      { kind: 'outside' },
      'fora-1',
      { code: 'A1', kind: 'outside', label: null },
    ],
  });
  assert.deepEqual([...map.codes.keys()], ['a1'], 'no tableId, unknown kinds (the bar\'s, gone 10 Dec), no code, not an entry, a code twice');
  assert.deepEqual(readVenueQrMap(null), { edition: '', codes: new Map() });
  assert.equal(venueQr('26', 'a1', readVenueQrMap(null)), null);
});
