<template>
  <div class="cd" role="dialog" aria-modal="true" aria-label="Dividir la tierra en dos partes">
    <header class="cd-head">
      <button type="button" class="cd-x" @click="$emit('cancelar')">‹ Cancelar</button>
      <strong>Dividir {{ nombre }}</strong>
    </header>
    <div ref="mapEl" class="cd-map"></div>
    <section class="cd-panel">
      <p v-if="puntos.length < 2" class="cd-ayuda">
        <template v-if="!puntos.length">Toca <strong>un extremo</strong> de la linde que separa los dos cultivos. Puedes tocar un poco fuera de la tierra.</template>
        <template v-else>Ahora toca <strong>el otro extremo</strong> de la linde.</template>
      </p>
      <template v-else-if="partes">
        <div class="cd-partes">
          <label class="cd-parte"><span><i class="a"></i>Parte 1</span>
            <input v-model="haA" inputmode="decimal" aria-label="Hectáreas de la parte 1" @change="ajustarA">
            <small>ha</small>
          </label>
          <label class="cd-parte"><span><i class="b"></i>Parte 2</span>
            <input v-model="haB" inputmode="decimal" aria-label="Hectáreas de la parte 2" @change="ajustarB">
            <small>ha</small>
          </label>
        </div>
        <p class="cd-nota">Cambia las hectáreas de una parte y la raya se mueve sola, en paralelo.</p>
        <div class="cd-acc">
          <button type="button" class="cd-btn sec" @click="empezar">Trazar otra vez</button>
          <button type="button" class="cd-btn" :disabled="!partes[0] || !partes[1]" @click="usar">Usar estas dos partes</button>
        </div>
      </template>
      <p v-else class="cd-ayuda">Esa raya no corta la tierra. <button type="button" class="cd-link" @click="empezar">Trazar otra vez</button></p>
    </section>
  </div>
</template>

<script>
// Dividir una tierra en dos con una raya: se toca un extremo y otro de la linde; luego se ajustan las hectáreas.
import { ref, shallowRef, onMounted, onBeforeUnmount } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { preparar } from './partir'

const ORTO = 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&format=image/jpeg&tilematrix={z}&tilerow={y}&tilecol={x}'
const COLOR_A = '#f9a825'
const COLOR_B = '#43a047'
const haTxt = (m2) => (Math.round(m2 / 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })
const parseHa = (s) => Number(String(s || '').replace(/\./g, '').replace(',', '.'))

export default {
  name: 'CampoDividir',
  props: {
    geometria: { type: Object, required: true },
    nombre: { type: String, default: '' }
  },
  emits: ['hecho', 'cancelar'],
  setup(props, { emit }) {
    const mapEl = ref(null)
    const puntos = ref([])
    const partes = shallowRef(null)
    const haA = ref('')
    const haB = ref('')
    let map = null
    let capa = null
    let div = null
    let desp = 0

    function pintar() {
      capa.clearLayers()
      puntos.value.forEach(p => L.circleMarker([p[1], p[0]], { radius: 7, color: '#fff', weight: 2, fillColor: '#e53935', fillOpacity: 1, interactive: false }).addTo(capa))
      if (!div) return
      const [A, B] = partes.value || []
      if (A) L.geoJSON(A.geometria, { style: { color: '#fff', weight: 2, fillColor: COLOR_A, fillOpacity: 0.55 }, interactive: false }).addTo(capa)
      if (B) L.geoJSON(B.geometria, { style: { color: '#fff', weight: 2, fillColor: COLOR_B, fillOpacity: 0.55 }, interactive: false }).addTo(capa)
      L.polyline(div.raya(desp).map(p => [p[1], p[0]]), { color: '#e53935', weight: 3, dashArray: '8 6', interactive: false }).addTo(capa)
    }
    function calcular() {
      partes.value = div.partes(desp)
      const [A, B] = partes.value
      haA.value = A ? haTxt(A.superficie) : '0'
      haB.value = B ? haTxt(B.superficie) : '0'
      if (!A || !B) partes.value = null
      pintar()
    }
    const total = () => (partes.value ? partes.value[0].superficie + partes.value[1].superficie : 0)
    function ajustarA() {
      const m2 = parseHa(haA.value) * 10000
      if (!(m2 > 0) || m2 >= total()) { calcular(); return }
      desp = div.ajustar(m2)
      calcular()
    }
    function ajustarB() {
      const m2 = parseHa(haB.value) * 10000
      if (!(m2 > 0) || m2 >= total()) { calcular(); return }
      desp = div.ajustar(total() - m2)
      calcular()
    }
    function empezar() { puntos.value = []; div = null; partes.value = null; desp = 0; pintar() }
    function usar() { if (partes.value) emit('hecho', partes.value) }

    onMounted(() => {
      map = L.map(mapEl.value, { zoomControl: true, attributionControl: true, doubleClickZoom: false })
      map.attributionControl.setPrefix(false)
      L.tileLayer(ORTO, { maxZoom: 20, maxNativeZoom: 19, attribution: 'PNOA © IGN' }).addTo(map)
      const contorno = L.geoJSON(props.geometria, { style: { color: '#ffeb3b', weight: 3, fill: false }, interactive: false }).addTo(map)
      map.fitBounds(contorno.getBounds(), { padding: [24, 24] })
      capa = L.layerGroup().addTo(map)
      map.on('click', (e) => {
        if (puntos.value.length >= 2) return
        puntos.value = [...puntos.value, [e.latlng.lng, e.latlng.lat]]
        if (puntos.value.length === 2) {
          div = preparar(props.geometria, puntos.value[0], puntos.value[1])
          if (div) { desp = 0; calcular() } else pintar()
        } else pintar()
      })
    })
    onBeforeUnmount(() => { map?.remove(); map = null })

    return { mapEl, puntos, partes, haA, haB, ajustarA, ajustarB, empezar, usar }
  }
}
</script>

<style scoped>
.cd { position: fixed; inset: 0; z-index: 20; display: flex; flex-direction: column; background: var(--bg-secondary); }
.cd-head { display: flex; align-items: center; gap: 12px; height: calc(var(--cp-head) + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 16px 0; background: var(--primary-color); color: #fff; }
.cd-x { border: 0; background: none; color: #fff; font: inherit; font-weight: 700; padding: 6px 0; cursor: pointer; }
.cd-map { flex: 1; min-height: 0; z-index: 0; }
.cd-panel { padding: 14px 14px calc(14px + env(safe-area-inset-bottom)); background: var(--bg-primary); color: var(--text-primary); border-top: 1px solid var(--border-primary); }
.cd-ayuda { margin: 0; font-size: 17px; }
.cd-partes { display: flex; gap: 10px; }
.cd-parte { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-weight: 700; }
.cd-parte span { width: 100%; display: flex; align-items: center; gap: 6px; }
.cd-parte i { width: 16px; height: 16px; border-radius: 4px; }
.cd-parte i.a { background: #f9a825; }
.cd-parte i.b { background: #43a047; }
.cd-parte input { width: 0; flex: 1; min-height: 50px; padding: 0 12px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; font-size: 20px; }
.cd-nota { margin: 8px 0 12px; color: var(--text-secondary); font-size: 14px; }
.cd-acc { display: flex; gap: 8px; }
.cd-btn { flex: 1; min-height: 50px; border: 0; border-radius: 12px; background: var(--primary-color); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.cd-btn.sec { flex: 0 0 auto; padding: 0 14px; background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border-primary); }
.cd-btn:disabled { opacity: 0.55; }
.cd-link { border: 0; background: none; padding: 0; color: var(--primary-color); font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
</style>
