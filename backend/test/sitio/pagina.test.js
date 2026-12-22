// /api/sitio/pagina: la portada y las fichas (/?pueblo=…) con su título, su canónica y su texto para Google
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const cheerio = require('cheerio')
const { createRouter, _test: { pagina, textoPortada, cercanos, fraseCenso } } = require('../../src/routes/pagina')
const { GRUPOS } = require('../../src/routes/sitio')._test
const { municipios: MUNICIPIOS } = require('../../src/data/municipios-salamanca.json')

const BASE = 'https://infosalamanca.info'
// Como el index.html que genera Vite
const INDEX = '<!DOCTYPE html>\n<html lang="es">\n<head>\n<meta charset="UTF-8">\n<title>Mapa Interactivo de Salamanca</title>\n' +
  '<script type="module" crossorigin src="/assets/main-1.js"></script>\n</head>\n<body>\n<div id="app"></div>\n</body>\n</html>'

// Los JSON que sirve el frontend en /data/
const DATOS = {
  'comarcas.json': require('../../../frontend/public/data/comarcas.json'),
  'poblacion.json': require('../../../frontend/public/data/poblacion.json')
}
const datos = { comarcas: DATOS['comarcas.json'], poblacion: DATOS['poblacion.json'] }

const abrir = (query, conDatos = false) => cheerio.load(pagina(INDEX, { base: BASE, query, datos: conDatos ? datos : {} }))
const texto = ($) => $('#app').text()
const $h2 = ($) => $('#app h2').map((i, e) => $(e).text()).get()

test('ficha: su título, su descripción, su canónica (la página de lectura) y su nombre en un h1', () => {
  const $ = abrir({ pueblo: '37001' })
  assert.strictEqual($('title').text(), 'Abusejo (Salamanca): fiestas, tiempo y qué ver')
  assert.strictEqual($('link[rel=canonical]').attr('href'), `${BASE}/pueblo/abusejo`)
  assert.match($('meta[name=description]').attr('content'), /^Fiestas, agenda de eventos, el tiempo y qué ver en Abusejo \(Salamanca\)/)
  assert.strictEqual($('#app h1').text(), 'Abusejo')
  assert.match($('#app p').first().text(), /148 habitantes/)
  assert.strictEqual($('script[type=module]').length, 1, 'el JavaScript de la web sigue ahí')
})

test('ficha: enlaza los pueblos más cercanos (de verdad cercanos) y la portada', () => {
  const $ = abrir({ pueblo: '37001' })
  const enlaces = $('#app li a').map((i, a) => $(a).attr('href')).get()
  assert.strictEqual(enlaces.length, 8)
  for (const h of enlaces) assert.match(h, /^\/pueblo\/[a-z0-9-]+$/)
  assert.ok(!enlaces.includes('/pueblo/abusejo'), 'no se enlaza a sí misma')
  const abusejo = MUNICIPIOS.find(m => m.ine === '37001')
  for (const o of cercanos(abusejo, MUNICIPIOS)) assert.ok(o.km < 30, `${o.name} a ${o.km} km`)
  assert.ok($('#app a[href="/"]').length === 1)
  assert.strictEqual($('#app a[href="/pueblo/abusejo"]').length, 1, 'y a su página de lectura')
})

test('ficha: texto propio con comarca, distancia a la capital, censos y fiestas locales', () => {
  const $ = abrir({ pueblo: '37001' }, true)
  const t = texto($)
  assert.match(t, /Abusejo es un municipio de la comarca de Campo de Yeltes, en la provincia de Salamanca, a \d+ km de la capital\. Tiene 148 habitantes\./)
  assert.match(t, /En 1842 tenía 252 habitantes y llegó a 1058 en 1950; en el censo de 2021 eran 167, un 84 % menos que en 1950\./)
  assert.strictEqual($('#app h2').first().text(), 'Fiestas de Abusejo')
  assert.match(t, /Fiestas locales de \d{4}: \d+ (de [a-z]+ )?y \d+ de [a-z]+, según el calendario de la Junta/)
})

test('ficha: qué ver (monumentos y rutas culturales) y productores de Tierra de Sabor, solo donde los hay', () => {
  const alba = texto(abrir({ pueblo: '37008' }))
  assert.match(alba, /Qué ver en Alba de Tormes/)
  assert.match(alba, /Patrimonio de Alba de Tormes: .*Monasterio de San Leonardo/)
  assert.match(alba, /Alba de Tormes está en la ruta «Ruta Teresiana»: de Ávila a Alba de Tormes\./)
  assert.match(texto(abrir({ pueblo: '37010' })), /está en la ruta «Camino de la Peña de Francia»: de la Vía de la Plata/)
  const ahigal = texto(abrir({ pueblo: '37003' }))
  assert.match(ahigal, /Productos de Ahigal de los Aceiteros/)
  assert.match(ahigal, /con la marca Tierra de Sabor.*Aceiteros del Agueda/)
  const abusejo = abrir({ pueblo: '37001' })
  assert.deepStrictEqual($h2(abusejo), ['Fiestas de Abusejo', 'Pueblos cercanos'])
})

test('ficha: sin datos del frontend ni fiestas, sale igual sin esas frases', () => {
  const $ = abrir({ pueblo: '37126' }) // Espadaña: sin fiestas en los datos de la Junta
  const t = texto($)
  assert.match(t, /Espadaña es un municipio de la provincia de Salamanca, a \d+ km de la capital\./)
  assert.ok(!/Fiestas de/.test(t))
  assert.ok(!/censo/.test(t))
  assert.ok(!/a \d+ km de la capital/.test(texto(abrir({ pueblo: '37274' }))), 'la capital no está a X km de sí misma')
})

test('censos: si nunca tuvo tantos habitantes como ahora, lo dice', () => {
  assert.strictEqual(fraseCenso('Villamayor', { años: [1842, 1950, 2021], pop: [400, 700, 7000] }),
    'En el censo de 1842 Villamayor tenía 400 habitantes, y en el de 2021, 7000: nunca había tenido tantos.')
  assert.strictEqual(fraseCenso('X', { años: [1842, 2021], pop: [1, 2] }), '', 'con menos de tres censos no se dice nada')
})

test('ficha: una canónica por pueblo, aunque la URL traiga más parámetros', () => {
  const $ = abrir({ pueblo: '37274', utm_source: 'whatsapp' })
  assert.strictEqual($('link[rel=canonical]').attr('href'), `${BASE}/pueblo/salamanca`)
  assert.strictEqual($('link[rel=canonical]').length, 1)
})

test('portada: texto propio con las próximas fiestas, las comarcas y las rutas; todo enlaza a páginas que existen', () => {
  const $ = cheerio.load(textoPortada(MUNICIPIOS, '2026-12-22'))
  assert.strictEqual($('h1').length, 1)
  assert.deepStrictEqual($('h2').map((i, e) => $(e).text()).get(),
    ['Próximas fiestas en los pueblos', 'La provincia por comarcas', 'Pueblos con más patrimonio', 'Rutas culturales', 'De dónde salen los datos'])
  assert.match($('ul').first().text(), /^Sábado 26 de diciembre: Encinas de Arriba.*Casillas de Flores, San Mauro \(fecha prevista, sin confirmar\)/)
  $('details').remove()
  const t = $.root().text()
  assert.ok(t.split(/\s+/).length > 350, `solo ${t.split(/\s+/).length} palabras sin contar la lista`)
  assert.doesNotMatch(t, /undefined|null|NaN|\.\.|: \./)
  const existen = new Set([...GRUPOS, ...MUNICIPIOS.map(m => `/pueblo/${m.slug}`)])
  $('a').each((i, a) => assert.ok(existen.has($(a).attr('href')), $(a).attr('href')))
  for (const u of GRUPOS.filter(u => u !== '/quienes-somos')) assert.ok($(`a[href="${u}"]`).length, `falta ${u}`)
})

test('portada: canónica a /, descripción y un enlace a cada uno de los 362 pueblos', () => {
  for (const query of [{}, { utm_source: 'x', fbclid: 'y' }]) {
    const $ = abrir(query)
    assert.strictEqual($('title').text(), 'Mapa Interactivo de Salamanca')
    assert.strictEqual($('link[rel=canonical]').attr('href'), `${BASE}/`)
    assert.ok($('meta[name=description]').attr('content'))
    const enlaces = new Set($('#app #portada details li a').map((i, a) => $(a).attr('href')).get())
    assert.strictEqual(enlaces.size, 362)
  }
})

test('nombre del sitio para Google, imagen al compartir y enlace a la privacidad', () => {
  const $ = abrir({})
  const ld = JSON.parse($('script[type="application/ld+json"]').html())
  assert.deepStrictEqual([ld['@type'], ld.name, ld.url], ['WebSite', 'infoSalamanca', `${BASE}/`])
  assert.strictEqual($('meta[property="og:site_name"]').attr('content'), 'infoSalamanca')
  assert.strictEqual($('meta[property="og:image"]').attr('content'), `${BASE}/icons/web-512.png`)
  assert.ok($('#app a[href="/privacidad.html"]').length)
  // En las fichas, el nombre y la imagen sí; los datos del sitio (WebSite) solo en la portada
  const $f = abrir({ pueblo: '37022' })
  assert.strictEqual($f('meta[property="og:site_name"]').attr('content'), 'infoSalamanca')
  assert.strictEqual($f('script[type="application/ld+json"]').length, 0)
  assert.ok($f('#app a[href="/privacidad.html"]').length)
})

test('otras páginas (?carteles, ?juego, pueblo que no existe o mal escrito): el index.html tal cual', () => {
  for (const query of [{ carteles: '' }, { juego: '' }, { pueblo: '37999' }, { pueblo: '<script>' }, { tiempo: 'abusejo' }]) {
    assert.strictEqual(pagina(INDEX, { base: BASE, query }), INDEX)
  }
})

test('los nombres van escapados', () => {
  const raro = [{ ine: '37998', name: 'A<b>&"\'', lat: 40.9, lon: -5.6, poblacion: 1 }, { ine: '37997', name: 'Otro', lat: 40.91, lon: -5.6 }]
  const html = pagina(INDEX, { base: BASE, query: { pueblo: '37998' }, municipios: raro })
  assert.ok(!html.includes('<b>&"'))
  assert.strictEqual(cheerio.load(html)('#app h1').text(), 'A<b>&"\'')
})

test('la ruta: pide el index.html al frontend, lo guarda, y da 502 si no lo consigue (nginx sirve el de siempre)', async () => {
  let pedidas = 0
  let falla = false
  const fetchImpl = async (url) => {
    if (url.startsWith('http://frontend/data/')) return falla ? { ok: false, status: 500 } : { ok: true, json: async () => DATOS[url.slice(21)] }
    if (url === 'http://frontend/assets/emblems.json') return { ok: false, status: 404 } // sin escudos, lo demás sale
    pedidas++
    assert.strictEqual(url, 'http://frontend/index.html')
    if (falla) return { ok: false, status: 500 }
    return { ok: true, text: async () => INDEX }
  }
  const app = express()
  app.use('/api', createRouter({ env: { PUBLIC_URL: BASE }, fetchImpl }))
  const server = app.listen(0)
  const url = `http://127.0.0.1:${server.address().port}/api/sitio/pagina`
  try {
    const r = await fetch(`${url}?pueblo=37001`)
    assert.strictEqual(r.status, 200)
    assert.match(r.headers.get('content-type'), /^text\/html/)
    const html = await r.text()
    assert.match(html, /<title>Abusejo \(Salamanca\)/)
    assert.match(html, /comarca de Campo de Yeltes/, 'con la comarca que sirve el frontend')
    await fetch(url)
    assert.strictEqual(pedidas, 1, 'el index.html se guarda un rato')

    const app2 = express()
    falla = true
    app2.use('/api', createRouter({ env: {}, fetchImpl }))
    const s2 = app2.listen(0)
    try {
      const r2 = await fetch(`http://127.0.0.1:${s2.address().port}/api/sitio/pagina`)
      assert.strictEqual(r2.status, 502)
    } finally { s2.close() }
  } finally {
    server.close()
  }
})

test('/api/sitio/texto: el texto de la ficha para «Sobre el pueblo» de Vue, sin remitir a la ficha del mapa', async () => {
  const fetchImpl = async (url) => ({ ok: true, json: async () => DATOS[url.slice(21)] })
  const app = express()
  app.use('/api', createRouter({ env: { PUBLIC_URL: BASE }, fetchImpl }))
  const server = app.listen(0)
  const url = `http://127.0.0.1:${server.address().port}/api/sitio/texto`
  try {
    const r = await fetch(`${url}?pueblo=37001`)
    assert.strictEqual(r.status, 200)
    const { ine, nombre, html } = await r.json()
    assert.deepStrictEqual([ine, nombre], ['37001', 'Abusejo'])
    const $ = cheerio.load(html)
    assert.match($.text(), /comarca de Campo de Yeltes/)
    assert.deepStrictEqual($('h4').map((i, e) => $(e).text()).get(), ['Fiestas de Abusejo'])
    assert.strictEqual($('a[href="/pueblo/abusejo"]').length, 1, 'lleva a la página de lectura')
    assert.ok(!/ficha del mapa|En infoSalamanca lo tienes/.test(html))
    for (const q of ['37999', '<script>', '']) assert.strictEqual((await fetch(`${url}?pueblo=${encodeURIComponent(q)}`)).status, 404)
  } finally {
    server.close()
  }
})
