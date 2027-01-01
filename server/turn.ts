import type { TurnServer } from '../shared/voice.ts'

export type TurnEnv = {
  TURN_KEY_ID?: string
  TURN_KEY_API_TOKEN?: string
  TURN_ACCOUNT_ID?: string
  TURN_ANALYTICS_TOKEN?: string
}

export const TURN_TTL = 900 // 秒
const DAY = 86_400_000
// 统计有延迟，账号下其他 Realtime 服务也可能消耗免费额度。
const EGRESS_LIMIT = 800_000_000_000
let budget: { account: string; until: number; available: boolean } | undefined

async function post<T>(url: string, token: string, body: object) {
  const response = await fetch(url, {
    // 当前 Worker 兼容日期支持 manual。下面的 ok 检查会拒绝重定向，避免转发令牌。
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(4000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Cloudflare 请求失败')
  return response.json<T>()
}

type UsageReport = {
  errors?: unknown[] | null
  data: { viewer: { accounts: { callsTurnUsageAdaptiveGroups: { sum: { egressBytes: number } }[] }[] } }
}

async function underBudget(account: string, token: string) {
  const now = Date.now()
  if (budget?.account === account && budget.until > now) return budget.available
  // 账期起点因账号而异。按包含今天的最近 31 个 UTC 自然日汇总整个账号的 TURN 用量。
  const date = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  const query = `{
    viewer {
      accounts(filter: { accountTag: ${JSON.stringify(account)} }) {
        callsTurnUsageAdaptiveGroups(limit: 1, filter: {
          date_geq: "${date(now - 30 * DAY)}", date_leq: "${date(now)}"
        }) { sum { egressBytes } }
      }
    }
  }`
  const report = await post<UsageReport>('https://api.cloudflare.com/client/v4/graphql', token, { query })
  if (report.errors?.length) return false
  const rows = report.data.viewer.accounts[0].callsTurnUsageAdaptiveGroups
  if (!Array.isArray(rows)) return false
  const bytes = rows.length ? rows[0].sum.egressBytes : 0
  const available = Number.isSafeInteger(bytes) && bytes >= 0 && bytes < EGRESS_LIMIT
  const until = Math.min(now + 60_000, now - now % DAY + DAY)
  budget = { account, until, available }
  return available
}

function turnServers(servers: Partial<TurnServer>[]) {
  const result = []
  for (const { urls, username, credential } of servers) {
    if (typeof username !== 'string' || !username) continue
    if (typeof credential !== 'string' || !credential) continue
    const relay = urls?.filter(url => typeof url === 'string'
      && /^turns?:turn\.cloudflare\.com:(3478|5349|443|80)(\?transport=(tcp|udp))?$/.test(url))
    if (relay?.length) result.push({ urls: relay, username, credential })
  }
  return result.length ? result : null
}

export async function issueTurn(env: TurnEnv, session: string): Promise<TurnServer[] | null> {
  const { TURN_KEY_ID: key, TURN_KEY_API_TOKEN: secret, TURN_ACCOUNT_ID: account, TURN_ANALYTICS_TOKEN: token } = env
  if (!key || !secret || !account || !token) return null
  try {
    if (!await underBudget(account, token)) return null
    const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${key}/credentials/generate-ice-servers`
    const { iceServers } = await post<{ iceServers: Partial<TurnServer>[] }>(url, secret, {
      ttl: TURN_TTL, customIdentifier: session,
    })
    return turnServers(iceServers)
  } catch {
    // 用量不明或无法签发时暂停中继，其他直连继续通话。
    return null
  }
}
