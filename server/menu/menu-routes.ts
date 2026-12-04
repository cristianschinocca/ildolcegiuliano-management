import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { json, raw, Router } from 'express'
import { fromNodeHeaders } from 'better-auth/node'
import { z } from 'zod'
import sharp from 'sharp'
import { auth, pool } from '../auth.js'
import { config } from '../config.js'
import { cachedMenu, invalidateMenuCache } from './menu-cache.js'
import { readBunnyPhoto, uploadBunnyPhotos, usesBunny } from './photo-storage.js'
import { attachManagedPhoto, cleanupDeletedPhotos, enqueueUnusedPhotos, validateManagedPhoto } from './photo-cleanup.js'

const PRODUCT_PAGE_SIZE = 8
const idSchema = z.uuid()
const nameSchema = z.string().trim().min(1).max(100)
const imageSchema = z.string().trim().max(2048).refine(value => /^\/api\/menu\/photos\/[0-9a-f-]{36}$/.test(value) || (URL.canParse(value) && ['http:', 'https:'].includes(new URL(value).protocol)), 'La foto debe ser una URL HTTP o HTTPS válida').nullable()
const productFields = z.object({
  name: nameSchema,
  description: z.string().trim().max(160),
  priceCents: z.number().int().min(0).max(2147483647),
  image: imageSchema,
  favorite: z.boolean(),
  visible: z.boolean(),
  pricePerUnit: z.boolean().optional(),
  dozenPriceCents: z.number().int().min(0).max(2147483647).nullable().optional(),
}).strict()
const categoryFields = z.object({ name: nameSchema, favorite: z.boolean() }).strict()
const directionSchema = z.object({ direction: z.enum(['up', 'down']) }).strict()
const productColumns = 'id, name, description, price_cents AS "priceCents", image_url AS image, note, favorite, visible, position, category_id AS "categoryId", price_per_unit AS "pricePerUnit", dozen_price_cents AS "dozenPriceCents"'
const categoryColumns = 'id, name, favorite, position'
const qrKey = scryptSync(config.secret, 'il-dolce-qr-v1', 32)
function encryptPassword(value: string) {
  if (!value) return ''
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', qrKey, iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
}
function decryptPassword(value: string) {
  if (!value) return ''
  const data = Buffer.from(value, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', qrKey, data.subarray(0, 12))
  decipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
}

export const publicMenu = Router()
publicMenu.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
publicMenu.get('/photos/:id', async (req, res) => {
  const id = idSchema.safeParse(req.params.id)
  if (!id.success) return res.status(400).end()
  const thumbnail = req.query.size === 'thumb'
  const result = await pool.query(`SELECT CASE WHEN $2::boolean AND thumbnail IS NOT NULL THEN 'image/webp' ELSE content_type END AS content_type,
    CASE WHEN $2::boolean AND thumbnail IS NOT NULL THEN thumbnail ELSE data END AS data, storage_key FROM menu_photos WHERE id = $1`, [id.data, thumbnail])
  if (!result.rowCount) return res.status(404).end()
  const photo = result.rows[0]
  const data = photo.storage_key ? await readBunnyPhoto(photo.storage_key, thumbnail) : photo.data
  res.set({ 'Content-Type': photo.content_type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' })
  return res.send(data)
})
publicMenu.get('/categories', async (_req, res) => {
  const categories = await cachedMenu('categories', async () => (await pool.query(`SELECT ${categoryColumns} FROM menu_categories ORDER BY position`)).rows)
  res.set('Cache-Control', 'public, max-age=30, must-revalidate')
  res.json(categories)
})
publicMenu.get('/categories/:id/products', async (req, res) => {
  const id = idSchema.safeParse(req.params.id)
  if (!id.success) return res.status(400).json({ error: 'Categoría inválida.' })
  const products = await cachedMenu(`products:${id.data}`, async () => {
    const exists = await pool.query('SELECT 1 FROM menu_categories WHERE id = $1', [id.data])
    return exists.rowCount ? (await pool.query(`SELECT ${productColumns} FROM menu_products WHERE category_id = $1 AND visible ORDER BY position`, [id.data])).rows : null
  })
  if (!products) return res.status(404).json({ error: 'Categoría no encontrada.' })
  res.set('Cache-Control', 'public, max-age=30, must-revalidate')
  return res.json(products)
})

export const adminMenu = Router()
adminMenu.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
adminMenu.use(async (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('Origin') !== config.origin) {
    return res.status(403).json({ error: 'Origen no permitido.' })
  }
  const { response: session, headers } = await auth.api.getSession({ headers: fromNodeHeaders(req.headers), returnHeaders: true })
  for (const cookie of headers.getSetCookie()) res.append('Set-Cookie', cookie)
  if (!session) return res.status(401).json({ error: 'Iniciá sesión para administrar la carta.' })
  res.locals.userId = session.user.id
  return next()
})
adminMenu.use((req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && /^\/(categories|products)(\/|$)/i.test(req.path)) {
    res.once('finish', () => { if (res.statusCode >= 200 && res.statusCode < 300) invalidateMenuCache() })
  }
  next()
})
adminMenu.use('/qr', async (_req, res, next) => {
  const role = await pool.query('SELECT team_role FROM "user" WHERE id = $1', [res.locals.userId])
  if (role.rows[0]?.team_role !== 'owner') return res.status(403).json({ error: 'Solo el dueño puede administrar los códigos QR.' })
  return next()
})
adminMenu.post('/photos', raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }), async (req, res) => {
  const data = req.body
  if (!Buffer.isBuffer(data) || !data.length) return res.status(400).json({ error: 'Seleccioná una imagen JPG, PNG o WebP.' })
  const type = req.get('Content-Type')
  const valid = (type === 'image/jpeg' && data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ||
    (type === 'image/png' && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (type === 'image/webp' && data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP')
  if (!valid) return res.status(400).json({ error: 'La imagen no tiene un formato válido.' })
  let optimized: Buffer
  let thumbnail: Buffer
  try {
    optimized = await sharp(data, { limitInputPixels: 40_000_000 }).autoOrient().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()
    thumbnail = await sharp(optimized).resize(320, 320, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer()
  } catch {
    return res.status(400).json({ error: 'No se pudo procesar la imagen. Revisá el archivo y sus dimensiones.' })
  }
  const id = randomUUID()
  if (usesBunny()) {
    const key = `menu/${id}`
    await pool.query(`INSERT INTO menu_photos (id, content_type, storage_key, staged_until) VALUES ($1, $2, $3, now() + interval '24 hours')`, [id, 'image/webp', key])
    try { await uploadBunnyPhotos(key, optimized, thumbnail) }
    catch (error) { await pool.query('UPDATE menu_photos SET staged_until = now() WHERE id = $1', [id]).catch(() => {}); throw error }
  } else {
    await pool.query(`INSERT INTO menu_photos (id, content_type, data, thumbnail, staged_until) VALUES ($1, $2, $3, $4, now() + interval '24 hours')`, [id, 'image/webp', optimized, thumbnail])
  }
  return res.status(201).json({ url: `/api/menu/photos/${id}` })
})
adminMenu.use(json({ limit: '256kb' }))
const qrSchema = z.object({ menuUrl: z.union([z.literal(''), z.url().max(2048).refine(value => ['http:', 'https:'].includes(new URL(value).protocol))]), ssid: z.string().max(32), security: z.enum(['WPA', 'WEP', 'nopass']), password: z.string().max(63) }).strict()
adminMenu.get('/qr', async (_req, res) => {
  const result = await pool.query('SELECT menu_url, ssid, security, encrypted_password FROM menu_qr_settings WHERE id = true')
  const row = result.rows[0]
  return res.json(row ? { menuUrl: row.menu_url, ssid: row.ssid, security: row.security, password: decryptPassword(row.encrypted_password) } : { menuUrl: '', ssid: '', security: 'WPA', password: '' })
})
adminMenu.patch('/qr', async (req, res) => {
  const parsed = qrSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Revisá los datos de los códigos QR.' })
  const { menuUrl, ssid, security, password } = parsed.data
  await pool.query(`INSERT INTO menu_qr_settings (id, menu_url, ssid, security, encrypted_password) VALUES (true, $1, $2, $3, $4)
    ON CONFLICT (id) DO UPDATE SET menu_url = EXCLUDED.menu_url, ssid = EXCLUDED.ssid, security = EXCLUDED.security, encrypted_password = EXCLUDED.encrypted_password`, [menuUrl, ssid, security, encryptPassword(security === 'nopass' ? '' : password)])
  return res.status(204).end()
})
adminMenu.get('/categories', async (_req, res) => {
  const categories = await cachedMenu('admin:categories', async () => (await pool.query(`
    SELECT c.id, c.name, c.favorite, c.position, count(p.id)::int AS "productCount",
      md5(COALESCE(string_agg(p.id::text, ',' ORDER BY p.id), '')) AS revision
    FROM menu_categories c LEFT JOIN menu_products p ON p.category_id = c.id
    GROUP BY c.id ORDER BY c.position
  `)).rows)
  res.set('Cache-Control', 'private, no-cache')
  return res.json(categories)
})
adminMenu.get('/categories/:id/products', async (req, res) => {
  const id = idSchema.safeParse(req.params.id)
  const offset = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().max(50000)).safeParse(req.query.offset ?? '0')
  if (!id.success || !offset.success) return res.status(400).json({ error: 'Categoría o página inválida.' })
  const products = await cachedMenu(`admin:products:${id.data}:${offset.data}`, async () => {
    const exists = await pool.query('SELECT 1 FROM menu_categories WHERE id = $1', [id.data])
    return exists.rowCount ? (await pool.query(`SELECT ${productColumns} FROM menu_products WHERE category_id = $1 ORDER BY position, id LIMIT ${PRODUCT_PAGE_SIZE} OFFSET $2`, [id.data, offset.data])).rows : null
  })
  if (!products) return res.status(404).json({ error: 'Categoría no encontrada.' })
  res.set('Cache-Control', 'private, no-cache')
  return res.json(products)
})
adminMenu.get('/products', async (req, res) => {
  const parsed = z.object({
    categoryId: z.union([z.literal('all'), z.uuid()]).default('all'),
    q: z.string().trim().max(100).default(''),
    offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().max(50000)).default(0),
  }).safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ error: 'Búsqueda o página inválida.' })
  const { categoryId, q, offset } = parsed.data
  const result = await cachedMenu(`admin:search:${JSON.stringify([categoryId, q, offset])}`, async () => {
    const params = [categoryId === 'all' ? null : categoryId, q]
    const where = `($1::uuid IS NULL OR p.category_id = $1::uuid) AND strpos(lower(p.name), lower($2)) > 0`
    const count = await pool.query(`SELECT count(*)::int AS total FROM menu_products p WHERE ${where}`, params)
    const items = await pool.query(`SELECT p.id, p.name, p.description, p.price_cents AS "priceCents", p.image_url AS image, p.note, p.favorite, p.visible, p.position, p.category_id AS "categoryId", p.price_per_unit AS "pricePerUnit", p.dozen_price_cents AS "dozenPriceCents"
      FROM menu_products p JOIN menu_categories c ON c.id = p.category_id WHERE ${where}
      ORDER BY c.position, c.id, p.position, p.id LIMIT ${PRODUCT_PAGE_SIZE} OFFSET $3`, [...params, offset])
    return { items: items.rows, total: count.rows[0].total as number }
  })
  res.set('Cache-Control', 'private, no-cache')
  return res.json(result)
})
adminMenu.get('/', async (_req, res) => {
  const categories = await cachedMenu('admin', async () => (await pool.query(`
    SELECT c.id, c.name, c.favorite, c.position,
      COALESCE(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'description', p.description, 'priceCents', p.price_cents,
        'image', p.image_url, 'note', p.note, 'favorite', p.favorite, 'visible', p.visible, 'position', p.position, 'categoryId', p.category_id, 'pricePerUnit', p.price_per_unit, 'dozenPriceCents', p.dozen_price_cents
      ) ORDER BY p.position) FILTER (WHERE p.id IS NOT NULL), '[]'::jsonb) AS items
    FROM menu_categories c LEFT JOIN menu_products p ON p.category_id = c.id
    GROUP BY c.id ORDER BY c.position
  `)).rows)
  res.set('Cache-Control', 'private, no-cache')
  res.json(categories)
})
adminMenu.post('/categories', async (req, res) => {
  const data = categoryFields.pick({ name: true }).safeParse(req.body)
  if (!data.success) return res.status(400).json({ error: 'Ingresá un nombre válido para la categoría.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [94721002])
    const result = await client.query(`INSERT INTO menu_categories (id, name, position) VALUES ($1, $2, (SELECT COALESCE(MAX(position) + 1, 0) FROM menu_categories)) RETURNING ${categoryColumns}`, [randomUUID(), data.data.name])
    await client.query('COMMIT')
    return res.status(201).json({ ...result.rows[0], items: [] })
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
})
adminMenu.patch('/categories/:id', async (req, res) => {
  const id = idSchema.safeParse(req.params.id)
  const data = categoryFields.partial().strict().refine(value => Object.keys(value).length > 0).safeParse(req.body)
  if (!id.success || !data.success) return res.status(400).json({ error: 'Datos de categoría inválidos.' })
  const result = await pool.query(`UPDATE menu_categories SET name = COALESCE($2, name), favorite = COALESCE($3, favorite) WHERE id = $1 RETURNING ${categoryColumns}`, [id.data, data.data.name ?? null, data.data.favorite ?? null])
  if (!result.rowCount) return res.status(404).json({ error: 'Categoría no encontrada.' })
  return res.json(result.rows[0])
})
adminMenu.delete('/categories/:id', async (req, res) => {
  const id = idSchema.safeParse(req.params.id)
  const data = z.union([
    z.object({ expectedIds: z.array(idSchema).max(5000).refine(ids => new Set(ids).size === ids.length) }).strict(),
    z.object({ expectedRevision: z.string().regex(/^[a-f0-9]{32}$/) }).strict(),
  ]).safeParse(req.body)
  if (!id.success || !data.success) return res.status(400).json({ error: 'Datos de categoría inválidos.' })
  const client = await pool.connect()
  let keys: string[] = []
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [94721002])
    const category = await client.query('SELECT id FROM menu_categories WHERE id = $1 FOR UPDATE', [id.data])
    if (!category.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Categoría no encontrada.' }) }
    const products = await client.query(`SELECT array_agg(id ORDER BY id) AS ids, md5(COALESCE(string_agg(id::text, ',' ORDER BY id), '')) AS revision FROM menu_products WHERE category_id = $1`, [id.data])
    const ids: string[] = products.rows[0].ids ?? []
    const expected = 'expectedIds' in data.data ? [...data.data.expectedIds].sort() : []
    const changed = 'expectedIds' in data.data
      ? ids.length !== expected.length || ids.some((id, index) => id !== expected[index])
      : products.rows[0].revision !== data.data.expectedRevision
    if (changed) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Los productos de esta categoría cambiaron. Cerrá el aviso y actualizá la página antes de continuar.' }) }
    const removed = await client.query('DELETE FROM menu_products WHERE category_id = $1 RETURNING image_url', [id.data])
    keys = await enqueueUnusedPhotos(client, removed.rows.map(row => row.image_url))
    await client.query('DELETE FROM menu_categories WHERE id = $1', [id.data])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  return res.json({ cleanupPending: await cleanupDeletedPhotos(keys) })
})
adminMenu.post('/products', async (req, res) => {
  const data = productFields.omit({ favorite: true, visible: true }).extend({ categoryId: idSchema }).safeParse(req.body)
  if (!data.success) return res.status(400).json({ error: 'Revisá el nombre, la descripción (máximo 160 caracteres), el precio y la URL de la foto.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [94721002])
    const category = await client.query('SELECT 1 FROM menu_categories WHERE id = $1', [data.data.categoryId])
    if (!category.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Categoría no encontrada.' }) }
    if (!await validateManagedPhoto(client, data.data.image)) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'La foto elegida ya no está disponible. Volvé a subirla.' }) }
    const result = await client.query(`INSERT INTO menu_products (id, category_id, name, description, price_cents, image_url, price_per_unit, dozen_price_cents, position)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,(SELECT COALESCE(MAX(position) + 1, 0) FROM menu_products WHERE category_id = $2)) RETURNING ${productColumns}`,
    [randomUUID(), data.data.categoryId, data.data.name, data.data.description, data.data.priceCents, data.data.image, data.data.pricePerUnit ?? false, data.data.dozenPriceCents ?? null])
    await attachManagedPhoto(client, data.data.image)
    await client.query('COMMIT')
    return res.status(201).json(result.rows[0])
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
})
adminMenu.patch('/products/:id', async (req, res) => {
  const id = idSchema.safeParse(req.params.id)
  const data = productFields.extend({ categoryId: idSchema }).partial().strict().refine(value => Object.keys(value).length > 0).safeParse(req.body)
  if (!id.success || !data.success) return res.status(400).json({ error: 'Revisá los datos del producto. La descripción admite hasta 160 caracteres.' })
  const value = data.data
  const client = await pool.connect()
  let keys: string[] = []
  let product: Record<string, unknown> | undefined
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [94721002])
    if (!await validateManagedPhoto(client, value.image)) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'La foto elegida ya no está disponible. Volvé a subirla.' }) }
    const previous = await client.query('SELECT image_url, category_id FROM menu_products WHERE id = $1 FOR UPDATE', [id.data])
    if (!previous.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Producto no encontrado.' }) }
    if (value.categoryId && value.categoryId !== previous.rows[0].category_id) {
      const category = await client.query('SELECT 1 FROM menu_categories WHERE id = $1', [value.categoryId])
      if (!category.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Categoría no encontrada.' }) }
    }
    const result = await client.query(`UPDATE menu_products SET name = COALESCE($2, name), description = COALESCE($3, description),
      price_cents = COALESCE($4, price_cents), image_url = CASE WHEN $5 THEN $6 ELSE image_url END,
      favorite = COALESCE($7, favorite), visible = COALESCE($8, visible), price_per_unit = COALESCE($9, price_per_unit),
      position = CASE WHEN $10::uuid IS NOT NULL AND $10::uuid <> category_id THEN (SELECT COALESCE(MAX(position) + 1, 0) FROM menu_products WHERE category_id = $10) ELSE position END,
      category_id = COALESCE($10::uuid, category_id), dozen_price_cents = CASE WHEN $11 THEN $12 ELSE dozen_price_cents END WHERE id = $1 RETURNING ${productColumns}`,
    [id.data, value.name ?? null, value.description ?? null, value.priceCents ?? null, Object.hasOwn(value, 'image'), value.image ?? null, value.favorite ?? null, value.visible ?? null, value.pricePerUnit ?? null, value.categoryId ?? null, Object.hasOwn(value, 'dozenPriceCents'), value.dozenPriceCents ?? null])
    product = result.rows[0]
    if (Object.hasOwn(value, 'image')) {
      await attachManagedPhoto(client, value.image)
      keys = await enqueueUnusedPhotos(client, [previous.rows[0].image_url])
    }
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  return res.json({ ...product, cleanupPending: await cleanupDeletedPhotos(keys) })
})
adminMenu.delete('/products/:id', async (req, res) => {
  const id = idSchema.safeParse(req.params.id)
  if (!id.success) return res.status(400).json({ error: 'Producto inválido.' })
  const client = await pool.connect()
  let keys: string[] = []
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [94721002])
    const result = await client.query('DELETE FROM menu_products WHERE id = $1 RETURNING image_url', [id.data])
    if (!result.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Producto no encontrado.' }) }
    keys = await enqueueUnusedPhotos(client, result.rows.map(row => row.image_url))
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  return res.json({ cleanupPending: await cleanupDeletedPhotos(keys) })
})

async function moveItem(kind: 'category' | 'product', id: string, direction: 'up' | 'down') {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [94721002])
    const current = kind === 'category'
      ? await client.query('SELECT id, position FROM menu_categories ORDER BY position FOR UPDATE')
      : await client.query('SELECT id, position FROM menu_products WHERE category_id = (SELECT category_id FROM menu_products WHERE id = $1) ORDER BY position FOR UPDATE', [id])
    const index = current.rows.findIndex(row => row.id === id)
    if (index < 0) { await client.query('ROLLBACK'); return false }
    const neighbor = current.rows[index + (direction === 'up' ? -1 : 1)]
    if (neighbor) {
      const table = kind === 'category' ? 'menu_categories' : 'menu_products'
      await client.query(`UPDATE ${table} SET position = CASE WHEN id = $1 THEN $2::integer ELSE $3::integer END WHERE id IN ($1, $4)`, [id, neighbor.position, current.rows[index].position, neighbor.id])
    }
    await client.query('COMMIT')
    return true
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
for (const [path, kind] of [['categories', 'category'], ['products', 'product']] as const) {
  adminMenu.post(`/${path}/:id/move`, async (req, res) => {
    const id = idSchema.safeParse(req.params.id)
    const data = directionSchema.safeParse(req.body)
    if (!id.success || !data.success) return res.status(400).json({ error: 'Movimiento inválido.' })
    if (!await moveItem(kind, id.data, data.data.direction)) return res.status(404).json({ error: 'Elemento no encontrado.' })
    return res.status(204).end()
  })
}
