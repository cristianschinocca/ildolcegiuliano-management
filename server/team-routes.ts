import { json, Router } from 'express'
import { fromNodeHeaders } from 'better-auth/node'
import { z } from 'zod'
import { auth, createAuth, pool } from './auth.js'
import { config } from './config.js'

const registration = createAuth(true)
const roles = z.enum(['owner', 'employee'])
const createMember = z.object({ name: z.string().trim().min(1).max(100), email: z.email().trim().max(254).transform(value => value.toLowerCase()).refine(value => /^[a-z0-9]+(?:[._-][a-z0-9]+)*@ildolcegiuliano\.com$/.test(value)), password: z.string().min(8).max(128), role: roles }).strict()
const changeRole = z.object({ role: roles.optional(), name: z.string().trim().min(1).max(100).optional(), email: z.email().trim().max(254).transform(value => value.toLowerCase()).optional(), password: z.string().min(8).max(128).optional() }).strict().refine(value => Object.keys(value).length > 0)

export const teamRoutes = Router()
teamRoutes.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
teamRoutes.use(async (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('Origin') !== config.origin) return res.status(403).json({ error: 'Origen no permitido.' })
  const { response: session, headers } = await auth.api.getSession({ headers: fromNodeHeaders(req.headers), returnHeaders: true })
  for (const cookie of headers.getSetCookie()) res.append('Set-Cookie', cookie)
  if (!session) return res.status(401).json({ error: 'Iniciá sesión para continuar.' })
  const result = await pool.query('SELECT team_role FROM "user" WHERE id = $1', [session.user.id])
  if (!result.rowCount) return res.status(401).json({ error: 'La cuenta no está disponible.' })
  res.locals.userId = session.user.id
  res.locals.role = result.rows[0].team_role
  return next()
})
teamRoutes.get('/me', (_req, res) => res.json({ role: res.locals.role }))
teamRoutes.use((_req, res, next) => res.locals.role === 'owner' ? next() : res.status(403).json({ error: 'Solo el dueño puede administrar el equipo.' }))
teamRoutes.use(json({ limit: '16kb' }))
teamRoutes.get('/', async (_req, res) => {
  const members = await pool.query('SELECT id, name, email, team_role AS role FROM "user" ORDER BY "createdAt", id')
  res.json(members.rows)
})
teamRoutes.post('/', async (req, res) => {
  const input = createMember.safeParse(req.body)
  if (!input.success) return res.status(400).json({ error: 'Revisá el nombre, el correo, la contraseña y el rol.' })
  const client = await pool.connect()
  let createdId: string | undefined
  try {
    await client.query('BEGIN')
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [94721003])
    if (!lock.rows[0].locked) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Hay otra modificación en curso. Intentá nuevamente.' }) }
    const actor = await client.query('SELECT team_role FROM "user" WHERE id = $1', [res.locals.userId])
    if (actor.rows[0]?.team_role !== 'owner') { await client.query('ROLLBACK'); return res.status(403).json({ error: 'Solo el dueño puede administrar el equipo.' }) }
    const existing = await client.query('SELECT count(*)::int AS count FROM "user"')
    if (existing.rows[0].count >= 5) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'El equipo ya tiene el máximo de 5 integrantes.' }) }
    const duplicate = await client.query('SELECT 1 FROM "user" WHERE lower(email) = $1', [input.data.email])
    if (duplicate.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' }) }
    const created = await registration.api.signUpEmail({ body: { name: input.data.name, email: input.data.email, password: input.data.password } })
    createdId = created.user.id
    const result = await client.query('UPDATE "user" SET team_role = $2 WHERE id = $1 RETURNING id, name, email, team_role AS role', [createdId, input.data.role])
    await client.query('COMMIT')
    return res.status(201).json(result.rows[0])
  } catch (error) {
    await client.query('ROLLBACK')
    if (createdId) await pool.query('DELETE FROM "user" WHERE id = $1', [createdId])
    throw error
  } finally { client.release() }
})
teamRoutes.patch('/:id', async (req, res) => {
  const input = changeRole.safeParse(req.body)
  if (!input.success || !req.params.id || req.params.id.length > 128) return res.status(400).json({ error: 'Rol inválido.' })
  if (req.params.id === res.locals.userId) return res.status(400).json({ error: 'No podés cambiar tu propio rol.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [94721003])
    if (!lock.rows[0].locked) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Hay otra modificación en curso. Intentá nuevamente.' }) }
    const actor = await client.query('SELECT team_role FROM "user" WHERE id = $1', [res.locals.userId])
    if (actor.rows[0]?.team_role !== 'owner') { await client.query('ROLLBACK'); return res.status(403).json({ error: 'Solo el dueño puede administrar el equipo.' }) }
    if (input.data.email) {
      const duplicate = await client.query('SELECT 1 FROM "user" WHERE lower(email) = $1 AND id <> $2', [input.data.email, req.params.id])
      if (duplicate.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' }) }
    }
    const previous = await client.query('SELECT email, "twoFactorEnabled" FROM "user" WHERE id = $1 FOR UPDATE', [req.params.id])
    if (input.data.role === 'employee' && previous.rows[0]?.twoFactorEnabled) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'No se puede cambiar el rol mientras la verificación en dos pasos esté activa.' }) }
    const emailChanged = Boolean(previous.rowCount && input.data.email && previous.rows[0].email.toLowerCase() !== input.data.email)
    const result = await client.query('UPDATE "user" SET team_role = COALESCE($2, team_role), name = COALESCE($3, name), email = COALESCE($4, email), "emailVerified" = CASE WHEN $5 THEN false ELSE "emailVerified" END, "updatedAt" = now() WHERE id = $1 RETURNING id, name, email, team_role AS role', [req.params.id, input.data.role ?? null, input.data.name ?? null, input.data.email ?? null, emailChanged])
    if (input.data.password && result.rowCount) {
      const hash = await (await auth.$context).password.hash(input.data.password)
      const account = await client.query('UPDATE "account" SET password = $2, "updatedAt" = now() WHERE "userId" = $1 AND "providerId" = $3 RETURNING id', [req.params.id, hash, 'credential'])
      if (!account.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'La cuenta no tiene acceso con contraseña.' }) }
      await client.query('DELETE FROM "verification" WHERE value = $1 AND identifier LIKE $2', [req.params.id, 'reset-password:%'])
    }
    if (emailChanged || input.data.password) await client.query('DELETE FROM "session" WHERE "userId" = $1', [req.params.id])
    await client.query('COMMIT')
    if (!result.rowCount) return res.status(404).json({ error: 'Integrante no encontrado.' })
    return res.json(result.rows[0])
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
})
teamRoutes.post('/:id/revoke-sessions', async (req, res) => {
  if (!req.params.id || req.params.id.length > 128 || req.params.id === res.locals.userId) return res.status(400).json({ error: 'Seleccioná otra cuenta del equipo.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [94721003])
    if (!lock.rows[0].locked) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Hay otra modificación en curso. Intentá nuevamente.' }) }
    const actor = await client.query('SELECT team_role FROM "user" WHERE id = $1', [res.locals.userId])
    if (actor.rows[0]?.team_role !== 'owner') { await client.query('ROLLBACK'); return res.status(403).json({ error: 'Solo el dueño puede administrar el equipo.' }) }
    const target = await client.query('SELECT id FROM "user" WHERE id = $1', [req.params.id])
    if (!target.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Integrante no encontrado.' }) }
    const removed = await client.query('DELETE FROM "session" WHERE "userId" = $1', [req.params.id])
    await client.query('COMMIT')
    return res.json({ count: removed.rowCount })
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
})
teamRoutes.delete('/:id', async (req, res) => {
  if (!req.params.id || req.params.id.length > 128) return res.status(400).json({ error: 'Integrante inválido.' })
  if (req.params.id === res.locals.userId) return res.status(400).json({ error: 'No podés eliminar tu propia cuenta.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [94721003])
    if (!lock.rows[0].locked) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Hay otra modificación en curso. Intentá nuevamente.' }) }
    const actor = await client.query('SELECT team_role FROM "user" WHERE id = $1', [res.locals.userId])
    if (actor.rows[0]?.team_role !== 'owner') { await client.query('ROLLBACK'); return res.status(403).json({ error: 'Solo el dueño puede administrar el equipo.' }) }
    const result = await client.query('DELETE FROM "user" WHERE id = $1 RETURNING id', [req.params.id])
    await client.query('COMMIT')
    return result.rowCount ? res.status(204).end() : res.status(404).json({ error: 'Integrante no encontrado.' })
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
})
