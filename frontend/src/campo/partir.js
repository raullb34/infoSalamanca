// Partir una tierra en dos con una raya recta (para dos cultivos en el mismo recinto).
//
// La raya se da con dos puntos [lng, lat]; se alarga lo que haga falta y cada lado es una parte. Para ajustar a unas
// hectáreas, la raya se mueve en paralelo hasta que la primera parte tiene esa superficie (búsqueda binaria: la
// superficie de un lado crece al mover la raya hacia el otro).
//
// Cada lado se obtiene recortando la geometría con un semiplano (Sutherland-Hodgman, anillo a anillo). En una tierra
// cóncava un lado puede salir como un anillo con un «puente» de ancho cero: la superficie es la buena y se dibuja bien.
import { geometryArea } from '@/utils/sigpac'

// Proyección local en metros alrededor de un punto (vale de sobra para una tierra)
function proyeccion(origen) {
  const kx = 111320 * Math.cos((origen[1] * Math.PI) / 180)
  const ky = 110574
  return {
    a: (p) => [(p[0] - origen[0]) * kx, (p[1] - origen[1]) * ky],
    de: (q) => [origen[0] + q[0] / kx, origen[1] + q[1] / ky]
  }
}

const poligonos = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)

// Recorta un anillo (en metros) al semiplano n·p ≥ c
function recortar(anillo, n, c) {
  const dentro = (p) => n[0] * p[0] + n[1] * p[1] >= c
  const corte = (p, q) => {
    const dp = n[0] * p[0] + n[1] * p[1] - c
    const dq = n[0] * q[0] + n[1] * q[1] - c
    const t = dp / (dp - dq)
    return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]
  }
  const pts = anillo[0][0] === anillo[anillo.length - 1][0] && anillo[0][1] === anillo[anillo.length - 1][1] ? anillo.slice(0, -1) : anillo
  const out = []
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    if (dentro(p)) {
      out.push(p)
      if (!dentro(q)) out.push(corte(p, q))
    } else if (dentro(q)) out.push(corte(p, q))
  }
  return out.length >= 3 ? [...out, out[0]] : null
}

// Un lado de la geometría (en lng/lat) o null si queda vacío
function lado(g, pr, n, c) {
  const res = []
  for (const rings of poligonos(g)) {
    const ext = recortar(rings[0].map(pr.a), n, c)
    if (!ext) continue
    const huecos = rings.slice(1).map(h => recortar(h.map(pr.a), n, c)).filter(Boolean)
    res.push([ext, ...huecos].map(r => r.map(pr.de)))
  }
  if (!res.length) return null
  return res.length === 1 ? { type: 'Polygon', coordinates: res[0] } : { type: 'MultiPolygon', coordinates: res }
}

/**
 * Prepara la división de `g` con la raya que pasa por p1 y p2 ([lng, lat]).
 * → { partes(desplazamiento) → [A, B], rango: [min, max], ajustar(m2) → desplazamiento }
 *   A es el lado izquierdo de la raya (yendo de p1 a p2), B el derecho; cada uno { geometria, superficie } o null.
 */
export function preparar(g, p1, p2) {
  const pr = proyeccion(p1)
  const a = pr.a(p1)
  const b = pr.a(p2)
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (len < 1) return null
  // Normal unitaria a la izquierda de la raya
  const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
  const c0 = n[0] * a[0] + n[1] * a[1]
  const proy = poligonos(g).flatMap(r => r[0]).map(pr.a).map(p => n[0] * p[0] + n[1] * p[1] - c0)
  const rango = [Math.min(...proy), Math.max(...proy)]
  const parte = (geo) => (geo ? { geometria: geo, superficie: geometryArea(geo) } : null)
  const partes = (d = 0) => [parte(lado(g, pr, n, c0 + d)), parte(lado(g, pr, [-n[0], -n[1]], -(c0 + d)))]
  // Desplazamiento para que A tenga `m2` (A se encoge al mover la raya hacia la izquierda: d crece)
  function ajustar(m2) {
    let [lo, hi] = rango
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2
      const A = partes(mid)[0]?.superficie || 0
      if (A > m2) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  // La raya dibujada (alargada hasta salir de la tierra) para un desplazamiento
  function raya(d = 0) {
    const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
    const proyT = poligonos(g).flatMap(r => r[0]).map(pr.a).map(p => t[0] * (p[0] - a[0]) + t[1] * (p[1] - a[1]))
    const [t0, t1] = [Math.min(...proyT) - 20, Math.max(...proyT) + 20]
    const base = [a[0] + n[0] * d, a[1] + n[1] * d]
    return [pr.de([base[0] + t[0] * t0, base[1] + t[1] * t0]), pr.de([base[0] + t[0] * t1, base[1] + t[1] * t1])]
  }
  return { partes, rango, ajustar, raya }
}
