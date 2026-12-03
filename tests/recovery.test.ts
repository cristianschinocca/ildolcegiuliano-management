import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer as createHttpServer, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { spawn, type ChildProcess } from 'node:child_process'
import { test } from 'node:test'
import { Pool } from 'pg'
import { chromium, expect } from '@playwright/test'

const url = process.env.DATABASE_URL
if (!url || !['localhost', '127.0.0.1', '[::1]', '::1'].includes(new URL(url).hostname)) throw new Error('Las pruebas requieren PostgreSQL local.')
const root = new Pool({ connectionString: url })
const schema = `recovery_test_${randomUUID().replaceAll('-', '')}`

async function freePort() {
  const socket = createNetServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const address = socket.address()
  assert.ok(address && typeof address !== 'string')
  await new Promise<void>((resolve, reject) => socket.close(error => error ? reject(error) : resolve()))
  return address.port
}
test('recupera el acceso con código por Resend y cierra sesiones', { timeout: 120_000 }, async () => {
  await root.query(`CREATE SCHEMA "${schema}"`)
  const emails: Array<{ to: string[]; text: string; html: string }> = []
  const mailServer = createHttpServer(async (req, res) => {
    if (req.method !== 'POST' || req.headers.authorization !== 'Bearer test-resend-key') { res.writeHead(403); res.end(); return }
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.from(chunk))
    emails.push(JSON.parse(Buffer.concat(chunks).toString()))
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id: 'test-email' }))
  }).listen(0, '127.0.0.1')
  await once(mailServer, 'listening')
  const mailAddress = mailServer.address()
  assert.ok(mailAddress && typeof mailAddress !== 'string')
  const isolated = new URL(url!)
  isolated.searchParams.set('options', `-c search_path=${schema}`)
  process.env.DATABASE_URL = isolated.toString()
  const frontPort = await freePort()
  process.env.APP_ORIGIN = `http://localhost:${frontPort}`
  process.env.NODE_ENV = 'test'
  process.env.RESEND_API_KEY = 'test-resend-key'
  process.env.RESEND_FROM_EMAIL = 'Prueba <verified@example.test>'
  process.env.RESEND_TEST_ENDPOINT = `http://127.0.0.1:${mailAddress.port}/emails`
  for (const key of ['BUNNY_STORAGE_ZONE', 'BUNNY_STORAGE_PASSWORD', 'BUNNY_STORAGE_REGION', 'BUNNY_TEST_ENDPOINT']) delete process.env[key]
  let pool: Pool | undefined
  let appServer: Server | undefined
  let vite: ChildProcess | undefined
  try {
    const authModule = await import('../server/auth.js')
    pool = authModule.pool
    assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema)
    const setup = authModule.createAuth(true)
    const { getMigrations } = await import('better-auth/db/migration')
    await (await getMigrations(setup.options)).runMigrations()
    await (await import('../server/menu/menu-migration.js')).migrateMenu()
    const email = `test-${randomUUID()}@example.com`
    const password = 'temporary-recovery-password'
    const owner = await setup.api.signUpEmail({ body: { email, password, name: 'Prueba' } })
    await pool.query('UPDATE "user" SET team_role = $1 WHERE id = $2', ['owner', owner.user.id])
    const employeeEmail = `employee-${randomUUID()}@example.com`
    await setup.api.signUpEmail({ body: { email: employeeEmail, password, name: 'Empleado' } })
    appServer = (await import('../server/app.js')).createApp().listen(0, '127.0.0.1')
    await once(appServer, 'listening')
    const address = appServer.address()
    assert.ok(address && typeof address !== 'string')
    const api = `http://127.0.0.1:${address.port}`
    const post = (path: string, body: object, cookie?: string) => fetch(`${api}${path}`, { method: 'POST', headers: { Origin: process.env.APP_ORIGIN!, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
    const session = await post('/api/auth/sign-in/email', { email, password })
    assert.equal(session.status, 200)
    const cookie = session.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    const unknown = await post('/api/auth/email-otp/request-password-reset', { email: 'inexistente@example.com' })
    assert.equal(unknown.status, 200)
    assert.equal(emails.length, 0)
    const employeeRequest = await post('/api/auth/email-otp/request-password-reset', { email: employeeEmail })
    assert.equal(employeeRequest.status, 200)
    assert.equal(emails.length, 0)
    const employeeReset = await post('/api/auth/email-otp/reset-password', { email: employeeEmail, otp: '000000', password: 'another-password-123' })
    const unknownReset = await post('/api/auth/email-otp/reset-password', { email: 'inexistente@example.com', otp: '000000', password: 'another-password-123' })
    assert.equal(employeeReset.status, 400)
    const deniedReset = await employeeReset.json()
    assert.deepEqual(deniedReset, await unknownReset.json())
    vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(frontPort), '--strictPort'], { env: { ...process.env, PORT: String(address.port) }, stdio: 'ignore' })
    for (let i = 0; i < 80; i++) {
      if (vite.exitCode !== null) throw new Error('El frontend de pruebas no inició.')
      try { if ((await fetch(process.env.APP_ORIGIN)).ok) break } catch { /* El servidor todavía está iniciando. */ }
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    const browser = await chromium.launch({ headless: true })
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 850 } })
      await page.goto(`${process.env.APP_ORIGIN}/login`)
      await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
      await page.getByLabel('Correo electrónico').fill(email)
      await page.getByRole('button', { name: 'Enviar código' }).click()
      await expect(page.getByRole('status')).toContainText('Si existe una cuenta')
      await expect.poll(() => emails.length).toBe(1)
      assert.deepEqual(emails[0].to, [email])
      assert.ok(emails[0].html.includes(`${process.env.APP_ORIGIN}/favicon.png`))
      assert.match(emails[0].html, /Recuperá tu acceso/)
      const code = emails[0].text.match(/código de recuperación es: (\d{6})/)?.[1]
      assert.ok(code)
      assert.ok(emails[0].html.includes(code))
      const verification = await pool!.query('SELECT value FROM verification WHERE identifier = $1', [`forget-password-otp-${email}`])
      assert.equal(verification.rowCount, 1)
      assert.ok(!verification.rows[0].value.includes(code))
      assert.equal((await post('/api/auth/sign-in/email-otp', { email, otp: code })).status, 404)
      assert.equal((await post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' })).status, 404)
      const wrongCode = code === '000000' ? '111111' : '000000'
      const wrongReset = await post('/api/auth/email-otp/reset-password', { email, otp: wrongCode, password: 'new-recovery-password-123' })
      assert.equal(wrongReset.status, 400)
      assert.deepEqual(await wrongReset.json(), deniedReset)
      await page.getByLabel('Código de recuperación').fill(code)
      await page.getByLabel('Nueva contraseña').fill('new-recovery-password-123')
      await page.getByLabel('Repetir contraseña').fill('new-recovery-password-123')
      await page.getByRole('button', { name: 'Actualizar contraseña' }).click()
      await expect(page.getByRole('status')).toContainText('Tu contraseña se actualizó')
      assert.equal((await fetch(`${api}/api/admin/team/me`, { headers: { Cookie: cookie } })).status, 401)
      assert.notEqual((await post('/api/auth/sign-in/email', { email, password })).status, 200)
      assert.equal((await post('/api/auth/sign-in/email', { email, password: 'new-recovery-password-123' })).status, 200)
      assert.notEqual((await post('/api/auth/email-otp/reset-password', { email, otp: code, password: 'another-password-123' })).status, 200)
      assert.equal((await post('/api/auth/email-otp/request-password-reset', { email })).status, 200)
      await expect.poll(() => emails.length).toBe(2)
      const expiredCode = emails[1].text.match(/código de recuperación es: (\d{6})/)?.[1]
      assert.ok(expiredCode)
      await pool!.query(`UPDATE verification SET "expiresAt" = now() - interval '1 minute' WHERE identifier = $1`, [`forget-password-otp-${email}`])
      assert.notEqual((await post('/api/auth/email-otp/reset-password', { email, otp: expiredCode, password: 'another-password-123' })).status, 200)
      assert.equal((await post('/api/auth/email-otp/request-password-reset', { email })).status, 200)
      await expect.poll(() => emails.length).toBe(3)
      const limitedCode = emails[2].text.match(/código de recuperación es: (\d{6})/)?.[1]
      assert.ok(limitedCode)
      const incorrect = limitedCode === '000000' ? '111111' : '000000'
      for (let attempt = 0; attempt < 5; attempt++) {
        await assert.rejects(() => authModule.auth.api.resetPasswordEmailOTP({ body: { email, otp: incorrect, password: 'another-password-123' } }))
      }
      await assert.rejects(() => authModule.auth.api.resetPasswordEmailOTP({ body: { email, otp: limitedCode, password: 'another-password-123' } }))
      assert.equal((await post('/api/auth/email-otp/request-password-reset', { email })).status, 429)
    } finally { await browser.close() }
  } finally {
    if (vite && vite.exitCode === null) { vite.kill('SIGTERM'); await once(vite, 'exit').catch(() => {}) }
    if (appServer) await new Promise<void>((resolve, reject) => appServer!.close(error => error ? reject(error) : resolve()))
    await new Promise<void>((resolve, reject) => mailServer.close(error => error ? reject(error) : resolve()))
    if (pool) await pool.end()
    await root.query(`DROP SCHEMA "${schema}" CASCADE`)
    await root.end()
  }
})
