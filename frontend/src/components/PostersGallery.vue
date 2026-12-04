<template>
  <!-- Galería de próximos carteles de la provincia (botón «🎨 Carteles» de la barra de categorías). Los carteles los
       revisa el administrador antes de publicarlos (/admin/carteles.html); cada uno va ligado a su evento. -->
  <dialog ref="dlg" class="pg" aria-labelledby="pg-title" @close="$emit('close')" @cancel="onCancel">
    <header class="pg-head">
      <button v-if="abierto" type="button" class="pg-back" @click="abierto = null">‹ Todos</button>
      <h2 id="pg-title">🎨 {{ abierto ? abierto.evento.titulo : 'Próximos carteles' }}</h2>
      <button type="button" class="pg-x" aria-label="Cerrar" @click="cerrar">✕</button>
    </header>

    <!-- Un cartel en grande -->
    <div v-if="abierto" class="pg-one">
      <a v-if="abierto.image" :href="abierto.image" target="_blank" rel="noopener" class="pg-big" title="Abrir el cartel a tamaño completo">
        <img :src="abierto.image" :alt="`Cartel: ${abierto.evento.titulo}`" />
      </a>
      <div class="pg-info">
        <p class="pg-when">{{ fechaLarga(abierto.evento) }}</p>
        <p class="pg-where">📍 {{ abierto.municipality_name }}<template v-if="abierto.evento.lugar"> · {{ abierto.evento.lugar }}</template></p>
        <div class="pg-actions">
          <button type="button" class="pg-btn" @click="verPueblo(abierto)">Ver {{ abierto.municipality_name }} en el mapa</button>
          <a class="pg-btn ghost" :href="abierto.source_url" target="_blank" rel="noopener noreferrer">Ver la noticia ↗</a>
        </div>
      </div>
    </div>

    <!-- Todos -->
    <template v-else>
      <p class="pg-sub">Carteles de los próximos eventos de la provincia: fiestas, matanzas, conciertos, ferias…</p>
      <p v-if="!posters.length" class="pg-empty">Ahora mismo no hay carteles de próximos eventos.</p>
      <div v-if="posters.length" class="pg-views" role="group" aria-label="Vista">
        <button type="button" :aria-pressed="vista === 'grid'" @click="setVista('grid')">▦ Carteles</button>
        <button type="button" :aria-pressed="vista === 'cal'" @click="setVista('cal')">📅 Calendario</button>
      </div>

      <!-- Calendario: cada cartel, como una foto sujeta con un clip a su día. Al pasar por encima (o pulsar el clip)
           se despliegan; debajo sale la lista del día elegido, que en el móvil es donde se ven bien. -->
      <div v-if="posters.length && vista === 'cal'" class="pc">
        <div class="pc-nav">
          <button type="button" class="pg-x" :disabled="!puedeAtras" aria-label="Mes anterior" @click="mover(-1)">‹</button>
          <h3 class="pc-mes" aria-live="polite">{{ nombreMes }}</h3>
          <button type="button" class="pg-x" :disabled="!puedeAdelante" aria-label="Mes siguiente" @click="mover(1)">›</button>
        </div>
        <div class="pc-week" aria-hidden="true">
          <span v-for="d in DIAS" :key="d"><span class="largo">{{ d }}</span><span class="corto">{{ d[0] === 'M' && d[1] === 'i' ? 'X' : d[0] }}</span></span>
        </div>
        <ol class="pc-grid">
          <li v-for="c in celdas" :key="c.key" class="pc-day"
              :class="{ vacio: !c.iso, hoy: c.iso === hoy, sel: c.iso === diaSel, pasado: c.iso && c.iso < hoy }">
            <template v-if="c.iso">
              <span class="pc-num">{{ c.d }}</span>
              <div v-if="c.posters.length" class="pc-stack" :class="{ abierto: c.iso === diaSel }"
                   :style="{ '--n': Math.min(c.posters.length, MAXF), '--c': centro(c), '--dy': c.fila >= filas - 2 && filas > 3 ? -1 : 1 }">
                <button type="button" class="pc-clip" :aria-expanded="c.iso === diaSel"
                        :aria-label="`${c.posters.length === 1 ? 'Un cartel' : c.posters.length + ' carteles'} el ${fmt(c.iso, { weekday: 'long', day: 'numeric', month: 'long' })}`"
                        @click="toggleDia(c.iso)">
                  <svg viewBox="0 0 16 40" aria-hidden="true"><path d="M11 13v17a4 4 0 0 1-8 0V8a6 6 0 0 1 12 0v22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
                </button>
                <button v-for="(p, i) in c.posters.slice(0, MAXF)" :key="p._id" type="button" class="pc-photo"
                        :style="{ '--i': i, '--r': `${rot(p)}deg`, zIndex: MAXF - i }"
                        :title="`${p.evento.titulo} · ${p.municipality_name}`" :aria-label="`${p.evento.titulo}, ${p.municipality_name}`"
                        @click="abierto = p">
                  <img v-if="p.thumb" :src="p.thumb" alt="" loading="lazy" />
                  <span v-else class="pc-nothumb" aria-hidden="true">🎨</span>
                  <span class="pc-cap" aria-hidden="true">{{ p.evento.titulo }}</span>
                </button>
                <!-- Más de MAXF: una última tarjeta lleva a la lista del día, donde están todos -->
                <button v-if="c.posters.length > MAXF" type="button" class="pc-photo pc-more"
                        :style="{ '--i': MAXF, '--r': '2deg', zIndex: 0 }"
                        :aria-label="`Ver los ${c.posters.length} carteles del ${fmt(c.iso, { weekday: 'long', day: 'numeric', month: 'long' })}`"
                        @click="toggleDia(c.iso, true)">
                  <span class="pc-more-n">+{{ c.posters.length - MAXF }}</span>
                  <span class="pc-cap">Ver todos</span>
                </button>
                <span v-if="c.posters.length > 1" class="pc-count" aria-hidden="true">{{ c.posters.length }}</span>
              </div>
            </template>
          </li>
        </ol>
        <p v-if="!delMes.length" class="pg-empty">No hay carteles este mes.</p>

        <!-- El día elegido -->
        <section v-if="diaSel && delDia.length" class="pc-dia" aria-labelledby="pc-dia-t">
          <h3 id="pc-dia-t">{{ mayus(fmt(diaSel, { weekday: 'long', day: 'numeric', month: 'long' })) }}</h3>
          <ul class="pc-dia-list">
            <li v-for="(p, i) in delDia" :key="p._id" :style="{ '--r': `${rot(p)}deg`, '--i': i }">
              <button type="button" class="pc-photo grande" @click="abierto = p">
                <img v-if="p.thumb" :src="p.thumb" alt="" loading="lazy" />
                <span v-else class="pc-nothumb" aria-hidden="true">🎨</span>
                <span class="pc-cap">{{ p.evento.titulo }}</span>
              </button>
              <span class="pg-town">📍 {{ p.municipality_name }} · {{ fechaCorta(p.evento) }}</span>
            </li>
          </ul>
        </section>
      </div>

      <div v-else-if="posters.length" class="pg-wrap">
      <ul class="pg-grid">
        <li v-for="p in posters" :key="p._id">
          <button type="button" class="pg-card" @click="abierto = p">
            <span class="pg-thumb">
              <img v-if="p.thumb" :src="p.thumb" :alt="`Cartel: ${p.evento.titulo}`" loading="lazy" />
              <span v-else class="pg-nothumb" aria-hidden="true">🎨</span>
              <span class="pg-date" :class="{ hoy: esHoy(p.evento) }">{{ fechaCorta(p.evento) }}</span>
            </span>
            <span class="pg-title">{{ p.evento.titulo }}</span>
            <span class="pg-town">{{ p.municipality_name }}</span>
          </button>
        </li>
      </ul>
      <AdSlot hueco="carteles" />
      </div>
    </template>
  </dialog>
</template>

<script>
import { ref, computed, nextTick, onMounted } from 'vue'
import AdSlot from './AdSlot.vue'

const hoyISO = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
const dia = (iso) => new Date(`${iso}T12:00:00`)
const fmt = (iso, opts) => dia(iso).toLocaleDateString('es-ES', opts)

export default {
  name: 'PostersGallery',
  components: { AdSlot },
  props: {
    posters: { type: Array, default: () => [] } // GET /api/posters/proximos
  },
  emits: ['close', 'selectTown'],
  setup(props, { emit }) {
    const dlg = ref(null)
    const abierto = ref(null)

    const esHoy = (e) => e.fecha_inicio <= hoyISO() && (e.fecha_fin || e.fecha_inicio) >= hoyISO()
    const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1)
    function fechaCorta(e) {
      const hoy = hoyISO()
      const manana = new Date(dia(hoy).getTime() + 86400000).toLocaleDateString('sv-SE')
      if (esHoy(e)) return e.fecha_fin && e.fecha_fin !== hoy ? `Hasta el ${fmt(e.fecha_fin, { day: 'numeric', month: 'short' })}` : 'Hoy'
      if (e.fecha_inicio === manana) return 'Mañana'
      const ini = fmt(e.fecha_inicio, { weekday: 'short', day: 'numeric', month: 'short' })
      return mayus(e.fecha_fin ? `${ini} – ${fmt(e.fecha_fin, { day: 'numeric', month: 'short' })}` : ini)
    }
    function fechaLarga(e) {
      const ini = fmt(e.fecha_inicio, { weekday: 'long', day: 'numeric', month: 'long' })
      return e.fecha_fin ? `Del ${ini} al ${fmt(e.fecha_fin, { weekday: 'long', day: 'numeric', month: 'long' })}` : ini.charAt(0).toUpperCase() + ini.slice(1)
    }

    // ── Vista (cuadrícula o calendario), recordada en este navegador ──
    const vista = ref('grid')
    try { if (localStorage.getItem('carteles-vista') === 'cal') vista.value = 'cal' } catch { /* sin almacenamiento */ }
    function setVista(v) {
      vista.value = v
      try { localStorage.setItem('carteles-vista', v) } catch { /* sin almacenamiento */ }
    }

    // ── Calendario ──
    const hoy = hoyISO()
    const MAXF = 4 // fotos que se despliegan en una celda; el resto, en la lista del día
    const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
    const pad = (n) => String(n).padStart(2, '0')
    const isoDe = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`
    const mes = ref({ y: Number(hoy.slice(0, 4)), m: Number(hoy.slice(5, 7)) - 1 })
    const diaSel = ref(null)

    // Último mes con carteles: hasta ahí se puede avanzar (y no antes del mes actual)
    const ultimoMes = computed(() => {
      const max = props.posters.reduce((a, p) => (p.evento.fecha_inicio > a ? p.evento.fecha_inicio : a), hoy)
      return { y: Number(max.slice(0, 4)), m: Number(max.slice(5, 7)) - 1 }
    })
    const n = (x) => x.y * 12 + x.m
    const puedeAtras = computed(() => n(mes.value) > n({ y: Number(hoy.slice(0, 4)), m: Number(hoy.slice(5, 7)) - 1 }))
    const puedeAdelante = computed(() => n(mes.value) < n(ultimoMes.value))
    function mover(d) {
      const t = n(mes.value) + d
      mes.value = { y: Math.floor(t / 12), m: t % 12 }
      diaSel.value = null
    }
    const nombreMes = computed(() => mayus(new Date(mes.value.y, mes.value.m, 15).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })))

    // Cada cartel va al día en que empieza su evento; si ya ha empezado, a hoy (o al día 1 si es de otro mes)
    const porDia = computed(() => {
      const { y, m } = mes.value
      const ini = isoDe(y, m, 1)
      const fin = isoDe(y, m, new Date(y, m + 1, 0).getDate())
      const mapa = {}
      for (const p of props.posters) {
        const e = p.evento
        const dia = [e.fecha_inicio, ini, hoy].sort().at(-1)
        if (dia > fin || dia > (e.fecha_fin || e.fecha_inicio)) continue
        ;(mapa[dia] ||= []).push(p)
      }
      return mapa
    })
    const delMes = computed(() => Object.values(porDia.value).flat())
    const celdas = computed(() => {
      const { y, m } = mes.value
      const huecos = (new Date(y, m, 1).getDay() + 6) % 7 // lunes primero
      const total = new Date(y, m + 1, 0).getDate()
      const out = []
      for (let i = 0; i < huecos; i++) out.push({ key: `h${i}` })
      for (let d = 1; d <= total; d++) {
        const iso = isoDe(y, m, d)
        const idx = out.length
        out.push({ key: iso, iso, d, col: idx % 7, fila: Math.floor(idx / 7), posters: porDia.value[iso] || [] })
      }
      return out
    })
    const filas = computed(() => Math.ceil(celdas.value.length / 7))
    const delDia = computed(() => (diaSel.value && porDia.value[diaSel.value]) || [])
    // Hacia dónde se abre el abanico: desde la izquierda en las primeras columnas, hacia la izquierda en las últimas
    const centro = (c) => {
      const k = Math.min(c.posters.length, MAXF + 1) - 1 // con más de MAXF, la tarjeta «+N» también va en el abanico
      return c.col <= 1 ? 0 : c.col >= 5 ? k : k / 2
    }
    // Una inclinación pequeña y fija para cada cartel
    const rot = (p) => ([...String(p._id)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 7) - 3
    // La lista del día queda debajo del calendario, a menudo fuera de la vista: se baja hasta ella
    // (en el móvil siempre; en el ordenador, al pulsar «+N», que es cuando hace falta ver el resto)
    async function toggleDia(iso, abrir = false) {
      diaSel.value = abrir || diaSel.value !== iso ? iso : null
      if (!diaSel.value || !(abrir || window.matchMedia('(max-width: 640px)').matches)) return
      await nextTick()
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      dlg.value?.querySelector('.pc-dia')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    }

    const cerrar = () => dlg.value?.close()
    // Esc: si hay un cartel abierto, vuelve a la lista; si hay un día elegido, lo suelta; si no, cierra
    function onCancel(ev) {
      if (abierto.value) { ev.preventDefault(); abierto.value = null }
      else if (vista.value === 'cal' && diaSel.value) { ev.preventDefault(); diaSel.value = null }
    }
    function verPueblo(p) {
      emit('selectTown', { id: p.cod_ine, name: p.municipality_name })
      cerrar()
    }

    onMounted(() => dlg.value?.showModal())
    return {
      dlg, abierto, esHoy, fechaCorta, fechaLarga, cerrar, onCancel, verPueblo, mayus, fmt,
      vista, setVista, hoy, MAXF, DIAS, nombreMes, puedeAtras, puedeAdelante, mover,
      celdas, filas, delMes, delDia, diaSel, toggleDia, centro, rot
    }
  }
}
</script>

<style scoped>
.pg {
  margin: auto; /* la hoja global pone margin: 0 a todo y el diálogo dejaría de estar centrado */
  width: min(960px, calc(100vw - 24px));
  max-height: min(88dvh, 900px);
  padding: 0;
  border: 1px solid var(--border-primary);
  border-radius: 18px;
  background: var(--bg-primary);
  color: var(--text-primary);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
  overflow: auto;
  overscroll-behavior: contain;
}
.pg::backdrop { background: rgba(0, 0, 0, 0.55); }
.pg-head {
  position: sticky; top: 0; z-index: 50; /* por encima de los montones del calendario (1, y 20 al desplegarse) */
  display: flex; align-items: center; gap: 10px;
  padding: 14px 16px;
  background: var(--bg-primary);
  border-bottom: 1px solid var(--border-primary);
}
.pg-head h2 { flex: 1; margin: 0; font-size: 18px; line-height: 1.25; overflow-wrap: anywhere; }
.pg-x, .pg-back {
  flex: none; min-height: 40px; padding: 6px 12px; border: 1px solid var(--border-primary); border-radius: 999px;
  background: var(--bg-secondary); color: var(--text-primary); font: inherit; font-size: 15px; cursor: pointer;
}
.pg-x { width: 40px; padding: 0; }
.pg-sub { margin: 12px 16px 0; font-size: 14px; color: var(--text-secondary); }
.pg-empty { margin: 24px 16px; font-size: 15px; }
/* (la hoja global quita el relleno lateral a todas las listas: el margen va en el contenedor) */
.pg-wrap { padding: 14px 16px 18px; }
.pg-grid {
  list-style: none; margin: 0; padding: 0;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px;
}
.pg-card {
  display: flex; flex-direction: column; gap: 6px; width: 100%; padding: 0; border: 0; background: none;
  color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.pg-thumb {
  position: relative; display: block; aspect-ratio: 1 / 1.41; border-radius: 12px; overflow: hidden;
  background: var(--bg-secondary); border: 1px solid var(--border-primary);
}
.pg-thumb img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; transition: transform 0.2s ease; }
.pg-card:hover .pg-thumb img, .pg-card:focus-visible .pg-thumb img { transform: scale(1.03); }
.pg-card:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 3px; border-radius: 12px; }
.pg-nothumb { display: grid; place-items: center; height: 100%; font-size: 40px; }
.pg-date {
  position: absolute; left: 8px; bottom: 8px; padding: 4px 8px; border-radius: 999px;
  background: rgba(0, 0, 0, 0.72); color: #fff; font-size: 12px; font-weight: 700;
}
.pg-date.hoy { background: var(--primary-color); }
.pg-title { font-size: 14px; font-weight: 700; line-height: 1.25; }
.pg-town { font-size: 13px; color: var(--text-secondary); }

.pg-one { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 18px; padding: 16px; align-items: start; }
.pg-big { display: block; border-radius: 12px; overflow: hidden; background: var(--bg-secondary); }
.pg-big img { display: block; width: 100%; height: auto; max-height: 72dvh; object-fit: contain; }
.pg-info { display: flex; flex-direction: column; gap: 10px; }
.pg-when { margin: 0; font-size: 17px; font-weight: 700; }
.pg-where { margin: 0; font-size: 15px; color: var(--text-secondary); }
.pg-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; }
.pg-btn {
  display: flex; align-items: center; justify-content: center; min-height: 46px; padding: 10px 16px; border: 0; border-radius: 999px;
  background: var(--primary-color); color: #fff; font: inherit; font-size: 15px; font-weight: 700; text-decoration: none; cursor: pointer;
}
.pg-btn.ghost { background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border-primary); }

/* ── Selector de vista ── */
.pg-views {
  display: inline-flex; margin: 12px 16px 0; padding: 3px; gap: 2px;
  border: 1px solid var(--border-primary); border-radius: 999px; background: var(--bg-secondary);
}
.pg-views button {
  min-height: 36px; padding: 4px 14px; border: 0; border-radius: 999px; background: none;
  color: var(--text-secondary); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer;
}
.pg-views button[aria-pressed="true"] { background: var(--primary-color); color: #fff; }
.pg-views button:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; }

/* ── Calendario ── */
.pc { padding: 10px 16px 18px; --paper: #fdfcf8; }
.pc-nav { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.pc-nav .pg-x { font-size: 20px; }
.pc-nav .pg-x:disabled { opacity: 0.35; cursor: default; }
.pc-mes { flex: 1; margin: 0; text-align: center; font-size: 20px; font-weight: 800; letter-spacing: -0.01em; }
.pc-week, .pc-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.pc-week { margin-bottom: 6px; }
.pc-week > span {
  padding: 5px 0; border-radius: 8px; background: var(--bg-secondary);
  text-align: center; font-size: 13px; font-weight: 700; color: var(--text-secondary);
}
.pc-week .corto { display: none; }
.pc-grid { list-style: none; margin: 0; padding: 0; }
.pc-day {
  position: relative; min-height: 118px; padding: 6px 8px;
  border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary);
}
.pc-day.vacio { border-style: dashed; opacity: 0.4; }
.pc-day.pasado .pc-num { opacity: 0.45; }
.pc-day.hoy { background: color-mix(in srgb, var(--primary-color) 14%, var(--bg-primary)); border-color: color-mix(in srgb, var(--primary-color) 45%, transparent); }
.pc-day.sel { box-shadow: 0 0 0 2px var(--primary-color); }
.pc-num { font-size: 18px; font-weight: 800; line-height: 1; }

/* El montón de fotos con su clip */
.pc-stack {
  --w: 58px;
  position: absolute; z-index: 1; /* cada montón, su propio apilamiento: el desplegado tapa a los vecinos */
  right: 10px; top: 14px; width: var(--w); height: calc(var(--w) * 1.4);
}
.pc-stack:hover, .pc-stack:focus-within, .pc-stack.abierto { z-index: 20; }
.pc-photo {
  position: absolute; left: 0; top: 0; width: var(--w); padding: 3px 3px 0; border: 0; border-radius: 3px;
  background: var(--paper); color: #222; font: inherit; cursor: pointer; text-align: left;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.12);
  transform: translate(calc(var(--i) * 3px), calc(var(--i) * -2px)) rotate(var(--r));
  transition: transform 280ms cubic-bezier(0.2, 0.8, 0.3, 1.1), box-shadow 280ms ease;
}
.pc-photo img, .pc-nothumb {
  display: block; width: 100%; aspect-ratio: 1 / 1.2; object-fit: cover; object-position: top; border-radius: 1px; background: #eee;
}
.pc-nothumb { display: grid; place-items: center; font-size: 20px; }
.pc-cap {
  display: block; padding: 2px 1px 3px; font-size: 9.5px; font-weight: 600; line-height: 1.2;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.pc-more-n {
  display: grid; place-items: center; width: 100%; aspect-ratio: 1 / 1.2; border-radius: 1px;
  background: var(--primary-color); color: #fff; font-size: 17px; font-weight: 800;
}
.pc-photo:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; }
.pc-clip {
  position: absolute; z-index: 30; left: 50%; top: -14px; width: 22px; height: 34px; margin-left: -11px; padding: 0;
  border: 0; background: none; color: var(--primary-color); cursor: pointer;
  transform-origin: 50% 85%; transition: transform 260ms cubic-bezier(0.2, 0.8, 0.3, 1.2);
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.3));
}
.pc-clip svg { width: 100%; height: 100%; }
.pc-clip:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; border-radius: 6px; }
.pc-count {
  position: absolute; z-index: 31; right: -8px; bottom: -14px; min-width: 20px; height: 20px; padding: 0 5px;
  border-radius: 999px; background: var(--text-primary); color: var(--bg-primary);
  font-size: 11px; font-weight: 800; line-height: 20px; text-align: center; pointer-events: none;
  transition: opacity 200ms ease;
}

/* Al pasar por encima o pulsar el clip: el clip se levanta y las fotos se abren en abanico */
@media (hover: hover) {
  .pc-stack:hover .pc-clip { transform: translateY(-8px) rotate(-24deg); }
  .pc-stack:hover .pc-photo {
    transform: translate(calc((var(--i) - var(--c)) * 72%), calc(var(--dy) * (12px + var(--i) * 4px)))
      rotate(calc((var(--i) - var(--c)) * 5deg)) scale(1.18);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
  }
  .pc-stack:hover .pc-photo:hover { transform: translate(calc((var(--i) - var(--c)) * 72%), calc(var(--dy) * (6px + var(--i) * 4px))) scale(1.3); z-index: 10 !important; box-shadow: 0 12px 26px rgba(0, 0, 0, 0.32); }
  .pc-stack:hover .pc-count { opacity: 0; }
}
.pc-stack.abierto .pc-clip, .pc-stack:focus-within .pc-clip { transform: translateY(-8px) rotate(-24deg); }
.pc-stack.abierto .pc-photo, .pc-stack:focus-within .pc-photo {
  transform: translate(calc((var(--i) - var(--c)) * 72%), calc(var(--dy) * (12px + var(--i) * 4px)))
    rotate(calc((var(--i) - var(--c)) * 5deg)) scale(1.18);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
}
.pc-stack.abierto .pc-count, .pc-stack:focus-within .pc-count { opacity: 0; }

/* La lista del día elegido */
.pc-dia { scroll-margin-top: 84px; margin-top: 16px; padding: 14px; border: 1px solid var(--border-primary); border-radius: 14px; background: var(--bg-secondary); }
.pc-dia h3 { margin: 0 0 12px; font-size: 16px; }
.pc-dia-list {
  list-style: none; margin: 0; padding: 4px 2px 2px;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 18px 14px;
}
.pc-dia-list li { display: flex; flex-direction: column; gap: 8px; animation: pc-in 300ms cubic-bezier(0.2, 0.8, 0.3, 1.1) backwards; animation-delay: calc(var(--i) * 50ms); }
.pc-photo.grande {
  position: static; width: 100%; padding: 6px 6px 0; transform: rotate(var(--r));
}
.pc-photo.grande:hover { transform: rotate(0) translateY(-3px); box-shadow: 0 10px 22px rgba(0, 0, 0, 0.22); }
.pc-photo.grande .pc-cap { padding: 6px 2px 8px; font-size: 13px; white-space: normal; }
@keyframes pc-in { from { opacity: 0; transform: translateY(-14px) rotate(-4deg); } }

@media (max-width: 640px) {
  .pc { padding: 8px 8px 16px; }
  .pc-week, .pc-grid { gap: 3px; }
  .pc-week .largo { display: none; }
  .pc-week .corto { display: inline; }
  .pc-day { min-height: 64px; padding: 4px; border-radius: 8px; }
  .pc-num { font-size: 13px; }
  /* En el móvil no hay abanico: se pulsa y sale la lista del día debajo */
  .pc-stack { --w: 30px; right: 4px; top: 20px; }
  .pc-photo { padding: 2px; }
  .pc-cap { display: none; }
  .pc-clip { width: 14px; height: 22px; margin-left: -7px; top: -10px; }
  .pc-clip::after { content: ''; position: absolute; inset: -4px -18px -40px; } /* se pulsa en todo el montón */
  .pc-photo { pointer-events: none; }
  .pc-count { right: -6px; bottom: -8px; min-width: 16px; height: 16px; font-size: 10px; line-height: 16px; }
  .pc-stack.abierto .pc-photo, .pc-stack:focus-within .pc-photo { transform: translate(calc(var(--i) * 3px), calc(var(--i) * -2px)) rotate(var(--r)); box-shadow: 0 1px 2px rgba(0,0,0,.18); }
  .pc-stack.abierto .pc-count, .pc-stack:focus-within .pc-count { opacity: 1; }
  .pc-dia-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (prefers-reduced-motion: reduce) {
  .pc-photo, .pc-clip, .pc-count { transition: none; }
  .pc-dia-list li { animation: none; }
}

@media (max-width: 640px) {
  .pg { width: 100vw; max-width: 100vw; max-height: 100dvh; height: 100dvh; border-radius: 0; margin: 0; }
  .pg-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .pg-one { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) { .pg-thumb img { transition: none; } }
</style>
