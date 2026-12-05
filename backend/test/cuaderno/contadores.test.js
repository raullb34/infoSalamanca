// Contadores de agua: consumo entre lecturas y por año natural, unidades, contador cambiado, permisos y reintentos.
// Datos inventados.
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const { memoryStore } = require('../../src/services/cuaderno/store')
const { createRouter } = require('../../src/routes/cuaderno')
const { consumos } = require('../../src/services/cuaderno/contadores')

test('consumo por tramos y por año natural (lo que cruza el 1 de enero se reparte por días)', () => {
  const r = consumos({ unidad: 'm3', lecturas: [
    { fecha: '2026-04-01', valor: 1000 }, { fecha: '2026-07-01', valor: 4000 },
    { fecha: '2026-12-22', valor: 5000 }, { fecha: '2027-01-11', valor: 6000 }
  ] })
  assert.deepStrictEqual(r.tramos.map(t => t.m3), [3000, 1000, 1000])
  // 22-dic → 11-ene: 20 días, 10 en 2026 y 10 en 2027
  assert.strictEqual(r.porAño[2026], 4500)
  assert.strictEqual(r.porAño[2027], 500)
  assert.strictEqual(r.ultima.valor, 6000)
})

test('contador en litros y contador cambiado', () => {
  const l = consumos({ unidad: 'litros', lecturas: [{ fecha: '2026-05-01', valor: 0 }, { fecha: '2026-06-01', valor: 250000 }] })
  assert.strictEqual(l.porAño[2026], 250)
  const c = consumos({ unidad: 'm3', lecturas: [{ fecha: '2026-05-01', valor: 900 }, { fecha: '2026-06-01', valor: 20 }, { fecha: '2026-07-01', valor: 120 }] })
  assert.strictEqual(c.tramos[0].m3, null)
  assert.strictEqual(c.porAño[2026], 100)
  assert.ok(/menor/.test(c.avisos[0]))
})

const square = (x, y, d) => ({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] })
const fuente = async (ine) => (ine !== '37022' ? null : {
  municipio: { ine: '37022', catastro: '37022', nombre: 'Aldeaseca de la Frontera' }, campaña: 2026,
  fuente: { datos: 'SIGPAC 2026', fechaReferencia: '2025-12-15' },
  features: [{ type: 'Feature', geometry: square(-5.2, 40.94, 0.003), properties: { agr: 0, zona: 0, pol: 501, par: 1, rec: 1, uso: 'TA', sup: 84000, reg: 100, cat: null } }]
})

test('contadores por HTTP: alta en una tierra, lecturas sin duplicar, resumen y permisos', async () => {
  const app = express()
  app.use('/api/cuaderno', createRouter({ store: memoryStore(), fuente, needsDb: false, now: () => new Date('2026-12-05T10:00:00Z') }))
  const s = await new Promise(r => { const x = app.listen(0, () => r(x)) })
  const base = `http://127.0.0.1:${s.address().port}/api/cuaderno`
  const client = () => {
    let cookie = ''
    return async (path, { method = 'GET', body } = {}) => {
      const res = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { 'X-Cuaderno': '1' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined })
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]
      return { status: res.status, data: await res.json() }
    }
  }
  try {
    const yo = client()
    const otro = client()
    await yo('/cuenta/registro', { method: 'POST', body: { email: 'a@ejemplo.es', password: 'una-clave-larga', nombre: 'A' } })
    await otro('/cuenta/registro', { method: 'POST', body: { email: 'b@ejemplo.es', password: 'otra-clave-larga', nombre: 'B' } })
    const ex = (await yo('/explotaciones', { method: 'POST', body: { nombre: 'Mía' } })).data
    const E = `/explotaciones/${ex._id}`
    const r1 = (await yo(`${E}/recintos`, { method: 'POST', body: { ine: '37022', ref: { pol: 501, par: 1, rec: 1 } } })).data

    assert.strictEqual((await yo(`${E}/contadores`, { method: 'POST', body: { nombre: '' } })).status, 400)
    assert.strictEqual((await yo(`${E}/contadores`, { method: 'POST', body: { nombre: 'Pozo', recintoIds: ['no-es-mia'] } })).status, 400)
    const c = (await yo(`${E}/contadores`, { method: 'POST', body: { nombre: 'Pozo', numeroSerie: 'X-1', recintoIds: [r1._id] } })).data
    assert.strictEqual(c.unidad, 'm3')
    const L = `${E}/contadores/${c._id}/lecturas`
    await yo(L, { method: 'POST', body: { id: 'l1', fecha: '2026-04-01', valor: 1200 } })
    // El mismo id dos veces (reintento sin cobertura) no duplica
    await yo(L, { method: 'POST', body: { id: 'l2', fecha: '2026-09-30', valor: 5450.5 } })
    const r = await yo(L, { method: 'POST', body: { id: 'l2', fecha: '2026-09-30', valor: 5450.5 } })
    assert.strictEqual(r.data.contador.lecturas.length, 2)
    assert.strictEqual(r.data.contador.resumen.porAño[2026], 4250.5)
    // Fecha futura y valor sin sentido
    assert.strictEqual((await yo(L, { method: 'POST', body: { fecha: '2027-03-01', valor: 6000 } })).status, 400)
    assert.strictEqual((await yo(L, { method: 'POST', body: { fecha: '2026-10-01', valor: -3 } })).status, 400)
    // Con lecturas no se cambia la unidad
    assert.strictEqual((await yo(`${E}/contadores/${c._id}`, { method: 'PATCH', body: { unidad: 'litros' } })).status, 400)
    const lista = (await yo(`${E}/contadores`)).data
    assert.strictEqual(lista.length, 1)
    assert.strictEqual(lista[0].resumen.ultima.valor, 5450.5)
    // Borrar una lectura
    assert.strictEqual((await yo(`${L}/l1`, { method: 'DELETE' })).data.contador.lecturas.length, 1)
    // Otra cuenta no lo ve ni escribe
    assert.strictEqual((await otro(`${E}/contadores`)).status, 404)
    assert.strictEqual((await otro(L, { method: 'POST', body: { fecha: '2026-10-01', valor: 6000 } })).status, 404)
    assert.strictEqual((await yo(`${E}/contadores/${c._id}`, { method: 'DELETE' })).status, 200)
    assert.strictEqual((await yo(`${E}/contadores`)).data.length, 0)
  } finally { s.close() }
})
