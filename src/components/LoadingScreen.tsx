type LoadingScreenProps = {
  message?: string
  dashboard?: boolean
}

export default function LoadingScreen({ message = 'Preparando el acceso…', dashboard = false }: LoadingScreenProps) {
  let dark = false
  try { dark = dashboard && localStorage.getItem('dashboard-theme') === 'dark' } catch { /* Se usa el tema claro si el almacenamiento no está disponible. */ }

  return <main className={`loading-screen${dark ? ' loading-screen-dark' : ''}`}>
    <div className="loading-content" role="status" aria-live="polite">
      <div className="loading-mark"><img src="/favicon.png" alt="" width="38" height="38"/></div>
      <span className="loading-brand">Il Dolce Giuliano</span>
      <div className="loading-progress" aria-hidden="true"><span/></div>
      <p>{message}</p>
    </div>
  </main>
}
