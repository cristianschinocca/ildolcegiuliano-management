import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, ChevronRight, ExternalLink, MapPin, MapPinned, Menu, MessageCircle, Star, UserRound, X } from 'lucide-react'
import { LazyMotion, MotionConfig, domAnimation, useReducedMotion } from 'motion/react'
import * as m from 'motion/react-m'
import { formatPrice, menuApi, thumbnailUrl } from './lib/menu-api'
import type { MenuCategory, MenuProduct } from './lib/menu-api'
import { Button } from './components/ui/button'
import MenuHero from './components/MenuHero'
import MenuBrand from './components/MenuBrand'
import LoadingScreen from './components/LoadingScreen'
import instagramIcon from './assets/icons/instagram.svg'
import whatsappIcon from './assets/icons/whatsapp.svg'
import './style.css'
import './menu.css'

const ProductPhotoDialog = lazy(() => import('./components/ProductPhotoDialog'))

const AuthPages = lazy(() => import('./features/auth/AuthPages'))

function ContactMap() {
  const [showMap, setShowMap] = useState(false)
  return <div className="contact-map">{showMap ? <iframe title="Ubicación de Il Dolce Giuliano en Tuyutí 1393, Tapiales" src="https://maps.google.com/maps?q=Il%20Dolce%20Giuliano%2C%20Tuyut%C3%AD%201393%2C%20Tapiales%2C%20Buenos%20Aires%2C%20Argentina&output=embed" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /> : <button className="contact-map-load" type="button" onClick={() => setShowMap(true)}><MapPinned size={28} aria-hidden="true"/><span>Ver ubicación en el mapa</span><span>Tuyutí 1393, Tapiales</span></button>}</div>
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const navigation = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    navigation.current?.querySelector<HTMLButtonElement>('.menu-header-close')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
      if (event.key !== 'Tab') return
      const controls = navigation.current?.querySelectorAll<HTMLElement>('button, a')
      if (!controls?.length) return
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    const media = window.matchMedia('(min-width: 901px)')
    const onResize = () => { if (media.matches) setMenuOpen(false) }
    document.addEventListener('keydown', onKeyDown)
    media.addEventListener('change', onResize)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      media.removeEventListener('change', onResize)
      if (!media.matches) opener.current?.focus({ preventScroll: true })
    }
  }, [menuOpen])

  return <header className="site-header"><div className="header-inner"><MenuBrand/><button ref={opener} className="menu-header-toggle" type="button" aria-label="Abrir menú" aria-expanded={menuOpen} aria-controls="menu-navegacion" onClick={() => setMenuOpen(true)}><Menu size={25} aria-hidden="true"/></button><nav ref={navigation} id="menu-navegacion" className={`menu-header-nav${menuOpen ? ' is-open' : ''}`} aria-label="Navegación principal"><button className="menu-header-close" type="button" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)}><X size={25} aria-hidden="true"/></button><a href="#menu-lista" onClick={() => setMenuOpen(false)}>Ver carta</a><a href="https://www.google.com/maps/search/?api=1&amp;query=Il%20Dolce%20Giuliano%20Tuyut%C3%AD%201393%2C%20B1770AWI%20Tapiales%2C%20Provincia%20de%20Buenos%20Aires%2C%20Argentina" target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>Cómo llegar</a><a href="#contacto" onClick={() => setMenuOpen(false)}>Contacto</a></nav></div></header>
}

function MenuFooter() {
  return <footer className="site-footer">
    <svg className="footer-wave" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true"><path d="M0 31C240 0 430 69 720 39S1200 0 1440 30V80H0Z"/><path d="M0 45C240 13 430 81 720 52S1200 12 1440 44V80H0Z"/></svg>
    <div className="site-footer-inner">
      <div className="site-footer-brand"><MenuBrand/><p>¿Antojo? Hacé tu pedido.</p></div>
      <nav className="footer-nav" aria-label="Redes sociales"><a href="https://www.instagram.com/ildolcegiuliano/" target="_blank" rel="noopener noreferrer" aria-label="Instagram de Il Dolce Giuliano"><img src={instagramIcon} alt="" width="21" height="21"/></a><a href="https://wa.me/5491168145011" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp de Il Dolce Giuliano"><img src={whatsappIcon} alt="" width="21" height="21"/></a></nav>
      <a className="footer-access directions-border-button" href="/login"><span className="directions-border-content"><UserRound size={17} aria-hidden="true"/><span>Acceso para el personal</span></span><ArrowRight className="footer-access-arrow" size={16} aria-hidden="true"/><span className="directions-border-shine" aria-hidden="true"/><span className="directions-border-edge directions-border-top-left" aria-hidden="true"/><span className="directions-border-edge directions-border-top-right" aria-hidden="true"/><span className="directions-border-edge directions-border-bottom-left" aria-hidden="true"/><span className="directions-border-edge directions-border-bottom-right" aria-hidden="true"/></a>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} Il Dolce Giuliano</span><span>Sistema diseñado por <a href="https://www.instagram.com/cristian.schx/" target="_blank" rel="noopener noreferrer">cristian.schx</a></span></div>
    </div>
  </footer>
}
function MenuPage() {
  const reducedMotion = useReducedMotion()
  const [photo, setPhoto] = useState<MenuProduct | null>(null)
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
      productCache.current.set(selectedId, { products: result, expiresAt: Date.now() + 30_000 })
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

  return <><Header/><main><section className="menu-section" id="carta"><MenuHero/><div id="menu-lista" className="menu-list-anchor"/>{categoryStatus === 'loading' && <p className="menu-feedback" role="status">Cargando la carta…</p>}{categoryStatus === 'error' && <div className="menu-feedback" role="alert">No se pudo cargar la carta. <button type="button" onClick={() => setCategoriesRetry(value => value + 1)}>Reintentar</button></div>}{categoryStatus === 'ready' && categories.length === 0 && <p className="menu-feedback">La carta todavía no tiene categorías.</p>}{selectedCategory && <><div className="category-scroll-wrap"><div className="category-nav" ref={categoryNav} onScroll={updateCategoryHint} role="group" aria-label="Categorías de la carta">{categories.map(category => <Button key={category.id} asChild variant="ghost"><m.button type="button" aria-pressed={category.id === selectedId} aria-label={category.favorite ? `${category.name}, destacada` : category.name} title={category.favorite ? 'Categoría destacada' : undefined} onClick={() => setSelectedId(category.id)} whileHover={reducedMotion ? undefined : { y: -2 }} whileTap={reducedMotion ? undefined : { scale: 0.95 }} transition={{ type: "spring", stiffness: 450, damping: 28 }}>{category.name}{category.favorite && <Star className="category-featured" size={13} fill="currentColor" aria-hidden="true"/>}</m.button></Button>)}</div>{hasMoreCategories && <span className="category-scroll-hint"><button type="button" aria-label="Ver más categorías" onClick={() => categoryNav.current?.scrollBy({ left: categoryNav.current.clientWidth * 0.75, behavior: reducedMotion ? 'auto' : 'smooth' })}><ChevronRight size={16} aria-hidden="true"/></button></span>}</div><div className="menu-content" aria-live="polite"><m.section className="category" key={selectedCategory.id} initial={reducedMotion ? false : { opacity: 0.7, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}><div className="category-title"><h2>{selectedCategory.name}</h2></div>{productStatus === 'loading' || loadedCategoryId !== selectedId ? <div className="menu-category-loading" role="status"><span className="menu-category-spinner" aria-hidden="true"/><span>Cargando productos…</span></div> : productStatus === 'error' ? <div className="menu-feedback" role="alert">No se pudieron cargar los productos. <button type="button" onClick={() => setProductsRetry(value => value + 1)}>Reintentar</button></div> : products.length ? <div className="items-grid">{products.map(item => <article className="menu-item" key={item.id}>{item.image && <button className="item-photo" type="button" aria-label={`Ampliar foto de ${item.name}`} onClick={() => setPhoto(item)}><img className="item-image" src={thumbnailUrl(item.image)} alt="" loading="lazy" decoding="async" width="110" height="110" onLoad={event => { event.currentTarget.parentElement!.hidden = false }} onError={event => { event.currentTarget.parentElement!.hidden = true }}/></button>}<div className="item-copy"><h3>{item.name}{item.favorite && <Star className="product-featured" size={14} fill="currentColor" aria-label="Producto destacado"/>}</h3><p title={item.description || undefined}>{item.description}</p>{item.note && <span className="item-note">{item.note}</span>}<span className="price">{formatPrice(item.priceCents)}{item.pricePerUnit && ' / unidad'}{item.dozenPriceCents != null && <span className="price-dozen">{formatPrice(item.dozenPriceCents)} / docena</span>}</span></div></article>)}</div> : <p>Pronto encontrarás opciones en esta sección.</p>}</m.section></div></>}<section className="contact" id="contacto" aria-labelledby="contact-heading"><div className="contact-info"><h2 id="contact-heading"><MapPinned size={24} aria-hidden="true"/> Encontranos</h2><p>Te esperamos en Il Dolce Giuliano.</p><div className="contact-details"><div className="contact-detail"><MapPin size={20} aria-hidden="true"/><div><span>Dirección</span><p>Tuyutí 1393, Tapiales, Buenos Aires</p><a href="https://www.google.com/maps/search/?api=1&amp;query=Il%20Dolce%20Giuliano%20Tuyut%C3%AD%201393%2C%20B1770AWI%20Tapiales%2C%20Provincia%20de%20Buenos%20Aires%2C%20Argentina" target="_blank" rel="noopener noreferrer">Cómo llegar <ExternalLink size={15} aria-hidden="true"/></a></div></div><div className="contact-detail"><MessageCircle size={20} aria-hidden="true"/><div><span>WhatsApp</span><a className="contact-phone" href="https://wa.me/5491168145011" target="_blank" rel="noopener noreferrer">11 6814-5011</a></div></div></div></div><ContactMap/></section></section></main><MenuFooter/>{photo && <Suspense fallback={null}><ProductPhotoDialog product={photo} onClose={() => setPhoto(null)}/></Suspense>}</>
}

createRoot(document.getElementById('root')!).render(<LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user">{['/dashboard', '/login', '/recuperar', '/restablecer'].includes(location.pathname) ? <Suspense fallback={<LoadingScreen dashboard={location.pathname === '/dashboard'} message={location.pathname === '/dashboard' ? 'Preparando el panel…' : 'Preparando el acceso…'}/>}><AuthPages/></Suspense> : <MenuPage/>}</MotionConfig></LazyMotion>)
