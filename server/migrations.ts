import { getMigrations } from 'better-auth/db/migration'
import { auth, pool } from './auth.js'
import { migrateMenu } from './menu/menu-migration.js'

export async function migrateDatabase() {
  const lock = await pool.connect()
  try {
    await lock.query('SELECT pg_advisory_lock($1)', [94721005])
    const migrations = await getMigrations(auth.options)
    await migrations.runMigrations()
    await migrateMenu()
  } finally {
    try { await lock.query('SELECT pg_advisory_unlock($1)', [94721005]) }
    finally { lock.release() }
  }
}
