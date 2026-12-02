// Asistente (routes/asistente.js y services/rag): de qué trata la pregunta, qué días, qué eventos entran, cómo se
// reparten los huecos entre temas, la limpieza de la respuesta y el reparto del cupo de Groq entre modelos.
// Sin red ni IA. El banco de preguntas contra el asistente de verdad es scripts/asistente-banco.js.
const test = require('node:test')
const assert = require('node:assert')
const axios = require('axios')
const { detectIntents } = require('../../src/services/rag/liveData')
const { _test: { agenda, topicsIn, distancia } } = require('../../src/services/rag/liveData')
const { parseWhen, datesForPrompt } = require('../../src/services/rag/cuando')
const { _test: { cleanAnswer, pickFragments, impliedSources, HELLO, THANKS } } = require('../../src/routes/asistente')
const llm = require('../../src/services/rag/llm')

// Martes 1 de diciembre de 2026, por la tarde en Madrid
const NOW = new Date('2026-12-01T18:00:00Z')

test('qué días: hoy, mañana, el fin de semana, el mes, un mes con nombre, un día de la semana', () => {
  assert.deepStrictEqual(parseWhen('¿Dónde hay matanza este fin de semana?', NOW), { from: '2026-12-05', to: '2026-12-06', label: 'este fin de semana' })
  assert.deepStrictEqual(parseWhen('planes para el finde', NOW), { from: '2026-12-05', to: '2026-12-06', label: 'este fin de semana' })
  assert.strictEqual(parseWhen('¿va a helar esta noche?', NOW).from, '2026-12-01')
  assert.strictEqual(parseWhen('¿y mañana?', NOW).from, '2026-12-02')
  assert.strictEqual(parseWhen('¿qué hay esta mañana?', NOW)?.label, undefined, '"esta mañana" no es mañana')
  assert.deepStrictEqual(parseWhen('conciertos en diciembre', NOW), { from: '2026-12-01', to: '2026-12-31', label: 'en diciembre' })
  assert.deepStrictEqual(parseWhen('¿qué fiestas hay en enero?', NOW), { from: '2027-01-01', to: '2027-01-31', label: 'en enero' })
  assert.deepStrictEqual(parseWhen('¿Qué hay en Alba de Tormes este mes?', NOW), { from: '2026-12-01', to: '2026-12-31', label: 'este mes' })
  assert.strictEqual(parseWhen('¿qué hay el sábado?', NOW).from, '2026-12-05')
  assert.strictEqual(parseWhen('teatro esta semana', NOW).to, '2026-12-06')
  assert.strictEqual(parseWhen('historia de Ledesma', NOW), null)
  // Un domingo, "este fin de semana" es hoy
  assert.deepStrictEqual(parseWhen('fin de semana', new Date('2026-12-06T10:00:00Z')), { from: '2026-12-06', to: '2026-12-06', label: 'este fin de semana' })
  assert.match(datesForPrompt(NOW), /Hoy es martes, 1 de diciembre.*sábado, 5 de diciembre y domingo, 6 de diciembre/)
})

test('de qué trata: matanzas, helar, lonja, cine, distancias; y lo que no es el tiempo ni la lonja', () => {
  assert.ok(detectIntents('¿Dónde hay matanza este fin de semana?').includes('agenda'))
  assert.ok(detectIntents('¿Cuándo es la matanza de Navasfrías?').includes('agenda'))
  assert.deepStrictEqual(detectIntents('¿va a helar esta noche en Ciudad Rodrigo?'), ['tiempo'])
  assert.deepStrictEqual(detectIntents('¿Cuánto tiempo se tarda en ver Ledesma?').filter(i => i === 'tiempo'), [])
  assert.deepStrictEqual(detectIntents('¿A cómo está el cerdo ibérico en la lonja de Salamanca?'), ['lonja'])
  assert.deepStrictEqual(detectIntents('precio del trigo esta semana'), ['lonja'])
  assert.ok(!detectIntents('¿Cuál es el precio de la entrada del teatro?').includes('lonja'))
  assert.ok(!detectIntents('¿Dónde puedo comprar embutido ibérico en Guijuelo?').includes('lonja'))
  assert.ok(detectIntents('¿Qué echan en el cine en Salamanca?').includes('cine'))
  assert.ok(detectIntents('¿Hay algún cartel de fiestas?').includes('carteles'))
  assert.ok(detectIntents('¿Qué está más cerca de Salamanca, Ledesma o Alba?').includes('distancia'))
  assert.ok(detectIntents('¿Qué rutas culturales hay?').includes('rutas'))
  assert.ok(detectIntents('¿Qué hay en Alba de Tormes este mes?').includes('agenda'), 'preguntar qué hay con fecha es la agenda')
  assert.ok(detectIntents('¿Hay alguna charla de ciencia en la universidad?').includes('ciencia'))
  assert.deepStrictEqual(topicsIn('belenes y mercadillos de Navidad'), ['belen', 'mercado', 'navidad'])
})

// Agenda de prueba: una exposición larga, una matanza el sábado, otra en enero, un concierto el viernes
const evento = (o) => ({ titulo: '', municipio: 'Salamanca', cod_ine: '37274', fecha_inicio: '2026-12-01', fecha_fin: null, descripcion: '', ...o })
const ALL = {
  espectaculos: [evento({ titulo: 'Concierto de la Banda Municipal', fecha_inicio: '2026-12-04', fuente: 'Turismo de Salamanca' })],
  exposiciones: [evento({ titulo: 'Exposición de pintura', fecha_inicio: '2026-10-01', fecha_fin: '2027-02-28' })],
  actividades: [
    evento({ titulo: 'Fiesta de la Matanza Tradicional', municipio: 'Navasfrías', cod_ine: '37221', fecha_inicio: '2026-12-05', categoria: 'Fiesta' }),
    evento({ titulo: 'Fiesta de la Matanza', municipio: 'Ledesma', cod_ine: '37170', fecha_inicio: '2027-01-16', categoria: 'Fiesta' }),
    evento({ titulo: 'Jornada gastronómica', municipio: 'Saucelle', cod_ine: '37302', fecha_inicio: '2026-12-05', descripcion: 'Con matanza tradicional y degustación' }),
    evento({ titulo: 'Ciclo de cine', fecha_inicio: '2026-11-01', fecha_fin: '2027-01-31' })
  ]
}

test('agenda: por tema, por fecha y por pueblo; lo de un día antes que lo que dura meses', async () => {
  const finde = await agenda([], '¿Dónde hay matanza este fin de semana?', { now: NOW, all: ALL })
  assert.deepStrictEqual(finde.map(f => f.title), ['Fiesta de la Matanza Tradicional'], 'la del título; la de la descripción solo si no hay')
  assert.match(finde[0].text, /sábado, 5 de diciembre/)
  const navas = await agenda([{ ine: '37221', name: 'Navasfrías' }], '¿Cuándo es la matanza de Navasfrías?', { now: NOW, all: ALL })
  assert.strictEqual(navas.length, 1)
  const enero = await agenda([], '¿hay matanzas en enero?', { now: NOW, all: ALL })
  assert.deepStrictEqual(enero.map(f => f.town), ['Ledesma'])
  const planes = await agenda([], '¿qué planes hay este fin de semana?', { now: NOW, all: ALL })
  assert.strictEqual(planes[0].title, 'Fiesta de la Matanza Tradicional', 'lo de un día, primero')
  assert.ok(planes.findIndex(f => /Exposición/.test(f.title)) > planes.findIndex(f => /Jornada/.test(f.title)))
  const nada = await agenda([], '¿hay belenes este fin de semana?', { now: NOW, all: ALL })
  assert.strictEqual(nada.length, 1)
  assert.match(nada[0].text, /no hay belen este fin de semana/)
})

test('distancias en línea recta, a la capital y entre pueblos', async () => {
  const [f] = await distancia([{ ine: '37170', name: 'Ledesma' }, { ine: '37008', name: 'Alba de Tormes' }])
  const ledesma = Number(f.text.match(/Ledesma está a (\d+) km/)[1])
  const alba = Number(f.text.match(/Alba de Tormes está a (\d+) km/)[1])
  assert.ok(ledesma > 25 && ledesma < 40, `Ledesma ${ledesma} km`)
  assert.ok(alba > 12 && alba < 25, `Alba ${alba} km`)
})

test('huecos repartidos por turnos entre temas; sin historia en las preguntas de datos', () => {
  const frag = (kind, i) => ({ kind, title: `${kind} ${i}`, text: 'x', town: null })
  const live = { intents: ['agenda', 'ciencia'], lists: [Array.from({ length: 10 }, (_, i) => frag('agenda', i)), Array.from({ length: 5 }, (_, i) => frag('ciencia', i))] }
  const picked = pickFragments(live, [frag('historia', 0)], [])
  assert.strictEqual(picked.length, 8)
  assert.strictEqual(picked.filter(f => f.kind === 'ciencia').length, 4)
  const tiempo = pickFragments({ intents: ['tiempo'], lists: [[frag('tiempo', 0), frag('tiempo', 1)]] }, [frag('historia', 0), frag('historia', 1)], [])
  assert.deepStrictEqual(tiempo.map(f => f.kind), ['tiempo', 'tiempo'])
  const sinPueblo = pickFragments({ intents: ['agenda'], lists: [[frag('agenda', 0)]] }, [0, 1, 2, 3].map(i => frag('historia', i)), [])
  assert.strictEqual(sinPueblo.length, 3)
})

test('respuesta: sin "fragmentos", sin markdown, citas normalizadas; fuentes por lo que nombra', () => {
  assert.strictEqual(cleanAnswer('No dispongo de información sobre eso en los fragmentos que tengo.'), 'No dispongo de información sobre eso.')
  assert.strictEqual(cleanAnswer('Cuesta 18 €, pero el fragmento no indica horarios [4].'), 'Cuesta 18 €, pero no se indica horarios [4].')
  assert.strictEqual(cleanAnswer('**Béjar** tiene 【2】 y [3†L1]'), 'Béjar tiene [2] y [3]')
  const src = [{ n: 1, title: 'Fiestas de Béjar', town: 'Béjar' }, { n: 2, title: 'Palacio Ducal', town: 'Béjar' }, { n: 3, title: 'Ledesma', town: 'Ledesma' }]
  assert.strictEqual(cleanAnswer('Los fragmentos no mencionan belenes.'), 'No se mencionan belenes.')
  assert.strictEqual(cleanAnswer('Cuesta 18 €'), 'Cuesta 18 €')
  // La que se coló en producción: fuera la frase entera
  assert.strictEqual(
    cleanAnswer('No tengo esa información. Los fragmentos que dispongo sobre Béjar no incluyen el listado de farmacias de guardia. Puedes preguntarme por sus fiestas.'),
    'No tengo esa información. Puedes preguntarme por sus fiestas.')
  assert.strictEqual(cleanAnswer('Los fragmentos que dispongo no lo dicen.'), 'Los fragmentos que dispongo no lo dicen.', 'si es la única frase, se queda')
  assert.deepStrictEqual(impliedSources('Las Fiestas de Bejar son el 5 y el 8 de septiembre.', src).map(s => s.n), [1])
  assert.deepStrictEqual(impliedSources('No tengo esa información sobre Béjar.', src), [], 'si no sabe, sin fuentes')
  assert.ok(HELLO.test('hola') && HELLO.test('¡Buenas tardes!') && !HELLO.test('hola, ¿qué tiempo hace en Béjar?'))
  assert.ok(THANKS.test('muchas gracias') && THANKS.test('vale, gracias'))
})

test('Groq: el modelo sin cupo (429) descansa lo que pide y se usa el siguiente', async () => {
  const original = axios.post
  const prevKey = process.env.GROQ_API_KEY
  process.env.GROQ_API_KEY = 'prueba'
  const calls = []
  let t = 1000
  axios.post = async (url, body) => {
    calls.push(body.model)
    if (body.model === 'openai/gpt-oss-120b') {
      const err = new Error('429')
      err.response = { status: 429, headers: { 'x-ratelimit-reset-tokens': '32.9s' } }
      throw err
    }
    return { data: { choices: [{ message: { content: '<think>x</think> Hola' } }] } }
  }
  try {
    const a = await llm.complete([{ role: 'user', content: 'hola' }], { now: () => t })
    assert.deepStrictEqual(a, { text: 'Hola', model: 'qwen/qwen3.8-27b' })
    t += 10000
    await llm.complete([{ role: 'user', content: 'hola' }], { now: () => t })
    assert.deepStrictEqual(calls, ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'qwen/qwen3.8-27b'], 'mientras descansa, ni se le llama')
    t += 30000
    calls.length = 0
    await llm.complete([{ role: 'user', content: 'hola' }], { now: () => t }).catch(() => {})
    assert.strictEqual(calls[0], 'openai/gpt-oss-120b', 'pasado el descanso, vuelve el primero')
    assert.strictEqual(llm._test.parseReset('1m26.4s'), 86400)
    assert.strictEqual(llm._test.parseReset('262ms'), 262)
  } finally {
    axios.post = original
    llm._test.resting.clear()
    if (prevKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = prevKey
  }
})
