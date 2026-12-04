import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { toNodeHandler } from 'better-auth/node'
import { fromNodeHeaders } from 'better-auth/node'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { auth, pool, deliveryState } from './auth.js'
import { config } from './config.js'
import { publicMenu, adminMenu } from './menu/menu-routes.js'
import { teamRoutes } from './team-routes.js'
import { recoveryAvailable } from './mailer.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.get('/healthz', async (_request, response) => {
    try {
      await pool.query('SELECT 1')
      response.set('Cache-Control', 'no-store').status(200).json({ status: 'ok' })
    } catch {
      response.set('Cache-Control', 'no-store').status(503).json({ status: 'unavailable' })
    }
  })
  app.use(helmet({
    strictTransportSecurity: process.env.NODE_ENV === 'production' ? { maxAge: 15552000, includeSubDomains: false } : false,
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        connectSrc: ["'self'"],
        frameSrc: ['https://maps.google.com', 'https://www.google.com'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    } : false,
    referrerPolicy: { policy: 'no-referrer' },
  }))
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0)
  if (!Number.isInteger(proxyHops) || proxyHops < 0) throw new Error('TRUST_PROXY_HOPS debe ser un número entero no negativo')
  if (proxyHops) app.set('trust proxy', proxyHops)
  app.use('/api/auth', (_request, response, next) => { response.set('Cache-Control', 'no-store'); next() })
  app.use('/api/auth/sign-in/email', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Demasiados intentos. Intentá nuevamente más tarde.' } }))
  app.use('/api/auth/change-password', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Demasiados intentos. Intentá nuevamente más tarde.' } }))
  app.use('/api/auth/two-factor', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }))
  app.use('/api/auth/two-factor', async (request, response, next) => {
    if (!['/send-otp', '/verify-otp'].includes(request.path)) return response.status(404).json({ message: 'Ruta no encontrada.' })
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
    if (session) return response.status(403).json({ message: 'Operación no permitida.' })
    return next()
  })
  app.use('/api/admin/security/two-factor', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }), express.json({ limit: '4kb' }), async (request, response) => {
    response.set('Cache-Control', 'no-store')
    if (request.method !== 'POST' || request.get('Origin') !== config.origin) return response.status(403).json({ error: 'Origen no permitido.' })
    if (!recoveryAvailable) return response.status(503).json({ error: 'El correo no está configurado.' })
    const headers = fromNodeHeaders(request.headers)
    const session = await auth.api.getSession({ headers })
    if (!session) return response.status(401).json({ error: 'Iniciá sesión para continuar.' })
    const owner = await pool.query('SELECT team_role, "twoFactorEnabled" FROM "user" WHERE id = $1', [session.user.id])
    if (owner.rows[0]?.team_role !== 'owner') return response.status(403).json({ error: 'Solo el dueño puede activar esta opción.' })
    if (owner.rows[0].twoFactorEnabled) return response.status(409).json({ error: 'El segundo factor ya está activado.' })
    try {
      if (request.path === '/send') {
        if (typeof request.body?.password !== 'string' || request.body.password.length > 128) return response.status(400).json({ error: 'Ingresá tu contraseña.' })
        await auth.api.verifyPassword({ headers, body: { password: request.body.password } })
        await auth.api.sendVerificationOTP({ headers, body: { email: session.user.email, type: 'email-verification' } })
        return response.json({ ok: true })
      }
      if (request.path === '/activate') {
        if (typeof request.body?.otp !== 'string' || !/^\d{6}$/.test(request.body.otp)) return response.status(400).json({ error: 'Ingresá el código de seis dígitos.' })
        await auth.api.verifyEmailOTP({ headers, body: { email: session.user.email, otp: request.body.otp } })
        const result = await pool.query('UPDATE "user" SET "twoFactorEnabled" = true, "updatedAt" = now() WHERE id = $1 AND team_role = $2 AND EXISTS (SELECT 1 FROM "session" WHERE token = $3 AND "userId" = $1 AND "expiresAt" > now()) RETURNING id', [session.user.id, 'owner', session.session.token])
        if (!result.rowCount) return response.status(401).json({ error: 'La sesión ya no está disponible.' })
        return response.json({ ok: true })
      }
      return response.status(404).json({ error: 'Ruta no encontrada.' })
    } catch { return response.status(400).json({ error: 'No se pudo verificar la contraseña o el código, o enviar el correo. Intentá nuevamente.' }) }
  })
  app.use('/api/auth/email-otp', (request, response, next) => {
    if (!['/request-password-reset', '/reset-password'].includes(request.path)) return response.status(404).json({ message: 'Ruta no encontrada.' })
    return next()
  })
  app.use(['/api/auth/sign-in/email-otp', '/api/auth/forget-password/email-otp', '/api/auth/request-password-reset', '/api/auth/reset-password'], (_request, response) => response.status(404).json({ message: 'Ruta no encontrada.' }))
  app.use('/api/auth/email-otp/request-password-reset', rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Demasiados intentos. Intentá nuevamente más tarde.' } }))
  app.use('/api/auth/email-otp/reset-password', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Demasiados intentos. Intentá nuevamente más tarde.' } }))
  app.get('/api/auth/recovery-status', (_request, response) => { response.set('Cache-Control', 'no-store').json({ available: recoveryAvailable }) })
  app.use(['/api/auth/update-user', '/api/auth/change-password', '/api/auth/revoke-other-sessions', '/api/auth/list-sessions', '/api/auth/revoke-session', '/api/auth/revoke-sessions'], async (request, response, next) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
    if (!session) return response.status(401).json({ message: 'Iniciá sesión para continuar.' })
    const result = await pool.query('SELECT team_role FROM "user" WHERE id = $1', [session.user.id])
    if (result.rows[0]?.team_role !== 'owner') return response.status(403).json({ message: 'Solo el dueño puede acceder a configuración.' })
    return next()
  })
  app.all('/api/auth/{*path}', toNodeHandler(async request => {
    try { return await deliveryState.run({ failed: false }, async () => { const result = await auth.handler(request); return deliveryState.getStore()?.failed ? Response.json({ message: 'No se pudo enviar el código.' }, { status: 503 }) : result }) }
    catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P0001' && 'message' in error && error.message === 'SESSION_LIMIT_REACHED') {
        return Response.json({ code: 'SESSION_LIMIT_REACHED', message: 'Ya hay seis sesiones activas. Cerrá una sesión para ingresar.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } })
      }
      throw error
    }
  }))
  app.use('/api/menu', publicMenu)
  app.use('/api/admin/menu', adminMenu)
  app.use('/api/admin/team', teamRoutes)
  app.use('/api', (_request, response) => response.status(404).json({ error: 'Ruta no encontrada' }))
  app.use('/api', (error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    if (error instanceof SyntaxError) return response.status(400).json({ error: 'Los datos enviados no son válidos.' })
    if (typeof error === 'object' && error !== null && 'status' in error && error.status === 413) return response.status(413).json({ error: 'Los datos enviados son demasiado grandes.' })
    console.error('Error al procesar la solicitud de la carta.')
    return response.status(500).json({ error: 'No se pudo procesar la solicitud. Intentá nuevamente.' })
  })

  if (process.env.NODE_ENV === 'production') {
    const dist = resolve(fileURLToPath(new URL('../dist', import.meta.url)))
    app.use(['/dashboard', '/login', '/recuperar', '/restablecer'], (_request, response, next) => {
      response.set('X-Robots-Tag', 'noindex, nofollow')
      next()
    })
    app.use(express.static(dist, { setHeaders(response, filePath) {
      if (filePath.endsWith('.html')) response.setHeader('Cache-Control', 'no-cache')
      else if (/[/\\]assets[/\\].+-[A-Za-z0-9_-]{8,}\.[^/\\]+$/.test(filePath)) response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    } }))
    app.get('/{*path}', (_request, response) => { response.set('Cache-Control', 'no-cache'); response.sendFile(resolve(dist, 'index.html')) })
  }
  return app
}
