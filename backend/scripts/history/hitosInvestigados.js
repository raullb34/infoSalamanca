// Hitos investigados a mano (src/data/hitos-investigados.md): para los pueblos cuya historia en Wikipedia se
// quedaba en 1833. Cada uno con su fuente documental y su enlace; se suman a la línea del tiempo del pueblo.
//   ## 37012 Alconada
//   - 1528 · Texto. | Fuente: INE, Censo de Pecheros… | https://…
// El año puede ser «1528», «s. XV» (siglo) o «h. 1265» (hacia).
const fs = require('fs')
const path = require('path')

const FICHERO = path.resolve(__dirname, '../../src/data/hitos-investigados.md')
const ROMANOS = { I: 1, V: 5, X: 10, L: 50, C: 100 }

function romano(r) {
  let n = 0
  for (let i = 0; i < r.length; i++) {
    const v = ROMANOS[r[i]]
    const sig = ROMANOS[r[i + 1]] || 0
    if (!v) return null
    n += v < sig ? -v : v
  }
  return n
}

// «1528» → 1528; «s. XV» → 1450, «Siglo XV»; «h. 1265» → 1265, «Hacia 1265»
function fecha(t) {
  const s = t.trim()
  let m = s.match(/^(\d{1,4})$/)
  if (m) return { year: Number(m[1]), label: m[1] }
  m = s.match(/^h\.\s*(\d{1,4})$/i)
  if (m) return { year: Number(m[1]), label: `Hacia ${m[1]}` }
  m = s.match(/^s\.\s*([IVXLC]+)$/i)
  const n = m && romano(m[1].toUpperCase())
  if (n) return { year: (n - 1) * 100 + 50, label: `Siglo ${m[1].toUpperCase()}` }
  return null
}

// Sin los parámetros de seguimiento (utm_…) que añaden algunos buscadores
function limpiarUrl(u) {
  const s = String(u || '').trim()
  if (!s) return null
  let url
  try { url = new URL(s) } catch { throw new Error(`enlace no válido: ${s}`) }
  if (!/^https?:$/.test(url.protocol)) throw new Error(`enlace no válido: ${s}`)
  for (const k of [...url.searchParams.keys()]) if (/^utm_/i.test(k)) url.searchParams.delete(k)
  return url.toString()
}

// Texto → { '37012': [{ year, label, text, source: 'investigacion', fuente, url }] }. Lanza un error con la línea
// si algo no tiene el formato, para no cargar hitos a medias.
function parsear(texto, { ines } = {}) {
  const pueblos = {}
  let ine = null
  texto.split(/\r?\n/).forEach((linea, i) => {
    const err = (msg) => { throw new Error(`línea ${i + 1}: ${msg}\n  ${linea}`) }
    const cab = linea.match(/^##\s+(37\d{3})\s+(.+?)\s*$/)
    if (cab) {
      ine = cab[1]
      if (ines && !ines.has(ine)) err(`el código ${ine} no es de un municipio de Salamanca`)
      pueblos[ine] ||= []
      return
    }
    if (!/^\s*-\s/.test(linea) || !ine) return
    const m = linea.match(/^\s*-\s+(.+?)\s+·\s+(.+?)\s*\|\s*Fuente:\s*(.+?)\s*\|\s*(\S*)\s*$/)
    if (!m) err('no tiene el formato «- año · texto | Fuente: … | enlace»')
    const f = fecha(m[1])
    if (!f) err(`fecha no reconocida: «${m[1]}»`)
    if (f.year > new Date().getFullYear()) err(`año en el futuro: ${f.year}`)
    let url
    try { url = limpiarUrl(m[4]) } catch (e) { err(e.message) }
    const text = m[2].trim()
    if (text.length > 400) err('texto demasiado largo (más de 400 caracteres)')
    pueblos[ine].push({ ...f, text, source: 'investigacion', fuente: m[3].trim(), url })
  })
  return pueblos
}

function leer(fichero = FICHERO, opts) {
  return fs.existsSync(fichero) ? parsear(fs.readFileSync(fichero, 'utf8'), opts) : {}
}

// Los hitos de un pueblo con los investigados (que siempre entran), ordenados por año
function mezclar(events, investigados = []) {
  const otros = (events || []).filter(e => e.source !== 'investigacion')
  return [...otros, ...investigados].sort((a, b) => a.year - b.year)
}

module.exports = { FICHERO, leer, parsear, mezclar, fecha, limpiarUrl }
