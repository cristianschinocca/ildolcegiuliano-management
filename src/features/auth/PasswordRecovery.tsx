import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, KeyRound, LockKeyhole, Mail } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import MenuBrand from '@/components/MenuBrand'

export default function PasswordRecovery({ reset }: { reset: boolean }) {
  const [available, setAvailable] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [codeStep, setCodeStep] = useState(false)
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
    if (codeStep && password !== confirmation) { setError('Las contraseñas no coinciden.'); return }
    setBusy(true)
    try {
      const result = codeStep
        ? await authClient.emailOtp.resetPassword({ email: email.trim(), otp, password })
        : await authClient.emailOtp.requestPasswordReset({ email: email.trim() })
      if (result.error) {
        setError(result.error.status === 429 ? 'Demasiados intentos. Esperá un momento y volvé a intentar.' : codeStep ? 'El código es incorrecto, venció o alcanzó el límite de intentos. Solicitá uno nuevo.' : 'No se pudo procesar la solicitud. Intentá nuevamente.')
        return
      }
      if (!codeStep) { setCodeStep(true); return }
      setPassword(''); setConfirmation(''); setOtp(''); setDone(true)
    } catch { setError('No se pudo conectar. Intentá nuevamente.') }
    finally { setBusy(false) }
  }
  return <main className="login-page"><header className="login-top"><MenuBrand/><a href="/login" className="back-link"><ArrowLeft size={17} aria-hidden="true"/> Volver al ingreso</a></header><div className="login-layout"><section className="login-panel"><div className="login-form-wrap"><div className="login-card-heading"><span className="login-icon" aria-hidden="true"><LockKeyhole size={21}/></span><p>Seguridad de tu cuenta</p></div><h1>{reset || codeStep ? 'Crear nueva contraseña' : 'Recuperar acceso'}</h1>
    {available === null ? <p className="login-subtitle" role="status">Comprobando disponibilidad…</p> : !available ? <p className="login-subtitle">La recuperación por correo todavía no está configurada. Contactá al administrador.</p> : done ? <><p className="login-subtitle" role="status">Tu contraseña se actualizó. Ya podés ingresar.</p><a href="/login" className="back-link">Volver al ingreso</a></> : reset ? <><p className="login-subtitle">Para recuperar el acceso, solicitá un código nuevo.</p><a href="/recuperar" className="back-link">Solicitar un código</a></> : <><p className="login-subtitle" role={codeStep ? 'status' : undefined}>{codeStep ? 'Si existe una cuenta con ese correo, recibirás un código válido por 10 minutos.' : 'Ingresá tu correo y te enviaremos un código de recuperación.'}</p><form onSubmit={submit}>
      {!reset && !codeStep && <><label htmlFor="recovery-email"><Mail size={16} aria-hidden="true"/> Correo electrónico</label><input className="login-shadow-input" id="recovery-email" placeholder="nombre@ejemplo.com" type="email" autoComplete="email" maxLength={254} required value={email} onChange={event => setEmail(event.target.value)}/></>}
      {!reset && codeStep && <><label htmlFor="recovery-code"><KeyRound size={16} aria-hidden="true"/> Código de recuperación</label><input className="login-shadow-input" id="recovery-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} placeholder="123456" required value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))}/></>}
      {(reset || codeStep) && <><label htmlFor="new-password"><KeyRound size={16} aria-hidden="true"/> Nueva contraseña</label><input className="login-shadow-input" id="new-password" type="password" placeholder="••••••••" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)}/><label htmlFor="confirm-password"><KeyRound size={16} aria-hidden="true"/> Repetir contraseña</label><input className="login-shadow-input" id="confirm-password" type="password" placeholder="••••••••" autoComplete="new-password" minLength={8} maxLength={128} required value={confirmation} onChange={event => setConfirmation(event.target.value)}/></>}
      {error && <p className="form-message" role="alert">{error}</p>}<Button className="submit-button login-sweep-button" disabled={busy} type="submit">{busy ? 'Procesando…' : codeStep ? 'Actualizar contraseña' : 'Enviar código'} <ArrowRight size={17} aria-hidden="true"/></Button>
      {!reset && codeStep && <button type="button" className="recovery-back" disabled={busy} onClick={() => { setCodeStep(false); setOtp(''); setPassword(''); setConfirmation(''); setError('') }}>Cambiar correo o solicitar otro código</button>}
    </form></>}
  </div></section></div><div className="login-footer">Acceso para personal autorizado</div></main>
}
