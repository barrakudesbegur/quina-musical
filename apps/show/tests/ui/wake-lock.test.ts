// The screen kept on (packages/ui/client/wake-lock.ts), with a browser that gives the lock as Safari does: only while a
// tap is being handled, and then again whenever the page comes back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { keepScreenOn } from '../../../../packages/ui/client/wake-lock.ts';

const settle = () => new Promise((resolve) => setImmediate(resolve));

function browser() {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let allowed = false;
  const locks: (EventTarget & { released: boolean; release(): Promise<void> })[] = [];
  const wakeLock = {
    request: async () => {
      if (!allowed) throw new DOMException('Permission was denied', 'NotAllowedError');
      const lock = Object.assign(new EventTarget(), { released: false, release: async () => { lock.released = true; lock.dispatchEvent(new Event('release')); } });
      locks.push(lock);
      return lock;
    },
  };
  Object.defineProperty(globalThis, 'document', { value: page, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { wakeLock }, configurable: true });
  return { locks, allow: () => (allowed = true), fire: async (type: string) => { page.dispatchEvent(new Event(type)); await settle(); }, page };
}

test('refused as the page loads, it is given on a tap; once', async () => {
  const b = browser();
  const held: boolean[] = [];
  const stop = keepScreenOn((on) => held.push(on));
  await settle();
  assert.deepEqual([b.locks.length, held], [0, []]);
  await b.fire('click');
  assert.equal(b.locks.length, 0, 'battery saver: refused again, and nothing breaks');
  b.allow();
  await b.fire('click');
  await b.fire('click');
  assert.deepEqual([b.locks.length, held], [1, [true]]);
  await b.locks[0]!.release();
  await b.fire('visibilitychange');
  assert.deepEqual([b.locks.length, held], [2, [true, false, true]]);
  stop();
  await settle();
  assert.equal(b.locks[1]!.released, true);
  await b.fire('click');
  assert.equal(b.locks.length, 2);
});

test('stopped while the browser was still answering: the lock is let go', async () => {
  const b = browser();
  b.allow();
  keepScreenOn()();
  await settle();
  assert.deepEqual(b.locks.map((l) => l.released), [true]);
});
