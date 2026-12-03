<template>
  <div ref="container" class="relieve-container">
    <canvas ref="canvas" class="relieve-canvas" aria-label="Mapa 3D de la provincia de Salamanca: cada municipio tiene la altura de su altitud real"></canvas>

    <div v-if="hover" class="relieve-hover" :style="{ left: hover.x + 'px', top: hover.y + 'px' }">
      <strong>{{ hover.name }}</strong>
      <span v-if="hover.detail">{{ hover.detail }}</span>
      <span v-else>{{ formatNumber(hover.alt) }} m · {{ formatNumber(hover.pop) }} hab.</span>
    </div>

    <div class="relieve-legend">
      <strong>La altura de cada pueblo es su altitud</strong> (de 500 a 1.250 m)
      <span class="relieve-help">Arrastra para girar · rueda o pellizco para acercar · toca un pueblo para abrir su ficha</span>
    </div>

    <div v-if="loading" class="relieve-loading">Cargando el relieve…</div>
    <div v-if="error" class="relieve-loading">{{ error }}</div>
  </div>
</template>

<script>
// Mapa 3D: cada municipio extruido según su altitud real (datos: public/data/relieve.json,
// generado con scripts/build-relieve-data.py). Basado en prototipos/salamanca-en-relieve.
// Comparte la selección con el mapa 2D: emite townSelected y sigue la prop selectedId.
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { preloadEmblems } from '@/services/emblems'
import { mergeBibliobusRoutes, loadComarcas } from '@/utils/bibliobusRoutes'
import { createOverlays } from './relieve/overlays'
import { createWeatherFx } from './relieve/weatherFx'
import { routes3d } from '@/utils/rutasCulturales'
import { weatherApi, fitAffine, NETWORKS, tempBin, isRecent, fmtTemp, ago, stationName, loadWeatherNow } from '@/utils/weather'

const ALT_LO = 500
const ALT_HI = 1250
const H_MAX = 130
// Del Duero a la sierra: arena de los Arribes, rastrojo de la meseta, robledal, granito y cumbre
// Como en el mapa 2D: todo en gris; solo se colorean los pueblos del filtro activo y el seleccionado
const BASE = { light: '#a9aeb5', dark: '#5b6068' }
const PIECE = { light: '#969ba2', dark: '#4a4e55' } // trozos sin municipio
const isMunicipio = id => /^37\d{3}$/.test(id || '')

export default {
  name: 'RelieveMap',
  props: {
    active: { type: Boolean, default: true },
    selectedId: { type: String, default: null },
    // { '37274': '#9c27b0', ... }: municipios que colorea el filtro activo (App.vue)
    highlights: { type: Object, default: () => ({}) },
    // Icono del filtro activo: se pone un pin con él en cada pueblo coloreado
    pinIcon: { type: String, default: null },
    // Rutas del bibliobús tal como llegan de la API (se juntan y colorean como en el 2D)
    bibliobusRoutes: { type: Array, default: () => [] },
    // Estaciones meteorológicas (GET /api/v1/weather/stations?latest=true), como en el 2D
    weatherStations: { type: Array, default: () => [] },
    // Ruta cultural abierta: sus tramos como arcos, igual que las rutas del bibliobús
    culturalRoute: { type: Object, default: null },
    // «El tiempo en los pueblos»: nubes, lluvia, nieve, niebla… sobre cada pueblo (relieve/weatherFx.js)
    weatherLayer: { type: Boolean, default: false }
  },
  emits: ['townSelected', 'stationSelected'],
  setup(props, { emit }) {
    const container = ref(null)
    const canvas = ref(null)
    const loading = ref(true)
    const error = ref('')
    const hover = ref(null)

    let THREE, renderer, scene, camera, raycaster, resizeObserver, overlays, fx
    const comarcas = ref({})
    loadComarcas().then(data => { comarcas.value = data })
    const routes = computed(() => [...mergeBibliobusRoutes(props.bibliobusRoutes || [], comarcas.value), ...routes3d(props.culturalRoute)])
    let meshes = []
    const byId = {}
    let active = null
    let raf = 0
    const tweens = []
    const cam = { tx: 0, ty: 0, tz: 20, r: 900, theta: -0.2, phi: 0.95 }

    const formatNumber = n => (n == null ? '—' : Math.round(n).toLocaleString('es-ES'))
    const hAlt = m => 1.5 + Math.max(0, (m.alt - ALT_LO) / (ALT_HI - ALT_LO)) * H_MAX

    // ---------- Render bajo demanda ----------
    const requestRender = () => { if (!raf && props.active) raf = requestAnimationFrame(frame) }
    const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
    function tween(obj, to, duration, onUpdate) {
      // Sustituir animaciones previas del mismo objeto
      for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].obj === obj) tweens.splice(i, 1)
      const from = {}
      for (const k of Object.keys(to)) from[k] = obj[k]
      tweens.push({ obj, from, to, start: performance.now(), duration: duration * 1000, onUpdate })
      requestRender()
    }
    function frame(now) {
      raf = 0
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i]
        const t = Math.min(1, (now - tw.start) / tw.duration)
        const k = ease(t)
        for (const key of Object.keys(tw.to)) tw.obj[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k
        tw.onUpdate?.()
        if (t >= 1) tweens.splice(i, 1)
      }
      overlays?.update()
      const fxBusy = fx?.update(now) // lluvia, nieve, nubes: se sigue pintando mientras se vean
      applyCam()
      renderer.render(scene, camera)
      if (tweens.length || fxBusy) requestRender()
    }

    function applyCam() {
      const sp = Math.sin(cam.phi)
      camera.position.set(cam.tx + cam.r * sp * Math.sin(cam.theta), cam.ty + cam.r * Math.cos(cam.phi), cam.tz + cam.r * sp * Math.cos(cam.theta))
      camera.lookAt(cam.tx, cam.ty, cam.tz)
    }

    // Distancia para que la provincia quepa entera según la forma de la pantalla
    let overview = { tx: 0, ty: 0, tz: 20, r: 900, theta: -0.2, phi: 0.95 }
    function fitOverview() {
      const aspect = camera.aspect || 1.5
      // En vertical (móvil) se acerca un poco más y se mira más desde arriba: los bordes pueden quedar justos
      const portrait = aspect < 1
      overview = { tx: 0, ty: 0, tz: 20, r: (portrait ? 800 : 940) * Math.max(1, 1.45 / aspect), theta: portrait ? 0 : -0.2, phi: portrait ? 0.7 : 0.95 }
    }

    // ---------- Selección ----------
    // Color de cada municipio: seleccionado > color del filtro > gris del tema
    const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark'
    function targetColor(m) {
      const css = getComputedStyle(document.documentElement)
      if (!isMunicipio(m.id)) return PIECE[isDark() ? 'dark' : 'light']
      if (m === active) return css.getPropertyValue('--primary-color').trim() || '#4CAF50'
      return props.highlights[m.id] || BASE[isDark() ? 'dark' : 'light']
    }
    function applyColors(duration = 0.5) {
      if (!THREE || !meshes.length) return
      const tmp = new THREE.Color()
      for (const mesh of meshes) {
        tmp.set(targetColor(mesh.userData.m))
        const c = mesh.material.color
        if (c.r === tmp.r && c.g === tmp.g && c.b === tmp.b) continue
        if (duration) tween(c, { r: tmp.r, g: tmp.g, b: tmp.b }, duration)
        else c.copy(tmp)
      }
      requestRender()
    }
    function highlight(m) {
      active = m
      applyColors()
    }
    function flyTo(id) {
      const m = byId[id]
      if (!m) return
      highlight(m)
      tween(cam, { tx: m.cx, ty: hAlt(m) * 0.5, tz: m.cz, r: Math.min(cam.r, id === '37274' ? 520 : 440) }, 1.6)
    }

    // ---------- Construcción de la escena ----------
    async function build() {
      THREE = await import('three')
      const munis = await (await fetch('/data/relieve.json')).json()

      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvas.value, antialias: true, alpha: true })
      } catch (e) {
        throw new Error('Tu navegador no puede mostrar el mapa 3D (WebGL desactivado).')
      }
      const narrow = window.matchMedia('(max-width: 767px)').matches
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 1.75))
      renderer.shadowMap.enabled = !narrow // las sombras pesan demasiado en móviles modestos
      renderer.shadowMap.type = THREE.PCFSoftShadowMap

      scene = new THREE.Scene()
      camera = new THREE.PerspectiveCamera(38, 1, 1, 5000)
      raycaster = new THREE.Raycaster()

      // Luz neutra (blanca) para que el gris sea gris y los colores del filtro se vean fieles; sol bajo desde el suroeste.
      // three r155+ usa luces físicas: las intensidades del prototipo (r128) van multiplicadas por π
      scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f4a, 0.75 * Math.PI))
      const sun = new THREE.DirectionalLight(0xfffaf2, 1.1 * Math.PI)
      sun.position.set(-320, 260, 260)
      sun.castShadow = true
      sun.shadow.mapSize.set(2048, 2048)
      Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 10, far: 1200 })
      sun.shadow.bias = -0.0015
      scene.add(sun)
      const fill = new THREE.DirectionalLight(0xdfe6f2, 0.35 * Math.PI)
      fill.position.set(300, 180, -200)
      scene.add(fill)

      // Centrar y calcular el centroide de cada municipio
      let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity
      for (const m of munis) for (const r of m.rings) for (let i = 0; i < r.length; i += 2) {
        minx = Math.min(minx, r[i]); maxx = Math.max(maxx, r[i]); miny = Math.min(miny, r[i + 1]); maxy = Math.max(maxy, r[i + 1])
      }
      const cx0 = (minx + maxx) / 2, cy0 = (miny + maxy) / 2
      for (const m of munis) {
        let sx = 0, sy = 0, n = 0
        let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity
        for (const r of m.rings) for (let i = 0; i < r.length; i += 2) {
          sx += r[i]; sy += r[i + 1]; n++
          x1 = Math.min(x1, r[i]); x2 = Math.max(x2, r[i]); y1 = Math.min(y1, r[i + 1]); y2 = Math.max(y2, r[i + 1])
        }
        m.cx = sx / n - cx0
        m.cz = sy / n - cy0
        m.rad = Math.min(x2 - x1, y2 - y1) / 2 // radio aproximado del término (para repartir el tiempo encima)
      }
      // Altitud de las piezas sin datos: media de los 4 vecinos más cercanos
      const withAlt = munis.filter(m => m.alt)
      for (const m of munis.filter(m => !m.alt)) {
        const near = withAlt.map(o => [Math.hypot(o.cx - m.cx, o.cz - m.cz), o.alt]).sort((a, b) => a[0] - b[0]).slice(0, 4)
        m.alt = near.reduce((s, x) => s + x[1], 0) / near.length
      }

      const group = new THREE.Group()
      scene.add(group)
      const lineMat = new THREE.LineBasicMaterial({ color: 0x14110c, transparent: true, opacity: 0.38 })
      for (const m of munis) {
        const shapes = m.rings.map(r => {
          const s = new THREE.Shape()
          for (let i = 0; i < r.length; i += 2) {
            const x = r[i] - cx0, y = -(r[i + 1] - cy0)
            i ? s.lineTo(x, y) : s.moveTo(x, y)
          }
          return s
        })
        const geo = new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false })
        geo.rotateX(-Math.PI / 2)
        const color = new THREE.Color(targetColor(m))
        const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, flatShading: true, emissive: 0x000000 })
        const mesh = new THREE.Mesh(geo, mat)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.userData.m = m
        m.mesh = mesh
        for (const r of m.rings) {
          const pts = []
          for (let i = 0; i < r.length; i += 2) pts.push(new THREE.Vector3(r[i] - cx0, 1.002, r[i + 1] - cy0))
          pts.push(pts[0].clone())
          mesh.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat))
        }
        mesh.scale.y = 0.15
        group.add(mesh)
        meshes.push(mesh)
        if (isMunicipio(m.id)) byId[m.id] = m
      }
      // Suelo invisible que solo recoge la sombra del relieve
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.ShadowMaterial({ opacity: 0.25 }))
      ground.rotation.x = -Math.PI / 2
      ground.position.y = -0.05
      ground.receiveShadow = true
      scene.add(ground)

      resize()
      fitOverview()
      Object.assign(cam, overview)

      // Subida inicial del relieve, desde el centro hacia fuera
      for (const mesh of meshes) {
        const m = mesh.userData.m
        const delay = 0.15 + Math.hypot(m.cx, m.cz) / 520
        setTimeout(() => tween(mesh.scale, { y: hAlt(m) }, 1.4), delay * 1000)
      }
      if (props.selectedId) setTimeout(() => flyTo(props.selectedId), 900)

      overlays = createOverlays({
        THREE, scene, byId, requestRender,
        topOf: m => m.mesh.scale.y, // la cara de arriba del municipio (la extrusión mide 1)
        finalTop: m => hAlt(m)
      })
      overlays.setPins(props.highlights, props.pinIcon)
      overlays.setRoutes(routes.value)
      drawStations()
      fx = createWeatherFx({
        THREE, scene, byId,
        topOf: m => hAlt(m),
        radiusOf: m => m.rad,
        mobile: narrow,
        reduceMotion: () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      })
      fx.setTheme(isDark())
      fx.setViewport(renderer.domElement.height, camera.fov)
      syncWeather()
      focusCultural() // si se entra en el 3D con una ruta cultural abierta
      requestRender()
    }

    // ---------- Estaciones meteorológicas ----------
    // Mismo método que en el 2D: ajuste afín lon/lat → coordenadas del relieve con los centros de los municipios
    let projectP = null
    const getProjection = () => {
      if (!projectP) {
        projectP = weatherApi.municipalities().then(({ municipalities }) => fitAffine(
          municipalities.filter(m => byId[m.id] && Number.isFinite(m.lat)).map(m => ({ lon: m.lon, lat: m.lat, x: byId[m.id].cx, y: byId[m.id].cz }))
        )).catch(() => { projectP = null; return null })
      }
      return projectP
    }
    async function drawStations() {
      if (!overlays) return
      const stations = props.weatherStations
      if (!stations.length) { overlays.setStations([]); return }
      const project = await getProjection()
      if (!project || !overlays || props.weatherStations !== stations) return
      const dark = isDark()
      const all = Object.values(byId)
      overlays.setStations(stations.filter(st => Number.isFinite(st.lat) && Number.isFinite(st.lon)).map(st => {
        const { x, y: z } = project(st.lon, st.lat)
        // Se apoya en su municipio (o, si no lo hay, en el más cercano)
        const m = byId[st.municipality?.ine] || all.reduce((b, o) => (Math.hypot(o.cx - x, o.cz - z) < Math.hypot(b.cx - x, b.cz - z) ? o : b), all[0])
        const t = isRecent(st.lastObservationAt) ? st.latest?.temperature?.value : null
        const bin = tempBin(t)
        return {
          station: st, x, z, m,
          label: { shape: NETWORKS[st.network]?.shape, color: bin?.color, ink: bin?.ink, text: bin ? `${Math.round(t)}°` : '—', stale: !bin, dark }
        }
      }))
    }

    function resize() {
      if (!renderer) return
      const { clientWidth: w, clientHeight: h } = container.value
      if (!w || !h) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      fx?.setViewport(renderer.domElement.height, camera.fov)
      requestRender()
    }

    // ---------- Gestos: girar, acercar, desplazar y tocar ----------
    const pointers = new Map()
    let gesture = null
    let moved = false

    function setRay(clientX, clientY) {
      const rect = canvas.value.getBoundingClientRect()
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
    }
    function pick(clientX, clientY) {
      setRay(clientX, clientY)
      const hit = raycaster.intersectObjects(meshes, false)[0]
      return hit?.object.userData.m || null
    }
    // Ruta o pin bajo el puntero: { ruta } o { m }
    function pickOverlay(clientX, clientY) {
      if (!overlays) return null
      setRay(clientX, clientY)
      const hit = raycaster.intersectObjects(overlays.pickables(), false)[0]
      if (!hit) return null
      const d = hit.object.userData
      if (d.station) return { station: d.station }
      return d.ruta ? { ruta: d.ruta, m: d.m } : d.m ? { m: d.m } : null
    }

    function pan(dx, dy) {
      // Mover el punto de mira sobre el suelo, en el sentido de la pantalla
      const k = cam.r / 900
      const c = Math.cos(cam.theta), s = Math.sin(cam.theta)
      cam.tx -= (dx * c + dy * s) * k
      cam.tz -= (-dx * s + dy * c) * k
      cam.tx = Math.max(-450, Math.min(450, cam.tx))
      cam.tz = Math.max(-400, Math.min(400, cam.tz))
    }

    function onPointerDown(ev) {
      canvas.value.setPointerCapture(ev.pointerId)
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      if (pointers.size === 1) moved = false
      startGesture(ev)
      tweens.splice(0, tweens.length, ...tweens.filter(t => t.obj !== cam)) // el usuario manda: parar vuelos
    }
    function startGesture(ev) {
      const pts = [...pointers.values()]
      if (pts.length >= 2) {
        const [a, b] = pts
        gesture = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), r: cam.r, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
      } else if (pts.length === 1) {
        const panMode = ev && (ev.button === 2 || ev.shiftKey || ev.ctrlKey)
        gesture = { type: panMode ? 'pan' : 'rotate', last: { ...pts[0] } }
      } else gesture = null
    }
    function onPointerMove(ev) {
      if (!pointers.has(ev.pointerId)) {
        if (ev.pointerType === 'mouse') updateHover(ev)
        return
      }
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      if (!gesture) return
      if (gesture.type === 'pinch') {
        const [a, b] = [...pointers.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        if (dist) cam.r = Math.max(180, Math.min(1800, gesture.r * gesture.dist / dist))
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        pan(mid.x - gesture.mid.x, mid.y - gesture.mid.y)
        gesture.mid = mid
        moved = true
      } else {
        const dx = ev.clientX - gesture.last.x, dy = ev.clientY - gesture.last.y
        if (!moved && Math.hypot(dx, dy) < 5) return
        moved = true
        if (gesture.type === 'pan') pan(dx, dy)
        else {
          cam.theta -= dx * 0.005
          cam.phi = Math.max(0.3, Math.min(1.35, cam.phi - dy * 0.004))
        }
        gesture.last = { x: ev.clientX, y: ev.clientY }
      }
      hover.value = null
      requestRender()
    }
    function onPointerUp(ev) {
      const wasTap = pointers.size === 1 && !moved
      pointers.delete(ev.pointerId)
      startGesture()
      if (wasTap) {
        const o = pickOverlay(ev.clientX, ev.clientY)
        if (o?.station) {
          emit('stationSelected', o.station)
          return
        }
        if (o?.ruta) {
          // Ruta: se resalta y se abre en la lista del panel izquierdo (como en el 2D)
          overlays.highlightRoute(o.ruta)
          window.dispatchEvent(new CustomEvent('selectRoute', { detail: { ruta: o.ruta } }))
          return
        }
        const m = o?.m || pick(ev.clientX, ev.clientY)
        if (m && isMunicipio(m.id)) {
          flyTo(m.id)
          emit('townSelected', { id: m.id, name: m.name })
        }
      }
    }
    function onWheel(ev) {
      ev.preventDefault()
      cam.r = Math.max(180, Math.min(1800, cam.r * (ev.deltaY > 0 ? 1.12 : 1 / 1.12)))
      requestRender()
    }

    let hoverMesh = null
    let lastHover = 0
    function updateHover(ev) {
      const now = performance.now()
      if (now - lastHover < 50) return
      lastHover = now
      const o = pickOverlay(ev.clientX, ev.clientY)
      const rect = container.value.getBoundingClientRect()
      if (o?.station) {
        const st = o.station
        const t = isRecent(st.lastObservationAt) ? st.latest?.temperature?.value : null
        hover.value = {
          name: stationName(st.name),
          detail: [NETWORKS[st.network]?.label, t !== null && t !== undefined ? fmtTemp(t) : 'sin datos recientes', ago(st.lastObservationAt)].join(' · '),
          x: ev.clientX - rect.left + 14, y: ev.clientY - rect.top + 14
        }
        canvas.value.style.cursor = 'pointer'
        return
      }
      if (o?.ruta) {
        const route = routes.value.find(r => r.ruta === o.ruta)
        hover.value = route ? { name: route.title, detail: [route.label, o.m?.name].filter(Boolean).join(' · '), x: ev.clientX - rect.left + 14, y: ev.clientY - rect.top + 14 } : null
        canvas.value.style.cursor = 'pointer'
        return
      }
      const m = o?.m || pick(ev.clientX, ev.clientY)
      const mesh = m && isMunicipio(m.id) ? m.mesh : null
      if (mesh !== hoverMesh) {
        if (hoverMesh && hoverMesh.userData.m !== active) tween(hoverMesh.material.emissive, { r: 0, g: 0, b: 0 }, 0.2)
        if (mesh && m !== active) tween(mesh.material.emissive, { r: 0.12, g: 0.12, b: 0.12 }, 0.2)
        if (mesh) preloadEmblems(m.id) // bandera y escudo listos para cuando haga clic
        hoverMesh = mesh
      }
      hover.value = mesh ? { name: m.name, alt: m.alt, pop: m.pop, x: ev.clientX - rect.left + 14, y: ev.clientY - rect.top + 14 } : null
      canvas.value.style.cursor = mesh ? 'pointer' : 'grab'
    }

    // ---------- Ciclo de vida ----------
    onMounted(async () => {
      try {
        await build()
      } catch (e) {
        console.error('RelieveMap:', e)
        error.value = e.message || 'No se pudo cargar el mapa 3D.'
      } finally {
        loading.value = false
      }
      const cv = canvas.value
      cv.addEventListener('pointerdown', onPointerDown)
      cv.addEventListener('pointermove', onPointerMove)
      cv.addEventListener('pointerup', onPointerUp)
      cv.addEventListener('pointercancel', onPointerUp)
      cv.addEventListener('pointerleave', () => { if (!pointers.size) hover.value = null })
      cv.addEventListener('wheel', onWheel, { passive: false })
      cv.addEventListener('contextmenu', ev => ev.preventDefault())
      window.addEventListener('themeChanged', onThemeChanged)
      window.addEventListener('highlightRoute', onListRoute)
      resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(container.value)
    })

    const onThemeChanged = () => { applyColors(0.3); fx?.setTheme(isDark()); if (props.weatherStations.length) drawStations() }

    // ---------- El tiempo en los pueblos ----------
    // Los mismos datos que el 2D (una petición con caché). Capa encendida: todos los pueblos; apagada: solo el
    // seleccionado
    async function syncWeather() {
      if (!fx) return
      const want = props.weatherLayer || Boolean(props.selectedId)
      if (want) {
        try { fx.setData(await loadWeatherNow()) } catch { /* sin datos: sin efectos (el 2D ya avisa) */ }
      }
      if (!fx) return
      fx.setEnabled(props.weatherLayer)
      fx.setSelected(props.selectedId)
      requestRender()
    }

    // Ruta abierta en la lista del panel: se resalta y, al abrirla, la cámara va a ella
    const onListRoute = (event) => {
      if (!overlays) return
      const ruta = event.detail?.ruta || null
      overlays.highlightRoute(ruta)
      const b = ruta && event.detail?.focus && props.active ? overlays.routeBounds(ruta) : null
      if (b) tween(cam, { tx: b.x, ty: b.y * 0.4, tz: b.z, r: Math.max(480, Math.min(1000, b.size * 3.4)) }, 1.2)
    }

    onBeforeUnmount(() => {
      window.removeEventListener('themeChanged', onThemeChanged)
      window.removeEventListener('highlightRoute', onListRoute)
      cancelAnimationFrame(raf)
      overlays?.destroy()
      fx?.dispose()
      fx = null
      resizeObserver?.disconnect()
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        mesh.material.dispose()
        mesh.children.forEach(c => c.geometry?.dispose())
      }
      renderer?.dispose()
    })

    watch(() => props.selectedId, (id) => {
      if (!renderer) return
      if (id && byId[id]) {
        if (active !== byId[id]) flyTo(id)
      } else {
        highlight(null)
      }
    })
    watch(() => props.highlights, () => { applyColors(); overlays?.setPins(props.highlights, props.pinIcon) })
    watch(() => props.pinIcon, () => overlays?.setPins(props.highlights, props.pinIcon))
    watch(routes, (list) => overlays?.setRoutes(list))
    watch(() => props.weatherStations, drawStations)
    watch(() => [props.weatherLayer, props.selectedId], syncWeather)
    // Al pasar al 3D con una ruta cultural abierta, la cámara va a ella (tras dibujarla)
    const focusCultural = () => {
      if (!props.culturalRoute || !props.active) return
      setTimeout(() => onListRoute({ detail: { ruta: `cultural-${props.culturalRoute.id}-0`, focus: true } }), 50)
    }
    watch(() => props.active, (on) => { if (on) { resize(); requestRender(); focusCultural() } })
    watch(() => props.culturalRoute, focusCultural)

    // Botones [+] [−] [⟲] de la interfaz
    const zoomIn = () => renderer && tween(cam, { r: Math.max(180, cam.r / 1.4) }, 0.4)
    const zoomOut = () => renderer && tween(cam, { r: Math.min(2600, cam.r * 1.4) }, 0.4)
    const resetView = () => { if (renderer) { fitOverview(); tween(cam, { ...overview }, 1.2) } }

    return { container, canvas, loading, error, hover, formatNumber, zoomIn, zoomOut, resetView }
  }
}
</script>

<style scoped>
.relieve-container {
  position: relative;
  width: calc(100% - 690px); /* igual que el mapa 2D: 320 px de filtros + 370 px de ficha */
  height: 100vh;
  margin-left: 320px;
  margin-right: 370px;
  overflow: hidden;
  background:
    radial-gradient(ellipse at 50% 40%, rgba(255, 240, 216, 0.35), transparent 65%),
    var(--bg-primary);
  touch-action: none;
}

.relieve-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
}

.relieve-canvas:active {
  cursor: grabbing;
}

.relieve-hover {
  position: absolute;
  pointer-events: none;
  background: var(--bg-primary);
  color: var(--text-primary);
  border: 1px solid var(--border-secondary);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 0.8rem;
  display: flex;
  flex-direction: column;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.15);
  white-space: nowrap;
}

.relieve-hover span {
  color: var(--text-muted);
  font-size: 0.72rem;
}

.relieve-legend {
  position: absolute;
  left: 16px;
  bottom: 24px;
  max-width: 290px;
  font-size: 0.7rem;
  color: var(--text-secondary);
  background: color-mix(in srgb, var(--bg-primary) 85%, transparent);
  padding: 6px 8px;
  border-radius: 8px;
}


.relieve-help {
  display: block;
  margin-top: 3px;
  color: var(--text-muted);
}

.relieve-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  font-size: 0.95rem;
  pointer-events: none;
}

@media (max-width: 768px) {
  .relieve-container {
    width: 100% !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
  }

  .relieve-legend {
    bottom: 16px;
    max-width: 180px;
  }

  .relieve-help {
    display: none; /* en móvil los gestos son los de siempre */
  }
}
</style>
