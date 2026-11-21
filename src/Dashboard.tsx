import { useState } from 'react'
import type { FormEvent } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowDown, ArrowLeft, ArrowUp, Download, ExternalLink, LayoutList, Plus, QrCode, Settings, ShieldCheck, Star, UserRound, LogOut, ChevronDown, X } from 'lucide-react'
import { Dialog, DropdownMenu } from 'radix-ui'
import { categories as sampleCategories } from './menu'
import './dashboard.css'

type Item = { id: string; name: string; description: string; price: string; image?: string; favorite: boolean }
type Category = { id: string; name: string; favorite: boolean; items: Item[] }
type Editor = { kind: 'category'; id?: string } | { kind: 'product'; id?: string } | null
const sample: Category[] = sampleCategories.map(category => ({ id: category.id, name: category.name, favorite: false, items: category.items.map(item => ({ ...item, id: crypto.randomUUID(), favorite: false })) }))

function move<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction
  if (target < 0 || target >= list.length) return list
  const result = [...list]
  ;[result[index], result[target]] = [result[target], result[index]]
  return result
}
function escapeWifi(value: string) { return value.replace(/[\\;,:\"]/g, '\\$&') }
function downloadQr(id: string, filename: string) {
  const svg = document.getElementById(id)
  if (!svg) return
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Dashboard() {
  const [categories, setCategories] = useState(sample)
  const [selectedId, setSelectedId] = useState(sample[0].id)
  const [section, setSection] = useState<'carta' | 'qr' | 'configuracion'>('carta')
  const [editor, setEditor] = useState<Editor>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [image, setImage] = useState('')
  const [menuUrl, setMenuUrl] = useState('')
  const [ssid, setSsid] = useState('')
  const [password, setPassword] = useState('')
  const [security, setSecurity] = useState('WPA')
  const selected = categories.find(category => category.id === selectedId)!
  const selectedIndex = categories.findIndex(category => category.id === selectedId)
  const validMenuUrl = (() => { try { const url = new URL(menuUrl); return ['https:', 'http:'].includes(url.protocol) } catch { return false } })()
  const wifiValue = ssid.trim() && (security === 'nopass' || password) ? `WIFI:T:${security};S:${escapeWifi(ssid)};${security === 'nopass' ? '' : `P:${escapeWifi(password)};`};` : ''
  function openEditor(next: Exclude<Editor, null>) {
    const item = next.kind === 'product' ? selected.items.find(product => product.id === next.id) : undefined
    setName(next.kind === 'category' && next.id ? selected.name : item?.name ?? '')
    setDescription(item?.description ?? '')
    setPrice(item?.price ?? '')
    setImage(item?.image ?? '')
    setEditor(next)
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || !name.trim()) return
    if (editor.kind === 'category') {
      if (editor.id) setCategories(current => current.map(category => category.id === editor.id ? { ...category, name: name.trim() } : category))
      else { const id = crypto.randomUUID(); setCategories(current => [...current, { id, name: name.trim(), favorite: false, items: [] }]); setSelectedId(id) }
    } else {
      const product = { id: editor.id ?? crypto.randomUUID(), name: name.trim(), description: description.trim(), price: price.trim(), image: image.trim() || undefined, favorite: selected.items.find(item => item.id === editor.id)?.favorite ?? false }
      setCategories(current => current.map(category => category.id !== selectedId ? category : { ...category, items: editor.id ? category.items.map(item => item.id === editor.id ? product : item) : [...category.items, product] }))
    }
    setEditor(null)
  }
  function updateItems(update: (items: Item[]) => Item[]) { setCategories(current => current.map(category => category.id === selectedId ? { ...category, items: update(category.items) } : category)) }
  return <div className="admin-shell">
    <aside className="admin-sidebar"><DropdownMenu.Root modal={false}><DropdownMenu.Trigger className="account-trigger" aria-label="Abrir menú de cuenta"><span className="account-avatar"><UserRound size={17}/></span><span className="account-trigger-name">Mi cuenta</span><ChevronDown size={15}/></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content className="account-menu" sideOffset={8} align="end"><div className="account-menu-heading"><strong>Mi cuenta</strong><span>Sin sesión iniciada</span></div><DropdownMenu.Separator className="account-separator"/><DropdownMenu.Item className="account-menu-item" onSelect={() => setSection('configuracion')}><UserRound size={16}/> Mi perfil</DropdownMenu.Item><DropdownMenu.Item className="account-menu-item" onSelect={() => setSection('configuracion')}><Settings size={16}/> Configuración</DropdownMenu.Item><DropdownMenu.Separator className="account-separator"/><DropdownMenu.Item className="account-menu-item" disabled><LogOut size={16}/> Cerrar sesión</DropdownMenu.Item><p className="account-menu-note">Disponible cuando inicies sesión.</p></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root><p className="admin-sidebar-label">GESTIÓN</p><nav aria-label="Secciones del panel"><button className={section === 'carta' ? 'active' : ''} onClick={() => setSection('carta')}><LayoutList size={18}/> Carta digital</button><button className={section === 'qr' ? 'active' : ''} onClick={() => setSection('qr')}><QrCode size={18}/> Códigos QR</button><button className={section === 'configuracion' ? 'active' : ''} onClick={() => setSection('configuracion')}><Settings size={18}/> Configuración</button></nav><a className="admin-return" href="/"><ArrowLeft size={16}/> Volver a la carta</a></aside>
    <main className="admin-main"><header className="admin-top"><span>Sistema de gestión</span><div className="admin-top-actions"><a href="/" target="_blank" rel="noopener noreferrer">Ver carta <ExternalLink size={15}/></a></div></header><div className="admin-content"><div className="admin-notice" role="status"><strong>Vista previa</strong> · Los cambios son temporales y no se publican en la carta.</div>
    {section === 'carta' ? <><div className="admin-page-heading"><div><h1>Carta digital</h1><p>Organizá las categorías y los productos de tu carta.</p></div><button className="admin-primary" onClick={() => openEditor({ kind: 'product' })}><Plus size={17}/> Nuevo producto</button></div>
      <div className="admin-menu-layout"><section className="admin-categories" aria-labelledby="categories-title"><div className="admin-section-heading"><h2 id="categories-title">Categorías</h2><button className="admin-secondary" onClick={() => openEditor({ kind: 'category' })}><Plus size={16}/> Nueva categoría</button></div><div className="admin-category-list">{categories.map(category => <button key={category.id} className={category.id === selectedId ? 'selected' : ''} aria-pressed={category.id === selectedId} onClick={() => setSelectedId(category.id)}><span>{category.name}</span><span>{category.items.length}</span></button>)}</div></section>
      <section className="admin-products" aria-labelledby="products-title"><div className="admin-products-head"><div><h2 id="products-title">Productos de {selected.name}</h2><p>{selected.items.length} {selected.items.length === 1 ? 'producto' : 'productos'}</p></div><div className="admin-actions category-actions"><span className="category-actions-label">Categoría</span><button className="admin-icon" title="Subir categoría" aria-label="Subir categoría" disabled={selectedIndex === 0} onClick={() => setCategories(current => move(current, selectedIndex, -1))}><ArrowUp size={17}/></button><button className="admin-icon" title="Bajar categoría" aria-label="Bajar categoría" disabled={selectedIndex === categories.length - 1} onClick={() => setCategories(current => move(current, selectedIndex, 1))}><ArrowDown size={17}/></button><button className={`admin-icon ${selected.favorite ? 'favorite' : ''}`} aria-label={selected.favorite ? 'Quitar categoría de destacados' : 'Destacar categoría'} aria-pressed={selected.favorite} onClick={() => setCategories(current => current.map(category => category.id === selectedId ? { ...category, favorite: !category.favorite } : category))}><Star size={17} fill={selected.favorite ? 'currentColor' : 'none'}/></button><button className="admin-secondary" onClick={() => openEditor({ kind: 'category', id: selected.id })}>Editar categoría</button></div></div>
      {selected.items.length ? <div className="admin-list"><div className="admin-list-heading" aria-hidden="true"><span>Producto</span><span>Precio</span><span>Orden y acciones</span></div>{selected.items.map((item, index) => <article className="admin-row" key={item.id}><div className="admin-product-info"><div className="admin-product-photo"><span>Sin foto</span>{item.image && <img src={item.image} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true }}/>}</div><div className="admin-row-copy"><h3>{item.name}</h3><p>{item.description || 'Sin descripción'}</p></div></div><strong className="admin-price">{item.price}</strong><div className="admin-actions"><button className="admin-icon" aria-label={`Subir ${item.name}`} disabled={index === 0} onClick={() => updateItems(items => move(items, index, -1))}><ArrowUp size={17}/></button><button className="admin-icon" aria-label={`Bajar ${item.name}`} disabled={index === selected.items.length - 1} onClick={() => updateItems(items => move(items, index, 1))}><ArrowDown size={17}/></button><button className={`admin-icon ${item.favorite ? 'favorite' : ''}`} aria-label={`${item.favorite ? 'Quitar de destacados' : 'Destacar'} ${item.name}`} aria-pressed={item.favorite} onClick={() => updateItems(items => items.map(product => product.id === item.id ? { ...product, favorite: !product.favorite } : product))}><Star size={17} fill={item.favorite ? 'currentColor' : 'none'}/></button><button className="admin-secondary" onClick={() => openEditor({ kind: 'product', id: item.id })}>Editar</button></div></article>)}</div> : <p className="admin-empty">Esta categoría todavía no tiene productos.</p>}</section></div></> : section === 'qr' ? <><div className="admin-page-heading"><div><h1>Códigos QR</h1><p>Creá códigos para compartir la carta y la conexión Wi-Fi.</p></div></div><div className="qr-grid"><section className="qr-panel"><h2>QR de la carta</h2><p>Ingresá la dirección pública de la carta.</p><label htmlFor="menu-url">Dirección de la carta</label><input id="menu-url" type="url" placeholder="https://tusitio.com" value={menuUrl} onChange={e => setMenuUrl(e.target.value)} />{validMenuUrl ? <><QRCodeSVG id="menu-qr" value={menuUrl} size={200} marginSize={4} title="QR de la carta"/><button className="admin-secondary" onClick={() => downloadQr('menu-qr','qr-carta.svg')}><Download size={16}/> Descargar QR</button></> : <div className="qr-placeholder">Ingresá una dirección válida para generar el QR.</div>}</section><section className="qr-panel"><h2>QR de Wi-Fi</h2><p>El código incluye la contraseña de la red.</p><label htmlFor="wifi-ssid">Nombre de la red</label><input id="wifi-ssid" value={ssid} maxLength={32} onChange={e => setSsid(e.target.value)} placeholder="Nombre de la red"/><label htmlFor="wifi-security">Seguridad</label><select id="wifi-security" value={security} onChange={e => setSecurity(e.target.value)}><option value="WPA">WPA/WPA2/WPA3</option><option value="WEP">WEP</option><option value="nopass">Red abierta</option></select>{security !== 'nopass' && <><label htmlFor="wifi-password">Contraseña de la red</label><input id="wifi-password" type="password" value={password} maxLength={63} onChange={e => setPassword(e.target.value)} autoComplete="off" /></>}{wifiValue ? <><QRCodeSVG id="wifi-qr" value={wifiValue} size={200} marginSize={4} title="QR de Wi-Fi"/><button className="admin-secondary" onClick={() => downloadQr('wifi-qr','qr-wifi.svg')}><Download size={16}/> Descargar QR</button></> : <div className="qr-placeholder">Completá los datos para generar el QR.</div>}</section></div></> : <><div className="admin-page-heading"><div><h1>Configuración</h1><p>Administrá los datos y la seguridad de tu cuenta.</p></div></div><div className="settings-layout"><section className="settings-card" aria-labelledby="profile-heading"><div className="settings-heading"><div><h2 id="profile-heading">Perfil</h2><p>Información de la cuenta que usás para ingresar.</p></div><span className="settings-status">Sin conectar</span></div><div className="settings-body"><div className="settings-profile"><span className="settings-avatar"><UserRound size={22}/></span><div><strong>Cuenta de personal</strong><p>Los datos aparecerán al iniciar sesión.</p></div></div><div className="settings-fields"><div><label htmlFor="profile-name">Nombre</label><input id="profile-name" placeholder="Sin datos" disabled/></div><div><label htmlFor="profile-email">Correo electrónico</label><input id="profile-email" placeholder="Sin datos" disabled/></div></div><p className="settings-explanation">La edición estará disponible cuando se conecte la autenticación.</p></div></section><section className="settings-card" aria-labelledby="security-heading"><div className="settings-heading"><div><h2 id="security-heading">Seguridad</h2><p>Administrá el acceso a tu cuenta.</p></div><ShieldCheck size={20} aria-hidden="true"/></div><div className="settings-security-row"><div><strong>Contraseña</strong><p>Podrás actualizarla desde tu cuenta.</p></div><button className="admin-secondary" disabled>Cambiar contraseña</button></div><div className="settings-security-row"><div><strong>Sesión</strong><p>No hay ninguna sesión iniciada.</p></div><button className="admin-secondary" disabled><LogOut size={16}/> Cerrar sesión</button></div></section></div></>}
    </div></main>
    <Dialog.Root open={editor !== null} onOpenChange={open => { if (!open) setEditor(null) }}><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="admin-dialog" aria-describedby={undefined}><div className="admin-dialog-heading"><Dialog.Title>{editor?.id ? 'Editar' : 'Agregar'} {editor?.kind === 'category' ? 'categoría' : 'producto'}</Dialog.Title><Dialog.Close className="admin-icon" aria-label="Cerrar"><X size={20}/></Dialog.Close></div><form onSubmit={save}><label htmlFor="edit-name">Nombre</label><input id="edit-name" required maxLength={100} value={name} onChange={e => setName(e.target.value)}/>{editor?.kind === 'product' && <><label htmlFor="edit-description">Descripción</label><textarea id="edit-description" maxLength={300} value={description} onChange={e => setDescription(e.target.value)}/><label htmlFor="edit-price">Precio</label><input id="edit-price" required maxLength={30} value={price} onChange={e => setPrice(e.target.value)} placeholder="$ 0"/><label htmlFor="edit-image">URL de la foto <span>(opcional)</span></label><input id="edit-image" type="url" value={image} onChange={e => setImage(e.target.value)} placeholder="https://..."/></>}<div className="admin-dialog-actions"><Dialog.Close className="admin-secondary" type="button">Cancelar</Dialog.Close><button className="admin-primary" type="submit">Guardar cambios</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
  </div>
}
