import { pool } from './auth.js'
import { migrateMenu } from './menu-migration.js'

try {
  await migrateMenu()
  console.log('Base de la carta actualizada.')
} finally {
  await pool.end()
}
