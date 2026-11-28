import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { Pool } from 'pg'
import { config } from './config.js'

export const pool = new Pool({ connectionString: config.databaseUrl })

// Solo el script local de inicialización crea una instancia que permite el registro.
export function createAuth(allowSignUp = false) {
  return betterAuth({
    database: pool,
    baseURL: config.origin,
    secret: config.secret,
    trustedOrigins: [config.origin],
    emailAndPassword: { enabled: true, disableSignUp: !allowSignUp, autoSignIn: false },
    databaseHooks: { session: { create: { before: async (_session, context) => {
      if (context?.path !== '/sign-in/email') return
      const result = await pool.query('SELECT count(*)::int AS count FROM "session" WHERE "expiresAt" > now()')
      if (result.rows[0].count >= 6) throw new APIError('CONFLICT', { code: 'SESSION_LIMIT_REACHED', message: 'Ya hay seis sesiones activas. Cerrá una sesión para ingresar.' })
    } } } },
    rateLimit: { enabled: false },
    advanced: { useSecureCookies: process.env.NODE_ENV === 'production' },
  })
}
export const auth = createAuth()
