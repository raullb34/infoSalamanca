<template>
  <div class="cm" :class="{ mini }">
    <div ref="mapEl" class="cm-map" :aria-label="mini ? 'La tierra sobre la ortofoto' : 'Mapa de mis tierras'" role="region"></div>

    <template v-if="!mini">
      <!-- Arriba: lo que pone el padre (estado de la campaña, instalar) -->
      <div class="cm-top"><slot name="arriba" /></div>

      <div v-show="!busca.abierta && !sel" class="cm-ctrl">
        <button type="button" class="cm-red" :aria-label="base === 'orto' ? 'Ver el mapa' : 'Ver la foto aérea'" :title="base === 'orto' ? 'Ver el mapa' : 'Ver la foto aérea'" @click="setBase(base === 'orto' ? 'mapa' : 'orto')">{{ base === 'orto' ? '🗺️' : '🛰️' }}</button>
        <button type="button" class="cm-red" aria-label="Buscar por polígono y parcela" title="Buscar por polígono y parcela" @click="abrirBusca">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4" /><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" /></svg>
        </button>
        <!-- Dónde estoy: el punto azul de siempre -->
        <button type="button" class="cm-red cm-yo" :class="{ buscando: localizando }" :aria-label="localizando ? 'Buscando dónde estás' : 'Dónde estoy'" title="Dónde estoy" @click="dondeEstoy">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" /><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round" /><circle cx="12" cy="12" r="3.4" fill="currentColor" /></svg>
        </button>
      </div>
      <!-- Leyenda a la izquierda; con un toque se recoge -->
      <button v-if="tierras.length" v-show="!busca.abierta && !sel" type="button" class="cm-leyenda" :class="{ recogida: !leyenda }" :aria-expanded="leyenda" :aria-label="leyenda ? 'Leyenda (toca para recogerla)' : 'Ver la leyenda'" @click="cambiarLeyenda">
        <template v-if="leyenda">
          <span v-for="c in LEYENDA" :key="c.t"><i :style="{ background: c.color }"></i>{{ c.t }}</span>
          <span><i class="mia"></i>Tus tierras</span>
          <span><i :style="{ background: COLORES.ajena }"></i>De otra persona</span>
          <span><b class="mal">⚠</b>Algo que revisar</span>
        </template>
        <span v-else><b class="cm-info" aria-hidden="true">i</b>Leyenda</span>
      </button>

      <!-- Abajo: una sola hoja cada vez -->
      <section v-if="busca.abierta" class="cm-ficha" aria-label="Buscar una parcela">
        <button type="button" class="cm-x" aria-label="Cerrar" @click="busca.abierta = false">✕</button>
        <strong>Buscar por polígono y parcela</strong>
        <div class="cm-fila">
          <label class="cm-field">Polígono<input v-model.trim="busca.pol" inputmode="numeric" maxlength="4"></label>
          <label class="cm-field">Parcela<input ref="parEl" v-model.trim="busca.par" inputmode="numeric" maxlength="6" @keyup.enter="buscar"></label>
          <button type="button" class="cm-btn corto" :disabled="!busca.pol || !busca.par" @click="buscar">Buscar</button>
        </div>
        <p v-if="busca.msg" class="cm-sub">{{ busca.msg }}</p>
      </section>
      <section v-else-if="sel" class="cm-ficha" aria-label="Recinto">
        <button type="button" class="cm-x" aria-label="Cerrar" @click="cerrarFicha">✕</button>
        <p v-if="sel.duda" class="cm-sub">📍 Estás cerca de una linde: comprueba que es esta.</p>
        <p v-if="sel.varios" class="cm-sub">Esta parcela tiene {{ sel.varios }} recintos: si no es este, toca el tuyo.</p>
        <template v-if="sel.mia">
          <strong>{{ sel.mia.nombre }}</strong>
          <p class="cm-sub">Pol. {{ sel.p.pol }} · Parc. {{ sel.p.par }} · Rec. {{ sel.p.rec }} · {{ ha(sel.p.sup) }}</p>
          <p v-if="sel.mia.lineas.length" class="cm-lineas">
            <span v-for="(l, i) in sel.mia.lineas" :key="i" class="cm-l"><i :style="{ background: l.color }"></i>{{ l.nombre }} · {{ ha(l.superficie) }}</span>
          </p>
          <p v-else class="cm-sub">En {{ campaña - 1 }}-{{ campaña }}: sin decidir.</p>
          <p v-if="sel.mia.ajenas?.length" class="cm-lineas">
            <span v-for="(l, i) in sel.mia.ajenas" :key="`a${i}`" class="cm-l"><i :style="{ background: l.color }"></i>{{ l.nombre }} · {{ ha(l.superficie) }}</span>
          </p>
          <button type="button" class="cm-btn" @click="$emit('abrir', sel.mia.id)">Abrir esta tierra</button>
        </template>
        <template v-else>
          <strong>Pol. {{ sel.p.pol }} · Parc. {{ sel.p.par }} · Rec. {{ sel.p.rec }}</strong>
          <p class="cm-sub">{{ usoDe(sel.p.uso).nombre }} · {{ ha(sel.p.sup) }}<template v-if="sel.p.reg > 0"> · regadío {{ sel.p.reg }} %</template></p>
          <template v-if="guardando">
            <label class="cm-field">¿Cómo la llamas?<input v-model="alias" type="text" maxlength="80" placeholder="p. ej. Camino del Monte"></label>
            <div class="cm-fila">
              <button type="button" class="cm-btn" :disabled="ocupado" @click="$emit('guardar', sel.p, alias)">Guardar en mis tierras</button>
              <button type="button" class="cm-btn sec" @click="guardando = false">Cancelar</button>
            </div>
          </template>
          <button v-else type="button" class="cm-btn sec corto" @click="guardando = true">＋ Es mía</button>
        </template>
      </section>
      <p v-else-if="gpsMsg" class="cm-ficha cm-msg" role="status">{{ gpsMsg }} <button type="button" class="cm-x" aria-label="Cerrar" @click="gpsMsg = ''">✕</button></p>
      <p v-else-if="!tierras.length" class="cm-ficha cm-msg cm-ayuda">Toca tu tierra en el mapa, o búscala con la lupa 🔍, y guárdala. Así con todas.</p>
    </template>
  </div>
</template>

<script>
// Mapa de «Mi campo»: la ortofoto del PNOA (o el mapa del IGN) con los recintos del SIGPAC del pueblo y mis tierras
// coloreadas por lo que llevan en la campaña. En modo `mini`, solo una tierra sobre la ortofoto, sin tocar.
import { ref, reactive, shallowRef, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { loadSigpac, usoDe, candidatosEn } from '@/utils/sigpac'
import { COLORES, MIA } from './colores'

const WMTS = (service, layer) => `https://www.ign.es/wmts/${service}?service=WMTS&request=GetTile&version=1.0.0&layer=${layer}&style=default&tilematrixset=GoogleMapsCompatible&format=image/jpeg&tilematrix={z}&tilerow={y}&tilecol={x}`
const BASES = [
  { id: 'orto', label: 'Ortofoto', url: WMTS('pnoa-ma', 'OI.OrthoimageCoverage'), attribution: 'PNOA © IGN', nativo: 19 },
  { id: 'mapa', label: 'Mapa', url: WMTS('ign-base', 'IGNBaseTodo'), attribution: '© IGN', nativo: 17 }
]
const LEYENDA = [
  { t: 'Cereal', color: COLORES.cereal }, { t: 'Leguminosa', color: COLORES.leguminosa }, { t: 'Otra mejorante', color: COLORES.mejorante },
  { t: 'Barbecho', color: COLORES.barbecho }, { t: 'Otro', color: COLORES.otro }, { t: 'Sin decidir', color: COLORES.nada }
]

export default {
  name: 'CampoMapa',
  props: {
    ine: { type: String, default: '37022' },
    // Mis tierras: [{ id, ref, geometria, nombre, color, mal, lineas: [{ nombre, superficie, color }] }]
    tierras: { type: Array, default: () => [] },
    campaña: { type: Number, default: null },
    foco: { type: String, default: null },
    mini: { type: Boolean, default: false },
    // Abrir con la búsqueda por polígono y parcela
    buscarAlAbrir: { type: Boolean, default: false },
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
    const leyenda = ref(localStorage.getItem('campo-leyenda') !== '0')
    function cambiarLeyenda() {
      leyenda.value = !leyenda.value
      try { localStorage.setItem('campo-leyenda', leyenda.value ? '1' : '0') } catch { /* sin almacenamiento */ }
    }
    const guardando = ref(false)
    const parEl = ref(null)
    const busca = reactive({ abierta: false, pol: '501', par: '', msg: '' })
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
      baseLayer = L.tileLayer(b.url, { maxZoom: 20, maxNativeZoom: b.nativo, attribution: `${b.attribution} · SIGPAC` }).addTo(map)
      baseLayer.bringToBack()
      todos?.setStyle(estiloOtro)
    }

    const estiloOtro = () => ({ color: base.value === 'orto' ? '#ffffff' : '#5d6b60', weight: 0.8, opacity: base.value === 'orto' ? 0.55 : 0.7, fill: true, fillOpacity: 0 })
    const estiloMia = (t) => ({
      color: MIA, weight: 2.5, opacity: 1,
      fillColor: t.color, fillOpacity: props.mini ? 0.18 : base.value === 'orto' ? 0.45 : 0.6
    })

    // Mis tierras: se repintan cuando cambia el plan o la campaña
    function pintarMias() {
      if (!map) return
      if (mias) map.removeLayer(mias)
      const lista = props.mini ? props.tierras.filter(t => t.id === props.foco) : props.tierras
      mias = L.layerGroup(lista.filter(t => t.geometria).map(t => {
        // Con partes dibujadas: cada parte con el color de su cultivo y la tierra solo con su borde
        const partes = t.partes?.length ? t.partes : null
        const capa = L.geoJSON({ type: 'Feature', geometry: t.geometria, properties: {} }, { style: () => (partes ? { ...estiloMia(t), fillOpacity: 0 } : estiloMia(t)), interactive: !props.mini })
        if (partes) {
          for (const pt of partes) {
            L.geoJSON(pt.geometria, { style: { stroke: false, fillColor: pt.color, fillOpacity: props.mini ? 0.35 : base.value === 'orto' ? 0.45 : 0.6 }, interactive: false }).addTo(capa)
          }
        }
        if (!props.mini) {
          capa.on('click', (e) => { L.DomEvent.stopPropagation(e); tocar({ ...t.ref, sup: t.superficie, uso: t.uso }, capa) })
          capa.bindTooltip(t.mal ? `⚠ ${t.nombre}` : t.nombre, { permanent: true, direction: 'center', className: t.mal ? 'cm-nombre mal' : 'cm-nombre' })
        }
        return capa
      })).addTo(map)
      etiquetas()
    }
    // Los nombres solo cuando se ven bien
    const etiquetas = () => mias?.eachLayer(c => { const tt = c.getTooltip?.(); if (tt) c[map.getZoom() >= 14 ? 'openTooltip' : 'closeTooltip']() })

    function tocar(p, capa) {
      const mia = miaDe(p)
      sel.value = { p, mia }
      alias.value = ''
      guardando.value = false
      busca.abierta = false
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

    // Buscar por polígono y parcela: encuadra la parcela y marca su recinto más grande
    async function abrirBusca() {
      cerrarFicha(); gpsMsg.value = ''
      busca.abierta = true; busca.msg = ''
      await nextTick(); parEl.value?.focus()
    }
    function buscar() {
      if (!sigpac) { busca.msg = 'Todavía se están cargando los recintos…'; return }
      const pol = Number(busca.pol), par = Number(busca.par)
      const capas = todos.getLayers().filter(c => c.feature.properties.pol === pol && c.feature.properties.par === par)
      if (!capas.length) { busca.msg = `No hay parcela ${par} en el polígono ${pol} de este pueblo.`; return }
      map.fitBounds(L.featureGroup(capas).getBounds(), { padding: [40, 40], maxZoom: 17 })
      const grande = capas.sort((a, b) => b.feature.properties.sup - a.feature.properties.sup)[0]
      tocar(grande.feature.properties, grande)
      if (capas.length > 1) sel.value = { ...sel.value, varios: capas.length }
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
      if (props.buscarAlAbrir) abrirBusca()
    })
    onBeforeUnmount(() => { map?.remove(); map = null })

    watch(() => props.tierras, () => {
      pintarMias()
      if (sel.value) sel.value = { ...sel.value, mia: miaDe(sel.value.p) }
    })
    watch(() => props.foco, () => { if (map) { pintarMias(); encuadrar() } })
    watch(() => props.buscarAlAbrir, (v) => { if (v) abrirBusca() })

    return { COLORES, mapEl, base, sel, alias, localizando, gpsMsg, leyenda, cambiarLeyenda, guardando, parEl, busca, LEYENDA, setBase, cerrarFicha, dondeEstoy, abrirBusca, buscar, ha, usoDe }
  }
}
</script>

<style scoped>
.cm { position: relative; }
/* A pantalla completa entre la cabecera y las pestañas */
.cm:not(.mini) { position: fixed; z-index: 1; left: 0; right: 0; top: calc(var(--cp-head) + env(safe-area-inset-top)); bottom: calc(var(--cp-tabs) + env(safe-area-inset-bottom)); }
.cm-map { height: 100%; background: #cfd8cf; z-index: 0; }
.cm.mini .cm-map { height: 180px; border-radius: 12px; overflow: hidden; border: 1px solid var(--border-primary); }
.cm-top { position: absolute; top: 10px; left: 60px; right: 10px; z-index: 2; display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
.cm-top > :deep(*) { pointer-events: auto; }
.cm-ctrl { position: absolute; right: 10px; bottom: 16px; z-index: 2; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.cm-red { display: grid; place-items: center; width: 50px; height: 50px; border: 0; border-radius: 50%; background: #fff; color: #3c4043; font-size: 22px; box-shadow: 0 1px 5px rgba(0, 0, 0, 0.35); cursor: pointer; }
.cm-yo { color: #1a73e8; }
.cm-yo.buscando svg { animation: cm-gira 1.2s linear infinite; }
@keyframes cm-gira { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .cm-yo.buscando svg { animation: none; opacity: 0.5; } }
.cm-leyenda { position: absolute; left: 10px; bottom: 16px; z-index: 2; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; margin: 0; padding: 8px 10px; border: 0; border-radius: 12px; background: rgba(255, 255, 255, 0.92); color: #1d2b1f; font: inherit; font-size: 13px; text-align: left; box-shadow: 0 1px 5px rgba(0, 0, 0, 0.3); cursor: pointer; }
.cm-leyenda.recogida { padding: 8px 12px; border-radius: 18px; font-weight: 700; }
.cm-leyenda span { display: flex; align-items: center; gap: 7px; }
.cm-ficha { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 3; margin: 0; padding: 14px 44px 14px 14px; border-radius: 16px; background: var(--bg-primary); color: var(--text-primary); box-shadow: 0 2px 12px rgba(0, 0, 0, 0.4); }
.cm-msg { font-size: 16px; padding-right: 44px; }
.cm-ayuda { right: auto; max-width: calc(100% - 190px); padding-right: 14px; font-size: 15px; }
.cm-x { position: absolute; top: 6px; right: 6px; width: 40px; height: 40px; border: 0; background: none; color: var(--text-secondary); font-size: 20px; cursor: pointer; }
.cm-sub { margin: 2px 0 8px; color: var(--text-secondary); font-size: 15px; }
.cm-lineas { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 10px; }
.cm-l { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: var(--bg-secondary); font-size: 14px; }
.cm-l i, .cm-leyenda i { display: inline-block; width: 14px; height: 14px; border-radius: 3px; border: 1px solid rgba(0, 0, 0, 0.25); }
.cm-leyenda b.mal { display: inline-grid; place-items: center; width: 14px; height: 14px; border-radius: 3px; background: #c62828; color: #fff; font-size: 10px; }
.cm-leyenda i.mia { background: transparent; border: 2px solid #b000ff; }
.cm-info { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: #1a73e8; color: #fff; font: italic 700 13px/1 Georgia, serif; }
.cm-leyenda i { display: inline-block; width: 14px; height: 14px; border-radius: 3px; border: 1px solid rgba(0, 0, 0, 0.25); }
.cm-fila { display: flex; gap: 8px; align-items: flex-end; margin-top: 8px; }
.cm-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; font-size: 14px; font-weight: 600; color: var(--text-secondary); flex: 1; min-width: 0; }
.cm-field input { min-height: 48px; width: 100%; padding: 0 12px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; font-size: 18px; }
.cm-btn { min-height: 48px; width: 100%; border: 0; border-radius: 12px; background: var(--primary-color); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.cm-btn.corto { width: auto; padding: 0 16px; margin-bottom: 10px; }
.cm-btn:disabled { opacity: 0.55; }
.cm-btn.sec { min-height: 40px; background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border-primary); font-weight: 600; font-size: 15px; }
.cm-btn.sec.corto { margin: 4px 0 0; }
.cm-fila { display: flex; gap: 8px; }
.cm-fila .cm-btn:first-child { flex: 2; }
.cm-fila .cm-btn.sec { flex: 1; width: auto; min-height: 48px; }
:deep(.cm-nombre) { padding: 1px 6px; border: 0; border-radius: 6px; background: #7a00b3; color: #fff; font-size: 12px; font-weight: 700; box-shadow: none; white-space: nowrap; }
:deep(.cm-nombre)::before { display: none; }
:deep(.cm-nombre.mal) { background: #c62828; }
</style>
