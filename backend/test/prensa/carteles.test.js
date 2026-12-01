// Detección del cartel en una noticia (services/prensa/carteles.js): imágenes del cuerpo sin la paja de la web,
// versión grande de cada imagen, y puntuación por proporción, entropía y texto. Imágenes sintéticas: un «cartel»
// vertical de colores planos y una «foto» apaisada con ruido.
const test = require('node:test')
const assert = require('node:assert')
const sharp = require('sharp')
const { analizarHtml, puntuar, createDetector, UMBRAL, _test } = require('../../src/services/prensa/carteles')

const HTML = `<html><head><meta property="og:image" content="https://img.diario.es/simg/og/foto-portada.jpg"></head><body>
<header><img src="/img/logo.png" alt="Diario"><img src="/img/fbapp.png" width="32" height="32"></header>
<article>
  <h1>La matanza vuelve a Hinojosa</h1>
  <figure><img src="https://img.diario.es/simg/foto-portada.webp" alt="Imagen de archivo"><figcaption>Matanza de 2024</figcaption></figure>
  <p>El Ayuntamiento ha presentado el cartel de la XV Matanza Típica.</p>
  <img data-src="https://img.diario.es/simg/th600/WhatsApp-Image-2026-11-26.jpg" src="data:image/gif;base64,R0lGOD">
  <img src="https://img.diario.es/simg/WhatsApp-Image-2026-11-26.jpg" alt="Foto 2">
  <img src="https://diario.es/e-img/autor.jpeg" alt="Foto del autor">
</article>
<footer><img src="/img/cartel_financiacion_web.png" alt="Cartel informativo de financiación europea"></footer>
</body></html>`

test('imágenes del cuerpo: sin logos, iconos, autor ni pie de página; cada imagen una vez, en grande', () => {
  const { texto, imagenes } = analizarHtml(HTML, 'https://diario.es/noticia/1')
  assert.match(texto, /presentado el cartel/)
  assert.deepStrictEqual(imagenes.map(i => i.url), [
    'https://img.diario.es/simg/foto-portada.webp',
    'https://img.diario.es/simg/WhatsApp-Image-2026-11-26.jpg' // la de th600 y la grande son la misma: se queda la grande
  ])
  assert.strictEqual(imagenes[0].pie, 'Matanza de 2024')
  assert.strictEqual(_test.claveDe('https://x/a/presentacion_6_488x280.jpeg'), _test.claveDe('https://x/b/presentacion_6.jpeg'))
  assert.strictEqual(_test.mayorDeSrcset('a.jpg 480w, b.jpg 1200w, c.jpg 800w'), 'b.jpg')
})

test('puntuación: el cartel de folio y plano pasa; la foto apaisada no; la pista del pie suma', () => {
  const cartel = puntuar({ url: 'https://x/WhatsApp-Image-1.jpg', alt: '', pie: '', ancho: 1131, alto: 1600, entropia: 4.37 })
  assert.ok(cartel.puntuacion >= UMBRAL, JSON.stringify(cartel))
  const foto = puntuar({ url: 'https://x/matanza.webp', alt: 'Imagen de archivo', pie: '', ancho: 800, alto: 450, entropia: 7.44 })
  assert.ok(foto.puntuacion < 0, JSON.stringify(foto))
  // Cuadrada y plana (cartel para redes) con «cartel» en el pie
  const redes = puntuar({ url: 'https://x/a.jpg', alt: '', pie: 'Cartel de la castañada', ancho: 1080, alto: 1080, entropia: 4.9 })
  assert.ok(redes.puntuacion >= UMBRAL, JSON.stringify(redes))
  assert.strictEqual(puntuar({ url: 'https://x/a.jpg', alt: '', pie: '', ancho: 200, alto: 280, entropia: 4 }).puntuacion, -100)
})

async function imagenes() {
  // «Cartel»: 700×990, tres bandas de color liso
  const cartel = await sharp({ create: { width: 700, height: 990, channels: 3, background: '#f5a623' } })
    .composite([{ input: { create: { width: 700, height: 200, channels: 3, background: '#7b4fc9' } }, top: 0, left: 0 }, { input: { create: { width: 500, height: 120, channels: 3, background: '#ffffff' } }, top: 500, left: 100 }])
    .jpeg().toBuffer()
  // «Foto»: 1200×800 de ruido
  const px = Buffer.alloc(1200 * 800 * 3)
  for (let i = 0; i < px.length; i++) px[i] = Math.floor(Math.random() * 256)
  const foto = await sharp(px, { raw: { width: 1200, height: 800, channels: 3 } }).jpeg().toBuffer()
  return { cartel, foto }
}

test('detector: elige el cartel del cuerpo y no la foto de portada; sin cartel, nada', async () => {
  const { cartel, foto } = await imagenes()
  const getImagen = async (url) => (/WhatsApp/.test(url) ? cartel : foto)
  const d = createDetector({ getHtml: async () => HTML, getImagen })
  const r = await d.buscar({ enlace: 'https://diario.es/noticia/1' })
  assert.strictEqual(r.imagen, 'https://img.diario.es/simg/WhatsApp-Image-2026-11-26.jpg')
  assert.deepStrictEqual([r.ancho, r.alto], [700, 990])
  assert.ok(r.motivos.includes('vertical, de folio'))
  // Solo fotos → sin cartel
  const soloFotos = createDetector({ getHtml: async () => HTML, getImagen: async () => foto })
  assert.strictEqual(await soloFotos.buscar({ enlace: 'https://diario.es/noticia/1' }), null)
})

test('detector: la IA con visión decide las dudosas (y si no contesta, no cuenta)', async () => {
  const { cartel } = await imagenes()
  // Una sola imagen, cuadrada y plana pero sin pistas: dudosa
  const cuadrado = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#ccddee' } }).jpeg().toBuffer()
  const html = '<article><img src="https://x/img/promo.jpg"></article>'
  const con = (v) => createDetector({ getHtml: async () => html, getImagen: async () => cuadrado, vision: async () => v })
  assert.ok((await con(true).buscar({ enlace: 'https://x/n' })).motivos.includes('la IA dice que es un cartel'))
  assert.strictEqual(await con(false).buscar({ enlace: 'https://x/n' }), null)
  assert.strictEqual(await con(null).buscar({ enlace: 'https://x/n' }), null)
  // Con un cartel claro, ni se pregunta
  let preguntas = 0
  const claro = createDetector({ getHtml: async () => html, getImagen: async () => cartel, vision: async () => { preguntas++; return false } })
  assert.ok(await claro.buscar({ enlace: 'https://x/n' }))
  assert.strictEqual(preguntas, 0)
})
