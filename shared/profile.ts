export type Profile = { name: string; avatar: number }

export function cleanName(name: string) {
  return name.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
}

export function playerName(value: unknown) {
  const name = typeof value === 'string' ? cleanName(value) : ''
  return name && [...name].length <= 10 ? name : null
}

export function isAvatar(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 7
}
