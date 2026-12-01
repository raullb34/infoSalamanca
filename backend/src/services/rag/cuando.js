// ¿De qué días habla la pregunta? "hoy", "mañana", "este fin de semana", "esta semana", "este mes", "en diciembre",
// "el sábado"… → { from, to, label } con días ISO (YYYY-MM-DD) en hora de Madrid; null si no dice cuándo.
// Lo usan la agenda del asistente (qué eventos entran) y su prompt (qué días son "este fin de semana").
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']

const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const isoMadrid = (d) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
// Mediodía UTC del día ISO: sumar días no cruza cambios de hora
const noon = (iso) => new Date(`${iso}T12:00:00Z`)
const addDays = (iso, n) => new Date(noon(iso).getTime() + n * 86400000).toISOString().slice(0, 10)
const weekday = (iso) => noon(iso).getUTCDay()

const FMT = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const nice = (iso) => FMT.format(noon(iso))

// Próximo fin de semana (sábado y domingo); si hoy ya es sábado o domingo, este
function weekend(today) {
  const w = weekday(today)
  if (w === 6) return { from: today, to: addDays(today, 1) }
  if (w === 0) return { from: today, to: today }
  return { from: addDays(today, 6 - w), to: addDays(today, 7 - w) }
}

function parseWhen(question, now = new Date()) {
  const q = ` ${plain(question).replace(/[^a-z0-9ñ]+/g, ' ')} `
  const today = isoMadrid(now)
  const out = (from, to, label) => ({ from, to, label })
  if (/ (este|esta|el|para el|del) (fin de semana|finde) | (fin de semana|finde) /.test(q)) {
    const w = weekend(today)
    return out(w.from, w.to, 'este fin de semana')
  }
  if (/ pasado manana /.test(q)) return out(addDays(today, 2), addDays(today, 2), 'pasado mañana')
  // "mañana" el día, no "esta mañana" ni "por la mañana"
  if (/ manana /.test(q) && !/ (esta|la|por la|de la) manana /.test(q)) return out(addDays(today, 1), addDays(today, 1), 'mañana')
  if (/ (hoy|esta noche|esta tarde|ahora) /.test(q)) return out(today, today, 'hoy')
  if (/ (esta|la proxima|la semana que viene) semana | semana que viene /.test(q)) {
    if (/ (proxima|que viene) /.test(q)) {
      const lunes = addDays(today, ((8 - weekday(today)) % 7) || 7)
      return out(lunes, addDays(lunes, 6), 'la semana que viene')
    }
    return out(today, addDays(today, (7 - weekday(today)) % 7), 'esta semana')
  }
  if (/ (este|el) mes /.test(q)) {
    const [y, m] = today.split('-').map(Number)
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    return out(today, last, 'este mes')
  }
  for (const [i, name] of MONTHS.entries()) {
    if (!new RegExp(` (en|de|para|durante|a lo largo de) ${name} `).test(q) && !new RegExp(`^ ${name} | ${name} $`).test(q)) continue
    let [y] = today.split('-').map(Number)
    const m = i + 1
    if (m < Number(today.slice(5, 7))) y++ // "en enero", en diciembre, es el que viene
    const first = `${y}-${String(m).padStart(2, '0')}-01`
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    return out(first < today ? today : first, last, `en ${name}`)
  }
  for (const [i, name] of WEEKDAYS.entries()) {
    if (!new RegExp(` (el|este|el proximo|este proximo) ${name} `).test(q)) continue
    const d = addDays(today, ((i - weekday(today) + 7) % 7) || 7)
    return out(d, d, `el ${name}`)
  }
  return null
}

// Las fechas que el modelo no sabe calcular bien: hoy, mañana y el fin de semana, con su día
function datesForPrompt(now = new Date()) {
  const today = isoMadrid(now)
  const w = weekend(today)
  return `Hoy es ${nice(today)}; mañana, ${nice(addDays(today, 1))}. Este fin de semana: ${w.from === w.to ? nice(w.from) : `${nice(w.from)} y ${nice(w.to)}`}.`
}

module.exports = { parseWhen, datesForPrompt, isoMadrid, addDays }
