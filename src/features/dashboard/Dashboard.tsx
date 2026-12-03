import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDown, ArrowUp, ExternalLink, LayoutList, MoreHorizontal, Pencil, Plus, QrCode, Settings, Star, Trash2, UsersRound, UserRound, LogOut, ChevronDown, ChevronUp, Moon, Sun, FolderOpen, Package, Save, Search, X } from 'lucide-react'
import { AlertDialog, Dialog, DropdownMenu, Switch } from 'radix-ui'
import { formatPrice, menuApi, thumbnailUrl } from '@/lib/menu-api'
import type { AdminCategorySummary, MenuProduct } from '@/lib/menu-api'
import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { teamApi } from '@/lib/team-api'
import type { TeamRole } from '@/lib/team-api'
import './dashboard.css'

const AccountSettings = lazy(() => import('./AccountSettings'))
const QrSettings = lazy(() => import('./QrSettings'))
const TeamSettings = lazy(() => import('./TeamSettings'))
type Section = 'carta' | 'qr' | 'configuracion' | 'equipo'
const sections: Section[] = ['carta', 'qr', 'configuracion', 'equipo']
const PRODUCT_PAGE_SIZE = 8

type Editor = { kind: 'category'; id?: string } | { kind: 'product'; id?: string } | null
type DeleteTarget = { kind: 'category'; id: string; name: string; count: number; revision: string } | { kind: 'product'; id: string; name: string } | null
function ItemActions({ name, pending, first, last, favorite, onMove, onFavorite, onEdit, onDelete }: { name: string; pending: boolean; first: boolean; last: boolean; favorite: boolean; onMove: (direction: 'up' | 'down') => void; onFavorite: () => void; onEdit: () => void; onDelete: () => void }) {
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger asChild><Button variant="ghost" className="compact-actions" disabled={pending} aria-label={`Acciones de ${name}`}><MoreHorizontal size={20} aria-hidden="true"/></Button></DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content className="account-menu item-actions-menu" align="end" sideOffset={6}>
      <DropdownMenu.Item className="account-menu-item" disabled={pending || first} onSelect={() => onMove('up')}><ArrowUp size={16}/> Subir</DropdownMenu.Item>
      <DropdownMenu.Item className="account-menu-item" disabled={pending || last} onSelect={() => onMove('down')}><ArrowDown size={16}/> Bajar</DropdownMenu.Item>
      <DropdownMenu.Item className="account-menu-item" disabled={pending} onSelect={onFavorite}><Star size={16} fill={favorite ? 'currentColor' : 'none'}/> {favorite ? 'Quitar de destacados' : 'Destacar'}</DropdownMenu.Item>
      <DropdownMenu.Item className="account-menu-item" disabled={pending} onSelect={onEdit}><Pencil size={16}/> Editar</DropdownMenu.Item>
      <DropdownMenu.Separator className="account-separator"/>
      <DropdownMenu.Item className="account-menu-item item-actions-delete" disabled={pending} onSelect={onDelete}><Trash2 size={16}/> Eliminar</DropdownMenu.Item>
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>
}
export default function Dashboard({ user }: { user: { id: string; name: string; email: string } }) {
  const [compactMenu, setCompactMenu] = useState(() => window.matchMedia('(max-width: 900px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)')
    const update = () => setCompactMenu(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('dashboard-theme') === 'dark' } catch { return false }
  })
  function toggleTheme() {
    const next = !dark
    setDark(next)
    try { localStorage.setItem('dashboard-theme', next ? 'dark' : 'light') } catch { /* El tema funciona durante esta visita. */ }
  }
  const [signOutError, setSignOutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    setSignOutError('')
    try {
      const result = await authClient.signOut()
      if (result.error) throw new Error('No se pudo cerrar sesión')
      try { sessionStorage.removeItem(`dashboard-section:${user.id}`) } catch { /* El almacenamiento puede estar deshabilitado. */ }
      window.location.replace('/login')
    } catch {
      setSignOutError('No se pudo cerrar la sesión. Intentá nuevamente.')
      setSigningOut(false)
    }
  }
  const [categories, setCategories] = useState<AdminCategorySummary[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [resultTotals, setResultTotals] = useState<Record<string, number>>({})
  useEffect(() => { const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300); return () => window.clearTimeout(timer) }, [search])
  const [productCache, setProductCache] = useState<Record<string, MenuProduct[]>>({})
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({})
  const [productsLoading, setProductsLoading] = useState(false)
  const [productsError, setProductsError] = useState('')
  const [productsVersion, setProductsVersion] = useState(0)
  const versionRef = useRef(0)
  const selectedIdRef = useRef('')
  const moreControllerRef = useRef<AbortController | null>(null)
  const viewKey = JSON.stringify([selectedId, debouncedSearch])
  selectedIdRef.current = viewKey
  const [menuLoading, setMenuLoading] = useState(true)
  const [menuError, setMenuError] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const [section, setSectionState] = useState<Section>(() => {
    try {
      const saved = sessionStorage.getItem(`dashboard-section:${user.id}`)
      if (sections.includes(saved as Section)) return saved as Section
    } catch { /* El almacenamiento puede estar deshabilitado. */ }
    return 'carta'
  })
  const [visited, setVisited] = useState<Set<Section>>(() => new Set([section]))
  function setSection(next: Section) {
    setSectionState(next)
    setVisited(current => new Set(current).add(next))
    try { sessionStorage.setItem(`dashboard-section:${user.id}`, next) } catch { /* La navegación funciona sin almacenamiento. */ }
  }
  const [teamRole, setTeamRole] = useState<TeamRole | null>(null)
  const [roleError, setRoleError] = useState('')
  const [roleRetry, setRoleRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setRoleError('')
    teamApi.me(controller.signal).then(result => setTeamRole(result.role)).catch(() => { if (!controller.signal.aborted) setRoleError('No se pudieron comprobar los permisos de la cuenta.') })
    return () => controller.abort()
  }, [roleRetry])
  useEffect(() => {
    if (teamRole === 'employee' && section !== 'carta') setSection('carta')
  }, [teamRole, section])
  const [editor, setEditor] = useState<Editor>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [pricePerUnit, setPricePerUnit] = useState(false)
  const [dozenPrice, setDozenPrice] = useState('')
  const [productCategoryId, setProductCategoryId] = useState('')
  const [image, setImage] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const selected = selectedId === 'all' ? { id: 'all', name: 'Todos', favorite: false, position: 0, revision: '', productCount: categories.reduce((sum, category) => sum + category.productCount, 0) } : categories.find(category => category.id === selectedId)
  const products = productCache[viewKey] ?? []
  const visibleCount = visibleCounts[viewKey] ?? PRODUCT_PAGE_SIZE
  const resultCount = selectedId === 'all' || debouncedSearch ? resultTotals[viewKey] ?? 0 : selected?.productCount ?? 0
  async function refreshMenu(signal?: AbortSignal) {
    const result = await menuApi.adminCategories(signal)
    setCategories(result)
    setSelectedId(current => (current === 'all' || result.some(category => category.id === current)) ? current : result[0]?.id ?? '')
    setMenuError('')
  }
  useEffect(() => {
    if (!visited.has('carta')) return
    const controller = new AbortController()
    refreshMenu(controller.signal).catch(error => { if (!controller.signal.aborted) setMenuError(error instanceof Error ? error.message : 'No se pudo cargar la carta.') }).finally(() => { if (!controller.signal.aborted) setMenuLoading(false) })
    return () => controller.abort()
  }, [visited.has('carta')])
  useEffect(() => {
    if (!selectedId || productCache[viewKey]) { setProductsLoading(false); setProductsError(''); return }
    const controller = new AbortController()
    const pages = Math.max(1, Math.ceil((visibleCounts[viewKey] ?? PRODUCT_PAGE_SIZE) / PRODUCT_PAGE_SIZE))
    setProductsLoading(true); setProductsError('')
    const filtered = selectedId === 'all' || !!debouncedSearch
    Promise.all(Array.from({ length: pages }, (_, index) => filtered
      ? menuApi.searchAdminProducts(selectedId, debouncedSearch, index * PRODUCT_PAGE_SIZE, controller.signal)
      : menuApi.adminProducts(selectedId, index * PRODUCT_PAGE_SIZE, controller.signal).then(items => ({ items, total: 0 }))))
      .then(results => { if (!controller.signal.aborted) { setProductCache(current => ({ ...current, [viewKey]: results.flatMap(result => result.items) })); if (filtered) setResultTotals(current => ({ ...current, [viewKey]: results[0].total })) } })
      .catch(error => { if (!controller.signal.aborted) setProductsError(error instanceof Error ? error.message : 'No se pudieron cargar los productos.') })
      .finally(() => { if (!controller.signal.aborted) setProductsLoading(false) })
    return () => controller.abort()
  }, [viewKey, productsVersion])
  useEffect(() => () => { moreControllerRef.current?.abort(); moreControllerRef.current = null }, [viewKey, productsVersion])
  async function showMore() {
    if (!selected || productsLoading) return
    if (products.length > visibleCount) { setVisibleCounts(current => ({ ...current, [viewKey]: visibleCount + PRODUCT_PAGE_SIZE })); return }
    const categoryId = selected.id
    const requestKey = viewKey
    const version = versionRef.current
    const controller = new AbortController()
    moreControllerRef.current = controller
    setProductsLoading(true); setProductsError('')
    try {
      const next = categoryId === 'all' || debouncedSearch ? (await menuApi.searchAdminProducts(categoryId, debouncedSearch, products.length, controller.signal)).items : await menuApi.adminProducts(categoryId, products.length, controller.signal)
      if (controller.signal.aborted || version !== versionRef.current) return
      setProductCache(current => ({ ...current, [requestKey]: [...(current[requestKey] ?? []), ...next] }))
      setVisibleCounts(current => ({ ...current, [requestKey]: visibleCount + PRODUCT_PAGE_SIZE }))
    } catch (error) { if (!controller.signal.aborted && version === versionRef.current && selectedIdRef.current === requestKey) setProductsError(error instanceof Error ? error.message : 'No se pudieron cargar más productos.') }
    finally {
      if (moreControllerRef.current === controller) moreControllerRef.current = null
      if (!controller.signal.aborted && version === versionRef.current && selectedIdRef.current === requestKey) setProductsLoading(false)
    }
  }
  async function mutate<T>(action: () => Promise<T>, onSuccess?: (result: T) => void) {
    if (pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    setActionError('')
    setActionNotice('')
    let saved = false
    try {
      const result = await action()
      saved = true
      onSuccess?.(result)
      await refreshMenu()
      versionRef.current++
      setProductCache({})
      setResultTotals({})
      setProductsVersion(versionRef.current)
    } catch (error) {
      setActionError(saved ? 'El cambio se guardó, pero no se pudo actualizar la lista. Recargá la página.' : error instanceof Error ? error.message : 'No se pudo guardar el cambio.')
    } finally { pendingRef.current = false; setPending(false) }
  }
  function openEditor(next: Exclude<Editor, null>) {
    if (next.kind === 'product' && (!selected || (!next.id && selected.id === 'all'))) return
    const item = next.kind === 'product' ? products.find(product => product.id === next.id) : undefined
    setActionError('')
    setName(next.kind === 'category' && next.id ? categories.find(category => category.id === next.id)?.name ?? '' : item?.name ?? '')
    setDescription(item?.description ?? '')
    setPrice(item ? String(item.priceCents / 100) : '')
    setPricePerUnit(item?.pricePerUnit ?? false)
    setDozenPrice(item?.dozenPriceCents != null ? String(item.dozenPriceCents / 100) : '')
    setProductCategoryId(item?.categoryId ?? (selectedId === 'all' ? '' : selectedId))
    setImage(item?.image ?? '')
    setPhotoFile(null)
    setEditor(next)
  }
  function confirmDelete(target: Exclude<DeleteTarget, null>) {
    setActionError('')
    setDeleteTarget(target)
  }
  function deleteItem() {
    if (!deleteTarget) return
    void mutate(() => deleteTarget.kind === 'category' ? menuApi.deleteCategoryRevision(deleteTarget.id, deleteTarget.revision) : menuApi.deleteProduct(deleteTarget.id), result => {
      setDeleteTarget(null)
      setActionNotice(result.cleanupPending ? 'La eliminación de las fotos está pendiente y se reintentará automáticamente.' : 'Eliminación completada.')
    })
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
    if (!selected || (!editor.id && selected.id === 'all')) return
    const amount = Number(price)
    const priceCents = Math.round(amount * 100)
    if (!price.trim() || !Number.isFinite(amount) || priceCents < 0 || priceCents > 2147483647) {
      setActionError('Ingresá un precio válido.')
      return
    }
    const dozenPriceCents = pricePerUnit && dozenPrice.trim() ? Math.round(Number(dozenPrice) * 100) : null
    if (dozenPriceCents !== null && (!Number.isFinite(dozenPriceCents) || dozenPriceCents < 0 || dozenPriceCents > 2147483647)) { setActionError('Ingresá un precio por docena válido.'); return }
    if (photoFile && photoFile.size > 5 * 1024 * 1024) { setActionError('La foto no puede superar los 5 MB.'); return }
    void mutate(async () => {
      const photo = photoFile ? await menuApi.uploadPhoto(photoFile) : null
      if (photo) { setImage(photo.url); setPhotoFile(null) }
      const product = { name: name.trim(), description: description.trim(), priceCents, pricePerUnit, dozenPriceCents, image: photo?.url ?? (image.trim() || null) }
      if (!editor.id) return menuApi.createProduct(productCategoryId, product)
      const original = products.find(item => item.id === editor.id)
      if (original && original.description.trim() === product.description) {
        const { description: _unchanged, ...otherFields } = product
        return menuApi.updateProduct(editor.id, { ...otherFields, categoryId: productCategoryId })
      }
      return menuApi.updateProduct(editor.id, { ...product, categoryId: productCategoryId })
    }, result => {
      setEditor(null)
      if ('cleanupPending' in result && result.cleanupPending) setActionNotice('La eliminación de la foto anterior está pendiente y se reintentará automáticamente.')
    })
  }
  return <div className="admin-shell" data-theme={dark ? 'dark' : 'light'}>
    <aside className="admin-sidebar"><DropdownMenu.Root modal={false}><DropdownMenu.Trigger className="account-trigger" aria-label="Abrir menú de cuenta"><span className="account-avatar"><UserRound size={17}/></span><span className="account-trigger-name">Mi cuenta</span><ChevronDown size={15}/></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content className="account-menu account-dropdown" side={compactMenu ? 'bottom' : 'right'} sideOffset={8} align="start" collisionPadding={12}><div className="account-menu-heading"><strong>{user.name}</strong><span>{user.email}</span></div><DropdownMenu.Separator className="account-separator"/>{teamRole === 'owner' && <><DropdownMenu.Item className="account-menu-item" onSelect={() => setSection('configuracion')}><UserRound size={16}/> Mi perfil</DropdownMenu.Item><DropdownMenu.Item className="account-menu-item" onSelect={() => setSection('configuracion')}><Settings size={16}/> Configuración</DropdownMenu.Item><DropdownMenu.Separator className="account-separator"/></>}<DropdownMenu.Item className="account-menu-item" disabled={signingOut} onSelect={() => { void signOut() }}><LogOut size={16}/> {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root><p className="admin-sidebar-label">GESTIÓN</p><nav aria-label="Secciones del panel"><button className={section === 'carta' ? 'active' : ''} onClick={() => setSection('carta')}><LayoutList size={18}/> Carta digital</button>{teamRole === 'owner' && <><button className={section === 'qr' ? 'active' : ''} onClick={() => setSection('qr')}><QrCode size={18}/> Códigos QR</button><button className={section === 'equipo' ? 'active' : ''} onClick={() => setSection('equipo')}><UsersRound size={18}/> Equipo</button></>}{teamRole === 'owner' && <button className={section === 'configuracion' ? 'active' : ''} onClick={() => setSection('configuracion')}><Settings size={18}/> Configuración</button>}</nav><button className="theme-toggle sidebar-theme" type="button" role="switch" aria-checked={dark} aria-label="Modo oscuro" onClick={toggleTheme}><span className="sidebar-theme-label">{dark ? <Moon size={16} aria-hidden="true"/> : <Sun size={16} aria-hidden="true"/>}{dark ? 'Modo oscuro' : 'Modo claro'}</span><span className="theme-scene" aria-hidden="true"><span className="theme-sun-moon"><span className="theme-moon-dot"/><span className="theme-moon-dot"/><span className="theme-moon-dot"/><span className="theme-cloud"/><span className="theme-cloud"/><span className="theme-cloud"/><span className="theme-cloud"/><span className="theme-cloud"/><span className="theme-cloud"/></span><span className="theme-stars">{[0, 1, 2, 3].map(i => <svg key={i} className="theme-star" viewBox="0 0 20 20"><path d="M0 10C10 10 10 10 10 20C10 10 10 10 20 10C10 10 10 10 10 0C10 10 10 10 0 10Z"/></svg>)}</span></span></button></aside>
    <main className="admin-main"><header className="admin-top"><div className="admin-top-actions"><a href="/" target="_blank" rel="noopener noreferrer">Ver carta <ExternalLink size={15}/></a></div></header><div className="admin-content">{signOutError && <div className="form-message" role="alert">{signOutError}</div>}{roleError && <div className="form-message" role="alert">{roleError} <button className="admin-secondary" onClick={() => setRoleRetry(value => value + 1)}>Reintentar</button></div>}{!editor && !deleteTarget && actionError && <p className="form-message" role="alert">{actionError}</p>}{section === 'carta' && !editor && !deleteTarget && actionNotice && <p className="settings-message" role="status">{actionNotice}</p>}
    {visited.has('carta') && <div className="admin-view" hidden={section !== 'carta'}>
      <div className="admin-page-heading"><div><h1>Carta digital</h1><p>Organizá las categorías y los productos de tu carta.</p></div></div>
      {menuLoading ? <p className="admin-loading" role="status">Cargando la carta…</p> : menuError ? <div className="admin-loading" role="alert">{menuError} <button className="admin-secondary" onClick={() => { setMenuLoading(true); refreshMenu().catch(error => setMenuError(error instanceof Error ? error.message : 'No se pudo cargar la carta.')).finally(() => setMenuLoading(false)) }}>Reintentar</button></div> : <div className="admin-menu-layout">
        <section className="admin-categories" aria-labelledby="categories-title">
          <div className="admin-section-heading"><div><h2 id="categories-title">Categorías</h2><p>Elegí una para ver sus productos.</p></div><Button className="admin-primary category-create" disabled={pending} onClick={() => openEditor({ kind: 'category' })}><Plus size={17} aria-hidden="true"/> Nueva categoría</Button></div>
          <div className="admin-category-list"><div className={`category-row ${selectedId === 'all' ? 'selected' : ''}`}><button className="category-select" aria-pressed={selectedId === 'all'} onClick={() => { setSelectedId('all'); setSelectedProductId('') }}><span>Todos los productos</span><span>{categories.reduce((sum, category) => sum + category.productCount, 0)}</span></button></div>{categories.map((category, index) => <div className={`category-row ${category.id === selectedId ? 'selected' : ''}`} key={category.id}>
            <button className="category-select" aria-pressed={category.id === selectedId} onClick={() => { setSelectedId(category.id); setSelectedProductId('') }}><span>{category.name}</span>{category.favorite && <Star className="compact-favorite" size={14} fill="currentColor" aria-hidden="true"/>}<span>{category.productCount}</span></button>
            <ItemActions name={`categoría ${category.name}`} pending={pending} first={index === 0} last={index === categories.length - 1} favorite={category.favorite} onMove={direction => { void mutate(() => menuApi.move('categories', category.id, direction)) }} onFavorite={() => { void mutate(() => menuApi.updateCategory(category.id, { favorite: !category.favorite })) }} onEdit={() => openEditor({ kind: 'category', id: category.id })} onDelete={() => confirmDelete({ kind: 'category', id: category.id, name: category.name, count: category.productCount, revision: category.revision })}/>
            <div className="category-row-actions" role="group" aria-label={`Acciones de ${category.name}`}>
              <div className="order-group" role="group" aria-label={`Orden de ${category.name}`}><button className="admin-icon" title="Subir categoría" aria-label={`Subir categoría ${category.name}`} disabled={pending || index === 0} onClick={() => { void mutate(() => menuApi.move('categories', category.id, 'up')) }}><ArrowUp size={17}/></button><button className="admin-icon" title="Bajar categoría" aria-label={`Bajar categoría ${category.name}`} disabled={pending || index === categories.length - 1} onClick={() => { void mutate(() => menuApi.move('categories', category.id, 'down')) }}><ArrowDown size={17}/></button></div>
              <button className={`admin-icon ${category.favorite ? 'favorite' : ''}`} title={category.favorite ? 'Quitar de destacados' : 'Destacar'} aria-label={`${category.favorite ? 'Quitar de destacados' : 'Destacar'} categoría ${category.name}`} aria-pressed={category.favorite} disabled={pending} onClick={() => { void mutate(() => menuApi.updateCategory(category.id, { favorite: !category.favorite })) }}><Star size={17} fill={category.favorite ? 'currentColor' : 'none'}/></button>
              <button className="admin-icon" title="Editar categoría" aria-label={`Editar categoría ${category.name}`} disabled={pending} onClick={() => openEditor({ kind: 'category', id: category.id })}><Pencil size={17} aria-hidden="true"/></button>
              <button className="admin-icon delete-icon" title="Eliminar categoría" aria-label={`Eliminar categoría ${category.name}`} disabled={pending} onClick={() => confirmDelete({ kind: 'category', id: category.id, name: category.name, count: category.productCount, revision: category.revision })}><Trash2 size={17}/></button>
            </div>
          </div>)}</div>
        </section>
        {selected ? <section className="admin-products" aria-labelledby="products-title"><div className="admin-products-head"><div><h2 id="products-title">Productos</h2><p>{selected.productCount} {selected.productCount === 1 ? 'producto' : 'productos'}</p></div><Button className="admin-primary" disabled={pending || selectedId === 'all'} title={selectedId === 'all' ? 'Elegí una categoría para crear un producto' : undefined} onClick={() => openEditor({ kind: 'product' })}><Plus size={17} aria-hidden="true"/> Nuevo producto</Button></div><div className="admin-product-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar productos" placeholder="Buscar productos" value={search} maxLength={100} onChange={event => { setSearch(event.target.value); setSelectedProductId('') }}/></div>{selectedId === 'all' && <p className="admin-search-hint">Elegí una categoría para agregar u ordenar productos.</p>}
          {productsLoading && !productCache[viewKey] ? <p className="admin-loading" role="status">Cargando productos…</p> : productsError && !productCache[viewKey] ? <div className="admin-loading" role="alert">{productsError} <Button variant="outline" className="admin-secondary" onClick={() => { versionRef.current++; setProductsVersion(versionRef.current) }}>Reintentar</Button></div> : products.length ? <><div className="admin-list"><div className="admin-list-heading" aria-hidden="true"><span>Producto</span><span>Precio</span><span>Visibilidad</span><span>Acciones</span></div>{products.slice(0, visibleCount).map((item, index) => <article className={`admin-row ${selectedProductId === item.id ? 'selected' : ''}`} key={item.id}><button type="button" className="product-select" aria-label={`Seleccionar producto ${item.name}`} aria-pressed={selectedProductId === item.id} onClick={() => setSelectedProductId(item.id)}/><div className="admin-product-info"><div className="admin-product-photo"><span>Sin foto</span>{item.image && <img src={thumbnailUrl(item.image)} alt="" loading="lazy" onLoad={event => { event.currentTarget.hidden = false }} onError={event => { event.currentTarget.hidden = true }}/>}</div><div className="admin-row-copy"><h3>{item.name}{item.favorite && <Star className="compact-favorite" size={14} fill="currentColor" aria-hidden="true"/>}</h3>{selectedId === 'all' && item.categoryId && <span className="admin-product-category">{categories.find(category => category.id === item.categoryId)?.name}</span>}<p title={item.description || undefined}>{item.description || 'Sin descripción'}</p></div></div><strong className="admin-price">{formatPrice(item.priceCents)}{item.pricePerUnit && ' / unidad'}{item.dozenPriceCents != null && <> <span className="admin-price-dozen">{formatPrice(item.dozenPriceCents)} / docena</span></>}</strong><div className="product-visibility"><Switch.Root className="visibility-switch" checked={item.visible} disabled={pending} aria-label={`Visibilidad de ${item.name}`} onCheckedChange={visible => { void mutate(() => menuApi.updateProduct(item.id, { visible })) }}><Switch.Thumb className="visibility-thumb"/></Switch.Root><span>{item.visible ? 'Visible' : 'Oculto'}</span></div><ItemActions name={`producto ${item.name}`} pending={pending} first={selectedId === 'all' || !!debouncedSearch || index === 0} last={selectedId === 'all' || !!debouncedSearch || index === selected.productCount - 1} favorite={item.favorite} onMove={direction => { void mutate(() => menuApi.move('products', item.id, direction)) }} onFavorite={() => { void mutate(() => menuApi.updateProduct(item.id, { favorite: !item.favorite })) }} onEdit={() => openEditor({ kind: 'product', id: item.id })} onDelete={() => confirmDelete({ kind: 'product', id: item.id, name: item.name })}/><div className="admin-actions" role="group" aria-label={`Acciones de ${item.name}`}><div className="order-group" role="group" aria-label={`Orden de ${item.name}`}><button className="admin-icon" title={`Subir ${item.name}`} aria-label={`Subir ${item.name}`} disabled={pending || selectedId === 'all' || !!debouncedSearch || index === 0} onClick={() => { void mutate(() => menuApi.move('products', item.id, 'up')) }}><ArrowUp size={17}/></button><button className="admin-icon" title={`Bajar ${item.name}`} aria-label={`Bajar ${item.name}`} disabled={pending || selectedId === 'all' || !!debouncedSearch || index === selected.productCount - 1} onClick={() => { void mutate(() => menuApi.move('products', item.id, 'down')) }}><ArrowDown size={17}/></button></div><button className={`admin-icon ${item.favorite ? 'favorite' : ''}`} title={`${item.favorite ? 'Quitar de destacados' : 'Destacar'} ${item.name}`} aria-label={`${item.favorite ? 'Quitar de destacados' : 'Destacar'} ${item.name}`} aria-pressed={item.favorite} disabled={pending} onClick={() => { void mutate(() => menuApi.updateProduct(item.id, { favorite: !item.favorite })) }}><Star size={17} fill={item.favorite ? 'currentColor' : 'none'}/></button><button className="admin-icon" title={`Editar ${item.name}`} aria-label={`Editar ${item.name}`} disabled={pending} onClick={() => openEditor({ kind: 'product', id: item.id })}><Pencil size={17} aria-hidden="true"/></button><button className="admin-icon delete-icon" title={`Eliminar ${item.name}`} aria-label={`Eliminar ${item.name}`} disabled={pending} onClick={() => confirmDelete({ kind: 'product', id: item.id, name: item.name })}><Trash2 size={17}/></button></div></article>)}</div>{productsError && <p className="form-message" role="alert">{productsError}</p>}{(visibleCount < resultCount || visibleCount > PRODUCT_PAGE_SIZE) && <div className="product-pagination">{visibleCount < resultCount && <Button variant="outline" className="admin-secondary" disabled={productsLoading || pending} onClick={() => { void showMore() }}><ChevronDown size={16} aria-hidden="true"/>{productsLoading ? 'Cargando…' : 'Ver más'}</Button>}{visibleCount > PRODUCT_PAGE_SIZE && <Button variant="ghost" className="admin-secondary" disabled={productsLoading || pending} onClick={() => setVisibleCounts(current => ({ ...current, [viewKey]: PRODUCT_PAGE_SIZE }))}><ChevronUp size={16} aria-hidden="true"/> Ver menos</Button>}<span>Mostrando {Math.min(visibleCount, products.length)} de {resultCount}</span></div>}</> : <div className="admin-empty product-empty"><strong>{debouncedSearch ? 'No encontramos productos' : 'Todavía no hay productos'}</strong><p>{debouncedSearch ? 'Probá con otra búsqueda.' : selectedId === 'all' ? 'Agregá productos desde una categoría.' : 'Agregá el primero a esta categoría para que aparezca en la carta.'}</p></div>}
        </section> : <section className="admin-products"><div className="admin-empty product-empty"><strong>Empezá por una categoría</strong><p>Creá una categoría para organizar los productos de tu carta.</p></div></section>}
      </div>}
    </div>}
    <Suspense fallback={<p role="status">Cargando sección…</p>}>
      {visited.has('qr') && teamRole === 'owner' && <div className="admin-view" hidden={section !== 'qr'}><QrSettings/></div>}
      {visited.has('equipo') && teamRole === 'owner' && <div className="admin-view team-view" hidden={section !== 'equipo'}><TeamSettings userId={user.id}/></div>}
      {visited.has('configuracion') && teamRole === 'owner' && <div className="admin-view" hidden={section !== 'configuracion'}><AccountSettings user={user} signingOut={signingOut} signOut={() => { void signOut() }}/></div>}
    </Suspense>
    </div></main>
    <AlertDialog.Root open={deleteTarget !== null} onOpenChange={open => { if (!open && !pending) { setDeleteTarget(null); setActionError('') } }}><AlertDialog.Portal><AlertDialog.Overlay className="photo-overlay"/><AlertDialog.Content className="admin-dialog"><AlertDialog.Title className="delete-title admin-dialog-title"><span className="admin-dialog-title-icon is-danger" aria-hidden="true"><Trash2 size={19}/></span>¿Eliminar {deleteTarget?.kind === 'category' ? 'categoría' : 'producto'}?</AlertDialog.Title><AlertDialog.Description className="delete-description">{deleteTarget?.kind === 'category' ? <>Se eliminará <strong>{deleteTarget.name}</strong>{deleteTarget.count ? <> junto con {deleteTarget.count} {deleteTarget.count === 1 ? 'producto' : 'productos'}</> : null} de la carta. Sus fotos subidas también se eliminarán si no las usan otros productos. Esta acción no se puede deshacer.</> : <>Se eliminará <strong>{deleteTarget?.name}</strong> de la carta. Su foto subida también se eliminará si no la usan otros productos. Esta acción no se puede deshacer.</>}</AlertDialog.Description>{actionError && <p className="form-message" role="alert">{actionError}</p>}<div className="admin-dialog-actions"><AlertDialog.Cancel className="admin-secondary" disabled={pending}><X size={16} aria-hidden="true"/> Cancelar</AlertDialog.Cancel><button className="admin-danger" disabled={pending} onClick={deleteItem}><Trash2 size={16} aria-hidden="true"/> {pending ? 'Eliminando…' : 'Eliminar'}</button></div></AlertDialog.Content></AlertDialog.Portal></AlertDialog.Root>
    <Dialog.Root open={editor !== null} onOpenChange={open => { if (!open) setEditor(null) }}><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="admin-dialog" aria-describedby={undefined}><div className="admin-dialog-heading"><Dialog.Title className="admin-dialog-title"><span className="admin-dialog-title-icon" aria-hidden="true">{editor?.kind === 'category' ? <FolderOpen size={19}/> : <Package size={19}/>}</span>{editor?.id ? 'Editar' : 'Agregar'} {editor?.kind === 'category' ? 'categoría' : 'producto'}</Dialog.Title><Dialog.Close className="admin-icon" aria-label="Cerrar"><X size={20}/></Dialog.Close></div><form onSubmit={save}><label htmlFor="edit-name">Nombre</label><input id="edit-name" placeholder={editor?.kind === 'category' ? 'Ej.: Bebidas frías' : 'Ej.: Copa de frutilla'} required maxLength={100} aria-describedby="name-limit" value={name} onChange={e => setName(e.target.value)}/><p id="name-limit" className="field-limit">{name.length} / 100 caracteres</p>{editor?.kind === 'product' && <><label htmlFor="edit-category">Categoría</label><select id="edit-category" required value={productCategoryId} onChange={e => setProductCategoryId(e.target.value)}>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select><label htmlFor="edit-description">Descripción</label><textarea id="edit-description" placeholder="Ej.: Helado de frutilla con salsa y crema." maxLength={160} aria-describedby="description-limit" value={description} onChange={e => setDescription(e.target.value)}/><p id="description-limit" className="field-limit">{description.length} / 160 caracteres{description.length > 160 && <> · Podés conservar el texto actual o acortarlo.</>}</p><label htmlFor="edit-price">{pricePerUnit ? 'Precio por unidad' : 'Precio'}</label><input id="edit-price" type="number" inputMode="decimal" required min="0" max="21474836.47" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="Ej.: 2500"/><label className="price-unit-option"><input type="checkbox" checked={pricePerUnit} onChange={e => setPricePerUnit(e.target.checked)}/> Mostrar precio por unidad</label>{pricePerUnit && <><label htmlFor="edit-dozen-price">Precio por docena <span>(opcional)</span></label><input id="edit-dozen-price" type="number" inputMode="decimal" min="0" max="21474836.47" step="0.01" value={dozenPrice} onChange={e => setDozenPrice(e.target.value)} placeholder="Ej.: 12000"/></>}<label htmlFor="upload-image">Subir foto <span>(JPG, PNG o WebP; máximo 5 MB)</span></label><input id="upload-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setPhotoFile(e.target.files?.[0] ?? null)}/><label htmlFor="edit-image">URL de la foto <span>(opcional)</span></label><input id="edit-image" type="text" maxLength={2048} value={image} onChange={e => setImage(e.target.value)} placeholder="https://example.com/foto.webp"/></>}{actionError && <p className="form-message" role="alert">{actionError}</p>}<div className="admin-dialog-actions"><Dialog.Close className="admin-secondary" type="button"><X size={16} aria-hidden="true"/> Cancelar</Dialog.Close><button className="admin-primary" type="submit" disabled={pending}><Save size={16} aria-hidden="true"/> {pending ? 'Guardando…' : 'Guardar cambios'}</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
  </div>
}
