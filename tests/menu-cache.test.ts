import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cachedMenu, invalidateMenuCache } from '../server/menu/menu-cache.js'

test('la caché agrupa lecturas e invalida datos incluso con consultas pendientes', async () => {
  invalidateMenuCache()
  let resolveFirst!: (value: string) => void
  let calls = 0
  const first = cachedMenu('categories', () => { calls++; return new Promise<string>(resolve => { resolveFirst = resolve }) })
  const duplicate = cachedMenu('categories', async () => { calls++; return 'incorrecto' })
  await Promise.resolve()
  assert.equal(calls, 1)
  invalidateMenuCache()
  assert.equal(await cachedMenu('categories', async () => 'actualizado'), 'actualizado')
  resolveFirst('anterior')
  assert.equal(await first, 'anterior')
  assert.equal(await duplicate, 'anterior')
  assert.equal(await cachedMenu('categories', async () => 'incorrecto'), 'actualizado')
  await assert.rejects(cachedMenu('error', async () => { throw new Error('error esperado') }))
  assert.equal(await cachedMenu('error', async () => 'recuperado'), 'recuperado')
  invalidateMenuCache()
})
