<template>
  <div class="cd" role="dialog" aria-modal="true" aria-label="Dividir la tierra en partes">
    <header class="cd-head">
      <button type="button" class="cd-x" @click="$emit('cancelar')">‹ Cancelar</button>
      <strong>Dividir {{ nombre }}</strong>
    </header>
    <div ref="mapEl" class="cd-map"></div>
    <section class="cd-panel">
      <p v-if="modo === 'elegir'" class="cd-ayuda">Toca en el mapa <strong>la parte que quieres partir</strong>. <button type="button" class="cd-link" @click="modo = 'listo'">Mejor no</button></p>
      <p v-else-if="modo === 'trazar'" class="cd-ayuda">
        <template v-if="!puntos.length">Toca <strong>un extremo</strong> de la linde que separa los cultivos<template v-if="hojas.length > 1"> dentro de la parte marcada</template>. Puedes tocar un poco fuera.</template>
        <template v-else>Ahora toca <strong>el otro extremo</strong> de la linde.</template>
        <button v-if="hojas.length > 1" type="button" class="cd-link" @click="cancelarRaya">Mejor no</button>
      </p>
      <p v-if="aviso" class="cd-aviso" role="status">{{ aviso }}</p>

      <template v-if="hojas.length > 1 && modo === 'listo'">
        <div class="cd-partes">
          <label v-for="(h, i) in hojas" :key="h.id" class="cd-parte">
            <span><i :style="{ background: COLORES[i] }"></i>Parte {{ i + 1 }}</span>
            <input :value="haTxt(h.superficie)" inputmode="decimal" :aria-label="`Hectáreas de la parte ${i + 1}`" @change="cambiarHa(h, $event.target.value)">
            <small>ha</small>
          </label>
        </div>
        <p class="cd-nota">Cambia las hectáreas de una parte y su raya se mueve sola, en paralelo.</p>
        <div class="cd-acc">
          <button type="button" class="cd-btn sec" @click="deshacer">Quitar la última raya</button>
          <button v-if="hojas.length < MAX" type="button" class="cd-btn sec" @click="modo = 'elegir'">✂️ Partir otra parte</button>
        </div>
        <button type="button" class="cd-btn ancho" @click="usar">Usar estas {{ hojas.length }} partes</button>
      </template>
    </section>
  </div>
</template>

<script>
// Dividir una tierra en partes (hasta 4) con rayas: la primera parte la tierra en dos; luego se toca una parte y se
// traza otra raya dentro de ella. Cada raya se puede mover en paralelo poniendo las hectáreas de una de sus partes.
//
// Las rayas forman un árbol: cada corte tiene su parte de partida, sus dos puntos y cuánto se ha movido; las partes
// finales son las hojas. Al mover una raya se recalculan los cortes que cuelgan de ella.
import { ref, shallowRef, onMounted, onBeforeUnmount } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { preparar } from './partir'
import { pointInGeometry, geometryArea } from '@/utils/sigpac'

const ORTO = 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&format=image/jpeg&tilematrix={z}&tilerow={y}&tilecol={x}'
const COLORES = ['#f9a825', '#43a047', '#1e88e5', '#ec407a']
const MAX = 4
const haTxt = (m2) => (Math.round(m2 / 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })
const parseHa = (s) => Number(String(s || '').replace(/\./g, '').replace(',', '.'))
let ids = 0

export default {
  name: 'CampoDividir',
  props: {
    geometria: { type: Object, required: true },
    nombre: { type: String, default: '' }
  },
  emits: ['hecho', 'cancelar'],
  setup(props, { emit }) {
    const mapEl = ref(null)
    const modo = ref('trazar') // trazar | elegir | listo
    const puntos = ref([])
    const aviso = ref('')
    const hojas = shallowRef([])
    let raiz = null
    let objetivo = null // la parte que se va a partir
    const cortes = [] // en orden, para deshacer
    let map = null
    let capa = null

    const nodo = (geometria, padre = null) => ({ id: ++ids, geometria, padre, corte: null })
    const superficieDe = (n) => geometryArea(n.geometria)

    // Recalcula un corte y lo que cuelga de él. false si alguna raya ha dejado de cortar.
    function rehacer(n) {
      if (!n.corte) return true
      const c = n.corte
      c.div = preparar(n.geometria, c.p1, c.p2)
      const ps = c.div?.partes(c.desp)
      if (!ps || !ps[0] || !ps[1]) return false
      c.hijos[0].geometria = ps[0].geometria
      c.hijos[1].geometria = ps[1].geometria
      return rehacer(c.hijos[0]) && rehacer(c.hijos[1])
    }
    function listarHojas() {
      const out = []
      const ir = (n) => (n.corte ? (ir(n.corte.hijos[0]), ir(n.corte.hijos[1])) : out.push({ id: n.id, nodo: n, geometria: n.geometria, superficie: superficieDe(n) }))
      ir(raiz)
      hojas.value = out
    }

    function pintar() {
      capa.clearLayers()
      const varias = hojas.value.length > 1
      hojas.value.forEach((h, i) => {
        const elegida = objetivo === h.nodo && modo.value === 'trazar'
        L.geoJSON(h.geometria, { style: { color: elegida ? '#ffeb3b' : '#ffffff', weight: elegida ? 4 : 2, fillColor: varias ? COLORES[i] : '#ffffff', fillOpacity: varias ? 0.5 : 0.05 }, interactive: false }).addTo(capa)
      })
      for (const c of cortes) {
        if (c.div) L.polyline(c.div.raya(c.desp).map(p => [p[1], p[0]]), { color: '#e53935', weight: 3, dashArray: '8 6', interactive: false }).addTo(capa)
      }
      puntos.value.forEach(p => L.circleMarker([p[1], p[0]], { radius: 7, color: '#fff', weight: 2, fillColor: '#e53935', fillOpacity: 1, interactive: false }).addTo(capa))
    }

    function cortar(p1, p2) {
      const n = objetivo
      const div = preparar(n.geometria, p1, p2)
      const ps = div?.partes(0)
      if (!ps || !ps[0] || !ps[1]) { aviso.value = 'Esa raya no corta la parte: tócala otra vez, de lado a lado.'; puntos.value = []; pintar(); return }
      n.corte = { p1, p2, desp: 0, div, hijos: [nodo(ps[0].geometria, n), nodo(ps[1].geometria, n)] }
      cortes.push(n.corte)
      Object.assign(n.corte, { nodo: n })
      puntos.value = []
      aviso.value = ''
      modo.value = 'listo'
      objetivo = null
      listarHojas()
      pintar()
    }

    // Hectáreas de una parte: se mueve la raya que la separó de su hermana
    function cambiarHa(h, txt) {
      const m2 = parseHa(txt) * 10000
      const padre = h.nodo.padre
      if (!padre || !(m2 > 0)) { listarHojas(); return }
      const c = padre.corte
      const total = superficieDe(padre)
      if (m2 >= total) { aviso.value = `Esa parte no puede tener ${haTxt(m2)} ha: entre ella y la de al lado hay ${haTxt(total)} ha.`; listarHojas(); return }
      const antes = c.desp
      c.desp = c.div.ajustar(c.hijos[0] === h.nodo ? m2 : total - m2)
      if (!rehacer(padre)) { c.desp = antes; rehacer(padre); aviso.value = 'Moviendo tanto esa raya, otra deja de cortar. Prueba con otras hectáreas o quita la última raya.' } else aviso.value = ''
      listarHojas()
      pintar()
    }

    function deshacer() {
      const c = cortes.pop()
      if (!c) return
      c.nodo.corte = null
      listarHojas()
      modo.value = hojas.value.length > 1 ? 'listo' : 'trazar'
      objetivo = hojas.value.length > 1 ? null : raiz
      puntos.value = []
      aviso.value = ''
      pintar()
    }
    function cancelarRaya() { modo.value = 'listo'; objetivo = null; puntos.value = []; pintar() }
    function usar() { emit('hecho', hojas.value.map(h => ({ geometria: h.geometria, superficie: h.superficie }))) }

    onMounted(() => {
      raiz = nodo(props.geometria)
      objetivo = raiz
      listarHojas()
      map = L.map(mapEl.value, { zoomControl: true, attributionControl: true, doubleClickZoom: false })
      map.attributionControl.setPrefix(false)
      L.tileLayer(ORTO, { maxZoom: 20, maxNativeZoom: 19, attribution: 'PNOA © IGN' }).addTo(map)
      const contorno = L.geoJSON(props.geometria, { style: { color: '#ffeb3b', weight: 3, fill: false }, interactive: false }).addTo(map)
      map.fitBounds(contorno.getBounds(), { padding: [24, 24] })
      capa = L.layerGroup().addTo(map)
      pintar()
      map.on('click', (e) => {
        const p = [e.latlng.lng, e.latlng.lat]
        if (modo.value === 'elegir') {
          const h = hojas.value.find(x => pointInGeometry(p, x.geometria))
          if (!h) { aviso.value = 'Ahí no hay ninguna parte: toca dentro de la tierra.'; return }
          objetivo = h.nodo
          aviso.value = ''
          modo.value = 'trazar'
          pintar()
          return
        }
        if (modo.value !== 'trazar') return
        puntos.value = [...puntos.value, p]
        if (puntos.value.length === 2) cortar(puntos.value[0], puntos.value[1])
        else pintar()
      })
    })
    onBeforeUnmount(() => { map?.remove(); map = null })

    return { mapEl, modo, puntos, aviso, hojas, COLORES, MAX, haTxt, cambiarHa, deshacer, cancelarRaya, usar }
  }
}
</script>

<style scoped>
.cd { position: fixed; inset: 0; z-index: 20; display: flex; flex-direction: column; background: var(--bg-secondary); }
.cd-head { display: flex; align-items: center; gap: 12px; height: calc(var(--cp-head) + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 16px 0; background: var(--primary-color); color: #fff; }
.cd-x { border: 0; background: none; color: #fff; font: inherit; font-weight: 700; padding: 6px 0; cursor: pointer; }
.cd-map { flex: 1; min-height: 0; z-index: 0; }
.cd-panel { max-height: 55vh; overflow-y: auto; padding: 14px 14px calc(14px + env(safe-area-inset-bottom)); background: var(--bg-primary); color: var(--text-primary); border-top: 1px solid var(--border-primary); }
.cd-ayuda { margin: 0; font-size: 17px; }
.cd-aviso { margin: 8px 0 0; color: var(--falla); font-size: 15px; }
.cd-partes { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.cd-parte { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-weight: 700; }
.cd-parte span { width: 100%; display: flex; align-items: center; gap: 6px; }
.cd-parte i { width: 16px; height: 16px; border-radius: 4px; }
.cd-parte input { width: 0; flex: 1; min-height: 48px; padding: 0 12px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; font-size: 19px; }
.cd-nota { margin: 8px 0 10px; color: var(--text-secondary); font-size: 14px; }
.cd-acc { display: flex; gap: 8px; margin-bottom: 8px; }
.cd-btn { flex: 1; min-height: 48px; padding: 0 12px; border: 0; border-radius: 12px; background: var(--primary-color); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.cd-btn.sec { background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border-primary); font-size: 15px; }
.cd-btn.ancho { width: 100%; }
.cd-link { border: 0; background: none; padding: 0 0 0 6px; color: var(--primary-color); font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
</style>
