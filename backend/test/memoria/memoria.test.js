// Memoria de un pueblo (services/memoria.js), sin red: qué foto vale, el pie de foto, el orden y los errores
const test = require('node:test')
const assert = require('node:assert')
const { memoria, _test: { fromCommons, ordenar } } = require('../../src/services/memoria')

const page = (title, md = {}, ii = {}) => ({
  title,
  imageinfo: [{
    mime: 'image/jpeg', width: 2000, height: 1500, url: `https://upload/${title}`, thumburl: `https://thumb/${title}`,
    thumbwidth: 1024, thumbheight: 768, descriptionurl: `https://commons/${title}`,
    extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a>Ana</a>' }, ...md },
    ...ii
  }]
})

test('fuera mapas, escudos, licencias no libres, dibujos y fotos pequeñas', () => {
  assert.strictEqual(fromCommons(page('File:Mapa de Béjar.jpg'), 'Béjar'), null)
  assert.strictEqual(fromCommons(page('File:Escudo de Béjar.png'), 'Béjar'), null)
  assert.strictEqual(fromCommons(page('File:Gemeinde Ledesma.jpg'), 'Ledesma'), null)
  assert.strictEqual(fromCommons(page('File:Béjar.jpg', { LicenseShortName: { value: 'Copyrighted' } }), 'Béjar'), null)
  assert.strictEqual(fromCommons(page('File:Béjar.svg', {}, { mime: 'image/svg+xml' }), 'Béjar'), null)
  assert.strictEqual(fromCommons(page('File:Béjar.jpg', {}, { width: 300, height: 200 }), 'Béjar'), null)
})

test('pie de foto: la descripción si nombra el pueblo; si no, el nombre del fichero; el año y si es antigua', () => {
  const a = fromCommons(page('File:Bejar_plaza_1906.jpg', { ImageDescription: { value: 'Béjar. <b>Plaza</b> Maldonado.' }, DateTimeOriginal: { value: '1906' } }), 'Béjar')
  assert.strictEqual(a.titulo, 'Béjar. Plaza Maldonado.')
  assert.strictEqual(a.anio, 1906)
  assert.strictEqual(a.antigua, true)
  assert.strictEqual(a.autor, 'Ana')
  const b = fromCommons(page('File:Iglesia_de_La_Alberca.jpg', { ImageDescription: { value: 'This photo has been uploaded using TagzaniaBot' }, DateTimeOriginal: { value: '2012-05-01' } }), 'La Alberca')
  assert.strictEqual(b.titulo, 'Iglesia de La Alberca')
  assert.strictEqual(b.antigua, false)
})

test('orden: las antiguas de más vieja a más nueva, luego las recientes; sin repetidas', () => {
  const f = (src, anio) => ({ src, anio, antigua: anio !== null && anio < 1980 })
  const out = ordenar([f('a', 2020), f('b', 1906), f('c', null), f('d', 1868), f('b', 1906), f('e', 2023)])
  assert.deepStrictEqual(out.map(x => x.src), ['d', 'b', 'e', 'a', 'c'])
})

test('si Commons está saturado (200 con { error }), lanza el error: no hay que guardar «sin fotos»', async () => {
  const http = { get: async () => ({ data: { error: { code: 'too-busy' } } }) }
  await assert.rejects(() => memoria('37046', 'Béjar', { http, key: '' }), /too-busy/)
})

test('un pueblo sin categoría en Commons: sin fotos, sin pedir nada', async () => {
  const http = { get: async () => { throw new Error('no debería pedir nada') } }
  assert.deepStrictEqual(await memoria('37999', 'X', { http, categorias: {}, key: '' }), [])
})
