import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueRows } from '../../../../console/logic/spotify-queue.ts';

const song = (id: string) => ({ id, title: id, artist: '', album: '', cover: null });
const [a, b, c] = ['a', 'b', 'c'].map(song);

test('the promoted request and remaining rows keep their identities in either direction', () => {
  const before = queueRows([b, c], a);
  const after = queueRows([c], b, before);
  assert.equal(after.playing?.key, before.upcoming[0].key);
  assert.equal(after.upcoming[0].key, before.upcoming[1].key);
  const back = queueRows([b, c], a, after);
  assert.equal(back.upcoming[0].key, after.playing?.key);
  assert.equal(back.upcoming[1].key, after.upcoming[0].key);
  assert.deepEqual(queueRows([c, b], a, before).upcoming, before.upcoming.slice().reverse());
});

test('the playing occurrence and duplicate requests keep distinct identities across the visible cutoff', () => {
  const before = queueRows([b, b, c, b], b);
  const after = queueRows([b, c, b], b, before);
  assert.notEqual(before.playing?.key, after.playing?.key);
  assert.equal(after.playing?.key, before.upcoming[0].key);
  assert.deepEqual(after.upcoming, before.upcoming.slice(1));
  assert.equal(queueRows([], c, after).playing?.key, after.upcoming[1].key);
});

test('a repeating Spotify window cannot replace the first visible occurrence with a newly appended duplicate', () => {
  const first = queueRows([b, c, a], a);
  const next = queueRows([c, a, b], b, first);
  assert.equal(next.playing?.key, first.upcoming[0].key);
  assert.equal(next.upcoming[0].key, first.upcoming[1].key);
  assert.equal(next.upcoming[1].key, first.upcoming[2].key);
  assert.notEqual(next.upcoming[2].key, next.playing?.key);
  assert.deepEqual(queueRows([c, a, b], b, next), next);
});
