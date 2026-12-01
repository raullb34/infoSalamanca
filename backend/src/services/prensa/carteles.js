// ¿Trae la noticia el cartel del evento? Antes se proponía la primera imagen del RSS de cualquier noticia de fiestas, y
// casi siempre era una foto (de otro año, de un banco de imágenes) mientras el cartel de verdad estaba más abajo, en
// el cuerpo. Aquí se abre la noticia, se sacan su texto y las imágenes del cuerpo y se mide cada una:
//  - proporción: los carteles son verticales, casi siempre de folio (alto/ancho ≈ 1,41); las fotos, apaisadas;
//  - entropía de la imagen: un cartel es diseño (colores planos y texto, ≈ 4–5,5); una foto, textura (≈ 7–7,5);
//  - el pie, el texto alternativo o el nombre del fichero («cartel», «programa»), y si la noticia habla del cartel.
// Las dudosas, si hay IA con visión (Groq), se le preguntan. Solo se propone la que parece un cartel, del evento
// que sea (no solo fiestas patronales): el administrador lo revisa en /admin/carteles.html.
const cheerio = require('cheerio')

const MAX_IMAGENES = 6
const UMBRAL = 60 // desde aquí, cartel
const DUDA = 30 // entre DUDA y UMBRAL, se pregunta a la IA (si la hay)
// Lo que nunca es el cartel: elementos de la web del periódico
const RUIDO = /\.(svg|gif)(\?|$)|logo|avatar|icon|ico[a-z]*\d*\.|banner|publi|sprite|comillas|backblack|fbapp|twapp|whapp|newfot|footer|financiacion|\/e-img\/|\/comarcas\/|autor|pixel|placeholder|lazy\.(png|jpg)/i
const PISTA_CARTEL = /cartel|programa(ci[oó]n)?|poster/i
const PISTA_DEBIL = /whatsapp[-_ ]?image/i // los ayuntamientos mandan el cartel por WhatsApp a los periódicos

// La raíz del cuerpo de la noticia (cada periódico la llama de una forma)
function cuerpoDe($) {
  for (const sel of ['[itemprop="articleBody"]', 'article .entry-content', '.entry-content', '.article-body', '.voc-detail', 'article', '.noticia', 'main']) {
    const el = $(sel).first()
    if (el.length) return el
  }
  return $('body')
}

// La versión grande de un srcset («a.jpg 480w, b.jpg 1200w» → b.jpg)
function mayorDeSrcset(srcset) {
  const partes = String(srcset || '').split(',').map(p => p.trim().split(/\s+/)).filter(p => p[0])
  if (!partes.length) return null
  return partes.sort((a, b) => (parseInt(b[1]) || 0) - (parseInt(a[1]) || 0))[0][0]
}

// Misma imagen en otro tamaño («th600/x.jpg», «x_488x280.jpeg», «og/x.jpg») → misma clave
const claveDe = (url) => {
  const u = String(url).split('?')[0].toLowerCase()
  return u.split('/').pop().replace(/[-_]\d{2,4}x\d{2,4}(?=\.|@)/g, '').replace(/@.*$/, '').replace(/\.(jpe?g|png|webp|avif)$/, '')
}

/**
 * Imágenes candidatas y texto de una noticia.
 * → { texto, imagenes: [{ url, alt, pie, enCuerpo }] }
 */
function analizarHtml(html, pagina, { imagenRss = null } = {}) {
  const $ = cheerio.load(html)
  const raiz = cuerpoDe($)
  const texto = raiz.text().replace(/\s+/g, ' ').trim().slice(0, 6000)
  const vistas = new Map()
  const añadir = (src, extra) => {
    if (!src) return
    let url
    try { url = new URL(src, pagina).href } catch { return }
    if (!/^https?:/.test(url) || RUIDO.test(url) || RUIDO.test(extra.alt || '')) return
    const k = claveDe(url)
    const previa = vistas.get(k)
    // De la misma imagen, la versión que no es miniatura
    if (previa) {
      if (/\/th\d+\/|_\d+x\d+\./i.test(previa.url) && !/\/th\d+\/|_\d+x\d+\./i.test(url)) previa.url = url
      previa.enCuerpo = previa.enCuerpo || extra.enCuerpo
      previa.alt = previa.alt || extra.alt
      previa.pie = previa.pie || extra.pie
      return
    }
    vistas.set(k, { url, alt: extra.alt || '', pie: extra.pie || '', enCuerpo: Boolean(extra.enCuerpo) })
  }
  raiz.find('img').each((_, el) => {
    const $e = $(el)
    const w = Number($e.attr('width')) || null
    const h = Number($e.attr('height')) || null
    if ((w && w < 150) || (h && h < 150)) return
    const src = mayorDeSrcset($e.attr('data-srcset') || $e.attr('srcset')) || $e.attr('data-src') || $e.attr('data-lazy-src') || $e.attr('data-original') || $e.attr('src')
    const pie = $e.closest('figure').find('figcaption').first().text().replace(/\s+/g, ' ').trim().slice(0, 200)
    añadir(src, { alt: String($e.attr('alt') || '').slice(0, 200), pie, enCuerpo: true })
  })
  añadir($('meta[property="og:image"]').attr('content'), { alt: '', pie: '' })
  añadir(imagenRss, { alt: '', pie: '' })
  return { texto, imagenes: [...vistas.values()].slice(0, MAX_IMAGENES) }
}

/**
 * Puntuación de una imagen medida ({ ancho, alto, entropia }) con su contexto.
 * → { puntuacion, motivos }
 */
function puntuar(img, { textoNoticia = '' } = {}) {
  const motivos = []
  let p = 0
  const ratio = img.alto / img.ancho
  if (Math.max(img.ancho, img.alto) < 300) return { puntuacion: -100, motivos: ['demasiado pequeña'] }
  if (ratio >= 1.25 && ratio <= 1.6) { p += 45; motivos.push('vertical, de folio') } else if (ratio > 1.1) { p += 20; motivos.push('vertical') } else if (ratio < 0.9) { p -= 25; motivos.push('apaisada, como una foto') }
  if (img.entropia != null) {
    if (img.entropia < 6) { p += 30; motivos.push('colores planos, de diseño') } else if (img.entropia < 6.6) { p += 10; motivos.push('poca textura') } else if (img.entropia > 7) { p -= 20; motivos.push('textura de fotografía') }
    if (img.entropia < 5.5 && ratio >= 0.95 && ratio <= 1.1) { p += 15; motivos.push('cuadrada y plana, como los carteles para redes') }
  }
  const nombre = decodeURIComponent(String(img.url || '').split('/').pop() || '')
  if (PISTA_CARTEL.test(`${img.alt} ${img.pie} ${nombre}`)) { p += 25; motivos.push('el pie o el nombre dicen «cartel» o «programa»') } else if (PISTA_DEBIL.test(nombre)) { p += 10; motivos.push('enviada por WhatsApp') }
  if (/\bcartel\b/i.test(textoNoticia)) { p += 10; motivos.push('la noticia habla del cartel') }
  return { puntuacion: p, motivos }
}

// Mide una imagen descargada: tamaño y entropía (sobre una copia pequeña: vale igual y es rápido)
async function medir(buffer) {
  const sharp = require('sharp')
  const meta = await sharp(buffer).metadata()
  if (!meta.width || !meta.height) throw new Error('Sin dimensiones')
  const st = await sharp(buffer).rotate().resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true }).stats()
  // Con la rotación EXIF, ancho y alto pueden intercambiarse
  const girada = meta.orientation >= 5
  return { ancho: girada ? meta.height : meta.width, alto: girada ? meta.width : meta.height, entropia: st.entropy }
}

/**
 * Detector con sus dependencias (inyectables en las pruebas):
 *  getHtml(url) → html · getImagen(url) → Buffer · vision(buffer) → true | false | null (null: no se sabe / sin IA)
 */
function createDetector({ getHtml, getImagen, vision = null, log = () => {} } = {}) {
  // → { imagen, puntuacion, motivos, ancho, alto } (el mejor cartel) o null
  async function buscar({ enlace, imagenRss = null }) {
    const html = await getHtml(enlace)
    const { texto, imagenes } = analizarHtml(html, enlace, { imagenRss })
    let mejor = null
    for (const img of imagenes) {
      let medida, buf
      try { buf = await getImagen(img.url); medida = await medir(buf) } catch (err) { log(`no se pudo medir ${img.url}: ${err.message}`); continue }
      const res = puntuar({ ...img, ...medida }, { textoNoticia: texto })
      let { puntuacion } = res
      const motivos = [...res.motivos]
      if (vision && puntuacion >= DUDA && puntuacion < UMBRAL) {
        const v = await vision(buf).catch(() => null)
        if (v === true) { puntuacion = UMBRAL + 10; motivos.push('la IA dice que es un cartel') } else if (v === false) { puntuacion -= 30; motivos.push('la IA dice que no es un cartel') }
      }
      const cand = { imagen: img.url, puntuacion, motivos, ancho: medida.ancho, alto: medida.alto }
      if (!mejor || cand.puntuacion > mejor.puntuacion) mejor = cand
    }
    return mejor && mejor.puntuacion >= UMBRAL ? mejor : null
  }
  return { buscar }
}

// ---------- Con la red de verdad: descargas seguras (posterService) y la IA de Groq con visión ----------
// Groq retira modelos (en dic. 2026 ya no está Llama 4 Scout): si el de visión falla, se decide solo con las medidas
const VISION_MODEL = () => process.env.PRENSA_VISION_MODEL || 'qwen/qwen3.8-27b'

async function visionGroq(buffer) {
  if (!process.env.GROQ_API_KEY || VISION_MODEL() === 'off') return null
  const sharp = require('sharp')
  const jpg = await sharp(buffer).rotate().resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer()
  const llm = require('../rag/llm')
  const { text } = await llm.complete([{
    role: 'user',
    content: [
      { type: 'text', text: 'Mira la imagen. ¿Es el cartel o el programa de un evento (un diseño con texto: título del acto, fecha, horario, lugar), y no una fotografía? Responde solo JSON: {"cartel": true} o {"cartel": false}.' },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpg.toString('base64')}` } }
    ]
  }], { maxTokens: 30, temperature: 0, models: [VISION_MODEL()] })
  const m = String(text).match(/"cartel"\s*:\s*(true|false)/)
  return m ? m[1] === 'true' : null
}

function detectorReal({ conVision = true } = {}) {
  const { safeGet } = require('../posterService')
  return createDetector({
    getHtml: async (url) => String((await safeGet(url, { responseType: 'text', maxBytes: 3 * 1024 * 1024 })).data),
    getImagen: async (url) => Buffer.from((await safeGet(url, { responseType: 'arraybuffer', maxBytes: 12 * 1024 * 1024 })).data),
    vision: conVision ? visionGroq : null,
    log: (m) => console.warn('⚠️ Carteles de prensa:', m)
  })
}

module.exports = { createDetector, detectorReal, analizarHtml, puntuar, medir, UMBRAL, _test: { claveDe, mayorDeSrcset } }
