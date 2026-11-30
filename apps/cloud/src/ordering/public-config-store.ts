// D1's `ordering_config` row (quina-ordering, migrations/ordering/0002): the phones' /ordering.json as the GameRoom
// mirrors it (public-config.ts says what it holds). Written by the GameRoom, read by the Worker; the row comes back
// through zod, since D1 hands out untyped records.
import * as z from 'zod';
import type { PublicOrderingConfig } from './public-config.ts';

/** The mirror's one row. */
const CURRENT_KEY = 'current';

const Text = z.string().min(1).max(300);
/** The row's JSON, checked on the way out (D1 hands out untyped text). */
const StoredConfigSchema = z.discriminatedUnion('enabled', [
  z.strictObject({ enabled: z.literal(false) }),
  z.strictObject({ enabled: z.literal(true), apiBase: Text, clientKey: Text, eventId: Text, cardEntries: z.strictObject({ normal: Text, especial: Text }) }),
]) satisfies z.ZodType<PublicOrderingConfig>;
const ConfigRow = z.object({ json: z.string() });

export class PublicConfigStore {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /**
   * Stores the config's JSON, in one statement that writes only when it differs from the row's (an unchanged one writes
   * no row); whether it wrote. Throws when D1 refuses it.
   */
  async put(json: string, atMs: number): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        `INSERT INTO ordering_config (key, json, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at
         WHERE ordering_config.json IS NOT excluded.json`,
      )
      .bind(CURRENT_KEY, json, atMs)
      .run();
    return meta.changes > 0;
  }

  /** The stored config, or null before the GameRoom's first mirror. Throws when D1 fails or the row doesn't pass. */
  async read(): Promise<PublicOrderingConfig | null> {
    const row = await this.db.prepare('SELECT json FROM ordering_config WHERE key = ?1').bind(CURRENT_KEY).first();
    if (row === null) return null;
    return StoredConfigSchema.parse(JSON.parse(ConfigRow.parse(row).json));
  }
}
