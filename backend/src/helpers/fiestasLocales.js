// Días de fiesta local de cada pueblo, por años, de los datos abiertos de la Junta (scripts/update-fiestas-junta.js).
// Los fija el ayuntamiento cada año y muchos cambian: una fecha sin su año engaña.
//
// La próxima fiesta puede ser:
//   - confirmada: está en los datos de la Junta;
//   - prevista: el año aún no se ha publicado, pero el día se ha repetido todos los años anteriores (o ha caído siempre a
//     la misma distancia de Pascua: Lunes de Pascua, Corpus…) y no cae en fin de semana. Con 2024 y 2025 acertaba nueve de
//     cada diez de 2026; en fin de semana fallaba la mayoría, porque el festivo se pasa al viernes o al lunes. Se enseña
//     siempre como «prevista»;
//   - ninguna: no se sabe, y se dice.
const JUNTA = require('../data/fiestas-junta.json')
const DIPUTACION = require('../data/fiestas-diputacion.json').towns
const { municipios: MUNICIPIOS } = require('../data/municipios-salamanca.json')

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function fecha(iso) {
  const [a, m, d] = iso.split('-').map(Number)
  return { iso, año: a, mes: m, dia: d, semana: SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()], mesTexto: MESES[m - 1] }
}

// [{ año, dias: [{ iso, dia, mes, semana, mesTexto, nombre }] }], el año más reciente primero
function fiestasDe(ine, towns = JUNTA.towns) {
  const porAño = new Map()
  for (const f of towns[String(ine)] || []) {
    const d = { ...fecha(f.fecha), nombre: f.nombre || null }
    if (!porAño.has(d.año)) porAño.set(d.año, [])
    porAño.get(d.año).push(d)
  }
  return [...porAño].map(([año, dias]) => ({ año, dias })).sort((a, b) => b.año - a.año)
}

// «6 de abril y 17 de agosto», «7 y 8 de septiembre», «21 de abril»
function dias(lista) {
  if (lista.length === 2 && lista[0].mes === lista[1].mes) return `${lista[0].dia} y ${lista[1].dia} de ${lista[0].mesTexto}`
  const xs = lista.map(d => `${d.dia} de ${d.mesTexto}`)
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}

// «6 abr, 17 ago», para tablas (con espacio duro: la fecha no se parte)
const diasCortos = (lista) => lista.map(d => `${d.dia}\u00a0${d.mesTexto.slice(0, 3)}`).join(', ')

const ULTIMO_AÑO = Math.max(...Object.values(JUNTA.towns).flat().map(f => +f.fecha.slice(0, 4)))
const DIA = 86400000
const enIso = (ms) => new Date(ms).toISOString().slice(0, 10)
const hoyMadrid = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) // AAAA-MM-DD

// Domingo de Pascua (algoritmo gregoriano anónimo), en UTC
function pascua(y) {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1)
}
const desdePascua = (iso) => Math.round((Date.parse(iso) - pascua(+iso.slice(0, 4))) / DIA)

// Los días que se pueden prever para un año sin publicar, a partir de los anteriores (como fiestasDe)
function previstas(años, año) {
  if (años.length < 2 || años[0].año !== año - 1) return []
  const salen = []
  for (const d of años[0].dias) {
    let iso = null
    if (años.every(a => a.dias.some(x => x.iso.slice(5) === d.iso.slice(5)))) iso = `${año}${d.iso.slice(4)}`
    else if (Math.abs(desdePascua(d.iso)) <= 65 && años.every(a => a.dias.some(x => desdePascua(x.iso) === desdePascua(d.iso)))) {
      iso = enIso(pascua(año) + desdePascua(d.iso) * DIA)
    }
    if (iso && ![0, 6].includes(new Date(iso).getUTCDay())) salen.push({ ...fecha(iso), nombre: d.nombre })
  }
  return salen
}

// Las que se prevén en un pueblo para un año; ninguna si ese año ya está publicado
const previstasDe = (ine, año) => previstas(fiestasDe(ine), año)

// La próxima fiesta local desde hoy (AAAA-MM-DD): { fecha, texto, nombre, confirmada } o null si no se sabe
function proxima(ine, hoy = hoyMadrid(), towns = JUNTA.towns) {
  const años = fiestasDe(ine, towns)
  const este = +hoy.slice(0, 4)
  const dias = años.flatMap(a => a.dias.map(d => ({ ...d, confirmada: true })))
  for (const y of [este, este + 1]) {
    if (!años.some(a => a.año === y)) dias.push(...previstas(años, y).map(d => ({ ...d, confirmada: false })))
  }
  const d = dias.filter(x => x.iso >= hoy).sort((a, b) => a.iso.localeCompare(b.iso))[0]
  return d ? { fecha: d.iso, texto: `${d.semana} ${d.dia} de ${d.mesTexto}`, nombre: d.nombre, confirmada: d.confirmada } : null
}

// Lo que enseñan la ficha, la lista y el asistente: las del último año publicado, la próxima y qué falta por saber.
// null si no hay ninguna fecha.
function resumen(ine, hoy = hoyMadrid(), towns = JUNTA.towns) {
  const u = fiestasDe(ine, towns)[0]
  if (!u) {
    const texto = DIPUTACION[ine]?.text
    return texto ? { año: null, texto, nombres: [], proxima: null, nota: 'Según la Diputación, sin decir de qué año.', fuente: 'Diputación de Salamanca' } : null
  }
  const prox = proxima(ine, hoy, towns)
  const este = +hoy.slice(0, 4)
  const falta = u.año < este ? este : este + 1
  const nota = prox?.confirmada ? null
    : prox ? `Es una previsión: ha caído igual los últimos años, pero las de ${prox.fecha.slice(0, 4)} aún no están publicadas.`
      : falta <= ULTIMO_AÑO ? `Las de ${falta} no están en los datos de la Junta.` : `Las de ${falta} aún no están publicadas.`
  return { año: u.año, texto: dias(u.dias), nombres: [...new Set(u.dias.map(d => d.nombre).filter(Boolean))], proxima: prox, nota, fuente: 'Junta de Castilla y León' }
}

// Todos los pueblos con alguna fecha: [{ municipality_name, cod_ine, …resumen }]
const todas = (hoy = hoyMadrid()) => MUNICIPIOS
  .map(m => ({ municipality_name: m.name, cod_ine: String(m.ine), ...resumen(m.ine, hoy) }))
  .filter(f => f.texto)

// Las publicadas entre dos fechas (para la agenda semanal: solo confirmadas, que lo enviado no se puede corregir)
const confirmadas = (desde, hasta, towns = JUNTA.towns) => MUNICIPIOS.flatMap(m => (towns[m.ine] || [])
  .filter(f => f.fecha >= desde && f.fecha <= hasta)
  .map(f => ({ ine: String(m.ine), pueblo: m.name, fecha: f.fecha, nombre: f.nombre || null })))

module.exports = { MESES, fecha, fiestasDe, previstasDe, dias, diasCortos, proxima, resumen, todas, confirmadas, pascua, hoyMadrid, FUENTE: JUNTA.source, ULTIMO_AÑO }
