import { AlertDialog } from 'radix-ui'

export default function ConfirmDialog({ open, title, description, confirmLabel, busy, error, onClose, onConfirm }: {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  busy: boolean
  error: string
  onClose: () => void
  onConfirm: () => void
}) {
  return <AlertDialog.Root open={open} onOpenChange={value => { if (!value && !busy) onClose() }}>
    <AlertDialog.Portal><AlertDialog.Overlay className="photo-overlay"/><AlertDialog.Content className="admin-dialog">
      <AlertDialog.Title className="delete-title">{title}</AlertDialog.Title>
      <AlertDialog.Description className="delete-description">{description}</AlertDialog.Description>
      {error && <p className="form-message" role="alert">{error}</p>}
      <div className="admin-dialog-actions"><AlertDialog.Cancel className="admin-secondary" disabled={busy}>Cancelar</AlertDialog.Cancel><button className="admin-danger" type="button" disabled={busy} onClick={onConfirm}>{busy ? 'Procesando…' : confirmLabel}</button></div>
    </AlertDialog.Content></AlertDialog.Portal>
  </AlertDialog.Root>
}
