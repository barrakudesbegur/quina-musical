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
  assert.deepEqual(activityCommandFields({ cmd: 'addPreset', name: 'Sala gran', lagMs: 40 }, new Set()), { name: 'Sala gran', lagMs: 40 }, 'a caller with no private fields keeps them');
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

test("the recorder's failure never stops a command, an effect or a boot", async () => {
  const { recordCommand, recordSafely } = await import('../engine/src/runtime/activity-guard.ts');
  const boom = (): never => {
    throw new Error('recorder bug');
  };
  const errors: unknown[] = [];
  const onError = (e: unknown) => errors.push(e);
  let runs = 0;
  const handle = () => void runs++;

  recordCommand(() => boom(), handle, onError); // fails before running the command
  recordCommand((run) => (run(), boom()), handle, onError); // fails after
  recordCommand((run) => (run(), run()), handle, onError); // runs it twice
  recordCommand(() => {}, handle, onError); // never runs it
  recordCommand((run) => run(), handle, onError);
  assert.equal(runs, 5, 'each command ran exactly once');
  assert.equal(errors.length, 2);

  const engineError = new Error('engine bug');
  assert.throws(() => recordCommand((run) => run(), () => { throw engineError; }, onError), (e) => e === engineError, "the command's own error still reaches the caller");
  assert.throws(() => recordCommand((run) => { try { run(); } finally { boom(); } }, () => { throw engineError; }, onError), (e) => e === engineError);
  assert.equal(errors.length, 2, "an engine error is never told as the recorder's");

  let done = false;
  recordSafely(() => boom(), onError);
  recordSafely(() => void (done = true), onError);
  assert.equal(done, true);
  assert.equal(errors.length, 3);
});
