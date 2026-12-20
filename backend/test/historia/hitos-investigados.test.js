// Hitos investigados (src/data/hitos-investigados.md): el formato, las fechas, los enlaces y la mezcla con los de
// Wikipedia en la línea del tiempo
const test = require('node:test')
const assert = require('node:assert')
const { parsear, mezclar, fecha, leer } = require('../../scripts/history/hitosInvestigados')
const { towns } = require('../../src/data/town-history.json')

test('fechas: año, siglo y «hacia»', () => {
  assert.deepStrictEqual(fecha('1528'), { year: 1528, label: '1528' })
  assert.deepStrictEqual(fecha('s. XV'), { year: 1450, label: 'Siglo XV' })
  assert.deepStrictEqual(fecha('s. II'), { year: 150, label: 'Siglo II' })
  assert.deepStrictEqual(fecha('s. XIX'), { year: 1850, label: 'Siglo XIX' })
  assert.deepStrictEqual(fecha('h. 1265'), { year: 1265, label: 'Hacia 1265' })
  assert.strictEqual(fecha('mediados del XVI'), null)
})

test('un pueblo con sus hitos, su fuente y el enlace sin utm', () => {
  const p = parsear('## 37012 Alconada\n- 1528 · Texto del hito. | Fuente: INE, Censo de Pecheros | https://www.ine.es/x.pdf?utm_source=chatgpt.com#page=89\n- s. XV · Otro. | Fuente: Un libro |\n')
  assert.deepStrictEqual(p['37012'], [
    { year: 1528, label: '1528', text: 'Texto del hito.', source: 'investigacion', fuente: 'INE, Censo de Pecheros', url: 'https://www.ine.es/x.pdf#page=89' },
    { year: 1450, label: 'Siglo XV', text: 'Otro.', source: 'investigacion', fuente: 'Un libro', url: null }
  ])
})

test('errores con la línea: formato, fecha, enlace y pueblo que no existe', () => {
  const ines = new Set(['37012'])
  assert.throws(() => parsear('## 37012 A\n- 1528 Texto sin separador | Fuente: x |'), /línea 2: no tiene el formato/)
  assert.throws(() => parsear('## 37012 A\n- hacia el XV · Texto. | Fuente: x |'), /fecha no reconocida/)
  assert.throws(() => parsear('## 37012 A\n- 1528 · Texto. | Fuente: x | javascript:alert(1)'), /enlace no válido/)
  assert.throws(() => parsear('## 37999 Nada\n', { ines }), /no es de un municipio/)
})

test('mezcla: los investigados entran todos, ordenados con los de Wikipedia, y no se duplican al volver a importar', () => {
  const wiki = [{ year: 1833, label: '1833', text: 'Provincia', source: 'wikipedia' }]
  const inv = [{ year: 1528, label: '1528', text: 'Censo', source: 'investigacion' }, { year: 1965, label: '1965', text: 'Concentración', source: 'investigacion' }]
  const una = mezclar(wiki, inv)
  assert.deepStrictEqual(una.map(e => e.year), [1528, 1833, 1965])
  assert.deepStrictEqual(mezclar(una, inv).map(e => e.year), [1528, 1833, 1965])
  assert.deepStrictEqual(mezclar(una, []).map(e => e.year), [1833], 'quitar un pueblo del fichero le quita sus hitos')
})

test('el fichero del repositorio se lee entero y ya está en town-history.json', () => {
  const hitos = leer(undefined, { ines: new Set(Object.keys(towns)) })
  assert.ok(Object.keys(hitos).length >= 33)
  for (const [ine, lista] of Object.entries(hitos)) {
    assert.ok(lista.length, `${ine} sin hitos`)
    const cargados = towns[ine].events.filter(e => e.source === 'investigacion')
    assert.strictEqual(cargados.length, lista.length, `${ine}: falta pasar node scripts/importar-hitos.js`)
  }
})
