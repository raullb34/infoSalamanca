// Reglas de la PAC (services/cuaderno/reglas/pac.js): ecorrégimen de rotación y siembra directa (RD 1048/2022,
// arts. 36–37), flexibilización de CyL 2026/2027, espacios de biodiversidad (art. 44) y BCAM 7 (RD 1049/2022).
// Datos inventados.
const test = require('node:test')
const assert = require('node:assert')
const { evaluar, cultivo, claveBcam } = require('../../src/services/cuaderno/reglas/pac')

const HA = 10000
let n = 0
const L = (recintoId, has, cultivoId, extra = {}) => ({ id: `l${++n}`, recintoId, nombre: recintoId, superficie: has * HA, cultivo: cultivoId, regimen: 'secano', ...extra })
const comp = (r, tipo, id) => r.tipos[tipo].comprobaciones.find(c => c.id === id)

test('Catálogo: sinónimos y «cultivo distinto» de la BCAM 7', () => {
  assert.strictEqual(cultivo('arritas').id, 'veza')
  assert.strictEqual(cultivo('Vezas').id, 'veza')
  assert.strictEqual(cultivo('TRIGO').id, 'trigo_blando')
  assert.strictEqual(cultivo('nada'), null)
  // Trigo blando y duro: mismo género → mismo cultivo; cebada y trigo: distintos
  assert.strictEqual(claveBcam(cultivo('trigo_blando')), claveBcam(cultivo('trigo_duro')))
  assert.notStrictEqual(claveBcam(cultivo('trigo_blando')), claveBcam(cultivo('cebada')))
  // Vicia va por especie: veza y yeros son cultivos distintos; crucíferas también por especie
  assert.notStrictEqual(claveBcam(cultivo('veza')), claveBcam(cultivo('yeros')))
  assert.strictEqual(claveBcam(cultivo('barbecho_biodiversidad')), 'barbecho')
  assert.ok(cultivo('girasol').mejorante && !cultivo('girasol').leguminosa)
  assert.ok(cultivo('alfalfa').plurianual && cultivo('alfalfa').leguminosa)
})

test('Ecorrégimen de rotación en secano (2026, regla nacional): 50 %, 10 % mejorantes, 2,5 % leguminosas en comarca árida', () => {
  const previas = { 2025: [L('A', 10, 'cebada'), L('B', 10, 'cebada'), L('C', 10, 'trigo')] }
  const plan = { campaña: 2026, ine: '37022', ecorregimenes: { secano: 'rotacion' },
    lineas: [L('A', 10, 'trigo'), L('B', 9, 'cebada'), L('B', 1, 'veza'), L('C', 10, 'trigo')] }
  const r = evaluar(plan, previas)
  const rot = comp(r, 'secano', 'rotacion')
  // Rotan A (cebada→trigo, 10 ha) y la veza de B (1 ha): 11/30 = 36,7 % < 50 %
  assert.strictEqual(rot.estado, 'falla')
  assert.ok(Math.abs(rot.valor - 11 / 30) < 1e-9)
  assert.ok(Math.abs(rot.faltaM2 - 4 * HA) < 1)
  assert.ok(rot.candidatos.length)
  const mej = comp(r, 'secano', 'mejorantes')
  assert.strictEqual(mej.estado, 'falla') // 1/30 = 3,3 %
  assert.ok(Math.abs(mej.faltaM2 - 2 * HA) < 1)
  const leg = comp(r, 'secano', 'leguminosas')
  assert.strictEqual(leg.minimo, 0.025) // Peñaranda (anexo XVI)
  assert.strictEqual(leg.estado, 'ok') // 3,3 % ≥ 2,5 %
  assert.ok(r.avisos.some(a => /comarca agraria/.test(a)))
})

test('Castilla y León 2027: basta con rotar el 25 % y el barbecho tras leguminosa cuenta', () => {
  const previas = { 2026: [L('A', 10, 'veza'), L('B', 30, 'cebada')] }
  const lineas = [L('A', 10, 'barbecho'), L('B', 30, 'cebada')]
  const r27 = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas }, previas)
  const rot27 = comp(r27, 'secano', 'rotacion')
  assert.strictEqual(rot27.minimo, 0.25)
  assert.strictEqual(rot27.estado, 'ok') // 10/40 = 25 %
  assert.strictEqual(rot27.fuente, 'cyl2027')
  assert.ok(r27.reglas.fuentes.some(f => f.id === 'cyl2027'))
  // La misma situación con la regla nacional (2026): el barbecho tras veza no cuenta y el mínimo es el 50 %
  const previas26 = { 2025: previas[2026] }
  const r26 = evaluar({ campaña: 2026, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas }, previas26)
  const rot26 = comp(r26, 'secano', 'rotacion')
  assert.strictEqual(rot26.valor, 0)
  assert.strictEqual(rot26.estado, 'falla')
  assert.ok(/no cuenta/.test(r26.lineas[lineas[0].id].rotaMotivo))
})

test('Regadío: 5 % de leguminosas (la rebaja árida es solo para el secano)', () => {
  const previas = { 2026: [L('R1', 10, 'trigo', { regimen: 'regadio' }), L('R2', 10, 'trigo', { regimen: 'regadio' })] }
  const r = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { regadio: 'rotacion' },
    lineas: [L('R1', 10, 'cebada', { regimen: 'regadio' }), L('R2', 9.5, 'cebada', { regimen: 'regadio' }), L('R2', 0.5, 'girasol', { regimen: 'regadio' })] }, previas)
  assert.ok(r.tipos.regadio && !r.tipos.secano)
  assert.strictEqual(comp(r, 'regadio', 'rotacion').estado, 'ok')
  const mej = comp(r, 'regadio', 'mejorantes')
  assert.strictEqual(mej.estado, 'falla') // 2,5 %
  assert.ok(Math.abs(mej.faltaM2 - 1.5 * HA) < 1)
  const leg = comp(r, 'regadio', 'leguminosas')
  assert.strictEqual(leg.minimo, 0.05)
  assert.ok(Math.abs(leg.faltaM2 - 1 * HA) < 1)
})

test('Sin la campaña pasada: «faltan datos», no «falla»', () => {
  const r = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas: [L('A', 20, 'cebada'), L('B', 5, 'veza')] }, {})
  assert.strictEqual(comp(r, 'secano', 'rotacion').estado, 'faltan_datos')
  assert.strictEqual(r.bcam7.rotacion.estado, 'faltan_datos')
  assert.ok(/Falta qué hubo/.test(r.lineas[Object.keys(r.lineas)[0]].consejos[0]))
})

test('Plurianual: la alfalfa que sigue no cuenta para la rotación; la recién sembrada sí', () => {
  const previas = { 2026: [L('A', 10, 'alfalfa'), L('B', 10, 'cebada'), L('C', 10, 'cebada')] }
  const r = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas: [L('A', 10, 'alfalfa'), L('B', 10, 'alfalfa'), L('C', 10, 'cebada')] }, previas)
  const rot = comp(r, 'secano', 'rotacion')
  // Base sin la alfalfa vieja: 20 ha; rota la alfalfa nueva (10 ha): 50 %
  assert.strictEqual(rot.valor, 0.5)
})

test('Explotación de 10 ha o menos: diversificar basta y no se piden mejorantes', () => {
  const r = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas: [L('A', 6, 'cebada'), L('B', 3, 'trigo')] }, {})
  assert.ok(comp(r, 'secano', 'diversificacion_pequena'))
  assert.strictEqual(comp(r, 'secano', 'diversificacion_pequena').estado, 'ok')
  assert.strictEqual(comp(r, 'secano', 'mejorantes'), undefined)
  assert.strictEqual(r.bcam7.exenta, true)
})

test('Siembra directa: 40 % y cada tierra en siembra directa tiene que rotar', () => {
  const previas = { 2026: [L('A', 10, 'cebada'), L('B', 10, 'trigo'), L('C', 10, 'cebada')] }
  const r = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { secano: 'siembra_directa' },
    lineas: [L('A', 10, 'trigo', { siembraDirecta: true }), L('B', 10, 'trigo', { siembraDirecta: true }), L('C', 10, 'cebada')] }, previas)
  const sd = comp(r, 'secano', 'siembra_directa')
  assert.strictEqual(sd.estado, 'ok') // 20/30
  assert.ok(/pase vertical/.test(sd.nota))
  const rs = comp(r, 'secano', 'rotacion_siembra_directa')
  assert.strictEqual(rs.estado, 'falla') // B repite trigo
  assert.ok(/repite/.test(rs.texto))
})

test('Espacios de biodiversidad: 7 % en secano, 4 % en regadío, 7 % si es mixta', () => {
  const sec = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { biodiversidad: true }, lineas: [L('A', 93, 'cebada'), L('B', 7, 'barbecho_biodiversidad')] }, {})
  assert.strictEqual(sec.biodiversidad[0].tipo, 'secano')
  assert.strictEqual(sec.biodiversidad[0].estado, 'ok')
  const reg = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { biodiversidad: true }, lineas: [L('A', 97, 'maiz', { regimen: 'regadio' }), L('B', 3, 'cebada', { regimen: 'regadio', espacio: 'no_cosechado' })] }, {})
  assert.strictEqual(reg.biodiversidad[0].minimo, 0.04)
  assert.strictEqual(reg.biodiversidad[0].estado, 'falla')
  const mix = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { biodiversidad: true }, lineas: [L('A', 50, 'cebada'), L('B', 43, 'maiz', { regimen: 'regadio' }), L('C', 7, 'barbecho_biodiversidad')] }, {})
  assert.strictEqual(mix.biodiversidad[0].tipo, 'mixta')
  assert.strictEqual(mix.biodiversidad[0].estado, 'ok')
})

test('BCAM 7: diversificación con más de 30 ha (3 cultivos, 75 % y 95 %)', () => {
  const ok = evaluar({ campaña: 2027, ine: '37022', lineas: [L('A', 30, 'cebada'), L('B', 10, 'trigo'), L('C', 5, 'veza'), L('D', 2, 'girasol')] }, {})
  assert.strictEqual(ok.bcam7.diversificacion.estado, 'ok')
  assert.strictEqual(ok.bcam7.estado, 'ok')
  assert.strictEqual(ok.bcam7.controles, null) // más de 30 ha: con controles
  const mal = evaluar({ campaña: 2027, ine: '37022', lineas: [L('A', 38, 'cebada'), L('B', 10, 'trigo')] }, {})
  assert.strictEqual(mal.bcam7.diversificacion.estado, 'falla') // 2 cultivos y 79 %
  assert.strictEqual(mal.bcam7.estado, 'faltan_datos') // la rotación no se puede comprobar sin 2026
  // Trigo blando + trigo duro: un solo cultivo
  const trigos = evaluar({ campaña: 2027, ine: '37022', lineas: [L('A', 10, 'trigo_blando'), L('B', 10, 'trigo_duro'), L('C', 5, 'cebada')] }, {})
  assert.strictEqual(trigos.bcam7.diversificacion.cultivos, 2)
  assert.ok(/no hay controles/.test(trigos.bcam7.controles)) // 25 ha
})

test('BCAM 7: rotación del 33 % y la misma tierra tres años seguidos', () => {
  const previas = { 2025: [L('A', 20, 'cebada'), L('B', 20, 'trigo')], 2026: [L('A', 20, 'cebada'), L('B', 20, 'cebada')] }
  const r = evaluar({ campaña: 2027, ine: '37022', lineas: [L('A', 20, 'cebada'), L('B', 20, 'trigo')] }, previas)
  // B cambia (50 % ≥ 33 %) pero A lleva cebada desde 2025
  assert.strictEqual(r.bcam7.rotacion.estado, 'falla')
  assert.strictEqual(r.bcam7.rotacion.tresAnios.length, 1)
  const idA = Object.entries(r.lineas).find(([, x]) => x.tresAnios)[0]
  assert.ok(r.lineas[idA].consejos.some(c => /Tercer año/.test(c)))
})

test('Líneas sin decidir no cuentan y se listan', () => {
  const r = evaluar({ campaña: 2027, ine: '37022', lineas: [L('A', 20, 'cebada'), L('B', 5, null)] }, {})
  assert.strictEqual(r.sinDecidir.length, 1)
  assert.strictEqual(r.superficie, 20 * HA)
})
