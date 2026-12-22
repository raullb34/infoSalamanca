// Fiestas locales de un pueblo, tal como las da /api/towns/all-festivals (backend/src/helpers/fiestasLocales.js):
//   { año, texto: '6 de abril y 17 de agosto', nombres, nota, proxima: { fecha: 'AAAA-MM-DD', texto, confirmada } | null }
// Cambian de un año a otro: se enseñan siempre con su año, y la cuenta atrás solo si se sabe la próxima. Si aún no está
// publicada pero se puede prever (proxima.confirmada = false), se dice. Lo usan la lista, el mapa y la ficha del pueblo.

// Días que faltan para la próxima fiesta (0 = hoy). null si no se sabe.
export function daysUntilFestival(fiestas, now = new Date()) {
  const m = String(fiestas?.proxima?.fecha || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const days = Math.round((new Date(+m[1], m[2] - 1, +m[3]) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
  return days >= 0 ? days : null
}

// "En 2026: 6 de abril y 17 de agosto"
export function formatFestivalDays(fiestas) {
  if (!fiestas?.texto) return ''
  return fiestas.año ? `En ${fiestas.año}: ${fiestas.texto}` : fiestas.texto
}

// "Prevista el lunes 29 de marzo" cuando la próxima no está confirmada; '' si lo está o no se sabe
export function expectedFestival(fiestas) {
  const p = fiestas?.proxima
  return p && !p.confirmada ? `Prevista el ${p.texto}` : ''
}
