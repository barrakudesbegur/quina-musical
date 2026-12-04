-- The players' song pushes (the user, 4 Dec 2026: a push when a song lands on one of their cards, opted into in Ajustos
-- › Avisos). One row per phone: its subscription (endpoint and keys, from PushSubscription.toJSON()), keyed by the
-- endpoint's SHA-256, the edition and its card numbers (a JSON array of integers: numbers only, never a name).
-- Written when the phone opts in, changes its cards, or renews (at most once an hour); deleted when it opts out, when
-- the push service says the subscription is gone, and 24 h after its last use (the hourly prune, by its index).
CREATE TABLE song_links (
  sub_id TEXT PRIMARY KEY,
  edition TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  cards TEXT NOT NULL,
  used_at INTEGER NOT NULL
) WITHOUT ROWID;

-- A landing reads the edition's live links; the prune deletes the idle ones.
CREATE INDEX song_links_by_edition ON song_links (edition, used_at);
CREATE INDEX song_links_by_used ON song_links (used_at);
