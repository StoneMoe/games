CREATE TABLE workshop_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  accepting INTEGER NOT NULL CHECK (accepting IN (0, 1)),
  auto_approve INTEGER NOT NULL CHECK (auto_approve IN (0, 1))
);
INSERT INTO workshop_settings VALUES (1, 1, 0);

-- The item always contains the latest author submission. Keep a copy of the
-- last approved revision only while a replacement is pending or rejected.
ALTER TABLE workshop_items ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
  CHECK (status IN ('pending', 'published', 'rejected', 'hidden'));
ALTER TABLE workshop_items ADD COLUMN reason TEXT NOT NULL DEFAULT '';
ALTER TABLE workshop_items ADD COLUMN previous TEXT CHECK (previous IS NULL OR json_valid(previous));
ALTER TABLE workshop_items ADD COLUMN manual_only INTEGER NOT NULL DEFAULT 0 CHECK (manual_only IN (0, 1));
UPDATE workshop_items SET status = 'published';
CREATE INDEX workshop_status ON workshop_items(status, updated_at DESC, id);

-- Public browsing, direct links and room selection share the same projection.
-- Searching or sorting an older release must not disclose the draft metadata.
CREATE VIEW workshop_public AS
  SELECT id, game_id, kind, owner_hash, title, author, description, item_count, payload, revision, updated_at
  FROM workshop_items WHERE status = 'published'
  UNION ALL
  SELECT id, game_id, kind, owner_hash,
    json_extract(previous, '$.title'), json_extract(previous, '$.author'),
    json_extract(previous, '$.description'), json_extract(previous, '$.count'),
    json_extract(previous, '$.payload'), json_extract(previous, '$.revision'),
    json_extract(previous, '$.updatedAt')
  FROM workshop_items WHERE status IN ('pending', 'rejected') AND previous IS NOT NULL;
