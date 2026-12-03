<template>
  <!-- Recorrido guiado (src/tour): foco sobre lo que se explica y una tarjeta flotante. El resto de la web
       queda inerte mientras dura (ni ratón ni teclado), sin tapar el mapa más de lo necesario. -->
  <Teleport to="body">
    <div v-if="step" class="tour" :class="{ mobile: isMobile }" :style="{ '--tour-dim': dim }">
      <div class="tour-blocker" aria-hidden="true" @click="nudge"></div>
      <div class="tour-hole" :class="{ empty: !rect }" :style="holeStyle" aria-hidden="true"></div>

      <section
        ref="card"
        class="tour-card"
        :class="{ nudged }"
        :style="cardStyle"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`tour-title-${step.id}`"
        :aria-describedby="`tour-text-${step.id}`"
        @pointerdown="onPointerDown"
        @pointerup="onPointerUp"
      >
        <div :key="step.id" class="tour-body">
          <header class="tour-head">
            <span class="tour-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" v-html="ICONS[step.icon] || ICONS.map"></svg>
            </span>
            <span v-if="total > 1" class="tour-count" aria-hidden="true">{{ pad(index + 1) }}<span> / {{ pad(total) }}</span></span>
            <button type="button" class="tour-skip" @click="skip">{{ total > 1 ? 'Saltar' : 'Cerrar' }}</button>
          </header>

          <h2 :id="`tour-title-${step.id}`" class="tour-title">{{ step.title }}</h2>
          <p :id="`tour-text-${step.id}`" class="tour-text">{{ step.text }}</p>

          <button v-if="showCta" type="button" class="tour-cta" @click="runCta">
            {{ step.cta.label }}
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </div>

        <footer class="tour-foot">
          <div v-if="total > 1" class="tour-progress" aria-hidden="true">
            <span v-for="i in total" :key="i" class="seg" :class="{ done: i - 1 < index, now: i - 1 === index }"></span>
          </div>
          <div class="tour-actions">
            <button v-if="index > 0" type="button" class="tour-btn ghost" aria-label="Paso anterior" @click="back">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
            </button>
            <button ref="primaryBtn" type="button" class="tour-btn primary" @click="next">
              {{ primaryLabel }}
              <svg v-if="!isLast" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          </div>
        </footer>
      </section>

      <p class="sr-only" aria-live="polite">{{ total > 1 ? `Paso ${index + 1} de ${total}: ` : '' }}{{ step.title }}</p>
    </div>
  </Teleport>
</template>

<script>
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { tourState, nextStep, prevStep, endTour, tourContext } from '@/tour/tour'

// Iconos de línea, mínimos (24 × 24)
const ICONS = {
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7 18Z"/>'
}
const MARGIN = 12
const GAP = 14
const CARD_W = 344

export default {
  name: 'ProductTour',
  setup() {
    const card = ref(null)
    const primaryBtn = ref(null)
    const rect = ref(null) // zona resaltada { x, y, w, h } (con margen) o null
    const vw = ref(window.innerWidth)
    const vh = ref(window.innerHeight)
    const cardH = ref(190)
    const nudged = ref(false)

    const step = computed(() => tourState.step)
    const index = computed(() => tourState.index)
    const total = computed(() => tourState.tour?.steps.length || 0)
    const isLast = computed(() => index.value === total.value - 1)
    const isMobile = computed(() => vw.value <= 640)
    const dim = computed(() => step.value?.dim ?? 0.45)
    const primaryLabel = computed(() => step.value?.primary || (isLast.value ? 'Terminar' : 'Siguiente'))
    const showCta = computed(() => Boolean(step.value?.cta && (!step.value.cta.when || step.value.cta.when(tourContext()))))
    const pad = (n) => String(n).padStart(2, '0')
    const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    // ---------- Lo que se resalta ----------
    const targets = () => {
      let t = step.value?.target
      if (typeof t === 'function') t = t()
      if (typeof t === 'string') t = document.querySelector(t)
      return (Array.isArray(t) ? t : [t]).filter(el => el && el.getClientRects?.().length)
    }
    const measure = () => {
      vw.value = window.innerWidth
      vh.value = window.innerHeight
      const els = targets()
      if (!els.length) { rect.value = null; return }
      const rs = els.map(el => el.getBoundingClientRect())
      const p = step.value?.padding ?? 8
      const x1 = Math.max(4, Math.min(...rs.map(r => r.left)) - p)
      const y1 = Math.max(4, Math.min(...rs.map(r => r.top)) - p)
      const x2 = Math.min(vw.value - 4, Math.max(...rs.map(r => r.right)) + p)
      const y2 = Math.min(vh.value - 4, Math.max(...rs.map(r => r.bottom)) + p)
      rect.value = x2 > x1 && y2 > y1 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : null
    }
    // Lo resaltado puede estar abriéndose (la ficha, la tarjeta de filtros): se sigue un momento
    let followUntil = 0
    let raf = 0
    const follow = (ms = 1400) => {
      followUntil = performance.now() + ms
      cancelAnimationFrame(raf)
      const tick = () => {
        measure()
        if (performance.now() < followUntil) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }

    const holeStyle = computed(() => {
      const r = rect.value
      const radius = step.value?.radius ?? 14
      if (!r) return { transform: `translate(${vw.value / 2}px, ${vh.value / 2}px)`, width: '0px', height: '0px', borderRadius: '50%' }
      return { transform: `translate(${r.x}px, ${r.y}px)`, width: `${r.w}px`, height: `${r.h}px`, borderRadius: `${Math.min(radius, r.h / 2, r.w / 2)}px` }
    })

    // ---------- Dónde va la tarjeta ----------
    const cardStyle = computed(() => {
      const r = rect.value
      const H = cardH.value
      if (isMobile.value) {
        // Abajo, salvo que lo resaltado esté abajo (la ficha del pueblo, el botón de la agenda)
        const low = r && r.y + r.h / 2 > vh.value * 0.5
        const y = low ? Math.max(MARGIN, (r ? Math.min(r.y - H - GAP, 64) : 64)) : vh.value - H - MARGIN - 4
        return { transform: `translate(${MARGIN}px, ${Math.max(MARGIN, y)}px)`, width: `${vw.value - 2 * MARGIN}px` }
      }
      const W = Math.min(CARD_W, vw.value - 2 * MARGIN)
      const clampX = (x) => Math.min(vw.value - W - MARGIN, Math.max(MARGIN, x))
      const clampY = (y) => Math.min(vh.value - H - MARGIN, Math.max(MARGIN, y))
      let x, y
      if (!r) {
        x = vw.value / 2 - W / 2
        y = vh.value - H - 40
      } else if (step.value?.placement === 'left-end' && r.x - GAP - W >= MARGIN) {
        x = r.x - GAP - W; y = vh.value - H - 28 // a la izquierda y abajo: deja ver el centro del mapa
      } else if (r.y + r.h + GAP + H <= vh.value - MARGIN && r.h < vh.value * 0.6) {
        x = clampX(r.x + r.w / 2 - W / 2); y = r.y + r.h + GAP // debajo
      } else if (r.y - GAP - H >= MARGIN && r.h < vh.value * 0.6) {
        x = clampX(r.x + r.w / 2 - W / 2); y = r.y - GAP - H // encima
      } else if (r.x - GAP - W >= MARGIN) {
        x = r.x - GAP - W; y = clampY(r.y + r.h / 2 - H / 2) // a la izquierda
      } else if (r.x + r.w + GAP + W <= vw.value - MARGIN) {
        x = r.x + r.w + GAP; y = clampY(r.y + r.h / 2 - H / 2) // a la derecha
      } else {
        x = vw.value / 2 - W / 2; y = vh.value - H - 40
      }
      return { transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, width: `${W}px` }
    })

    // ---------- Acciones ----------
    const next = () => nextStep()
    const back = () => prevStep()
    const skip = () => endTour('skip')
    const runCta = async () => {
      const run = step.value?.cta?.run
      await endTour('cta')
      run?.(tourContext())
    }
    // Pulsar fuera de la tarjeta no cierra nada (evita perder el recorrido sin querer): la tarjeta lo indica
    let nudgeTimer = null
    const nudge = () => {
      nudged.value = false
      requestAnimationFrame(() => { nudged.value = true })
      clearTimeout(nudgeTimer)
      nudgeTimer = setTimeout(() => { nudged.value = false }, 450)
    }
    // Deslizar la tarjeta en el móvil: siguiente / anterior
    let down = null
    const onPointerDown = (e) => { if (e.pointerType !== 'mouse') down = { x: e.clientX, y: e.clientY } }
    const onPointerUp = (e) => {
      if (!down) return
      const dx = e.clientX - down.x, dy = e.clientY - down.y
      down = null
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : back)()
    }
    const onKey = (e) => {
      if (!step.value) return
      if (e.key === 'Escape') { e.preventDefault(); skip() } else if (e.key === 'ArrowRight') { e.preventDefault(); next() } else if (e.key === 'ArrowLeft') { e.preventDefault(); back() }
    }

    // ---------- Accesibilidad: lo de detrás, inerte; el foco, en la tarjeta ----------
    let returnFocus = null
    const appEl = () => document.getElementById('app')
    watch(() => tourState.tour, (t, old) => {
      if (t && !old) {
        returnFocus = document.activeElement
        appEl()?.setAttribute('inert', '')
      } else if (!t && old) {
        appEl()?.removeAttribute('inert')
        if (returnFocus?.isConnected) returnFocus.focus?.({ preventScroll: true })
        returnFocus = null
      }
    })
    watch(() => [tourState.step, tourState.busy], async () => {
      if (!step.value) return
      measure()
      follow(tourState.busy ? 2500 : 1400)
      if (!tourState.busy) {
        await nextTick()
        primaryBtn.value?.focus({ preventScroll: true })
      }
    })

    let ro = null
    watch(card, (el) => {
      ro?.disconnect()
      if (el) {
        ro = new ResizeObserver(() => { cardH.value = el.offsetHeight })
        ro.observe(el)
      }
    })
    const onResize = () => follow(300)
    onMounted(() => {
      window.addEventListener('resize', onResize)
      window.addEventListener('keydown', onKey, true)
    })
    onBeforeUnmount(() => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKey, true)
      cancelAnimationFrame(raf)
      ro?.disconnect()
      appEl()?.removeAttribute('inert')
    })

    return { ICONS, card, primaryBtn, rect, step, index, total, isLast, isMobile, dim, primaryLabel, showCta, pad, holeStyle, cardStyle, nudged, next, back, skip, runCta, nudge, onPointerDown, onPointerUp, reduceMotion }
  }
}
</script>

<style scoped>
.tour {
  position: fixed;
  inset: 0;
  z-index: 5000;
  pointer-events: none;
}
.tour-blocker {
  position: absolute;
  inset: 0;
  pointer-events: auto;
}

/* Foco: un hueco en el velo, con un borde fino y un latido suave */
.tour-hole {
  position: absolute;
  top: 0;
  left: 0;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.85), 0 0 0 200vmax rgba(12, 18, 24, var(--tour-dim));
  transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), width 0.5s cubic-bezier(0.22, 1, 0.36, 1),
    height 0.5s cubic-bezier(0.22, 1, 0.36, 1), border-radius 0.5s ease, box-shadow 0.4s ease;
  pointer-events: none;
}
.tour-hole.empty {
  box-shadow: 0 0 0 0 transparent, 0 0 0 200vmax rgba(12, 18, 24, var(--tour-dim));
}
.tour-hole::after {
  content: '';
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--primary-color, #4caf50) 55%, transparent);
  animation: tour-pulse 2.2s ease-out infinite;
}
.tour-hole.empty::after { display: none; }
@keyframes tour-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--primary-color, #4caf50) 50%, transparent); }
  70%, 100% { box-shadow: 0 0 0 12px transparent; }
}

/* Tarjeta: vidrio esmerilado, esquinas redondeadas, sombra suave */
.tour-card {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: auto;
  box-sizing: border-box;
  padding: 16px 16px 14px;
  border-radius: 20px;
  color: var(--text-primary);
  background: color-mix(in srgb, var(--bg-primary, #fff) 80%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  border: 1px solid color-mix(in srgb, var(--border-primary, #dee2e6) 70%, transparent);
  box-shadow: 0 22px 60px rgba(12, 18, 24, 0.22), 0 2px 8px rgba(12, 18, 24, 0.08);
  transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), width 0.3s ease;
  touch-action: pan-y;
}
.tour-card.nudged { animation: tour-nudge 0.4s ease; }
@keyframes tour-nudge {
  30% { scale: 1.02; }
  60% { scale: 0.995; }
}
.tour-body { animation: tour-in 0.38s cubic-bezier(0.22, 1, 0.36, 1) both; }
@keyframes tour-in {
  from { opacity: 0; translate: 0 6px; }
  to { opacity: 1; translate: 0 0; }
}

.tour-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.tour-icon {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  color: var(--primary-color, #4caf50);
  background: color-mix(in srgb, var(--primary-color, #4caf50) 13%, transparent);
}
.tour-count {
  font: 600 0.78rem/1 ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  color: var(--text-primary);
}
.tour-count span { color: var(--text-secondary); opacity: 0.7; }
.tour-skip {
  margin-left: auto;
  border: 0;
  background: none;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.82rem;
  padding: 6px 8px;
  border-radius: 8px;
  cursor: pointer;
}
.tour-skip:hover { color: var(--text-primary); background: color-mix(in srgb, var(--text-primary) 7%, transparent); }

.tour-title {
  margin: 0 0 4px;
  font-size: 1.06rem;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--text-primary);
}
.tour-text {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.45;
  color: var(--text-secondary);
}
.tour-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding: 6px 0;
  border: 0;
  background: none;
  color: var(--primary-color, #4caf50);
  font: inherit;
  font-size: 0.88rem;
  font-weight: 650;
  cursor: pointer;
}
.tour-cta:hover { text-decoration: underline; text-underline-offset: 3px; }

.tour-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
}
.tour-progress {
  display: flex;
  gap: 5px;
  align-items: center;
}
.seg {
  width: 14px;
  height: 4px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--text-primary) 14%, transparent);
  transition: width 0.4s cubic-bezier(0.22, 1, 0.36, 1), background 0.3s ease;
}
.seg.done { background: color-mix(in srgb, var(--primary-color, #4caf50) 55%, transparent); }
.seg.now { width: 26px; background: var(--primary-color, #4caf50); }
.tour-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
}
.tour-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 38px;
  border-radius: 999px;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.2s ease, transform 0.15s ease;
}
.tour-btn:active { transform: scale(0.97); }
.tour-btn.ghost {
  width: 38px;
  border: 1px solid color-mix(in srgb, var(--border-primary, #dee2e6) 80%, transparent);
  background: transparent;
  color: var(--text-primary);
}
.tour-btn.ghost:hover { background: color-mix(in srgb, var(--text-primary) 6%, transparent); }
.tour-btn.primary {
  padding: 0 14px 0 18px;
  white-space: nowrap;
  border: 0;
  background: var(--primary-color, #4caf50);
  color: #fff;
  box-shadow: 0 4px 14px color-mix(in srgb, var(--primary-color, #4caf50) 35%, transparent);
}
.tour-btn.primary:hover { filter: brightness(1.05); }
.tour-btn:focus-visible, .tour-skip:focus-visible, .tour-cta:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--primary-color, #4caf50) 55%, transparent);
  outline-offset: 2px;
}

/* La hoja global da a todo <svg> el tamaño y el fondo del mapa: aquí no */
.tour-card svg {
  width: 16px;
  height: 16px;
  background: none;
  border-radius: 0;
  box-shadow: none;
  flex-shrink: 0;
}
.tour-icon svg { width: 18px; height: 18px; }
.tour-cta svg { width: 14px; height: 14px; }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.tour.mobile .tour-card { border-radius: 22px; padding: 16px 16px 14px; }
.tour.mobile .tour-title { font-size: 1.02rem; }

@media (prefers-reduced-motion: reduce) {
  .tour-hole, .tour-card, .seg { transition: none; }
  .tour-hole::after, .tour-body, .tour-card.nudged { animation: none; }
}
</style>
