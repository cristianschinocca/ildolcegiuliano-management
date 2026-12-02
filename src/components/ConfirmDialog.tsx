import { AlertDialog } from 'radix-ui'
import { LogOut, Monitor, Trash2, X } from 'lucide-react'

export default function ConfirmDialog({ open, title, description, confirmLabel, busy, error, onClose, onConfirm, icon = 'session' }: {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  busy: boolean
  error: string
  onClose: () => void
  onConfirm: () => void
  icon?: 'session' | 'delete'
}) {
  return <AlertDialog.Root open={open} onOpenChange={value => { if (!value && !busy) onClose() }}>
    <AlertDialog.Portal><AlertDialog.Overlay className="photo-overlay"/><AlertDialog.Content className="admin-dialog">
      <AlertDialog.Title className="delete-title admin-dialog-title"><span className={`admin-dialog-title-icon${icon === 'delete' ? ' is-danger' : ''}`} aria-hidden="true">{icon === 'delete' ? <Trash2 size={19}/> : <Monitor size={19}/>}</span>{title}</AlertDialog.Title>
      <AlertDialog.Description className="delete-description">{description}</AlertDialog.Description>
      {error && <p className="form-message" role="alert">{error}</p>}
      <div className="admin-dialog-actions"><AlertDialog.Cancel className="admin-secondary" disabled={busy}><X size={16} aria-hidden="true"/> Cancelar</AlertDialog.Cancel><button className="admin-danger" type="button" disabled={busy} onClick={onConfirm}>{icon === 'delete' ? <Trash2 size={16} aria-hidden="true"/> : <LogOut size={16} aria-hidden="true"/>} {busy ? 'Procesando…' : confirmLabel}</button></div>
    </AlertDialog.Content></AlertDialog.Portal>
  </AlertDialog.Root>
}
