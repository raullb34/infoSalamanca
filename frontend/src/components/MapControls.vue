<template>
  <div class="map-controls" role="group" aria-label="Zoom del mapa">
    <button type="button" title="Acercar" aria-label="Acercar" @click="$emit('zoomIn')">+</button>
    <button type="button" title="Alejar" aria-label="Alejar" @click="$emit('zoomOut')">−</button>
    <button type="button" title="Ver toda la provincia" aria-label="Ver toda la provincia" @click="$emit('reset')">⟲</button>
    <!-- Ayuda: menú (popover nativo) para volver a ver los recorridos -->
    <button ref="helpBtn" type="button" class="help-btn" title="Ayuda" aria-label="Ayuda" popovertarget="map-help-menu">?</button>
  </div>
  <div id="map-help-menu" ref="menu" popover class="help-menu" aria-label="Ayuda" @beforetoggle="placeMenu">
    <button type="button" @click="choose('welcome')">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/></svg>
      Recorrido de bienvenida
    </button>
    <button type="button" @click="choose('tiempo-capa')">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7 18Z"/></svg>
      Cómo leer el tiempo en el mapa
    </button>
    <a href="/pueblos">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>
      Pueblos por comarcas
    </a>
    <a href="/fiestas">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/></svg>
      Fiestas mes a mes
    </a>
    <a href="/quienes-somos">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>
      Quiénes somos
    </a>
    <a href="/privacidad.html">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z"/></svg>
      Privacidad
    </a>
  </div>
</template>

<script>
// Botones de zoom del mapa (2D y 3D). App.vue los conecta con el mapa visible.
import { ref } from 'vue'

export default {
  name: 'MapControls',
  emits: ['zoomIn', 'zoomOut', 'reset', 'startTour'],
  setup(props, { emit }) {
    const helpBtn = ref(null)
    const menu = ref(null)
    // El menú sale a la izquierda del botón de ayuda (los controles se mueven con la ficha abierta)
    const placeMenu = (e) => {
      if (e.newState !== 'open' || !helpBtn.value || !menu.value) return
      const r = helpBtn.value.getBoundingClientRect()
      menu.value.style.right = `${Math.max(8, window.innerWidth - r.left + 8)}px`
      menu.value.style.bottom = `${Math.max(8, window.innerHeight - r.bottom)}px`
    }
    const choose = (id) => {
      menu.value?.hidePopover?.()
      emit('startTour', id)
    }
    return { helpBtn, menu, placeMenu, choose }
  }
}
</script>

<style scoped>
.map-controls {
  position: fixed;
  right: 16px;
  bottom: calc(24px + var(--bajo-mapa, 0px));
  z-index: 900;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  overflow: hidden;
  background: var(--bg-primary);
  border: 1px solid var(--border-secondary);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
  transition: right 0.35s ease;
}

button {
  width: 40px;
  height: 40px;
  border: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
}

button + button {
  border-top: 1px solid var(--border-light);
}

button:hover {
  background: var(--hover-bg, rgba(0, 0, 0, 0.05));
}

button:focus-visible {
  outline: 2px solid var(--primary-color);
  outline-offset: -2px;
}

.help-btn {
  font-size: 1rem;
  font-weight: 700;
}

.help-menu {
  position: fixed;
  inset: auto;
  margin: 0;
  min-width: 240px;
  padding: 6px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--border-primary, #dee2e6) 70%, transparent);
  background: color-mix(in srgb, var(--bg-primary, #fff) 86%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.5);
  backdrop-filter: blur(16px) saturate(1.5);
  box-shadow: 0 16px 44px rgba(12, 18, 24, 0.18), 0 2px 6px rgba(12, 18, 24, 0.08);
  color: var(--text-primary);
}
.help-menu:popover-open {
  display: flex;
  flex-direction: column;
}
.help-menu button,
.help-menu a {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: auto;
  padding: 10px 12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  font-size: 0.9rem;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.help-menu button + button {
  border-top: 0;
}
.help-menu button:hover,
.help-menu a:hover,
.help-menu button:focus-visible,
.help-menu a:focus-visible {
  background: color-mix(in srgb, var(--primary-color, #4caf50) 10%, transparent);
  outline: none;
}
.help-menu svg {
  width: 16px;
  height: 16px;
  background: none; /* la hoja global da fondo y tamaño a todo <svg> */
  border-radius: 0;
  box-shadow: none;
  color: var(--primary-color, #4caf50);
  flex-shrink: 0;
}
</style>

<style>
@media (min-width: 768px) {
  #app:has(#sidebar.open) .map-controls {
    right: calc(var(--right-panel-w) + 16px);
  }
}
/* En móvil con la ficha abierta no hay sitio: se zoomea con los dedos */
@media (max-width: 767px) {
  #app:has(#sidebar.open) .map-controls {
    display: none;
  }
}
</style>
