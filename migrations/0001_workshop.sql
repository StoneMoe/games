CREATE TABLE workshop_settings (
  game_id      TEXT PRIMARY KEY NOT NULL,
  accepting    INTEGER NOT NULL DEFAULT 1 CHECK (accepting IN (0, 1)),
  auto_approve INTEGER NOT NULL DEFAULT 0 CHECK (auto_approve IN (0, 1))
);

-- Keep the latest author submission and the previous public revision when
-- a replacement is waiting for approval or has been returned to its author.
CREATE TABLE workshop_items (
  id          TEXT PRIMARY KEY NOT NULL,
  game_id     TEXT NOT NULL,
  kind        TEXT NOT NULL,
  owner_hash  TEXT NOT NULL,
  title       TEXT NOT NULL,
  author      TEXT NOT NULL,
  description TEXT NOT NULL,
  item_count  INTEGER NOT NULL CHECK (item_count > 0),
  payload     TEXT NOT NULL CHECK (json_valid(payload)),
  revision    INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at  INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'rejected', 'hidden')),
  reason      TEXT NOT NULL DEFAULT '',
  previous    TEXT CHECK (previous IS NULL OR json_valid(previous)),
  manual_only INTEGER NOT NULL DEFAULT 0 CHECK (manual_only IN (0, 1))
);

CREATE INDEX workshop_game ON workshop_items(game_id, kind, updated_at DESC, id);
CREATE INDEX workshop_owner ON workshop_items(game_id, kind, owner_hash, updated_at DESC, id);
CREATE INDEX workshop_status ON workshop_items(game_id, kind, status, updated_at DESC, id);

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
