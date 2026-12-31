import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { TestContext } from 'node:test'
import { URL } from 'node:url'
import type { D1Database } from '@cloudflare/workers-types'

// 只适配 D1 的调用方式。迁移和业务查询都交给 SQLite 执行。
export function database(t: TestContext) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const migrations = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(name, migrations), 'utf8'))
  }
  const DB = {
    prepare(sql: string) {
      const statement = db.prepare(sql)
      return {
        first: async () => statement.get() ?? null,
        bind(...values: SQLInputValue[]) {
          return {
            first: async () => statement.get(...values) ?? null,
            all: async () => ({ results: statement.all(...values) }),
          }
        },
      }
    },
    batch: (statements: { all: () => Promise<unknown> }[]) => Promise.all(statements.map(s => s.all())),
  } as unknown as D1Database
  return { db, DB }
}
