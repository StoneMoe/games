import { ref, type Ref } from 'vue'
import { isAvatar, playerName, type Profile } from '../shared/profile.ts'

export { cleanName, type Profile } from '../shared/profile.ts'

const key = 'games.profile.v1'

function validated(value: Profile): Profile {
  const name = playerName(value?.name)
  if (!name) throw new Error('昵称需要 1 到 10 个字')
  const avatar = value.avatar
  if (!isAvatar(avatar)) throw new Error('请选择头像')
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
