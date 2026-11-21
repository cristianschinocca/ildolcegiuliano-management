import { lazy, Suspense, useState } from 'react'
import type { FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, ExternalLink, Eye, EyeOff, KeyRound, LockKeyhole, Mail, MapPin, MapPinned, MessageCircle, UserRound, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { LazyMotion, MotionConfig, domAnimation, useReducedMotion } from 'motion/react'
import * as m from 'motion/react-m'
import { categories } from './menu'
import { Button } from './components/ui/button'
import localIlustrativo from './assets/local-ilustrativo.webp'
import './style.css'

function Brand() {
  return <a href="/" className="brand" aria-label="Il Dolce Giuliano, ir al inicio"><span>IL DOLCE</span><strong>GIULIANO</strong></a>
}
function Header() {
  return <header className="site-header"><div className="header-inner"><Brand/><a className="staff-link" href="#contacto"><MapPin size={17} aria-hidden="true"/> Cómo llegar</a></div></header>
}
function MenuPage() {
  const reducedMotion = useReducedMotion()
  const [selectedId, setSelectedId] = useState(() => categories.find(category => `#${category.id}` === location.hash)?.id ?? categories[0].id)
  const selectedCategory = categories.find(category => category.id === selectedId)!

  return <><Header/><main><section className="menu-section" id="carta"><m.div className="menu-heading" initial={reducedMotion ? false : { opacity: 0.82, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}><div className="menu-heading-copy"><h1>¿Qué vas a disfrutar hoy?</h1><p>Helados, café, cócteles y algo rico para acompañar.</p></div><figure className="menu-heading-photo"><img src={localIlustrativo} alt="" width="1200" height="600" fetchPriority="high"/></figure></m.div><div className="category-nav" role="group" aria-label="Categorías de la carta">{categories.map(category => <m.button type="button" aria-pressed={category.id === selectedId} onClick={() => setSelectedId(category.id)} key={category.id} whileHover={reducedMotion ? undefined : { scale: 1.04 }} whileTap={reducedMotion ? undefined : { scale: 0.95 }} transition={{ type: "spring", stiffness: 450, damping: 28 }}>{category.name}</m.button>)}</div><div className="menu-content" aria-live="polite"><m.section className="category" key={selectedCategory.id} initial={reducedMotion ? false : { opacity: 0.7, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}><div className="category-title"><h2>{selectedCategory.name}</h2></div>{selectedCategory.items.length ? <div className="items-grid">{selectedCategory.items.map((item, index) => <m.article className="menu-item" key={item.name} initial={reducedMotion ? false : { opacity: 0.7, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.38, delay: reducedMotion ? 0 : Math.min(index * 0.04, 0.12), ease: [0.16, 1, 0.3, 1] }}>{item.image && <Dialog.Root><Dialog.Trigger asChild><button className="item-photo" type="button" aria-label={`Ampliar foto de ${item.name}`}><img className="item-image" src={item.image} alt="" loading="lazy" width="110" height="110" onError={event => { event.currentTarget.parentElement!.hidden = true }}/></button></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="photo-overlay"/><Dialog.Content className="photo-dialog"><div className="photo-dialog-header"><Dialog.Title className="photo-dialog-title">{item.name}</Dialog.Title><Dialog.Close className="photo-close" aria-label="Cerrar foto"><X size={20} aria-hidden="true"/></Dialog.Close></div><div className="photo-image-stage"><img className="photo-full" src={item.image} alt={`Foto de ${item.name}`}/></div><div className="photo-dialog-details"><Dialog.Description className="photo-description">{item.description}</Dialog.Description><span className="photo-price">{item.price}</span></div></Dialog.Content></Dialog.Portal></Dialog.Root>}<div className="item-copy"><h3>{item.name}</h3><p>{item.description}</p>{item.note && <span className="item-note">{item.note}</span>}<span className="price">{item.price}</span></div></m.article>)}</div> : <p>Pronto encontrarás opciones en esta sección.</p>}</m.section></div><div className="menu-divider" aria-hidden="true"><span/></div><section className="contact" id="contacto" aria-labelledby="contact-heading"><div className="contact-info"><h2 id="contact-heading"><MapPinned size={24} aria-hidden="true"/> Encontranos</h2><p>Te esperamos en Il Dolce Giuliano.</p><div className="contact-details"><div className="contact-detail"><MapPin size={20} aria-hidden="true"/><div><span>Dirección</span><p>Tuyutí 1393, Tapiales, Buenos Aires</p><a href="https://www.google.com/maps/search/?api=1&amp;query=Il%20Dolce%20Giuliano%20Tuyut%C3%AD%201393%2C%20B1770AWI%20Tapiales%2C%20Provincia%20de%20Buenos%20Aires%2C%20Argentina" target="_blank" rel="noopener noreferrer">Cómo llegar <ExternalLink size={15} aria-hidden="true"/></a></div></div><div className="contact-detail"><MessageCircle size={20} aria-hidden="true"/><div><span>WhatsApp</span><a className="contact-phone" href="https://wa.me/5491168145011" target="_blank" rel="noopener noreferrer">11 6814-5011</a></div></div></div></div><iframe className="contact-map" title="Ubicación de Il Dolce Giuliano en Tuyutí 1393, Tapiales" src="https://maps.google.com/maps?q=Il%20Dolce%20Giuliano%2C%20Tuyut%C3%AD%201393%2C%20Tapiales%2C%20Buenos%20Aires%2C%20Argentina&amp;output=embed" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></section></section></main><footer><Brand/><p>Una pausa para disfrutar.</p><a href="/login"><UserRound size={17} aria-hidden="true"/> Acceso para el personal</a></footer></>
}
function LoginPage() {
  const reducedMotion = useReducedMotion()
  const [visible, setVisible] = useState(false)
  const [message, setMessage] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('El acceso todavía no está disponible. Consultá con el administrador del establecimiento.')
  }

  return <main className="login-page">
    <header className="login-top"><Brand/><a href="/" className="back-link"><ArrowLeft size={17} aria-hidden="true"/> Volver a la carta</a></header>
    <div className="login-layout">
      <m.section className="login-panel" aria-labelledby="login-title" initial={reducedMotion ? false : { opacity: 0.85, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
        <div className="login-form-wrap">
          <div className="login-card-heading"><span className="login-icon" aria-hidden="true"><LockKeyhole size={21}/></span><div><p>IL DOLCE GIULIANO</p><span>Sistema de gestión</span></div></div>
          <h1 id="login-title">Iniciar sesión</h1>
          <p className="login-subtitle">Ingresá con tu cuenta de personal para continuar.</p>
          <form onSubmit={submit}>
            <label htmlFor="email"><Mail size={16} aria-hidden="true"/> Correo electrónico</label>
            <input id="email" name="email" type="email" autoComplete="username" placeholder="nombre@ejemplo.com" required/>
            <label htmlFor="password"><KeyRound size={16} aria-hidden="true"/> Contraseña</label>
            <div className="password-field"><input id="password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" placeholder="Ingresá tu contraseña" required/><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible}>{visible ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div>
            {message && <p className="form-message" role="alert">{message}</p>}
            <Button className="submit-button" type="submit">Ingresar al sistema <ArrowRight size={17} aria-hidden="true"/></Button>
          </form>
          <p className="login-help">¿Necesitás ayuda para ingresar?<br/><span>Contactá al administrador del establecimiento.</span></p>
        </div>
      </m.section>
    </div>
    <div className="login-footer">Acceso para personal autorizado</div>
  </main>
}

const Dashboard = import.meta.env.DEV ? lazy(() => import('./Dashboard')) : null

createRoot(document.getElementById('root')!).render(<LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user">{location.pathname === '/dashboard' && Dashboard ? <Suspense fallback={<p>Cargando vista previa…</p>}><Dashboard/></Suspense> : location.pathname === '/login' ? <LoginPage/> : <MenuPage/>}</MotionConfig></LazyMotion>)
