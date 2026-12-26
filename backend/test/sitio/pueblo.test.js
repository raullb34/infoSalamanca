// /pueblo/:slug (en el backend, /api/sitio/pueblo/:slug): la página de lectura de cada pueblo
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const cheerio = require('cheerio')
const { createRouter, _test: { paginaPueblo, hitos, completa, tope } } = require('../../src/routes/pueblo')
const { fiestasDe, dias } = require('../../src/helpers/fiestasLocales')
const { nombreFiesta } = require('../../scripts/update-fiestas-junta')
const { municipios: MUNICIPIOS } = require('../../src/data/municipios-salamanca.json')

const BASE = 'https://infosalamanca.info'
const datos = {
  comarcas: require('../../../frontend/public/data/comarcas.json'),
  poblacion: require('../../../frontend/public/data/poblacion.json'),
  emblemas: require('../../../frontend/public/assets/emblems.json')
}
const HOY = new Date('2026-12-22T12:00:00Z')
const abrir = (slug, mas = {}) => cheerio.load(paginaPueblo(MUNICIPIOS.find(m => m.slug === slug), { base: BASE, datos, hoy: HOY, ...mas }))

test('las 362 páginas: cabecera propia, texto suficiente, sin huecos y con enlaces que existen', () => {
  const titulos = new Set()
  const descripciones = new Set()
  const slugs = new Set(MUNICIPIOS.map(m => m.slug))
  for (const m of MUNICIPIOS) {
    const $ = abrir(m.slug)
    titulos.add($('title').text())
    descripciones.add($('meta[name=description]').attr('content'))
    assert.strictEqual($('h1').text(), m.name)
    assert.strictEqual($('link[rel=canonical]').attr('href'), `${BASE}/pueblo/${m.slug}`)
    assert.strictEqual($(`a.boton[href="/?pueblo=${m.ine}"]`).length, 1)
    const texto = $('main').text()
    assert.doesNotMatch(texto, /\b(undefined|NaN|null)\b|\[object/, m.name)
    const n = texto.split(/\s+/).length
    assert.ok(n >= 200, `${m.name}: ${n} palabras`)
    $('a[href^="/pueblo/"]').not('#biblioteca a').each((i, a) => assert.ok(slugs.has($(a).attr('href').slice(8)), `${m.name} → ${$(a).attr('href')}`))
    $('.indice a').each((i, a) => assert.strictEqual($($(a).attr('href')).length, 1, `${m.name}: ${$(a).attr('href')}`))
    JSON.parse($('script[type="application/ld+json"]').html())
  }
  assert.strictEqual(titulos.size, 362)
  assert.strictEqual(descripciones.size, 362)
})

test('la capital no es «Salamanca (Salamanca)»', () => {
  const $ = abrir('salamanca')
  assert.strictEqual($('title').text(), 'Salamanca: fiestas, historia y qué ver')
  assert.match($('main').text(), /Salamanca es la capital de la provincia de Salamanca\. Tiene/)
})

test('fiestas: siempre con su año, y dice si cambian de día', () => {
  const alberca = abrir('la-alberca')
  assert.match(alberca('#fiestas').text(), /en 2026 fueron el 6 de abril y el 17 de agosto/)
  assert.match(alberca('#fiestas').text(), /No caen siempre igual/)
  assert.match(alberca('#fiestas tbody tr').eq(1).text(), /^2025lunes 21 de abril/)
  // La capital no está en los datos de 2026: se dice, y no se dan los de 2025 por buenos
  assert.match(abrir('salamanca')('#fiestas').text(), /en 2025 fueron el 12 de junio y el 8 de septiembre.*Los de 2026 no están/)
  assert.match(abrir('la-alberca', { hoy: new Date('2026-05-01T12:00:00Z') })('#fiestas').text(), /en 2026 son el/)
})

test('fiestas: años, días del mismo mes y nombres de la Junta', () => {
  const f = fiestasDe('1', { 1: [{ fecha: '2025-09-07' }, { fecha: '2026-09-07', nombre: 'X' }, { fecha: '2026-09-08' }] })
  assert.deepStrictEqual(f.map(a => a.año), [2026, 2025])
  assert.strictEqual(dias(f[0].dias), '7 y 8 de septiembre')
  assert.strictEqual(f[0].dias[0].semana, 'lunes')
  assert.strictEqual(nombreFiesta('NTRA. SRA. DE LA ASUNCIÓN'), 'Nuestra Señora de la Asunción')
  assert.strictEqual(nombreFiesta('SAN FABIÁN'), 'San Fabián')
  assert.strictEqual(nombreFiesta('FIESTA LOCAL'), null)
})

test('historia: un hecho contado por dos fuentes sale una vez, y las frases cortadas se completan', () => {
  const t = {
    wikipedia: { paragraphs: ['Antes. En 1434 se halló la imagen de la Virgen de la Peña de Francia, que atrajo a muchos peregrinos. Después.'] },
    events: [
      { year: 1650, source: 'ayuntamiento', text: 'En 1650 el pueblo levantó una iglesia dedicada a san Pedro.' },
      { year: 1434, source: 'wikipedia', text: 'En 1434 se halló la imagen de la Virgen de la Peña de Francia, que…' },
      { year: 1650, source: 'wikipedia', text: 'En 1650 el pueblo levantó la iglesia dedicada a san Pedro.' },
      { year: 1500, source: 'jcyl', text: 'Lo que ya dice el monumento.' }
    ]
  }
  const h = hitos(t)
  assert.deepStrictEqual(h.map(e => [e.year, e.source]), [[1434, 'wikipedia'], [1650, 'wikipedia']])
  assert.match(h[0].texto, /que atrajo a muchos peregrinos\.$/)
  assert.strictEqual(completa('Sin párrafo que la complete…'), 'Sin párrafo que la complete…')
})

test('lo que es de otros lleva su licencia', () => {
  const t = abrir('la-alberca')('.fuentes').text()
  assert.match(t, /Wikipedia, CC BY-SA 4\.0/)
  assert.match(t, /Junta de Castilla y León, CC BY 4\.0/)
  assert.match(t, /Escudo: .*CC BY-SA 3\.0/)
})

test('anuncio: solo con el bloque configurado, uno, y después de texto', () => {
  assert.strictEqual(abrir('la-alberca')('.adsbygoogle').length, 0)
  assert.doesNotMatch(abrir('la-alberca').html(), /googlesyndication/)
  const $ = abrir('la-alberca', { ads: { client: 'ca-pub-1234567890123456', slots: { pueblo: '1234567890' } } })
  assert.strictEqual($('.adsbygoogle').length, 1)
  assert.strictEqual($('.ad').prevAll('section').length, 2)
})

test('población: sin censos ni comarca (el frontend no responde) la página sale igual', () => {
  const $ = abrir('la-alberca', { datos: {} })
  assert.match($('#poblacion').text(), /más poblado de los 362 municipios/)
  assert.strictEqual($('.grafica').length, 0)
  assert.deepStrictEqual([9, 10, 1976, 160000].map(tope), [10, 10, 2000, 200000])
})

test('la ruta: 200, 301 a la buena y 404 sin indexar', async () => {
  const app = express()
  app.use('/api', createRouter({ env: { PUBLIC_URL: BASE }, fetchImpl: async () => ({ ok: false, status: 500 }) }))
  const server = app.listen(0)
  const url = `http://127.0.0.1:${server.address().port}/api/sitio/pueblo`
  try {
    const r = await fetch(`${url}/la-alberca`)
    assert.strictEqual(r.status, 200)
    assert.match(r.headers.get('content-type'), /^text\/html/)
    for (const [mal, bien] of [['37010', 'la-alberca'], ['La-Alberca', 'la-alberca'], [encodeURIComponent('béjar'), 'bejar']]) {
      const x = await fetch(`${url}/${mal}`, { redirect: 'manual' })
      assert.deepStrictEqual([x.status, x.headers.get('location')], [301, `/pueblo/${bien}`])
    }
    const no = await fetch(`${url}/${encodeURIComponent('<script>')}`)
    assert.strictEqual(no.status, 404)
    assert.match(await no.text(), /<meta name="robots" content="noindex">/)
  } finally {
    server.close()
  }
})
