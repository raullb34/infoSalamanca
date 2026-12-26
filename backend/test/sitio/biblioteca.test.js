// /pueblo/:slug/biblioteca: el catálogo de la biblioteca, y sus enlaces en la página del pueblo, la ficha y el sitemap
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const cheerio = require('cheerio')
const { createRouter, _test: { paginaBiblioteca } } = require('../../src/routes/biblioteca')
const { paginaPueblo } = require('../../src/routes/pueblo')._test
const { BIBLIOTECAS, bibliotecaDe } = require('../../src/helpers/bibliotecas')
const { sitemapXml } = require('../../src/routes/sitio')._test
const { servidoFueraDeApi } = require('../../src/routes/sitio')
const { municipios: MUNICIPIOS } = require('../../src/data/municipios-salamanca.json')

const BASE = 'https://infosalamanca.info'
const URL_ALDEASECA = '/pueblo/aldeaseca-de-la-frontera/biblioteca'
const pueblo = (slug) => cheerio.load(paginaPueblo(MUNICIPIOS.find(m => m.slug === slug), { base: BASE }))

test('los datos: cada libro con título, materia y números válidos', () => {
  for (const b of BIBLIOTECAS.values()) {
    for (const l of b.libros) {
      assert.ok(l.t && l.m && l.n.length, JSON.stringify(l))
      for (const n of l.n) assert.ok(n === null || (Number.isInteger(n) && n > 0 && n <= b.ultimo), JSON.stringify(l))
    }
  }
})

test('la página: cabecera propia, todos los libros en el HTML y nada de fuera', () => {
  const b = bibliotecaDe('37022')
  const html = paginaBiblioteca(b, { base: BASE })
  const $ = cheerio.load(html)
  assert.strictEqual($('h1').text(), 'Biblioteca de Aldeaseca de la Frontera')
  assert.strictEqual($('link[rel=canonical]').attr('href'), BASE + URL_ALDEASECA)
  assert.strictEqual($('#list li').length, b.libros.length)
  assert.doesNotMatch(html, /<!--[A-Z]+-->|\/\*(DATOS|ULTIMO|BLANCO)\*\/|undefined|googleapis/)
  assert.doesNotThrow(() => new Function($('script').last().html())) // eslint-disable-line no-new-func
  JSON.parse($('script[type="application/ld+json"]').html())
})

test('un título con HTML sale escapado, también dentro del script', () => {
  const b = { ...bibliotecaDe('37022'), libros: [{ t: '</script><b>$&', a: '', m: 'X', i: '', n: [1] }] }
  const $ = cheerio.load(paginaBiblioteca(b, { base: BASE }))
  assert.strictEqual($('#list strong').text(), '</script><b>$&')
  assert.strictEqual($('#list b').length, 0)
})

test('se llega desde la página del pueblo y desde el sitemap, y se puede indexar', () => {
  const $ = pueblo('aldeaseca-de-la-frontera')
  assert.strictEqual($(`#biblioteca a[href="${URL_ALDEASECA}"]`).length, 1)
  assert.strictEqual($('.indice a[href="#biblioteca"]').length, 1)
  assert.strictEqual(pueblo('la-alberca')('#biblioteca').length, 0)
  assert.ok(sitemapXml(BASE).includes(`<loc>${BASE}${URL_ALDEASECA}</loc>`))
  assert.ok(servidoFueraDeApi(`/sitio${URL_ALDEASECA}`))
})

test('la ruta: 200 con catálogo; sin él, a la página del pueblo', async () => {
  const s = express().use('/api', createRouter({ env: { PUBLIC_URL: BASE } })).listen(0)
  try {
    const pedir = (u) => fetch(`http://127.0.0.1:${s.address().port}/api/sitio${u}`, { redirect: 'manual' })
    assert.strictEqual((await pedir(URL_ALDEASECA)).status, 200)
    const r = await pedir('/pueblo/la-alberca/biblioteca')
    assert.deepStrictEqual([r.status, r.headers.get('location')], [302, '/pueblo/la-alberca'])
  } finally { s.close() }
})
