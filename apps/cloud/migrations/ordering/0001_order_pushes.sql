-- quina-ordering (D1): the players' Web Push links to their comandes customers, and what the cloud last heard of each
-- order (D401). Its own database, with its own free quota, so a busy bar never spends the GameRoom's Durable Object
-- rows. Applied with `wrangler d1 migrations apply quina-ordering` (apps/cloud/src/ordering/push-store.ts uses it).

-- One row per order comandes has sent a webhook about: its newest update's seq, the webhook ids seen at that seq (a
-- retry of one of them is a duplicate), and its status then and before. Forgotten 48 h after its last update.
CREATE TABLE orders (
  order_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  hook_ids TEXT NOT NULL,
  status TEXT NOT NULL,
  prev_status TEXT,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;

-- One row per phone following a customer at a comandes event: the subscription (endpoint and keys, from
-- PushSubscription.toJSON()), keyed by the endpoint's SHA-256. Deleted when the push service says the subscription is
-- gone, and 24 h after its last use.
CREATE TABLE push_links (
  event_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  sub_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, customer_id, sub_id)
) WITHOUT ROWID;

-- A phone's links: the cap on customers per subscription, and deleting a gone subscription everywhere.
CREATE INDEX push_links_by_sub ON push_links (sub_id);
