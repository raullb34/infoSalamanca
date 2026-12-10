// La portada y las fichas (/?pueblo=37001) para los buscadores. El index.html de Vue es el mismo para todas y
// llega vacío (<div id="app"></div>): Google veía 362 páginas con el mismo título y sin texto.
//   GET /api/sitio/pagina             → la portada: canónica, descripción y la lista de todos los pueblos
//   GET /api/sitio/pagina?pueblo=…    → la ficha: su título, su descripción, su canónica, un párrafo y los pueblos cercanos
// Lo que va dentro de #app lo sustituye Vue al montar la página: quien tiene JavaScript ve la web de siempre.
// nginx sirve aquí «location = /»; si el backend no responde, sirve el index.html tal cual.
// El index.html se pide al contenedor del frontend (FRONTEND_INTERNAL_URL) y se guarda un minuto.
const express = require('express')
const MUNICIPIOS = require('../data/municipios-salamanca.json').municipios
const { baseUrl } = require('./sitio')._test

const CERCANOS = 8
const CACHE_MS = 60 * 1000

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const miles = (n) => Number(n).toLocaleString('es-ES')

// Distancia en km entre dos pueblos (haversine)
function km(a, b) {
  const rad = (x) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

function cercanos(m, municipios, n = CERCANOS) {
  if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) return []
  return municipios
    .filter(o => o.ine !== m.ine && Number.isFinite(o.lat) && Number.isFinite(o.lon))
    .map(o => ({ ...o, km: km(m, o) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, n)
}

const ESTILO = 'max-width:42rem;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif;line-height:1.5;color:#222'

function fichaHtml(m, municipios) {
  const hab = Number.isFinite(m.poblacion) ? ` con ${miles(m.poblacion)} habitantes` : ''
  const lista = cercanos(m, municipios)
    .map(o => `<li><a href="/?pueblo=${o.ine}">${esc(o.name)}</a> (${Math.round(o.km)} km)</li>`).join('')
  return `<main style="${ESTILO}">` +
    `<h1>${esc(m.name)}</h1>` +
    `<p>${esc(m.name)} es un municipio de la provincia de Salamanca${hab}. En infoSalamanca lo tienes en el mapa ` +
    'interactivo de la provincia, con su información, el tiempo y la agenda de eventos y fiestas.</p>' +
    (lista ? `<h2>Pueblos cercanos</h2><ul>${lista}</ul>` : '') +
    '<p><a href="/">Mapa de todos los pueblos de Salamanca</a></p>' +
    '</main>'
}

function portadaHtml(municipios) {
  const lista = [...municipios]
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map(m => `<li><a href="/?pueblo=${m.ine}">${esc(m.name)}</a></li>`).join('')
  return `<main style="${ESTILO}">` +
    '<h1>Mapa interactivo de los pueblos de Salamanca</h1>' +
    `<p>Los ${municipios.length} municipios de la provincia de Salamanca en un mapa: el tiempo, la agenda de eventos, ` +
    'los carteles de las fiestas y la información de cada pueblo.</p>' +
    `<h2>Pueblos</h2><ul>${lista}</ul>` +
    '</main>'
}

const DESC_PORTADA = 'Mapa interactivo de los pueblos de Salamanca: el tiempo, la agenda de eventos, los carteles de las fiestas y la información de cada municipio.'

// Pone en el index.html de Vue la cabecera y el contenido de la página que se pide.
// query: el de la petición. Con un pueblo válido, su ficha; sin nada, la portada; con otra cosa (?carteles, ?juego…), tal cual.
function pagina(indexHtml, { base, query = {}, municipios = MUNICIPIOS }) {
  const validos = municipios.filter(m => /^37\d{3}$/.test(String(m.ine)))
  const ine = String(query.pueblo || '').match(/^37\d{3}$/)?.[0]
  const m = ine && validos.find(x => String(x.ine) === ine)
  let head, cuerpo
  if (m) {
    // Lo que se busca de un pueblo: «fiestas de X», «X tiempo», «qué ver en X». Google ya pone el nombre del sitio aparte.
    const titulo = `${m.name} (Salamanca): fiestas, tiempo y qué ver`
    const desc = `Fiestas, agenda de eventos, el tiempo y qué ver en ${m.name} (Salamanca), con los carteles de las fiestas y los pueblos cercanos en el mapa interactivo.`
    head = { titulo, desc, canonica: `${base}/?pueblo=${m.ine}` }
    cuerpo = fichaHtml(m, validos)
  } else if (Object.keys(query).every(k => /^(utm_.*|fbclid|gclid)$/.test(k))) { // la portada, aunque venga de una campaña
    head = { titulo: null, desc: DESC_PORTADA, canonica: `${base}/` }
    cuerpo = portadaHtml(validos)
  } else {
    return indexHtml
  }
  let html = indexHtml
  if (head.titulo) html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(head.titulo)}</title>`)
  const metas = `<meta name="description" content="${esc(head.desc)}">` +
    `<link rel="canonical" href="${esc(head.canonica)}">` +
    (head.titulo ? `<meta property="og:title" content="${esc(head.titulo)}">` : '') +
    `<meta property="og:description" content="${esc(head.desc)}">` +
    `<meta property="og:url" content="${esc(head.canonica)}">`
  html = html.replace('</head>', `${metas}</head>`)
  return html.replace('<div id="app"></div>', `<div id="app">${cuerpo}</div>`)
}

// El index.html del frontend, guardado un minuto (cambia en cada despliegue)
function indexDelFrontend(env, fetchImpl = fetch) {
  let guardado = null
  let hasta = 0
  return async () => {
    if (guardado && Date.now() < hasta) return guardado
    const url = `${String(env.FRONTEND_INTERNAL_URL || 'http://frontend').replace(/\/+$/, '')}/index.html`
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    const html = await res.text()
    if (!html.includes('<div id="app"></div>')) throw new Error(`${url}: no es el index.html de la web`)
    guardado = html
    hasta = Date.now() + CACHE_MS
    return html
  }
}

function createRouter({ env = process.env, municipios = MUNICIPIOS, fetchImpl } = {}) {
  const router = express.Router()
  const index = indexDelFrontend(env, fetchImpl)
  router.get('/sitio/pagina', async (req, res) => {
    let html
    try {
      html = await index()
    } catch (e) {
      console.error('[pagina] sin index.html del frontend:', e.message)
      return res.status(502).type('text/plain').send('') // nginx sirve entonces el index.html tal cual
    }
    res.set('Cache-Control', 'no-cache').type('text/html; charset=utf-8')
      .send(pagina(html, { base: baseUrl(env, req), query: req.query, municipios }))
  })
  return router
}

module.exports = createRouter()
module.exports.createRouter = createRouter
module.exports._test = { pagina, cercanos, km }
