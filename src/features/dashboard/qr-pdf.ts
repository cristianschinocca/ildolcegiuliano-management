import logoUrl from '@/assets/logo-menu.webp'
import displayFontUrl from '@/assets/fonts/archivo-black-latin.woff2'

type PdfContent = { type: 'menu'; url: string } | { type: 'wifi'; ssid: string; password: string; open: boolean }

async function imageFromUrl(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

async function qrImage(svg: string): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await imageFromUrl(url)
    const canvas = document.createElement('canvas')
    canvas.width = 1120; canvas.height = 1120
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No se pudo preparar el código QR.')
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally { URL.revokeObjectURL(url) }
}

// Canvas conserva caracteres internacionales en nombres y contraseñas de Wi-Fi.
function textImage(value: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 1600; canvas.height = 100
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar el texto.')
  let size = 50
  do { ctx.font = `600 ${size}px sans-serif`; if (ctx.measureText(value).width <= 1500) break; size -= 2 } while (size > 22)
  ctx.fillStyle = '#1b2741'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(value, 800, 50, 1500)
  return canvas
}

async function pdfHeading(type: PdfContent['type']): Promise<HTMLCanvasElement> {
  const font = new FontFace('Archivo PDF', `url(${displayFontUrl})`)
  await font.load()
  document.fonts.add(font)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1600; canvas.height = 230
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo preparar el título.')
    ctx.fillStyle = '#1b2741'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.font = '96px "Archivo PDF"'
    ctx.fillText(type === 'menu' ? '¡Elegí tu antojo!' : '¡Conectate!', 800, 70, 1500)
    ctx.fillStyle = '#536383'; ctx.font = '42px sans-serif'
    ctx.fillText(type === 'menu' ? 'Escaneá y descubrí todo lo que tenemos para vos.' : 'Escaneá el código y conectate a nuestra red Wi-Fi.', 800, 175, 1500)
    return canvas
  } finally { document.fonts.delete(font) }
}

// Trazos basados en íconos de Lucide (licencia ISC).
function footerIcons(type: PdfContent['type']): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 720; canvas.height = 120
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudieron preparar los íconos.')
  const icons = type === 'menu' ? [
    ['M10 2v2', 'M14 2v2', 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1', 'M6 2v2'],
    ['M12 17c5 0 8-2.69 8-6H4c0 3.31 3 6 8 6m-4 4h8m-4-3v3M5.14 11a3.5 3.5 0 1 1 6.71 0', 'M12.14 11a3.5 3.5 0 1 1 6.71 0', 'M15.5 6.5a3.5 3.5 0 1 0-7 0'],
    ['M8 22h8', 'M12 11v11', 'm19 3-7 8-7-8Z', 'M14 2l-3 4'],
  ] : [
    ['M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z', 'M12 18h.01'],
    ['M12 20h.01', 'M2 8.82a15 15 0 0 1 20 0', 'M5 12.859a10 10 0 0 1 14 0', 'M8.5 16.429a5 5 0 0 1 7 0'],
    ['M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20', 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', 'M2 12h20'],
  ]
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  icons.forEach((paths, index) => {
    const scale = 4
    ctx.save()
    if (type === 'wifi') {
      ctx.translate(180 + index * 180 - 12 * scale, 60 - 12 * scale)
    } else ctx.translate(154 + index * 180, 12)
    ctx.scale(scale, scale)
    paths.forEach(path => ctx.stroke(new Path2D(path)))
    ctx.restore()
  })
  return canvas
}

function cornerShading(edge: 'top' | 'bottom'): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 840; canvas.height = 260
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar el fondo.')
  ctx.scale(canvas.width, canvas.height)
  for (const x of [0, 1]) {
    const gradient = ctx.createRadialGradient(x, edge === 'top' ? 0 : 1, 0, x, edge === 'top' ? 0 : 1, .9)
    gradient.addColorStop(0, 'rgba(9, 23, 91, 0.68)')
    gradient.addColorStop(1, 'rgba(9, 23, 91, 0)')
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1, 1)
  }
  return canvas
}

export async function downloadQrPdf(svg: string, content: PdfContent) {
  const [{ jsPDF }, qr, logo] = await Promise.all([import('jspdf'), qrImage(svg), imageFromUrl(logoUrl)])
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  // Ondas vectoriales para mantener el borde definido al imprimir.
  pdf.setFillColor('#2046d2'); pdf.rect(0, 0, 210, 65, 'F')
  pdf.addImage(cornerShading('top'), 'PNG', 0, 0, 210, 65)
  pdf.setFillColor('#ffffff'); pdf.moveTo(0, 51); pdf.curveTo(20, 51, 21, 70, 40, 62); pdf.curveTo(58, 53, 65, 69, 84, 62); pdf.curveTo(105, 51, 109, 70, 130, 62); pdf.curveTo(150, 53, 158, 68, 177, 61); pdf.curveTo(192, 55, 201, 64, 210, 60); pdf.lineTo(210, 68); pdf.lineTo(0, 68); pdf.close(); pdf.fill()
  const logoCanvas = document.createElement('canvas')
  logoCanvas.width = 680; logoCanvas.height = 255
  const logoContext = logoCanvas.getContext('2d')
  if (!logoContext) throw new Error('No se pudo preparar el logo.')
  logoContext.drawImage(logo, 0, 0, 680, 255)
  pdf.addImage(logoCanvas, 'PNG', 73, 14, 64, 24)
  pdf.addImage(await pdfHeading(content.type), 'PNG', 20, 69, 170, 24.4375)
  pdf.addImage(qr, 'PNG', 55, 96, 100, 100)
  pdf.setTextColor('#536383'); pdf.setFontSize(10); pdf.setFont('helvetica', 'bold')
  if (content.type === 'menu') {
    pdf.text('VISITÁ NUESTRA CARTA', 105, 200, { align: 'center' })
    pdf.addImage(textImage(content.url), 'PNG', 20, 202, 170, 10.625)
    pdf.link(20, 202, 170, 10.625, { url: content.url })
  } else {
    pdf.text('RED', 105, 200, { align: 'center' })
    pdf.addImage(textImage(content.ssid), 'PNG', 20, 202, 170, 10.625)
    pdf.text(content.open ? 'RED ABIERTA' : 'CONTRASEÑA', 105, 222, { align: 'center' })
    if (!content.open) pdf.addImage(textImage(content.password), 'PNG', 20, 224, 170, 10.625)
  }
  const waveTop = content.type === 'menu' ? 230 : 246
  pdf.setFillColor('#3159df'); pdf.moveTo(0, waveTop); pdf.curveTo(65, waveTop - 11, 115, waveTop + 11, 210, waveTop - 4); pdf.lineTo(210, 297); pdf.lineTo(0, 297); pdf.close(); pdf.fill()
  pdf.setFillColor('#173cad'); pdf.moveTo(0, waveTop + 5); pdf.curveTo(65, waveTop - 6, 115, waveTop + 16, 210, waveTop + 1); pdf.lineTo(210, 297); pdf.lineTo(0, 297); pdf.close(); pdf.fill()
  pdf.addImage(cornerShading('bottom'), 'PNG', 0, waveTop + 17, 210, 297 - waveTop - 17)
  pdf.addImage(footerIcons(content.type), 'PNG', 60, content.type === 'menu' ? 259 : 271, 90, 15)
  pdf.save(content.type === 'menu' ? 'carta-il-dolce-giuliano.pdf' : 'wifi-il-dolce-giuliano.pdf')
}
