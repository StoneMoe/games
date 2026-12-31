-- 仅移除 0002 初始化的内置词包，玩家作品的 owner_hash 是作者凭据摘要。
DELETE FROM workshop_items
WHERE game_id = 'headwords' AND kind = 'word-pack' AND owner_hash = 'builtin';
