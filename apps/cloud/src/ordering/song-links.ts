// The song pushes' rows in D1 (quina-ordering, migrations/ordering/0005): one per phone that opted in from Ajustos ›
// Avisos (the user, 4 Dec 2026), with its card numbers. Rows come back through zod: D1 hands out untyped records.
import { z } from 'zod';
import { SONG_PUSH_MAX_CARDS } from '../../../../packages/protocol/song-push.ts';
import { SONG_PUSHES } from './song-config.ts';

/** One phone's song pushes. */
export interface SongLink {
  /** The endpoint's SHA-256, base64url (subscriptionId). */
  subId: string;
  edition: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  cards: number[];
  /** Made or renewed by the phone (written at most every touchEveryMs). */
  usedAtMs: number;
}

const Cards = z.array(z.int().min(1)).max(SONG_PUSH_MAX_CARDS);
const LinkRow = z.object({
  sub_id: z.string(),
  edition: z.string(),
  endpoint: z.string(),
  p256dh: z.string(),
  auth: z.string(),
  cards: z.string(),
  used_at: z.int(),
});

export class SongLinkStore {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /**
   * Keeps a phone's link, in one statement: a new one (3 rows written as D1 counts them: the row and its two index
   * entries), new cards, edition or keys (rewritten), or a renewal, written only when its last use is touchEveryMs old.
   */
  async put(link: SongLink): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO song_links (sub_id, edition, endpoint, p256dh, auth, cards, used_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT (sub_id) DO UPDATE SET edition = excluded.edition, endpoint = excluded.endpoint, p256dh = excluded.p256dh,
           auth = excluded.auth, cards = excluded.cards, used_at = excluded.used_at
         WHERE song_links.cards IS NOT excluded.cards OR song_links.edition IS NOT excluded.edition OR song_links.p256dh IS NOT excluded.p256dh
            OR song_links.auth IS NOT excluded.auth OR song_links.used_at <= excluded.used_at - ?8`,
      )
      .bind(link.subId, link.edition, link.endpoint, link.p256dh, link.auth, JSON.stringify(link.cards), link.usedAtMs, SONG_PUSHES.touchEveryMs)
      .run();
  }

  /** A phone's link gone (it opted out, or its push service says the subscription is): whether there was one. */
  async remove(subId: string): Promise<boolean> {
    const { meta } = await this.db.prepare('DELETE FROM song_links WHERE sub_id = ?1').bind(subId).run();
    return meta.changes > 0;
  }

  /** The edition's links used within the idle time (a row that can't be read is skipped). */
  async live(edition: string, nowMs: number): Promise<SongLink[]> {
    const { results } = await this.db
      .prepare('SELECT sub_id, edition, endpoint, p256dh, auth, cards, used_at FROM song_links WHERE edition = ?1 AND used_at > ?2')
      .bind(edition, nowMs - SONG_PUSHES.linkIdleMs)
      .run();
    return results.flatMap((row) => {
      const r = LinkRow.safeParse(row);
      if (!r.success) return [];
      const cards = Cards.safeParse(parseJson(r.data.cards));
      if (!cards.success) return [];
      const { sub_id: subId, edition: e, endpoint, p256dh, auth, used_at: usedAtMs } = r.data;
      return [{ subId, edition: e, endpoint, p256dh, auth, cards: cards.data, usedAtMs }];
    });
  }

  /** Deletes the links idle past linkIdleMs (through its index: it reads only the rows it deletes). */
  async prune(nowMs: number): Promise<number> {
    const { meta } = await this.db.prepare('DELETE FROM song_links WHERE used_at <= ?1').bind(nowMs - SONG_PUSHES.linkIdleMs).run();
    return meta.changes;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
