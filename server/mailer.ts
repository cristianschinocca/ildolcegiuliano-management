const apiKey = process.env.RESEND_API_KEY
const from = process.env.RESEND_FROM_EMAIL
if (Boolean(apiKey) !== Boolean(from)) throw new Error('Configurá RESEND_API_KEY y RESEND_FROM_EMAIL juntos.')
if (from && (from.length > 254 || /[\r\n]/.test(from))) throw new Error('RESEND_FROM_EMAIL no es válido.')
export const recoveryAvailable = Boolean(apiKey && from)

export async function sendPasswordReset(to: string, url: string) {
  if (!apiKey || !from) throw new Error('Resend no está configurado.')
  const endpoint = process.env.NODE_ENV === 'test' && process.env.RESEND_TEST_ENDPOINT ? process.env.RESEND_TEST_ENDPOINT : 'https://api.resend.com/emails'
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'User-Agent': 'ildolcegiuliano/1.0' },
    body: JSON.stringify({ from, to: [to], subject: 'Recuperar acceso a Il Dolce Giuliano', text: `Recibimos una solicitud para cambiar tu contraseña.\n\nAbrí este enlace para continuar:\n${url}\n\nEl enlace vence en una hora. Si no solicitaste el cambio, ignorá este mensaje.` }),
    redirect: 'error', signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    console.error(`Resend rechazó el correo de recuperación (HTTP ${response.status}).`)
    throw new Error('No se pudo enviar el correo de recuperación.')
  }
}
