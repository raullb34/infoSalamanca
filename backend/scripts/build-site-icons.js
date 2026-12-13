#!/usr/bin/env node
// Icono de infoSalamanca (el favicon que sale junto a la web en Google, en la pestaña y al añadirla al móvil):
// un pin de mapa blanco con un punto amarillo, en el verde de las apps de «El tiempo» y «Mi campo».
//   node scripts/build-site-icons.js  →  frontend/public/favicon.ico, favicon.svg, apple-touch-icon.png e icons/web-*.png
// Google pide un favicon cuadrado de 48 px o múltiplo y en una URL que pueda rastrear (no /admin ni /api).
const fs = require('fs')
const path = require('path')
const { createCanvas } = require('@napi-rs/canvas')

const PUBLIC = path.resolve(__dirname, '../../frontend/public')

// El dibujo en una caja de 100 × 100. maskable: dentro del 72 % central (Android lo recorta en círculo).
function pintar(g, { maskable = false, rounded = true } = {}) {
  const bg = g.createLinearGradient(0, 0, 0, 100)
  bg.addColorStop(0, '#2e7d32')
  bg.addColorStop(1, '#14532d')
  g.fillStyle = bg
  if (rounded && !maskable) { g.beginPath(); g.roundRect(0, 0, 100, 100, 22); g.fill() } else g.fillRect(0, 0, 100, 100)
  const k = maskable ? 0.72 : 1
  g.translate(50 * (1 - k), 50 * (1 - k))
  g.scale(k, k)
  // Pin: círculo arriba que acaba en punta abajo
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.moveTo(50, 88)
  g.bezierCurveTo(44, 74, 22, 58, 22, 40)
  g.arc(50, 40, 28, Math.PI, 0)
  g.bezierCurveTo(78, 58, 56, 74, 50, 88)
  g.closePath()
  g.fill()
  g.fillStyle = '#ffca28'
  g.beginPath(); g.arc(50, 40, 12, 0, Math.PI * 2); g.fill()
}

function png(size, opts) {
  const c = createCanvas(size, size)
  const g = c.getContext('2d')
  g.scale(size / 100, size / 100)
  pintar(g, opts)
  return c.toBuffer('image/png')
}

// .ico con las imágenes en PNG dentro (lo admiten todos los navegadores y Google)
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4)
  let offset = head.length
  pngs.forEach(([size, buf], i) => {
    const e = 6 + 16 * i
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1)
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(offset, e + 12)
    offset += buf.length
  })
  return Buffer.concat([head, ...pngs.map(([, b]) => b)])
}

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e7d32"/><stop offset="1" stop-color="#14532d"/></linearGradient></defs>
<rect width="100" height="100" rx="22" fill="url(#g)"/>
<path d="M50 88C44 74 22 58 22 40a28 28 0 0 1 56 0C78 58 56 74 50 88Z" fill="#fff"/>
<circle cx="50" cy="40" r="12" fill="#ffca28"/>
</svg>
`

const files = {
  'favicon.ico': ico([16, 32, 48].map(s => [s, png(s)])),
  'favicon.svg': Buffer.from(SVG),
  'apple-touch-icon.png': png(180, { rounded: false }), // iPhone pone sus propias esquinas
  'icons/web-96.png': png(96),
  'icons/web-192.png': png(192),
  'icons/web-512.png': png(512),
  'icons/web-maskable-512.png': png(512, { maskable: true })
}
for (const [name, buf] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(PUBLIC, name)), { recursive: true })
  fs.writeFileSync(path.join(PUBLIC, name), buf)
  console.log(`✅ ${name} (${Math.max(1, Math.round(buf.length / 1024))} KB)`)
}
