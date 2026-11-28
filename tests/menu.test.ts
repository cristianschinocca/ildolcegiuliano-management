import 'dotenv/config'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { spawn, type ChildProcess } from 'node:child_process'
import { Pool } from 'pg'
import { chromium, expect } from '@playwright/test'

const originalUrl = process.env.DATABASE_URL
if (!originalUrl || !['localhost', '127.0.0.1', '::1'].includes(new URL(originalUrl).hostname)) {
  throw new Error('Las pruebas de carta solo se ejecutan con una base local de desarrollo')
}
const dbUrl: string = originalUrl
const schema = `menu_test_${randomUUID().replaceAll('-', '')}`
const rootPool = new Pool({ connectionString: dbUrl })

async function freePort() {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const address = socket.address()
  assert.ok(address && typeof address !== 'string')
  const port = address.port
  await new Promise<void>((resolve, reject) => socket.close(error => error ? reject(error) : resolve()))
  return port
}
async function waitForServer(url: string, child: ChildProcess) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (child.exitCode !== null) throw new Error('El servidor de pruebas terminó inesperadamente')
    try { if ((await fetch(url)).ok) return } catch { /* El servidor todavía está arrancando. */ }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error('El servidor de pruebas no inició')
}

test('la carta persiste productos y solo admite cambios autenticados', { timeout: 120_000 }, async () => {
  await rootPool.query(`CREATE SCHEMA "${schema}"`)
  const isolated = new URL(dbUrl)
  isolated.searchParams.set('options', `-c search_path=${schema}`)
  process.env.DATABASE_URL = isolated.toString()
  const frontPort = await freePort()
  process.env.APP_ORIGIN = `http://localhost:${frontPort}`
  let vite: ChildProcess | undefined
  let pool: Pool | undefined
  let server: ReturnType<ReturnType<typeof import('../server/app.js')['createApp']>['listen']> | undefined
  try {
    const authModule = await import('../server/auth.js')
    pool = authModule.pool
    const activeSchema = await pool.query('SELECT current_schema() AS name')
    assert.equal(activeSchema.rows[0].name, schema)
    const { migrateMenu } = await import('../server/menu-migration.js')
    await migrateMenu()
    const { getMigrations } = await import('better-auth/db/migration')
    const setupAuth = authModule.createAuth(true)
    const migrations = await getMigrations(setupAuth.options)
    await migrations.runMigrations()
    await migrateMenu()
    await migrateMenu()
    const email = `test-${randomUUID()}@example.com`
    const password = 'temporary-test-password-8675309'
    const owner = await setupAuth.api.signUpEmail({ body: { email, password, name: 'Cuenta de prueba' } })
    await pool.query(`UPDATE "user" SET team_role = 'owner' WHERE id = $1`, [owner.user.id])
    const { createApp } = await import('../server/app.js')
    server = createApp().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const api = `http://127.0.0.1:${address.port}`
    const origin = process.env.APP_ORIGIN
    const headers = { Origin: origin, 'Content-Type': 'application/json' }
    const req = (path: string, options: RequestInit = {}) => fetch(`${api}${path}`, options)
    const post = (path: string, body: object, cookie?: string, method = 'POST', requestOrigin = origin) => req(path, { method, headers: { ...headers, Origin: requestOrigin, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
    const unauthed = await post('/api/admin/menu/categories', { name: 'No autorizada' })
    assert.equal(unauthed.status, 401)
    const login = await post('/api/auth/sign-in/email', { email, password })
    assert.equal(login.status, 200)
    const cookie = login.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    assert.ok(cookie)
    assert.equal((await req('/api/admin/team')).status, 401)
    assert.deepEqual(await (await req('/api/admin/team/me', { headers: { Cookie: cookie } })).json(), { role: 'owner' })
    const teammatePassword = 'test-member-password-123'
    const members = []
    for (let index = 0; index < 3; index++) members.push(await post('/api/admin/team', { name: `Integrante ${index}`, email: `member-${index}-${schema}@example.com`, password: teammatePassword, role: 'employee' }, cookie))
    members.push(...await Promise.all([3, 4].map(index => post('/api/admin/team', { name: `Integrante ${index}`, email: `member-${index}-${schema}@example.com`, password: teammatePassword, role: 'employee' }, cookie))))
    assert.equal(members.filter(response => response.status === 201).length, 4)
    assert.equal(members.filter(response => response.status === 409).length, 1)
    const createdMembers = await Promise.all(members.filter(response => response.status === 201).map(response => response.json() as Promise<{ id: string; email: string }>))
    const memberLogin = await post('/api/auth/sign-in/email', { email: createdMembers[0].email, password: teammatePassword })
    assert.equal(memberLogin.status, 200)
    const memberCookie = memberLogin.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    await post('/api/auth/update-user', { role: 'owner', team_role: 'owner' }, memberCookie)
    assert.deepEqual(await (await req('/api/admin/team/me', { headers: { Cookie: memberCookie } })).json(), { role: 'employee' })
    assert.equal((await req('/api/admin/team', { headers: { Cookie: memberCookie } })).status, 403)
    assert.equal((await post('/api/admin/team', { name: 'No autorizado', email: 'no@example.com', password: teammatePassword, role: 'owner' }, memberCookie)).status, 403)
    assert.equal((await req('/api/admin/menu/qr', { headers: { Cookie: memberCookie } })).status, 403)
    assert.equal((await req('/api/admin/menu/QR/', { headers: { Cookie: memberCookie } })).status, 403)
    assert.equal((await post('/api/admin/menu/qr', { menuUrl: '', ssid: '', security: 'WPA', password: '' }, memberCookie, 'PATCH')).status, 403)
    assert.equal((await req('/api/admin/menu', { headers: { Cookie: memberCookie } })).status, 200)
    assert.equal((await post(`/api/admin/team/${owner.user.id}`, { role: 'employee' }, cookie, 'PATCH')).status, 400)
    assert.equal((await post(`/api/admin/team/${createdMembers[0].id}`, { role: 'owner' }, cookie, 'PATCH')).status, 200)
    assert.equal((await req('/api/admin/menu/qr', { headers: { Cookie: memberCookie } })).status, 200)
    assert.equal((await post(`/api/admin/team/${createdMembers[0].id}`, { role: 'employee' }, cookie, 'PATCH')).status, 200)
    assert.equal((await req('/api/admin/menu/qr', { headers: { Cookie: memberCookie } })).status, 403)
    for (const member of createdMembers) assert.equal((await req(`/api/admin/team/${member.id}`, { method: 'DELETE', headers: { ...headers, Cookie: cookie } })).status, 204)
    assert.equal((await req('/api/admin/menu', { headers: { Cookie: memberCookie } })).status, 401)
    assert.equal((await req('/api/admin/menu/qr')).status, 401)
    const qrValues = { menuUrl: 'https://example.test/menu', ssid: 'Red prueba', security: 'WPA', password: 'clave-de-prueba' }
    assert.equal((await post('/api/admin/menu/qr', qrValues, cookie, 'PATCH')).status, 204)
    const savedQr = await (await req('/api/admin/menu/qr', { headers: { Cookie: cookie } })).json()
    assert.deepEqual(savedQr, qrValues)
    const encryptedQr = await pool.query('SELECT encrypted_password FROM menu_qr_settings WHERE id = true')
    assert.notEqual(encryptedQr.rows[0].encrypted_password, qrValues.password)
    assert.equal((await req('/api/admin/menu/photos', { method: 'POST', headers: { ...headers, 'Content-Type': 'image/png' }, body: 'invalid' })).status, 401)
    assert.equal((await req('/api/admin/menu/photos', { method: 'POST', headers: { ...headers, Cookie: cookie, 'Content-Type': 'image/png' }, body: 'invalid' })).status, 400)
    assert.equal((await post('/api/admin/menu/categories', { name: 'Origen inválido' }, cookie, 'POST', 'https://untrusted.example')).status, 403)
    assert.equal((await post('/api/admin/menu/categories', { name: '   ' }, cookie)).status, 400)
    const firstCategory = await post('/api/admin/menu/categories', { name: 'Cafetería de prueba' }, cookie)
    assert.equal(firstCategory.status, 201)
    const category = await firstCategory.json() as { id: string }
    const secondCategory = await post('/api/admin/menu/categories', { name: 'Pastelería de prueba' }, cookie)
    assert.equal(secondCategory.status, 201)
    const second = await secondCategory.json() as { id: string }
    assert.equal((await post('/api/admin/menu/products', { categoryId: category.id, name: 'Inválido', description: '', priceCents: -1, image: null }, cookie)).status, 400)
    assert.equal((await post('/api/admin/menu/products', { categoryId: category.id, name: 'Inválido', description: '', priceCents: 100, image: 'javascript:alert(1)' }, cookie)).status, 400)
    const created = await post('/api/admin/menu/products', { categoryId: category.id, name: 'Café de prueba', description: 'Descripción inicial', priceCents: 123456, image: 'https://example.test/coffee.png' }, cookie)
    assert.equal(created.status, 201)
    const product = await created.json() as { id: string }
    const parallel = await Promise.all(Array.from({ length: 3 }, (_, index) => post('/api/admin/menu/products', { categoryId: category.id, name: `Producto ${index}`, description: '', priceCents: 100, image: null }, cookie)))
    assert.ok(parallel.every(response => response.status === 201))
    const products = await (await req(`/api/menu/categories/${category.id}/products`)).json() as Array<{ id: string; position: number }>
    assert.equal(products.length, 4)
    assert.equal(new Set(products.map(item => item.position)).size, 4)
    assert.equal((await post(`/api/admin/menu/products/${product.id}`, { favorite: true }, cookie, 'PATCH')).status, 200)
    assert.equal((await post(`/api/admin/menu/products/${product.id}/move`, { direction: 'down' }, cookie)).status, 204)
    const moved = await (await req(`/api/menu/categories/${category.id}/products`)).json() as Array<{ id: string; favorite: boolean }>
    assert.equal(moved[1].id, product.id)
    assert.equal(moved[1].favorite, true)
    assert.equal((await post(`/api/admin/menu/categories/${second.id}/move`, { direction: 'up' }, cookie)).status, 204)
    assert.equal((await post(`/api/admin/menu/categories/${second.id}`, { favorite: true }, cookie, 'PATCH')).status, 200)
    const orderedCategories = await (await req('/api/menu/categories')).json() as Array<{ id: string; favorite: boolean }>
    assert.equal(orderedCategories[0].id, second.id)
    assert.equal(orderedCategories[0].favorite, true)
    // El navegador apunta a la misma base aislada y a un puerto de prueba independiente.
    vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(frontPort), '--strictPort'], { env: { ...process.env, PORT: String(address.port) }, stdio: 'ignore' })
    await waitForServer(origin, vite)
    const browser = await chromium.launch({ headless: true })
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 850 } })
      await page.route('https://example.test/**', route => route.fulfill({ status: 200, contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64') }))
      await page.goto(`${origin}/`)
      await expect(page.getByRole('button', { name: /Pastelería de prueba/ })).toBeVisible()
      await page.getByRole('button', { name: 'Cafetería de prueba' }).click()
      await expect(page.getByRole('heading', { name: 'Café de prueba' })).toBeVisible()
      await expect(page.getByText('Destacado', { exact: true })).toBeVisible()
      await page.goto(`${origin}/login`)
      await page.getByLabel('Correo electrónico').fill(email)
      await page.getByLabel('Contraseña', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Ingresar al sistema' }).click()
      await page.waitForURL('**/dashboard')
      await page.getByRole('button', { name: 'Equipo', exact: true }).click()
      await expect(page.getByText('1 de 5 integrantes', { exact: false })).toBeVisible()
      await page.getByRole('button', { name: 'Agregar integrante' }).click()
      await page.getByLabel('Nombre', { exact: true }).fill('Empleado de prueba')
      const uiEmail = `ui-${schema}@example.com`
      await page.getByLabel('Correo electrónico', { exact: true }).fill(uiEmail)
      await page.getByLabel('Contraseña inicial').fill(teammatePassword)
      await page.getByRole('button', { name: 'Crear cuenta' }).click()
      await expect(page.getByText('Empleado de prueba', { exact: true })).toBeVisible()
      const employeeContext = await browser.newContext({ viewport: { width: 390, height: 850 } })
      try {
        const employeePage = await employeeContext.newPage()
        await employeePage.goto(`${origin}/login`)
        await employeePage.getByLabel('Correo electrónico').fill(uiEmail)
        await employeePage.getByLabel('Contraseña', { exact: true }).fill(teammatePassword)
        await employeePage.getByRole('button', { name: 'Ingresar al sistema' }).click()
        await employeePage.waitForURL('**/dashboard')
        await expect(employeePage.getByRole('heading', { name: 'Carta digital' })).toBeVisible()
        await expect(employeePage.getByRole('button', { name: 'Equipo', exact: true })).toHaveCount(0)
        await expect(employeePage.getByRole('button', { name: 'Códigos QR' })).toHaveCount(0)
      } finally { await employeeContext.close() }
      page.once('dialog', dialog => { void dialog.accept() })
      await page.getByRole('button', { name: 'Eliminar acceso de Empleado de prueba' }).click()
      await expect(page.getByText('Empleado de prueba', { exact: true })).toHaveCount(0)
      await page.getByRole('button', { name: 'Carta digital' }).click()
      await page.getByRole('button', { name: /Cafetería de prueba/ }).click()
      const row = page.locator('.admin-row').filter({ has: page.getByRole('heading', { name: 'Café de prueba' }) })
      await row.getByRole('button', { name: 'Editar', exact: true }).click()
      await page.getByLabel('Nombre', { exact: true }).fill('Café actualizado')
      await page.getByLabel('Descripción').fill('Descripción actualizada')
      await page.getByLabel('Precio', { exact: true }).fill('2345.75')
      await page.getByLabel('URL de la foto (opcional)').fill('https://example.test/updated.png')
      await page.getByRole('button', { name: 'Guardar cambios' }).click()
      await expect(page.getByRole('heading', { name: 'Café actualizado' })).toBeVisible()
      await page.reload()
      await page.getByRole('button', { name: /Cafetería de prueba/ }).click()
      await expect(page.getByRole('heading', { name: 'Café actualizado' })).toBeVisible()
      const afterUpdate = await (await req(`/api/menu/categories/${category.id}/products`)).json() as Array<{ id: string; priceCents: number; image: string; description: string }>
      const updated = afterUpdate.find(item => item.id === product.id)
      assert.equal(updated?.priceCents, 234575)
      assert.equal(updated?.image, 'https://example.test/updated.png')
      assert.equal(updated?.description, 'Descripción actualizada')
      await page.goto(`${origin}/`)
      await page.getByRole('button', { name: 'Cafetería de prueba' }).click()
      const publicRow = page.locator('.menu-item').filter({ has: page.getByRole('heading', { name: 'Café actualizado' }) })
      await expect(publicRow).toContainText('Descripción actualizada')
      await expect(publicRow).toContainText('2.345,75')
      await publicRow.getByRole('button', { name: 'Ampliar foto de Café actualizado' }).click()
      await expect(page.getByRole('dialog').getByRole('img', { name: 'Foto de Café actualizado' })).toBeVisible()
      await page.getByRole('button', { name: 'Cerrar foto' }).click()
      await page.goto(`${origin}/dashboard`)
      await page.getByRole('button', { name: /Cafetería de prueba/ }).click()
      const updatedRow = page.locator('.admin-row').filter({ has: page.getByRole('heading', { name: 'Café actualizado' }) })
      await updatedRow.getByRole('button', { name: 'Editar', exact: true }).click()
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR/gAAAAASUVORK5CYII=', 'base64')
      await page.getByLabel(/Subir foto/).setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png })
      await page.getByRole('button', { name: 'Guardar cambios' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      const uploadedProduct = (await (await req(`/api/menu/categories/${category.id}/products`)).json() as Array<{ id: string; image: string }>).find(item => item.id === product.id)
      assert.ok(uploadedProduct?.image.startsWith('/api/menu/photos/'))
      const photo = await req(uploadedProduct.image)
      assert.equal(photo.status, 200)
      assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png)
      await page.getByRole('button', { name: 'Códigos QR' }).click()
      await expect(page.getByLabel('Nombre de la red')).toHaveValue('Red prueba')
      await expect(page.getByLabel('Dirección de la carta')).toHaveValue(`${origin}/`)
      await expect(page.getByLabel('Dirección de la carta')).toHaveAttribute('readonly', '')
      await expect(page.locator('#menu-qr')).toBeVisible()
      await expect(page.getByText('Esta dirección local solo funciona', { exact: false })).toBeVisible()
      await page.getByLabel('Nombre de la red').fill('Red actualizada')
      await page.getByRole('button', { name: 'Guardar configuración' }).click()
      await expect(page.getByRole('status')).toContainText('Configuración guardada')
      await page.reload()
      await page.getByRole('button', { name: 'Códigos QR' }).click()
      await expect(page.getByLabel('Nombre de la red')).toHaveValue('Red actualizada')
      await expect(page.getByLabel('Contraseña de la red')).toHaveValue('clave-de-prueba')
      await page.getByRole('button', { name: 'Configuración', exact: true }).click()
      await page.getByLabel('Nombre', { exact: true }).fill('Nombre actualizado')
      await page.getByRole('button', { name: 'Guardar nombre' }).click()
      await expect(page.getByRole('status')).toContainText('Nombre actualizado')
      await page.reload()
      await page.getByRole('button', { name: 'Configuración', exact: true }).click()
      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Nombre actualizado')
      await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
      await page.getByLabel('Contraseña actual').fill('contraseña-incorrecta')
      await page.getByLabel('Nueva contraseña', { exact: true }).fill('new-temporary-password-123')
      await page.getByLabel('Repetir nueva contraseña').fill('new-temporary-password-123')
      await page.getByRole('button', { name: 'Actualizar contraseña' }).click()
      await expect(page.getByRole('alert')).toContainText('contraseña actual es incorrecta')
      await page.getByLabel('Contraseña actual').fill(password)
      await page.getByRole('button', { name: 'Actualizar contraseña' }).click()
      await expect(page.getByRole('status')).toContainText('Contraseña actualizada')
      assert.equal((await req('/api/admin/menu/qr', { headers: { Cookie: cookie } })).status, 401)
      assert.notEqual((await post('/api/auth/sign-in/email', { email, password })).status, 200)
      assert.equal((await post('/api/auth/sign-in/email', { email, password: 'new-temporary-password-123' })).status, 200)
      await page.goto(`${origin}/`)
      await page.route('**/api/menu/categories', route => route.fulfill({ status: 503 }))
      await page.reload()
      await expect(page.getByRole('alert')).toContainText('No se pudo cargar la carta')
      await page.unroute('**/api/menu/categories')
      await page.getByRole('button', { name: 'Reintentar' }).click()
      await expect(page.getByRole('button', { name: /Pastelería de prueba/ })).toBeVisible()
    } finally { await browser.close() }
    assert.equal((await post('/api/auth/sign-out', {}, cookie)).status, 200)
    assert.equal((await post(`/api/admin/menu/products/${product.id}`, { name: 'Sin sesión' }, cookie, 'PATCH')).status, 401)
  } finally {
    if (vite && vite.exitCode === null) { vite.kill('SIGTERM'); await once(vite, 'exit').catch(() => {}) }
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()))
    if (pool) await pool.end()
    await rootPool.query(`DROP SCHEMA "${schema}" CASCADE`)
    await rootPool.end()
  }
})
