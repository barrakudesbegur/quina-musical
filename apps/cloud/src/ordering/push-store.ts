// The order pushes' rows in D1 (quina-ordering; the schema is migrations/ordering/). Each decision that two requests
// could race on is one statement or one batch (D1 runs a batch as one transaction), never a read and then a write.
// Rows come back through zod: D1 hands out untyped records. Every statement goes through run(), whose meta says what it
// read and wrote (the tests count the rows an order writes).
import { z } from 'zod';
import { ORDER_STATUSES, type OrderStatus } from '../../../../packages/comandes/index.ts';
import { PushMemorySchema, type PushMemory } from './order-parts.ts';
import { ORDER_PUSHES } from './push-config.ts';

/** One phone following one customer at one comandes event. */
export interface PushLink {
  eventId: string;
  customerId: string;
  /** The endpoint's SHA-256, base64url (subscriptionId). */
  subId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  /** Made or renewed by the phone, or a push the service took (written at most every touchEveryMs). */
  usedAtMs: number;
}

/** One order webhook, as recordOrderUpdate takes it. */
export interface OrderUpdate {
  orderId: string;
  eventId: string;
  seq: number;
  /** The `webhook-id`. */
  hookId: string;
  status: OrderStatus;
  atMs: number;
}

/**
 * A webhook to act on, with the order's status before it (null: the first heard of it) and what its phones were told
 * (null: nothing yet); or one to drop.
 */
export type RecordedUpdate = { outcome: 'new'; before: OrderStatus | null; told: Told } | { outcome: 'duplicate' | 'stale' };

/** What an order's phones were told, as stored: the seq it was kept at (null: never), and the memory (null: none readable). */
export interface Told {
  seq: number | null;
  memory: PushMemory | null;
}

/** A new link, a renewed one, a new one that freed the customer's link used longest ago (at the cap), or none: the phone follows too many customers. */
export type AddLinkOutcome = 'added' | 'renewed' | 'replacedOldest' | 'tooManyForSubscription';

/** A status as recordOrderUpdate stored it: one of comandes's, or 'unknown' for one this cloud doesn't know yet. */
const StoredStatus = z.enum([...ORDER_STATUSES, 'unknown']);
const StoredTold = z.object({ push_seq: z.int().nullable(), push_memory: z.string().nullable() });
const ReturnedBefore = StoredTold.extend({ prev_status: StoredStatus.nullable() });
const KnownSeq = z.object({ seq: z.int() });
const LinkRow = z.object({
  event_id: z.string(),
  customer_id: z.string(),
  sub_id: z.string(),
  endpoint: z.string(),
  p256dh: z.string(),
  auth: z.string(),
  used_at: z.int(),
});
const LinkCounts = z.object({ for_customer: z.int(), for_sub: z.int(), exists_now: z.int() });

export class PushStore {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /**
   * Records a webhook against the order's last update, in one statement: it's new when its seq is higher, or the same
   * seq under a webhook id not yet seen there (comandes can send two types for one change); a lower seq is stale, a
   * seen id a duplicate. A new one is written (1 row) and answered with the status before it; a dropped one writes
   * nothing. Per order, not per event: comandes's seq counts the whole event, and another order's newer change says
   * nothing about this one.
   */
  async recordOrderUpdate(update: OrderUpdate): Promise<RecordedUpdate> {
    const returned = await this.db
      .prepare(
        `INSERT INTO orders (order_id, event_id, seq, hook_ids, status, prev_status, updated_at)
         VALUES (?1, ?2, ?3, json_array(?4), ?5, NULL, ?6)
         ON CONFLICT (order_id) DO UPDATE SET
           hook_ids = CASE WHEN excluded.seq > orders.seq THEN excluded.hook_ids ELSE json_insert(orders.hook_ids, '$[#]', ?4) END,
           prev_status = orders.status,
           status = excluded.status,
           seq = excluded.seq,
           event_id = excluded.event_id,
           updated_at = excluded.updated_at
         WHERE excluded.seq > orders.seq
            OR (excluded.seq = orders.seq AND NOT EXISTS (SELECT 1 FROM json_each(orders.hook_ids) WHERE json_each.value = ?4))
         RETURNING prev_status, push_seq, push_memory`,
      )
      .bind(update.orderId, update.eventId, update.seq, update.hookId, update.status, update.atMs)
      .run();
    const [row] = returned.results;
    if (row !== undefined) {
      const returned = ReturnedBefore.parse(row);
      return { outcome: 'new', before: returned.prev_status, told: toldOf(returned) };
    }
    const { results } = await this.db.prepare('SELECT seq FROM orders WHERE order_id = ?1').bind(update.orderId).run();
    const [known] = results;
    return { outcome: known !== undefined && KnownSeq.parse(known).seq > update.seq ? 'stale' : 'duplicate' };
  }

  /** What an order's phones were told (nothing, when the cloud has no record of the order). */
  async toldOf(orderId: string): Promise<Told> {
    const { results } = await this.db.prepare('SELECT push_seq, push_memory FROM orders WHERE order_id = ?1').bind(orderId).run();
    const [row] = results;
    return row === undefined ? { seq: null, memory: null } : toldOf(StoredTold.parse(row));
  }

  /**
   * Keeps what an order's phones are told, if nobody kept another memory since `told` was read (a compare-and-set on
   * push_seq, in one statement), and only for a newer seq: whether it was kept. Only the caller that keeps it sends its
   * push, so two webhooks decided at once never both ring. 1 row written (no index covers these columns).
   */
  async savePushMemory(orderId: string, told: Told, memory: PushMemory): Promise<boolean> {
    const { meta } = await this.db
      .prepare('UPDATE orders SET push_seq = ?2, push_memory = ?3 WHERE order_id = ?1 AND push_seq IS ?4 AND ?2 > COALESCE(?4, -1)')
      .bind(orderId, memory.seq, JSON.stringify(memory), told.seq)
      .run();
    return meta.changes === 1;
  }

  /** The phones following a customer at an event, used within the idle time. */
  async linksOf(eventId: string, customerId: string, nowMs: number): Promise<PushLink[]> {
    const { results } = await this.db
      .prepare('SELECT event_id, customer_id, sub_id, endpoint, p256dh, auth, used_at FROM push_links WHERE event_id = ?1 AND customer_id = ?2 AND used_at > ?3')
      .bind(eventId, customerId, nowMs - ORDER_PUSHES.linkIdleMs)
      .run();
    return results.map((row) => {
      const r = LinkRow.parse(row);
      return { eventId: r.event_id, customerId: r.customer_id, subId: r.sub_id, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, usedAtMs: r.used_at };
    });
  }

  /**
   * Links a phone to a customer, as one transaction: the counts; then, when the customer already has
   * maxSubscriptionsPerCustomer phones, the one used longest ago is freed (so the customer's real phone is never locked
   * out by stale or stray links); then an upsert that checks the caps again (so two racing requests can't both pass
   * one). A phone that already follows maxCustomersPerSubscription customers is refused, and frees nothing. A link
   * already there is renewed: its last use becomes now, written only when the stored one is touchEveryMs old (its keys
   * stay: an endpoint's never change). Rows written, as local D1 counts them (an insert or update also counts each index
   * entry it writes, a delete only the row): 3 when added (the row, push_links_by_sub, push_links_by_used), 4 when it
   * frees one, 2 when renewed (the row and its used_at entry; none within touchEveryMs), none when refused.
   */
  async addLink(link: PushLink): Promise<AddLinkOutcome> {
    const { eventId, customerId, subId } = link;
    const maxPhones = ORDER_PUSHES.maxSubscriptionsPerCustomer;
    const maxCustomers = ORDER_PUSHES.maxCustomersPerSubscription;
    const counts = this.db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM push_links WHERE event_id = ?1 AND customer_id = ?2) AS for_customer,
           (SELECT COUNT(*) FROM push_links WHERE sub_id = ?3) AS for_sub,
           (SELECT COUNT(*) FROM push_links WHERE event_id = ?1 AND customer_id = ?2 AND sub_id = ?3) AS exists_now`,
      )
      .bind(eventId, customerId, subId);
    const freeOldest = this.db
      .prepare(
        `DELETE FROM push_links
         WHERE event_id = ?1 AND customer_id = ?2
           AND sub_id = (SELECT sub_id FROM push_links WHERE event_id = ?1 AND customer_id = ?2 ORDER BY used_at, created_at, sub_id LIMIT 1)
           AND NOT EXISTS (SELECT 1 FROM push_links WHERE event_id = ?1 AND customer_id = ?2 AND sub_id = ?3)
           AND (SELECT COUNT(*) FROM push_links WHERE event_id = ?1 AND customer_id = ?2) >= ?4
           AND (SELECT COUNT(*) FROM push_links WHERE sub_id = ?3) < ?5`,
      )
      .bind(eventId, customerId, subId, maxPhones, maxCustomers);
    const upsert = this.db
      .prepare(
        `INSERT INTO push_links (event_id, customer_id, sub_id, endpoint, p256dh, auth, created_at, used_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
         WHERE EXISTS (SELECT 1 FROM push_links WHERE event_id = ?1 AND customer_id = ?2 AND sub_id = ?3)
            OR ((SELECT COUNT(*) FROM push_links WHERE event_id = ?1 AND customer_id = ?2) < ?8
                AND (SELECT COUNT(*) FROM push_links WHERE sub_id = ?3) < ?9)
         ON CONFLICT (event_id, customer_id, sub_id) DO UPDATE SET used_at = excluded.used_at
         WHERE push_links.used_at <= excluded.used_at - ?10`,
      )
      .bind(eventId, customerId, subId, link.endpoint, link.p256dh, link.auth, link.usedAtMs, maxPhones, maxCustomers, ORDER_PUSHES.touchEveryMs);
    const [before, freed, written] = await this.db.batch([counts, freeOldest, upsert]);
    const c = LinkCounts.parse(before?.results[0]);
    if (c.exists_now > 0) return 'renewed';
    if (c.for_sub >= maxCustomers) return 'tooManyForSubscription';
    if (written?.meta.changes !== 1) throw new Error(`push link for ${customerId} not written, with room for it`);
    return freed?.meta.changes === 1 ? 'replacedOldest' : 'added';
  }

  /** Notes that pushes reached these links, for those whose last use is older than touchEveryMs (2 rows each: the row and its used_at entry). */
  async touch(links: readonly PushLink[], nowMs: number): Promise<void> {
    const stale = links.filter((link) => nowMs - link.usedAtMs >= ORDER_PUSHES.touchEveryMs);
    if (stale.length === 0) return;
    await this.db.batch(
      stale.map((link) =>
        this.db.prepare('UPDATE push_links SET used_at = ?4 WHERE event_id = ?1 AND customer_id = ?2 AND sub_id = ?3').bind(link.eventId, link.customerId, link.subId, nowMs),
      ),
    );
  }

  /** Unlinks a phone from a customer; whether there was a link. */
  async removeLink(eventId: string, customerId: string, subId: string): Promise<boolean> {
    const { meta } = await this.db.prepare('DELETE FROM push_links WHERE event_id = ?1 AND customer_id = ?2 AND sub_id = ?3').bind(eventId, customerId, subId).run();
    return meta.changes > 0;
  }

  /** Every link of a subscription its push service says is gone. */
  async removeSubscription(subId: string): Promise<number> {
    const { meta } = await this.db.prepare('DELETE FROM push_links WHERE sub_id = ?1').bind(subId).run();
    return meta.changes;
  }

  /**
   * Deletes the links idle past linkIdleMs and the orders past orderMemoryMs (one batch), each DELETE through its index
   * (migrations/ordering/0003): it reads only the rows it deletes. The Worker's hourly Cron Trigger runs it.
   */
  async prune(nowMs: number): Promise<{ links: number; orders: number }> {
    const [links, orders] = await this.db.batch([
      this.db.prepare('DELETE FROM push_links WHERE used_at <= ?1').bind(nowMs - ORDER_PUSHES.linkIdleMs),
      this.db.prepare('DELETE FROM orders WHERE updated_at <= ?1').bind(nowMs - ORDER_PUSHES.orderMemoryMs),
    ]);
    return { links: links?.meta.changes ?? 0, orders: orders?.meta.changes ?? 0 };
  }
}

/** A stored memory, read back; one this code can't read counts as none (the next push then rings, never stays silent). */
function toldOf(row: z.infer<typeof StoredTold>): Told {
  if (row.push_memory === null) return { seq: row.push_seq, memory: null };
  try {
    const parsed = PushMemorySchema.safeParse(JSON.parse(row.push_memory));
    return { seq: row.push_seq, memory: parsed.success ? parsed.data : null };
  } catch {
    return { seq: row.push_seq, memory: null };
  }
}
