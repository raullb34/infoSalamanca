<template>
  <div class="cm" :class="{ mini }">
    <div ref="mapEl" class="cm-map" :aria-label="mini ? 'La tierra sobre la ortofoto' : 'Mapa de mis tierras'" role="region"></div>

    <template v-if="!mini">
      <div class="cm-ctrl">
        <div class="cm-base" role="group" aria-label="Fondo">
          <button v-for="b in BASES" :key="b.id" type="button" :aria-pressed="base === b.id" @click="setBase(b.id)">{{ b.label }}</button>
        </div>
        <button type="button" class="cm-gps" :disabled="localizando" @click="dondeEstoy">{{ localizando ? 'Buscando…' : '📍 ¿Dónde estoy?' }}</button>
        <button v-if="tierras.length" type="button" class="cm-gps" @click="verTodas">Mis tierras</button>
      </div>

      <!-- Ficha de lo tocado -->
      <section v-if="sel" class="cm-ficha" role="dialog" aria-label="Recinto">
        <button type="button" class="cm-x" aria-label="Cerrar" @click="cerrarFicha">✕</button>
        <p v-if="sel.duda" class="cm-sub">📍 Estás cerca de una linde: comprueba que es esta.</p>
        <template v-if="sel.mia">
          <strong>{{ sel.mia.nombre }}</strong>
          <p class="cm-sub">Pol. {{ sel.p.pol }} · Parc. {{ sel.p.par }} · Rec. {{ sel.p.rec }} · {{ ha(sel.p.sup) }}</p>
          <p v-if="sel.mia.lineas.length" class="cm-lineas">
            <span v-for="(l, i) in sel.mia.lineas" :key="i" class="cm-l"><i :style="{ background: l.color }"></i>{{ l.nombre }} · {{ ha(l.superficie) }}</span>
          </p>
          <p v-else class="cm-sub">En {{ campaña }}: sin decidir.</p>
          <button type="button" class="cm-btn" @click="$emit('abrir', sel.mia.id)">Abrir esta tierra</button>
        </template>
        <template v-else>
          <strong>Pol. {{ sel.p.pol }} · Parc. {{ sel.p.par }} · Rec. {{ sel.p.rec }}</strong>
          <p class="cm-sub">{{ usoDe(sel.p.uso).nombre }} · {{ ha(sel.p.sup) }}<template v-if="sel.p.reg > 0"> · regadío {{ sel.p.reg }} %</template></p>
          <label class="cm-field">Nombre (como la llamas tú)<input v-model="alias" type="text" maxlength="80" placeholder="p. ej. Camino del Monte"></label>
          <button type="button" class="cm-btn" :disabled="ocupado" @click="$emit('guardar', sel.p, alias)">Es mía: guardarla</button>
        </template>
      </section>
      <p v-else-if="gpsMsg" class="cm-ficha cm-msg" role="status">{{ gpsMsg }} <button type="button" class="cm-x" aria-label="Cerrar" @click="gpsMsg = ''">✕</button></p>

      <ul class="cm-leyenda" aria-label="Leyenda">
        <li v-for="c in LEYENDA" :key="c.t"><i :style="{ background: c.color }"></i>{{ c.t }}</li>
        <li><i class="mal"></i>Revisar</li>
      </ul>
      <p class="cm-atr">Ortofoto y mapa: PNOA e IGN (CC BY 4.0). Recintos: SIGPAC.</p>
    </template>
  </div>
</template>

<script>
// Mapa de «Mi campo»: la ortofoto del PNOA (o el mapa del IGN) con los recintos del SIGPAC del pueblo y mis tierras
// coloreadas por lo que llevan en la campaña. En modo `mini`, solo una tierra sobre la ortofoto, sin tocar.
import { ref, shallowRef, watch, onMounted, onBeforeUnmount } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { loadSigpac, usoDe, candidatosEn } from '@/utils/sigpac'
import { COLORES } from './colores'

const WMTS = (service, layer) => `https://www.ign.es/wmts/${service}?service=WMTS&request=GetTile&version=1.0.0&layer=${layer}&style=default&tilematrixset=GoogleMapsCompatible&format=image/jpeg&tilematrix={z}&tilerow={y}&tilecol={x}`
const BASES = [
  { id: 'orto', label: 'Ortofoto', url: WMTS('pnoa-ma', 'OI.OrthoimageCoverage'), attribution: 'PNOA © IGN', nativo: 19 },
  { id: 'mapa', label: 'Mapa', url: WMTS('ign-base', 'IGNBaseTodo'), attribution: '© IGN', nativo: 17 }
]
const LEYENDA = [
  { t: 'Cereal', color: COLORES.cereal }, { t: 'Leguminosa', color: COLORES.leguminosa }, { t: 'Otra mejorante', color: COLORES.mejorante },
  { t: 'Barbecho', color: COLORES.barbecho }, { t: 'Otro', color: COLORES.otro }, { t: 'Sin decidir', color: COLORES.nada }
]
const MAL = '#e53935'

export default {
  name: 'CampoMapa',
  props: {
    ine: { type: String, default: '37022' },
    // Mis tierras: [{ id, ref, geometria, nombre, color, mal, lineas: [{ nombre, superficie, color }] }]
    tierras: { type: Array, default: () => [] },
    campaña: { type: Number, default: null },
    foco: { type: String, default: null },
    mini: { type: Boolean, default: false },
    ocupado: { type: Boolean, default: false }
  },
  emits: ['abrir', 'guardar'],
  setup(props) {
    const mapEl = ref(null)
    const base = ref(localStorage.getItem('campo-base') || 'orto')
    const sel = shallowRef(null)
    const alias = ref('')
    const localizando = ref(false)
    const gpsMsg = ref('')
    let map = null
    let baseLayer = null
    let todos = null // recintos del SIGPAC del pueblo
    let mias = null // mis tierras
    let marca = null // recinto tocado
    let gpsLayer = null
    let sigpac = null

    const ha = (m2) => `${(m2 / 10000).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha`
    const miaDe = (p) => props.tierras.find(t => t.ref.pol === p.pol && t.ref.par === p.par && t.ref.rec === p.rec) || null

    function setBase(id) {
      base.value = id
      try { localStorage.setItem('campo-base', id) } catch { /* sin almacenamiento */ }
      const b = BASES.find(x => x.id === id)
      if (baseLayer) map.removeLayer(baseLayer)
      baseLayer = L.tileLayer(b.url, { maxZoom: 20, maxNativeZoom: b.nativo, attribution: b.attribution }).addTo(map)
      baseLayer.bringToBack()
      todos?.setStyle(estiloOtro)
    }

    const estiloOtro = () => ({ color: '#ffffff', weight: 0.8, opacity: base.value === 'orto' ? 0.55 : 0.8, fill: true, fillOpacity: 0 })
    const estiloMia = (t) => ({
      color: t.mal ? MAL : '#ffffff', weight: t.mal ? 3 : 2, opacity: 1,
      fillColor: t.color, fillOpacity: props.mini ? 0.18 : base.value === 'orto' ? 0.45 : 0.6
    })

    // Mis tierras: se repintan cuando cambia el plan o la campaña
    function pintarMias() {
      if (!map) return
      if (mias) map.removeLayer(mias)
      const lista = props.mini ? props.tierras.filter(t => t.id === props.foco) : props.tierras
      mias = L.layerGroup(lista.filter(t => t.geometria).map(t => {
        const capa = L.geoJSON({ type: 'Feature', geometry: t.geometria, properties: {} }, { style: () => estiloMia(t), interactive: !props.mini })
        if (!props.mini) {
          capa.on('click', (e) => { L.DomEvent.stopPropagation(e); tocar({ ...t.ref, sup: t.superficie, uso: t.uso }, capa) })
          capa.bindTooltip(t.nombre, { permanent: true, direction: 'center', className: 'cm-nombre' })
        }
        return capa
      })).addTo(map)
      etiquetas()
    }
    // Los nombres solo cuando se ven bien
    const etiquetas = () => mias?.eachLayer(c => { const tt = c.getTooltip?.(); if (tt) c[map.getZoom() >= 15 ? 'openTooltip' : 'closeTooltip']() })

    function tocar(p, capa) {
      const mia = miaDe(p)
      sel.value = { p, mia }
      alias.value = ''
      gpsMsg.value = ''
      if (marca) map.removeLayer(marca)
      marca = L.geoJSON(capa.toGeoJSON(), { style: { color: '#ffeb3b', weight: 4, fill: false }, interactive: false }).addTo(map)
    }
    function cerrarFicha() { sel.value = null; if (marca) { map.removeLayer(marca); marca = null } }

    function encuadrar() {
      if (props.foco) {
        const t = props.tierras.find(x => x.id === props.foco)
        if (t?.geometria) return map.fitBounds(L.geoJSON(t.geometria).getBounds(), { padding: props.mini ? [12, 12] : [40, 40], maxZoom: 18 })
      }
      verTodas()
    }
    function verTodas() {
      const conGeo = props.tierras.filter(t => t.geometria)
      if (conGeo.length) map.fitBounds(L.geoJSON({ type: 'FeatureCollection', features: conGeo.map(t => ({ type: 'Feature', geometry: t.geometria, properties: {} })) }).getBounds(), { padding: [30, 30], maxZoom: 17 })
      else if (todos) map.fitBounds(todos.getBounds(), { padding: [8, 8] })
    }

    async function cargarSigpac() {
      try {
        sigpac = await loadSigpac(props.ine)
        todos = L.geoJSON(sigpac, {
          style: estiloOtro,
          onEachFeature: (f, capa) => capa.on('click', (e) => { L.DomEvent.stopPropagation(e); tocar(f.properties, capa) })
        }).addTo(map)
        todos.bringToBack()
        if (!props.tierras.length && !props.foco) map.fitBounds(todos.getBounds(), { padding: [8, 8] })
      } catch { gpsMsg.value = 'No se han podido cargar los recintos del SIGPAC (¿sin conexión?).' }
    }

    // GPS: en qué recinto estoy (y si es mío)
    function dondeEstoy() {
      if (!navigator.geolocation) { gpsMsg.value = 'Este teléfono no da la posición.'; return }
      localizando.value = true
      navigator.geolocation.getCurrentPosition((pos) => {
        localizando.value = false
        const { latitude: lat, longitude: lng, accuracy } = pos.coords
        if (gpsLayer) map.removeLayer(gpsLayer)
        gpsLayer = L.layerGroup([
          L.circle([lat, lng], { radius: accuracy, color: '#1e88e5', weight: 1, fillOpacity: 0.12, interactive: false }),
          L.circleMarker([lat, lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#1e88e5', fillOpacity: 1, interactive: false })
        ]).addTo(map)
        map.setView([lat, lng], Math.max(map.getZoom(), 17))
        const { candidatos, seguro } = sigpac ? candidatosEn(sigpac.features, [lng, lat], accuracy) : { candidatos: [] }
        if (!candidatos.length) { gpsMsg.value = `No estás en ningún recinto del SIGPAC de este pueblo (precisión ${Math.round(accuracy)} m).`; return }
        const f = candidatos[0].feature
        const capa = todos.getLayers().find(c => c.feature === f)
        if (capa) tocar(f.properties, capa)
        // Cerca de una linde, la posición no basta para estar seguro
        if (!seguro && sel.value) sel.value = { ...sel.value, duda: true }
      }, (err) => {
        localizando.value = false
        gpsMsg.value = err.code === 1 ? 'Para saber dónde estás, permite la ubicación a esta app.' : 'No se ha podido saber dónde estás.'
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 })
    }

    onMounted(() => {
      map = L.map(mapEl.value, {
        preferCanvas: true, zoomControl: !props.mini, attributionControl: !props.mini, minZoom: 11,
        dragging: !props.mini, touchZoom: !props.mini, scrollWheelZoom: !props.mini, doubleClickZoom: !props.mini, boxZoom: false, keyboard: !props.mini
      })
      map.attributionControl?.setPrefix(false)
      map.setView([40.99, -5.6], 13)
      setBase(props.mini ? 'orto' : base.value)
      map.on('zoomend', etiquetas)
      map.on('click', () => { if (!props.mini) cerrarFicha() })
      pintarMias()
      encuadrar()
      if (!props.mini) cargarSigpac()
    })
    onBeforeUnmount(() => { map?.remove(); map = null })

    watch(() => props.tierras, () => {
      pintarMias()
      if (sel.value) sel.value = { ...sel.value, mia: miaDe(sel.value.p) }
    })
    watch(() => props.foco, () => { if (map) { pintarMias(); encuadrar() } })

    return { mapEl, base, sel, alias, localizando, gpsMsg, BASES, LEYENDA, setBase, cerrarFicha, verTodas, dondeEstoy, ha, usoDe }
  }
}
</script>

<style scoped>
.cm { position: relative; }
.cm-map { height: max(340px, calc(100dvh - 290px)); border-radius: 16px; overflow: hidden; border: 1px solid var(--border-primary); background: #cfd8cf; z-index: 0; }
.cm.mini .cm-map { height: 180px; border-radius: 12px; }
.cm-ctrl { position: absolute; top: 10px; right: 10px; z-index: 2; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.cm-base { display: flex; border-radius: 10px; overflow: hidden; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3); }
.cm-base button, .cm-gps { min-height: 40px; padding: 0 12px; border: 0; background: #fff; color: #1d2b1f; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.cm-base button[aria-pressed="true"] { background: #2e7d32; color: #fff; }
.cm-gps { border-radius: 10px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3); }
.cm-ficha { position: absolute; left: 10px; right: 10px; bottom: 10px; z-index: 2; margin: 0; padding: 14px 44px 14px 14px; border-radius: 14px; background: var(--bg-primary); color: var(--text-primary); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35); }
.cm-msg { font-size: 15px; }
.cm-x { position: absolute; top: 6px; right: 6px; width: 36px; height: 36px; border: 0; background: none; color: var(--text-secondary); font-size: 18px; cursor: pointer; }
.cm-sub { margin: 2px 0 8px; color: var(--text-secondary); font-size: 14px; }
.cm-lineas { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 10px; }
.cm-l { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: var(--bg-secondary); font-size: 14px; }
.cm-l i, .cm-leyenda i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; border: 1px solid rgba(0, 0, 0, 0.25); }
.cm-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; font-size: 14px; font-weight: 600; color: var(--text-secondary); }
.cm-field input { min-height: 46px; padding: 0 12px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; }
.cm-btn { min-height: 46px; width: 100%; border: 0; border-radius: 12px; background: var(--primary-color); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.cm-btn:disabled { opacity: 0.55; }
.cm-leyenda { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 8px 4px 0; padding: 0; list-style: none; font-size: 13px; color: var(--text-secondary); }
.cm-leyenda li { display: inline-flex; align-items: center; gap: 5px; }
.cm-leyenda i.mal { background: transparent; border: 2px solid #e53935; }
.cm-atr { margin: 4px 4px 0; font-size: 12px; color: var(--text-secondary); }
:deep(.cm-nombre) { padding: 1px 6px; border: 0; border-radius: 6px; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 12px; font-weight: 700; box-shadow: none; white-space: nowrap; }
:deep(.cm-nombre)::before { display: none; }
</style>
