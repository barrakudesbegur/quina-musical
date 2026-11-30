-- The phones' /ordering.json, mirrored from the GameRoom (D401, D404): the current Game's comandes link as phones get
-- it, without the VAPID key (the Worker adds it). The GameRoom writes it when that changes (a link save, a new Game that
-- copies the link, Admin resuming an older Game), and the Worker serves /ordering.json from it, so the phones' config
-- never wakes the GameRoom and never depends on its Durable Object quota (the 30 Nov outage). One row, key 'current'
-- (src/ordering/public-config.ts).
CREATE TABLE ordering_config (
  key TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
