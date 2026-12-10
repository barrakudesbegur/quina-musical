// Which printed QR opened the app (U303; apps/player/logic/qr-opened.ts): only the map's codes count, and the report says
// the code and what it opens with counts and kinds about the phone, never anything personal. CloudFeed sends it once
// (feed.test.ts); the ordering e2e (q-printed-qr.spec.ts) opens a printed QR's link against the local cloud and finds
// its one row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPhoneMessage, type PhoneReport } from '@quina/protocol';
import { parseRoute } from '../../../../player/logic/router.ts';
import { printedQrOf, qrOpenedReport, type QrOpenAfter, type QrOpenBefore } from '../../../../player/logic/qr-opened.ts';

const opts = { edition: '26', base: '/' };
const route = (path: string) => parseRoute({ pathname: path, search: '', hash: '' }, opts);
const nothingBefore: QrOpenBefore = { savedData: 'fresh', cards: 0, destination: null };
const browserTab: QrOpenAfter = { standalone: false, installed: false, ordering: false };

test("only the map's printed codes are reported: a table's, the menu's, «Exterior»'s, a spare's; never a card, comandes's id or an unknown part", () => {
  assert.deepEqual(printedQrOf(route('/26/t/a1')), { edition: '26', qr: { code: 'a1', kind: 'table', label: 'A1', tableId: 'zaqts' } });
  assert.deepEqual(printedQrOf(route('/26/t/B3')), { edition: '26', qr: { code: 'b3', kind: 'table', label: 'B3', tableId: 's0gmy' } }, 'typed in capitals');
  assert.equal(printedQrOf(route('/26/t/preus-barra'))?.qr.kind, 'menu');
  assert.equal(printedQrOf(route('/26/t/fora-2'))?.qr.kind, 'outside');
  assert.equal(printedQrOf(route('/26/t/extra-4'))?.qr.kind, 'spare');
  assert.equal(printedQrOf(route('/26/t/zaqts')), null, "A1 by comandes's id: no QR of the Quina's printing");
  assert.equal(printedQrOf(route('/26/t/bar-1')), null, 'not a code');
  assert.equal(printedQrOf(route('/26/123')), null, "a card's QR");
  assert.equal(printedQrOf(route('/26/')), null);
  assert.equal(printedQrOf(route('/25/t/a1')), null, "last year's");
});

test('the report: the code, its kind, label and table, and counts and kinds about the phone; the cloud takes it', () => {
  const a1 = printedQrOf(route('/26/t/a1'));
  assert.ok(a1);
  const report = qrOpenedReport(a1, nothingBefore, browserTab);
  assert.deepEqual(report, {
    v: 1,
    type: 'phone.qrOpened',
    edition: '26',
    code: 'a1',
    qrKind: 'table',
    label: 'A1',
    tableId: 'zaqts',
    savedData: 'fresh',
    cards: 0,
    destination: null,
    sameTable: null,
    standalone: false,
    installed: false,
    ordering: false,
  } satisfies PhoneReport);
  assert.ok(checkPhoneMessage({ ...report, agoMs: 0 }).ok);
  const spare = printedQrOf(route('/26/t/extra-1'));
  assert.ok(spare);
  assert.deepEqual(qrOpenedReport(spare, nothingBefore, browserTab), { ...report, code: 'extra-1', qrKind: 'spare', label: null, tableId: null });
});

test('before: a second scan of the same table, a move, a typed place (never its words)', () => {
  const a1 = printedQrOf(route('/26/t/a1'));
  const menu = printedQrOf(route('/26/t/preus-barra'));
  assert.ok(a1 && menu);
  const at = (destination: QrOpenBefore['destination']) => ({ savedData: 'kept' as const, cards: 2, destination });
  assert.equal(qrOpenedReport(a1, at({ kind: 'table', tableId: 'zaqts' }), browserTab).sameTable, true);
  assert.equal(qrOpenedReport(a1, at({ kind: 'table', tableId: 's0gmy' }), browserTab).sameTable, false);
  assert.equal(qrOpenedReport(menu, at({ kind: 'table', tableId: 'zaqts' }), browserTab).sameTable, null, 'the menu is no table');
  const place = qrOpenedReport(a1, at({ kind: 'place', place: 'Al costat de la porta' }), { standalone: true, installed: true, ordering: true });
  assert.equal(place.destination, 'place');
  assert.equal(place.sameTable, null);
  assert.doesNotMatch(JSON.stringify(place), /porta/u);
  assert.deepEqual([place.cards, place.savedData, place.standalone, place.installed, place.ordering], [2, 'kept', true, true, true]);
});
