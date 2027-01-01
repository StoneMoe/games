import assert from 'node:assert/strict'
import test from 'node:test'
import { issueTurn, TURN_TTL } from '../server/turn.ts'
import { handleVoice, syncVoice, type VoiceState } from '../server/voice.ts'
import type { VoiceEvent, VoiceRequest } from '../shared/voice.ts'

const env = {
  TURN_KEY_ID: 'test-key', TURN_KEY_API_TOKEN: 'test-issuer',
  TURN_ACCOUNT_ID: 'test-account', TURN_ANALYTICS_TOKEN: 'test-reader',
}
const urls = ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp']

function usage(bytes?: number) {
  const callsTurnUsageAdaptiveGroups = bytes === undefined ? [] : [{ sum: { egressBytes: bytes } }]
  return { data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups }] } } }
}

test('TURN · 只缓存账号用量，按语音会话签发并过滤凭据，跨 UTC 日期重新检查额度', async t => {
  let now = Date.parse('2027-01-01T23:59:55Z')
  t.mock.method(Date, 'now', () => now)
  const reports = [usage(), usage(800_000_000_000)]
  const calls: { url: string; auth: string; body: object }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    calls.push({ url, auth: new Headers(init.headers).get('Authorization')!, body })
    if (url.endsWith('/graphql')) return Response.json(reports.shift())
    return Response.json({ iceServers: [
      { urls: ['stun:stun.cloudflare.com:3478'] },
      {
        urls: [...urls, 'turn:turn.cloudflare.com.example:3478', 'stun:stun.cloudflare.com:3478'],
        username: body.customIdentifier, credential: 'short-lived', internal: 'private',
      },
    ] }, { status: 201 })
  })
  for (const session of ['a', 'b']) {
    assert.deepEqual(await issueTurn(env, session), [{ urls, username: session, credential: 'short-lived' }])
    assert.deepEqual(calls.at(-1), {
      url: 'https://rtc.live.cloudflare.com/v1/turn/keys/test-key/credentials/generate-ice-servers',
      auth: 'Bearer test-issuer', body: { ttl: TURN_TTL, customIdentifier: session },
    })
  }
  assert.equal(calls.length, 3)
  assert.equal(calls[0].auth, 'Bearer test-reader')
  assert.match((calls[0].body as { query: string }).query, /date_geq: "2026-12-02".*date_leq: "2027-01-01"/)
  now += 5000
  assert.equal(await issueTurn(env, 'a'), null)
  assert.equal(calls.length, 4)
})

test('TURN · 配置不全、用量异常或超限时不调用签发接口', async t => {
  const reports = [
    Response.json({ ...usage(), errors: [{ message: '无权限' }] }),
    Response.json({ data: { viewer: { accounts: [] } } }),
    Response.json(usage(800_000_000_001)),
    Response.json(usage(), { status: 503 }),
  ]
  const requests = t.mock.method(globalThis, 'fetch', async () => reports.shift())
  assert.equal(await issueTurn({ ...env, TURN_ANALYTICS_TOKEN: undefined }, 'a'), null)
  assert.equal(requests.mock.callCount(), 0)
  for (const account of ['partial', 'missing', 'over', 'failed']) {
    assert.equal(await issueTurn({ ...env, TURN_ACCOUNT_ID: account }, 'a'), null)
  }
  assert.equal(requests.mock.callCount(), 4)
})

function participant(id: string) {
  const replies: VoiceEvent[] = []
  let state: (VoiceState & { id: string }) | null = { id, turnSource: 'local' }
  const ws = {
    readyState: WebSocket.OPEN,
    serializeAttachment(value: typeof state) { state = structuredClone(value) },
    deserializeAttachment() { return structuredClone(state) },
    send(message: string) { replies.push(JSON.parse(message)) },
  } as unknown as WebSocket
  return { ws, replies }
}

test('TURN · 双方协商后只向申请者签发一次，续期时重新核对通话范围和座位', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const limit = t.mock.fn(async () => ({ success: true }))
  const config = { ...env, TURN_ACCOUNT_ID: 'room', TURN_LIMIT: { limit } }
  const servers = [{ urls, username: 'user', credential: 'short-lived' }]
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(url.endsWith('/graphql') ? usage(100) : { iceServers: servers }))
  const a = participant('a'), b = participant('b')
  const sockets = [a.ws, b.ws]
  const scope = { mode: 'team' as const, teams: { a: '红', b: '红' } }
  function send(ws: WebSocket, message: VoiceRequest) {
    return handleVoice(ws, ws.deserializeAttachment(), message, scope, sockets, config)
  }
  for (const ws of sockets) send(ws, { type: 'voice', action: 'join', mode: 'team' })
  const self = a.ws.deserializeAttachment().voice.session
  const to = b.ws.deserializeAttachment().voice.session
  const request = () => send(a.ws, { type: 'voice', action: 'turn', self, to })
  const sdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'
  function describe(ws: WebSocket, target: string) {
    const type = ws.deserializeAttachment().voice.session < target ? 'offer' : 'answer'
    send(ws, { type: 'voice', action: 'signal', to: target, signal: { type, sdp } })
  }
  describe(a.ws, to)
  await request()
  assert.equal(limit.mock.callCount(), 0)
  describe(b.ws, self)
  await Promise.all([request(), request()])
  await request()
  assert.equal(limit.mock.callCount(), 1)
  const issued = (event: VoiceEvent) => event.action === 'turn' && event.iceServers
  assert.deepEqual(a.replies.filter(issued), [{ type: 'voice', action: 'turn', self, to, iceServers: servers, ttl: TURN_TTL }])
  assert.equal(b.replies.some(issued), false)

  now += 13 * 60_000
  const renewing = Promise.all([request(), request()])
  scope.teams.b = '蓝'
  syncVoice(scope, sockets)
  await renewing
  assert.equal(limit.mock.callCount(), 2)
  scope.teams.b = '红'
  syncVoice(scope, sockets)
  now += 60_000
  await request()
  assert.equal(limit.mock.callCount(), 2)
  describe(a.ws, to)
  describe(b.ws, self)
  const pending = request()
  a.ws.serializeAttachment(null) // 另一页面接管座位。
  await pending
  assert.equal(limit.mock.callCount(), 3)
  assert.equal(a.replies.filter(issued).length, 1)
})
