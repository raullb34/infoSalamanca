<template>
  <!-- Memoria del pueblo: fotos libres (Wikimedia Commons; Europeana si hay clave), las antiguas primero.
       Se piden cuando la sección va a verse. Al pulsar una, se ve en grande con su autor y licencia. -->
  <section ref="root" class="tm" :aria-labelledby="`tm-t-${ine}`">
    <h3 :id="`tm-t-${ine}`" class="tm-title">
      <span aria-hidden="true">📷</span> {{ antiguas ? `Memoria de ${nombre}` : `Fotos de ${nombre}` }}
      <span v-if="fotos.length" class="tm-count">{{ fotos.length }}</span>
    </h3>

    <p v-if="estado === 'cargando'" class="tm-note">Buscando fotos…</p>
    <p v-else-if="estado === 'error'" class="tm-note">Ahora no se pueden cargar las fotos. <button type="button" class="tm-link" @click="cargar">Reintentar</button></p>
    <p v-else-if="estado === 'listo' && !fotos.length" class="tm-note">Aún no hay fotos libres de {{ nombre }}.</p>

    <ul v-if="fotos.length" class="tm-strip">
      <li v-for="(f, i) in fotos" :key="f.src">
        <button type="button" class="tm-card" :aria-label="`${f.titulo}${f.anio ? ', ' + f.anio : ''}. Ver en grande`" @click="abrir(i)">
          <img :src="f.mini || f.src" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="quitar(f)" />
          <span v-if="f.anio" class="tm-year" :class="{ old: f.antigua }">{{ f.anio }}</span>
        </button>
      </li>
    </ul>

    <ContributeButton
      v-if="estado === 'listo'"
      block
      icon="📷"
      tipo="pueblo"
      :label="`¿Tienes fotos antiguas de ${nombre}?`"
      :title="`Fotos antiguas de ${nombre}`"
      lead="Fotos de familia, de fiestas, de la escuela, de cómo era el pueblo… Pon un enlace a la foto (Google Fotos, Drive, Facebook…) y cuéntanos qué se ve y de qué año es. La revisamos antes de publicar nada."
      text-label="Qué se ve en la foto y de qué año es"
      placeholder="La plaza en las fiestas de 1962. Salen mis abuelos…"
      link-label="Enlace a la foto"
      :town-ine="ine"
      :town-name="nombre"
    />

    <!-- En grande -->
    <dialog ref="dlg" class="tm-dlg" :aria-label="actual ? actual.titulo : 'Foto'" @close="idx = null" @click.self="cerrar">
      <template v-if="actual">
        <figure class="tm-fig">
          <img :src="actual.src" :alt="actual.titulo" referrerpolicy="no-referrer" />
          <figcaption>
            <strong>{{ actual.titulo }}</strong>
            <span class="tm-meta">
              <template v-if="actual.anio">{{ actual.anio }} · </template>{{ actual.autor }} · {{ actual.licencia }} ·
              <a :href="actual.enlace" target="_blank" rel="noopener">{{ actual.fuente }}</a>
            </span>
          </figcaption>
        </figure>
        <div class="tm-nav">
          <button type="button" class="tm-btn" aria-label="Foto anterior" :disabled="idx === 0" @click="mover(-1)">‹</button>
          <span class="tm-pos">{{ idx + 1 }} / {{ fotos.length }}</span>
          <button type="button" class="tm-btn" aria-label="Foto siguiente" :disabled="idx === fotos.length - 1" @click="mover(1)">›</button>
          <button type="button" class="tm-btn tm-x" aria-label="Cerrar" @click="cerrar">✕</button>
        </div>
      </template>
    </dialog>
  </section>
</template>

<script>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import api from '../services/apiService'
import ContributeButton from './ContributeButton.vue'

export default {
  name: 'TownMemory',
  components: { ContributeButton },
  props: {
    ine: { type: String, required: true },
    nombre: { type: String, required: true }
  },
  setup(props) {
    const root = ref(null)
    const dlg = ref(null)
    const fotos = ref([])
    const estado = ref('espera') // espera · cargando · listo · error
    const idx = ref(null)
    let io = null

    const antiguas = computed(() => fotos.value.some(f => f.antigua))
    const actual = computed(() => (idx.value === null ? null : fotos.value[idx.value]))

    async function cargar() {
      estado.value = 'cargando'
      try {
        const { data } = await api.get('/fotos/memoria', { params: { ine: props.ine, nombre: props.nombre } })
        fotos.value = data.fotos || []
        estado.value = 'listo'
      } catch {
        estado.value = 'error'
      }
    }
    // Una foto que no carga, fuera
    const quitar = (f) => { fotos.value = fotos.value.filter(x => x !== f) }

    async function abrir(i) {
      idx.value = i
      await nextTick()
      dlg.value?.showModal()
    }
    const cerrar = () => dlg.value?.close()
    function mover(d) {
      const n = idx.value + d
      if (n >= 0 && n < fotos.value.length) idx.value = n
    }
    function onKey(ev) {
      if (idx.value === null) return
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); mover(-1) }
      if (ev.key === 'ArrowRight') { ev.preventDefault(); mover(1) }
    }

    function observar() {
      io?.disconnect()
      if (!('IntersectionObserver' in window)) return cargar()
      io = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting)) { io.disconnect(); io = null; cargar() }
      }, { rootMargin: '300px' })
      if (root.value) io.observe(root.value)
    }

    onMounted(() => { observar(); document.addEventListener('keydown', onKey) })
    onBeforeUnmount(() => { io?.disconnect(); document.removeEventListener('keydown', onKey) })
    // Otro pueblo en la misma ficha: se empieza de cero
    watch(() => props.ine, () => { fotos.value = []; estado.value = 'espera'; observar() })

    return { root, dlg, fotos, estado, idx, antiguas, actual, cargar, quitar, abrir, cerrar, mover }
  }
}
</script>

<style scoped>
.tm { margin: 14px 0; }
.tm-title { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 16px; }
.tm-count {
  padding: 1px 8px; border-radius: 999px; background: var(--bg-secondary); color: var(--text-secondary);
  font-size: 12px; font-weight: 700;
}
.tm-note { margin: 4px 0 8px; font-size: 14px; color: var(--text-secondary); }
.tm-link { padding: 0; border: 0; background: none; color: var(--primary-color); font: inherit; text-decoration: underline; cursor: pointer; }

/* La tira: se desliza en horizontal y encaja foto a foto */
.tm-strip {
  list-style: none; margin: 0 0 8px; padding: 2px 2px 8px;
  display: grid; grid-auto-flow: column; grid-auto-columns: 132px; gap: 8px;
  overflow-x: auto; overscroll-behavior-x: contain; scroll-snap-type: x mandatory; scrollbar-width: thin;
}
.tm-strip li { scroll-snap-align: start; }
.tm-card {
  position: relative; display: block; width: 100%; aspect-ratio: 4 / 3; padding: 0; overflow: hidden;
  border: 1px solid var(--border-primary); border-radius: 10px; background: var(--bg-secondary); cursor: zoom-in;
}
.tm-card img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 200ms ease; }
.tm-card:hover img { transform: scale(1.05); }
.tm-card:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; }
.tm-year {
  position: absolute; left: 6px; bottom: 6px; padding: 2px 7px; border-radius: 999px;
  background: rgba(0, 0, 0, 0.7); color: #fff; font-size: 11px; font-weight: 800;
}
.tm-year.old { background: #8d6e63; }

/* En grande */
.tm-dlg {
  margin: auto; width: min(1000px, calc(100vw - 24px)); max-height: 92dvh; padding: 0;
  border: 0; border-radius: 14px; background: #111; color: #eee; overflow: hidden;
}
.tm-dlg::backdrop { background: rgba(0, 0, 0, 0.8); }
.tm-fig { margin: 0; display: flex; flex-direction: column; }
.tm-fig img { display: block; width: 100%; max-height: calc(92dvh - 150px); object-fit: contain; background: #000; }
.tm-fig figcaption { display: flex; flex-direction: column; gap: 4px; padding: 12px 16px 0; font-size: 14px; }
.tm-meta { font-size: 12px; color: #bbb; }
.tm-meta a { color: #9ccc65; }
.tm-nav { display: flex; align-items: center; gap: 8px; padding: 10px 16px 14px; }
.tm-pos { flex: 1; text-align: center; font-size: 13px; color: #bbb; font-variant-numeric: tabular-nums; }
.tm-btn {
  width: 44px; height: 44px; border: 1px solid #444; border-radius: 999px; background: #222; color: #eee;
  font: inherit; font-size: 20px; cursor: pointer;
}
.tm-btn:disabled { opacity: 0.35; cursor: default; }
.tm-btn:focus-visible { outline: 3px solid #9ccc65; outline-offset: 2px; }
.tm-x { font-size: 15px; }
@media (prefers-reduced-motion: reduce) { .tm-card img { transition: none; } }
</style>
