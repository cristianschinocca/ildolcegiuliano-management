import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { Pool } from 'pg'
import { config } from './config.js'
import { recoveryAvailable, sendPasswordReset } from './mailer.js'

export const pool = new Pool({ connectionString: config.databaseUrl, max: 5, connectionTimeoutMillis: 2500 })
pool.on('error', () => console.error('Se perdió una conexión inactiva con PostgreSQL.'))

// Solo el script local de inicialización crea una instancia que permite el registro.
export function createAuth(allowSignUp = false) {
  return betterAuth({
    database: pool,
    baseURL: config.origin,
    secret: config.secret,
    trustedOrigins: [config.origin],
    session: { expiresIn: 24 * 60 * 60, updateAge: 0 },
    emailAndPassword: {
      enabled: true, disableSignUp: !allowSignUp, autoSignIn: false,
      ...(recoveryAvailable ? {
        resetPasswordTokenExpiresIn: 3600,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) => {
          void sendPasswordReset(user.email, url).catch(() => console.error('No se pudo enviar un correo de recuperación.'))
        },
      } : {}),
    },
    databaseHooks: { session: { create: { before: async (_session, context) => {
      if (context?.path !== '/sign-in/email') return
      const result = await pool.query('SELECT count(*)::int AS count FROM "session" WHERE "expiresAt" > now()')
      if (result.rows[0].count >= 6) throw new APIError('CONFLICT', { code: 'SESSION_LIMIT_REACHED', message: 'Ya hay seis sesiones activas. Cerrá una sesión para ingresar.' })
    } } } },
    rateLimit: { enabled: false },
    onAPIError: { throw: true },
    advanced: { useSecureCookies: process.env.NODE_ENV === 'production' },
  })
}
export const auth = createAuth()
