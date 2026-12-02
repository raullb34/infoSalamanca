// /api/sitio y /ads.txt: los anuncios solo salen con un ADSENSE_CLIENT válido
const test = require('node:test')
const assert = require('node:assert')
const { _test: { anuncios, adsTxt } } = require('../../src/routes/sitio')

test('sin ADSENSE_CLIENT (o con uno mal escrito), ni anuncios ni ads.txt', () => {
  assert.strictEqual(anuncios({}), null)
  assert.strictEqual(anuncios({ ADSENSE_CLIENT: 'pub-1234567890123456' }), null)
  assert.strictEqual(anuncios({ ADSENSE_CLIENT: 'ca-pub-123<script>' }), null)
  assert.strictEqual(adsTxt({}), null)
})

test('con ADSENSE_CLIENT: el cliente, solo los bloques con id válido, y el ads.txt de Google', () => {
  const env = { ADSENSE_CLIENT: ' ca-pub-1234567890123456 ', ADSENSE_SLOT_FICHA: '1234567890', ADSENSE_SLOT_CARTELES: 'abc' }
  assert.deepStrictEqual(anuncios(env), { client: 'ca-pub-1234567890123456', slots: { ficha: '1234567890' } })
  assert.strictEqual(adsTxt(env), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n')
})
