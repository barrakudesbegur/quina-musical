// The drum's motion as the stage knows it: timestamps only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breathPeriodMs, motionAt, motionView, pruneSpinNote, spinPending, turningAt, type SpinNote } from '../../../../stage/model/motion.ts';

const spinNote: SpinNote = { id: 'tr-1', spinStartAtMs: 1000, landAtMs: 8000, autoReleaseAtMs: null };
const transition = { id: 'tr-1', recipe: 'R7' as const, phase: 'late' as const, to: 74, landAtMs: 8000 };

test('a Spin runs from its start to its landing', () => {
  const m = motionView({ transition, suspense: null }, spinNote);
  assert.deepEqual(m, { kind: 'spin', startAtMs: 1000, landAtMs: 8000, sinceMs: null, autoReleaseAtMs: null });
  assert.ok(!('to' in (m ?? {})));
  assert.equal(motionAt(m, 999), 'idle');
  assert.equal(motionAt(m, 1000), 'spin');
  assert.equal(motionAt(m, 7999), 'spin');
  assert.equal(motionAt(m, 8000), 'idle');
});

test('a late join (snapshot only) is already spinning', () => {
  const m = motionView({ transition, suspense: null }, null);
  assert.equal(m?.startAtMs, null);
  assert.equal(motionAt(m, 0), 'spin');
});

test('a Suspense is open until released', () => {
  const suspense = { id: 'tr-2', sinceMs: 1000, autoReleaseAtMs: 31000 };
  const m = motionView({ transition: null, suspense }, null);
  assert.equal(motionAt(m, 20000), 'suspense');
  assert.equal(breathPeriodMs(m, 1000, { slowMs: 1600, fastMs: 800 }), 1600);
  assert.equal(breathPeriodMs(m, 16000, { slowMs: 1600, fastMs: 800 }), 1200);
  assert.equal(breathPeriodMs(m, 99999, { slowMs: 1600, fastMs: 800 }), 800);
});

test('the event before its snapshot is enough', () => {
  const m = motionView({ transition: null, suspense: null }, { id: 's', spinStartAtMs: 500, landAtMs: null, autoReleaseAtMs: 30500 });
  assert.equal(m?.kind, 'suspense');
  assert.equal(motionAt(m, 600), 'suspense');
});

test('the note lives only while its transition runs', () => {
  assert.equal(pruneSpinNote(spinNote, { transition, suspense: null }), spinNote);
  assert.equal(pruneSpinNote(spinNote, { transition: null, suspense: null }), null);
  assert.equal(pruneSpinNote(spinNote, { transition: { ...transition, id: 'tr-9' }, suspense: null }), null);
});

test('a Spin turned into a Suspense (D177, `fromSpin`): same id, no cancel first; the drum never lands at the old time', () => {
  // The Spin's note (lands at 8000) is replaced by suspense.started's, under the same id and with no landing.
  const turned: SpinNote = { id: 'tr-1', spinStartAtMs: 4000, landAtMs: null, autoReleaseAtMs: 34000 };
  const suspense = { id: 'tr-1', sinceMs: 4000, autoReleaseAtMs: 34000 };
  // The event before its snapshot, and the snapshot that still shows the Spin's id as a Suspense.
  for (const state of [{ transition: null, suspense: null }, { transition: null, suspense }]) {
    const m = motionView(state, turned);
    assert.equal(m?.kind, 'suspense');
    assert.equal(motionAt(m, 9000), 'suspense', 'still open past the Spin’s landing time');
  }
  assert.equal(pruneSpinNote(turned, { transition: null, suspense }), turned, 'the note outlives the snapshot, as the same run');
});

test("the title's drum turns from the Spin's start until its own landing shows or the snapshot drops it (F3)", () => {
  const m = motionView({ transition, suspense: null }, spinNote);
  assert.equal(turningAt(m, 900, 500), false, 'before its start');
  assert.equal(turningAt(m, 1000, 500), true, 'from its start');
  assert.equal(turningAt(m, 8200, 500), true, 'past its landing time while its landing has not come in');
  assert.equal(motionAt(m, 8200), 'idle', "(the drum's own motion has landed)");
  assert.equal(turningAt(m, 8200, 8000), false, 'its landing on screen ends it, before the snapshot drops it');
  assert.equal(turningAt(motionView({ transition: null, suspense: null }, null), 8200, 500), false, 'landed or cancelled: no motion');
  const joined = motionView({ transition, suspense: null }, null);
  assert.equal(turningAt(joined, 500, 400), true, 'a late join is already turning…');
  assert.equal(turningAt(joined, 8100, 8000), false, '… until the landing at its landing time shows');
  assert.equal(turningAt(joined, 8100, 7999.99), false, 'a landing stamped a hair before its landing time is still its own');
  const suspense = motionView({ transition: null, suspense: { id: 'tr-1', sinceMs: 2000, autoReleaseAtMs: 60_000 } }, null);
  assert.equal(turningAt(suspense, 2500, 500), true, 'a Suspense turns too');
});

test('a Spin is pending from its announcement until its start', () => {
  const m = motionView({ transition, suspense: null }, spinNote);
  assert.equal(spinPending(m, 900), true);
  assert.equal(spinPending(m, 1000), false);
  assert.equal(spinPending(motionView({ transition, suspense: null }, null), 500), false, 'a late join: no start known, already turning');
  assert.equal(spinPending(null, 500), false);
});
