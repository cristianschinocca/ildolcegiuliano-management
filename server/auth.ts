import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { emailOTP, twoFactor } from 'better-auth/plugins'
import { createHmac } from 'node:crypto'
import { Pool } from 'pg'
import { config } from './config.js'
import { recoveryAvailable, sendPasswordResetCode, sendLoginCode } from './mailer.js'
import { AsyncLocalStorage } from 'node:async_hooks'

export const deliveryState = new AsyncLocalStorage<{ failed: boolean }>()

export const pool = new Pool({ connectionString: config.databaseUrl, max: 5, connectionTimeoutMillis: 2500 })
pool.on('error', () => console.error('Se perdió una conexión inactiva con PostgreSQL.'))
async function canRecover(email: string) {
  const result = await pool.query('SELECT 1 FROM "user" WHERE lower(email) = lower($1) AND team_role = $2', [email, 'owner'])
  return Boolean(result.rowCount)
}

// Solo el script local de inicialización crea una instancia que permite el registro.
export function createAuth(allowSignUp = false) {
  return betterAuth({
    database: pool,
    baseURL: config.origin,
    secret: config.secret,
    trustedOrigins: [config.origin],
    session: { expiresIn: 24 * 60 * 60, updateAge: 0 },
    plugins: [twoFactor({ trustDeviceMaxAge: 30 * 24 * 60 * 60, totpOptions: { disable: true }, otpOptions: { period: 10, allowedAttempts: 5, storeOTP: { hash: async otp => createHmac('sha256', config.secret).update(otp).digest('hex') }, async sendOTP({ user, otp }) { try { await sendLoginCode(user.email, otp) } catch { const state = deliveryState.getStore(); if (state) state.failed = true } } } }), ...(recoveryAvailable ? [emailOTP({
      otpLength: 6, expiresIn: 600, allowedAttempts: 5,
      storeOTP: { hash: async otp => createHmac('sha256', config.secret).update(otp).digest('hex') },
      disableSignUp: true,
      async sendVerificationOTP({ email, otp, type }) {
        if (type === 'email-verification' && await canRecover(email)) { await sendLoginCode(email, otp); return }
        if (type !== 'forget-password' || !await canRecover(email)) return
        void sendPasswordResetCode(email, otp).catch(() => console.error('No se pudo enviar el código de recuperación.'))
      },
    })] : [])],
    hooks: { before: createAuthMiddleware(async ctx => {
      if (ctx.path === '/email-otp/reset-password' && (typeof ctx.body?.email !== 'string' || !await canRecover(ctx.body.email))) {
        throw new APIError('BAD_REQUEST', { code: 'INVALID_OTP', message: 'Invalid OTP' })
      }
    }), after: createAuthMiddleware(async ctx => {
      if (ctx.path === '/change-password' && ctx.context.session?.user.id) {
        await pool.query('DELETE FROM "verification" WHERE value = $1 AND identifier LIKE $2', [ctx.context.session.user.id, 'trust-device-%'])
      }
      if (ctx.path === '/email-otp/reset-password' && typeof ctx.body?.email === 'string') {
        await pool.query('DELETE FROM "verification" WHERE identifier LIKE $1 AND value IN (SELECT id FROM "user" WHERE lower(email) = lower($2))', ['trust-device-%', ctx.body.email])
      }
    }) },
    emailAndPassword: {
      enabled: true, disableSignUp: !allowSignUp, autoSignIn: false,
      ...(recoveryAvailable ? {
        revokeSessionsOnPasswordReset: true,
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
