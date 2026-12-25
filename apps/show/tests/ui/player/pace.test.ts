// The phone steps down to «Poques» by itself when it can't keep up (apps/player/logic/pace.ts), with made-up frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_AUTO_KEY, Pace, PACE, lookAt, readMotionAuto, saveMotionAuto } from '../../../../player/logic/pace.ts';
import { MemoryStorage } from '../../../../player/logic/storage.ts';

/** A look's frames: `usual` ms each, and every `every`-th one `late` ms. */
const frames = (usual: number, late = usual, every = 10) => Array.from({ length: Math.round(PACE.lookMs / usual) }, (_, i) => (i % every === 0 ? late : usual));

test('a phone that keeps up is smooth at 60, 90 and 120 frames a second, a late frame here and there included', () => {
  for (const hz of [60, 90, 120]) {
    assert.equal(lookAt(frames(1000 / hz)), 'smooth', `${hz}`);
    assert.equal(lookAt(frames(1000 / hz, 50)), 'smooth', `${hz}, one frame in ten late`);
  }
  assert.equal(lookAt(frames(1000 / 120, 1000 / 60, 2)), 'smooth', 'a 120 Hz screen that goes down to 60 and back');
  const opening = frames(16.7);
  opening[20] = 300;
  assert.equal(lookAt(opening), 'smooth', 'one long task: something opened');
});

test('held at 30 frames a second (low power mode), or one frame in four late, is slow', () => {
  assert.equal(lookAt(frames(33.3)), 'slow');
  assert.equal(lookAt(frames(16.7, 33.3, 4)), 'slow');
  assert.equal(lookAt(frames(11.1, 33.3, 4)), 'slow');
});

test('too few frames, or a pause of the whole page, say nothing', () => {
  assert.equal(lookAt([16, 17, 16]), 'nothing');
  const paused = frames(33.3);
  paused[5] = 4000;
  assert.equal(lookAt(paused), 'nothing');
});

test('it steps down after several slow looks in a row, and a smooth one starts the count again', () => {
  const pace = new Pace();
  assert.deepEqual(pace.saw('slow'), { down: false, nextMs: PACE.againMs });
  pace.saw('slow');
  assert.equal(pace.saw('smooth').down, false);
  assert.equal(pace.saw('slow').down, false);
  assert.equal(pace.saw('nothing').down, false);
  assert.equal(pace.saw('slow').down, false);
  assert.equal(pace.saw('slow').down, true);
});

test('a phone that keeps up is looked at less and less', () => {
  const pace = new Pace();
  const waits = Array.from({ length: PACE.firstLooks + 1 }, () => pace.saw('smooth').nextMs);
  assert.equal(waits[0], PACE.firstMs);
  assert.equal(waits.at(-1), PACE.restMs);
});

test('the step down stays for the visit, a reload into an update included', () => {
  const tab = new MemoryStorage();
  assert.equal(readMotionAuto(tab), null);
  saveMotionAuto(tab, 'few');
  assert.equal(readMotionAuto(tab), 'few');
  tab.setItem(MOTION_AUTO_KEY, 'junk');
  assert.equal(readMotionAuto(tab), null);
  assert.equal(readMotionAuto(null), null);
});
