import assert from 'node:assert/strict'
import test from 'node:test'
import { gameFor } from '../server/registry.ts'
import { voicePeers, type VoiceScope } from '../server/voice.ts'

const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => ({ id, session: 'session-' + id }))
const members = [a, b, c, d]

test('两款联机游戏允许全桌通话，名单仅含已加入语音的其他座位', () => {
  for (const id of ['headwords', 'holdem'] as const) {
    const game = gameFor(id)
    const scope = game.voiceScope(game.createGame())
    assert.deepEqual(voicePeers(scope, a.id, [a, c, d]), [c, d])
  }
  assert.deepEqual(voicePeers(null, a.id, members), [])
})

test('同队可互通，未分队的座位互不可见，换队后只能与新队友通话', () => {
  const scope: VoiceScope = { mode: 'team', teams: { a: '蓝', b: '蓝' } }
  assert.deepEqual(voicePeers(scope, a.id, members), [b])
  assert.deepEqual(voicePeers(scope, c.id, members), [])
  scope.teams.b = scope.teams.c = '红'
  assert.deepEqual(voicePeers(scope, a.id, members), [])
  assert.deepEqual(voicePeers(scope, b.id, members), [c])
  assert.deepEqual(voicePeers(scope, c.id, members), [b])
})

test('近距离通话只给出相对位置，随听者转向，移到半径边界时双方停止通话', () => {
  const listener = { x: 10, y: 1, z: 20, yaw: 0 }
  const speaker = { x: 13, y: 2, z: 20, yaw: Math.PI }
  const scope: VoiceScope = { mode: 'nearby', radius: 5, positions: { a: listener, b: speaker } }
  assert.deepEqual(voicePeers(scope, c.id, members), [])
  assert.deepEqual(voicePeers(scope, a.id, members), [{ ...b, position: { x: .6, y: .2, z: 0 } }])
  listener.yaw = Math.PI / 2
  const position = voicePeers(scope, a.id, members)[0].position!
  assert.ok(Math.abs(position.x) < 1e-12)
  assert.equal(position.z, -.6)
  speaker.y = 5
  assert.deepEqual(voicePeers(scope, a.id, members), [])
  assert.deepEqual(voicePeers(scope, b.id, members), [])
})
