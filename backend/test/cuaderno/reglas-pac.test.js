// Reglas de la PAC (services/cuaderno/reglas/pac.js): ecorrégimen de rotación y siembra directa (RD 1048/2022,
// arts. 36–37), flexibilización de CyL 2026/2027, espacios de biodiversidad (art. 44) y BCAM 7 (RD 1049/2022).
// Datos inventados.
const test = require('node:test')
const assert = require('node:assert')
const { evaluar, proponer, cultivo, claveBcam } = require('../../src/services/cuaderno/reglas/pac')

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

test('Ecorrégimen de rotación en secano (2025, regla general): 50 %, 10 % mejorantes, 2,5 % leguminosas en comarca árida', () => {
  const previas = { 2024: [L('A', 10, 'cebada'), L('B', 10, 'cebada'), L('C', 10, 'trigo')] }
  const plan = { campaña: 2025, ine: '37022', ecorregimenes: { secano: 'rotacion' },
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
  // La misma situación con la regla general (2025, sin flexibilización comprobada): el barbecho tras veza no cuenta y el mínimo es el 50 %
  const previas26 = { 2024: previas[2026] }
  const r26 = evaluar({ campaña: 2025, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas }, previas26)
  assert.ok(r26.reglas.aviso)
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

test('Siembra directa: 40 %; con la regla general rota cada tierra, en CyL 2027 basta el 25 %', () => {
  const lineas = () => [L('A', 10, 'trigo', { siembraDirecta: true }), L('B', 10, 'trigo', { siembraDirecta: true }), L('C', 10, 'cebada')]
  const ant = () => [L('A', 10, 'cebada'), L('B', 10, 'trigo'), L('C', 10, 'cebada')]
  const r25 = evaluar({ campaña: 2025, ine: '37022', ecorregimenes: { secano: 'siembra_directa' }, lineas: lineas() }, { 2024: ant() })
  assert.strictEqual(comp(r25, 'secano', 'siembra_directa').estado, 'ok') // 20/30
  const rs25 = comp(r25, 'secano', 'rotacion_siembra_directa')
  assert.strictEqual(rs25.estado, 'falla') // B repite trigo
  assert.ok(/repite/.test(rs25.texto))
  const r27 = evaluar({ campaña: 2027, ine: '37022', ecorregimenes: { secano: 'siembra_directa' }, lineas: lineas() }, { 2026: ant() })
  assert.ok(/pase vertical/.test(comp(r27, 'secano', 'siembra_directa').nota))
  const rs27 = comp(r27, 'secano', 'rotacion_siembra_directa')
  assert.strictEqual(rs27.minimo, 0.25)
  assert.strictEqual(rs27.estado, 'ok') // A rota: 10/20 = 50 %
  assert.strictEqual(rs27.fuente, 'cyl2027')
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

test('Castilla y León 2026: rotación al 25 % y leguminosas al 2,5 %; repetir no es un problema si el total rota', () => {
  const previas = { 2025: [L('A', 10, 'cebada'), L('B', 20, 'cebada'), L('C', 10, 'trigo')] }
  const lineas = [L('A', 10, 'veza'), L('B', 20, 'cebada'), L('C', 10, 'trigo')]
  const r = evaluar({ campaña: 2026, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas }, previas)
  const rot = comp(r, 'secano', 'rotacion')
  assert.strictEqual(rot.minimo, 0.25)
  assert.strictEqual(rot.estado, 'ok') // 10/40
  assert.strictEqual(rot.fuente, 'cyl2026')
  assert.ok(Math.abs(rot.margenM2) < 1)
  assert.strictEqual(comp(r, 'secano', 'leguminosas').minimo, 0.025)
  assert.strictEqual(r.lineas[lineas[1].id].rota, false)
  assert.strictEqual(r.lineas[lineas[1].id].repiteOk, true)
  assert.ok(!r.reglas.aviso && r.reglas.resumen.length)
  // Con una tierra que rota menos, ya no llega: las que repiten son las candidatas
  const r2 = evaluar({ campaña: 2026, ine: '37022', ecorregimenes: { secano: 'rotacion' }, lineas: [L('A', 5, 'veza'), L('A', 5, 'cebada'), L('B', 20, 'cebada'), L('C', 10, 'trigo')] }, previas)
  assert.strictEqual(comp(r2, 'secano', 'rotacion').estado, 'falla')
  assert.ok(Object.values(r2.lineas).some(x => x.repiteFalla))
})

test('Propuesta: qué sembrar para cumplir, respetando lo ya decidido', () => {
  // 40 ha de secano; en 2026 (CyL): rotar 25 % = 10 ha, mejorantes 10 % = 4 ha, leguminosas 2,5 % = 1 ha
  const previas = {
    2025: [L('A', 10, 'cebada'), L('B', 12, 'cebada'), L('C', 3, 'veza'), L('D', 15, 'trigo')],
    2024: [L('A', 10, 'cebada'), L('B', 12, 'trigo'), L('C', 3, 'cebada'), L('D', 15, 'trigo')]
  }
  const p = proponer({ campaña: 2026, ine: '37022', lineas: [L('B', 12, 'cebada')] }, previas)
  const t = p.tipos.secano
  assert.strictEqual(t.superficie, 40 * HA)
  assert.ok(Math.abs(t.necesita.rotar - 10 * HA) < 1)
  const de = (id) => t.tierras.find(x => x.recintoId === id)
  assert.strictEqual(de('B').propuesta, 'decidida') // ya decidida: cebada, repite
  assert.ok(/repite/.test(de('B').texto))
  assert.strictEqual(de('A').propuesta, 'leguminosa') // 1 ha de leguminosas y 4 de mejorantes: A (10 ha, cebada) cubre las dos
  assert.strictEqual(de('C').propuesta, 'cereal') // venía de veza
  assert.ok(/barbecho/.test(de('C').texto)) // tras leguminosa, el barbecho cuenta en 2026
  assert.strictEqual(de('D').propuesta, 'cambiar') // tres años de trigo (BCAM 7)
  assert.ok(t.cumple)
  // Si lo ya decidido es el tercer año seguido del mismo cultivo, se avisa
  const p3 = proponer({ campaña: 2026, ine: '37022', lineas: [L('D', 15, 'trigo')] }, previas)
  const d3 = p3.tipos.secano.tierras.find(x => x.recintoId === 'D')
  assert.strictEqual(d3.propuesta, 'cambiar')
  assert.ok(/tercer año/.test(d3.texto))
  // Sin campaña anterior no hay propuesta
  assert.strictEqual(proponer({ campaña: 2026, ine: '37022', lineas: [] }, {}), null)
})
