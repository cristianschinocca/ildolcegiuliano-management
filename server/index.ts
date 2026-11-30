import { createApp } from './app.js'
import { config } from './config.js'
import { expireStagedPhotos, retryPhotoDeletions } from './photo-cleanup.js'

const host = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
createApp().listen(config.port, host, () => console.log(`Servidor disponible en el puerto ${config.port}`))
async function maintainPhotos() { await expireStagedPhotos(); await retryPhotoDeletions() }
void maintainPhotos().catch(() => console.error('No se pudieron revisar las fotos pendientes de eliminación.'))
setInterval(() => { void maintainPhotos().catch(() => console.error('No se pudieron revisar las fotos pendientes de eliminación.')) }, 60_000).unref()
