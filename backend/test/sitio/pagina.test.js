// /api/sitio/pagina: la portada y las fichas (/?pueblo=…) con su título, su canónica y su texto para Google
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const cheerio = require('cheerio')
const { createRouter, _test: { pagina, cercanos } } = require('../../src/routes/pagina')
const { municipios: MUNICIPIOS } = require('../../src/data/municipios-salamanca.json')

const BASE = 'https://infosalamanca.info'
// Como el index.html que genera Vite
const INDEX = '<!DOCTYPE html>\n<html lang="es">\n<head>\n<meta charset="UTF-8">\n<title>Mapa Interactivo de Salamanca</title>\n' +
  '<script type="module" crossorigin src="/assets/main-1.js"></script>\n</head>\n<body>\n<div id="app"></div>\n</body>\n</html>'

const abrir = (query) => cheerio.load(pagina(INDEX, { base: BASE, query }))

test('ficha: su título, su descripción, su canónica y su nombre en un h1', () => {
  const $ = abrir({ pueblo: '37001' })
  assert.strictEqual($('title').text(), 'Abusejo (Salamanca): fiestas, tiempo y qué ver')
  assert.strictEqual($('link[rel=canonical]').attr('href'), `${BASE}/?pueblo=37001`)
  assert.match($('meta[name=description]').attr('content'), /^Fiestas, agenda de eventos, el tiempo y qué ver en Abusejo \(Salamanca\)/)
  assert.strictEqual($('#app h1').text(), 'Abusejo')
  assert.match($('#app p').first().text(), /148 habitantes/)
  assert.strictEqual($('script[type=module]').length, 1, 'el JavaScript de la web sigue ahí')
})

test('ficha: enlaza los pueblos más cercanos (de verdad cercanos) y la portada', () => {
  const $ = abrir({ pueblo: '37001' })
  const enlaces = $('#app li a').map((i, a) => $(a).attr('href')).get()
  assert.strictEqual(enlaces.length, 8)
  for (const h of enlaces) assert.match(h, /^\/\?pueblo=37\d{3}$/)
  assert.ok(!enlaces.includes('/?pueblo=37001'), 'no se enlaza a sí misma')
  const abusejo = MUNICIPIOS.find(m => m.ine === '37001')
  for (const o of cercanos(abusejo, MUNICIPIOS)) assert.ok(o.km < 30, `${o.name} a ${o.km} km`)
  assert.ok($('#app a[href="/"]').length === 1)
})

test('ficha: una canónica por pueblo, aunque la URL traiga más parámetros', () => {
  const $ = abrir({ pueblo: '37274', utm_source: 'whatsapp' })
  assert.strictEqual($('link[rel=canonical]').attr('href'), `${BASE}/?pueblo=37274`)
  assert.strictEqual($('link[rel=canonical]').length, 1)
})

test('portada: canónica a /, descripción y un enlace a cada uno de los 362 pueblos', () => {
  for (const query of [{}, { utm_source: 'x', fbclid: 'y' }]) {
    const $ = abrir(query)
    assert.strictEqual($('title').text(), 'Mapa Interactivo de Salamanca')
    assert.strictEqual($('link[rel=canonical]').attr('href'), `${BASE}/`)
    assert.ok($('meta[name=description]').attr('content'))
    const enlaces = new Set($('#app li a').map((i, a) => $(a).attr('href')).get())
    assert.strictEqual(enlaces.size, 362)
  }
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
    assert.match(await r.text(), /<title>Abusejo \(Salamanca\)/)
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
