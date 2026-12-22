// Las páginas que agrupan pueblos: /pueblos, /comarca/:slug, /fiestas y /fiestas/:mes
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const cheerio = require('cheerio')
const { createRouter, _test: { paginaPueblos, paginaComarca, paginaMes, paginaFiestas, paginaQuienes, censoDe } } = require('../../src/routes/grupos')
const { GRUPOS } = require('../../src/routes/sitio')._test
const { COMARCAS, CON_PAGINA, comarcaDe } = require('../../src/helpers/comarcas')
const { MESES, ULTIMO_AÑO, confirmadas } = require('../../src/helpers/fiestasLocales')
const { municipios: MUNICIPIOS } = require('../../src/data/municipios-salamanca.json')

const base = 'https://infosalamanca.info'
const datos = { comarcas: require('../../../frontend/public/data/comarcas.json'), poblacion: require('../../../frontend/public/data/poblacion.json') }
const hoy = '2026-12-22'
const SLUGS = new Set(MUNICIPIOS.map(m => `/pueblo/${m.slug}`))
const todas = () => [
  ['/pueblos', paginaPueblos({ base })],
  ...CON_PAGINA.map(c => [c.url, paginaComarca(c, { base, datos })]),
  ['/fiestas', paginaFiestas({ base, hoy })],
  ...MESES.map((m, i) => [`/fiestas/${m}`, paginaMes(i, { base, hoy })]),
  ['/quienes-somos', paginaQuienes({ base })]
]

test('las comarcas del backend son las del mapa, y cada pueblo está en una', () => {
  assert.deepStrictEqual(require('../../src/data/comarcas.json'), datos.comarcas)
  assert.strictEqual(COMARCAS.reduce((s, c) => s + c.pueblos.length, 0), 362)
  assert.strictEqual(new Set(COMARCAS.map(c => c.slug)).size, COMARCAS.length)
  assert.strictEqual(comarcaDe('37107').url, '/pueblo/ciudad-rodrigo', 'Socampana es solo Ciudad Rodrigo')
  assert.deepStrictEqual(['37010', '37274'].map(i => comarcaDe(i).de), ['de la Sierra de Francia', 'del Campo de Salamanca'])
  const de = (n) => COMARCAS.find(c => c.nombre === n).de
  assert.deepStrictEqual(['El Rebollar', 'La Armuña', 'Las Villas', 'Salvatierra'].map(de), ['del Rebollar', 'de la Armuña', 'de las Villas', 'de Salvatierra'])
})

test('todas las páginas: título y descripción propios, canónica, un h1, sin huecos y con enlaces que existen', () => {
  const paginas = todas()
  assert.deepStrictEqual(paginas.map(([u]) => u).sort(), [...GRUPOS].sort(), 'las mismas que el sitemap')
  const titulos = new Set()
  const descs = new Set()
  for (const [url, html] of paginas) {
    const $ = cheerio.load(html)
    titulos.add($('title').text())
    descs.add($('meta[name=description]').attr('content'))
    assert.ok($('title').text().length <= 75, `${url}: título de ${$('title').text().length}`)
    assert.ok($('meta[name=description]').attr('content').length <= 180, `${url}: descripción larga`)
    assert.strictEqual($('link[rel=canonical]').attr('href'), base + url)
    assert.strictEqual($('h1').length, 1, url)
    assert.strictEqual($('meta[name=robots]').length, 0, url)
    const texto = $('main').text()
    assert.doesNotMatch(texto, /\b(undefined|null|NaN|Infinity)\b|\[object/, url)
    assert.doesNotMatch(texto, / de el | a el |\(\)|\. \.|: \.| y I| y Hi[^aeo]/, url)
    assert.ok(texto.split(/\s+/).length > 150, `${url}: poco texto`)
    JSON.parse($('script[type="application/ld+json"]').html())
    $('a[href^="#"]').each((i, a) => assert.ok($($(a).attr('href')).length, `${url}: ${$(a).attr('href')}`))
    $('main a[href^="/"]').each((i, a) => {
      const h = $(a).attr('href')
      assert.ok(h === '/' || h === '/privacidad.html' || SLUGS.has(h) || GRUPOS.includes(h), `${url} enlaza a ${h}`)
    })
  }
  assert.strictEqual(titulos.size, paginas.length)
  assert.strictEqual(descs.size, paginas.length)
})

test('/pueblos los enlaza todos, y cada comarca los suyos', () => {
  const enlaces = (html, sel) => new Set(cheerio.load(html)(sel).map((i, a) => a.attribs.href).get())
  for (const s of SLUGS) assert.ok(enlaces(paginaPueblos({ base }), 'main .columnas a').has(s), s)
  const c = comarcaDe('37010')
  assert.deepStrictEqual([...enlaces(paginaComarca(c, { base, datos }), '#pueblos tbody a')], c.pueblos.map(m => `/pueblo/${m.slug}`))
})

test('la población de una comarca suma la de sus pueblos, y solo en los censos en que están todos', () => {
  const c = { pueblos: [{ ine: 'a' }, { ine: 'b' }] }
  const poblacion = { years: [1842, 1857, 1900, 2021], towns: { a: { pop: [10, 20, 30, 5] }, b: { pop: [null, 1, 2, 3] } } }
  assert.deepStrictEqual(censoDe(c, poblacion), { años: [1857, 1900, 2021], pop: [21, 32, 8] })
  assert.strictEqual(censoDe(c, { years: [1842], towns: {} }), null)
  assert.strictEqual(censoDe(c, undefined), null, 'sin los datos del frontend, la página sale igual')
  assert.match(paginaComarca(comarcaDe('37010'), { base }), /<h1>Sierra de Francia<\/h1>/)
})

test('un mes: todas sus fiestas con el año, y lo previsto del siguiente bien separado', () => {
  const $ = cheerio.load(paginaMes(7, { base, hoy }))
  const agosto = confirmadas(`${ULTIMO_AÑO}-08-01`, `${ULTIMO_AÑO}-08-31`)
  assert.strictEqual($('#dias tbody a').length, agosto.length)
  assert.match($('#dias h2').text(), new RegExp(`agosto de ${ULTIMO_AÑO}`))
  if (ULTIMO_AÑO === 2026) {
    assert.match($('#previstas').text(), /Previstas para agosto de 2027.*aún no está publicado.*Confírmalo/)
    // En pleno 2026 no se prevé nada: las de ese mes ya están
    assert.strictEqual(cheerio.load(paginaMes(7, { base, hoy: '2026-05-01' }))('#previstas').length, 0)
  }
})

test('quiénes somos: firma infoSalamanca, sin correo; el canal solo si está en el .env', () => {
  const html = paginaQuienes({ base, canal: 'https://whatsapp.com/channel/x' })
  assert.match(html, /canal de WhatsApp/)
  assert.match(html, /href="\/privacidad\.html"/)
  assert.doesNotMatch(html, /mailto:|@gmail|Responsable:/)
  assert.doesNotMatch(paginaQuienes({ base }), /canal de WhatsApp/)
})

test('las rutas: 200, 301 con mayúsculas o tildes, y 404 sin indexar', async () => {
  const app = express()
  app.use('/api', createRouter({ env: { PUBLIC_URL: base }, fetchImpl: async () => { throw new Error('sin frontend') } }))
  const server = app.listen(0)
  const pedir = (r) => fetch(`http://127.0.0.1:${server.address().port}/api/sitio${r}`, { redirect: 'manual' })
  try {
    for (const u of ['/pueblos', '/comarca/la-armuna', '/fiestas', '/fiestas/enero', '/quienes-somos']) assert.strictEqual((await pedir(u)).status, 200, u)
    for (const [u, a] of [['/fiestas/Agosto', '/fiestas/agosto'], ['/comarca/La-Armu%C3%B1a', '/comarca/la-armuna'], ['/comarca/socampana', '/pueblo/ciudad-rodrigo']]) {
      const r = await pedir(u)
      assert.deepStrictEqual([r.status, r.headers.get('location')], [301, a])
    }
    for (const u of ['/fiestas/brumario', '/comarca/nada', '/comarca/%3Cscript%3E']) {
      const r = await pedir(u)
      assert.strictEqual(r.status, 404)
      const html = await r.text()
      assert.match(html, /noindex/)
      assert.doesNotMatch(html, /<script>/)
    }
  } finally {
    server.close()
  }
})
