// One read for everyone who asks at the same moment (src/ordering/shared-read.ts): who shares, what is kept, and that
// neither a failure, a change under the read nor a reader that died leaves anyone with an old answer or waiting forever.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SharedReads, type SharedAnswer } from '../../src/ordering/shared-read.ts';

const answer = (body: string, status = 200): SharedAnswer => ({ status, body, headers: {} });
const LATE = answer('late', 502);

/** A read that ends when told to, the answers kept, and the promises handed to waitUntil. */
function setup(waitMs = 1_000) {
  const reads = new SharedReads(waitMs);
  const kept: string[] = [];
  const ends: ((a: SharedAnswer) => void)[] = [];
  const background: Promise<unknown>[] = [];
  const ask = (key = 'k') =>
    reads.get(key, () => new Promise((resolve) => ends.push(resolve)), { keep: async (a) => void kept.push(a.body), late: LATE, waitUntil: (p) => void background.push(p) });
  return { reads, kept, ends, ask, settled: () => Promise.all(background) };
}

test('those who ask while a read is under way share it; the next ask reads again', async () => {
  const t = setup();
  const room = [t.ask(), t.ask(), t.ask(), t.ask('other')];
  assert.equal(t.ends.length, 2, 'one read a key');
  t.ends[0]?.(answer('one'));
  t.ends[1]?.(answer('two'));
  assert.deepEqual((await Promise.all(room)).map((a) => a.body), ['one', 'one', 'one', 'two']);
  await t.settled();
  assert.deepEqual(t.kept, ['one', 'two']);
  void t.ask();
  assert.equal(t.ends.length, 3);
});

test('a failure is shared and never kept', async () => {
  const t = setup();
  const room = [t.ask(), t.ask()];
  t.ends[0]?.(answer('down', 502));
  assert.deepEqual((await Promise.all(room)).map((a) => a.status), [502, 502]);
  await t.settled();
  assert.deepEqual(t.kept, []);
});

test('forgotten while under way (its link changed): not kept, and the next ask reads anew', async () => {
  const t = setup();
  const first = t.ask();
  t.reads.forget('k');
  const second = t.ask();
  assert.equal(t.ends.length, 2);
  t.ends[1]?.(answer('new'));
  t.ends[0]?.(answer('old'));
  assert.deepEqual([(await first).body, (await second).body], ['old', 'new']);
  await t.settled();
  assert.deepEqual(t.kept, ['new']);
});

test('a reader that never ends holds nobody past waitMs, and the next ask reads', async () => {
  const t = setup(20);
  void t.ask();
  assert.equal(await t.ask(), LATE);
  void t.ask();
  assert.equal(t.ends.length, 2);
});
