import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { BookOpen, Download, QrCode, Save, Wifi } from 'lucide-react'
import { menuApi } from './lib/menu-api'
import type { QrSettings as Values } from './lib/menu-api'

// Iconos basados en Lucide (ISC), incrustados para que el SVG descargado sea autónomo.
function qrIcon(paths: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="8" fill="#155d89" stroke="white" stroke-width="1.5"/><g transform="translate(4 4)" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
const qrIcons = {
  menu: qrIcon('<path d="M8 2v2M13 2v2"/><path d="M5 8h13v8a5 5 0 0 1-5 5h-3a5 5 0 0 1-5-5z" fill="white" stroke="none"/><path d="M18 9h1a3 3 0 0 1 0 6h-1"/>'),
  wifi: qrIcon('<path d="M2 8.82a15 15 0 0 1 20 0M5 12.859a10 10 0 0 1 14 0M8.5 16.429a5 5 0 0 1 7 0" stroke-width="3"/><circle cx="12" cy="20" r="1.7" fill="white" stroke="none"/>'),
}
function StyledQr({ id, value, icon, label }: { id: string; value: string; icon: string; label: string }) {
  return <svg id={id} className="qr-code" viewBox="0 0 224 224" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={label}>
    <rect x="1" y="1" width="222" height="222" rx="16" fill="white" stroke="#155d89" strokeWidth="2"/>
    <QRCodeSVG x={12} y={12} value={value} size={200} marginSize={4} level="H" imageSettings={{ src: icon, width: 34, height: 34, excavate: false }} aria-hidden="true"/>
  </svg>
}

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
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(''); setLoaded(false)
    menuApi.qr(controller.signal).then(result => { setValues(result); setSavedValues(normalized(result)); setLoaded(true) }).catch(() => { if (!controller.signal.aborted) setError('No se pudo cargar la configuración.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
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
  const wifiValue = values.ssid.trim() && (values.security === 'nopass' || values.password) ? `WIFI:T:${values.security};S:${escapeWifi(values.ssid)};${values.security === 'nopass' ? '' : `P:${escapeWifi(values.password)};`};` : ''
  return <><div className="admin-page-heading"><div><h1>Códigos QR</h1><p>Creá códigos para compartir la carta y la conexión Wi-Fi.</p></div>{loaded && <button className="admin-primary" disabled={saving || !changed} onClick={() => { void save() }}><Save size={16} aria-hidden="true"/> {saving ? 'Guardando…' : 'Guardar configuración'}</button>}</div>
    {loading ? <p role="status">Cargando configuración…</p> : <>{error && <div className="form-message" role="alert">{error} <button className="admin-secondary" onClick={() => setRetry(value => value + 1)}>Volver a cargar</button></div>}{message && <p className="settings-message" role="status">{message}</p>}
    {loaded && <div className="qr-grid">
      <section className="qr-panel" aria-labelledby="menu-qr-title">
        <h2 id="menu-qr-title" className="admin-heading-icon"><BookOpen size={18} aria-hidden="true"/> QR de la carta</h2>
        <p>Compartí la carta digital con tus clientes.</p>
        <label htmlFor="menu-url">Dirección de la carta</label>
        <input id="menu-url" type="url" value={menuUrl} readOnly/>
        {isLocal && <p>Esta dirección local solo funciona en este dispositivo. Cuando publiques la carta, descargá un QR nuevo desde el dominio definitivo.</p>}
        <div className="qr-preview">
          <StyledQr id="menu-qr" value={menuUrl} icon={qrIcons.menu} label="QR de la carta"/>
          <div className="qr-preview-copy"><strong>Listo para compartir</strong><p>El código se genera con la dirección actual de la carta.</p><button className="admin-secondary" onClick={() => downloadQr('menu-qr', 'qr-carta.svg')}><Download size={16} aria-hidden="true"/> Descargar QR</button></div>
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
        {generatedWifi ? <div className="qr-preview"><StyledQr id="wifi-qr" value={generatedWifi} icon={qrIcons.wifi} label="QR de Wi-Fi"/><div className="qr-preview-copy"><strong>Listo para compartir</strong><p>El código contiene la contraseña de la red.</p><button className="admin-secondary" onClick={() => downloadQr('wifi-qr', 'qr-wifi.svg')}><Download size={16} aria-hidden="true"/> Descargar QR</button></div></div> : <div className="qr-placeholder">Generá el QR para poder descargarlo.</div>}
      </section>
    </div>}</>}
  </>
}
