import 'dotenv/config'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { Pool } from 'pg'
import sharp from 'sharp'

const url = process.env.DATABASE_URL
if (!url || !['localhost', '127.0.0.1', '[::1]', '::1'].includes(new URL(url).hostname)) throw new Error('Las pruebas requieren PostgreSQL local.')
const root = new Pool({ connectionString: url })
const schema = `bunny_test_${randomUUID().replaceAll('-', '')}`

test('sube imágenes comprimidas a un Bunny Storage simulado y conserva las fotos anteriores', { timeout: 120_000 }, async () => {
  await root.query(`CREATE SCHEMA "${schema}"`)
  const objects = new Map<string, Buffer>()
  const directories = new Set<string>()
  let failThumbnail = false
  let failDeletes = false
  const fakeBunny = createServer(async (req, res) => {
    const key = decodeURIComponent(new URL(req.url!, 'http://localhost').pathname)
    if (req.headers.accesskey !== 'test-storage-password' || !key.startsWith('/test-zone/menu/')) { res.writeHead(403); res.end(); return }
    if (req.method === 'PUT') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(Buffer.from(chunk))
      if (req.headers.checksum !== createHash('sha256').update(Buffer.concat(chunks)).digest('hex').toUpperCase()) { res.writeHead(400); res.end(); return }
      if (failThumbnail && key.endsWith('/thumb.webp')) { res.writeHead(403); res.end(); return }
      objects.set(key, Buffer.concat(chunks))
      directories.add(key.slice(0, key.lastIndexOf('/') + 1))
      res.writeHead(201); res.end(); return
    }
    if (req.method === 'GET') {
      if (key.endsWith('/')) {
        if (!directories.has(key)) { res.writeHead(404); res.end(); return }
        const entries = [...objects.keys()].filter(path => path.startsWith(key)).map(path => ({ ObjectName: path.slice(key.length) }))
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(entries)); return
      }
      const data = objects.get(key)
      if (!data) { res.writeHead(404); res.end(); return }
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Content-Length': data.length }); res.end(data); return
    }
    if (req.method === 'DELETE') {
      if (failDeletes) { res.writeHead(503); res.end(); return }
      if (key.endsWith('/')) {
        if ([...objects.keys()].some(path => path.startsWith(key))) { res.writeHead(409); res.end(); return }
        directories.delete(key)
      } else objects.delete(key)
      res.writeHead(204); res.end(); return
    }
    res.writeHead(405); res.end()
  }).listen(0, '127.0.0.1')
  await once(fakeBunny, 'listening')
  const fakeAddress = fakeBunny.address()
  assert.ok(fakeAddress && typeof fakeAddress !== 'string')
  const isolated = new URL(url!)
  isolated.searchParams.set('options', `-c search_path=${schema}`)
  process.env.DATABASE_URL = isolated.toString()
  process.env.APP_ORIGIN = 'http://localhost:5173'
  process.env.NODE_ENV = 'test'
  process.env.BUNNY_STORAGE_ZONE = 'test-zone'
  process.env.BUNNY_STORAGE_PASSWORD = 'test-storage-password'
  process.env.BUNNY_STORAGE_REGION = 'br'
  process.env.BUNNY_TEST_ENDPOINT = `http://127.0.0.1:${fakeAddress.port}`
  let pool: Pool | undefined
  let appServer: Server | undefined
  try {
    const authModule = await import('../server/auth.js')
    pool = authModule.pool
    assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema)
    const setupAuth = authModule.createAuth(true)
    const { getMigrations } = await import('better-auth/db/migration')
    await (await getMigrations(setupAuth.options)).runMigrations()
    const { migrateMenu } = await import('../server/menu/menu-migration.js')
    await migrateMenu()
    await migrateMenu()
    const email = `test-${randomUUID()}@example.com`
    const password = 'temporary-bunny-test-password'
    await setupAuth.api.signUpEmail({ body: { email, password, name: 'Prueba' } })
    const { createApp } = await import('../server/app.js')
    appServer = createApp().listen(0, '127.0.0.1')
    await once(appServer, 'listening')
    const address = appServer.address()
    assert.ok(address && typeof address !== 'string')
    const base = `http://127.0.0.1:${address.port}`
    const login = await fetch(`${base}/api/auth/sign-in/email`, { method: 'POST', headers: { Origin: process.env.APP_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
    assert.equal(login.status, 200)
    const cookie = login.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    const input = process.env.BUNNY_TEST_IMAGE ? await readFile(process.env.BUNNY_TEST_IMAGE) : await sharp(randomBytes(1024 * 768 * 3), { raw: { width: 1024, height: 768, channels: 3 } }).jpeg({ quality: 95 }).toBuffer()
    const upload = () => fetch(`${base}/api/admin/menu/photos`, { method: 'POST', headers: { Origin: process.env.APP_ORIGIN!, Cookie: cookie, 'Content-Type': 'image/jpeg' }, body: input })
    const response = await upload()
    assert.equal(response.status, 201)
    const { url: photoUrl } = await response.json() as { url: string }
    const photoId = photoUrl.split('/').at(-1)
    const saved = (await pool.query('SELECT data, thumbnail, storage_key FROM menu_photos WHERE id = $1', [photoId])).rows[0]
    assert.equal(saved.data, null)
    assert.equal(saved.thumbnail, null)
    assert.ok(saved.storage_key)
    assert.equal(objects.size, 2)
    const full = await fetch(`${base}${photoUrl}`)
    const fullData = Buffer.from(await full.arrayBuffer())
    const thumbnail = await fetch(`${base}${photoUrl}?size=thumb`)
    const thumbnailData = Buffer.from(await thumbnail.arrayBuffer())
    assert.equal(full.headers.get('content-type'), 'image/webp')
    assert.equal((await sharp(fullData).metadata()).format, 'webp')
    assert.ok((await sharp(thumbnailData).metadata()).width! <= 320)
    assert.ok(thumbnailData.length < fullData.length)
    const metadata = await sharp(input).metadata()
    console.log(`Foto de prueba: ${metadata.width}x${metadata.height}, original ${input.length} bytes; WebP ${fullData.length} bytes; miniatura ${thumbnailData.length} bytes.`)
    const jsonRequest = (path: string, method: string, body?: object) => fetch(`${base}${path}`, { method, headers: { Origin: process.env.APP_ORIGIN!, Cookie: cookie, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
    const categoryResponse = await jsonRequest('/api/admin/menu/categories', 'POST', { name: 'Categoría de prueba' })
    assert.equal(categoryResponse.status, 201)
    const category = await categoryResponse.json() as { id: string }
    const createProduct = (name: string, image = photoUrl) => jsonRequest('/api/admin/menu/products', 'POST', { categoryId: category.id, name, description: '', priceCents: 100, image })
    const firstProduct = await (await createProduct('Primero')).json() as { id: string }
    const secondProduct = await (await createProduct('Segundo', `${process.env.APP_ORIGIN}${photoUrl}?version=1`)).json() as { id: string }
    assert.equal((await pool.query('SELECT staged_until FROM menu_photos WHERE id = $1', [photoId])).rows[0].staged_until, null)
    const newPhoto = await (await upload()).json() as { url: string }
    assert.equal(objects.size, 4)
    const replacement = await jsonRequest(`/api/admin/menu/products/${firstProduct.id}`, 'PATCH', { image: newPhoto.url })
    assert.equal(replacement.status, 200)
    assert.equal(objects.size, 4)
    const clearPhoto = await jsonRequest(`/api/admin/menu/products/${firstProduct.id}`, 'PATCH', { image: null })
    assert.equal(clearPhoto.status, 200)
    assert.equal(objects.size, 2)
    assert.equal((await fetch(`${base}${newPhoto.url}`)).status, 404)
    const firstDelete = await jsonRequest(`/api/admin/menu/products/${firstProduct.id}`, 'DELETE')
    assert.deepEqual(await firstDelete.json(), { cleanupPending: false })
    assert.equal(objects.size, 2)
    assert.equal((await fetch(`${base}${photoUrl}`)).status, 200)
    failDeletes = true
    const categoryDelete = await jsonRequest(`/api/admin/menu/categories/${category.id}`, 'DELETE', { expectedIds: [secondProduct.id] })
    assert.equal(categoryDelete.status, 200)
    assert.deepEqual(await categoryDelete.json(), { cleanupPending: true })
    assert.equal((await fetch(`${base}${photoUrl}`)).status, 404)
    assert.equal(objects.size, 2)
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM photo_deletion_queue')).rows[0].count, 1)
    failDeletes = false
    const { retryPhotoDeletions } = await import('../server/menu/photo-cleanup.js')
    await retryPhotoDeletions()
    assert.equal(objects.size, 0)
    assert.equal(directories.size, 0)
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM photo_deletion_queue')).rows[0].count, 0)
    const unrelatedKey = `menu/${randomUUID()}`
    const unrelatedDir = `/test-zone/${unrelatedKey}/`
    directories.add(unrelatedDir)
    objects.set(`${unrelatedDir}manual.txt`, Buffer.from('archivo ajeno'))
    const { removeBunnyPhotos } = await import('../server/menu/photo-storage.js')
    await assert.rejects(removeBunnyPhotos(unrelatedKey), /archivos adicionales/)
    assert.ok(objects.has(`${unrelatedDir}manual.txt`))
    objects.delete(`${unrelatedDir}manual.txt`)
    directories.delete(unrelatedDir)
    const stalePhoto = await jsonRequest('/api/admin/menu/categories', 'POST', { name: 'Otra categoría' })
    const other = await stalePhoto.json() as { id: string }
    assert.equal((await jsonRequest('/api/admin/menu/products', 'POST', { categoryId: other.id, name: 'Sin foto', description: '', priceCents: 100, image: photoUrl })).status, 400)
    const noPhoto = await jsonRequest('/api/admin/menu/products', 'POST', { categoryId: other.id, name: 'Sin foto', description: '', priceCents: 100, image: null })
    const noPhotoProduct = await noPhoto.json() as { id: string }
    assert.equal((await jsonRequest(`/api/admin/menu/products/${noPhotoProduct.id}`, 'PATCH', { image: photoUrl })).status, 400)
    failThumbnail = true
    const failure = await upload()
    assert.equal(failure.status, 500)
    assert.equal(objects.size, 0)
    const { expireStagedPhotos } = await import('../server/menu/photo-cleanup.js')
    await expireStagedPhotos()
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM menu_photos')).rows[0].count, 0)
    failThumbnail = false
    const orphan = await (await upload()).json() as { url: string }
    await pool.query(`UPDATE menu_photos SET staged_until = now() - interval '1 second' WHERE id = $1`, [orphan.url.split('/').at(-1)])
    await expireStagedPhotos()
    assert.equal((await fetch(`${base}${orphan.url}`)).status, 404)
    assert.equal(objects.size, 0)
    const oldId = randomUUID()
    await pool.query('INSERT INTO menu_photos (id, content_type, data) VALUES ($1,$2,$3)', [oldId, 'image/jpeg', input])
    const oldPhoto = await fetch(`${base}/api/menu/photos/${oldId}?size=thumb`)
    assert.equal(oldPhoto.headers.get('content-type'), 'image/jpeg')
    assert.deepEqual(Buffer.from(await oldPhoto.arrayBuffer()), input)
    const legacyProduct = await jsonRequest('/api/admin/menu/products', 'POST', { categoryId: other.id, name: 'Foto anterior', description: '', priceCents: 100, image: `/api/menu/photos/${oldId}` })
    const legacy = await legacyProduct.json() as { id: string }
    assert.equal((await jsonRequest(`/api/admin/menu/products/${legacy.id}`, 'DELETE')).status, 200)
    assert.equal((await fetch(`${base}/api/menu/photos/${oldId}`)).status, 404)
  } finally {
    if (appServer) await new Promise<void>((resolve, reject) => appServer!.close(error => error ? reject(error) : resolve()))
    await new Promise<void>((resolve, reject) => fakeBunny.close(error => error ? reject(error) : resolve()))
    if (pool) await pool.end()
    await root.query(`DROP SCHEMA "${schema}" CASCADE`)
    await root.end()
  }
})
