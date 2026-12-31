CREATE TABLE leaderboard (
  game_id TEXT NOT NULL,
  player_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar INTEGER NOT NULL,
  score INTEGER NOT NULL,
  achieved_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, player_hash)
);

CREATE INDEX leaderboard_scores ON leaderboard (game_id, score DESC, achieved_at);
