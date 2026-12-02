import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, ChevronRight, ExternalLink, Eye, EyeOff, KeyRound, LockKeyhole, Mail, MapPin, MapPinned, MessageCircle, Star, UserRound, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { LazyMotion, MotionConfig, domAnimation, useReducedMotion } from 'motion/react'
import * as m from 'motion/react-m'
import { formatPrice, menuApi, thumbnailUrl } from './lib/menu-api'
import type { MenuCategory, MenuProduct } from './lib/menu-api'
import { Button } from './components/ui/button'
import { authClient } from './lib/auth-client'
import PasswordRecovery from './features/auth/PasswordRecovery'
import localIlustrativo from './assets/local-ilustrativo.webp'
import MenuBrand from './components/MenuBrand'
import './style.css'
import './menu.css'

function Header() {
  return <header className="site-header"><div className="header-inner"><MenuBrand/><a className="staff-link uiverse-button-motion" href="#contacto"><MapPin size={17} aria-hidden="true"/> Cómo llegar</a></div></header>
}
function MenuPage() {
  const reducedMotion = useReducedMotion()
  const [categories, setCategories] = useState<MenuCategory[]>([])
  const [products, setProducts] = useState<MenuProduct[]>([])
  const [loadedCategoryId, setLoadedCategoryId] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [categoryStatus, setCategoryStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [productStatus, setProductStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [categoriesRetry, setCategoriesRetry] = useState(0)
  const [productsRetry, setProductsRetry] = useState(0)
  const productCache = useRef(new Map<string, { products: MenuProduct[]; expiresAt: number }>())
  const selectedCategory = categories.find(category => category.id === selectedId)

  useEffect(() => {
    const controller = new AbortController()
    setCategoryStatus('loading')
    menuApi.categories(controller.signal).then(result => {
      setCategories(result)
      setSelectedId(current => result.some(category => category.id === current) ? current : result.find(category => `#${category.id}` === location.hash)?.id ?? result[0]?.id ?? '')
      setCategoryStatus('ready')
    }).catch(() => { if (!controller.signal.aborted) setCategoryStatus('error') })
    return () => controller.abort()
  }, [categoriesRetry])

  useEffect(() => {
    if (!selectedId) return
    const cached = productCache.current.get(selectedId)
    if (cached && cached.expiresAt > Date.now()) {
      setProducts(cached.products)
      setLoadedCategoryId(selectedId)
      setProductStatus('ready')
      return
    }
    productCache.current.delete(selectedId)
    const controller = new AbortController()
    setProducts([])
    setProductStatus('loading')
    menuApi.products(selectedId, controller.signal).then(result => {
      if (controller.signal.aborted) return
      if (productCache.current.size >= 32) productCache.current.delete(productCache.current.keys().next().value!)
      productCache.current.set(selectedId, { products: result, expiresAt: Date.now() + 5000 })
      setProducts(result); setLoadedCategoryId(selectedId); setProductStatus('ready')
    }).catch(() => { if (!controller.signal.aborted) { setLoadedCategoryId(selectedId); setProductStatus('error') } })
    return () => controller.abort()
  }, [selectedId, productsRetry])
  const categoryNav = useRef<HTMLDivElement>(null)
  const [hasMoreCategories, setHasMoreCategories] = useState(false)

  function updateCategoryHint() {
    const nav = categoryNav.current
    if (nav) setHasMoreCategories(nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1)
  }

  useEffect(() => {
    const nav = categoryNav.current
    if (!nav) return
    const observer = new ResizeObserver(updateCategoryHint)
    observer.observe(nav)
    Array.from(nav.children).forEach(child => observer.observe(child))
    updateCategoryHint()
    return () => observer.disconnect()
  }, [categories])

  return <><Header/><main><section className="menu-section" id="carta"><m.div className="menu-heading" initial={reducedMotion ? false : { opacity: 0.82, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}><div className="menu-heading-copy"><h1>¿Qué vas a disfrutar hoy?</h1><p>Helados, café, cócteles y algo rico para acompañar.</p></div><figure className="menu-heading-photo"><img src={localIlustrativo} alt="" width="1200" height="600" fetchPriority="high"/></figure></m.div>{categoryStatus === 'loading' && <p className="menu-feedback" role="status">Cargando la carta…</p>}{categoryStatus === 'error' && <div className="menu-feedback" role="alert">No se pudo cargar la carta. <button type="button" onClick={() => setCategoriesRetry(value => value + 1)}>Reintentar</button></div>}{categoryStatus === 'ready' && categories.length === 0 && <p className="menu-feedback">La carta todavía no tiene categorías.</p>}{selectedCategory && <><div className="category-scroll-wrap"><div className="category-nav" ref={categoryNav} onScroll={updateCategoryHint} role="group" aria-label="Categorías de la carta">{categories.map(category => <Button key={category.id} asChild variant="ghost"><m.button type="button" aria-pressed={category.id === selectedId} aria-label={category.favorite ? `${category.name}, destacada` : category.name} title={category.favorite ? 'Categoría destacada' : undefined} onClick={() => setSelectedId(category.id)} whileHover={reducedMotion ? undefined : { y: -2 }} whileTap={reducedMotion ? undefined : { scale: 0.95 }} transition={{ type: "spring", stiffness: 450, damping: 28 }}>{category.name}{category.favorite && <Star className="category-featured" size={13} fill="currentColor" aria-hidden="true"/>}</m.button></Button>)}</div>{hasMoreCategories && <span className="category-scroll-hint"><button type="button" aria-label="Ver más categorías" onClick={() => categoryNav.current?.scrollBy({ left: categoryNav.current.clientWidth * 0.75, behavior: reducedMotion ? 'auto' : 'smooth' })}><ChevronRight size={16} aria-hidden="true"/></button></span>}</div><div className="menu-content" aria-live="polite"><m.section className="category" key={selectedCategory.id} initial={reducedMotion ? false : { opacity: 0.7, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}><div className="category-title"><h2>{selectedCategory.name}</h2></div>{productStatus === 'loading' || loadedCategoryId !== selectedId ? <p className="menu-feedback" role="status">Cargando productos…</p> : productStatus === 'error' ? <div className="menu-feedback" role="alert">No se pudieron cargar los productos. <button type="button" onClick={() => setProductsRetry(value => value + 1)}>Reintentar</button></div> : products.length ? <div className="items-grid">{products.map((item, index) => <m.article className="menu-item" key={item.id} initial={reducedMotion ? false : { opacity: 0.7, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.38, delay: reducedMotion ? 0 : Math.min(index * 0.04, 0.12), ease: [0.16, 1, 0.3, 1] }}>{item.image && <Dialog.Root><Dialog.Trigger asChild><button className="item-photo" type="button" aria-label={`Ampliar foto de ${item.name}`}><img className="item-image" src={thumbnailUrl(item.image)} alt="" loading="lazy" width="110" height="110" onLoad={event => { event.currentTarget.parentElement!.hidden = false }} onError={event => { event.currentTarget.parentElement!.hidden = true }}/></button></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="photo-dialog" aria-describedby={undefined}><Dialog.Title className="photo-dialog-title">Foto de {item.name}</Dialog.Title><Dialog.Close asChild><Button variant="ghost" size="icon" className="photo-close" aria-label="Cerrar foto"><X size={20} aria-hidden="true"/></Button></Dialog.Close><div className="photo-image-stage"><img className="photo-full" src={item.image} alt={`Foto de ${item.name}`}/></div></Dialog.Content></Dialog.Portal></Dialog.Root>}<div className="item-copy"><h3>{item.name}{item.favorite && <Star className="product-featured" size={14} fill="currentColor" aria-label="Producto destacado"/>}</h3><p title={item.description || undefined}>{item.description}</p>{item.note && <span className="item-note">{item.note}</span>}<span className="price">{formatPrice(item.priceCents)}</span></div></m.article>)}</div> : <p>Pronto encontrarás opciones en esta sección.</p>}</m.section></div></>}<div className="menu-divider" aria-hidden="true"><span/></div><section className="contact" id="contacto" aria-labelledby="contact-heading"><div className="contact-info"><h2 id="contact-heading"><MapPinned size={24} aria-hidden="true"/> Encontranos</h2><p>Te esperamos en Il Dolce Giuliano.</p><div className="contact-details"><div className="contact-detail"><MapPin size={20} aria-hidden="true"/><div><span>Dirección</span><p>Tuyutí 1393, Tapiales, Buenos Aires</p><a href="https://www.google.com/maps/search/?api=1&amp;query=Il%20Dolce%20Giuliano%20Tuyut%C3%AD%201393%2C%20B1770AWI%20Tapiales%2C%20Provincia%20de%20Buenos%20Aires%2C%20Argentina" target="_blank" rel="noopener noreferrer">Cómo llegar <ExternalLink size={15} aria-hidden="true"/></a></div></div><div className="contact-detail"><MessageCircle size={20} aria-hidden="true"/><div><span>WhatsApp</span><a className="contact-phone" href="https://wa.me/5491168145011" target="_blank" rel="noopener noreferrer">11 6814-5011</a></div></div></div></div><iframe className="contact-map" title="Ubicación de Il Dolce Giuliano en Tuyutí 1393, Tapiales" src="https://maps.google.com/maps?q=Il%20Dolce%20Giuliano%2C%20Tuyut%C3%AD%201393%2C%20Tapiales%2C%20Buenos%20Aires%2C%20Argentina&amp;output=embed" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></section></section></main><footer className="site-footer"><div className="site-footer-inner"><div className="site-footer-brand"><MenuBrand/><p>Una pausa para disfrutar.</p></div><a className="footer-access directions-border-button" href="/login"><span className="directions-border-content"><UserRound size={17} aria-hidden="true"/><span>Acceso para el personal</span></span><ArrowRight className="footer-access-arrow" size={16} aria-hidden="true"/><span className="directions-border-shine" aria-hidden="true"/><span className="directions-border-edge directions-border-top-left" aria-hidden="true"/><span className="directions-border-edge directions-border-top-right" aria-hidden="true"/><span className="directions-border-edge directions-border-bottom-left" aria-hidden="true"/><span className="directions-border-edge directions-border-bottom-right" aria-hidden="true"/></a></div></footer></>
}
function LoginPage() {
  const reducedMotion = useReducedMotion()
  const [visible, setVisible] = useState(false)
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [canRecover, setCanRecover] = useState(false)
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
      const result = await authClient.signIn.email({ email: String(form.get('email')).trim(), password: String(form.get('password')) })
      if (result.error) {
        setMessage(result.error.code === 'SESSION_LIMIT_REACHED' ? 'Ya hay seis sesiones activas. Cerrá una sesión para ingresar.' : result.error.status === 429 ? 'Demasiados intentos. Esperá un momento y volvé a intentar.' : result.error.status >= 500 || !result.error.status ? 'No se pudo conectar. Intentá nuevamente.' : 'El correo o la contraseña son incorrectos.')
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
          <p className="login-subtitle">Ingresá con tu cuenta de personal para continuar.</p>
          <form onSubmit={submit}>
            <label htmlFor="email"><Mail size={16} aria-hidden="true"/> Correo electrónico</label>
            <input className="login-shadow-input" id="email" name="email" type="email" maxLength={254} autoComplete="username" placeholder="nombre@ejemplo.com" required/>
            <label htmlFor="password"><KeyRound size={16} aria-hidden="true"/> Contraseña</label>
            <div className="password-field"><input className="login-shadow-input" id="password" name="password" type={visible ? 'text' : 'password'} maxLength={128} autoComplete="current-password" placeholder="Ingresá tu contraseña" required/><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible}>{visible ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div>
            {message && <p className="form-message" role="alert">{message}</p>}
            <Button className="submit-button login-sweep-button" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Ingresando…' : 'Ingresar al sistema'} <ArrowRight size={17} aria-hidden="true"/></Button>
          </form>
          <p className="login-help">{canRecover ? <a href="/recuperar">¿Olvidaste tu contraseña?</a> : <>¿Necesitás ayuda para ingresar?<br/><span>Contactá al administrador del establecimiento.</span></>}</p>
        </div>
      </m.section>
    </div>
    <div className="login-footer">Acceso para personal autorizado</div>
  </main>
}

const Dashboard = lazy(() => import('./features/dashboard/Dashboard'))

function ProtectedDashboard() {
  const { data: session, isPending, error, refetch } = authClient.useSession()

  useEffect(() => {
    if (!isPending && !error && !session) window.location.replace('/login')
  }, [isPending, error, session])

  if (isPending) return <main className="session-state" role="status">Comprobando sesión…</main>
  if (error) return <main className="session-state"><p>No se pudo comprobar la sesión.</p><button type="button" onClick={() => refetch()}>Reintentar</button></main>
  if (!session) return <main className="session-state" role="status">Redirigiendo al inicio de sesión…</main>
  return <Suspense fallback={<main className="session-state" role="status">Cargando el panel…</main>}><Dashboard user={session.user}/></Suspense>
}

createRoot(document.getElementById('root')!).render(<LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user">{location.pathname === '/dashboard' ? <ProtectedDashboard/> : location.pathname === '/login' ? <LoginPage/> : location.pathname === '/recuperar' ? <PasswordRecovery reset={false}/> : location.pathname === '/restablecer' ? <PasswordRecovery reset/> : <MenuPage/>}</MotionConfig></LazyMotion>)
