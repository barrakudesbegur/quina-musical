-- The hourly prune's indexes (src/ordering/push-store.ts prune, run by the Worker's Cron Trigger): each DELETE finds the
-- rows past their time through its index, so it reads only the rows it deletes instead of the whole table. A link goes
-- 24 h after its last use (push_links.used_at), an order's record 48 h after its last update (orders.updated_at).
-- Each costs one more row written per insert, and per update of the column (D1 counts index entries as rows).
CREATE INDEX push_links_by_used ON push_links (used_at);
CREATE INDEX orders_by_updated ON orders (updated_at);
