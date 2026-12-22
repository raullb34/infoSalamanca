<template>
  <div id="app" :class="{ 'con-portada': conPortada, leyendo: conPortada && leyendoPortada }">

    <!-- Barra superior: panel, marca, buscador, vista 2D/3D y tema -->
    <header class="app-topbar">
      <button
        type="button"
        class="topbar-menu"
        :class="{ active: leftPanelOpen }"
        :aria-pressed="leftPanelOpen"
        aria-label="Abrir o cerrar el panel de filtros, rutas y agenda"
        title="Filtros, rutas y agenda"
        @click="toggleLeftPanel"
      >☰</button>
      <span class="topbar-brand">info<strong>Salamanca</strong></span>
      <SearchBar @municipioSelected="handleMunicipioSelected" />
      <MapViewSwitch :mode="mapMode" @change="setMapMode" />
      <ThemeToggle class="topbar-theme" />
    </header>

    <!-- Categorías y sus filtros, sobre el mapa -->
    <CategoryBar
      :activeCategory="activeCategory"
      :filters="eventFilters"
      :legend="highlightLegend"
      :resultCount="activeResultCount"
      :postersCount="upcomingPosters.length"
      @openList="openLeftPanel"
      @openPosters="postersOpen = true"
      @openQuiz="quizOpen = true"
      @selectCategory="category => handleSaLLMantinoFilters({ category, filters: [] })"
      @filterClick="handleFilterClick"
    />

    <!-- Sidebar de filtros -->
        <FilterSidebar 
      ref="filterSidebarRef"
      :activeFilter="activeFilter"
      :tierraSaborResults="filterResults.tierraSabor"
      :teatroResults="filterResults.teatro"
      :pantallasResults="filterResults.pantallas"
      :exposicionResults="filterResults.exposicion"
      :actividadesResults="filterResults.actividades"
      :fiestasPatronalesResults="filterResults.fiestasPatronales"
      :bibliobusGroups="filterResults.bibliobusGroups"
      :bibliobusRoutes="filterResults.bibliobusRoutes"
      :isLoading="filterLoading"
      :routeList="routeList"
      :showTooltips="showTooltips"
      :town="townSidebar.isOpen ? townSidebar.townName : null"
      :townEvents="townStore.townEvents"
      :townPois="townStore.townPointsOfInterest"
      :townLoading="townStore.isLoading"
      @openEventDialog="handleOpenEventDialog"
      @addPoiToRoute="handleAddPoiToRoute"
      @closeTown="handleCloseTownSidebar"
      @clearFilter="handleClearFilter"
      @itemSelected="handleFilterItemSelected"
      @generateRoute="handleGenerateRoute"
      @removeFromRoute="handleRemoveFromRoute"
      @toggleTooltips="handleToggleTooltips"
      @toggleAutoExpand="handleToggleAutoExpand"
      @eventSelected="handleAgendaEventSelected"
      @eventExported="handleAgendaEventExported"
    />
    
    <!-- Contenedor del mapa: 2D (siempre montado) o relieve 3D (se carga al pedirlo) -->
    <InteractiveMap 
      v-show="mapMode === '2d'"
      ref="interactiveMapRef"
      :highlights="filterHighlights"
      :libraryMunicipiosPhysical="libraryMunicipiosPhysical"
      :libraryMunicipiosMobile="libraryMunicipiosMobile"
      :libraryDetails="libraryDetailsByMunicipio"
      :bibliobusRoutes="filterResults.bibliobusRoutes"
      :showTooltips="showTooltips"
      :weatherStations="mapStations"
      :weatherLayer="eventFilters['Tiempo en los pueblos']"
      :culturalRoute="mapCulturalRoute"
      @stationSelected="st => (weatherStation = st)"
      @weatherError="handleWeatherLayerError"
      @townSelected="handleTownSelected"
      @townDeselected="handleTownDeselected"
    />
    <RelieveMap
      ref="relieveMapRef"
      v-if="relieveMounted"
      v-show="mapMode === '3d'"
      :active="mapMode === '3d'"
      :highlights="filterHighlights"
      :pinIcon="activePinIcon"
      :bibliobusRoutes="filterResults.bibliobusRoutes"
      :weatherStations="mapStations"
      :weatherLayer="eventFilters['Tiempo en los pueblos']"
      :culturalRoute="mapCulturalRoute"
      @stationSelected="st => (weatherStation = st)"
      :selectedId="townSidebar.isOpen ? townSidebar.townName.id : null"
      @townSelected="handleMunicipioSelected"
    />
    <MapControls @zoomIn="mapZoom('zoomIn')" @zoomOut="mapZoom('zoomOut')" @reset="mapZoom('resetView')" @startTour="id => startTour(id, { force: true })" />

    <!-- El texto de la portada, debajo del mapa -->
    <PortadaTexto :visible="mapaEnReposo" @listo="v => (portadaLista = v)" @leyendo="v => (leyendoPortada = v)" />

    <!-- Tooltip -->
    <Tooltip 
      :visible="tooltip.visible"
      :content="tooltip.content"
      :x="tooltip.x"
      :y="tooltip.y"
      :card="tooltip.card"
      :cardX="tooltip.cardX"
      :cardY="tooltip.cardY"
      @close="closeInfoCard"
    />

    <!-- Contenedor para los globos de texto -->
    <div id="balloons-container"></div>

    <!-- Menú lateral de información -->
    <TownSidebar 
      :isOpen="townSidebar.isOpen"
      :townName="townSidebar.townName"
      :townInfo="townStore.townInfo"
      :events="townStore.townEvents"
      :pointsOfInterest="townStore.townPointsOfInterest"
      @close="handleCloseTownSidebar"
      @openPanel="tab => filterSidebarRef?.openTab(tab)"
      @openCartografia="t => (cartografia = t)"
    />

    <!-- Próximos carteles de la provincia (botón «🎨 Carteles»; enlace directo ?carteles) -->
    <PostersGallery v-if="postersOpen" :posters="upcomingPosters" @close="postersOpen = false" @selectTown="handleMunicipioSelected" />
    <!-- Juego de escudos y banderas (botón «🛡️ Juego»; enlace directo ?juego) -->
    <EmblemQuiz v-if="quizOpen" @close="quizOpen = false" @selectTown="handleMunicipioSelected" />

    <!-- Cartografía agrícola (SIGPAC) del pueblo, a pantalla completa -->
    <CartografiaAgricola v-if="cartografia" :ine="cartografia.ine" :name="cartografia.name" :abrir-parte-id="cartografia.parte || null" @close="cartografia = null" />

    <!-- Dialog de eventos -->
    <EventsDialog 
      :isOpen="eventsDialog.isOpen"
      :content="eventsDialog.content"
      @close="handleCloseEventsDialog"
      @calendar-added="handleCalendarAdded"
      @calendar-error="handleCalendarError"
      @add-to-agenda="handleAddToAgenda"
    />

    <!-- El tiempo de un pueblo (enlace ?tiempo=slug) y ficha de estación -->
    <WeatherDialog v-if="weatherTown" :town="weatherTown" @close="closeWeather" @openStation="st => (weatherStation = st)" />
    <StationDialog v-if="weatherStation" :station="weatherStation" @close="weatherStation = null" />

    <!-- Notificación -->
    <NotificationToast
      :visible="notification.visible"
      :type="notification.type"
      :title="notification.title"
      :message="notification.message"
      @close="handleCloseNotification"
    />

    <!-- Población por censo: deslizador de años sobre el mapa -->
    <CensusSlider
      v-if="eventFilters['Población por censo'] && poblacion"
      v-model="censusYear"
      :years="poblacion.years"
      :buckets="POP_BUCKETS"
    />

    <!-- Lonja de Salamanca (Economía): visor de cotizaciones -->
    <LonjaViewer :isOpen="showLonja" @close="showLonja = false" />

    <!-- Línea de tiempo de historia -->
    <HistoryTimeline
      :isVisible="showHistoryTimeline"
      :events="historyTimelineEvents"
      @close="closeHistoryTimeline"
      @goToTown="handleHistoryGoToTown"
    />

    <!-- La agenda de la semana: canal de WhatsApp y newsletter (botón encima de la rana) -->
    <DifusionFab />

    <!-- Recorrido de bienvenida (primera visita) y tutoriales de contexto: src/tour -->
    <ProductTour />

    <!-- Asistente SaLLMantino (/api/chat); se puede desactivar con VITE_CHAT_ENABLED=false -->
    <AsistenteChat
      v-if="chatEnabled"
      :currentTown="townSidebar.isOpen ? townSidebar.townName : null"
      @selectTown="handleMunicipioSelected"
    />
  </div>
</template>

<script>
import { ref, reactive, inject, onMounted, computed, watch, defineAsyncComponent } from 'vue'
import { apiService } from './services/apiService'
import { useTownStore } from './store/townStore'
import { useTheme } from './composables/useTheme'
import { useIsMobile } from './composables/useIsMobile'
import InteractiveMap from './components/InteractiveMap.vue'
import TownSidebar from './components/TownSidebar.vue'
import FilterSidebar from './components/FilterSidebar.vue'
import SearchBar from './components/SearchBar.vue'
import Tooltip from './components/Tooltip.vue'
import EventsDialog from './components/EventsDialog.vue'
import HistoryTimeline from './components/HistoryTimeline.vue'
import AsistenteChat from './components/AsistenteChat.vue'
import DifusionFab from './components/DifusionFab.vue'
import ThemeToggle from './components/ThemeToggle.vue'
import NotificationToast from './components/NotificationToast.vue'
import MapViewSwitch from './components/MapViewSwitch.vue'
import { preloadEmblems } from './services/emblems'
import { mergeBibliobusRoutes, ROUTE_COLORS } from './utils/bibliobusRoutes'
import { daysUntilFestival } from './utils/festivals'
import { readPref, savePref } from './utils/prefs'
import CategoryBar from './components/CategoryBar.vue'
import CensusSlider from './components/CensusSlider.vue'
import LonjaViewer from './components/LonjaViewer.vue'
// La cartografía (con Leaflet) solo se descarga al abrirla
const CartografiaAgricola = defineAsyncComponent(() => import('./components/CartografiaAgricola.vue'))
const PostersGallery = defineAsyncComponent(() => import('./components/PostersGallery.vue'))
const EmblemQuiz = defineAsyncComponent(() => import('./components/EmblemQuiz.vue'))
import { loadPoblacion } from './utils/poblacion'
import MapControls from './components/MapControls.vue'
import PortadaTexto from './components/PortadaTexto.vue'
import ProductTour from './components/tour/ProductTour.vue'
import { provideTourContext, startTour, tourDone, tourActive, tourState } from './tour/tour'
import './tour/tours'
import { weatherApi, TEMP_BINS } from './utils/weather'
import { scienceEvents } from './utils/ciencia'
import { foodTypeFilter, matchesFoodTypes } from './utils/tierraSaborList'
import { kidsOnly, matchesKids } from './utils/agenda'
import { FOOD_TYPES } from './utils/tierraSabor'
import { state as culturalRoutes, selectedRoute, routesByTown, OVERVIEW_RAMP } from './utils/rutasCulturales'
// El 3D (three.js) solo se descarga cuando se pide
const RelieveMap = defineAsyncComponent(() => import('./components/RelieveMap.vue'))
// El tiempo: diálogos bajo demanda
const WeatherDialog = defineAsyncComponent(() => import('./components/weather/WeatherDialog.vue'))
const StationDialog = defineAsyncComponent(() => import('./components/weather/StationDialog.vue'))

export default {
  name: 'App',
  components: {
    ProductTour,
    InteractiveMap,
    TownSidebar,
    FilterSidebar,
    SearchBar,
    Tooltip,
    EventsDialog,
    HistoryTimeline,
    AsistenteChat,
    DifusionFab,
    CensusSlider,
    LonjaViewer,
    CartografiaAgricola,
    PostersGallery,
    EmblemQuiz,
    ThemeToggle,
    NotificationToast,
    MapViewSwitch,
    RelieveMap,
    CategoryBar,
    MapControls,
    PortadaTexto,
    WeatherDialog,
    StationDialog
  },
  setup() {
    const chatEnabled = import.meta.env.VITE_CHAT_ENABLED !== 'false'

    // Vista del mapa 2D/3D, recordada en el navegador
    const MAP_MODE_KEY = 'infosalamanca.mapMode'
    const mapMode = ref('2d')
    const relieveMounted = ref(false)
    const why3dUnavailable = () => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return 'Tu dispositivo pide reducir el movimiento, así que mostramos el mapa 2D.'
      }
      try {
        const c = document.createElement('canvas')
        if (!(c.getContext('webgl2') || c.getContext('webgl'))) throw new Error('sin WebGL')
      } catch (_) {
        return 'Tu navegador no puede mostrar el mapa 3D (WebGL no disponible). Seguimos en 2D.'
      }
      return ''
    }
    console.log('🚀 App.vue setup is running!')
    const townStore = useTownStore()
    
    // Inicializar el sistema de temas
    useTheme()
    
    // Detectar si es móvil
    const { isMobile } = useIsMobile()
    
    // Estado del tooltip
    // Etiqueta del hover (content) y tarjeta de información (card) que se queda abierta hasta cerrarla
    const tooltip = reactive({
      visible: false,
      content: '',
      x: 0,
      y: 0,
      card: null,
      cardX: 0,
      cardY: 0
    })

    // Estado de configuración
    const showTooltips = ref(readPref('tooltips', true))
    const filterSidebarRef = ref(null)
    const interactiveMapRef = ref(null)

    // Estado del sidebar de información
    const townSidebar = reactive({
      isOpen: false,
      townName: { id: '', name: '' },
    })
    // El título de la pestaña (y el que lee Google al ejecutar la página): el del pueblo abierto, como el que pone
    // el servidor en /?pueblo=… (backend/src/routes/pagina.js)
    const tituloWeb = 'infoSalamanca · Mapa interactivo de los pueblos de Salamanca' // el de index.html (en una ficha, document.title ya es el del pueblo)
    watch(() => [townSidebar.isOpen, townSidebar.townName?.name], ([abierto, nombre]) => {
      document.title = abierto && nombre ? `${nombre} (Salamanca): fiestas, tiempo y qué ver` : tituloWeb
    })

    // Estado del dialog de eventos
    const eventsDialog = reactive({
      isOpen: false,
      content: {}
    })

    // Estado de notificaciones
    const notification = reactive({
      visible: false,
      type: 'success',
      title: '',
      message: ''
    })

    // Lista de rutas
    const routeList = ref([])

    // Filtros de eventos
    const eventFilters = reactive({
      'Tierra de Sabor': false,
      'Teatro': false,
      'Pantallas': false,
      'Exposición': false,
      'Actividades': false,
      'Fiestas Patronales': false,
      'Carnet Joven': false,
      'Bibliotecas y Bibliobuses': false,
      'Incendios': false,
      'Cotos': false,
      'Tratamiento de Residuos': false,
      'Línea del tiempo': false,
      'Población por censo': false,
      'Lonja': false,
      'Tiempo en los pueblos': false,
      'Estaciones meteorológicas': false,
      'Eventos de ciencia': false,
      'Noticias de ciencia': false,
      'Rutas culturales': false
    })

    // Estado para categoría activa y filtros visibles
    const activeCategory = ref(null)
    const categoryFilters = {
      cultura: ['Teatro', 'Exposición', 'Actividades', 'Pantallas', 'Fiestas Patronales', 'Carnet Joven', 'Bibliotecas y Bibliobuses'],
      turismo: ['Tierra de Sabor', 'Rutas culturales'],
      ambiente: ['Incendios', 'Cotos', 'Tratamiento de Residuos'],
      historia: [],
      tiempo: ['Tiempo en los pueblos', 'Estaciones meteorológicas'],
      ciencia: ['Eventos de ciencia', 'Noticias de ciencia'],
      sociedad: []
    }

    // Estado para la línea de tiempo de historia
    const showHistoryTimeline = ref(false)
    const historyTimelineEvents = ref([])

    // Filtros visibles dinámicamente según la categoría activa
    const visibleFilters = computed(() => {
      if (!activeCategory.value || !categoryFilters[activeCategory.value]) {
        return {}
      }
      
      const filters = {}
      categoryFilters[activeCategory.value].forEach(filterName => {
        filters[filterName] = eventFilters[filterName]
      })
      
      return filters
    })

    // Estado reactivo para el filtro Tierra de Sabor
    const tierraSaborActivo = ref(false)

    // Estado para el sidebar de filtros
    const activeFilter = ref(null)
    const filterLoading = ref(false)
    const filterResults = reactive({
      tierraSabor: [],
      teatro: [],
      pantallas: [],
      exposicion: [],
      actividades: [],
      fiestasPatronales: [],
      bibliobusGroups: [],
      bibliobusRoutes: []
    })
    const libraryMunicipiosPhysical = ref([])
    const libraryMunicipiosMobile = ref([])

    // ---------- Municipios que colorea el filtro activo (los usan el mapa 2D y el 3D) ----------
    const FILTER_COLORS = {
      teatro: '#9c27b0',
      exposicion: '#00897b',
      actividades: '#7cb342',
      tierraSabor: '#f2c200',
      fiestas: '#ff7043',
      cine: '#c62828',
      biblioteca: '#1e88e5',
      ciencia: '#3f51b5'
    }
    const scienceEventList = ref([]) // eventos de ciencia, para colorear sus pueblos
    const filterHighlights = ref({}) // { '37274': '#9c27b0', ... }
    // Icono de los pines del mapa 3D (uno por pueblo coloreado), según el filtro activo
    const activePinIcon = computed(() => {
      if (eventFilters['Teatro']) return '/assets/icons/teatro.png'
      if (eventFilters['Exposición']) return '/assets/icons/exposición.png'
      if (eventFilters['Actividades']) return '/assets/icons/conferencia.png'
      if (eventFilters['Pantallas']) return '/assets/icons/pantalla.png'
      if (eventFilters['Fiestas Patronales']) return '/assets/icons/fiesta.png'
      if (eventFilters['Bibliotecas y Bibliobuses']) return '/assets/icons/libro.png'
      if (tierraSaborActivo.value || eventFilters['Tierra de Sabor']) return '/assets/icons/tierra-sabor.svg'
      return null
    })
    const highlightLegend = ref([]) // [{ color, label }] para la leyenda bajo las chips
    const cpToIneCache = new Map()
    const cpToIne = (cp) => {
      if (!cpToIneCache.has(cp)) {
        cpToIneCache.set(cp, apiService.getCodigoINEFromCodigoPostal(cp).then(ine => (ine ? String(ine) : null)).catch(() => null))
      }
      return cpToIneCache.get(cp)
    }
    // Funciones de teatro de hoy en adelante (la API devuelve también las pasadas)
    const isUpcoming = (ev) => {
      const m = String(ev.fecha_fin || ev.fecha_inicio || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (!m) return true
      const now = new Date()
      return new Date(+m[1], +m[2] - 1, +m[3]) >= new Date(now.getFullYear(), now.getMonth(), now.getDate())
    }
    // Con el botón 'Con niños' de la lista, solo lo pensado para niños o familias
    const upcomingTeatro = computed(() => filterResults.teatro.filter(e => isUpcoming(e) && matchesKids(e, kidsOnly.value)))
    const upcomingExposiciones = computed(() => filterResults.exposicion.filter(e => isUpcoming(e) && matchesKids(e, kidsOnly.value)))
    const upcomingActividades = computed(() => filterResults.actividades.filter(e => isUpcoming(e) && matchesKids(e, kidsOnly.value)))
    const inesFromCps = async (cps) => (await Promise.all([...new Set(cps.filter(Boolean))].map(cpToIne))).filter(Boolean)
    let highlightsToken = 0
    // ---------- Población por censo (Historia): escala de un solo tono, de claro a oscuro ----------
    // ColorBrewer "Oranges" (6 pasos, luminosidad decreciente); tramos fijos para comparar años entre sí
    const POP_BUCKETS = [
      { max: 100, color: '#feedde', label: 'menos de 100' },
      { max: 250, color: '#fdd0a2', label: '100–249' },
      { max: 500, color: '#fdae6b', label: '250–499' },
      { max: 1000, color: '#fd8d3c', label: '500–999' },
      { max: 5000, color: '#e6550d', label: '1.000–4.999' },
      { max: Infinity, color: '#a63603', label: '5.000 o más' }
    ]
    const poblacion = ref(null)
    const censusYear = ref(2021)
    const popColor = (n) => POP_BUCKETS.find(b => n < b.max).color

    const recomputeHighlights = async () => {
      const token = ++highlightsToken
      const out = {}
      const legend = []
      if (eventFilters['Teatro']) {
        // Los de la Diputación y Turismo de Salamanca traen su municipio; los de la Junta, el código postal
        for (const e of upcomingTeatro.value) if (e.cod_ine) out[String(e.cod_ine)] = FILTER_COLORS.teatro
        for (const ine of await inesFromCps(upcomingTeatro.value.filter(e => !e.cod_ine).map(e => e.cp))) out[ine] = FILTER_COLORS.teatro
        legend.push({ color: FILTER_COLORS.teatro, label: kidsOnly.value ? 'Con espectáculos para niños y familias' : 'Con espectáculos programados' })
      }
      // Exposiciones y charlas, talleres y lecturas: todas traen su municipio (cod_ine)
      if (eventFilters['Exposición']) {
        for (const e of upcomingExposiciones.value) if (e.cod_ine) out[String(e.cod_ine)] = FILTER_COLORS.exposicion
        legend.push({ color: FILTER_COLORS.exposicion, label: kidsOnly.value ? 'Con exposiciones para niños y familias' : 'Con exposiciones abiertas' })
      }
      if (eventFilters['Actividades']) {
        for (const e of upcomingActividades.value) if (e.cod_ine) out[String(e.cod_ine)] = FILTER_COLORS.actividades
        legend.push({ color: FILTER_COLORS.actividades, label: kidsOnly.value ? 'Con actividades para niños y familias' : 'Con charlas, talleres o lecturas' })
      }
      if (eventFilters['Pantallas']) {
        for (const c of filterResults.pantallas) if (c.cod_ine) out[String(c.cod_ine)] = FILTER_COLORS.cine
        legend.push({ color: FILTER_COLORS.cine, label: 'Con cine' })
      }
      if (tierraSaborActivo.value) {
        // Solo los productores de los tipos de comida elegidos en la lista (si no hay ninguno, todos)
        const producers = filterResults.tierraSabor.filter(p => matchesFoodTypes(p))
        // Con el municipio ya resuelto (cod_ine); si falta, por código postal
        for (const t of producers) if (t.cod_ine) out[String(t.cod_ine)] = FILTER_COLORS.tierraSabor
        for (const ine of await inesFromCps(producers.filter(t => !t.cod_ine).map(t => t.c_p))) out[ine] = FILTER_COLORS.tierraSabor
        const types = FOOD_TYPES.filter(t => foodTypeFilter.value.includes(t.id)).map(t => t.label.toLowerCase())
        legend.push({ color: FILTER_COLORS.tierraSabor, label: types.length ? `Con productores de ${types.join(', ')}` : 'Con productores Tierra de Sabor' })
      }
      if (eventFilters['Fiestas Patronales']) {
        // Solo las fiestas cercanas: colorear las 362 no diría nada. Las que no tienen próxima fecha conocida no se colorean
        for (const f of filterResults.fiestasPatronales) {
          if (f.cod_ine && f.daysUntil != null && f.daysUntil >= 0 && f.daysUntil <= 30) out[String(f.cod_ine)] = FILTER_COLORS.fiestas
        }
        legend.push({ color: FILTER_COLORS.fiestas, label: 'Fiestas en los próximos 30 días (confirmadas o previstas)' })
      }
      if (eventFilters['Bibliotecas y Bibliobuses']) {
        // Las paradas del bibliobús se ven como puntos del color de su ruta (InteractiveMap)
        for (const ine of libraryMunicipiosPhysical.value) out[String(ine)] = FILTER_COLORS.biblioteca
        legend.push(
          { color: FILTER_COLORS.biblioteca, label: 'Biblioteca' },
          { color: `conic-gradient(${ROUTE_COLORS.slice(0, 6).join(', ')})`, label: 'Rutas del bibliobús (un color por ruta)' }
        )
      }
      if (eventFilters['Población por censo'] && poblacion.value) {
        const i = poblacion.value.years.indexOf(censusYear.value)
        for (const [ine, t] of Object.entries(poblacion.value.towns)) {
          if (t.pop[i] != null) out[ine] = popColor(t.pop[i])
        }
        // La leyenda va en el propio deslizador (CensusSlider)
      }
      if (eventFilters['Rutas culturales']) {
        const route = selectedRoute()
        if (route) {
          // Ruta abierta: solo sus pueblos, en su color
          // tono claro del color de la ruta: el trazo y los números, oscuros, se leen encima
          const tint = '#' + [1, 3, 5].map(i => Math.round(parseInt(route.color.slice(i, i + 2), 16) * 0.55 + 255 * 0.45).toString(16).padStart(2, '0')).join('')
          for (const t of route.tramos) for (const p of t.paradas) out[p.ine] = tint
          legend.push({ color: tint, label: `Pueblos: ${route.nombre}` })
        } else {
          // Vista general: más oscuro cuantas más rutas pasan por el pueblo
          for (const [ine, ids] of Object.entries(routesByTown)) out[ine] = OVERVIEW_RAMP.findLast(b => ids.length >= b.min).color
          legend.push(...OVERVIEW_RAMP.map(b => ({ color: b.color, label: b.label })))
        }
      }
      if (eventFilters['Eventos de ciencia']) {
        for (const e of scienceEventList.value) if (e.cod_ine) out[String(e.cod_ine)] = FILTER_COLORS.ciencia
        legend.push({ color: FILTER_COLORS.ciencia, label: 'Con eventos de ciencia' })
      }
      if (eventFilters['Tiempo en los pueblos']) {
        // Los iconos se explican solos; la leyenda dice de dónde sale cada dato
        legend.push(
          { color: 'transparent', label: 'Cielo y temperatura previstos para ahora (modelo ICON-EU, Open-Meteo)' },
          { color: '#4caf50', label: 'Temperatura medida en una estación del propio pueblo' }
        )
      }
      if (eventFilters['Estaciones meteorológicas']) {
        // Escala divergente fija de temperatura (la misma en el mapa y en los diálogos)
        legend.push(...TEMP_BINS.map(b => ({ color: b.color, label: b.label })), { color: 'transparent', label: '○ sin datos recientes' })
      }
      if (token !== highlightsToken) return // llegó otra petición más nueva
      filterHighlights.value = out
      highlightLegend.value = legend
    }
    const libraryDetailsByMunicipio = ref({})

    const handleFilterClick = async (filterName) => {
      // Función auxiliar para desactivar todos los filtros
      // Solo un filtro activo a la vez: apagar todos (también fiestas y bibliotecas, con sus marcadores)
      const clearAllFilters = () => {
        tooltip.card = null
        culturalRoutes.selectedId = null
        tierraSaborActivo.value = false
        for (const name of Object.keys(eventFilters)) eventFilters[name] = false
        libraryMunicipiosPhysical.value = []
        libraryMunicipiosMobile.value = []
        // También las líneas de rutas y las paradas del bibliobús, que se dibujan en el mapa
        filterResults.bibliobusRoutes = []
        filterResults.bibliobusGroups = []
      }

      if (filterName === 'Tierra de Sabor') {
        const wasActive = tierraSaborActivo.value
        clearAllFilters()
        
        if (!wasActive) {
          tierraSaborActivo.value = true
          eventFilters['Tierra de Sabor'] = true
          activeFilter.value = 'tierraSabor'
          await loadTierraSaborData()
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Teatro') {
        const wasActive = eventFilters['Teatro']
        clearAllFilters()
        
        if (!wasActive) {
          eventFilters['Teatro'] = true
          activeFilter.value = 'teatro'
          await loadTeatroData()
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Actividades') {
        const wasActive = eventFilters['Actividades']
        clearAllFilters()
        if (!wasActive) {
          eventFilters['Actividades'] = true
          activeFilter.value = 'actividades'
          await loadActividadesData()
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Pantallas') {
        const wasActive = eventFilters['Pantallas']
        clearAllFilters()
        
        if (!wasActive) {
          eventFilters['Pantallas'] = true
          activeFilter.value = 'pantallas'
          await loadPantallasData()
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Exposición') {
        const wasActive = eventFilters['Exposición']
        clearAllFilters()
        
        if (!wasActive) {
          eventFilters['Exposición'] = true
          activeFilter.value = 'exposicion'
          await loadExposicionData()
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Fiestas Patronales') {
        const wasActive = eventFilters['Fiestas Patronales']
        clearAllFilters()
        
        if (!wasActive) {
          eventFilters['Fiestas Patronales'] = true
          activeFilter.value = 'fiestasPatronales'
          await loadFiestasPatronalesData()
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Rutas culturales') {
        const wasActive = eventFilters['Rutas culturales']
        clearAllFilters()
        if (!wasActive) {
          eventFilters['Rutas culturales'] = true
          activeFilter.value = 'rutasCulturales'
          openLeftPanel()
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Eventos de ciencia' || filterName === 'Noticias de ciencia') {
        // Ciencia: la lista la pide el propio panel (CienciaResults); aquí, los pueblos con eventos para el mapa
        const wasActive = eventFilters[filterName]
        clearAllFilters()
        if (!wasActive) {
          eventFilters[filterName] = true
          activeFilter.value = filterName === 'Eventos de ciencia' ? 'cienciaEventos' : 'cienciaNoticias'
          openLeftPanel()
          if (filterName === 'Eventos de ciencia') {
            try { scienceEventList.value = await scienceEvents() } catch { scienceEventList.value = [] }
          }
        } else {
          activeFilter.value = null
        }
      } else if (filterName === 'Tiempo en los pueblos') {
        // La capa la pinta el mapa (InteractiveMap → components/map/weatherLayer.js) con una sola petición
        const wasActive = eventFilters['Tiempo en los pueblos']
        clearAllFilters()
        activeFilter.value = null
        if (!wasActive) eventFilters['Tiempo en los pueblos'] = true
      } else if (filterName === 'Estaciones meteorológicas') {
        const wasActive = eventFilters['Estaciones meteorológicas']
        clearAllFilters()
        if (!wasActive) {
          eventFilters['Estaciones meteorológicas'] = true
          activeFilter.value = null
          try {
            weatherStations.value = (await weatherApi.stations()).stations || []
          } catch (e) {
            weatherStations.value = []
            Object.assign(notification, { visible: true, type: 'error', title: 'El tiempo', message: 'No se han podido cargar las estaciones.' })
          }
        }
      } else if (filterName === 'Lonja') {
        // No es un filtro del mapa: abre el visor de cotizaciones en el centro de la pantalla
        showLonja.value = !showLonja.value
      } else if (filterName === 'Línea del tiempo') {
        // No es un filtro del mapa: abre o cierra la línea del tiempo de la provincia
        showHistoryTimeline.value = !showHistoryTimeline.value
      } else if (filterName === 'Población por censo') {
        const wasActive = eventFilters['Población por censo']
        clearAllFilters()
        if (!wasActive) {
          showHistoryTimeline.value = false
          eventFilters['Población por censo'] = true
          activeFilter.value = null
          poblacion.value = poblacion.value || await loadPoblacion()
        }
      } else if (filterName === 'Bibliotecas y Bibliobuses') {
        const wasActive = eventFilters['Bibliotecas y Bibliobuses']
        clearAllFilters()

        if (!wasActive) {
          eventFilters['Bibliotecas y Bibliobuses'] = true
          activeFilter.value = 'bibliotecas'
          await loadLibrariesData()
        } else {
          activeFilter.value = null
          libraryMunicipiosPhysical.value = []
          libraryMunicipiosMobile.value = []
        }
      }
    }

    // Funciones para cargar datos de filtros
    const loadTierraSaborData = async () => {
      filterLoading.value = true
      try {
        const data = await apiService.getTierraSaborIds()
        filterResults.tierraSabor = data
      } catch (error) {
        console.error('Error loading Tierra de Sabor data:', error)
        filterResults.tierraSabor = []
      } finally {
        filterLoading.value = false
      }
    }

    const loadTeatroData = async () => {
      filterLoading.value = true
      try {
        console.log('🎭 Cargando datos de teatro...')
        const response = await apiService.getTeatroEvents()
        filterResults.teatro = response.data || response || []
        console.log(`✅ ${filterResults.teatro.length} eventos de teatro cargados`)
      } catch (error) {
        console.error('Error loading Teatro data:', error)
        filterResults.teatro = []
      } finally {
        filterLoading.value = false
      }
    }

    const loadPantallasData = async () => {
      filterLoading.value = true
      try {
        // Cines con su cartelera (backend: web de cada cine)
        filterResults.pantallas = await apiService.getCines()
      } catch (error) {
        console.error('Error loading Pantallas data:', error)
        filterResults.pantallas = []
      } finally {
        filterLoading.value = false
      }
    }

    const loadExposicionData = async () => {
      filterLoading.value = true
      try {
        const response = await apiService.getExposiciones()
        filterResults.exposicion = response.data || []
      } catch (error) {
        console.error('Error loading Exposición data:', error)
        filterResults.exposicion = []
      } finally {
        filterLoading.value = false
      }
    }

    const loadFiestasPatronalesData = async () => {
      filterLoading.value = true
      try {
        console.log('🎉 Cargando datos de fiestas patronales...')
        const response = await apiService.getAllFestivalsWithMunicipalities()
        // Los días que faltan se cuentan aquí, con la fecha de quien mira. null: aún no se sabe la próxima
        filterResults.fiestasPatronales = (response.data || []).map(f => ({ ...f, daysUntil: daysUntilFestival(f) }))
        console.log(`✅ ${filterResults.fiestasPatronales.length} municipios con fiestas cargados`)
      } catch (error) {
        console.error('Error loading Fiestas Patronales data:', error)
        filterResults.fiestasPatronales = []
      } finally {
        filterLoading.value = false
      }
    }

    const loadLibrariesData = async () => {
      filterLoading.value = true
      try {
        console.log('📚 Cargando bibliotecas y bibliobuses...')
        const response = await apiService.getLibraries({ maxPages: 6 })
        const muniPhys = response.municipiosPhysical || []
        const muniMob = response.municipiosMobile || []
        libraryMunicipiosPhysical.value = muniPhys.map(m => m.cod_ine).filter(Boolean)
        libraryMunicipiosMobile.value = muniMob.map(m => m.cod_ine).filter(Boolean)
        // Build details map cod_ine -> items
        const details = {}
        const items = response.data || []
        items.forEach(it => {
          if (!it.cod_ine) return
          if (!details[it.cod_ine]) details[it.cod_ine] = []
          details[it.cod_ine].push(it)
        })
        libraryDetailsByMunicipio.value = details
        console.log(`✅ Marcadores: físicos=${libraryMunicipiosPhysical.value.length}, móviles=${libraryMunicipiosMobile.value.length}`)

        // Cargar puntos de bibliobuses y agrupar para el lateral
        const rutasResp = await apiService.getBibliobusPoints({ maxPages: 8 })
        filterResults.bibliobusGroups = rutasResp.groupedByMunicipio || []
        filterResults.bibliobusRoutes = rutasResp.groupedByRuta || []
      } catch (error) {
        console.error('Error loading Libraries data:', error)
        libraryMunicipiosPhysical.value = []
        libraryMunicipiosMobile.value = []
        libraryDetailsByMunicipio.value = {}
        filterResults.bibliobusGroups = []
        filterResults.bibliobusRoutes = []
      } finally {
        filterLoading.value = false
      }
    }

    const handleClearFilter = () => {
      activeFilter.value = null
      culturalRoutes.selectedId = null
      tierraSaborActivo.value = false
      for (const name of Object.keys(eventFilters)) eventFilters[name] = false
      libraryMunicipiosPhysical.value = []
      libraryMunicipiosMobile.value = []
      libraryDetailsByMunicipio.value = {}
      // Las rutas y paradas del bibliobús también se dibujan en el mapa
      filterResults.bibliobusRoutes = []
      filterResults.bibliobusGroups = []
      tooltip.card = null
    }

    // Evento de la Junta (agenda cultural) → lo que muestra EventsDialog
    const eventContent = (ev, defaults = {}) => ({
      title: ev.titulo || ev.title || defaults.title || 'Evento',
      date: ev.fecha_inicio || ev.date || ev.fecha || '',
      endDate: ev.fecha_fin && ev.fecha_fin !== ev.fecha_inicio ? ev.fecha_fin : '',
      time: ev.hora_inicio || ev.hora || ev.time || '',
      location: ev.lugar_celebracion || ev.ubicacion || ev.lugar || ev.location || '',
      address: [ev.calle, ev.nombre_localidad || ev.municipio || ev.poblacion].filter(Boolean).join(', '),
      lat: Number(ev.latitud) || null,
      lon: Number(ev.longitud) || null,
      description: ev.descripcion || ev.description || '',
      price: ev.precio || ev.price || '',
      contact: ev.contacto || ev.telefono || ev.email || ev.contact || '',
      organizer: ev.organizador || '',
      category: ev.categoria || ev.category || defaults.category || '',
      theme: ev.tematica || '',
      audience: ev.destinatarios || '',
      // La Junta publica las URL con "&amp;" sin decodificar
      image: String(ev.imagen_evento_ampliada || ev.imagen_evento || '').replace(/&amp;/g, '&') || null,
      link: ev.enlace_contenido || '',
      municipality: ev.nombre_localidad || ev.municipio || ev.poblacion || ''
    })

    const loadActividadesData = async () => {
      filterLoading.value = true
      try {
        const response = await apiService.getActividades()
        filterResults.actividades = response.data || []
      } catch (error) {
        console.error('Error loading Actividades data:', error)
        filterResults.actividades = []
      } finally {
        filterLoading.value = false
      }
    }

    const handleFilterItemSelected = (item) => {
      console.log('Filter item selected:', item)
      
      // Determinar el tipo de filtro activo para mapear los campos correctamente
      if (activeFilter.value === 'cienciaEventos') {
        eventsDialog.isOpen = true
        eventsDialog.content = eventContent(item, { category: 'Ciencia' })
        return
      }
      if (activeFilter.value === 'teatro') {
        // Mapear datos de teatro al formato del EventsDialog
        eventsDialog.isOpen = true
        eventsDialog.content = eventContent(item, { title: 'Espectáculo', category: 'Espectáculos' })
      } else if (activeFilter.value === 'exposicion') {
        eventsDialog.isOpen = true
        eventsDialog.content = eventContent(item, { title: 'Exposición', category: 'Exposiciones' })
      } else if (activeFilter.value === 'actividades') {
        eventsDialog.isOpen = true
        eventsDialog.content = eventContent(item, { title: 'Actividad', category: item.tematica || item.categoria || 'Actividades' })
      } else if (activeFilter.value === 'tierraSabor') {
        // Para Tierra de Sabor ya existe lógica específica en FilterResults
        console.log('Tierra de Sabor item selected - handled by FilterResults component')
      } else {
        // Para otros filtros futuros (pantallas, exposición)
        eventsDialog.isOpen = true
        eventsDialog.content = {
          title: item.titulo || item.nombre || 'Evento',
          date: item.fecha || item.fecha_inicio,
          location: item.lugar || item.direccion,
          category: item.categoria,
          description: item.descripcion,
          price: item.precio
        }
      }
    }
    const handleShowTooltip = (data) => {
      if (data.card) {
        tooltip.card = data.card
        tooltip.cardX = data.x
        tooltip.cardY = data.y
        tooltip.visible = false
        return
      }
      // Con una tarjeta abierta no se muestra la etiqueta del hover
      if (tooltip.card) return
      tooltip.visible = true
      tooltip.content = data.content
      tooltip.x = data.x
      tooltip.y = data.y
    }

    // hideTooltip normal: la etiqueta del hover. Con { card: true }: también la tarjeta
    const handleHideTooltip = (detail) => {
      tooltip.visible = false
      if (detail?.card) tooltip.card = null
    }
    const closeInfoCard = () => { tooltip.card = null }

    // Handlers principales
    const handleTownSelected = async (townData) => {
      console.log('Town selected:', townData)
      
      // Abrir sidebar tanto en móvil como en desktop
      townSidebar.isOpen = true
      
      townSidebar.townName = {id: townData.id, name: townData.name}
      preloadEmblems(townData.id) // en paralelo con las llamadas a la API
      // Lo del pueblo que no es ficha (productores, eventos, qué ver) va en el panel izquierdo.
      // En móvil no se abre solo: taparía la ficha; allí se llega con los botones de la ficha
      if (!isMobile.value) filterSidebarRef.value?.openTab('filtros')
      // Que no se vean un momento los eventos y lugares del pueblo anterior
      townStore.setTownEvents([])
      townStore.setTownPointsOfInterest([])
      
      // Cargar información del municipio usando apiService
      try {
        townStore.setLoading(true)
        
        // Info, eventos y POIs en paralelo (una sola llamada de cada)
        const [townInfo, events, pois] = await Promise.all([
          apiService.getTownInfo(townData.id),
          apiService.getTownEvents(townData.id),
          apiService.getTownPointsOfInterest(townData.id)
        ])
        if (townInfo) townStore.setTownInfo(townInfo)
        if (events) townStore.setTownEvents(events)
        if (pois) townStore.setTownPointsOfInterest(pois)
        
        // Establecer el municipio seleccionado en el store
        townStore.setSelectedTown(townData)
        
      } catch (error) {
        console.error('Error loading town data:', error)
      } finally {
        townStore.setLoading(false)
      }
      
      // Ya no añadimos automáticamente a la ruta - solo se añaden POIs manualmente
    }

    // Manejar selección de municipio desde SearchBar
    const handleMunicipioSelected = (municipio) => {
      console.log('Municipio seleccionado desde búsqueda:', municipio)
      
      // Crear objeto townData compatible con handleTownSelected
      const townData = {
        id: municipio.id,
        name: municipio.name
      }
      
      // Reutilizar la lógica existente de handleTownSelected
      handleTownSelected(townData)
      
      // Además, intentar resaltar el municipio en el mapa si es posible
      // Aquí podrías agregar lógica para hacer zoom o resaltar el área en el SVG
      const highlightEvent = new CustomEvent('highlightMunicipio', {
        detail: { municipioId: municipio.id }
      })
      window.dispatchEvent(highlightEvent)
    }

    const handleTownDeselected = () => {
      townSidebar.isOpen = false
      townStore.clearSelectedTown()
    }

    const handleCloseTownSidebar = () => {
      townSidebar.isOpen = false
      townStore.clearSelectedTown()
      interactiveMapRef.value?.deselectTown() // quitar también el color de selección del mapa 2D
    }

    const handleOpenEventDialog = (event) => {
      eventsDialog.isOpen = true
      eventsDialog.content = eventContent(event)
    }

    const handleCloseEventsDialog = () => {
      eventsDialog.isOpen = false
      eventsDialog.content = {}
    }

    const handleCalendarAdded = (data) => {
      notification.visible = true
      notification.type = 'success'
      notification.title = 'Evento añadido al calendario'
      notification.message = `"${data.eventTitle}" se ha guardado en tu agenda`
    }

    const handleCalendarError = (data) => {
      notification.visible = true
      notification.type = 'error'
      notification.title = 'Error al añadir evento'
      notification.message = data.message || 'No se pudo generar el archivo de calendario'
    }

    const handleCloseNotification = () => {
      notification.visible = false
      notification.title = ''
      notification.message = ''
    }

    // Funciones para la agenda
    const handleAddToAgenda = (eventData) => {
      if (filterSidebarRef.value) {
        const addedEvent = filterSidebarRef.value.addEventToAgenda(eventData)
        if (addedEvent) {
          console.log('Evento añadido a la agenda:', addedEvent)
        }
      }
    }

    const handleAgendaEventSelected = (event) => {
      // Abrir el diálogo de eventos con los datos del evento de la agenda
      eventsDialog.isOpen = true
      eventsDialog.content = event
    }

    const handleAgendaEventExported = (event) => {
      // Generar y descargar ICS para el evento específico
      try {
        const generateICS = (eventData) => {
          const formatICSDate = (date, time = null) => {
            const d = new Date(date)
            if (time) {
              const [hours, minutes] = time.split(':')
              d.setHours(parseInt(hours), parseInt(minutes))
            }
            return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
          }

          const escapeICSText = (text) => {
            if (!text) return ''
            return text.toString()
              .replace(/\\/g, '\\\\')
              .replace(/;/g, '\\;')
              .replace(/,/g, '\\,')
              .replace(/\n/g, '\\n')
              .replace(/\r/g, '')
          }

          const startDate = formatICSDate(eventData.date, eventData.time)
          const endDate = formatICSDate(eventData.date, eventData.time ? 
            (parseInt(eventData.time.split(':')[0]) + 1) + ':' + eventData.time.split(':')[1] : 
            null)

          const icsContent = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//InfoSalamanca//EventCalendar//ES',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH',
            'BEGIN:VEVENT',
            `UID:${Date.now()}@infosalamanca.es`,
            `DTSTART:${startDate}`,
            `DTEND:${endDate}`,
            `SUMMARY:${escapeICSText(eventData.title)}`,
            `DESCRIPTION:${escapeICSText(eventData.description?.replace(/<[^>]*>/g, '') || '')}`,
            `LOCATION:${escapeICSText(eventData.location || '')}`,
            `ORGANIZER:${escapeICSText(eventData.organizer || '')}`,
            'STATUS:CONFIRMED',
            'TRANSP:OPAQUE',
            'END:VEVENT',
            'END:VCALENDAR'
          ].join('\r\n')

          return icsContent
        }

        const icsContent = generateICS(event)
        const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        
        const link = document.createElement('a')
        link.href = url
        link.download = `evento-${event.title?.replace(/[^a-zA-Z0-9]/g, '-') || 'evento'}.ics`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        
        URL.revokeObjectURL(url)
        
        // Mostrar notificación de éxito
        notification.visible = true
        notification.type = 'success'
        notification.title = 'Evento exportado'
        notification.message = `"${event.title}" se ha descargado como archivo ICS`
      } catch (error) {
        console.error('Error exportando evento:', error)
        notification.visible = true
        notification.type = 'error'
        notification.title = 'Error al exportar'
        notification.message = 'No se pudo exportar el evento'
      }
    }

    const handleGenerateRoute = () => {
      if (routeList.value.length >= 2) {
        const waypoints = routeList.value.map(item => {
          // Para POIs con coordenadas, usar las coordenadas exactas
          if (item.type === 'poi' && item.latitud && item.longitud) {
            return `${item.latitud},${item.longitud}`
          }
          // Para municipios o POIs sin coordenadas, usar el nombre y localización
          const location = item.poblacion ? `${item.name}, ${item.poblacion}, Salamanca, España` : `${item.name}, Salamanca, España`
          return encodeURIComponent(location)
        }).join('/')
        
        const googleMapsUrl = `https://www.google.com/maps/dir/${waypoints}`
        window.open(googleMapsUrl, '_blank')
      }
    }

    const handleRemoveFromRoute = (index) => {
      routeList.value.splice(index, 1)
    }

    const handleAddPoiToRoute = (poiData) => {
      // Verificar si ya está en la ruta
      const existsInRoute = routeList.value.some(item => 
        item.id === poiData.id || item.name === poiData.nombre
      )
      
      if (!existsInRoute) {
        routeList.value.push({
          id: poiData.id || `poi_${Date.now()}`,
          name: poiData.nombre,
          type: 'poi',
          tipomonumento: poiData.tipomonumento,
          poblacion: poiData.poblacion,
          latitud: poiData.latitud,
          longitud: poiData.longitud
        })
        
        // Mostrar notificación de éxito
        notification.visible = true
        notification.type = 'success'
        notification.title = 'Añadido a tu ruta'
        notification.message = `"${poiData.nombre}" se ha añadido a tu ruta de visita`
        return true // Éxito
      } else {
        // Mostrar notificación de advertencia
        notification.visible = true
        notification.type = 'warning'
        notification.title = 'Ya está en tu ruta'
        notification.message = `"${poiData.nombre}" ya está en tu ruta de visita`
        return false // Ya existe
      }
    }

    const handleFilterChange = (filterName, isActive) => {
      eventFilters[filterName] = isActive
      console.log(`Filter ${filterName} set to ${isActive}`)
    }

    const handleSaLLMantinoFilters = (data) => {
      // data ahora es { category, filters }
      const { category, filters: filtersToActivate } = data
      
      // Si no hay categoría (deselección), limpiar todo
      if (!category) {
        activeCategory.value = null
        showHistoryTimeline.value = false
        handleClearFilter()
        return
      }

      // Al cambiar de categoría se quita el filtro anterior entero (colores, iconos, rutas y lista)
      if (activeCategory.value !== category) {
        showHistoryTimeline.value = false
        handleClearFilter()
      }
      
      // Actualizar categoría activa
      activeCategory.value = category
      
      // Si es la categoría historia, mostrar la línea de tiempo
      if (category === 'historia') {
        showHistoryTimeline.value = true
        loadHistoryTimeline()
      }
      
      // No activar automáticamente los filtros, solo mostrarlos
      // Los usuarios deben clickar para activarlos individualmente
    }

    // La línea del tiempo usa por defecto los hitos de la provincia (src/data/historiaProvincia.js)
    const loadHistoryTimeline = () => {
      historyTimelineEvents.value = []
    }

    // "Ver en el mapa" desde un hito: cerrar la línea del tiempo y abrir la ficha del pueblo
    const handleHistoryGoToTown = (town) => {
      closeHistoryTimeline()
      handleMunicipioSelected(town)
    }

    const closeHistoryTimeline = () => {
      showHistoryTimeline.value = false
    }
    watch(showHistoryTimeline, (on) => { eventFilters['Línea del tiempo'] = on })
    // Visor de la Lonja (Economía)
    const showLonja = ref(false)
    const cartografia = ref(null) // { ine, name } del pueblo cuya cartografía agrícola está abierta
    // Próximos carteles (galería): se cargan al entrar; ?carteles abre la galería directamente
    const upcomingPosters = ref([])
    const postersOpen = ref(false)
    const quizOpen = ref(new URLSearchParams(window.location.search).has('juego'))
    onMounted(async () => {
      upcomingPosters.value = await apiService.getUpcomingPosters()
      if (new URLSearchParams(window.location.search).has('carteles') && upcomingPosters.value.length) postersOpen.value = true
    })
    watch(showLonja, (on) => { eventFilters['Lonja'] = on })

    // Funciones de configuración
    const handleToggleTooltips = (value) => {
      if (typeof value === 'boolean') {
        showTooltips.value = value
      } else {
        showTooltips.value = !showTooltips.value
      }
      savePref('tooltips', showTooltips.value)
    }

    const handleToggleAutoExpand = (value) => {
      console.log('Auto expand toggled in App.vue:', value)
      // TODO: Implementar funcionalidad de auto expand
    }

    // Al cambiar de filtro se olvida 'Con niños' (vale para Espectáculos, Exposiciones y Actividades)
    watch(activeFilter, () => { kidsOnly.value = false })
    // Al quitar Tierra de Sabor se olvidan los tipos de comida elegidos
    watch(tierraSaborActivo, (on) => { if (!on) foodTypeFilter.value = [] })

    // Recalcular los municipios coloreados cuando cambia un filtro o llegan sus datos
    watch(
      [
        () => filterResults.teatro, () => filterResults.tierraSabor, () => filterResults.fiestasPatronales,
        tierraSaborActivo, foodTypeFilter, kidsOnly, () => filterResults.exposicion, () => filterResults.actividades, () => eventFilters['Exposición'], () => eventFilters['Actividades'], () => eventFilters['Teatro'], () => eventFilters['Fiestas Patronales'],
        () => eventFilters['Bibliotecas y Bibliobuses'], () => filterResults.pantallas, () => eventFilters['Pantallas'], () => eventFilters['Estaciones meteorológicas'], () => eventFilters['Tiempo en los pueblos'], () => eventFilters['Eventos de ciencia'], scienceEventList, () => eventFilters['Rutas culturales'], () => culturalRoutes.selectedId,
        libraryMunicipiosPhysical, libraryMunicipiosMobile,
        () => eventFilters['Población por censo'], censusYear, poblacion
      ],
      recomputeHighlights
    )

    // Panel izquierdo (filtros, rutas, agenda...): se abre con ☰ o al activar un filtro
    const leftPanelOpen = computed(() => !!filterSidebarRef.value?.isExpanded)
    const toggleLeftPanel = () => filterSidebarRef.value?.toggleSidebar()
    // El texto de la portada sale bajo el mapa mientras no se está usando: con un pueblo, un filtro o un recorrido
    // abiertos, el mapa ocupa toda la pantalla
    const portadaLista = ref(Boolean(inject('textoPortada', ''))) // desde el primer pintado: que el mapa no cambie de alto al cargar
    const leyendoPortada = ref(false)
    const mapaEnReposo = computed(() => !townSidebar.isOpen && !showHistoryTimeline.value &&
      !tourState.tour && !Object.values(eventFilters).some(Boolean))
    const conPortada = computed(() => mapaEnReposo.value && portadaLista.value)
    // Si se abre un pueblo o un filtro mientras se lee (desde el buscador o el panel), de vuelta al mapa
    watch(conPortada, (v) => { if (!v) window.scrollTo({ top: 0, behavior: 'instant' }) }, { flush: 'post' })
    const openLeftPanel = () => { if (!leftPanelOpen.value) toggleLeftPanel() }

    // Nº de resultados del filtro activo, para "Ver lista (N)"
    const activeResultCount = computed(() => {
      switch (activeFilter.value) {
        case 'teatro': return upcomingTeatro.value.length
        case 'exposicion': return upcomingExposiciones.value.length
        case 'actividades': return upcomingActividades.value.length
        case 'tierraSabor': return filterResults.tierraSabor.filter(p => matchesFoodTypes(p)).length
        case 'pantallas': return filterResults.pantallas.length
        case 'fiestasPatronales': return filterResults.fiestasPatronales.length
        case 'bibliotecas': return mergeBibliobusRoutes(filterResults.bibliobusRoutes).length
        case 'cienciaEventos': return scienceEventList.value.length
        default: return 0
      }
    })

    // Botones [+] [−] [⟲]: actúan sobre el mapa que se ve
    const relieveMapRef = ref(null)
    const mapZoom = (action) => {
      const map = mapMode.value === '3d' ? relieveMapRef.value : interactiveMapRef.value
      map?.[action]?.()
    }

    // Cambiar entre 2D y 3D (sin 3D si no hay WebGL o se pide reducir movimiento)
    const setMapMode = (mode, { remember = true } = {}) => {
      if (mode === '3d') {
        const why = why3dUnavailable()
        if (why) {
          notification.type = 'warning'
          notification.title = 'Mapa 3D no disponible'
          notification.message = why
          notification.visible = true
          mode = '2d'
        } else {
          relieveMounted.value = true
          handleHideTooltip()
        }
      }
      mapMode.value = mode
      if (remember) {
        try { localStorage.setItem(MAP_MODE_KEY, mode) } catch (_) { /* navegación privada */ }
      }
    }
    onMounted(() => {
      let saved = null
      try { saved = localStorage.getItem(MAP_MODE_KEY) } catch (_) { /* sin almacenamiento */ }
      if (saved === '3d') setMapMode('3d', { remember: false })
    })

    // El tiempo: ?tiempo=bejar abre directamente el tiempo de ese pueblo
    const weatherTown = ref(null)
    const weatherStations = ref([])
    // Ruta cultural abierta en el panel (solo con el filtro activo)
    const mapCulturalRoute = computed(() => (eventFilters['Rutas culturales'] && culturalRoutes.selectedId ? selectedRoute() : null))
    const mapStations = computed(() => (eventFilters['Estaciones meteorológicas'] ? weatherStations.value : []))
    const weatherStation = ref(null)
    onMounted(() => {
      const slug = new URLSearchParams(window.location.search).get('tiempo')
      if (slug) weatherTown.value = { id: slug, slug, name: '' }
    })
    // ?explotacion=…&parte=… (enlace de cada fila del cuaderno exportado): abre la cartografía de su pueblo con ese parte.
    // Sin parte (enlace desde la app «Mi campo»), abre la cartografía de su pueblo.
    // Si no hay sesión o no es tuyo, el servidor no lo da y se queda en el mapa.
    onMounted(async () => {
      const q = new URLSearchParams(window.location.search)
      const expl = q.get('explotacion')
      const parte = q.get('parte')
      if (!expl) return
      try {
        const res = await fetch(`/api/cuaderno/explotaciones/${encodeURIComponent(expl)}/recintos`, { credentials: 'same-origin' })
        const recintos = res.ok ? await res.json() : []
        if (recintos[0]) cartografia.value = { ine: recintos[0].ine, name: recintos[0].municipio, parte: parte || null }
      } catch { /* sin red: se queda en el mapa */ }
    })
    // ?pueblo=37046 abre la ficha de ese pueblo (enlaces del canal de WhatsApp y la newsletter)
    onMounted(async () => {
      const ine = (new URLSearchParams(window.location.search).get('pueblo') || '').match(/^37\d{3}$/)?.[0]
      if (!ine) return
      try {
        const { municipalities } = await weatherApi.municipalities()
        const m = municipalities.find(x => x.id === ine)
        if (m) setTimeout(() => handleMunicipioSelected({ id: m.id, name: m.name }), 600) // tras cargar el mapa
      } catch { /* sin la lista: se queda en el mapa */ }
    })
    // ---------- Recorridos guiados (src/tour): lo que pueden hacer sus pasos ----------
    const WEATHER_LAYER = 'Tiempo en los pueblos'
    const NOT_MAP_FILTERS = ['Línea del tiempo', 'Lonja']
    const activeMapFilter = () => Object.keys(eventFilters).find(k => eventFilters[k] && !NOT_MAP_FILTERS.includes(k)) || null
    const pause = (ms) => new Promise(r => setTimeout(r, ms))
    let tourLeftPanel = false // el panel izquierdo al empezar: si lo abre la ficha del pueblo, se vuelve a cerrar
    provideTourContext({
      getState: () => ({
        leftPanel: (tourLeftPanel = leftPanelOpen.value),
        category: activeCategory.value,
        filter: activeMapFilter(),
        town: townSidebar.isOpen ? { id: townSidebar.townName.id, name: townSidebar.townName.name } : null,
        view: interactiveMapRef.value?.getView?.() || null,
        mapMode: mapMode.value
      }),
      // Pone el mapa como lo necesita un paso: categoría, capa del tiempo, pueblo abierto y vista
      async demo({ category, weather, town, view } = {}) {
        if (mapMode.value !== '2d') setMapMode('2d', { remember: false })
        if (category !== undefined && activeCategory.value !== category) handleSaLLMantinoFilters({ category, filters: [] })
        if (weather !== undefined && Boolean(eventFilters[WEATHER_LAYER]) !== weather) await handleFilterClick(WEATHER_LAYER)
        if (town && (!townSidebar.isOpen || String(townSidebar.townName?.id) !== town.id)) handleMunicipioSelected(town)
        else if (town === null && townSidebar.isOpen) handleCloseTownSidebar()
        if (town === null && leftPanelOpen.value && !tourLeftPanel) toggleLeftPanel()
        if (view === 'initial') {
          await pause(60)
          interactiveMapRef.value?.setView?.(null, { ms: 600 })
        }
      },
      // Deja todo como estaba antes del recorrido
      async restoreState(s) {
        if (!s) return
        if (activeCategory.value !== s.category) handleSaLLMantinoFilters({ category: s.category, filters: [] })
        const now = activeMapFilter()
        if (now !== s.filter) {
          if (now) await handleFilterClick(now) // lo apaga
          if (s.filter) await handleFilterClick(s.filter)
        }
        if (s.town) handleMunicipioSelected(s.town)
        else if (townSidebar.isOpen) handleCloseTownSidebar()
        if (Boolean(s.leftPanel) !== leftPanelOpen.value) toggleLeftPanel()
        if (s.mapMode === '3d') setMapMode('3d', { remember: false })
        await pause(380) // la ficha se cierra y el mapa recupera su tamaño
        interactiveMapRef.value?.setView?.(s.view, { ms: 600 })
      },
      map: () => interactiveMapRef.value,
      hasNewsletter: () => Boolean(document.querySelector('.dfab-btn')),
      openNewsletter: () => window.dispatchEvent(new CustomEvent('openDifusion'))
    })
    // Primera visita: el recorrido de bienvenida, cuando el mapa ya está. No a quien llega por un enlace
    // directo (?pueblo=…, ?carteles…) ni a los buscadores.
    onMounted(() => {
      const q = new URLSearchParams(window.location.search)
      const deepLink = ['pueblo', 'tiempo', 'carteles', 'juego', 'explotacion'].some(k => q.has(k))
      const bot = /bot|crawl|spider|slurp|lighthouse|headless/i.test(navigator.userAgent)
      if (deepLink || bot || tourDone('welcome')) return
      const tryStart = (n = 0) => {
        if (interactiveMapRef.value?.getView?.()) startTour('welcome')
        else if (n < 30) setTimeout(() => tryStart(n + 1), 300)
      }
      setTimeout(tryStart, 900)
    })
    // La primera vez que se enciende la capa del tiempo: qué significan los iconos
    watch(() => eventFilters[WEATHER_LAYER], (on) => {
      if (!on || tourActive() || !tourDone('welcome') || tourDone('tiempo-capa')) return
      setTimeout(() => { if (eventFilters[WEATHER_LAYER] && !tourActive()) startTour('tiempo-capa') }, 1600)
    })

    const handleWeatherLayerError = () => {
      eventFilters['Tiempo en los pueblos'] = false
      Object.assign(notification, { visible: true, type: 'error', title: 'El tiempo', message: 'No se ha podido cargar el tiempo de los pueblos. Prueba dentro de un rato.' })
    }
    const closeWeather = () => {
      weatherTown.value = null
      const u = new URL(window.location.href)
      if (u.searchParams.has('tiempo')) {
        u.searchParams.delete('tiempo')
        window.history.replaceState(null, '', u.toString())
      }
    }

    // Configurar listeners globales para tooltip
    onMounted(() => {
      window.addEventListener('showTooltip', (event) => {
        handleShowTooltip(event.detail)
      })
      
      window.addEventListener('hideTooltip', (event) => {
        handleHideTooltip(event.detail)
      })
      window.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeInfoCard()
      })
      // Ruta del bibliobús pulsada en el mapa: se muestra en la lista del panel izquierdo
      window.addEventListener('selectRoute', () => openLeftPanel())
    })

    return {
      startTour,
      handleWeatherLayerError,
      weatherTown,
      weatherStation,
      closeWeather,
      mapStations,
      mapCulturalRoute,
      chatEnabled,
      mapMode,
      relieveMounted,
      setMapMode,
      leftPanelOpen,
      mapaEnReposo,
      conPortada,
      portadaLista,
      leyendoPortada,
      toggleLeftPanel,
      openLeftPanel,
      activeResultCount,
      filterHighlights,
      activePinIcon,
      highlightLegend,
      relieveMapRef,
      mapZoom,
      townStore,
      tooltip,
      townSidebar,
      eventsDialog,
      notification,
      routeList,
      eventFilters,
      visibleFilters,
      activeCategory,
      tierraSaborActivo,
      activeFilter,
      filterLoading,
      filterResults,
      filterSidebarRef,
      interactiveMapRef,
      libraryMunicipiosPhysical,
      libraryMunicipiosMobile,
      libraryDetailsByMunicipio,
      showHistoryTimeline,
      historyTimelineEvents,
      handleTownSelected,
      handleTownDeselected,
      handleCloseTownSidebar,
      handleOpenEventDialog,
      handleCloseEventsDialog,
      handleCalendarAdded,
      handleCalendarError,
      handleCloseNotification,
      handleAddToAgenda,
      handleAgendaEventSelected,
      handleAgendaEventExported,
      handleGenerateRoute,
      handleRemoveFromRoute,
      handleAddPoiToRoute,
      handleFilterChange,
      handleSaLLMantinoFilters,
      handleShowTooltip,
      handleHideTooltip,
      closeInfoCard,
      handleFilterClick,
      handleClearFilter,
      handleFilterItemSelected,
      handleMunicipioSelected,
      handleToggleTooltips,
      handleToggleAutoExpand,
      showTooltips,
      closeHistoryTimeline,
      handleHistoryGoToTown,
      poblacion,
      censusYear,
      POP_BUCKETS,
      showLonja,
      cartografia,
      upcomingPosters,
      postersOpen,
      quizOpen
    }
  }
}
</script>

<style>
/* Importar estilos globales */
@import './styles/global.css';

/* Posicionamiento del toggle de tema */
:deep(.theme-toggle) {
  position: fixed;
  top: 20px;
  right: 20px;
  z-index: 1000;
}

#app {
  font-family: Arial, sans-serif;
  margin: 0;
  padding: 0;
  overflow-x: clip; /* no «hidden»: haría de #app una caja con su propio scroll, y el que baja es el documento */
  min-height: 100vh;
  display: flow-root; /* que el margen del mapa (la barra superior) no se salga y deje scroll de más */
  background: var(--bg-primary);
  color: var(--text-primary);
  transition: background-color 0.3s ease, color 0.3s ease;
}
</style>