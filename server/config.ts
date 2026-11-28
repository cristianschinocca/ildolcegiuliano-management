import 'dotenv/config'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Falta la variable de entorno ${name}`)
  return value
}

const origin = new URL(required('APP_ORIGIN'))
if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== origin.href.replace(/\/$/, '')) {
  throw new Error('APP_ORIGIN debe ser un origen HTTP(S) sin ruta')
}
if (process.env.NODE_ENV === 'production' && origin.protocol !== 'https:') {
  throw new Error('APP_ORIGIN debe usar HTTPS en producción')
}
const secret = required('BETTER_AUTH_SECRET')
if (secret.length < 32) throw new Error('BETTER_AUTH_SECRET debe tener al menos 32 caracteres')

const databaseUrl = new URL(required('DATABASE_URL'))
if (process.env.DATABASE_HOST_OVERRIDE) databaseUrl.hostname = process.env.DATABASE_HOST_OVERRIDE
if (process.env.DATABASE_PORT_OVERRIDE) databaseUrl.port = process.env.DATABASE_PORT_OVERRIDE

export const config = { databaseUrl: databaseUrl.toString(), secret, origin: origin.origin, port: Number(process.env.PORT ?? 3001) }
