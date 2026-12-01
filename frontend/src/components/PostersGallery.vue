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
      <div v-else class="pg-wrap">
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
      </div>
    </template>
  </dialog>
</template>

<script>
import { ref, onMounted } from 'vue'

const hoyISO = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
const dia = (iso) => new Date(`${iso}T12:00:00`)
const fmt = (iso, opts) => dia(iso).toLocaleDateString('es-ES', opts)

export default {
  name: 'PostersGallery',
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

    const cerrar = () => dlg.value?.close()
    // Esc: si hay un cartel abierto, vuelve a la lista; si no, cierra
    function onCancel(ev) {
      if (abierto.value) { ev.preventDefault(); abierto.value = null }
    }
    function verPueblo(p) {
      emit('selectTown', { id: p.cod_ine, name: p.municipality_name })
      cerrar()
    }

    onMounted(() => dlg.value?.showModal())
    return { dlg, abierto, esHoy, fechaCorta, fechaLarga, cerrar, onCancel, verPueblo }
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
  position: sticky; top: 0; z-index: 1;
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

@media (max-width: 640px) {
  .pg { width: 100vw; max-width: 100vw; max-height: 100dvh; height: 100dvh; border-radius: 0; margin: 0; }
  .pg-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .pg-one { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) { .pg-thumb img { transition: none; } }
</style>
