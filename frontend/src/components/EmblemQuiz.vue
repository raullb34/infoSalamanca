<template>
  <!-- Juego: ¿de qué pueblo es este escudo (o esta bandera)? Diez preguntas con cuatro respuestas.
       En «difícil», las respuestas falsas son de la misma comarca. Botón «🛡️ Juego» de la barra; enlace ?juego -->
  <dialog ref="dlg" class="eq" aria-labelledby="eq-title" @close="$emit('close')">
    <header class="eq-head">
      <h2 id="eq-title">🛡️ ¿De qué pueblo es?</h2>
      <span v-if="fase === 'juego'" class="eq-prog" aria-live="off">{{ idx + 1 }} / {{ TOTAL }} · {{ aciertos }} ✓</span>
      <button type="button" class="eq-x" aria-label="Cerrar" @click="cerrar">✕</button>
    </header>

    <!-- Elegir -->
    <section v-if="fase === 'inicio'" class="eq-body eq-inicio">
      <p v-if="cargando" class="eq-sub">Cargando escudos y banderas…</p>
      <template v-else>
        <p class="eq-sub">Te enseñamos el escudo o la bandera de un pueblo de Salamanca y tienes que adivinar cuál es.
          Diez preguntas.</p>
        <fieldset class="eq-choice">
          <legend>Qué quieres adivinar</legend>
          <label v-for="m in MODOS" :key="m.id" :class="{ on: modo === m.id }">
            <input v-model="modo" type="radio" name="eq-modo" :value="m.id" />
            <span class="eq-choice-icon" aria-hidden="true">{{ m.icon }}</span>
            <span>{{ m.label }} <small>{{ cuantos(m.id) }} pueblos</small></span>
          </label>
        </fieldset>
        <fieldset class="eq-choice">
          <legend>Dificultad</legend>
          <label :class="{ on: !dificil }">
            <input v-model="dificil" type="radio" name="eq-dif" :value="false" />
            <span>Fácil <small>respuestas de toda la provincia</small></span>
          </label>
          <label :class="{ on: dificil }">
            <input v-model="dificil" type="radio" name="eq-dif" :value="true" />
            <span>Difícil <small>respuestas de la misma comarca</small></span>
          </label>
        </fieldset>
        <p v-if="record" class="eq-record">Tu récord aquí: {{ record }} / {{ TOTAL }}</p>
        <button type="button" class="eq-btn" :disabled="cuantos(modo) < TOTAL" @click="empezar">Empezar</button>
      </template>
    </section>

    <!-- Una pregunta -->
    <section v-else-if="fase === 'juego' && q" class="eq-body eq-juego">
      <figure class="eq-emblem" :class="q.tipo">
        <img :key="q.ine + q.tipo" :src="q.img" :alt="`${q.tipo === 'bandera' ? 'Bandera' : 'Escudo'} de un pueblo de Salamanca`" />
        <figcaption>
          {{ q.tipo === 'bandera' ? 'Bandera' : 'Escudo' }}
          <template v-if="q.credito">· <a :href="q.credito.fuente" target="_blank" rel="noopener">{{ q.credito.autor || 'Wikimedia Commons' }}</a>, {{ q.credito.licencia }}</template>
        </figcaption>
      </figure>

      <div class="eq-opts" role="group" aria-label="Respuestas">
        <button
          v-for="(o, i) in q.opciones"
          :key="o.ine"
          type="button"
          class="eq-opt"
          :class="{ ok: elegida && o.ine === q.ine, mal: elegida === o.ine && o.ine !== q.ine }"
          :disabled="!!elegida"
          :aria-keyshortcuts="String(i + 1)"
          @click="responder(o.ine)"
        >
          <span class="eq-key" aria-hidden="true">{{ i + 1 }}</span>{{ o.name }}
        </button>
      </div>

      <div v-if="elegida" class="eq-fb" role="status">
        <p :class="elegida === q.ine ? 'si' : 'no'">
          {{ elegida === q.ine ? '¡Bien!' : `No: es ${q.name}.` }}
          <span v-if="q.comarca" class="eq-comarca">{{ q.name }} está en {{ q.comarca }}.</span>
        </p>
        <div class="eq-fb-actions">
          <button type="button" class="eq-btn ghost" @click="verPueblo(q)">Ver {{ q.name }} en el mapa</button>
          <button ref="sigBtn" type="button" class="eq-btn" @click="siguiente">{{ idx + 1 < TOTAL ? 'Siguiente →' : 'Ver resultado' }}</button>
        </div>
      </div>
    </section>

    <!-- Resultado -->
    <section v-else-if="fase === 'fin'" class="eq-body eq-fin">
      <p class="eq-score"><strong>{{ aciertos }}</strong> / {{ TOTAL }}</p>
      <p class="eq-msg">{{ mensaje }}</p>
      <p v-if="nuevoRecord" class="eq-record">🏆 ¡Nuevo récord!</p>
      <ul class="eq-fallos" v-if="fallos.length">
        <li v-for="f in fallos" :key="f.ine + f.tipo">
          <img :src="f.img" alt="" />
          <button type="button" class="eq-link" @click="verPueblo(f)">{{ f.name }}</button>
        </li>
      </ul>
      <div class="eq-fb-actions">
        <button type="button" class="eq-btn ghost" @click="compartir">{{ copiado ? '¡Copiado!' : 'Compartir' }}</button>
        <button type="button" class="eq-btn" @click="empezar">Otra vez</button>
      </div>
      <button type="button" class="eq-link" @click="fase = 'inicio'">Cambiar escudos / banderas / dificultad</button>
    </section>
  </dialog>
</template>

<script>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { emblems, loadEmblems, emblemSrc } from '../services/emblems'
import { apiService } from '../services/apiService'

const TOTAL = 10
const MODOS = [
  { id: 'escudo', label: 'Escudos', icon: '🛡️' },
  { id: 'bandera', label: 'Banderas', icon: '🏳️' },
  { id: 'mezcla', label: 'Las dos', icon: '🎲' }
]
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
const leer = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } }

export default {
  name: 'EmblemQuiz',
  emits: ['close', 'selectTown'],
  setup(_props, { emit }) {
    const dlg = ref(null)
    const sigBtn = ref(null)
    const cargando = ref(true)
    const pueblos = ref([]) // [{ ine, name }]
    const comarcas = ref({}) // ine → comarca
    const modo = ref(leer('quiz-modo') || 'escudo')
    const dificil = ref(leer('quiz-dificil') === '1')
    const fase = ref('inicio')
    const preguntas = ref([])
    const idx = ref(0)
    const elegida = ref(null)
    const aciertos = ref(0)
    const fallos = ref([])
    const nuevoRecord = ref(false)
    const copiado = ref(false)

    const nombre = computed(() => Object.fromEntries(pueblos.value.map(p => [p.ine, p.name])))
    // Pueblos con la imagen que toca (y con nombre conocido)
    function conImagen(tipo) {
      return Object.entries(emblems.value)
        .filter(([ine, e]) => nombre.value[ine] && (tipo === 'mezcla' ? (e.escudo || e.bandera) : e[tipo]))
        .map(([ine]) => ine)
    }
    const cuantos = (m) => conImagen(m).length
    const claveRecord = computed(() => `quiz-record-${modo.value}-${dificil.value ? 'dificil' : 'facil'}`)
    const record = ref(null)
    const leerRecord = () => { record.value = Number(leer(claveRecord.value)) || null }
    watch(claveRecord, leerRecord)

    function pregunta(ine) {
      const e = emblems.value[ine]
      const tipo = modo.value === 'mezcla' ? (e.escudo && e.bandera ? (Math.random() < 0.5 ? 'escudo' : 'bandera') : (e.escudo ? 'escudo' : 'bandera')) : modo.value
      const em = e[tipo]
      const comarca = comarcas.value[ine] || null
      // Respuestas falsas: en difícil, de la misma comarca primero; el resto, de toda la provincia
      const otros = pueblos.value.filter(p => p.ine !== ine && p.name !== nombre.value[ine])
      const misma = dificil.value && comarca ? shuffle(otros.filter(p => comarcas.value[p.ine] === comarca)) : []
      const elegidos = misma.slice(0, 3)
      for (const p of shuffle(otros)) { if (elegidos.length >= 3) break; if (!elegidos.includes(p)) elegidos.push(p) }
      return {
        ine, tipo, name: nombre.value[ine], comarca, img: emblemSrc(em),
        credito: em.fuente ? { autor: em.autor, licencia: em.licencia, fuente: em.fuente } : null,
        opciones: shuffle([{ ine, name: nombre.value[ine] }, ...elegidos])
      }
    }
    const q = computed(() => preguntas.value[idx.value] || null)

    // La imagen de la siguiente, ya pedida
    function precargar(i) {
      const p = preguntas.value[i]
      if (p?.img) { const im = new Image(); im.src = p.img }
    }

    function empezar() {
      guardar('quiz-modo', modo.value)
      guardar('quiz-dificil', dificil.value ? '1' : '0')
      preguntas.value = shuffle(conImagen(modo.value)).slice(0, TOTAL).map(pregunta)
      idx.value = 0; aciertos.value = 0; fallos.value = []; elegida.value = null
      nuevoRecord.value = false; copiado.value = false
      fase.value = 'juego'
      precargar(1)
    }
    async function responder(ine) {
      if (elegida.value) return
      elegida.value = ine
      if (ine === q.value.ine) aciertos.value++
      else fallos.value.push(q.value)
      await nextTick()
      sigBtn.value?.focus()
    }
    function siguiente() {
      if (idx.value + 1 < TOTAL) {
        idx.value++; elegida.value = null; precargar(idx.value + 1)
        return
      }
      leerRecord()
      if (aciertos.value > (record.value || 0)) { guardar(claveRecord.value, String(aciertos.value)); nuevoRecord.value = !!aciertos.value; record.value = aciertos.value }
      fase.value = 'fin'
    }
    const mensaje = computed(() => {
      const a = aciertos.value
      if (a === TOTAL) return '¡Perfecto! Te conoces la provincia de memoria.'
      if (a >= 7) return 'Muy bien: se nota que has recorrido la provincia.'
      if (a >= 4) return 'No está mal. Los escudos tienen su truco: fíjate en lo que cuentan.'
      return 'Hay muchos pueblos… Prueba otra vez, que se aprende rápido.'
    })
    async function compartir() {
      const que = modo.value === 'bandera' ? 'banderas' : modo.value === 'mezcla' ? 'escudos y banderas' : 'escudos'
      const text = `He acertado ${aciertos.value} de ${TOTAL} ${que} de pueblos de Salamanca${dificil.value ? ' (en difícil)' : ''}. ¿Te atreves?`
      const url = `${location.origin}/?juego`
      try {
        if (navigator.share) await navigator.share({ title: 'infoSalamanca', text, url })
        else { await navigator.clipboard.writeText(`${text} ${url}`); copiado.value = true }
      } catch { /* cancelado */ }
    }
    function verPueblo(p) {
      emit('selectTown', { id: p.ine, name: p.name })
      cerrar()
    }
    const cerrar = () => dlg.value?.close()

    // Teclas 1-4 para responder; Intro, siguiente (ya enfocado)
    function onKey(ev) {
      if (fase.value !== 'juego' || elegida.value || ev.ctrlKey || ev.metaKey || ev.altKey) return
      const n = Number(ev.key)
      if (n >= 1 && n <= 4 && q.value?.opciones[n - 1]) { ev.preventDefault(); responder(q.value.opciones[n - 1].ine) }
    }

    onMounted(async () => {
      dlg.value?.showModal()
      document.addEventListener('keydown', onKey)
      const [lista, com] = await Promise.all([
        apiService.getMunicipiosList().catch(() => []),
        fetch('/data/comarcas.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})),
        loadEmblems()
      ])
      pueblos.value = (lista || [])
        .filter(p => /^37\d{3}$/.test(String(p.id)) && p.name)
        // "Hoya, La" (como los escribe el INE) → "La Hoya"
        .map(p => ({ ine: String(p.id), name: p.name.replace(/^(.+),\s*(La|El|Los|Las)$/i, '$2 $1') }))
      comarcas.value = com
      leerRecord()
      cargando.value = false
    })
    onBeforeUnmount(() => document.removeEventListener('keydown', onKey))

    return {
      dlg, sigBtn, TOTAL, MODOS, cargando, modo, dificil, fase, idx, q, elegida, aciertos, fallos, record,
      nuevoRecord, copiado, mensaje, cuantos, empezar, responder, siguiente, compartir, verPueblo, cerrar
    }
  },
}
</script>

<style scoped>
.eq {
  margin: auto;
  width: min(560px, calc(100vw - 24px));
  max-height: min(92dvh, 860px);
  padding: 0;
  border: 1px solid var(--border-primary);
  border-radius: 18px;
  background: var(--bg-primary);
  color: var(--text-primary);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
  overflow: auto;
  overscroll-behavior: contain;
}
.eq::backdrop { background: rgba(0, 0, 0, 0.55); }
.eq-head {
  position: sticky; top: 0; z-index: 5;
  display: flex; align-items: center; gap: 10px; padding: 14px 16px;
  background: var(--bg-primary); border-bottom: 1px solid var(--border-primary);
}
.eq-head h2 { flex: 1; margin: 0; font-size: 18px; }
.eq-prog { font-size: 14px; font-weight: 700; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.eq-x {
  flex: none; width: 40px; height: 40px; border: 1px solid var(--border-primary); border-radius: 999px;
  background: var(--bg-secondary); color: var(--text-primary); font: inherit; font-size: 15px; cursor: pointer;
}
.eq-body { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.eq-sub { margin: 0; color: var(--text-secondary); font-size: 15px; }

.eq-choice { margin: 0; padding: 0; border: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; }
.eq-choice legend { padding: 0; margin-bottom: 8px; font-size: 14px; font-weight: 700; }
.eq-choice label {
  display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 8px 12px;
  border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-secondary); cursor: pointer;
  font-weight: 600;
}
.eq-choice label.on { border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
.eq-choice label:has(input:focus-visible) { outline: 3px solid var(--primary-color); outline-offset: 2px; }
.eq-choice input { position: absolute; opacity: 0; pointer-events: none; }
.eq-choice small { display: block; font-weight: 400; font-size: 12px; color: var(--text-secondary); }
.eq-choice-icon { font-size: 22px; }
.eq-record { margin: 0; font-size: 14px; font-weight: 700; color: var(--primary-color); }

.eq-btn {
  display: inline-flex; align-items: center; justify-content: center; min-height: 46px; padding: 10px 18px;
  border: 0; border-radius: 999px; background: var(--primary-color); color: #fff;
  font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
}
.eq-btn:disabled { opacity: 0.5; cursor: default; }
.eq-btn.ghost { background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border-primary); }
.eq-btn:focus-visible, .eq-opt:focus-visible, .eq-x:focus-visible, .eq-link:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; }
.eq-link { align-self: center; padding: 6px; border: 0; background: none; color: var(--text-secondary); font: inherit; font-size: 14px; text-decoration: underline; cursor: pointer; }

.eq-emblem {
  margin: 0; display: flex; flex-direction: column; align-items: center; gap: 6px;
  padding: 18px; border-radius: 14px; background: var(--bg-secondary);
}
.eq-emblem img { height: clamp(150px, 32dvh, 240px); max-width: 100%; object-fit: contain; filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.18)); animation: eq-in 280ms ease-out; }
.eq-emblem.bandera img { height: auto; width: min(100%, 320px); max-height: clamp(150px, 32dvh, 240px); border-radius: 4px; }
.eq-emblem figcaption { font-size: 11px; color: var(--text-secondary); text-align: center; }
.eq-emblem figcaption a { color: inherit; }
@keyframes eq-in { from { opacity: 0; transform: scale(0.94); } }

.eq-opts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.eq-opt {
  display: flex; align-items: center; gap: 10px; min-height: 54px; padding: 8px 12px; text-align: left;
  border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary);
  font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; transition: border-color 150ms, background 150ms;
}
.eq-opt:hover:not(:disabled) { border-color: var(--primary-color); }
.eq-opt:disabled { cursor: default; }
.eq-opt:disabled:not(.ok):not(.mal) { opacity: 0.55; }
.eq-opt.ok { border-color: #2e7d32; background: color-mix(in srgb, #2e7d32 16%, var(--bg-primary)); }
.eq-opt.mal { border-color: #c62828; background: color-mix(in srgb, #c62828 14%, var(--bg-primary)); }
.eq-key {
  flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 6px;
  background: var(--bg-secondary); color: var(--text-secondary); font-size: 12px; font-weight: 800;
}
.eq-fb p { margin: 0; font-size: 16px; font-weight: 700; }
.eq-fb p.si { color: #2e7d32; }
.eq-fb p.no { color: #c62828; }
.eq-comarca { display: block; margin-top: 2px; font-weight: 400; font-size: 14px; color: var(--text-secondary); }
.eq-fb-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; margin-top: 10px; }

.eq-fin { align-items: center; text-align: center; }
.eq-score { margin: 6px 0 0; font-size: 22px; color: var(--text-secondary); }
.eq-score strong { font-size: 56px; color: var(--text-primary); }
.eq-msg { margin: 0; font-size: 16px; }
.eq-fallos { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
.eq-fallos li { display: flex; flex-direction: column; align-items: center; width: 84px; }
.eq-fallos img { height: 56px; max-width: 84px; object-fit: contain; }
.eq-fallos .eq-link { font-size: 12px; padding: 2px; }

:global([data-theme="dark"]) .eq-fb p.si { color: #81c784; }
:global([data-theme="dark"]) .eq-fb p.no { color: #ef9a9a; }
@media (max-width: 640px) {
  .eq { width: 100vw; max-width: 100vw; max-height: 100dvh; height: 100dvh; border-radius: 0; margin: 0; }
  .eq-opts { grid-template-columns: 1fr; }
  .eq-fb-actions { justify-content: stretch; }
  .eq-fb-actions .eq-btn { flex: 1; }
}
@media (prefers-reduced-motion: reduce) { .eq-emblem img { animation: none; } .eq-opt { transition: none; } }
</style>
