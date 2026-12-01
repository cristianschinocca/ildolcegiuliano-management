import type { PoolClient } from 'pg'
import { pool } from '../auth.js'
import { config } from '../config.js'
import { removeBunnyPhotos } from './photo-storage.js'

export function managedPhotoId(image: string | null | undefined) {
  if (!image) return null
  try {
    const url = new URL(image, config.origin)
    if (url.origin !== config.origin) return null
    const match = /^\/api\/menu\/photos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(url.pathname)
    return match?.[1].toLowerCase() ?? null
  } catch { return null }
}

export async function validateManagedPhoto(client: PoolClient, image: string | null | undefined) {
  const id = managedPhotoId(image)
  if (!id) return true
  const result = await client.query('SELECT 1 FROM menu_photos WHERE id = $1', [id])
  return Boolean(result.rowCount)
}

export async function attachManagedPhoto(client: PoolClient, image: string | null | undefined) {
  const id = managedPhotoId(image)
  if (id) await client.query('UPDATE menu_photos SET staged_until = NULL WHERE id = $1', [id])
}

export async function enqueueUnusedPhotos(client: PoolClient, images: Array<string | null>) {
  const ids = [...new Set(images.map(managedPhotoId).filter((id): id is string => id !== null))]
  const keys: string[] = []
  if (!ids.length) return keys
  const references = await client.query('SELECT image_url FROM menu_products WHERE image_url ILIKE ANY($1::text[])', [ids.map(id => `%${id}%`)])
  const usedIds = new Set(references.rows.map(row => managedPhotoId(row.image_url)).filter((id): id is string => id !== null))
  for (const id of ids) {
    if (usedIds.has(id)) continue
    const removed = await client.query('DELETE FROM menu_photos WHERE id = $1 RETURNING storage_key', [id])
    const key = removed.rows[0]?.storage_key as string | null | undefined
    if (key) {
      await client.query('INSERT INTO photo_deletion_queue (storage_key) VALUES ($1) ON CONFLICT DO NOTHING', [key])
      keys.push(key)
    }
  }
  return keys
}

async function deleteQueuedPhoto(key: string) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const row = await client.query('SELECT storage_key FROM photo_deletion_queue WHERE storage_key = $1 FOR UPDATE SKIP LOCKED', [key])
    if (!row.rowCount) {
      await client.query('ROLLBACK')
      return !(await client.query('SELECT 1 FROM photo_deletion_queue WHERE storage_key = $1', [key])).rowCount
    }
    await removeBunnyPhotos(key)
    await client.query('DELETE FROM photo_deletion_queue WHERE storage_key = $1', [key])
    await client.query('COMMIT')
    return true
  } catch {
    await client.query('ROLLBACK')
    console.error('No se pudo eliminar una foto de Bunny Storage; se reintentará.')
    return false
  } finally { client.release() }
}

export async function cleanupDeletedPhotos(keys: string[]) {
  if (!keys.length) return false
  const results = await Promise.all(keys.slice(0, 5).map(key => deleteQueuedPhoto(key).catch(() => false)))
  return keys.length > results.length || results.some(result => !result)
}

let retrying = false
export async function expireStagedPhotos() {
  const client = await pool.connect()
  let keys: string[] = []
  try {
    await client.query('BEGIN')
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [94721002])
    if (!lock.rows[0].locked) { await client.query('ROLLBACK'); return }
    const expired = await client.query('SELECT id FROM menu_photos WHERE staged_until <= now() ORDER BY staged_until LIMIT 50 FOR UPDATE SKIP LOCKED')
    const ids = expired.rows.map(row => row.id as string)
    keys = await enqueueUnusedPhotos(client, ids.map(id => `/api/menu/photos/${id}`))
    if (ids.length) await client.query('UPDATE menu_photos SET staged_until = NULL WHERE id = ANY($1::uuid[])', [ids])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  await cleanupDeletedPhotos(keys)
}
export async function retryPhotoDeletions() {
  if (retrying) return
  retrying = true
  try {
    const pending = await pool.query('SELECT storage_key FROM photo_deletion_queue ORDER BY created_at LIMIT 50')
    for (let i = 0; i < pending.rows.length; i += 5) {
      await Promise.all(pending.rows.slice(i, i + 5).map(row => deleteQueuedPhoto(row.storage_key)))
    }
  } finally { retrying = false }
}
