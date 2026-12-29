import { isWordPackGame, type PackGameId } from '../shared/catalog.ts'
import {
  limits, statusText, type PackDetail, type PackInput, type PackList, type PackSummary, type WorkshopSettings,
} from '../shared/workshop.ts'

interface WorkshopEnv {
  DB: D1Database
  PUBLISH_LIMIT?: RateLimit
  ADMIN_LIMIT?: RateLimit
  WORKSHOP_ADMIN_TOKEN?: string
}

const path = '/api/workshop/packs'
const adminPath = '/api/workshop/admin'
const settingsPath = '/api/workshop/settings'
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i
const columns = `id, game_id AS gameId, kind, title, author, description,
  item_count AS count, revision, updated_at AS updatedAt, owner_hash AS ownerHash`
const publishedRevision = `CASE WHEN status = 'published' THEN revision ELSE json_extract(previous, '$.revision') END`
const latestColumns = `${columns}, status, reason, manual_only AS manualOnly, ${publishedRevision} AS publishedRevision`
type Row = Omit<PackSummary, 'mine' | 'manualOnly'> & { ownerHash: string; manualOnly?: number }
type DetailRow = Row & { payload: string }
type Source = 'public' | 'author' | 'admin'

class WorkshopError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function missing() {
  return new WorkshopError(404, '未找到这个词包，可能已被删除或下架')
}
function conflict() {
  return new WorkshopError(409, '词包状态已发生变化，请刷新后再试')
}
function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function digest(text: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

async function authorHash(request: Request): Promise<string | null> {
  const auth = request.headers.get('Authorization')
  if (!auth) return null
  const token = auth.match(/^Bearer (.+)$/i)?.[1]
  if (!token || !uuid.test(token)) throw new WorkshopError(401, '管理凭据无效，请检查此设备的本地数据')
  return Array.from(await digest(token.toLowerCase()), b => b.toString(16).padStart(2, '0')).join('')
}

async function requireAdmin(request: Request, env: WorkshopEnv) {
  const origin = request.headers.get('Origin')
  const site = request.headers.get('Sec-Fetch-Site')
  if ((origin && origin !== new URL(request.url).origin) || (site && site !== 'same-origin')) {
    throw new WorkshopError(403, '请在本站打开管理页面')
  }
  const secret = env.WORKSHOP_ADMIN_TOKEN
  if (!secret || !/^[!-~]{32,}$/.test(secret)) {
    throw new WorkshopError(503, '尚未配置有效的工坊管理口令')
  }
  const supplied = request.headers.get('X-Workshop-Admin')
  if (supplied) {
    const [actual, expected] = await Promise.all([digest(supplied), digest(secret)])
    if (crypto.subtle.timingSafeEqual(actual, expected)) return
  }
  if (env.ADMIN_LIMIT) {
    const { success } = await env.ADMIN_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })
    if (!success) throw new WorkshopError(429, '尝试次数过多，请稍后再试')
  }
  throw new WorkshopError(401, '工坊管理口令无效')
}

function summary({ ownerHash, manualOnly, ...item }: Row, hash: string | null): PackSummary {
  return { ...item, ...(manualOnly ? { manualOnly:true } : {}), mine: hash === ownerHash }
}

function detail({ payload, ...row }: DetailRow, hash: string | null): PackDetail {
  return { ...summary(row, hash), words: JSON.parse(payload).words }
}

// Rooms and public detail requests see only releases from the selected game.
export async function loadPack(db: D1Database, id: string, gameId: PackGameId, hash: string | null = null): Promise<PackDetail | null> {
  if (typeof id !== 'string' || !uuid.test(id) || !isWordPackGame(gameId)) return null
  const row = await db.prepare(`SELECT ${columns}, payload FROM workshop_public
    WHERE id = ? AND game_id = ? AND kind = 'word-pack'`).bind(id, gameId).first<DetailRow>()
  return row ? detail(row, hash) : null
}

async function latest(db: D1Database, id: string, gameId: PackGameId, hash: string | null) {
  const row = await db.prepare(`SELECT ${latestColumns}, payload FROM workshop_items
    WHERE id = ? AND game_id = ? AND kind = 'word-pack' AND (? IS NULL OR owner_hash = ?)`)
    .bind(id, gameId, hash, hash).first<DetailRow>()
  if (!row) throw missing()
  return detail(row, hash)
}

function pageNumber(value: string | null, fallback: number, max: number): number {
  if (value === null) return fallback
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max) throw new WorkshopError(400, '页码或每页数量无效')
  return Number(value)
}

async function list(db: D1Database, gameId: PackGameId, params: URLSearchParams, source: Source, hash: string | null): Promise<PackList> {
  const page = pageNumber(params.get('page'), 1, 1_000_000)
  const limit = pageNumber(params.get('limit'), 9, 30)
  const q = params.get('q')?.trim().normalize('NFKC')
  const filters = ['game_id = ?', 'kind = ?']
  const args = [gameId, 'word-pack']
  if (params.has('kind') && params.get('kind') !== 'word-pack') throw new WorkshopError(400, '不支持的内容类型')
  if (source === 'author') {
    if (!hash) throw new WorkshopError(401, '需要此设备的管理凭据')
    filters.push('owner_hash = ?')
    args.push(hash)
  }
  const status = params.get('status')
  if (source === 'admin' && status && status !== 'all') {
    if (!Object.hasOwn(statusText, status)) throw new WorkshopError(400, '筛选状态无效')
    filters.push('status = ?')
    args.push(status)
  }
  if (q) {
    if ([...q].length > 80) throw new WorkshopError(400, '搜索内容最多 80 字')
    filters.push(`instr(lower(title || char(10) || author || char(10) || description), lower(?)) > 0`)
    args.push(q)
  }
  // Keep the count and current page consistent even during concurrent edits.
  const from = `FROM ${source === 'public' ? 'workshop_public' : 'workshop_items'} WHERE ${filters.join(' AND ')}`
  const select = source === 'public' ? columns : latestColumns
  const [count, pageRows] = await db.batch([
    db.prepare(`SELECT count(*) AS total ${from}`).bind(...args),
    db.prepare(`SELECT ${select} ${from} ORDER BY updated_at DESC, id LIMIT ? OFFSET ?`)
      .bind(...args, limit, (page - 1) * limit),
  ])
  return {
    total: (count.results[0] as { total: number }).total,
    items: (pageRows.results as Row[]).map(row => summary(row, hash)),
  }
}

function text(value: unknown, name: string, max: number, optional = false) {
  if (typeof value !== 'string') throw new WorkshopError(400, `请填写${name}`)
  const cleaned = value.normalize('NFKC').trim()
  if ((!optional && !cleaned) || [...cleaned].length > max || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(cleaned)) {
    throw new WorkshopError(400, `${name}需为${optional ? 0 : 1} 至 ${max} 个可见字符`)
  }
  return cleaned
}

function validate(body: Record<string, unknown>, gameId: PackGameId): PackInput {
  const { kind, words } = body
  if (body.gameId !== gameId || kind !== 'word-pack') throw new WorkshopError(400, '游戏与内容类型不匹配')
  if (!Array.isArray(words) || words.length < limits.min || words.length > limits.max) {
    throw new WorkshopError(400, `词包需要 ${limits.min} 至 ${limits.max} 个词`)
  }
  const normalized = words.map(word => text(word, '每个词', limits.word))
  if (new Set(normalized.map(word => word.toLowerCase())).size !== normalized.length) {
    throw new WorkshopError(400, '词包里有重复的词，请检查后再发布')
  }
  return {
    gameId, kind, words: normalized,
    title: text(body.title, '标题', limits.title),
    author: text(body.author, '作者名', limits.author),
    description: text(body.description ?? '', '简介', limits.description, true),
  }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new WorkshopError(415, '请使用 JSON 提交词包')
  }
  const reader = request.body?.getReader()
  if (!reader) throw new WorkshopError(400, '请填写词包内容')
  const decoder = new TextDecoder()
  let size = 0, raw = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 32768) {
      await reader.cancel()
      throw new WorkshopError(413, '提交的词包过大')
    }
    raw += decoder.decode(value, { stream: true })
  }
  try {
    const body = JSON.parse(raw + decoder.decode())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body
  } catch { /* report the same validation error for all malformed payloads */ }
  throw new WorkshopError(400, '词包格式无效')
}

function revision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new WorkshopError(400, '请提供作品版本号')
  }
  return value
}

async function settings(request: Request, db: D1Database, gameId: PackGameId, admin: boolean): Promise<Response> {
  let stmt: D1PreparedStatement
  if (request.method === 'GET') {
    stmt = db.prepare('SELECT accepting, auto_approve FROM workshop_settings WHERE game_id = ?').bind(gameId)
  } else if (admin && request.method === 'PUT') {
    const { accepting, autoApprove } = await readBody(request)
    if (typeof accepting !== 'boolean' || typeof autoApprove !== 'boolean') throw new WorkshopError(400, '请确认两个工坊开关的状态')
    stmt = db.prepare(`INSERT INTO workshop_settings (game_id, accepting, auto_approve) VALUES (?, ?, ?)
      ON CONFLICT(game_id) DO UPDATE SET accepting = excluded.accepting, auto_approve = excluded.auto_approve
      RETURNING accepting, auto_approve`).bind(gameId, Number(accepting), Number(autoApprove))
  } else {
    throw new WorkshopError(405, '不支持此操作')
  }
  const row = await stmt.first<{ accepting: number; auto_approve: number }>()
  if (!row && request.method === 'GET') return json({ accepting: true, autoApprove: false } satisfies WorkshopSettings)
  if (!row) throw new WorkshopError(503, '工坊开关暂不可用')
  return json({ accepting: !!row.accepting, autoApprove: !!row.auto_approve } satisfies WorkshopSettings)
}

async function review(db: D1Database, id: string, gameId: PackGameId, request: Request) {
  const body = await readBody(request)
  const action = body.action
  if (action !== 'approve' && action !== 'reject' && action !== 'hide') throw new WorkshopError(400, '审核操作无效')
  const reason = text(body.reason ?? '', '审核说明', 120, true)
  // A rejected draft retains the last published content. Hiding withdraws that
  // release as well and requires explicit approval for all future submissions.
  const transitions = {
    approve: { set: `status = 'published', previous = NULL, manual_only = 0`, guard: `status != 'published'` },
    reject: { set: `status = 'rejected'`, guard: `status = 'pending'` },
    hide: { set: `status = 'hidden', previous = NULL, manual_only = 1`, guard: `(${publishedRevision}) IS NOT NULL` },
  }
  const { set, guard } = transitions[action]
  const row = await db.prepare(`UPDATE workshop_items SET ${set}, reason = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND game_id = ? AND kind = 'word-pack' AND revision = ? AND ${guard} RETURNING ${latestColumns}, payload`)
    .bind(action === 'approve' ? '' : reason, Date.now(), id, gameId, revision(body.revision)).first<DetailRow>()
  if (row) return json(detail(row, null))
  await latest(db, id, gameId, null) // Distinguish deletion from a stale decision.
  throw conflict()
}

// Check the current settings inside each SQL statement so an in-flight request
// cannot bypass a policy change between reading the settings and writing the pack.
const auto = `(manual_only = 0 AND EXISTS (SELECT 1 FROM workshop_settings
  WHERE game_id = workshop_items.game_id AND auto_approve = 1))`
const snapshot = `json_object('title', title, 'author', author, 'description', description,
  'count', item_count, 'payload', payload, 'revision', revision, 'updatedAt', updated_at)`

async function save(request: Request, env: WorkshopEnv, id: string | null, gameId: PackGameId, hash: string) {
  if (env.PUBLISH_LIMIT) {
    const { success } = await env.PUBLISH_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })
    if (!success) throw new WorkshopError(429, '操作太频繁，请稍后再试')
  }
  if (request.method === 'DELETE') {
    const version = revision(Number(new URL(request.url).searchParams.get('revision')))
    const removed = await env.DB.prepare(`DELETE FROM workshop_items
      WHERE id = ? AND game_id = ? AND kind = 'word-pack' AND owner_hash = ? AND revision = ? RETURNING id`)
      .bind(id, gameId, hash, version).first()
    if (removed) return json({ ok: true })
  } else {
    const body = await readBody(request)
    const pack = validate(body, gameId)
    const fields = [pack.title, pack.author, pack.description, pack.words.length,
      JSON.stringify({ words: pack.words }), Date.now()]
    const stmt = id === null
      ? env.DB.prepare(`INSERT INTO workshop_items
          (id, game_id, kind, owner_hash, title, author, description, item_count, payload, updated_at, status)
          SELECT ?, game_id, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN auto_approve = 1 THEN 'published' ELSE 'pending' END
          FROM (SELECT ? AS game_id) LEFT JOIN workshop_settings USING (game_id)
          WHERE COALESCE(accepting, 1) = 1 RETURNING ${latestColumns}, payload`)
          .bind(crypto.randomUUID(), pack.kind, hash, ...fields, gameId)
      : env.DB.prepare(`UPDATE workshop_items SET title = ?, author = ?, description = ?,
          item_count = ?, payload = ?, updated_at = ?, revision = revision + 1, reason = '',
          previous = CASE WHEN ${auto} THEN NULL WHEN status = 'published' THEN ${snapshot} ELSE previous END,
          status = CASE WHEN ${auto} THEN 'published' ELSE 'pending' END
          WHERE id = ? AND game_id = ? AND kind = ? AND owner_hash = ? AND revision = ?
          RETURNING ${latestColumns}, payload`)
          .bind(...fields, id, pack.gameId, pack.kind, hash, revision(body.revision))
    const row = await stmt.first<DetailRow>()
    if (row) return json(detail(row, hash), id === null ? 201 : 200)
  }
  if (id === null) throw new WorkshopError(403, '工坊暂不接收新作品，已有作品仍可编辑')
  const current = await env.DB.prepare(`SELECT owner_hash AS ownerHash, status, previous IS NOT NULL AS hasRelease
    FROM workshop_items WHERE id = ? AND game_id = ? AND kind = 'word-pack'`).bind(id, gameId)
    .first<{ ownerHash: string; status: string; hasRelease: number }>()
  if (!current) throw missing()
  if (current.ownerHash !== hash) {
    if (current.status !== 'published' && !current.hasRelease) throw missing()
    throw new WorkshopError(403, '只有发布者可以修改这个词包')
  }
  throw conflict()
}

async function handle(request: Request, env: WorkshopEnv) {
  const { pathname, searchParams } = new URL(request.url)
  const admin = pathname.startsWith(adminPath + '/')
  if (admin) await requireAdmin(request, env)
  else if (request.headers.has('X-Workshop-Admin')) throw new WorkshopError(400, '请仅在管理接口使用管理口令')
  const gameId = searchParams.get('gameId')
  if (!isWordPackGame(gameId) || searchParams.getAll('gameId').length !== 1) {
    throw new WorkshopError(400, '请选择一个支持词包的游戏')
  }
  if (pathname === settingsPath || pathname === adminPath + '/settings') return settings(request, env.DB, gameId, admin)

  const base = admin ? adminPath + '/packs' : path
  const id = pathname === base ? null : pathname.slice(base.length + 1)
  if (id !== null && (!pathname.startsWith(base + '/') || !uuid.test(id))) throw missing()
  const hash = admin ? null : await authorHash(request)
  if (request.method === 'GET') {
    const source = admin ? 'admin' : searchParams.get('mine') === '1' ? 'author' : 'public'
    if (source === 'author' && !hash) throw new WorkshopError(401, '需要此设备的管理凭据')
    if (id === null) return json(await list(env.DB, gameId, searchParams, source, hash))
    if (source !== 'public') return json(await latest(env.DB, id, gameId, hash))
    const pack = await loadPack(env.DB, id, gameId, hash)
    if (!pack) throw missing()
    return json(pack)
  }
  if (admin) {
    if (id !== null && request.method === 'POST') return review(env.DB, id, gameId, request)
    throw new WorkshopError(405, '不支持此操作')
  }
  if (id === null ? request.method !== 'POST' : !['PUT', 'DELETE'].includes(request.method)) {
    throw new WorkshopError(405, '不支持此操作')
  }
  if (!hash) throw new WorkshopError(401, '请使用此设备的管理凭据')
  return save(request, env, id, gameId, hash)
}

export async function workshop(request: Request, env: WorkshopEnv): Promise<Response> {
  try {
    return await handle(request, env)
  } catch (error) {
    if (error instanceof WorkshopError) return json({ message: error.message }, error.status)
    console.error('Workshop request failed', error instanceof Error ? error.name : 'unknown')
    return json({ message: '创意工坊暂时无法访问，请稍后再试' }, 503)
  }
}
