import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, KeyRound, LockKeyhole, Mail } from 'lucide-react'
import { authClient } from './lib/auth-client'
import { Button } from './components/ui/button'

export default function PasswordRecovery({ reset }: { reset: boolean }) {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') ?? '')
  const [available, setAvailable] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (reset && window.location.search) window.history.replaceState(null, '', window.location.pathname)
    const controller = new AbortController()
    fetch('/api/auth/recovery-status', { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error()
      return response.json() as Promise<{ available: boolean }>
    }).then(result => setAvailable(result.available)).catch(() => { if (!controller.signal.aborted) setAvailable(false) })
    return () => controller.abort()
  }, [reset])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (reset && password !== confirmation) { setError('Las contraseñas no coinciden.'); return }
    setBusy(true)
    try {
      const result = reset
        ? await authClient.resetPassword({ token, newPassword: password })
        : await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${window.location.origin}/restablecer` })
      if (result.error) {
        setError(result.error.status === 429 ? 'Demasiados intentos. Esperá un momento y volvé a intentar.' : reset ? 'El enlace no es válido o venció. Solicitá uno nuevo.' : 'No se pudo procesar la solicitud. Intentá nuevamente.')
        return
      }
      setPassword(''); setConfirmation(''); setDone(true)
    } catch { setError('No se pudo conectar. Intentá nuevamente.') }
    finally { setBusy(false) }
  }
  return <main className="login-page"><header className="login-top"><a href="/" className="brand" aria-label="Il Dolce Giuliano, ir al inicio"><span>IL DOLCE</span><strong>GIULIANO</strong></a><a href="/login" className="back-link"><ArrowLeft size={17} aria-hidden="true"/> Volver al ingreso</a></header><div className="login-layout"><section className="login-panel"><div className="login-form-wrap"><div className="login-card-heading"><span className="login-icon" aria-hidden="true"><LockKeyhole size={21}/></span><div><p>IL DOLCE GIULIANO</p><span>Sistema de gestión</span></div></div><h1>{reset ? 'Crear nueva contraseña' : 'Recuperar acceso'}</h1>
    {available === null ? <p className="login-subtitle" role="status">Comprobando disponibilidad…</p> : !available ? <p className="login-subtitle">La recuperación por correo todavía no está configurada. Contactá al administrador.</p> : done ? <><p className="login-subtitle" role="status">{reset ? 'Tu contraseña se actualizó. Ya podés ingresar.' : 'Si existe una cuenta con ese correo, recibirás un enlace para recuperar el acceso.'}</p><a href="/login" className="back-link">Volver al ingreso</a></> : reset && !token ? <><p className="login-subtitle">El enlace no es válido o venció.</p><a href="/recuperar" className="back-link">Solicitar otro enlace</a></> : <><p className="login-subtitle">{reset ? 'Ingresá una contraseña nueva para tu cuenta.' : 'Ingresá tu correo y te enviaremos un enlace de recuperación.'}</p><form onSubmit={submit}>{reset ? <><label htmlFor="new-password"><KeyRound size={16} aria-hidden="true"/> Nueva contraseña</label><input id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)}/><label htmlFor="confirm-password"><KeyRound size={16} aria-hidden="true"/> Repetir contraseña</label><input id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirmation} onChange={event => setConfirmation(event.target.value)}/></> : <><label htmlFor="recovery-email"><Mail size={16} aria-hidden="true"/> Correo electrónico</label><input id="recovery-email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={event => setEmail(event.target.value)}/></>}{error && <p className="form-message" role="alert">{error}</p>}<Button className="submit-button" disabled={busy} type="submit">{busy ? 'Procesando…' : reset ? 'Actualizar contraseña' : 'Enviar enlace'}</Button></form></>}
  </div></section></div><div className="login-footer">Acceso para personal autorizado</div></main>
}
