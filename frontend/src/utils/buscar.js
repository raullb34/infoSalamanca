// Búsqueda de municipios por su nombre, como lo escribe la gente: sin tildes, sin mayúsculas y con el artículo delante,
// detrás o sin él («la alberca», «alberca, la», «alberca»). También por el código INE.
const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/^(.+),\s*(el|la|los|las)$/, '$2 $1').replace(/[^a-z0-9]+/g, ' ').trim()

// Primero los que empiezan así (sin contar el artículo), luego los que tienen una palabra que empieza así y luego el resto
export function buscarMunicipios(municipios, texto) {
  const q = plano(texto)
  if (!q) return []
  const nivel = (m) => {
    const n = plano(m.name)
    if (n.startsWith(q) || n.replace(/^(el|la|los|las) /, '').startsWith(q)) return 0
    if (` ${n}`.includes(` ${q}`)) return 1
    return n.includes(q) || String(m.id).includes(q) ? 2 : 3
  }
  return municipios.map(m => ({ m, n: nivel(m) })).filter(x => x.n < 3).sort((a, b) => a.n - b.n).map(x => x.m)
}
