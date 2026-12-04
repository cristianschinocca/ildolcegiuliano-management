import { lazy, Suspense, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail } from 'lucide-react'
import * as m from 'motion/react-m'
import { useReducedMotion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth-client'
import PasswordRecovery from './PasswordRecovery'
import MenuBrand from '@/components/MenuBrand'
import LoadingScreen from '@/components/LoadingScreen'

function LoginPage() {
  const reducedMotion = useReducedMotion()
  const [visible, setVisible] = useState(false)
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [canRecover, setCanRecover] = useState(false)
  const [codeStep, setCodeStep] = useState(false)
  const [trustDevice, setTrustDevice] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/auth/recovery-status', { signal: controller.signal }).then(response => response.ok ? response.json() : null).then(result => { if (result?.available) setCanRecover(true) }).catch(() => {})
    return () => controller.abort()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) return
    const form = new FormData(event.currentTarget)
    setMessage('')
    setIsSubmitting(true)
    try {
      if (codeStep) {
        const result = await authClient.twoFactor.verifyOtp({ code: String(form.get('code')), trustDevice })
        if (result.error) { setMessage('El código es incorrecto o venció. Solicitá uno nuevo.'); return }
        window.location.assign('/dashboard'); return
      }
      const result = await authClient.signIn.email({ email: String(form.get('email')).trim(), password: String(form.get('password')) })
      if (result.error) {
        setMessage(result.error.code === 'SESSION_LIMIT_REACHED' ? 'Ya hay seis sesiones activas. Cerrá una sesión para ingresar.' : result.error.status === 429 ? 'Demasiados intentos. Esperá un momento y volvé a intentar.' : result.error.status >= 500 || !result.error.status ? 'No se pudo conectar. Intentá nuevamente.' : 'El correo o la contraseña son incorrectos.')
        return
      }
      if (result.data && 'twoFactorRedirect' in result.data && result.data.twoFactorRedirect) {
        setCodeStep(true)
        const sent = await authClient.twoFactor.sendOtp({ trustDevice: false })
        if (sent.error) setMessage('No se pudo enviar el código. Intentá solicitarlo nuevamente.')
        return
      }
      window.location.assign('/dashboard')
    } catch {
      setMessage('No se pudo conectar. Intentá nuevamente.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return <main className="login-page">
    <header className="login-top"><MenuBrand/><a href="/" className="back-link uiverse-button-motion"><ArrowLeft size={17} aria-hidden="true"/> Volver a la carta</a></header>
    <div className="login-layout">
      <m.section className="login-panel" aria-labelledby="login-title" initial={reducedMotion ? false : { opacity: 0.85, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
        <div className="login-form-wrap">
          <div className="login-card-heading"><span className="login-icon" aria-hidden="true"><LockKeyhole size={21}/></span><p>Acceso para el equipo</p></div>
          <h1 id="login-title">Iniciar sesión</h1>
          <p className="login-subtitle">{codeStep ? 'Ingresá el código que enviamos a tu correo.' : 'Ingresá con tu cuenta de personal para continuar.'}</p>
          <form onSubmit={submit}>
            {!codeStep && <>
            <label htmlFor="email"><Mail size={16} aria-hidden="true"/> Correo electrónico</label>
            <input className="login-shadow-input" id="email" name="email" type="email" maxLength={254} autoComplete="username" placeholder="nombre@ejemplo.com" required/>
            <label htmlFor="password"><KeyRound size={16} aria-hidden="true"/> Contraseña</label>
            <div className="password-field"><input className="login-shadow-input" id="password" name="password" type={visible ? 'text' : 'password'} maxLength={128} autoComplete="current-password" placeholder="••••••••" required/><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible}>{visible ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div>
            </>}
            {codeStep && <><label htmlFor="login-code"><KeyRound size={16} aria-hidden="true"/> Código de acceso</label><input className="login-shadow-input" id="login-code" name="code" placeholder="123456" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required/><label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16 }}><input style={{ width: 'auto' }} type="checkbox" checked={trustDevice} onChange={event => setTrustDevice(event.target.checked)}/> Confiar en este dispositivo durante 30 días</label></>}
            {message && <p className="form-message" role="alert">{message}</p>}
            <Button className="submit-button login-sweep-button" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Procesando…' : codeStep ? 'Confirmar ingreso' : 'Ingresar al sistema'} <ArrowRight size={17} aria-hidden="true"/></Button>
          </form>
          {codeStep && <button type="button" className="recovery-back" disabled={isSubmitting} onClick={() => { setMessage(''); setIsSubmitting(true); void authClient.twoFactor.sendOtp({ trustDevice: false }).then(result => setMessage(result.error ? 'No se pudo enviar el código. Intentá nuevamente.' : 'Te enviamos un código nuevo.')).catch(() => setMessage('No se pudo enviar el código. Intentá nuevamente.')).finally(() => setIsSubmitting(false)) }}>Enviar otro código</button>}
          <p className="login-help">{canRecover ? <a href="/recuperar">¿Olvidaste tu contraseña?</a> : <>¿Necesitás ayuda para ingresar?<br/><span>Contactá al administrador del establecimiento.</span></>}</p>
        </div>
      </m.section>
    </div>
    <div className="login-footer">Acceso para personal autorizado</div>
  </main>
}

const Dashboard = lazy(() => import('../dashboard/Dashboard'))

function ProtectedDashboard() {
  const { data: session, isPending, error, refetch } = authClient.useSession()

  useEffect(() => {
    if (!isPending && !error && !session) window.location.replace('/login')
  }, [isPending, error, session])

  if (isPending) return <LoadingScreen dashboard message="Comprobando sesión…"/>
  if (error) return <main className="session-state"><p>No se pudo comprobar la sesión.</p><button type="button" onClick={() => refetch()}>Reintentar</button></main>
  if (!session) return <LoadingScreen dashboard message="Redirigiendo al inicio de sesión…"/>
  return <Suspense fallback={<LoadingScreen dashboard message="Preparando el panel…"/>}><Dashboard user={session.user}/></Suspense>
}


export default function AuthPages() {
  return location.pathname === '/dashboard' ? <ProtectedDashboard/> : location.pathname === '/login' ? <LoginPage/> : <PasswordRecovery reset={location.pathname === '/restablecer'}/>
}
