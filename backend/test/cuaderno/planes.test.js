// Plan PAC por HTTP (routes/cuaderno + services/cuaderno/planes): la misma cuenta en dos teléfonos, «Mis dispositivos»,
// líneas por parte de tierra, conflicto entre teléfonos, la campaña pasada como historial y permisos. Datos inventados.
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const { memoryStore } = require('../../src/services/cuaderno/store')
const { createRouter } = require('../../src/routes/cuaderno')

const square = (x, y, d) => ({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] })
const rec = (par, sup, reg) => ({ type: 'Feature', geometry: square(-5.2 + par * 0.01, 40.94, 0.003), properties: { agr: 0, zona: 0, pol: 501, par, rec: 1, uso: 'TA', sup, reg, cat: null } })
const fuente = async (ine) => (ine !== '37022' ? null : {
  municipio: { ine: '37022', catastro: '37022', nombre: 'Aldeaseca de la Frontera' }, campaña: 2026,
  fuente: { datos: 'SIGPAC 2026', fechaReferencia: '2025-12-15' },
  features: [rec(1, 100000, 0), rec(2, 50000, 100)]
})

async function server() {
  const app = express()
  app.use('/api/cuaderno', createRouter({ store: memoryStore(), fuente, needsDb: false }))
  const s = await new Promise(r => { const x = app.listen(0, () => r(x)) })
  const base = `http://127.0.0.1:${s.address().port}/api/cuaderno`
  const client = (ua) => {
    let cookie = ''
    return async (path, { method = 'GET', body } = {}) => {
      const res = await fetch(base + path, { method, headers: { 'User-Agent': ua, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { 'X-Cuaderno': '1' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined })
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]
      return { status: res.status, data: await res.json() }
    }
  }
  return { s, client }
}

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

test('Plan PAC: dos teléfonos con la misma cuenta, conflicto, historial y permisos', async () => {
  const { s, client } = await server()
  try {
    const movil1 = client(ANDROID)
    const movil2 = client(IPHONE)
    const otro = client(ANDROID)
    const cuenta = { email: 'agricultor@ejemplo.es', password: 'una-clave-larga', nombre: 'Agricultor' }
    assert.strictEqual((await movil1('/cuenta/registro', { method: 'POST', body: cuenta })).status, 200)
    assert.strictEqual((await movil2('/cuenta/entrar', { method: 'POST', body: cuenta })).status, 200)
    await otro('/cuenta/registro', { method: 'POST', body: { email: 'otro@ejemplo.es', password: 'otra-clave-larga', nombre: 'Otro' } })

    // Mis dispositivos: las dos sesiones, con su nombre; la de este teléfono, la primera
    const ses = (await movil1('/cuenta/sesiones')).data
    assert.strictEqual(ses.length, 2)
    assert.strictEqual(ses[0].esta, true)
    assert.strictEqual(ses[0].dispositivo, 'Android · Chrome')
    assert.ok(ses.some(x => x.dispositivo === 'iPhone · Safari'))

    const ex = (await movil1('/explotaciones', { method: 'POST', body: { nombre: 'Mi explotación' } })).data
    const E = `/explotaciones/${ex._id}`
    const r1 = (await movil1(`${E}/recintos`, { method: 'POST', body: { ine: '37022', ref: { pol: 501, par: 1, rec: 1 } } })).data
    const r2 = (await movil2(`${E}/recintos`, { method: 'POST', body: { ine: '37022', ref: { pol: 501, par: 2, rec: 1 } } })).data

    // Catálogo con sinónimos
    const cat = (await movil1('/catalogo/cultivos')).data
    assert.ok(cat.find(c => c.id === 'veza').sinonimos.includes('arritas'))

    // Campaña pasada (historial): cebada en las dos tierras
    await movil1(`${E}/planes/2026/lineas/h1`, { method: 'PUT', body: { recintoId: r1._id, superficie: 100000, cultivo: 'cebada' } })
    await movil1(`${E}/planes/2026/lineas/h2`, { method: 'PUT', body: { recintoId: r2._id, superficie: 50000, cultivo: 'cebada', regimen: 'regadio' } })

    // 2027: la tierra 1 en dos partes (veza y cebada, como en una hoja de la PAC; «arritas» = veza)
    const a = await movil1(`${E}/planes/2027/lineas/p1`, { method: 'PUT', body: { recintoId: r1._id, superficie: 40000, cultivo: 'arritas', seguro: { decision: 'no' } } })
    assert.strictEqual(a.status, 200)
    assert.strictEqual(a.data.linea.cultivo, 'veza')
    await movil2(`${E}/planes/2027/lineas/p2`, { method: 'PUT', body: { recintoId: r1._id, superficie: 60000, cultivo: 'cebada', seguro: { decision: 'si' } } })
    // Pasarse de la superficie de la tierra
    const demasiado = await movil1(`${E}/planes/2027/lineas/p3`, { method: 'PUT', body: { recintoId: r1._id, superficie: 5000, cultivo: 'trigo' } })
    assert.strictEqual(demasiado.status, 400)
    assert.ok(/suman/.test(demasiado.data.error))
    // Cultivo desconocido
    assert.strictEqual((await movil1(`${E}/planes/2027/lineas/p9`, { method: 'PUT', body: { recintoId: r2._id, superficie: 1000, cultivo: 'kiwi' } })).status, 400)

    // Conflicto: el iPhone cambia p1 sobre la versión 1 después de que el Android la cambiara
    const v2 = await movil1(`${E}/planes/2027/lineas/p1`, { method: 'PUT', body: { recintoId: r1._id, superficie: 40000, cultivo: 'veza', seguro: { decision: 'si' }, version: 1 } })
    assert.strictEqual(v2.data.linea.version, 2)
    const choque = await movil2(`${E}/planes/2027/lineas/p1`, { method: 'PUT', body: { recintoId: r1._id, superficie: 40000, cultivo: 'girasol', version: 1 } })
    assert.strictEqual(choque.status, 409)
    assert.strictEqual(choque.data.conflicto.actual.seguro.decision, 'si')

    // Lo que se piensa echar: herbicida y abono por hectárea
    const ins = await movil1(`${E}/planes/2027/lineas/p1`, { method: 'PUT', body: { recintoId: r1._id, superficie: 40000, cultivo: 'veza', seguro: { decision: 'si' }, version: 2,
      insumos: [{ id: 'i1', tipo: 'abono', producto: 'Complejo 8-15-15', dosis: 300, unidad: 'kg/ha' }, { id: 'i2', tipo: 'herbicida', producto: 'Herbicida de presiembra', dosis: '1.5', unidad: 'l/ha' }, { tipo: 'nada', producto: '' }] } })
    assert.strictEqual(ins.status, 200)
    assert.deepStrictEqual(ins.data.linea.insumos.map(x => [x.tipo, x.dosis, x.unidad]), [['abono', 300, 'kg/ha'], ['herbicida', 1.5, 'l/ha']])
    assert.strictEqual((await movil1(`${E}/planes/2027/lineas/p1`, { method: 'PUT', body: { recintoId: r1._id, superficie: 40000, cultivo: 'veza', version: 3, insumos: [{ producto: 'x', dosis: -1 }] } })).status, 400)
    // Con la campaña pasada apuntada, el plan trae una propuesta de qué sembrar
    const conProp = (await movil1(`${E}/planes/2027`)).data
    assert.ok(conProp.propuesta && conProp.propuesta.tipos.secano)

    // Una parte dibujada: la mitad oeste de la tierra 2; la superficie sale del dibujo
    const x0 = -5.2 + 2 * 0.01
    const mitad = { type: 'Polygon', coordinates: [[[x0, 40.94], [x0 + 0.0015, 40.94], [x0 + 0.0015, 40.943], [x0, 40.943], [x0, 40.94]]] }
    const dib = await movil1(`${E}/planes/2028/lineas/g1`, { method: 'PUT', body: { recintoId: r2._id, superficie: 1, cultivo: 'girasol', geometria: mitad } })
    assert.strictEqual(dib.status, 200)
    assert.ok(Math.abs(dib.data.linea.superficie - 42050) < 200, String(dib.data.linea.superficie))
    assert.strictEqual(dib.data.linea.geometria.type, 'Polygon')
    const lejos = { type: 'Polygon', coordinates: [[[-4, 41], [-3.99, 41], [-3.99, 41.01], [-4, 41]]] }
    assert.strictEqual((await movil1(`${E}/planes/2028/lineas/g2`, { method: 'PUT', body: { recintoId: r2._id, cultivo: 'trigo', geometria: lejos } })).status, 400)
    assert.strictEqual((await movil1(`${E}/planes/2028/lineas/g3`, { method: 'PUT', body: { recintoId: r2._id, cultivo: 'trigo', geometria: { type: 'Point', coordinates: [0, 0] } } })).status, 400)

    // Regadío en la tierra 2 (con coeficiente) y ecorregímenes
    await movil1(`${E}/planes/2027/lineas/p4`, { method: 'PUT', body: { recintoId: r2._id, superficie: 50000, cultivo: 'trigo', regimen: 'regadio' } })
    await movil1(`${E}/planes/2027/ecorregimenes`, { method: 'PUT', body: { secano: 'rotacion', regadio: 'rotacion' } })
    // Regadío en la tierra 1, que no tiene coeficiente: se avisa
    await movil1(`${E}/planes/2027/lineas/p2`, { method: 'PUT', body: { recintoId: r1._id, superficie: 60000, cultivo: 'cebada', regimen: 'regadio', version: 1 } })

    const { data } = await movil2(`${E}/planes/2027`)
    assert.strictEqual(data.plan.lineas.length, 3)
    assert.deepStrictEqual(data.campañas, [2028, 2027, 2026])
    const ev = data.evaluacion
    // Secano: veza 4 ha sobre cebada → rota 100 %, mejorantes y leguminosas 100 %
    assert.strictEqual(ev.tipos.secano.comprobaciones.find(c => c.id === 'rotacion').estado, 'ok')
    // Regadío: cebada sobre cebada (6 ha) + trigo sobre cebada (5 ha); sin mejorantes
    const reg = ev.tipos.regadio.comprobaciones
    assert.strictEqual(reg.find(c => c.id === 'mejorantes').estado, 'falla')
    assert.ok(reg.find(c => c.id === 'mejorantes').candidatos.length)
    assert.ok(data.avisosLinea.p2.some(t => /coeficiente de regadío/.test(t)))
    assert.ok(!data.avisosLinea.p4)

    // Borrar con versión vieja: conflicto; con la buena, se borra
    assert.strictEqual((await movil1(`${E}/planes/2027/lineas/p4?version=9`, { method: 'DELETE' })).status, 409)
    assert.strictEqual((await movil1(`${E}/planes/2027/lineas/p4?version=1`, { method: 'DELETE' })).status, 200)

    // Una parte de la tierra 2 es de otra persona: no cuenta en mi PAC; con su código, a ella le aparece
    const codigoOtro = (await otro('/cuenta')).data.usuario.codigo
    assert.strictEqual((await movil1(`${E}/planes/2027/lineas/x1`, { method: 'PUT', body: { recintoId: r2._id, superficie: 1000, titular: { tipo: 'otro' } } })).status, 400)
    assert.strictEqual((await movil1(`${E}/planes/2027/lineas/x1`, { method: 'PUT', body: { recintoId: r2._id, superficie: 1000, titular: { tipo: 'otro', codigo: 'ZZZ999' } } })).status, 400)
    const ajena = await movil1(`${E}/planes/2027/lineas/x1`, { method: 'PUT', body: { recintoId: r2._id, superficie: 1000, cultivo: 'trigo', titular: { tipo: 'otro', codigo: codigoOtro.toLowerCase() } } })
    assert.strictEqual(ajena.status, 200)
    assert.strictEqual(ajena.data.linea.titular.nombre, 'Otro')
    const conAjena = (await movil1(`${E}/planes/2027`)).data
    assert.ok(!conAjena.evaluacion.lineas.x1, 'lo de otra persona no se evalúa')
    const compartidas = (await otro('/cuenta/partes-compartidas')).data
    assert.strictEqual(compartidas.length, 1)
    assert.strictEqual(compartidas[0].de, 'Agricultor')
    assert.strictEqual(compartidas[0].superficie, 1000)
    assert.deepStrictEqual(compartidas[0].ref, { agr: 0, zona: 0, pol: 501, par: 2, rec: 1 })
    assert.strictEqual((await movil1('/cuenta/partes-compartidas')).data.length, 0)

    // Otra cuenta: no ve ni escribe
    assert.strictEqual((await otro(`${E}/planes/2027`)).status, 404)
    assert.strictEqual((await otro(`${E}/planes/2027/lineas/x`, { method: 'PUT', body: { recintoId: r1._id, superficie: 1, cultivo: 'trigo' } })).status, 404)

    // Cerrar la sesión del iPhone desde el Android
    const iphone = (await movil1('/cuenta/sesiones')).data.find(x => !x.esta)
    assert.strictEqual((await movil1(`/cuenta/sesiones/${iphone.id}`, { method: 'DELETE' })).status, 200)
    assert.strictEqual((await movil2(`${E}/planes/2027`)).status, 401)
    // No se puede cerrar la sesión de otra cuenta
    const suya = (await otro('/cuenta/sesiones')).data[0]
    assert.strictEqual((await movil1(`/cuenta/sesiones/${suya.id}`, { method: 'DELETE' })).status, 404)
  } finally { s.close() }
})
