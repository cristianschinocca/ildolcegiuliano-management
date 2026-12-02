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
    const { migrateMenu } = await import('../server/menu/menu-migration.js')
    await migrateMenu()
    const { getMigrations } = await import('better-auth/db/migration')
    const setupAuth = authModule.createAuth(true)
    await (await getMigrations(setupAuth.options)).runMigrations()
    await migrateMenu()
    await migrateMenu()
    const email = `session-${randomUUID()}@example.com`
    const password = 'temporary-session-test-password'
    await setupAuth.api.signUpEmail({ body: { email, password, name: 'Prueba' } })
    await pool.query(`UPDATE "user" SET team_role = 'owner' WHERE email = $1`, [email])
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
    const oldLogin = await setupAuth.api.signInEmail({ body: { email, password }, returnHeaders: true })
    const oldCookie = oldLogin.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    await pool.query(`UPDATE "session" SET "updatedAt" = now() - interval '25 hours', "expiresAt" = now() + interval '6 days' WHERE "userId" = $1`, [oldLogin.response.user.id])
    await pool.query('DELETE FROM menu_schema_migrations WHERE version = 9')
    await migrateMenu()
    assert.equal((await fetch(`${api}/api/admin/menu`, { headers: { Cookie: oldCookie } })).status, 401)

    const activeLogin = await setupAuth.api.signInEmail({ body: { email, password }, returnHeaders: true })
    const activeCookie = activeLogin.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    const initial = await pool.query(`SELECT "expiresAt" FROM "session" WHERE "userId" = $1 AND "expiresAt" > now()`, [activeLogin.response.user.id])
    assert.ok(new Date(initial.rows[0].expiresAt).getTime() - Date.now() <= 86_400_000)
    await pool.query(`UPDATE "session" SET "updatedAt" = now() - interval '2 hours', "expiresAt" = now() + interval '22 hours' WHERE "userId" = $1 AND "expiresAt" > now()`, [activeLogin.response.user.id])
    for (const path of ['/api/admin/menu', '/api/admin/team/me']) {
      const response = await fetch(`${api}${path}`, { headers: { Cookie: activeCookie } })
      assert.equal(response.status, 200)
      assert.ok(response.headers.getSetCookie().some(cookie => cookie.includes('session_token=')))
      const renewed = await pool.query(`SELECT "expiresAt" FROM "session" WHERE "userId" = $1 AND "expiresAt" > now()`, [activeLogin.response.user.id])
      assert.ok(new Date(renewed.rows[0].expiresAt).getTime() - Date.now() > 23 * 60 * 60 * 1000)
    }
    await pool.query(`UPDATE "session" SET "expiresAt" = now() - interval '1 second' WHERE "userId" = $1`, [activeLogin.response.user.id])
    assert.equal((await fetch(`${api}/api/admin/menu`, { headers: { Cookie: activeCookie } })).status, 401)
    for (let index = 0; index < 5; index++) {
      const login = await post('/api/auth/sign-in/email', { email, password })
      assert.equal(login.status, 200)
      cookies.push(sessionCookie(login))
    }
    // Retenemos el bloqueo del trigger para que los tres ingresos superen la comprobación previa.
    const blocker = await pool.connect()
    let simultaneous: Response[]
    try {
      await blocker.query('SELECT pg_advisory_lock(94721004)')
      const requests = Promise.all(Array.from({ length: 3 }, () => post('/api/auth/sign-in/email', { email: otherEmail, password })))
      const deadline = Date.now() + 10_000
      let waiting = 0
      while (Date.now() < deadline) {
        const result = await pool.query(`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory' AND lower(query) LIKE '%insert into%session%'`)
        waiting = result.rows[0].count
        if (waiting >= 3) break
        await new Promise(resolve => setTimeout(resolve, 25))
      }
      assert.equal(waiting, 3, 'Los ingresos no alcanzaron simultáneamente el trigger')
      await blocker.query('SELECT pg_advisory_unlock(94721004)')
      simultaneous = await requests
    } finally {
      await blocker.query('SELECT pg_advisory_unlock_all()')
      blocker.release()
    }
    assert.equal(simultaneous.filter(result => result.status === 200).length, 1)
    assert.ok(simultaneous.every(result => result.status === 200 || result.status === 409), `Estados inesperados: ${simultaneous.map(result => result.status).join(', ')}`)
    for (const response of simultaneous.filter(result => result.status === 409)) assert.equal((await response.json() as { code: string }).code, 'SESSION_LIMIT_REACHED')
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
