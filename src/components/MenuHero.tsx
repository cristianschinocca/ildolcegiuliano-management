import { lazy, Suspense } from 'react'

const IceCreamScene = lazy(() => import('./IceCreamScene'))

export default function MenuHero() {
  return <div className="menu-heading">
    <div className="menu-heading-inner">
      <div className="menu-heading-copy"><div className="hero-copy-content"><h1><span className="hero-title-main">Sabor</span><span className="hero-title-secondary">para disfrutar.</span></h1></div></div>
      <figure className="menu-heading-photo"><Suspense fallback={null}><IceCreamScene/></Suspense></figure>
    </div>
    <svg className="hero-wave" viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true"><path className="hero-wave-wide" d="M0 118C48 99 74 39 100 51C140 69 120 150 165 145C206 141 218 45 276 45C324 45 326 120 393 118C442 116 447 12 522 12C584 12 596 104 657 102C713 100 729 35 780 35C831 35 852 101 907 100C962 99 967 14 1034 14C1093 14 1101 99 1162 99C1180 99 1191 91 1200 82V160H0Z"/><path className="hero-wave-mobile" d="M0 118C48 99 74 39 100 51C140 69 120 150 165 145C206 141 218 45 276 45C324 45 326 120 393 118C470 118 510 12 600 12C680 12 700 102 750 102C800 102 825 35 865 35C915 35 930 100 960 100C1000 100 1010 14 1050 14C1100 14 1110 99 1162 99C1180 99 1191 91 1200 82V160H0Z"/></svg>
  </div>
}
