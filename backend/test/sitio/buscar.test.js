// El buscador de la barra (frontend/src/utils/buscar.js) con la lista que le da /api/towns/list
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const fs = require('fs')
const path = require('path')

test('se encuentra cada pueblo por su nombre, sin tildes y sin artículo', async () => {
  const app = express()
  app.use('/api/towns', require('../../src/routes/municipios'))
  const server = app.listen(0)
  const { data } = await fetch(`http://127.0.0.1:${server.address().port}/api/towns/list`).then(r => r.json()).finally(() => server.close())
  assert.strictEqual(data.length, 362)
  assert.ok(data.every(m => m.name && /^37\d{3}$/.test(m.id)))
  const src = fs.readFileSync(path.join(__dirname, '../../../frontend/src/utils/buscar.js'), 'utf8')
  const { buscarMunicipios } = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`)
  const primero = (q) => buscarMunicipios(data, q)[0]?.name
  for (const [q, nombre] of [['La Alberca', 'La Alberca'], ['alberca', 'La Alberca'], ['alberca, la', 'La Alberca'], ['bejar', 'Béjar'], ['BÉJAR', 'Béjar'],
    ['salamanca', 'Salamanca'], ['penaranda', 'Peñaranda de Bracamonte'], ['fuenteliante', 'Fuenteliante'], ['37107', 'Ciudad Rodrigo']]) {
    assert.strictEqual(primero(q), nombre, q)
  }
  for (const m of data) assert.ok(buscarMunicipios(data, m.name).slice(0, 10).some(x => x.id === m.id), m.name)
  assert.deepStrictEqual(buscarMunicipios(data, 'zzz'), [])
  assert.deepStrictEqual(buscarMunicipios(data, '  '), [])
})
