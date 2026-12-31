function shuffled(pool: string[]): string[] {
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool
}

// 只洗用于发牌的副本。候选词表保持原顺序，避免从位置推断每位玩家的词。
export function dealWords(choices: string[], count: number, previous: string[]): string[] {
  const fresh = shuffled(choices.filter(word => !previous.includes(word)))
  if (fresh.length < count) fresh.push(...shuffled(choices.filter(word => previous.includes(word))))
  return shuffled(fresh.slice(0, count))
}
