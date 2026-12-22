<template>
  <section v-if="visible && html" class="portada" aria-label="Los pueblos de Salamanca">
    <!-- Lo que asoma bajo el mapa: sobre el mapa la rueda y el dedo hacen zoom, así que hace falta dónde pulsar -->
    <button type="button" class="portada-asoma" @click="bajar">
      <span>Fiestas, comarcas y rutas de los pueblos</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <!-- HTML del propio servidor (textoPortada, con todo escapado) -->
    <div ref="texto" class="portada-texto" v-html="html"></div>
    <p class="portada-pie">
      <button type="button" @click="subir">Volver al mapa</button>
      <a href="/pueblos">Pueblos por comarcas</a>
      <a href="/fiestas">Fiestas mes a mes</a>
      <a href="/quienes-somos">Quiénes somos</a>
      <a href="/privacidad.html">Privacidad y contacto</a>
    </p>
  </section>
</template>

<script>
// El texto de la portada, debajo del mapa. Lo escribe el servidor (backend/src/routes/pagina.js, textoPortada) y main.js
// lo guarda al arrancar; si no venía en la página, se pide. Solo sale con el mapa «en reposo»: con un pueblo, un filtro
// o un recorrido abiertos, el mapa ocupa toda la pantalla (App.vue, conPortada).
// Mientras se lee, las chips y los botones del mapa se esconden (#app.leyendo, en styles/layout.css).
import { ref, inject, watch, onMounted, onUnmounted } from 'vue'
import { apiService } from '../services/apiService'

export default {
  name: 'PortadaTexto',
  props: { visible: { type: Boolean, default: false } },
  emits: ['listo', 'leyendo'],
  setup(props, { emit }) {
    const html = ref(inject('textoPortada', ''))
    const texto = ref(null)
    let pedido = false
    watch(() => props.visible, async (v) => {
      if (v && !html.value && !pedido) {
        pedido = true
        html.value = await apiService.getPortadaTexto()
      }
    }, { immediate: true })
    watch(html, (h) => emit('listo', Boolean(h)), { immediate: true })

    // global.css ya pone scroll-behavior: smooth; con movimiento reducido, de golpe
    const behavior = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth')
    const bajar = () => texto.value?.scrollIntoView({ behavior: behavior(), block: 'start' })
    const subir = () => window.scrollTo({ top: 0, behavior: behavior() })

    let leyendo = false
    const alMover = () => {
      const ahora = window.scrollY > 60
      if (ahora !== leyendo) emit('leyendo', (leyendo = ahora))
    }
    onMounted(() => window.addEventListener('scroll', alMover, { passive: true }))
    onUnmounted(() => window.removeEventListener('scroll', alMover))
    return { html, texto, bajar, subir }
  }
}
</script>

<style scoped>
.portada {
  position: relative;
  background: var(--bg-primary);
  color: var(--text-primary);
  transition: margin 0.35s ease;
}
.portada-asoma {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: var(--asoma-h);
  padding: 0 16px;
  border: 0;
  border-top: 1px solid var(--border-secondary);
  background: var(--bg-primary);
  color: var(--text-primary);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.portada-asoma:hover { color: var(--primary-color); }
.portada-asoma:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -3px; }
/* (global.css tiene una regla "svg" para el mapa) */
.portada-asoma svg {
  flex: none;
  width: 20px;
  height: 20px;
  background: none;
  border-radius: 0;
  box-shadow: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.portada-texto,
.portada-pie {
  max-width: 46rem;
  margin: 0 auto;
  padding: 0 1rem;
  font-size: 1rem;
  line-height: 1.6;
}
.portada-texto {
  padding-top: 1.5rem;
  scroll-margin-top: var(--topbar-h);
}
.portada-texto :deep(h1) { font-size: clamp(1.6rem, 1.3rem + 1.5vw, 2.2rem); font-weight: 700; line-height: 1.2; margin: 0 0 0.75rem; text-wrap: balance; }
.portada-texto :deep(h2) { font-size: 1.3rem; font-weight: 700; line-height: 1.25; margin: 2.25rem 0 0.6rem; }
.portada-texto :deep(p) { margin: 0 0 0.8rem; text-wrap: pretty; }
.portada-texto :deep(ul) { margin: 0 0 0.8rem; }
.portada-texto :deep(li) { margin: 0; padding: 0.25rem 0; }
.portada-texto :deep(.columnas) { columns: 14rem; column-gap: 2rem; }
.portada-texto :deep(.columnas li) { break-inside: avoid; }
/* global-overrides.css quita el subrayado a todo; dentro de un texto hace falta para ver qué es un enlace */
.portada-texto :deep(a),
.portada-pie a {
  color: var(--enlace-texto);
  text-decoration: underline !important;
  text-decoration-line: underline !important;
  text-underline-offset: 0.15em;
}
.portada-texto :deep(details) { margin: 2.25rem 0 0; }
.portada-texto :deep(summary) { cursor: pointer; font-weight: 700; padding: 0.4rem 0; }
.portada-pie {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.25rem;
  margin-top: 2rem;
  padding-bottom: 3rem;
  font-size: 0.9rem;
}
.portada-pie button {
  border: 1px solid var(--border-secondary);
  border-radius: 10px;
  background: var(--bg-primary);
  color: var(--text-primary);
  font: inherit;
  font-weight: 600;
  padding: 8px 14px;
  cursor: pointer;
}
.portada-pie button:hover { border-color: var(--primary-color); }
.portada-pie button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
</style>
