import 'dotenv/config'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pool } from 'pg'

const origin = process.env.APP_ORIGIN ?? 'http://localhost:5173'
const parsedOrigin = new URL(origin)
if (!['localhost', '127.0.0.1'].includes(parsedOrigin.hostname)) throw new Error('Las pruebas de autenticación solo se ejecutan en local')
const email = process.env.TEST_AUTH_EMAIL
const password = process.env.TEST_AUTH_PASSWORD
if (!email || !password) throw new Error('Definí TEST_AUTH_EMAIL y TEST_AUTH_PASSWORD para ejecutar las pruebas')
const userEmail: string = email
const userPassword: string = password
const headers = { 'Content-Type': 'application/json', Origin: origin }

async function post(path: string, body: object, cookie?: string) {
  return fetch(`${origin}/api/auth${path}`, { method: 'POST', headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
}

test('el registro público está bloqueado', async () => {
  const response = await post('/sign-up/email', { name: 'Prueba', email: `unauthorized-${crypto.randomUUID()}@example.com`, password: 'not-a-real-password' })
  assert.equal(response.ok, false)
})

test('los orígenes externos son rechazados', async () => {
  const response = await fetch(`${origin}/api/auth/sign-in/email`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://untrusted.example' }, body: JSON.stringify({ email: userEmail, password: 'not-a-real-password' }) })
  assert.equal(response.status, 403)
})

test('contraseña incorrecta, sesión real y cierre de sesión', async () => {
  const wrong = await post('/sign-in/email', { email: userEmail, password: 'not-a-real-password' })
  assert.equal(wrong.ok, false)
  const login = await post('/sign-in/email', { email: userEmail, password: userPassword })
  assert.equal(login.ok, true)
  const cookies = login.headers.getSetCookie()
  assert.ok(cookies.some(value => /httponly/i.test(value)))
  const cookie = cookies.map(value => value.split(';', 1)[0]).join('; ')
  const session = await fetch(`${origin}/api/auth/get-session`, { headers: { Cookie: cookie } })
  assert.equal((await session.json()).user.email, userEmail)
  assert.equal((await post('/sign-out', {}, cookie)).ok, true)
  const after = await fetch(`${origin}/api/auth/get-session`, { headers: { Cookie: cookie } })
  assert.equal(await after.json(), null)
})

test('la contraseña de la cuenta no se guarda en texto plano', async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  try {
    const result = await pool.query('SELECT a.password IS NOT NULL AND a.password <> $1 AS hashed FROM account a JOIN "user" u ON a."userId" = u.id WHERE u.email = $2 AND a."providerId" = $3', [userPassword, userEmail, 'credential'])
    assert.equal(result.rows.length, 1)
    assert.equal(result.rows[0].hashed, true)
  } finally { await pool.end() }
})

test('el acceso limita intentos repetidos por conexión', async () => {
  const { createApp } = await import('../server/app.js')
  const { pool } = await import('../server/auth.js')
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const url = `http://127.0.0.1:${address.port}/api/auth/sign-in/email`
    let response: Response | undefined
    for (let index = 0; index < 11; index++) {
      response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ email: userEmail, password: 'incorrect-password' }) })
    }
    assert.equal(response?.status, 429)
    assert.ok(response?.headers.get('retry-after'))
    assert.match(response?.headers.get('cache-control') ?? '', /no-store/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    await pool.end()
  }
})
