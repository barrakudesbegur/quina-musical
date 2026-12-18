// The hourly backup of the GameRoom (D631): the only copy of the cloud's data outside its one Durable Object. The
// Worker's Cron Trigger (worker.ts `scheduled`) asks the GameRoom for `backup()` and writes it to the MEDIA bucket at
// backups/<edition>/<yyyy-mm-dd-hh>.json (UTC hour), then deletes that edition's backups older than
// CLOUD.backupKeepMs. Restoring from one: apps/cloud/README.md «Restoring from a backup». Tested with a fake bucket
// (test/node/backups.test.ts).
import type { GamePlan } from '@quina/protocol';
import type { EditionExport } from '../api.ts';
import { CLOUD } from '../config.ts';

/** What one backup holds: every Game's journal and record, the public state, the plan and its history, ordering's rows. */
export interface RoomBackup {
  /** GET /api/export's body: every Game's journal (and its replayed record), the public state. */
  export: EditionExport;
  plan: GamePlan | null;
  planSavedAtMs: number | null;
  planSavedBy: string | null;
  /** plan_history's rows, newest first; `body` is the plan's JSON as stored (PUT /api/plan takes it back). */
  planHistory: { savedAtMs: number; replacedAtMs: number; savedBy: string | null; body: string }[];
  /** The GameRoom's `ordering` table (each Game's comandes link, the card entries' sync), as stored. */
  ordering: { key: string; body: string }[];
}

/** The part of R2Bucket a backup uses (the tests pass a fake). */
export interface BackupBucket {
  put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
  delete(keys: string[]): Promise<void>;
}

export const backupPrefix = (edition: string): string => `backups/${edition}/`;

/** backups/<edition>/<yyyy-mm-dd-hh>.json for the UTC hour of `atMs`. */
export function backupKey(edition: string, atMs: number): string {
  return `${backupPrefix(edition)}${new Date(atMs).toISOString().slice(0, 13).replace('T', '-')}.json`;
}

/** The UTC hour a backup key names, in ms, or null for a key that isn't one. */
export function backupKeyTime(key: string): number | null {
  const m = /\/(\d{4})-(\d{2})-(\d{2})-(\d{2})\.json$/.exec(key);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4])) : null;
}

/** Write this hour's backup, then delete the edition's backups older than `keepMs`. Throws when the write fails. */
export async function writeBackup(bucket: BackupBucket, edition: string, backup: RoomBackup, atMs: number, keepMs: number = CLOUD.backupKeepMs): Promise<{ key: string; bytes: number; deleted: number }> {
  const key = backupKey(edition, atMs);
  const body = JSON.stringify({ v: 1, edition, backedUpAtMs: atMs, ...backup });
  await bucket.put(key, body, { httpMetadata: { contentType: 'application/json' } });
  const old: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: backupPrefix(edition), ...(cursor ? { cursor } : {}) });
    for (const { key: k } of page.objects) {
      const t = backupKeyTime(k);
      if (t !== null && t < atMs - keepMs) old.push(k);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  // R2 deletes at most 1,000 keys per call.
  for (let i = 0; i < old.length; i += 1000) await bucket.delete(old.slice(i, i + 1000));
  return { key, bytes: new TextEncoder().encode(body).byteLength, deleted: old.length };
}
