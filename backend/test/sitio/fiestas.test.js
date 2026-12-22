// Fiestas locales (helpers/fiestasLocales.js): con su año, y la próxima solo si se sabe o se puede prever
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const f = require('../../src/helpers/fiestasLocales')

const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
const dia = (fecha, nombre) => ({ fecha, ...(nombre ? { nombre } : {}) })

test('Pascua', () => {
  assert.deepStrictEqual([2024, 2025, 2026, 2027].map(y => iso(f.pascua(y))), ['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28'])
})

test('próxima: la publicada es confirmada; pasada esa, solo se prevé lo que se repite', () => {
  const towns = {
    fija: [dia('2024-05-04'), dia('2025-05-04'), dia('2026-05-04', 'Santa Cruz')],
    lunesPascua: [dia('2024-04-01'), dia('2025-04-21'), dia('2026-04-06')],
    movil: [dia('2024-08-16'), dia('2025-08-18'), dia('2026-08-17')],
    findeSemana: [dia('2024-05-01'), dia('2025-05-01'), dia('2026-05-01')], // el 1 de mayo de 2027 es sábado
    unSoloAño: [dia('2026-05-04')],
    antigua: [dia('2023-05-04'), dia('2024-05-04')]
  }
  assert.deepStrictEqual(f.proxima('fija', '2026-05-04', towns), { fecha: '2026-05-04', texto: 'lunes 4 de mayo', nombre: 'Santa Cruz', confirmada: true })
  assert.deepStrictEqual(f.proxima('fija', '2026-05-05', towns), { fecha: '2027-05-04', texto: 'martes 4 de mayo', nombre: 'Santa Cruz', confirmada: false })
  assert.strictEqual(f.proxima('lunesPascua', '2026-12-22', towns).fecha, '2027-03-29')
  for (const p of ['movil', 'findeSemana', 'unSoloAño', 'antigua']) assert.strictEqual(f.proxima(p, '2026-12-22', towns), null, p)
  // Ya en enero, sin los datos del año
  assert.strictEqual(f.proxima('fija', '2027-01-10', towns).fecha, '2027-05-04')
})

test('resumen: dice de qué año son y qué falta por saber', () => {
  const alberca = f.resumen('37010', '2026-12-22')
  assert.deepStrictEqual([alberca.año, alberca.texto], [2026, '6 de abril y 17 de agosto'])
  assert.strictEqual(alberca.proxima.confirmada, false)
  assert.match(alberca.nota, /previsión.*2027 aún no están publicadas/)
  assert.match(f.resumen('37274', '2026-12-22').nota, /Las de 2026 no están en los datos de la Junta/)
  assert.strictEqual(f.resumen('37010', '2026-05-01').nota, null)
  assert.match(f.resumen('37201', '2026-12-22').nota, /Según la Diputación, sin decir de qué año/) // Montemayor del Río
  assert.strictEqual(f.resumen('37126', '2026-12-22'), null, 'Espadaña no tiene ninguna fecha')
})

test('agenda semanal: solo fechas publicadas', () => {
  const l = f.confirmadas('2026-08-15', '2026-08-18')
  assert.ok(l.some(x => x.ine === '37010' && x.fecha === '2026-08-17'))
  assert.ok(l.every(x => x.fecha >= '2026-08-15' && x.fecha <= '2026-08-18'))
  assert.deepStrictEqual(f.confirmadas('2099-01-01', '2099-12-31'), [], 'de un año sin publicar, nada, aunque se pueda prever')
})

test('las rutas: sin base de datos, con la misma forma en la lista y en el pueblo', async () => {
  const app = express()
  app.use('/api/towns', require('../../src/routes/municipios'))
  const server = app.listen(0)
  const url = `http://127.0.0.1:${server.address().port}/api/towns`
  const pedir = (r) => fetch(url + r).then(x => x.json())
  try {
    const { data } = await pedir('/all-festivals')
    assert.ok(data.length > 350)
    assert.ok(data.every(x => x.texto && x.municipality_name && !('celebration_dates' in x)))
    const uno = await pedir('/37010/festivals')
    assert.deepStrictEqual(uno.data, [data.find(x => x.cod_ine === '37010')])
    assert.deepStrictEqual((await pedir('/99999/festivals')).data, [])
    const prox = (await pedir('/upcoming-festivals?limit=5')).data
    assert.strictEqual(prox.length, 5)
    assert.ok(prox.every((x, i) => !i || x.proxima.fecha >= prox[i - 1].proxima.fecha))
  } finally {
    server.close()
  }
})
