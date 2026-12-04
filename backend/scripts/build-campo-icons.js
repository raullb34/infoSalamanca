#!/usr/bin/env node
// Iconos de la app «Mi campo» (/campo/, instalable en el móvil): una espiga sobre surcos, en el verde de infoSalamanca.
//   node scripts/build-campo-icons.js  →  frontend/public/icons/campo-{180,192,512,maskable-512}.png
// El "maskable" lleva el dibujo dentro del 80 % central: Android lo recorta en círculo, gota o cuadrado.
const fs = require('fs')
const path = require('path')
const { createCanvas } = require('@napi-rs/canvas')

const OUT = path.resolve(__dirname, '../../frontend/public/icons')

function draw(size, { maskable = false, rounded = true } = {}) {
  const c = createCanvas(size, size)
  const g = c.getContext('2d')
  g.scale(size / 100, size / 100)
  const bg = g.createLinearGradient(0, 0, 0, 100)
  bg.addColorStop(0, '#2e7d32')
  bg.addColorStop(1, '#14532d')
  g.fillStyle = bg
  if (rounded && !maskable) { g.beginPath(); g.roundRect(0, 0, 100, 100, 22); g.fill() } else g.fillRect(0, 0, 100, 100)
  const k = maskable ? 0.72 : 0.9
  g.translate(50 * (1 - k), 50 * (1 - k))
  g.scale(k, k)
  // Surcos (tierra de labor) en la parte de abajo
  g.strokeStyle = 'rgba(255,255,255,0.35)'
  g.lineWidth = 3.2
  g.lineCap = 'round'
  for (let i = 0; i < 3; i++) {
    g.beginPath()
    g.moveTo(14, 78 + i * 7)
    g.quadraticCurveTo(50, 70 + i * 7, 86, 78 + i * 7)
    g.stroke()
  }
  // Espiga: tallo y granos a los dos lados
  g.strokeStyle = '#ffca28'
  g.fillStyle = '#ffca28'
  g.lineWidth = 3.4
  g.beginPath(); g.moveTo(50, 80); g.lineTo(50, 16); g.stroke()
  const grano = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 4.6, 9, 0, 0, Math.PI * 2); g.fill(); g.restore() }
  for (let i = 0; i < 5; i++) {
    const y = 28 + i * 9.5
    grano(43, y, -0.55)
    grano(57, y, 0.55)
  }
  grano(50, 18, 0)
  return c.toBuffer('image/png')
}

fs.mkdirSync(OUT, { recursive: true })
const files = {
  'campo-180.png': draw(180, { rounded: false }), // iPhone pone sus propias esquinas
  'campo-192.png': draw(192),
  'campo-512.png': draw(512),
  'campo-maskable-512.png': draw(512, { maskable: true })
}
for (const [name, buf] of Object.entries(files)) {
  fs.writeFileSync(path.join(OUT, name), buf)
  console.log(`✅ ${name} (${Math.round(buf.length / 1024)} KB)`)
}
