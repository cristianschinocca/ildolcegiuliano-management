import { randomUUID } from 'node:crypto'
import { pool } from '../server/auth.js'
import { categories } from '../src/menu.js'

const client = await pool.connect()
try {
  await client.query('BEGIN')
  await client.query('SELECT pg_advisory_xact_lock($1)', [94721002])
  const existing = await client.query('SELECT 1 FROM menu_categories LIMIT 1')
  if (existing.rowCount) {
    console.log('La carta ya contiene categorías; no se modificó.')
  } else {
    for (const [categoryPosition, category] of categories.entries()) {
      const categoryId = randomUUID()
      await client.query('INSERT INTO menu_categories (id, name, position) VALUES ($1, $2, $3)', [categoryId, category.name, categoryPosition])
      for (const [position, item] of category.items.entries()) {
        const priceCents = Number(item.price.replace(/[^0-9]/g, '')) * 100
        await client.query('INSERT INTO menu_products (id, category_id, name, description, price_cents, image_url, note, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), categoryId, item.name, item.description, priceCents, item.image ?? null, item.note ?? null, position])
      }
    }
    console.log('Carta de ejemplo cargada.')
  }
  await client.query('COMMIT')
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}
