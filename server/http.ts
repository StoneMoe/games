export const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i

export class RequestError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function digest(text: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

export async function tokenHash(request: Request): Promise<string | null> {
  const auth = request.headers.get('Authorization')
  if (!auth) return null
  const token = auth.match(/^Bearer (.+)$/i)?.[1]
  if (!token || !uuid.test(token)) throw new RequestError(401, '凭据无效，请检查此设备的本地数据')
  return Array.from(await digest(token.toLowerCase()), b => b.toString(16).padStart(2, '0')).join('')
}

export async function readBody(request: Request, limit: number): Promise<Record<string, unknown>> {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, '请使用 JSON 提交数据')
  }
  const reader = request.body?.getReader()
  if (!reader) throw new RequestError(400, '缺少提交内容')
  const decoder = new TextDecoder()
  let size = 0, raw = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      throw new RequestError(413, '提交内容过大')
    }
    raw += decoder.decode(value, { stream: true })
  }
  try {
    const body = JSON.parse(raw + decoder.decode())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body
  } catch { /* report the same validation error for all malformed payloads */ }
  throw new RequestError(400, '提交格式无效')
}
