import { useState } from 'react'
import type { FormEvent } from 'react'
import { KeyRound, LogOut, Mail, Monitor, Save, ShieldCheck, UserRound, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { authClient } from '@/lib/auth-client'
import ConfirmDialog from '@/components/ConfirmDialog'

export default function AccountSettings({ user, signingOut, signOut }: { user: { name: string; email: string }; signingOut: boolean; signOut: () => void }) {
  const [name, setName] = useState(user.name)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [confirmSessions, setConfirmSessions] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const { data: currentSession, refetch } = authClient.useSession()
  const [factorOpen, setFactorOpen] = useState(false)
  const [factorSent, setFactorSent] = useState(false)
  const [factorPassword, setFactorPassword] = useState('')
  const [factorCode, setFactorCode] = useState('')
  const [factorActive, setFactorActive] = useState(false)
  async function submitFactor(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await fetch(`/api/admin/security/two-factor/${factorSent ? 'activate' : 'send'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(factorSent ? { otp: factorCode } : { password: factorPassword }) })
      if (!result.ok) { setError('No se pudo verificar la contraseña o el código, o enviar el correo. Intentá nuevamente.'); return }
      if (!factorSent) { setFactorPassword(''); setFactorSent(true); return }
      setFactorCode(''); setFactorActive(true); setFactorOpen(false); setMessage('Verificación por correo activada.'); await refetch()
    } catch { setError('No se pudo conectar. Intentá nuevamente.') } finally { setBusy(false) }
  }

  async function saveName(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setMessage(''); setError('')
    if (!name.trim()) { setError('Ingresá un nombre válido.'); return }
    setBusy(true)
    try {
      const result = await authClient.updateUser({ name: name.trim() })
      if (result.error) throw new Error()
      setName(name.trim()); setMessage('Nombre actualizado.')
    } catch { setError('No se pudo actualizar el nombre. Intentá nuevamente.') }
    finally { setBusy(false) }
  }
  async function changePassword(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(''); setMessage('')
    if (newPassword !== confirmation) { setError('Las contraseñas nuevas no coinciden.'); return }
    setBusy(true)
    try {
      const result = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
      if (result.error) {
        if (result.error.code === 'INVALID_PASSWORD') { setError('La contraseña actual es incorrecta.'); return }
        throw new Error()
      }
      setCurrentPassword(''); setNewPassword(''); setConfirmation(''); setOpen(false)
      setMessage('Contraseña actualizada. Se cerraron las demás sesiones.')
    } catch { setError('No se pudo cambiar la contraseña. Intentá nuevamente.') }
    finally { setBusy(false) }
  }
  async function revokeOtherSessions() {
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await authClient.revokeOtherSessions()
      if (result.error) throw new Error()
      setConfirmSessions(false); setMessage('Se cerraron tus sesiones en los demás dispositivos.')
    } catch { setError('No se pudieron cerrar las demás sesiones. Intentá nuevamente.') }
    finally { setBusy(false) }
  }
  return <>
    <div className="admin-page-heading"><div><h1>Configuración</h1><p>Administrá los datos y la seguridad de tu cuenta.</p></div></div>
    <div className="settings-layout">
      {message && <p className="settings-message" role="status">{message}</p>}
      <section className="settings-card" aria-labelledby="profile-heading">
        <div className="settings-heading"><div><h2 id="profile-heading">Perfil</h2><p>Información de la cuenta que usás para ingresar.</p></div><span className="settings-status">Sesión activa</span></div>
        <form className="settings-body" onSubmit={saveName}>
          <div className="settings-profile"><span className="settings-avatar"><UserRound size={22}/></span><div><strong>{user.name}</strong><p>{user.email}</p></div></div>
          <div className="settings-fields"><div><label htmlFor="profile-name">Nombre</label><input id="profile-name" value={name} maxLength={100} required onChange={event => setName(event.target.value)}/></div><div><label htmlFor="profile-email">Correo electrónico</label><input id="profile-email" value={user.email} readOnly/></div></div>
          <p className="settings-explanation">El correo de acceso no se puede modificar desde aquí.</p>
          {!open && !confirmSessions && error && <p className="form-message" role="alert">{error}</p>}
          <button className="admin-primary settings-save" type="submit" disabled={busy || !name.trim() || name.trim() === user.name}><Save size={16} aria-hidden="true"/> {busy && !open ? 'Guardando…' : 'Guardar nombre'}</button>
        </form>
      </section>
      <section className="settings-card" aria-labelledby="security-heading"><div className="settings-heading"><div><h2 id="security-heading">Seguridad</h2><p>Administrá el acceso a tu cuenta.</p></div><ShieldCheck size={20} aria-hidden="true"/></div><div className="settings-security-row"><div><strong>Verificación en dos pasos</strong><p>{factorActive || currentSession?.user.twoFactorEnabled ? "Activada mediante código por correo." : "Recibí un código por correo al ingresar."}</p></div><button className="admin-secondary" disabled={busy || factorActive || !!currentSession?.user.twoFactorEnabled} onClick={() => { setError(""); setMessage(""); setFactorSent(false); setFactorOpen(true) }}><ShieldCheck size={16} aria-hidden="true"/> {factorActive || currentSession?.user.twoFactorEnabled ? "Activada" : "Activar"}</button></div><div className="settings-security-row"><div><strong>Contraseña</strong><p>Al cambiarla se cerrarán las demás sesiones.</p></div><button className="admin-secondary" onClick={() => { setError(''); setMessage(''); setOpen(true) }}><KeyRound size={16} aria-hidden="true"/> Cambiar contraseña</button></div><div className="settings-security-row"><div><strong>Otros dispositivos</strong><p>Cerrá tus sesiones abiertas en otros dispositivos.</p></div><button className="admin-secondary" disabled={busy} onClick={() => { setError(''); setMessage(''); setConfirmSessions(true) }}><Monitor size={16} aria-hidden="true"/> Cerrar otras sesiones</button></div><div className="settings-security-row"><div><strong>Sesión</strong><p>Tu sesión está activa en este dispositivo.</p></div><button className="admin-secondary" disabled={signingOut} onClick={signOut}><LogOut size={16}/> {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</button></div></section>
    </div>
    <Dialog.Root open={factorOpen} onOpenChange={value => { if (!busy) { setFactorOpen(value); setError(''); if (!value) { setFactorPassword(''); setFactorCode('') } } }}><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="admin-dialog" aria-describedby={undefined}><div className="admin-dialog-heading"><Dialog.Title className="admin-dialog-title"><span className="admin-dialog-title-icon" aria-hidden="true"><ShieldCheck size={19}/></span>Verificación en dos pasos</Dialog.Title><Dialog.Close className="admin-icon" aria-label="Cerrar"><X size={20}/></Dialog.Close></div><p>{factorSent ? 'Ingresá el código enviado a tu correo.' : 'Confirmá tu contraseña para recibir un código por correo.'}</p><form onSubmit={submitFactor}>{factorSent ? <><label htmlFor="factor-code">Código de acceso</label><input id="factor-code" placeholder="123456" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={factorCode} onChange={event => setFactorCode(event.target.value.replace(/\D/g, ''))} required/></> : <><label htmlFor="factor-password">Contraseña actual</label><input id="factor-password" type="password" placeholder="••••••••" autoComplete="current-password" maxLength={128} value={factorPassword} onChange={event => setFactorPassword(event.target.value)} required/></>}{error && <p className="form-message" role="alert">{error}</p>}<div className="admin-dialog-actions"><Dialog.Close className="admin-secondary" type="button"><X size={16} aria-hidden="true"/> Cancelar</Dialog.Close><button className="admin-primary" disabled={busy} type="submit">{factorSent ? <ShieldCheck size={16} aria-hidden="true"/> : <Mail size={16} aria-hidden="true"/>} {busy ? 'Procesando…' : factorSent ? 'Activar verificación' : 'Enviar código'}</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
    <ConfirmDialog open={confirmSessions} title="¿Cerrar otras sesiones?" description="Se cerrarán tus sesiones en los demás dispositivos. Tu sesión actual seguirá abierta." confirmLabel="Cerrar otras sesiones" busy={busy} error={error} onClose={() => { setConfirmSessions(false); setError('') }} onConfirm={() => { void revokeOtherSessions() }}/><Dialog.Root open={open} onOpenChange={value => { if (!busy) { setOpen(value); setError(''); if (!value) { setCurrentPassword(''); setNewPassword(''); setConfirmation('') } } }}><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="admin-dialog" aria-describedby={undefined}><div className="admin-dialog-heading"><Dialog.Title className="admin-dialog-title"><span className="admin-dialog-title-icon" aria-hidden="true"><KeyRound size={19}/></span>Cambiar contraseña</Dialog.Title><Dialog.Close className="admin-icon" aria-label="Cerrar"><X size={20}/></Dialog.Close></div><form onSubmit={changePassword}>
      <label htmlFor="current-password">Contraseña actual</label><input id="current-password" type="password" maxLength={128} placeholder="Ingresá tu contraseña actual" autoComplete="current-password" value={currentPassword} required onChange={event => setCurrentPassword(event.target.value)}/>
      <label htmlFor="new-password">Nueva contraseña</label><input id="new-password" type="password" placeholder="Al menos 8 caracteres" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} required onChange={event => setNewPassword(event.target.value)}/>
      <label htmlFor="confirm-password">Repetir nueva contraseña</label><input id="confirm-password" type="password" placeholder="Repetí la nueva contraseña" autoComplete="new-password" minLength={8} maxLength={128} value={confirmation} required onChange={event => setConfirmation(event.target.value)}/>
      {error && <p className="form-message" role="alert">{error}</p>}<div className="admin-dialog-actions"><Dialog.Close className="admin-secondary" type="button"><X size={16} aria-hidden="true"/> Cancelar</Dialog.Close><button className="admin-primary" type="submit" disabled={busy}><KeyRound size={16} aria-hidden="true"/> {busy ? 'Guardando…' : 'Actualizar contraseña'}</button></div>
    </form></Dialog.Content></Dialog.Portal></Dialog.Root>
  </>
}
