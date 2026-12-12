import { useEffect, useRef, useState } from 'react'
import cone from '../assets/hero-scene/waffle-cone-melting.webp'
import chocolateScoop from '../assets/hero-scene/chocolate-scoop.webp'
import strawberryScoop from '../assets/hero-scene/ice-cream-scoop.webp'
import './ice-cream-scene.css'

const layers = [
  [cone, 'hero-cone'], [chocolateScoop, 'hero-chocolate-scoop'],
  [strawberryScoop, 'hero-scoop'],
] as const

export default function IceCreamScene() {
  const root = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const element = root.current
    if (!element || loaded !== layers.length || failed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let disposed = false
    let cleanup = () => {}
    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (disposed) return
      gsap.registerPlugin(ScrollTrigger)
      const context = gsap.context(() => {
        const entrance = gsap.timeline({ defaults: { ease: 'power3.out' } })
        entrance.from('.hero-cone', { y: 45, rotation: -7, scale: .9, opacity: 0, duration: 1 })
          .from('.hero-chocolate-scoop', { y: 28, rotation: -4, scale: .92, opacity: 0, duration: .9 }, '-=.8')
          .from('.hero-scoop', { y: 28, rotation: 5, scale: .91, opacity: 0, duration: .9 }, '-=.7')
        const scroll = gsap.to('.ice-scene-art', {
          y: () => element.clientHeight * (window.matchMedia('(max-width: 600px)').matches ? .38 : .45),
          rotation: -4,
          scale: .97,
          transformOrigin: '50% 70%',
          ease: 'none',
          scrollTrigger: {
            trigger: element.closest('.menu-heading'),
            start: () => window.matchMedia('(max-width: 600px)').matches ? 'top top' : 'top 80px',
            end: () => window.matchMedia('(max-width: 600px)').matches ? '+=600' : '+=500',
            scrub: true,
            invalidateOnRefresh: true,
          },
        })
        const float = gsap.fromTo('.ice-scene-float',
          { x: -4, y: 0, rotation: -1.5 },
          { x: 4, y: -12, rotation: 1.5, duration: 4, repeat: -1, yoyo: true, ease: 'sine.inOut' },
        )
        const visibility = () => {
          const bounds = element.getBoundingClientRect()
          const visible = !document.hidden && bounds.bottom > 0 && bounds.top < window.innerHeight
          element.classList.toggle('ice-scene-visible', visible)
          if (visible) { entrance.resume(); float.resume() } else { entrance.pause(); float.pause() }
        }
        const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(visibility)
        observer?.observe(element); document.addEventListener('visibilitychange', visibility)
        visibility()
        cleanup = () => { observer?.disconnect(); document.removeEventListener('visibilitychange', visibility); element.classList.remove('ice-scene-visible'); scroll.kill() }
      }, element)
      const dispose = cleanup
      cleanup = () => { dispose(); context.revert() }
    }).catch(() => {})
    return () => { disposed = true; cleanup() }
  }, [loaded, failed])
  if (failed) return null
  return <div className={`ice-scene${loaded === layers.length ? ' ice-scene-ready' : ''}`} ref={root} aria-hidden="true"><div className="ice-scene-words"><span>Café</span><span>Helados</span><span>Cócteles</span></div><div className="ice-scene-art"><div className="ice-scene-float"><div className="ice-scene-scale">{layers.map(([src, className]) => <img key={src} className={className} src={src} alt="" decoding="async" onLoad={() => setLoaded(value => value + 1)} onError={() => setFailed(true)} />)}</div></div></div></div>
}
