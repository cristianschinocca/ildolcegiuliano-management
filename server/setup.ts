import { getMigrations } from 'better-auth/db/migration'
import { createAuth, pool } from './auth.js'
import { migrateMenu } from './menu-migration.js'

const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase()
const password = process.env.INITIAL_ADMIN_PASSWORD
if (!email || !password || password.length < 8) {
  throw new Error('Definí INITIAL_ADMIN_EMAIL e INITIAL_ADMIN_PASSWORD (mínimo 8 caracteres)')
}

try {
  const setupAuth = createAuth(true)
  const { runMigrations } = await getMigrations(setupAuth.options)
  await runMigrations()
  await migrateMenu()
  const existing = await pool.query('SELECT id FROM "user" WHERE email = $1', [email])
  if (existing.rowCount) {
    console.log('La cuenta inicial ya existe; no se modificó.')
  } else {
    const created = await setupAuth.api.signUpEmail({ body: { email, password, name: 'Administrador' } })
    await pool.query(`UPDATE "user" SET team_role = 'owner' WHERE id = $1`, [created.user.id])
    console.log('Cuenta inicial creada.')
  }
} finally {
  await pool.end()
}
