import { createApp } from './app.js'
import { config } from './config.js'

const host = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
createApp().listen(config.port, host, () => console.log(`Servidor disponible en el puerto ${config.port}`))
