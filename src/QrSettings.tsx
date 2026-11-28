import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Download } from 'lucide-react'
import { menuApi } from './lib/menu-api'
import type { QrSettings as Values } from './lib/menu-api'

function escapeWifi(value: string) { return value.replace(/[\\;,:\"]/g, '\\$&') }
function downloadQr(id: string, filename: string) {
  const svg = document.getElementById(id)
  if (!svg) return
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const empty: Values = { menuUrl: '', ssid: '', security: 'WPA', password: '' }
export default function QrSettings() {
  const [values, setValues] = useState<Values>(empty)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(''); setLoaded(false)
    menuApi.qr(controller.signal).then(result => { setValues(result); setLoaded(true) }).catch(() => { if (!controller.signal.aborted) setError('No se pudo cargar la configuración.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry])
  function change(next: Partial<Values>) { setValues(current => ({ ...current, ...next })); setMessage('') }
  async function save() {
    if (saving) return
    setSaving(true); setError(''); setMessage('')
    try { await menuApi.saveQr(values); if (values.security === 'nopass') setValues(current => ({ ...current, password: '' })); setMessage('Configuración guardada.') }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.') }
    finally { setSaving(false) }
  }
  const menuUrl = new URL('/', window.location.href).href
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  const wifiValue = values.ssid.trim() && (values.security === 'nopass' || values.password) ? `WIFI:T:${values.security};S:${escapeWifi(values.ssid)};${values.security === 'nopass' ? '' : `P:${escapeWifi(values.password)};`};` : ''
  return <><div className="admin-page-heading"><div><h1>Códigos QR</h1><p>Creá códigos para compartir la carta y la conexión Wi-Fi.</p></div>{loaded && <button className="admin-primary" disabled={saving} onClick={() => { void save() }}>{saving ? 'Guardando…' : 'Guardar configuración'}</button>}</div>
    {loading ? <p role="status">Cargando configuración…</p> : <>{error && <div className="form-message" role="alert">{error} <button className="admin-secondary" onClick={() => setRetry(value => value + 1)}>Volver a cargar</button></div>}{message && <p className="settings-message" role="status">{message}</p>}
    {loaded && <div className="qr-grid"><section className="qr-panel"><h2>QR de la carta</h2><p>El código usa automáticamente la dirección actual de la carta.</p><label htmlFor="menu-url">Dirección de la carta</label><input id="menu-url" type="url" value={menuUrl} readOnly/>{isLocal && <p>Esta dirección local solo funciona en este dispositivo. Cuando publiques la carta, descargá un QR nuevo desde el dominio definitivo.</p>}<QRCodeSVG id="menu-qr" value={menuUrl} size={200} marginSize={4} title="QR de la carta"/><button className="admin-secondary" onClick={() => downloadQr('menu-qr','qr-carta.svg')}><Download size={16}/> Descargar QR</button></section>
    <section className="qr-panel"><h2>QR de Wi-Fi</h2><p>El código incluye la contraseña de la red.</p><label htmlFor="wifi-ssid">Nombre de la red</label><input id="wifi-ssid" value={values.ssid} maxLength={32} onChange={e => change({ ssid: e.target.value })}/><label htmlFor="wifi-security">Seguridad</label><select id="wifi-security" value={values.security} onChange={e => change({ security: e.target.value as Values['security'] })}><option value="WPA">WPA/WPA2/WPA3</option><option value="WEP">WEP</option><option value="nopass">Red abierta</option></select>{values.security !== 'nopass' && <><label htmlFor="wifi-password">Contraseña de la red</label><input id="wifi-password" type="password" value={values.password} maxLength={63} onChange={e => change({ password: e.target.value })} autoComplete="off"/></>}{wifiValue ? <><QRCodeSVG id="wifi-qr" value={wifiValue} size={200} marginSize={4} title="QR de Wi-Fi"/><button className="admin-secondary" onClick={() => downloadQr('wifi-qr','qr-wifi.svg')}><Download size={16}/> Descargar QR</button></> : <div className="qr-placeholder">Completá los datos para generar el QR.</div>}</section></div>}</>}
  </>
}
