import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, ExternalLink, LayoutList, Plus, QrCode, Settings, Star, UsersRound, UserRound, LogOut, ChevronDown, X } from 'lucide-react'
import { Dialog, DropdownMenu } from 'radix-ui'
import { formatPrice, menuApi } from './lib/menu-api'
import type { AdminCategory } from './lib/menu-api'
import { authClient } from './lib/auth-client'
import AccountSettings from './AccountSettings'
import QrSettings from './QrSettings'
import TeamSettings from './TeamSettings'
import { teamApi } from './lib/team-api'
import type { TeamRole } from './lib/team-api'
import './dashboard.css'

type Editor = { kind: 'category'; id?: string } | { kind: 'product'; id?: string } | null
export default function Dashboard({ user }: { user: { id: string; name: string; email: string } }) {
  const [signOutError, setSignOutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    setSignOutError('')
    try {
      const result = await authClient.signOut()
      if (result.error) throw new Error('No se pudo cerrar sesión')
      window.location.replace('/login')
    } catch {
      setSignOutError('No se pudo cerrar la sesión. Intentá nuevamente.')
      setSigningOut(false)
    }
  }
  const [categories, setCategories] = useState<AdminCategory[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [menuLoading, setMenuLoading] = useState(true)
  const [menuError, setMenuError] = useState('')
  const [actionError, setActionError] = useState('')
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const [section, setSection] = useState<'carta' | 'qr' | 'configuracion' | 'equipo'>('carta')
  const [teamRole, setTeamRole] = useState<TeamRole | null>(null)
  const [roleError, setRoleError] = useState('')
  const [roleRetry, setRoleRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setRoleError('')
    teamApi.me(controller.signal).then(result => setTeamRole(result.role)).catch(() => { if (!controller.signal.aborted) setRoleError('No se pudieron comprobar los permisos de la cuenta.') })
    return () => controller.abort()
  }, [roleRetry])
  const [editor, setEditor] = useState<Editor>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [image, setImage] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const selected = categories.find(category => category.id === selectedId)
  const selectedIndex = categories.findIndex(category => category.id === selectedId)
  async function refreshMenu(signal?: AbortSignal) {
    const result = await menuApi.admin(signal)
    setCategories(result)
    setSelectedId(current => result.some(category => category.id === current) ? current : result[0]?.id ?? '')
    setMenuError('')
  }
  useEffect(() => {
    const controller = new AbortController()
    refreshMenu(controller.signal).catch(error => { if (!controller.signal.aborted) setMenuError(error instanceof Error ? error.message : 'No se pudo cargar la carta.') }).finally(() => { if (!controller.signal.aborted) setMenuLoading(false) })
    return () => controller.abort()
  }, [])
  async function mutate<T>(action: () => Promise<T>, onSuccess?: (result: T) => void) {
    if (pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    setActionError('')
    let saved = false
    try {
      const result = await action()
      saved = true
      onSuccess?.(result)
      await refreshMenu()
    } catch (error) {
      setActionError(saved ? 'El cambio se guardó, pero no se pudo actualizar la lista. Recargá la página.' : error instanceof Error ? error.message : 'No se pudo guardar el cambio.')
    } finally { pendingRef.current = false; setPending(false) }
  }
  function openEditor(next: Exclude<Editor, null>) {
    if (next.kind === 'product' && !selected) return
    const item = next.kind === 'product' ? selected?.items.find(product => product.id === next.id) : undefined
    setActionError('')
    setName(next.kind === 'category' && next.id ? selected?.name ?? '' : item?.name ?? '')
    setDescription(item?.description ?? '')
    setPrice(item ? String(item.priceCents / 100) : '')
    setImage(item?.image ?? '')
    setPhotoFile(null)
    setEditor(next)
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    if (!name.trim()) { setActionError('Ingresá un nombre válido.'); return }
    if (editor.kind === 'category') {
      if (editor.id) void mutate(() => menuApi.updateCategory(editor.id!, { name: name.trim() }), () => setEditor(null))
      else void mutate(() => menuApi.createCategory(name.trim()), result => { setSelectedId(result.id); setEditor(null) })
      return
    }
    if (!selected) return
    const amount = Number(price)
    const priceCents = Math.round(amount * 100)
    if (!price.trim() || !Number.isFinite(amount) || priceCents < 0 || priceCents > 2147483647) {
      setActionError('Ingresá un precio válido.')
      return
    }
    if (photoFile && photoFile.size > 5 * 1024 * 1024) { setActionError('La foto no puede superar los 5 MB.'); return }
    void mutate(async () => {
      const photo = photoFile ? await menuApi.uploadPhoto(photoFile) : null
      if (photo) { setImage(photo.url); setPhotoFile(null) }
      const product = { name: name.trim(), description: description.trim(), priceCents, image: photo?.url ?? (image.trim() || null) }
      return editor.id ? menuApi.updateProduct(editor.id, product) : menuApi.createProduct(selected.id, product)
    }, () => setEditor(null))
  }
  return <div className="admin-shell">
    <aside className="admin-sidebar"><DropdownMenu.Root modal={false}><DropdownMenu.Trigger className="account-trigger" aria-label="Abrir menú de cuenta"><span className="account-avatar"><UserRound size={17}/></span><span className="account-trigger-name">Mi cuenta</span><ChevronDown size={15}/></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content className="account-menu" sideOffset={8} align="end"><div className="account-menu-heading"><strong>{user.name}</strong><span>{user.email}</span></div><DropdownMenu.Separator className="account-separator"/><DropdownMenu.Item className="account-menu-item" onSelect={() => setSection('configuracion')}><UserRound size={16}/> Mi perfil</DropdownMenu.Item><DropdownMenu.Item className="account-menu-item" onSelect={() => setSection('configuracion')}><Settings size={16}/> Configuración</DropdownMenu.Item><DropdownMenu.Separator className="account-separator"/><DropdownMenu.Item className="account-menu-item" disabled={signingOut} onSelect={() => { void signOut() }}><LogOut size={16}/> {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root><p className="admin-sidebar-label">GESTIÓN</p><nav aria-label="Secciones del panel"><button className={section === 'carta' ? 'active' : ''} onClick={() => setSection('carta')}><LayoutList size={18}/> Carta digital</button>{teamRole === 'owner' && <><button className={section === 'qr' ? 'active' : ''} onClick={() => setSection('qr')}><QrCode size={18}/> Códigos QR</button><button className={section === 'equipo' ? 'active' : ''} onClick={() => setSection('equipo')}><UsersRound size={18}/> Equipo</button></>}<button className={section === 'configuracion' ? 'active' : ''} onClick={() => setSection('configuracion')}><Settings size={18}/> Configuración</button></nav><a className="admin-return" href="/"><ArrowLeft size={16}/> Volver a la carta</a></aside>
    <main className="admin-main"><header className="admin-top"><span>Sistema de gestión</span><div className="admin-top-actions"><a href="/" target="_blank" rel="noopener noreferrer">Ver carta <ExternalLink size={15}/></a></div></header><div className="admin-content">{signOutError && <div className="form-message" role="alert">{signOutError}</div>}{roleError && <div className="form-message" role="alert">{roleError} <button className="admin-secondary" onClick={() => setRoleRetry(value => value + 1)}>Reintentar</button></div>}{!editor && actionError && <p className="form-message" role="alert">{actionError}</p>}
    {section === 'carta' ? <><div className="admin-page-heading"><div><h1>Carta digital</h1><p>Organizá las categorías y los productos de tu carta.</p></div><button className="admin-primary" disabled={pending || !selected} onClick={() => openEditor({ kind: 'product' })}><Plus size={17}/> Nuevo producto</button></div>
      {menuLoading ? <p className="admin-loading" role="status">Cargando la carta…</p> : menuError ? <div className="admin-loading" role="alert">{menuError} <button className="admin-secondary" onClick={() => { setMenuLoading(true); refreshMenu().catch(error => setMenuError(error instanceof Error ? error.message : 'No se pudo cargar la carta.')).finally(() => setMenuLoading(false)) }}>Reintentar</button></div> : <div className="admin-menu-layout"><section className="admin-categories" aria-labelledby="categories-title"><div className="admin-section-heading"><h2 id="categories-title">Categorías</h2><button className="admin-secondary" disabled={pending} onClick={() => openEditor({ kind: 'category' })}><Plus size={16}/> Nueva categoría</button></div><div className="admin-category-list">{categories.map(category => <button key={category.id} className={category.id === selectedId ? 'selected' : ''} aria-pressed={category.id === selectedId} onClick={() => setSelectedId(category.id)}><span>{category.name}</span>{category.favorite && <Star size={13} fill="currentColor" aria-label="Destacada"/>}<span>{category.items.length}</span></button>)}</div></section>
      {selected ? <section className="admin-products" aria-labelledby="products-title"><div className="admin-products-head"><div><h2 id="products-title">Productos de {selected.name}</h2><p>{selected.items.length} {selected.items.length === 1 ? 'producto' : 'productos'}</p></div><div className="admin-actions category-actions"><span className="category-actions-label">Categoría</span><button className="admin-icon" title="Subir categoría" aria-label="Subir categoría" disabled={pending || selectedIndex === 0} onClick={() => { void mutate(() => menuApi.move('categories', selected.id, 'up')) }}><ArrowUp size={17}/></button><button className="admin-icon" title="Bajar categoría" aria-label="Bajar categoría" disabled={pending || selectedIndex === categories.length - 1} onClick={() => { void mutate(() => menuApi.move('categories', selected.id, 'down')) }}><ArrowDown size={17}/></button><button className={`admin-icon ${selected.favorite ? 'favorite' : ''}`} aria-label={selected.favorite ? 'Quitar categoría de destacados' : 'Destacar categoría'} aria-pressed={selected.favorite} disabled={pending} onClick={() => { void mutate(() => menuApi.updateCategory(selected.id, { favorite: !selected.favorite })) }}><Star size={17} fill={selected.favorite ? 'currentColor' : 'none'}/></button><button className="admin-secondary" disabled={pending} onClick={() => openEditor({ kind: 'category', id: selected.id })}>Editar categoría</button></div></div>
      {selected.items.length ? <div className="admin-list"><div className="admin-list-heading" aria-hidden="true"><span>Producto</span><span>Precio</span><span>Orden y acciones</span></div>{selected.items.map((item, index) => <article className="admin-row" key={item.id}><div className="admin-product-info"><div className="admin-product-photo"><span>Sin foto</span>{item.image && <img src={item.image} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true }}/>}</div><div className="admin-row-copy"><h3>{item.name}</h3><p>{item.description || 'Sin descripción'}</p></div></div><strong className="admin-price">{formatPrice(item.priceCents)}</strong><div className="admin-actions"><button className="admin-icon" aria-label={`Subir ${item.name}`} disabled={pending || index === 0} onClick={() => { void mutate(() => menuApi.move('products', item.id, 'up')) }}><ArrowUp size={17}/></button><button className="admin-icon" aria-label={`Bajar ${item.name}`} disabled={pending || index === selected.items.length - 1} onClick={() => { void mutate(() => menuApi.move('products', item.id, 'down')) }}><ArrowDown size={17}/></button><button className={`admin-icon ${item.favorite ? 'favorite' : ''}`} aria-label={`${item.favorite ? 'Quitar de destacados' : 'Destacar'} ${item.name}`} aria-pressed={item.favorite} disabled={pending} onClick={() => { void mutate(() => menuApi.updateProduct(item.id, { favorite: !item.favorite })) }}><Star size={17} fill={item.favorite ? 'currentColor' : 'none'}/></button><button className="admin-secondary" disabled={pending} onClick={() => openEditor({ kind: 'product', id: item.id })}>Editar</button></div></article>)}</div> : <p className="admin-empty">Esta categoría todavía no tiene productos.</p>}</section> : <section className="admin-products"><p className="admin-empty">Creá una categoría para agregar productos.</p></section>}</div>}</> : section === 'qr' && teamRole === 'owner' ? <QrSettings/> : section === 'equipo' && teamRole === 'owner' ? <TeamSettings userId={user.id}/> : <AccountSettings user={user} signingOut={signingOut} signOut={() => { void signOut() }}/> }
    </div></main>
    <Dialog.Root open={editor !== null} onOpenChange={open => { if (!open) setEditor(null) }}><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="admin-dialog" aria-describedby={undefined}><div className="admin-dialog-heading"><Dialog.Title>{editor?.id ? 'Editar' : 'Agregar'} {editor?.kind === 'category' ? 'categoría' : 'producto'}</Dialog.Title><Dialog.Close className="admin-icon" aria-label="Cerrar"><X size={20}/></Dialog.Close></div><form onSubmit={save}><label htmlFor="edit-name">Nombre</label><input id="edit-name" required maxLength={100} value={name} onChange={e => setName(e.target.value)}/>{editor?.kind === 'product' && <><label htmlFor="edit-description">Descripción</label><textarea id="edit-description" maxLength={300} value={description} onChange={e => setDescription(e.target.value)}/><label htmlFor="edit-price">Precio</label><input id="edit-price" type="number" inputMode="decimal" required min="0" max="21474836.47" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="0"/><label htmlFor="upload-image">Subir foto <span>(JPG, PNG o WebP; máximo 5 MB)</span></label><input id="upload-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setPhotoFile(e.target.files?.[0] ?? null)}/><label htmlFor="edit-image">URL de la foto <span>(opcional)</span></label><input id="edit-image" type="text" value={image} onChange={e => setImage(e.target.value)} placeholder="https://..."/></>}{actionError && <p className="form-message" role="alert">{actionError}</p>}<div className="admin-dialog-actions"><Dialog.Close className="admin-secondary" type="button">Cancelar</Dialog.Close><button className="admin-primary" type="submit" disabled={pending}>{pending ? 'Guardando…' : 'Guardar cambios'}</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
  </div>
}
