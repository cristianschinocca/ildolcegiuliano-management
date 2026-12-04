import { useEffect, useRef } from 'react'
import { Dialog } from 'radix-ui'
import { X } from 'lucide-react'
import { Button } from './ui/button'
import type { MenuProduct } from '../lib/menu-api'

export default function ProductPhotoDialog({ product, onClose }: { product: MenuProduct; onClose: () => void }) {
  const trigger = useRef(document.activeElement as HTMLElement | null)
  useEffect(() => { const element = trigger.current; return () => element?.focus() }, [])
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="photo-dialog" aria-describedby={undefined}><Dialog.Title className="photo-dialog-title">Foto de {product.name}</Dialog.Title><Dialog.Close asChild><Button variant="ghost" size="icon" className="photo-close" aria-label="Cerrar foto"><X size={20} aria-hidden="true"/></Button></Dialog.Close><div className="photo-image-stage"><img className="photo-full" src={product.image!} alt={`Foto de ${product.name}`} decoding="async"/></div></Dialog.Content></Dialog.Portal></Dialog.Root>
}
