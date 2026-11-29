import { createHash } from 'node:crypto'

const regionHosts: Record<string, string> = {
  de: 'storage.bunnycdn.com', uk: 'uk.storage.bunnycdn.com', ny: 'ny.storage.bunnycdn.com',
  la: 'la.storage.bunnycdn.com', sg: 'sg.storage.bunnycdn.com', se: 'se.storage.bunnycdn.com',
  br: 'br.storage.bunnycdn.com', jh: 'jh.storage.bunnycdn.com', syd: 'syd.storage.bunnycdn.com',
}
const values = [process.env.BUNNY_STORAGE_ZONE, process.env.BUNNY_STORAGE_PASSWORD, process.env.BUNNY_STORAGE_REGION]
const configured = values.some(Boolean)
if (configured && values.some(value => !value)) throw new Error('Completá todas las variables de Bunny Storage o dejalas vacías.')
const [zone, password, region] = values
if (configured && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(zone!)) throw new Error('El nombre de la Storage Zone no es válido.')
if (configured && !Object.hasOwn(regionHosts, region!)) throw new Error('BUNNY_STORAGE_REGION no es una región compatible.')
const endpoint = configured ? (process.env.NODE_ENV === 'test' && process.env.BUNNY_TEST_ENDPOINT ? process.env.BUNNY_TEST_ENDPOINT : `https://${regionHosts[region!]}`) : ''

export function usesBunny() { return configured }
function objectUrl(key: string, thumbnail: boolean | null) {
  if (!configured || !zone || !password) throw new Error('Bunny Storage no está configurado.')
  if (!/^menu\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key)) throw new Error('Referencia de foto inválida.')
  return `${endpoint}/${encodeURIComponent(zone)}/${key}/${thumbnail === null ? '' : `${thumbnail ? 'thumb' : 'full'}.webp`}`
}
async function request(key: string, thumbnail: boolean | null, method: 'PUT' | 'GET' | 'DELETE', data?: Buffer) {
  const headers: Record<string, string> = { AccessKey: password! }
  if (data) {
    headers['Content-Type'] = 'application/octet-stream'
    headers.Checksum = createHash('sha256').update(data).digest('hex').toUpperCase()
  }
  const response = await fetch(objectUrl(key, thumbnail), { method, headers, body: data ? new Uint8Array(data) : undefined, redirect: 'error', signal: AbortSignal.timeout(20_000) })
  if (!response.ok && !(response.status === 404 && (method === 'DELETE' || (method === 'GET' && thumbnail === null)))) throw new Error(`Bunny Storage respondió con estado ${response.status}.`)
  return response
}
export async function removeBunnyPhotos(key: string) {
  await Promise.all([false, true].map(thumbnail => request(key, thumbnail, 'DELETE')))
  const listing = await request(key, null, 'GET')
  if (listing.status === 404) return
  const entries: unknown = await listing.json()
  if (!Array.isArray(entries) || entries.length > 0) throw new Error('La carpeta contiene archivos adicionales; no se eliminó.')
  await request(key, null, 'DELETE')
}
export async function uploadBunnyPhotos(key: string, image: Buffer, thumbnail: Buffer) {
  try {
    await request(key, false, 'PUT', image)
    await request(key, true, 'PUT', thumbnail)
  } catch (error) {
    await removeBunnyPhotos(key).catch(() => console.error('No se pudo limpiar una foto incompleta en Bunny Storage.'))
    throw error
  }
}
export async function readBunnyPhoto(key: string, thumbnail: boolean) {
  const response = await request(key, thumbnail, 'GET')
  const maxSize = 8 * 1024 * 1024
  if (Number(response.headers.get('content-length')) > maxSize) throw new Error('La foto almacenada supera el tamaño permitido.')
  if (!response.body) throw new Error('La foto no está disponible en Bunny Storage.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > maxSize) throw new Error('La foto almacenada supera el tamaño permitido.')
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks, size)
}
