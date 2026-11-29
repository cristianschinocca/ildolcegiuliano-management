const ttlMs = 5_000
const maxEntries = 128
const entries = new Map<string, { expiresAt: number; value: Promise<unknown> }>()

export function invalidateMenuCache() { entries.clear() }

export async function cachedMenu<T>(key: string, load: () => Promise<T>): Promise<T> {
  const existing = entries.get(key)
  if (existing && existing.expiresAt > Date.now()) return existing.value as Promise<T>
  if (existing) entries.delete(key)
  if (entries.size >= maxEntries) entries.delete(entries.keys().next().value!)
  const entry = { expiresAt: Date.now() + ttlMs, value: Promise.resolve().then(load) }
  entries.set(key, entry)
  try { return await entry.value }
  catch (error) { if (entries.get(key) === entry) entries.delete(key); throw error }
}
