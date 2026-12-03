-- What the cloud told an order's phones (apps/cloud/src/ordering/order-parts.ts PushMemory), for orders that arrive in
-- parts (comandes ADR 0010): the seq of the latest change decided on, and the memory as JSON (whether a push was shown,
-- the last one's words, what the pushes announced ready or on its way). Written only for an order whose customer has a
-- phone following it, as one compare-and-set on push_seq (push-store.ts savePushMemory). No index: read by order_id.
ALTER TABLE orders ADD COLUMN push_seq INTEGER;
ALTER TABLE orders ADD COLUMN push_memory TEXT;
