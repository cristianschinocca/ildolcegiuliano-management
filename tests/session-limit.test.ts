import 'dotenv/config'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { Pool } from 'pg'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl || !['localhost', '127.0.0.1', '[::1]', '::1'].includes(new URL(databaseUrl).hostname)) throw new Error('Las pruebas requieren una base local.')
const root = new Pool({ connectionString: databaseUrl })
const schema = `session_test_${randomUUID().replaceAll('-', '')}`

test('limita sesiones activas globales y permite reemplazarlas de forma segura', { timeout: 120_000 }, async () => {
  await root.query(`CREATE SCHEMA "${schema}"`)
  const isolated = new URL(databaseUrl)
  isolated.searchParams.set('options', `-c search_path=${schema}`)
  process.env.DATABASE_URL = isolated.toString()
  process.env.APP_ORIGIN = 'http://localhost:5173'
  let pool: Pool | undefined
  let server: ReturnType<ReturnType<typeof import('../server/app.js')['createApp']>['listen']> | undefined
  try {
    const authModule = await import('../server/auth.js')
    pool = authModule.pool
    assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema)
    const { migrateMenu } = await import('../server/menu-migration.js')
    await migrateMenu()
    const { getMigrations } = await import('better-auth/db/migration')
    const setupAuth = authModule.createAuth(true)
    await (await getMigrations(setupAuth.options)).runMigrations()
    await migrateMenu()
    await migrateMenu()
    const email = `session-${randomUUID()}@example.com`
    const password = 'temporary-session-test-password'
    await setupAuth.api.signUpEmail({ body: { email, password, name: 'Prueba' } })
    const otherEmail = `other-${randomUUID()}@example.com`
    await setupAuth.api.signUpEmail({ body: { email: otherEmail, password, name: 'Otra cuenta' } })
    server = (await import('../server/app.js')).createApp().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const api = `http://127.0.0.1:${address.port}`
    const post = (path: string, body: object, cookie?: string) => fetch(`${api}${path}`, { method: 'POST', headers: { Origin: process.env.APP_ORIGIN!, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
    const cookies: string[] = []
    function sessionCookie(response: Response) { return response.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ') }
    for (let index = 0; index < 5; index++) {
      const login = await post('/api/auth/sign-in/email', { email, password })
      assert.equal(login.status, 200)
      cookies.push(sessionCookie(login))
    }
    const simultaneous = await Promise.all(Array.from({ length: 3 }, () => post('/api/auth/sign-in/email', { email: otherEmail, password })))
    assert.equal(simultaneous.filter(result => result.status === 200).length, 1)
    assert.ok(simultaneous.every(result => result.status === 200 || result.status === 409), `Estados inesperados: ${simultaneous.map(result => result.status).join(', ')}`)
    const accepted = simultaneous.find(result => result.status === 200)!
    cookies.push(sessionCookie(accepted))
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM "session" WHERE "expiresAt" > now()')).rows[0].count, 6)
    const rejected = await post('/api/auth/sign-in/email', { email, password })
    assert.equal(rejected.status, 409)
    assert.equal((await rejected.json() as { code: string }).code, 'SESSION_LIMIT_REACHED')
    assert.equal((await post('/api/auth/sign-out', {}, cookies[0])).status, 200)
    const replacement = await post('/api/auth/sign-in/email', { email, password })
    assert.equal(replacement.status, 200)
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM "session" WHERE "expiresAt" > now()')).rows[0].count, 6)
    const change = await post('/api/auth/change-password', { currentPassword: password, newPassword: 'another-temporary-password', revokeOtherSessions: true }, cookies[1])
    assert.equal(change.status, 200)
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM "session" WHERE "expiresAt" > now()')).rows[0].count, 2)
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()))
    if (pool) await pool.end()
    await root.query(`DROP SCHEMA "${schema}" CASCADE`)
    await root.end()
  }
})
