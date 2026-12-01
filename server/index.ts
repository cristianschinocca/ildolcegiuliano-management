import { createApp } from './app.js'
import { config } from './config.js'
import { expireStagedPhotos, retryPhotoDeletions } from './menu/photo-cleanup.js'
import { pool } from './auth.js'

const host = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
const server = createApp().listen(config.port, host, () => console.log(`Servidor disponible en el puerto ${config.port}`))
async function maintainPhotos() { await expireStagedPhotos(); await retryPhotoDeletions() }
let maintenance: Promise<void> | undefined
function scheduleMaintenance() {
  if (maintenance) return
  maintenance = maintainPhotos().catch(() => console.error('No se pudieron revisar las fotos pendientes de eliminación.')).finally(() => { maintenance = undefined })
}
scheduleMaintenance()
const timer = setInterval(scheduleMaintenance, 60_000)
timer.unref()

let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  clearInterval(timer)
  const deadline = setTimeout(() => { console.error('El cierre del servidor excedió el tiempo límite.'); process.exit(1) }, 10_000)
  deadline.unref()
  server.close(() => {
    void (async () => {
      await maintenance
      await pool.end()
      clearTimeout(deadline)
    })().catch(() => { console.error('No se pudo cerrar el servidor correctamente.'); process.exitCode = 1 })
  })
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
