// Días de fiesta local de cada pueblo, por años, de los datos abiertos de la Junta (scripts/update-fiestas-junta.js).
// Los fija el ayuntamiento cada año y muchos cambian: una fecha sin su año engaña.
const JUNTA = require('../data/fiestas-junta.json')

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

module.exports = { fiestasDe, dias, diasCortos, FUENTE: JUNTA.source, ULTIMO_AÑO: Math.max(...Object.values(JUNTA.towns).flat().map(f => +f.fecha.slice(0, 4))) }
