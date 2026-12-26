// /api/sitio, /ads.txt, /robots.txt y /sitemap.xml
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const cheerio = require('cheerio')
const { createRouter, _test: { anuncios, adsTxt, robotsTxt, sitemapXml, baseUrl } } = require('../../src/routes/sitio')
const { municipios: MUNICIPIOS } = require('../../src/data/municipios-salamanca.json')

const BASE = 'https://infosalamanca.info'

test('sin ADSENSE_CLIENT (o con uno mal escrito), ni anuncios ni ads.txt', () => {
  assert.strictEqual(anuncios({}), null)
  assert.strictEqual(anuncios({ ADSENSE_CLIENT: 'pub-1234567890123456' }), null)
  assert.strictEqual(anuncios({ ADSENSE_CLIENT: 'ca-pub-123<script>' }), null)
  assert.strictEqual(adsTxt({}), null)
})

test('con ADSENSE_CLIENT: el cliente, solo los bloques con id válido, y el ads.txt de Google', () => {
  const env = { ADSENSE_CLIENT: ' ca-pub-1234567890123456 ', ADSENSE_SLOT_PUEBLO: '1234567890' }
  assert.deepStrictEqual(anuncios(env), { client: 'ca-pub-1234567890123456', slots: { pueblo: '1234567890' } })
  assert.deepStrictEqual(anuncios({ ...env, ADSENSE_SLOT_PUEBLO: 'abc' }).slots, {})
  assert.strictEqual(adsTxt(env), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n')
})

test('el dominio sale de PUBLIC_URL (sin barra final); si falta o está mal, de la petición', () => {
  const req = { get: (h) => (h === 'host' ? 'ejemplo.test' : undefined) }
  assert.strictEqual(baseUrl({ PUBLIC_URL: 'https://infosalamanca.info/' }, req), BASE)
  assert.strictEqual(baseUrl({}, req), 'https://ejemplo.test')
  assert.strictEqual(baseUrl({ PUBLIC_URL: 'no es una url' }, req), 'https://ejemplo.test')
})

const { BIBLIOTECAS } = require('../../src/helpers/bibliotecas')
test('sitemap.xml: XML válido, la portada, la privacidad, las de comarcas y fiestas, y una por cada uno de los 362 pueblos', () => {
  const xml = sitemapXml(BASE)
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'))
  const $ = cheerio.load(xml, { xmlMode: true })
  assert.strictEqual($('urlset').length, 1)
  assert.strictEqual($('url').length, $('url > loc').length, 'cada <url> con su <loc>')
  const locs = $('loc').map((i, e) => $(e).text()).get()
  assert.strictEqual(new Set(locs).size, locs.length, 'sin repetidas')
  for (const u of [`${BASE}/`, `${BASE}/privacidad.html`]) {
    assert.ok(locs.includes(u), `falta ${u}`)
  }
  assert.strictEqual(MUNICIPIOS.length, 362)
  for (const m of MUNICIPIOS) assert.ok(locs.includes(`${BASE}/pueblo/${m.slug}`), `falta ${m.name}`)
  for (const u of ['/pueblos', '/comarca/la-armuna', '/fiestas', '/fiestas/agosto']) assert.ok(locs.includes(BASE + u), `falta ${u}`)
  assert.strictEqual(locs.length, 2 + 1 + 23 + 1 + 12 + 1 + 362 + BIBLIOTECAS.size, 'Socampana es solo Ciudad Rodrigo: no tiene página')
  assert.ok(!locs.some(u => u.includes('?')), 'ni fichas del mapa ni pantallas sin texto')
  assert.ok(locs.every(u => u.startsWith(`${BASE}/`)), 'todo en el mismo dominio')
  assert.ok(xml.length < 50 * 1024 * 1024 && locs.length < 50000, 'dentro de los límites de un sitemap')
})

test('sitemap.xml: nada privado y nada que no sea un pueblo de Salamanca', () => {
  const raros = [{ ine: '37046', slug: 'bejar' }, { ine: '37046', slug: 'bejar' }, { ine: '28079', slug: 'madrid' }, { ine: '37047', slug: 'x<&' }, { ine: '37x', slug: 'x' }, { ine: '' }]
  const locs = cheerio.load(sitemapXml(BASE, raros), { xmlMode: true })('loc').map((i, e) => cheerio.load(e).text()).get()
  assert.deepStrictEqual(locs.filter(u => u.includes('/pueblo/')), [`${BASE}/pueblo/bejar`])
  const xml = sitemapXml(BASE)
  assert.doesNotMatch(xml, /explotacion|\/admin|\/api\/|parte=/)
})

test('robots.txt: deja lo público, cierra /admin, /api/ (salvo lo que pinta las fichas) y el cuaderno; apunta al sitemap', () => {
  const txt = robotsTxt(BASE)
  const lines = txt.split('\n')
  assert.strictEqual(lines[0], 'User-agent: *')
  for (const l of ['Allow: /', 'Disallow: /admin', 'Disallow: /api/', 'Disallow: /*?explotacion', 'Disallow: /*&explotacion', `Sitemap: ${BASE}/sitemap.xml`]) {
    assert.ok(lines.includes(l), `falta «${l}»`)
  }
  // Lo privado de la API no tiene ningún Allow que lo abra
  const allows = lines.filter(l => l.startsWith('Allow: /api')).map(l => l.slice(7))
  for (const p of ['/api/admin', '/api/cuaderno', '/api/aportaciones', '/api/chat', '/api/newsletter/suscribir']) {
    assert.ok(!allows.some(a => p.startsWith(a)), `${p} no debería estar abierto`)
  }
  assert.ok(allows.includes('/api/towns/') && allows.includes('/api/v1/weather/'), 'lo que pinta las fichas, abierto')
})

test('las rutas: tipo, caché y dominio de PUBLIC_URL', async () => {
  const app = express()
  app.use('/api', createRouter({ env: { PUBLIC_URL: BASE } }))
  const server = app.listen(0)
  const url = `http://127.0.0.1:${server.address().port}/api/sitio`
  try {
    const sm = await fetch(`${url}/sitemap.xml`)
    assert.strictEqual(sm.status, 200)
    assert.match(sm.headers.get('content-type'), /^application\/xml/)
    assert.match(sm.headers.get('cache-control'), /max-age=86400/)
    assert.ok((await sm.text()).includes(`<loc>${BASE}/pueblo/bejar</loc>`))
    const rb = await fetch(`${url}/robots.txt`)
    assert.strictEqual(rb.status, 200)
    assert.match(rb.headers.get('content-type'), /^text\/plain/)
    assert.ok((await rb.text()).includes(`Sitemap: ${BASE}/sitemap.xml`))
  } finally {
    server.close()
  }
})

test('todo lo del sitemap se puede indexar; el resto de /api/, no', () => {
  const { servidoFueraDeApi } = require('../../src/routes/sitio')
  const rutas = cheerio.load(sitemapXml(BASE), { xmlMode: true })('loc').map((i, e) => new URL(cheerio.load(e).text()).pathname).get()
  // La portada sale de /api/sitio/pagina y la privacidad es un fichero del frontend
  for (const r of rutas.filter(r => r !== '/' && r !== '/privacidad.html')) assert.ok(servidoFueraDeApi(`/sitio${r}`), r)
  for (const r of ['/sitio/pagina', '/sitio/sitemap.xml', '/sitio/robots.txt']) assert.ok(servidoFueraDeApi(r), r)
  for (const r of ['/sitio', '/sitio/texto', '/sitio/ads.txt', '/towns/all-festivals', '/posters/x']) assert.ok(!servidoFueraDeApi(r), r)
  // Y nginx las pide todas
  const nginx = require('fs').readFileSync(require('path').join(__dirname, '../../../nginx.conf'), 'utf8')
  const lectura = new RegExp(nginx.match(/location ~ (\^\/\(pueblo\S+)/)[1])
  for (const r of rutas.filter(r => r !== '/' && r !== '/privacidad.html')) assert.match(r, lectura)
})
