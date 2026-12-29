import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'

let page = 0

function browser(t: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map<string, string>()
  const storage = {
    getItem(key: string) { return data.get(key) ?? null },
    setItem(key: string, value: string) { data.set(key, value) },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })

  // A new module instance simulates refreshing the page with the same storage.
  function reload(): Promise<typeof import('../client/profile.ts')> {
    return import(`../client/profile.ts?page=${++page}`)
  }
  return { data, storage, reload }
}

test('首次访问、损坏的名片或存储不可读时等待玩家确认', async t => {
  const { storage, reload } = browser(t)
  assert.equal((await reload()).profile.value, null)
  for (const raw of ['{', 'null', '{"name":42}', '{"name":"小猫","avatar":8}']) {
    storage.setItem('boardgames.profile.v1', raw)
    assert.equal((await reload()).profile.value, null)
  }
  storage.getItem = () => { throw new Error('无法读取') }
  assert.equal((await reload()).profile.value, null)
})

test('名片只保存规范化的昵称和头像，刷新后仍可读取', async t => {
  const { data, reload } = browser(t)
  const { profile, saveProfile } = await reload()
  const draft = { name: '  Cafe\u0301\u200b\n猫 ', avatar: 7, token: '不应保存' }
  const expected = { name: 'Café猫', avatar: 7 }
  assert.deepEqual(saveProfile(draft), expected)
  assert.deepEqual(profile.value, expected)
  assert.equal(data.size, 1)
  assert.deepEqual(JSON.parse(data.get('boardgames.profile.v1')!), expected)
  assert.deepEqual((await reload()).profile.value, expected)
})

test('昵称按码点限长，非法头像、无效昵称或写入失败均保留原名片', async t => {
  const { storage, reload } = browser(t)
  const { profile, saveProfile } = await reload()
  const saved = { name: '🐱'.repeat(10), avatar: 0 }
  saveProfile(saved)
  for (const name of ['', ' \u200b\t ', '🐱'.repeat(11)]) {
    assert.throws(() => saveProfile({ name, avatar: 1 }), /昵称/)
  }
  for (const avatar of [-1, 1.5, 8, NaN]) {
    assert.throws(() => saveProfile({ name: '新名字', avatar }), /头像/)
  }
  storage.setItem = () => { throw new Error('空间不足') }
  assert.throws(() => saveProfile({ name: '新名字', avatar: 2 }), /无法保存/)
  assert.deepEqual(profile.value, saved)
  assert.deepEqual((await reload()).profile.value, saved)
})
