import { pool } from './auth.js'
import { migrateDatabase } from './migrations.js'

try {
  await migrateDatabase()
  console.log('Base de datos actualizada.')
} finally {
  await pool.end()
}
