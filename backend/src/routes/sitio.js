// Datos públicos de la web que salen del .env (nada aquí es secreto):
//   GET /api/sitio              → responsable y contacto (para la política de privacidad) y los anuncios, si los hay
//   GET /api/sitio/ads.txt      → el ads.txt de AdSense (nginx lo sirve en /ads.txt)
//   GET /api/sitio/robots.txt   → robots.txt (nginx lo sirve en /robots.txt)
//   GET /api/sitio/sitemap.xml  → sitemap.xml: portada, privacidad y las páginas de lectura: pueblos, comarcas y fiestas (nginx: /sitemap.xml)
// Los anuncios solo salen con ADSENSE_CLIENT (ca-pub-…) y el id del bloque (ADSENSE_SLOT_PUEBLO), y solo en las
// páginas de lectura /pueblo/… (routes/pueblo.js): sin ellos, la web no carga nada de Google.
// El dominio de robots y sitemap sale de PUBLIC_URL (o, si falta, de la petición).
const express = require('express')
const MUNICIPIOS = require('../data/municipios-salamanca.json').municipios
const { CON_PAGINA } = require('../helpers/comarcas')
const { BIBLIOTECAS } = require('../helpers/bibliotecas')
const { MESES } = require('../helpers/fiestasLocales')

const CLIENT = /^ca-pub-\d{10,20}$/
const SLOT = /^\d{6,12}$/

function anuncios(env = process.env) {
  const client = String(env.ADSENSE_CLIENT || '').trim()
  if (!CLIENT.test(client)) return null
  const slots = {}
  for (const [k, v] of Object.entries({ pueblo: env.ADSENSE_SLOT_PUEBLO })) {
    if (SLOT.test(String(v || '').trim())) slots[k] = String(v).trim()
  }
  return { client, slots }
}

function adsTxt(env = process.env) {
  const a = anuncios(env)
  // f08c47fec0942fa0: el identificador de Google en ads.txt (el mismo para todos)
  return a ? `google.com, ${a.client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` : null
}

// https://infosalamanca.info (sin barra final)
function baseUrl(env, req) {
  const fromEnv = String(env.PUBLIC_URL || '').trim().replace(/\/+$/, '')
  if (/^https?:\/\/[^/\s]+$/.test(fromEnv)) return fromEnv
  return `https://${req?.get?.('host') || 'localhost'}`
}

// Lo que pide la web al pintar una ficha (Google ejecuta el JavaScript y necesita leerlo): solo lectura.
// Todo lo demás de /api/ (admin, cuaderno, aportaciones, asistente, boletín…) queda fuera.
const API_PUBLICA = ['/api/towns/', '/api/posters/', '/api/fotos/', '/api/v1/weather/', '/api/cines', '/api/gastro', '/api/sitio', '/api/newsletter/info']

function robotsTxt(base) {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    ...API_PUBLICA.map(p => `Allow: ${p}`),
    // El cuaderno de campo de cada uno (?explotacion=…&parte=…), lleve el parámetro primero o no
    'Disallow: /*?explotacion',
    'Disallow: /*&explotacion',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    ''
  ].join('\n')
}

// Las que agrupan pueblos (routes/grupos.js)
const GRUPOS = ['/pueblos', ...CON_PAGINA.map(c => c.url), '/fiestas', ...MESES.map(m => `/fiestas/${m}`), '/quienes-somos']

// Lo que nginx sirve fuera de /api/ (su ruta sin /api): lo único que puede salir en Google. app.js pone noindex al resto.
// Las mismas rutas que en nginx.conf
const servidoFueraDeApi = (ruta) => /^\/sitio\/(pagina|sitemap\.xml|robots\.txt|pueblos|quienes-somos|(pueblo|comarca|fiestas)(\/.*)?)$/.test(ruta)

const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

// Solo páginas con texto: la galería de carteles, el juego y /tiempo.html (que sin pueblo está vacía) no se ofrecen a
// Google. La ficha del mapa (/?pueblo=…) tampoco: su canónica es /pueblo/…
function sitemapXml(base, municipios = MUNICIPIOS) {
  const urls = [
    `${base}/`,
    `${base}/privacidad.html`,
    ...GRUPOS.map(u => `${base}${u}`),
    ...municipios
      .filter(m => /^37\d{3}$/.test(String(m.ine)) && /^[a-z0-9-]+$/.test(m.slug || ''))
      .map(m => `${base}/pueblo/${m.slug}`)
      .sort(),
    ...[...BIBLIOTECAS.values()].filter(b => municipios.some(m => String(m.ine) === b.ine)).map(b => `${base}${b.url}`)
  ]
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [...new Set(urls)].map(u => `  <url><loc>${xmlEscape(u)}</loc></url>`).join('\n') +
    '\n</urlset>\n'
}

function createRouter({ env = process.env, municipios = MUNICIPIOS } = {}) {
  const router = express.Router()
  router.get('/sitio', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300')
    res.json({
      responsable: String(env.NEWSLETTER_RESPONSABLE || '').trim() || null,
      contacto: String(env.NEWSLETTER_CONTACTO || '').trim() || null,
      anuncios: anuncios(env)
    })
  })
  router.get('/sitio/ads.txt', (req, res) => {
    const txt = adsTxt(env)
    if (!txt) return res.status(404).type('text/plain').send('')
    res.set('Cache-Control', 'public, max-age=3600').type('text/plain').send(txt)
  })
  router.get('/sitio/robots.txt', (req, res) => {
    res.set('Cache-Control', 'public, max-age=86400').type('text/plain; charset=utf-8').send(robotsTxt(baseUrl(env, req)))
  })
  router.get('/sitio/sitemap.xml', (req, res) => {
    res.set('Cache-Control', 'public, max-age=86400').type('application/xml; charset=utf-8').send(sitemapXml(baseUrl(env, req), municipios))
  })
  return router
}

module.exports = createRouter()
module.exports.createRouter = createRouter
module.exports.servidoFueraDeApi = servidoFueraDeApi
module.exports._test = { anuncios, adsTxt, robotsTxt, sitemapXml, baseUrl, API_PUBLICA, GRUPOS }
