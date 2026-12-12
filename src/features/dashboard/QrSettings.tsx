import { memo, useEffect, useState } from 'react'
import { create } from 'qrcode'
import { BookOpen, Download, FileText, QrCode, Save, Wifi } from 'lucide-react'
import { menuApi } from '@/lib/menu-api'
import type { QrSettings as Values } from '@/lib/menu-api'

// Iconos basados en Lucide (ISC), incrustados para que el SVG descargado sea autónomo.
function qrIcon(paths: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="8" fill="#2046d2" stroke="white" stroke-width="1.5"/><g transform="translate(4 4)" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
const qrIcons = {
  menu: qrIcon('<path d="M8 3v2M12 3v2"/><path d="M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="white" stroke="none"/><path d="M17 9h2a3 3 0 0 1 0 6h-2M3 21h16"/>'),
  wifi: qrIcon('<path d="M2 8.82a15 15 0 0 1 20 0M5 12.859a10 10 0 0 1 14 0M8.5 16.429a5 5 0 0 1 7 0" stroke-width="3"/><circle cx="12" cy="20" r="1.7" fill="white" stroke="none"/>'),
}
const StyledQr = memo(function StyledQr({ id, value, icon, label }: { id: string; value: string; icon: string; label: string }) {
  const { modules } = create(value, { errorCorrectionLevel: 'H' })
  const size = modules.size
  const margin = 4
  // Tamaño visual constante aunque cada QR tenga distinta cantidad de módulos.
  const logoSize = (size + margin * 2) * 32 / 208
  const logoStart = (size - logoSize) / 2
  const logoBorder = (size + margin * 2) * 1 / 208
  const clearanceRadius = logoSize / 4 + logoBorder
  const clearanceCore = logoSize / 4
  const eyes = [[0, 0], [size - 7, 0], [0, size - 7]]
  const cells = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!modules.get(y, x) || eyes.some(([ex, ey]) => x >= ex && x < ex + 7 && y >= ey && y < ey + 7)) continue
      // Distancia del módulo completo al rectángulo redondeado central.
      const dx = Math.max(Math.abs(x + .5 - size / 2) - .5 - clearanceCore, 0)
      const dy = Math.max(Math.abs(y + .5 - size / 2) - .5 - clearanceCore, 0)
      if (dx * dx + dy * dy <= clearanceRadius * clearanceRadius) continue
      cells.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} rx={.22}/>)
    }
  }
  return <svg id={id} className="qr-code" viewBox="0 0 224 224" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={label}>
    <rect width="224" height="224" rx="16" fill="white"/>
    <svg x={8} y={8} width={208} height={208} viewBox={`0 0 ${size + margin * 2} ${size + margin * 2}`} aria-hidden="true">
      <g transform={`translate(${margin} ${margin})`} fill="#17191f">
        {cells}
        {eyes.map(([x, y]) => <g key={`${x}-${y}`}><rect x={x} y={y} width={7} height={7} rx={1.5}/><rect x={x + 1} y={y + 1} width={5} height={5} rx={.9} fill="white"/><rect x={x + 2} y={y + 2} width={3} height={3} rx={.6}/></g>)}
        <image href={icon} x={logoStart} y={logoStart} width={logoSize} height={logoSize}/>
      </g>
    </svg>
  </svg>
})

function escapeWifi(value: string) { return value.replace(/[\\;,:\"]/g, '\\$&') }
function downloadQr(id: string, filename: string) {
  const svg = document.getElementById(id)
  if (!svg) return
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const empty: Values = { menuUrl: '', ssid: '', security: 'WPA', password: '' }
function normalized(values: Values): Values { return { ...values, password: values.security === 'nopass' ? '' : values.password } }
function wifiPayload(values: Values) {
  return values.ssid.trim() && (values.security === 'nopass' || values.password) ? `WIFI:T:${values.security};S:${escapeWifi(values.ssid)};${values.security === 'nopass' ? '' : `P:${escapeWifi(values.password)};`};` : ''
}
export default function QrSettings() {
  const [values, setValues] = useState<Values>(empty)
  const [savedValues, setSavedValues] = useState<Values>(empty)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [generatedWifi, setGeneratedWifi] = useState('')
  const [pdfError, setPdfError] = useState('')
  const [creatingPdf, setCreatingPdf] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(''); setLoaded(false)
    menuApi.qr(controller.signal).then(result => { setValues(result); setSavedValues(normalized(result)); setGeneratedWifi(wifiPayload(result)); setLoaded(true) }).catch(() => { if (!controller.signal.aborted) setError('No se pudo cargar la configuración.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry])
  function change(next: Partial<Values>) { setValues(current => ({ ...current, ...next })); setGeneratedWifi(''); setMessage('') }
  const current = normalized(values)
  const changed = current.menuUrl !== savedValues.menuUrl || current.ssid !== savedValues.ssid || current.security !== savedValues.security || current.password !== savedValues.password
  async function save() {
    if (saving || !changed) return
    setSaving(true); setError(''); setMessage('')
    try { await menuApi.saveQr(current); setValues(current); setSavedValues(current); setMessage('Configuración guardada.') }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.') }
    finally { setSaving(false) }
  }
  const menuUrl = new URL('/', window.location.href).href
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  const wifiValue = wifiPayload(values)
  async function createPdf(type: 'menu' | 'wifi') {
    if (creatingPdf) return
    setPdfError(''); setCreatingPdf(true)
    try {
      const svg = document.getElementById(type === 'menu' ? 'menu-qr' : 'wifi-qr')
      if (!svg) throw new Error('No se encontró el código QR.')
      const qrSnapshot = new XMLSerializer().serializeToString(svg)
      const { downloadQrPdf } = await import('./qr-pdf')
      await downloadQrPdf(qrSnapshot, type === 'menu' ? { type, url: menuUrl } : { type, ssid: values.ssid, password: values.password, open: values.security === 'nopass' })
    } catch { setPdfError('No se pudo generar el PDF. Intentá nuevamente.') }
    finally { setCreatingPdf(false) }
  }
  return <><div className="admin-page-heading"><div><h1>Códigos QR</h1><p>Creá códigos para compartir la carta y la conexión Wi-Fi.</p></div>{loaded && <button className="admin-primary" disabled={saving || !changed} onClick={() => { void save() }}><Save size={16} aria-hidden="true"/> {saving ? 'Guardando…' : 'Guardar configuración'}</button>}</div>
    {loading ? <p role="status">Cargando configuración…</p> : <>{error && <div className="form-message" role="alert">{error} <button className="admin-secondary" onClick={() => setRetry(value => value + 1)}>Volver a cargar</button></div>}{pdfError && <p className="form-message" role="alert">{pdfError}</p>}{message && <p className="settings-message" role="status">{message}</p>}
    {loaded && <div className="qr-grid">
      <section className="qr-panel" aria-labelledby="menu-qr-title">
        <h2 id="menu-qr-title" className="admin-heading-icon"><BookOpen size={18} aria-hidden="true"/> QR de la carta</h2>
        <p>Compartí la carta digital con tus clientes.</p>
        <label htmlFor="menu-url">Dirección de la carta</label>
        <input id="menu-url" type="url" value={menuUrl} readOnly/>
        {isLocal && <p>Esta dirección local solo funciona en este dispositivo. Cuando publiques la carta, descargá un QR nuevo desde el dominio definitivo.</p>}
        <div className="qr-preview">
          <StyledQr id="menu-qr" value={menuUrl} icon={qrIcons.menu} label="QR de la carta"/>
          <div className="qr-preview-copy"><strong>Listo para compartir</strong><p>El código se genera con la dirección actual de la carta.</p><div className="qr-download-actions"><button className="admin-primary" disabled={creatingPdf} onClick={() => { void createPdf('menu') }}><FileText size={16} aria-hidden="true"/> Descargar PDF</button><button className="admin-secondary" onClick={() => downloadQr('menu-qr', 'qr-carta.svg')}><Download size={16} aria-hidden="true"/> Descargar QR</button></div></div>
        </div>
      </section>
      <section className="qr-panel" aria-labelledby="wifi-qr-title">
        <h2 id="wifi-qr-title" className="admin-heading-icon"><Wifi size={18} aria-hidden="true"/> QR de Wi-Fi</h2>
        <p>Ingresá los datos de la red para crear un código de conexión.</p>
        <label htmlFor="wifi-ssid">Nombre de la red</label>
        <input id="wifi-ssid" value={values.ssid} maxLength={32} disabled={saving} onChange={e => change({ ssid: e.target.value })}/>
        <label htmlFor="wifi-security">Seguridad</label>
        <select id="wifi-security" value={values.security} disabled={saving} onChange={e => change({ security: e.target.value as Values['security'] })}><option value="WPA">WPA/WPA2/WPA3</option><option value="WEP">WEP</option><option value="nopass">Red abierta</option></select>
        {values.security !== 'nopass' && <><label htmlFor="wifi-password">Contraseña de la red</label><input id="wifi-password" type="password" value={values.password} maxLength={63} disabled={saving} onChange={e => change({ password: e.target.value })} autoComplete="off"/></>}
        <div className="qr-generate"><button type="button" className="admin-primary" disabled={!wifiValue} onClick={() => setGeneratedWifi(wifiValue)}><QrCode size={16} aria-hidden="true"/> Generar QR</button><p>Guardá la configuración para conservar los datos de la red.</p></div>
        {generatedWifi ? <div className="qr-preview"><StyledQr id="wifi-qr" value={generatedWifi} icon={qrIcons.wifi} label="QR de Wi-Fi"/><div className="qr-preview-copy"><strong>Listo para compartir</strong><p>El PDF muestra el nombre y la contraseña de la red.</p><div className="qr-download-actions"><button className="admin-primary" disabled={creatingPdf} onClick={() => { void createPdf('wifi') }}><FileText size={16} aria-hidden="true"/> Descargar PDF</button><button className="admin-secondary" onClick={() => downloadQr('wifi-qr', 'qr-wifi.svg')}><Download size={16} aria-hidden="true"/> Descargar QR</button></div></div></div> : <div className="qr-placeholder">Generá el QR para poder descargarlo.</div>}
      </section>
    </div>}</>}
  </>
}
