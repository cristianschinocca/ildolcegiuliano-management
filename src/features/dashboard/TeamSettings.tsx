import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronDown, LogOut, Pencil, Plus, Trash2, UsersRound, Save, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { teamApi } from '@/lib/team-api'
import type { TeamMember, TeamRole } from '@/lib/team-api'
import ConfirmDialog from '@/components/ConfirmDialog'

export default function TeamSettings({ userId }: { userId: string }) {
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<TeamMember | null>(null)
  const [confirmation, setConfirmation] = useState<{ kind: 'remove' | 'revoke'; member: TeamMember } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<TeamRole>('employee')
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setLoaded(false); setError('')
    teamApi.list(controller.signal).then(result => { setMembers(result); setLoaded(true) }).catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'No se pudo cargar el equipo.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry])
  function close() { setOpen(false); setEditing(null); setName(''); setEmail(''); setPassword(''); setRole('employee'); setError('') }
  async function create(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!name.trim()) { setError('Ingresá un nombre válido.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      if (editing) { const member = await teamApi.update(editing.id, { name: name.trim(), email: email.trim(), ...(password ? { password } : {}) }); setMembers(current => current.map(item => item.id === member.id ? member : item)); close(); setNotice('Integrante actualizado.') }
      else { const member = await teamApi.create({ name: name.trim(), email: `${email.trim().toLowerCase()}@ildolcegiuliano.com`, password, role }); setMembers(current => [...current, member]); close(); setNotice('Integrante agregado.') }
    }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo agregar al integrante.') }
    finally { setBusy(false) }
  }
  async function update(member: TeamMember, nextRole: TeamRole) {
    if (busy || nextRole === member.role) return
    setBusy(true); setError(''); setNotice('')
    try { const updated = await teamApi.update(member.id, { role: nextRole }); setMembers(current => current.map(item => item.id === updated.id ? updated : item)); setNotice('Rol actualizado.') }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo cambiar el rol.') }
    finally { setBusy(false) }
  }
  async function remove(member: TeamMember) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await teamApi.remove(member.id); setMembers(current => current.filter(item => item.id !== member.id)); setConfirmation(null); setNotice('Acceso eliminado.') }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo eliminar el acceso.') }
    finally { setBusy(false) }
  }
  async function revokeSessions(member: TeamMember) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await teamApi.revokeSessions(member.id); setConfirmation(null); setNotice(`Sesiones de ${member.name} cerradas.`) }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudieron cerrar las sesiones.') }
    finally { setBusy(false) }
  }
  return <><div className="admin-page-heading"><div><h1>Equipo</h1><p>Administrá las cuentas que pueden ingresar al sistema.</p></div><button className="admin-primary" disabled={!loaded || busy || members.length >= 5} onClick={() => { setError(''); setNotice(''); setOpen(true) }}><Plus size={17}/> Agregar integrante</button></div>
    {loading ? <p role="status">Cargando equipo…</p> : <>{loaded && <p className="team-count">{members.length} de 5 integrantes · La cuenta del dueño también cuenta en el límite.</p>}{!open && !confirmation && error && <div className="form-message" role="alert">{error} <button className="admin-secondary" onClick={() => setRetry(value => value + 1)}>Volver a cargar</button></div>}{notice && <p className="settings-message" role="status">{notice}</p>}<section className="settings-card" aria-label="Integrantes del equipo">{members.map(member => <div className="team-row" key={member.id}><div className="team-member"><strong>{member.name}{member.id === userId && ' (vos)'}</strong><span>{member.email}</span></div><label className="team-role"><span className="sr-only">Rol de {member.name}</span><select value={member.role} disabled={busy || member.id === userId} onChange={event => { void update(member, event.target.value as TeamRole) }}><option value="owner">Dueño</option><option value="employee">Empleado</option></select><ChevronDown className="team-role-chevron" size={15} aria-hidden="true"/></label><button className="admin-icon" disabled={busy || member.id === userId} aria-label={`Editar ${member.name}`} title="Editar integrante" onClick={() => { setError(''); setNotice(''); setEditing(member); setName(member.name); setEmail(member.email); setOpen(true) }}><Pencil size={17}/></button><button className="admin-icon" disabled={busy || member.id === userId} aria-label={`Cerrar sesiones de ${member.name}`} title="Cerrar sesiones" onClick={() => { setError(''); setNotice(''); setConfirmation({ kind: 'revoke', member }) }}><LogOut size={17}/></button><button className="admin-icon" disabled={busy || member.id === userId} aria-label={`Eliminar acceso de ${member.name}`} onClick={() => { setError(''); setNotice(''); setConfirmation({ kind: 'remove', member }) }}><Trash2 size={17}/></button></div>)}</section><p className="settings-explanation">Los empleados pueden administrar la carta. Solo los dueños acceden a equipo, configuración y códigos QR.</p></>}
    <ConfirmDialog icon={confirmation?.kind === 'remove' ? 'delete' : 'session'} open={confirmation !== null} title={confirmation?.kind === 'remove' ? '¿Eliminar acceso?' : '¿Cerrar sesiones?'} description={confirmation?.kind === 'remove' ? `Se eliminará el acceso de ${confirmation.member.name} y se cerrarán sus sesiones.` : `Se cerrarán todas las sesiones de ${confirmation?.member.name ?? ''}.`} confirmLabel={confirmation?.kind === 'remove' ? 'Eliminar acceso' : 'Cerrar sesiones'} busy={busy} error={error} onClose={() => { setConfirmation(null); setError('') }} onConfirm={() => { if (confirmation) void (confirmation.kind === 'remove' ? remove(confirmation.member) : revokeSessions(confirmation.member)) }}/><Dialog.Root open={open} onOpenChange={value => { if (!busy && !value) close() }}><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="admin-dialog" aria-describedby={undefined}><div className="admin-dialog-heading"><Dialog.Title className="admin-dialog-title"><span className="admin-dialog-title-icon" aria-hidden="true"><UsersRound size={19}/></span>{editing ? 'Editar integrante' : 'Agregar integrante'}</Dialog.Title><Dialog.Close className="admin-icon" aria-label="Cerrar"><X size={20}/></Dialog.Close></div><form onSubmit={create}><label htmlFor="team-name">Nombre</label><input id="team-name" placeholder="Ej.: Alex Pérez" value={name} maxLength={100} required onChange={event => setName(event.target.value)}/><label htmlFor="team-email">{editing ? 'Correo de acceso' : 'Usuario de acceso'}</label><input id="team-email" type={editing ? 'email' : 'text'} placeholder={editing ? 'nombre@example.com' : 'ej.: alex.perez'} autoComplete="off" value={email} maxLength={editing ? 254 : 64} pattern={editing ? undefined : "[A-Za-z0-9]+([._-][A-Za-z0-9]+)*"} required onChange={event => setEmail(event.target.value)}/>{!editing && <p className="settings-explanation">El acceso será {email.trim().toLowerCase() || 'usuario'}@ildolcegiuliano.com</p>}{!editing && <><label htmlFor="team-password">Contraseña inicial</label><input id="team-password" type="password" placeholder="Al menos 8 caracteres" autoComplete="new-password" minLength={8} maxLength={128} value={password} required onChange={event => setPassword(event.target.value)}/><label htmlFor="team-role">Rol</label><select id="team-role" value={role} onChange={event => setRole(event.target.value as TeamRole)}><option value="employee">Empleado</option><option value="owner">Dueño</option></select><p className="settings-explanation">Compartí las credenciales de forma privada. El integrante puede recuperar su contraseña desde el inicio de sesión.</p></>}{editing && <><label htmlFor="team-new-password">Nueva contraseña (opcional)</label><input id="team-new-password" type="password" placeholder="Al menos 8 caracteres" autoComplete="new-password" minLength={8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)}/><p className="settings-explanation">Si cambiás el correo o la contraseña, se cerrarán las sesiones de esta cuenta.</p></>}{error && <p className="form-message" role="alert">{error}</p>}<div className="admin-dialog-actions"><Dialog.Close className="admin-secondary" type="button"><X size={16} aria-hidden="true"/> Cancelar</Dialog.Close><button className="admin-primary" type="submit" disabled={busy}><Save size={16} aria-hidden="true"/> {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear cuenta'}</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
  </>
}
