// The activity log's shared parts (tools/activity/README.md): the row check, the reqId's via, the private fields,
// and the laptop's writer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ACTIVITY_ROW_MAX_BYTES, activityCommandFields, checkActivityRow, checkCommand, newReqId, reqIdVia } from '@quina/protocol';
import { ActivityLog } from '../night/activity-log.ts';

const row = { v: 1, src: 'engine', sessionId: 'abc_12-x', seq: 1, atMs: 1_796_600_000_000, monoMs: 12.5, kind: 'song.landed' };

test('a row passes with unknown kinds and fields; a broken envelope does not', () => {
  assert.equal(checkActivityRow(row).ok, true);
  assert.equal(checkActivityRow({ ...row, kind: 'something.new', extra: { deep: [1, 2] } }).ok, true);
  for (const bad of [null, [], { ...row, v: 2 }, { ...row, src: 'phone' }, { ...row, sessionId: 'a b' }, { ...row, seq: 0 }, { ...row, seq: 1.5 }, { ...row, atMs: -1 }, { ...row, monoMs: Number.NaN }, { ...row, kind: 'Song' }, { ...row, kind: 'song' }]) {
    assert.equal(checkActivityRow(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(checkActivityRow({ ...row, blob: 'x'.repeat(ACTIVITY_ROW_MAX_BYTES) }).ok, false);
});

test("a reqId carries how the command was given, and every check still takes it", () => {
  for (const via of ['tap', 'key', 'wii', 'mediaKey', 'app'] as const) {
    const reqId = newReqId('Comandament', via);
    assert.equal(reqIdVia(reqId), via);
    assert.equal(reqId.split('-')[0], 'Comandament', 'the label before the first dash is untouched');
    assert.equal(checkCommand({ v: 1, type: 'cmd', cmd: 'next', reqId }).ok, true);
  }
  assert.equal(reqIdVia(newReqId('tablet')), null);
  assert.equal(reqIdVia('tap'), null);
  assert.equal(reqIdVia(null), null);
  assert.equal(reqIdVia('r-x-1-wii2'), null);
});

test("a command's fields keep no names", () => {
  assert.deepEqual(activityCommandFields({ v: 1, type: 'cmd', cmd: 'noteWinner', reqId: 'r-1-1', from: 'tablet-x', claimId: 'cl-3', name: 'Julia', notes: '' }), { claimId: 'cl-3', name: '(kept out)', notes: '' });
});

test('the writer numbers its rows, never throws, and comes back after a failure', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-'));
  const lines: string[] = [];
  let t = 1000;
  const log = new ActivityLog({ home, src: 'engine', now: () => 1_796_600_000_000 + t, mono: () => (t += 10), sessionId: 's1', log: (l) => lines.push(l) });
  assert.equal(log.write({ kind: 'engine.started', version: 'x' }), 1);
  assert.equal(log.write({ kind: 'song.landed', songId: 3 }), 2);
  assert.equal(log.write({ kind: 'big.row', blob: 'x'.repeat(ACTIVITY_ROW_MAX_BYTES) }), null);
  const rows = fs.readFileSync(log.file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => [r.seq, r.kind, r.src, r.sessionId]), [[1, 'engine.started', 'engine', 's1'], [2, 'song.landed', 'engine', 's1']]);
  assert.ok(rows.every((r) => checkActivityRow(r).ok));
  assert.match(path.basename(log.file), /^engine-\d{8}T\d{6}Z-s1\.ndjson$/);

  fs.rmSync(path.dirname(log.file), { recursive: true });
  fs.writeFileSync(path.dirname(log.file), 'a file where the folder was');
  assert.equal(log.write({ kind: 'song.landed' }), null);
  assert.equal(log.write({ kind: 'song.landed' }), null);
  assert.equal(lines.filter((l) => l.includes("can't write")).length, 1, 'a failure is told once');
  fs.rmSync(path.dirname(log.file));
  fs.mkdirSync(path.dirname(log.file));
  assert.equal(log.write({ kind: 'song.landed' }), 3, 'no gap: the lost rows took no seq');
  fs.rmSync(home, { recursive: true });
});
