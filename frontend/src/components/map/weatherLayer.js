// Capa «El tiempo en los pueblos» del mapa 2D (SVG dentro de un <object>).
//
// - Un icono vectorial animado por municipio, en el centro de su término, con la temperatura al lado cuando cabe.
// - Densidad según el zoom: con toda la provincia, una selección representativa (primero los pueblos más
//   poblados y separados entre sí); al acercarse, más; de cerca, todos los visibles. Sin solapes: cada icono
//   (y su temperatura) se coloca solo si no choca con otro ni con las demás marcas del mapa.
// - Solo existen los iconos que se ven (lo de fuera de la pantalla no está en el DOM, no anima). Mientras se
//   mueve el mapa, las animaciones se pausan; con «reducir movimiento», no hay ninguna.
// - El pueblo seleccionado lleva siempre su icono y su temperatura, también con la capa apagada.
//
// Los iconos se dibujan en píxeles de pantalla: svgPanZoom escala .wx-mark por las unidades del mapa que caben
// en un píxel (igual que las paradas de las rutas culturales).
import { skyStateLabel, hour, ago, stationName, NETWORKS } from '@/utils/weather'

const NS = 'http://www.w3.org/2000/svg'
const R = 15 // radio de la ficha del icono (px)
const ENTER_STAGGER = 22 // ms entre la aparición de un icono y el siguiente
const LEAVE_MS = 220

// ---------- Iconos (24 × 24, centrados en 0,0) ----------
const CLOUD = 'M-6.6 4.6H6.4a3.7 3.7 0 0 0 .5-7.4 5.2 5.2 0 0 0-9.9-1.3A4.1 4.1 0 0 0-6.6 4.6Z'
const MOON = 'M1.6-6.8a6.6 6.6 0 1 0 5.6 9.9A5.3 5.3 0 0 1 1.6-6.8Z'
const rays = () => Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4
  const p = (r) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`
  return `M${p(7.4)}L${p(9.8)}`
}).join('')

const sun = (t = '') => `<g class="wx-sun"${t ? ` transform="${t}"` : ''}><path class="wx-rays" d="${rays()}"/><circle class="wx-core" r="5"/></g>`
const moon = (t = '') => `<g class="wx-moonset"${t ? ` transform="${t}"` : ''}><path class="wx-moon" d="${MOON}"/></g>`
const cloud = (cls, t) => `<g class="wx-drift ${cls === 'back' ? 'wx-drift-slow' : ''}" transform="${t}"><path class="wx-cloud wx-cloud-${cls}" d="${CLOUD}"/></g>`

const ICONS = {
  'despejado-dia': sun(),
  'despejado-noche': `${moon('translate(-1 1)')}<circle class="wx-star" cx="6.4" cy="-6.2" r="1"/><circle class="wx-star wx-star-2" cx="8.6" cy="-1.2" r=".7"/><circle class="wx-star wx-star-3" cx="3.4" cy="-9" r=".6"/>`,
  'intervalos-dia': `${sun('translate(-3.4 -3.6) scale(.78)')}${cloud('front', 'translate(2 3) scale(.82)')}`,
  'intervalos-noche': `${moon('translate(-3 -3) scale(.75)')}${cloud('front', 'translate(2 3) scale(.82)')}`,
  nuboso: `${cloud('back', 'translate(-3.2 -2.6) scale(.7)')}${cloud('front', 'translate(1.6 2) scale(.9)')}`,
  lluvia: `${cloud('rain', 'translate(0 -2.6) scale(.92)')}<g class="wx-drops"><path class="wx-drop" d="M-3.8 4.6l-1.1 3.4"/><path class="wx-drop wx-d2" d="M.6 4.6l-1.1 3.4"/><path class="wx-drop wx-d3" d="M5 4.6l-1.1 3.4"/></g>`,
  tormenta: `${cloud('storm', 'translate(0 -3) scale(.92)')}<path class="wx-bolt" d="M.8 1.6-2.6 6.6H.2L-1.2 10.6 3.4 4.8H.6l1.6-3.2Z"/>`,
  nieve: `${cloud('snow', 'translate(0 -2.8) scale(.92)')}<g class="wx-flakes"><circle class="wx-flake" cx="-4.2" cy="5.6" r="1.15"/><circle class="wx-flake wx-f2" cx=".4" cy="6.8" r="1.15"/><circle class="wx-flake wx-f3" cx="4.8" cy="5.4" r="1.15"/></g>`,
  niebla: `<path class="wx-fog" d="M-8 -3.5H6"/><path class="wx-fog wx-fog-2" d="M-6 .5H8"/><path class="wx-fog wx-fog-3" d="M-8 4.5H5"/>`
}
const iconKey = (state, day) => (state === 'despejado' || state === 'intervalos' ? `${state}-${day === false ? 'noche' : 'dia'}` : state)

// Colores y animaciones (en el documento del SVG). Variables para el tema claro y el oscuro.
const STYLE = `
#wx-layer { --wx-chip: rgba(255,255,255,.92); --wx-edge: rgba(22,32,42,.09); --wx-shadow: rgba(22,32,42,.08); --wx-ink: #16202a; --wx-muted: #5b6672;
  --wx-cloud: #fff; --wx-cloud-edge: #aab6c2; --wx-cloud-back: #d5dde5; --wx-cloud-rain: #b4c0cc; --wx-cloud-storm: #8d9aa8;
  --wx-sun: #f4a62a; --wx-sun-core: #fbbf3c; --wx-moon: #e9d590; --wx-star: #c9a94a; --wx-rain: #2f80d1; --wx-snow: #6aa9de; --wx-bolt: #f2b705; --wx-fog: #8c98a5; --wx-accent: #4caf50; }
#wx-layer.wx-dark { --wx-chip: rgba(31,38,46,.88); --wx-edge: rgba(238,242,246,.14); --wx-shadow: rgba(0,0,0,.28); --wx-ink: #eef2f6; --wx-muted: #a9b4bf;
  --wx-cloud: #e6ebf0; --wx-cloud-edge: transparent; --wx-cloud-back: #9aa7b4; --wx-cloud-rain: #b5c0cb; --wx-cloud-storm: #7d8a98;
  --wx-moon: #f1e3a8; --wx-star: #f1e3a8; --wx-rain: #6cb2f2; --wx-snow: #cfe6fb; --wx-fog: #aab5c0; }
#wx-layer { pointer-events: none; transition: opacity .25s ease; }
#wx-layer.wx-off { opacity: 0; }
.wx-pin { pointer-events: auto; cursor: pointer; }
.wx-pin:focus { outline: none; }
.wx-pin:focus-visible .wx-chip { stroke: var(--wx-accent); stroke-width: 2px; }
.wx-in { animation: wx-enter .42s cubic-bezier(.2,.9,.3,1.25) both; }
.wx-pin.wx-leave .wx-in { animation: wx-leave ${LEAVE_MS}ms ease forwards; }
@keyframes wx-enter { from { opacity: 0; transform: scale(.55); } to { opacity: 1; transform: scale(1); } }
@keyframes wx-leave { to { opacity: 0; transform: scale(.7); } }
.wx-body { transition: transform .3s cubic-bezier(.2,.9,.3,1.2), opacity .3s ease; }
.wx-shadow { fill: var(--wx-shadow); }
.wx-chip { fill: var(--wx-chip); stroke: var(--wx-edge); stroke-width: 1px; }
.wx-temp { font: 700 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif; fill: var(--wx-ink); font-variant-numeric: tabular-nums; }
.wx-obs { fill: var(--wx-accent); }
.wx-dim .wx-body { opacity: .78; }
.wx-pin.wx-sel .wx-body { transform: scale(1.22); opacity: 1; }
.wx-pin.wx-sel .wx-chip { stroke: var(--wx-accent); stroke-width: 2px; }
.wx-rays { stroke: var(--wx-sun); stroke-width: 1.8; stroke-linecap: round; fill: none; }
.wx-core { fill: var(--wx-sun-core); stroke: var(--wx-sun); stroke-width: 1; }
.wx-moon { fill: var(--wx-moon); }
.wx-star { fill: var(--wx-star); }
.wx-cloud { fill: var(--wx-cloud); stroke: var(--wx-cloud-edge); stroke-width: 1.1; stroke-linejoin: round; }
.wx-cloud-back { fill: var(--wx-cloud-back); stroke: none; }
.wx-cloud-rain, .wx-cloud-snow { fill: var(--wx-cloud-rain); stroke: none; }
.wx-cloud-storm { fill: var(--wx-cloud-storm); stroke: none; }
.wx-drop { stroke: var(--wx-rain); stroke-width: 2; stroke-linecap: round; fill: none; }
.wx-flake { fill: var(--wx-snow); }
.wx-bolt { fill: var(--wx-bolt); }
.wx-fog { stroke: var(--wx-fog); stroke-width: 1.9; stroke-linecap: round; fill: none; }
/* Animaciones sutiles: transform y opacity solamente */
.wx-rays { animation: wx-spin 36s linear infinite; } /* gira sobre su centro (0,0) */
@keyframes wx-spin { to { transform: rotate(360deg); } }
.wx-drift > path { animation: wx-drift 7s ease-in-out infinite alternate; }
.wx-drift-slow > path { animation-duration: 9s; animation-direction: alternate-reverse; }
@keyframes wx-drift { from { transform: translateX(-1px); } to { transform: translateX(1.4px); } }
.wx-drop { animation: wx-fall 1.3s linear infinite; }
.wx-d2 { animation-delay: -.45s; } .wx-d3 { animation-delay: -.9s; }
@keyframes wx-fall { 0% { transform: translate(.4px,-2px); opacity: 0; } 25% { opacity: 1; } 100% { transform: translate(-.6px,3px); opacity: 0; } }
.wx-flake { animation: wx-snow 3.2s linear infinite; }
.wx-f2 { animation-delay: -1.1s; } .wx-f3 { animation-delay: -2.2s; }
@keyframes wx-snow { 0% { transform: translate(0,-2.5px); opacity: 0; } 20% { opacity: 1; } 100% { transform: translate(1px,3.5px); opacity: 0; } }
.wx-bolt { animation: wx-flash 6s ease-in-out infinite; }
@keyframes wx-flash { 0%, 86%, 100% { opacity: .85; } 88% { opacity: .25; } 90% { opacity: 1; } 92% { opacity: .5; } 94% { opacity: 1; } }
.wx-fog { animation: wx-fog 6s ease-in-out infinite alternate; }
.wx-fog-2 { animation-delay: -2s; } .wx-fog-3 { animation-delay: -4s; }
@keyframes wx-fog { from { transform: translateX(-1.2px); opacity: .55; } to { transform: translateX(1.2px); opacity: .95; } }
.wx-star { animation: wx-twinkle 3.4s ease-in-out infinite; }
.wx-star-2 { animation-delay: -1.2s; } .wx-star-3 { animation-delay: -2.4s; }
@keyframes wx-twinkle { 0%, 100% { opacity: .35; } 50% { opacity: 1; } }
/* Mientras se mueve el mapa o la pestaña no se ve: quieto */
#wx-layer.wx-still * { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) {
  #wx-layer * { animation: none !important; transition: none !important; }
  #wx-layer.wx-off { opacity: 0; }
}
`

// Ancho aproximado del texto de la temperatura (12 px, cifras tabulares)
const textWidth = (s) => s.length * 6.9 + 1

// uiRects(): rectángulos de los controles fijos de la página que tapan el mapa, en coordenadas del mapa
export function createWeatherLayer({ svgDoc, svgRoot, panZoom, centerOf, nameOf, priorityOf, isDark, onSelect, uiRects }) {
  const layer = svgDoc.createElementNS(NS, 'g')
  layer.setAttribute('id', 'wx-layer')
  layer.classList.add('wx-off')
  const style = svgDoc.createElementNS(NS, 'style')
  style.textContent = STYLE
  layer.appendChild(style)
  const pinsG = svgDoc.createElementNS(NS, 'g')
  layer.appendChild(pinsG)
  svgRoot.appendChild(layer)

  const reduceMotion = () => svgDoc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let data = null // respuesta de /now con byId
  let enabled = false
  let selected = null // INE del pueblo seleccionado
  const pins = new Map() // ine → { el, withTemp }
  const centers = new Map() // ine → {x, y} en unidades del SVG (caché: getBBox es caro)
  const center = (ine) => {
    if (!centers.has(ine)) centers.set(ine, centerOf(ine))
    return centers.get(ine)
  }

  const fmt = (t) => `${Math.round(t)}°`.replace('-', '−')
  const describe = (row) => {
    const name = nameOf(row.id) || row.id
    const sky = skyStateLabel(row.state)
    const model = data?.model?.label || 'modelo'
    const when = data?.validAt ? hour(data.validAt) : ''
    const parts = [`${name}: ${sky.toLowerCase()}`]
    if (row.obs) parts.push(`${fmt(row.obs.t)} medidos en la estación ${stationName(row.obs.station)} (${NETWORKS[row.obs.network]?.label || row.obs.network}, ${ago(row.obs.at)})`)
    else if (row.t !== null && row.t !== undefined) parts.push(`${fmt(row.t)} previstos`)
    parts.push(`predicción ${model}${when ? ` para las ${when}` : ''}${data?.stale ? ' (dato antiguo: no se ha podido actualizar)' : ''}`)
    return parts.join(' · ')
  }

  // ---------- Construcción de un icono ----------
  const build = (row, withTemp, delay) => {
    const c = center(row.id)
    const pin = svgDoc.createElementNS(NS, 'g')
    pin.setAttribute('class', 'wx-pin')
    pin.setAttribute('transform', `translate(${c.x} ${c.y})`)
    pin.setAttribute('data-ine', row.id)
    pin.setAttribute('tabindex', '0')
    pin.setAttribute('role', 'button')
    const label = describe(row)
    pin.setAttribute('aria-label', label)
    const title = svgDoc.createElementNS(NS, 'title')
    title.textContent = label
    pin.appendChild(title)
    const mark = svgDoc.createElementNS(NS, 'g')
    mark.setAttribute('class', 'wx-mark')
    const inner = svgDoc.createElementNS(NS, 'g')
    inner.setAttribute('class', 'wx-in')
    if (delay) inner.style.animationDelay = `${delay}ms`
    const body = svgDoc.createElementNS(NS, 'g')
    body.setAttribute('class', 'wx-body')
    inner.appendChild(body)
    mark.appendChild(inner)
    pin.appendChild(mark)
    fill(body, row, withTemp)
    const open = (ev) => { ev.stopPropagation(); onSelect?.(row.id) }
    pin.addEventListener('click', open)
    pin.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(ev) } })
    return pin
  }

  // Ficha: icono solo (círculo) o icono + temperatura (píldora)
  const tempOf = (row) => (row.obs ? row.obs.t : row.t)
  const fill = (body, row, withTemp) => {
    const t = tempOf(row)
    const text = withTemp && t !== null && t !== undefined ? fmt(t) : null
    const w = text ? 2 * R + textWidth(text) - 4 + (row.obs ? 5 : 0) : 2 * R
    body.innerHTML =
      `<rect class="wx-shadow" x="${-R - 0.5}" y="${-R + 1.5}" width="${w + 1}" height="${2 * R + 0.5}" rx="${R}"/>` +
      `<rect class="wx-chip" x="${-R}" y="${-R}" width="${w}" height="${2 * R}" rx="${R}"/>` +
      `<g transform="scale(1.06)">${ICONS[iconKey(row.state, row.day)] || ''}</g>` +
      (text
        ? (row.obs ? `<circle class="wx-obs" cx="${R + 1}" cy="0" r="2.2"/>` : '') +
          `<text class="wx-temp" x="${R - 2 + (row.obs ? 6 : 0)}" y="4.3">${text}</text>`
        : '')
    body.dataset.temp = text ? '1' : ''
  }

  // ---------- Colocación sin solapes ----------
  const boxOf = (sx, sy, row, withTemp, sel) => {
    const k = sel ? 1.22 : 1
    const t = tempOf(row)
    const w = withTemp && t !== null && t !== undefined ? 2 * R + textWidth(fmt(t)) - 4 + (row.obs ? 5 : 0) : 2 * R
    return { x: sx - R * k, y: sy - R * k, w: w * k, h: 2 * R * k }
  }
  const hits = (a, b, gap) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap

  // Marcas de otras capas (estaciones, rutas, bibliotecas): obstáculos
  const obstacles = () => {
    const out = []
    for (const el of svgDoc.querySelectorAll('#weather-stations .wx-station, #cultural-route > g, #library-markers image, #route-lines .route-stop')) {
      const r = el.getBoundingClientRect()
      if (r.width && r.height) out.push({ x: r.left, y: r.top, w: r.width, h: r.height })
    }
    return out.concat(uiRects?.() || [])
  }

  const layout = () => {
    if (!data) return clearAll()
    const rows = enabled ? data.municipalities : (selected && data.byId.get(selected) ? [data.byId.get(selected)] : [])
    if (!rows.length) return clearAll()
    const ctm = svgRoot.getScreenCTM()
    const view = svgDoc.defaultView
    const W = view.innerWidth, H = view.innerHeight
    if (!ctm || !W || !H) return
    const zoom = panZoom?.getView?.().zoom || 1
    // Separación mínima entre fichas: amplia con la provincia entera, nula de cerca
    const gap = zoom < 1.5 ? 40 : zoom < 2.4 ? 18 : zoom < 3.5 ? 8 : 3
    const placed = obstacles()
    const want = new Map() // ine → withTemp
    const order = rows
      .filter(r => r.id === selected || enabled)
      .map(r => ({ r, p: r.id === selected ? Infinity : (priorityOf(r.id) || 0) }))
      .sort((a, b) => b.p - a.p)
    for (const { r } of order) {
      const c = center(r.id)
      if (!c) continue
      const sx = ctm.a * c.x + ctm.e, sy = ctm.d * c.y + ctm.f
      const sel = r.id === selected
      if (!sel && (sx < -R || sy < -R || sx > W + R || sy > H + R)) continue // fuera de la pantalla: no se dibuja
      const hasT = tempOf(r) !== null && tempOf(r) !== undefined
      let withTemp = hasT
      let box = boxOf(sx, sy, r, withTemp, sel)
      if (!sel && placed.some(b => hits(box, b, gap))) {
        // Sin sitio para la temperatura: solo el icono, si cabe
        withTemp = false
        box = boxOf(sx, sy, r, false, sel)
        if (placed.some(b => hits(box, b, gap))) continue
      }
      placed.push(box)
      want.set(r.id, withTemp)
    }
    apply(want)
  }

  const apply = (want) => {
    const reduce = reduceMotion()
    // Fuera los que ya no tocan
    for (const [ine, p] of pins) {
      if (want.has(ine)) continue
      pins.delete(ine)
      if (reduce) { p.el.remove(); continue }
      p.el.classList.add('wx-leave')
      setTimeout(() => p.el.remove(), LEAVE_MS)
    }
    // Nuevos, escalonados en orden de importancia; los que siguen, con o sin temperatura según el sitio
    let n = 0
    for (const [ine, withTemp] of want) {
      const row = data.byId.get(ine)
      const p = pins.get(ine)
      if (!p) {
        const el = build(row, withTemp, reduce ? 0 : Math.min(n++ * ENTER_STAGGER, 700) + (ine === selected && !enabled ? 180 : 0))
        pins.set(ine, { el, withTemp })
        pinsG.appendChild(el)
      } else if (p.withTemp !== withTemp) {
        fill(p.el.querySelector('.wx-body'), row, withTemp)
        p.withTemp = withTemp
      }
    }
    // El seleccionado, destacado y por encima de los demás
    for (const [ine, p] of pins) p.el.classList.toggle('wx-sel', ine === selected)
    pinsG.classList.toggle('wx-dim', Boolean(selected && enabled))
    const sel = selected && pins.get(selected)
    if (sel && sel.el !== pinsG.lastChild) pinsG.appendChild(sel.el)
  }

  const clearAll = () => {
    for (const [, p] of pins) p.el.remove()
    pins.clear()
  }

  // ---------- Cambios de vista: pausa al moverse y recoloca al pararse ----------
  let settleTimer = null
  let frame = null
  const onView = () => {
    if (!pins.size && !enabled && !selected) return
    layer.classList.add('wx-still')
    clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
      layer.classList.remove('wx-still')
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(layout)
    }, 160)
  }
  const offView = panZoom?.onChange?.(onView)
  const onResize = () => onView()
  svgDoc.defaultView?.addEventListener('resize', onResize)
  const onVisibility = () => layer.classList.toggle('wx-still', document.hidden)
  document.addEventListener('visibilitychange', onVisibility)

  const refreshTheme = () => layer.classList.toggle('wx-dark', Boolean(isDark?.()))
  refreshTheme()

  let hideTimer = null
  return {
    setData(d) {
      data = d
      clearAll() // los textos (hora, medidas) pueden haber cambiado
      layout()
    },
    setEnabled(on) {
      if (enabled === on) return
      enabled = on
      clearTimeout(hideTimer)
      if (on) {
        layer.classList.remove('wx-off')
        layout()
      } else if (selected) {
        layout() // se queda solo el del pueblo seleccionado
      } else {
        // Se desvanece toda la capa y luego se vacía
        layer.classList.add('wx-off')
        hideTimer = setTimeout(() => { if (!enabled && !selected) clearAll() }, reduceMotion() ? 0 : 260)
      }
    },
    setSelected(ine) {
      selected = ine || null
      clearTimeout(hideTimer)
      if (selected) layer.classList.remove('wx-off')
      else if (!enabled) {
        layer.classList.add('wx-off')
        hideTimer = setTimeout(() => { if (!enabled && !selected) clearAll() }, reduceMotion() ? 0 : 260)
        return
      }
      layout()
    },
    refreshTheme,
    relayout: onView,
    destroy() {
      offView?.()
      svgDoc.defaultView?.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
      clearTimeout(settleTimer)
      clearTimeout(hideTimer)
      layer.remove()
    }
  }
}
