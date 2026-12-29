import { ref, type Ref } from 'vue'

export type Profile = { name: string; avatar: number }

const key = 'boardgames.profile.v1'

// Match the name displayed by the room, including its Unicode code-point limit.
export function cleanName(name: string) {
  return name.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
}

function validated(value: Profile): Profile {
  const name = typeof value?.name === 'string' ? cleanName(value.name) : ''
  if (!name || [...name].length > 10) throw new Error('昵称需要 1 到 10 个字')
  const avatar = value.avatar
  if (!Number.isInteger(avatar) || avatar < 0 || avatar > 7) throw new Error('请选择头像')
  return { name, avatar }
}

function readProfile(): Profile | null {
  try {
    const stored = localStorage.getItem(key)
    return stored ? validated(JSON.parse(stored)) : null
  } catch {
    return null
  }
}

// Seat tokens are scoped to a room and never form part of the local profile.
export const profile: Ref<Profile | null> = ref(readProfile())

export function saveProfile(draft: Profile) {
  const saved = validated(draft)
  try {
    localStorage.setItem(key, JSON.stringify(saved))
  } catch {
    throw new Error('无法保存名片，请允许浏览器保存本站数据')
  }
  profile.value = saved
  return saved
}
