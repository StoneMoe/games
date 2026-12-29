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
  updated_at  INTEGER NOT NULL
);

CREATE INDEX workshop_recent ON workshop_items(updated_at DESC, id);
CREATE INDEX workshop_game ON workshop_items(game_id, updated_at DESC, id);
CREATE INDEX workshop_owner ON workshop_items(owner_hash, updated_at DESC, id);
