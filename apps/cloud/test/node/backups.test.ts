// The hourly backup (domain/backups.ts, D631): this hour's copy in R2 under backups/<edition>/, older than 30 days deleted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupKey, backupKeyTime, writeBackup, type BackupBucket, type RoomBackup } from '../../src/domain/backups.ts';

const HOUR = 3_600_000;

/** A fake R2 bucket: a map, listed in pages of `page` keys. */
function fakeBucket(page = 1000): BackupBucket & { objects: Map<string, string>; deletes: number } {
  const objects = new Map<string, string>();
  return {
    objects,
    deletes: 0,
    async put(key, value) {
      objects.set(key, value);
    },
    async list({ prefix, cursor }) {
      const keys = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const slice = keys.slice(start, start + page);
      const more = start + page < keys.length;
      return { objects: slice.map((key) => ({ key })), truncated: more, ...(more ? { cursor: String(start + page) } : {}) };
    },
    async delete(keys) {
      this.deletes++;
      for (const k of keys) objects.delete(k);
    },
  };
}

const BACKUP: RoomBackup = {
  export: { edition: '26', exportedAtMs: 1, currentGameId: null, games: [], publicState: {} as RoomBackup['export']['publicState'] },
  plan: null,
  planSavedAtMs: 5,
  planSavedBy: 'anna@example.org',
  planHistory: [{ savedAtMs: 4, replacedAtMs: 5, savedBy: null, body: '{"title":"Abans"}' }],
  ordering: [{ key: 'link:g1', body: '{}' }],
};

test('a backup key names its UTC hour, and reads back', () => {
  const at = Date.UTC(2026, 11, 18, 9, 17, 3);
  assert.equal(backupKey('26', at), 'backups/26/2026-12-18-09.json');
  assert.equal(backupKeyTime(backupKey('26', at)), Date.UTC(2026, 11, 18, 9));
  assert.equal(backupKeyTime('backups/26/notes.txt'), null);
});

test("each hour writes the whole backup, and deletes only this edition's backups older than 30 days", async () => {
  const bucket = fakeBucket(7);
  const now = Date.UTC(2026, 11, 18, 9, 17);
  // 40 days of hourly backups, another edition's old one, and an unrelated key.
  for (let h = 1; h <= 40 * 24; h++) await bucket.put(backupKey('26', now - h * HOUR), '{}');
  await bucket.put(backupKey('25', now - 60 * 24 * HOUR), '{}');
  await bucket.put('backups/26/README.txt', 'kept');
  await bucket.put('blobs/abc', 'media');
  const done = await writeBackup(bucket, '26', BACKUP, now);
  assert.equal(done.key, 'backups/26/2026-12-18-09.json');
  const body = JSON.parse(bucket.objects.get(done.key)!) as Record<string, unknown>;
  assert.deepEqual(body, { v: 1, edition: '26', backedUpAtMs: now, ...BACKUP });
  assert.equal(done.bytes, new TextEncoder().encode(bucket.objects.get(done.key)!).byteLength);
  const left = [...bucket.objects.keys()].filter((k) => k.startsWith('backups/26/') && k.endsWith('.json'));
  assert.ok(left.every((k) => backupKeyTime(k)! >= now - 30 * 24 * HOUR), 'nothing older than 30 days');
  assert.equal(done.deleted, 40 * 24 - left.length + 1);
  assert.ok(bucket.objects.has(backupKey('26', now - 30 * 24 * HOUR + HOUR)), 'a backup 29 days 23 hours old stays');
  assert.ok(bucket.objects.has(backupKey('25', now - 60 * 24 * HOUR)), "another edition's are its own");
  assert.ok(bucket.objects.has('backups/26/README.txt') && bucket.objects.has('blobs/abc'));
});

test('a failed write throws (the cron logs it) and deletes nothing', async () => {
  const bucket = fakeBucket();
  await bucket.put(backupKey('26', 0), '{}');
  bucket.put = async () => {
    throw new Error('R2 refused');
  };
  await assert.rejects(writeBackup(bucket, '26', BACKUP, 100 * 24 * HOUR), /R2 refused/);
  assert.equal(bucket.objects.size, 1);
});
