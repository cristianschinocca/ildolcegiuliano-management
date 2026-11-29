import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { toNodeHandler } from 'better-auth/node'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { auth } from './auth.js'
import { publicMenu, adminMenu } from './menu-routes.js'
import { teamRoutes } from './team-routes.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0)
  if (!Number.isInteger(proxyHops) || proxyHops < 0) throw new Error('TRUST_PROXY_HOPS debe ser un número entero no negativo')
  if (proxyHops) app.set('trust proxy', proxyHops)
  app.use('/api/auth/sign-in/email', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Demasiados intentos. Intentá nuevamente más tarde.' } }))
  app.use('/api/auth/change-password', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Demasiados intentos. Intentá nuevamente más tarde.' } }))
  app.all('/api/auth/{*path}', toNodeHandler(auth))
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
    app.use(express.static(dist, { setHeaders(response, filePath) {
      if (filePath.endsWith('.html')) response.setHeader('Cache-Control', 'no-cache')
      else if (/[/\\]assets[/\\].+-[A-Za-z0-9_-]{8,}\.[^/\\]+$/.test(filePath)) response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    } }))
    app.get('/{*path}', (_request, response) => { response.set('Cache-Control', 'no-cache'); response.sendFile(resolve(dist, 'index.html')) })
  }
  return app
}
