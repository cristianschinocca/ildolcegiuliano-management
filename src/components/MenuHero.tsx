import { useEffect, useRef, useState } from 'react'
import local from '../assets/local-ilustrativo.webp'
import localMobile from '../assets/local-ilustrativo-mobile.webp'
import beer from '../assets/cerveza.webp'
import beerMobile from '../assets/cerveza-mobile.webp'

const slides = [
  { title: '¿Qué vas a disfrutar hoy?', text: 'Helados, café, cócteles y algo rico para acompañar.', image: local, mobile: localMobile },
  { title: 'Aquí, cervezas más frías que el corazón de tu ex.', text: 'Una buena excusa para juntarse.', image: beer, mobile: beerMobile },
]

export default function MenuHero() {
  const [index, setIndex] = useState(0)
  const [interacting, setInteracting] = useState(false)
  const [visible, setVisible] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)
  const hero = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update(); media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    const element = hero.current
    if (!element || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (interacting || reducedMotion || !visible) return
    const timer = window.setInterval(() => { if (!document.hidden) setIndex(current => (current + 1) % slides.length) }, 5000)
    return () => window.clearInterval(timer)
  }, [interacting, reducedMotion, visible])
  const slide = slides[index]
  return <div ref={hero} className="menu-heading" onMouseEnter={() => setInteracting(true)} onMouseLeave={() => setInteracting(false)} onFocusCapture={() => setInteracting(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false) }}>
    <div className="menu-heading-copy"><div className="hero-copy-stack">{slides.map((item, i) => <div key={item.title} className={`hero-copy-content${i !== index ? ' hero-copy-inactive' : ''}`} aria-hidden={i !== index}><h1>{item.title}</h1><p>{item.text}</p></div>)}</div><div className="hero-controls" aria-label="Presentación">
      {slides.map((item, i) => <button key={item.title} type="button" className="hero-dot" aria-label={`Mostrar imagen ${i + 1}`} aria-pressed={index === i} onClick={() => setIndex(i)}/>) }
    </div></div>
    <figure className="menu-heading-photo"><img key={index} src={slide.image} srcSet={`${slide.mobile} 600w, ${slide.image} 1200w`} sizes="(max-width: 600px) 100vw, 50vw" decoding="async" alt="" width="1200" height="600" fetchPriority={index === 0 ? 'high' : 'auto'}/></figure>
  </div>
}
