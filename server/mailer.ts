import { config } from './config.js'

const apiKey = process.env.RESEND_API_KEY
const from = process.env.RESEND_FROM_EMAIL
if (Boolean(apiKey) !== Boolean(from)) throw new Error('Configurá RESEND_API_KEY y RESEND_FROM_EMAIL juntos.')
if (from && (from.length > 254 || /[\r\n]/.test(from))) throw new Error('RESEND_FROM_EMAIL no es válido.')
export const recoveryAvailable = Boolean(apiKey && from)

function codeEmailHtml(otp: string, purpose: 'recovery' | 'login') {
  if (!/^\d{6}$/.test(otp)) throw new Error('Código inválido.')
  const logoUrl = `${config.origin}/favicon.png`
  const recovery = purpose === 'recovery'
  const title = recovery ? 'Recuperá tu acceso' : 'Confirmá tu ingreso'
  const description = recovery ? 'Recibimos una solicitud para cambiar la contraseña de tu cuenta. Ingresá este código en la página de recuperación:' : 'Ingresá este código para confirmar el inicio de sesión en tu cuenta:'
  const label = recovery ? 'Código de recuperación' : 'Código de acceso'
  const notice = recovery ? 'Si no solicitaste este cambio, ignorá este correo. Tu contraseña seguirá siendo la misma.' : 'Si no intentaste ingresar, cambiá tu contraseña y contactá al administrador.'
  return `<!doctype html>
<html lang="es-AR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#edf4f8;color:#17364d;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;overflow:hidden;opacity:0;">Tu ${label.toLowerCase()} vence en 10 minutos.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#edf4f8;"><tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;">
      <tr><td style="padding:20px 28px;background:#153f5d;border-radius:14px 14px 0 0;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="padding-right:12px;"><img src="${logoUrl}" width="44" height="44" alt="" style="display:block;border:0;border-radius:10px;"></td><td style="color:#ffffff;font-size:16px;font-weight:700;line-height:1.3;">Il Dolce Giuliano</td></tr></table>
      </td></tr>
      <tr><td style="padding:36px 28px 32px;background:#ffffff;border:1px solid #d9e7ef;border-top:0;border-radius:0 0 14px 14px;">
        <h1 style="margin:0 0 14px;color:#15364d;font-size:26px;line-height:1.25;">${title}</h1>
        <p style="margin:0 0 24px;color:#405d70;font-size:15px;line-height:1.6;">${description}</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:22px 12px;background:#edf6fb;border:1px solid #d6e9f3;border-radius:10px;">
          <p style="margin:0 0 8px;color:#42677d;font-size:13px;line-height:1.4;">${label}</p>
          <p style="margin:0;color:#155d89;font-size:32px;font-weight:700;letter-spacing:6px;line-height:1.25;">${otp}</p>
        </td></tr></table>
        <p style="margin:22px 0 0;color:#405d70;font-size:14px;line-height:1.6;">El código vence en <strong style="color:#17364d;">10 minutos</strong>. No lo compartas con nadie.</p>
        <p style="margin:22px 0 0;padding-top:20px;border-top:1px solid #e3edf3;color:#526d7d;font-size:13px;line-height:1.6;">${notice}</p>
      </td></tr>
      <tr><td align="center" style="padding:22px 12px 0;color:#627d8e;font-size:12px;line-height:1.5;">Il Dolce Giuliano · Tapiales, Buenos Aires</td></tr>
    </table>
  </td></tr></table>
</body></html>`
}

export function recoveryEmailHtml(otp: string) { return codeEmailHtml(otp, 'recovery') }

export function loginEmailHtml(otp: string) { return codeEmailHtml(otp, 'login') }

async function sendCode(to: string, otp: string, purpose: 'recovery' | 'login') {
  const html = codeEmailHtml(otp, purpose)
  const recovery = purpose === 'recovery'
  const text = recovery ? `Recibimos una solicitud para cambiar tu contraseña.\n\nTu código de recuperación es: ${otp}\n\nEl código vence en 10 minutos. No lo compartas con nadie. Si no solicitaste el cambio, ignorá este mensaje.` : `Tu código para confirmar el ingreso es: ${otp}\n\nEl código vence en 10 minutos. No lo compartas con nadie. Si no intentaste ingresar, cambiá tu contraseña y contactá al administrador.`
  if (!apiKey || !from) throw new Error('Resend no está configurado.')
  const endpoint = process.env.NODE_ENV === 'test' && process.env.RESEND_TEST_ENDPOINT ? process.env.RESEND_TEST_ENDPOINT : 'https://api.resend.com/emails'
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'User-Agent': 'ildolcegiuliano/1.0' },
    body: JSON.stringify({ from, to: [to], subject: recovery ? 'Recuperar acceso a Il Dolce Giuliano' : 'Confirmá tu ingreso a Il Dolce Giuliano', text, html }),
    redirect: 'error', signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    console.error(`Resend rechazó el correo (HTTP ${response.status}).`)
    throw new Error('No se pudo enviar el correo.')
  }
}

export async function sendPasswordResetCode(to: string, otp: string) { return sendCode(to, otp, 'recovery') }
export async function sendLoginCode(to: string, otp: string) { return sendCode(to, otp, 'login') }
