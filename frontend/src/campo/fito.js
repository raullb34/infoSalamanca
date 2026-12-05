// Productos fitosanitarios autorizados por cultivo (Registro del MAPA, generado con backend/scripts/build-fitosanitarios.js)
// y lectura de la riqueza N-P-K de un abono a partir de su nombre.
const cache = new Map()
export function cargarFito(cultivo) {
  if (!cultivo) return Promise.resolve(null)
  if (!cache.has(cultivo)) {
    const p = fetch(`/data/fitosanitarios/${cultivo}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null)
    p.then(x => { if (!x) cache.delete(cultivo) })
    cache.set(cultivo, p)
  }
  return cache.get(cultivo)
}

// Para qué sirve cada tipo de producto (familia del agente en el registro)
export const PARA = { herbicida: ['herbicida'], fungicida: ['fungicida'], insecticida: ['insecticida', 'molusquicida'], otro: null }

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const etiquetaProducto = (p) => `${p.nombre} · nº ${p.registro}`
export function buscarProducto(datos, texto) {
  if (!datos || !texto) return null
  const t = norm(texto)
  return datos.productos.find(p => norm(etiquetaProducto(p)) === t || norm(p.nombre) === t || p.otrosNombres.some(n => norm(n) === t)) || null
}

// Unidades del registro → las de la app
const UD = { 'kg/ha': 'kg/ha', 'l/ha': 'l/ha', 'g/ha': 'g/ha', 'cc/ha': 'cc/ha', 'ml/ha': 'cc/ha', '%': '%', 'l/hl': 'l/hl', 'ml/hl': 'ml/hl', 'cc/hl': 'ml/hl', 'g/hl': 'g/hl', 'kg/hl': 'kg/hl' }
export const unidadApp = (u) => UD[norm(u)] || null

// Riqueza N-P-K: «8-15-15», «urea 46 %», «NAC 27», «nitrato amónico 33,5»… (kg de nutriente por 100 kg de abono)
const n = (x) => Number(String(x).replace(',', '.'))
export function riqueza(nombre) {
  const t = norm(nombre)
  if (!t) return null
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)/)
  if (m) return { N: n(m[1]), P: n(m[2]), K: n(m[3]) }
  const pct = t.match(/(\d+(?:[.,]\d+)?)\s*%?/)
  const conPct = (def) => ({ N: pct ? n(pct[1]) : def, P: 0, K: 0 })
  if (/\burea\b/.test(t)) return conPct(46)
  if (/\bnac\b|nitrato amonico calcico|nitrosulfato/.test(t)) return conPct(27)
  if (/nitrato amonico/.test(t)) return conPct(33.5)
  if (/sulfato amonico/.test(t)) return conPct(21)
  if (/\bdap\b|fosfato diamonico/.test(t)) return { N: 18, P: 46, K: 0 }
  if (/\bmap\b|fosfato monoamonico/.test(t)) return { N: 11, P: 52, K: 0 }
  if (/superfosfato/.test(t)) return { N: 0, P: pct ? n(pct[1]) : 18, K: 0 }
  if (/cloruro potasico|cloruro de potasio/.test(t)) return { N: 0, P: 0, K: 60 }
  return null
}
// kg de cada nutriente por hectárea con una dosis en kg/ha
export function aporte(nombre, dosis, unidad) {
  const r = riqueza(nombre)
  if (!r || !(dosis > 0)) return null
  const kg = unidad === 'kg/ha' ? dosis : unidad === 'g/ha' ? dosis / 1000 : null
  if (kg === null) return null
  return { N: kg * r.N / 100, P: kg * r.P / 100, K: kg * r.K / 100 }
}
