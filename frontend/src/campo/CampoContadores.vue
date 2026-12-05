<template>
  <section class="cc cp-card">
    <h2>💧 Contador de agua</h2>
    <p v-if="!deEsta.length && !nuevo.abierto" class="cc-muted">Si riegas esta tierra con contador, apunta aquí lo que marca. Es el libro de lecturas que pide la Confederación y te dice el agua gastada cada año, en m³ y en litros.</p>

    <article v-for="c in deEsta" :key="c._id" class="cc-cont">
      <div class="cc-top">
        <strong>{{ c.nombre }}</strong>
        <small v-if="c.numeroSerie">Nº {{ c.numeroSerie }}</small>
      </div>
      <p v-if="c.resumen.ultima" class="cc-muted">Última lectura: <strong>{{ num(c.resumen.ultima.valor) }} {{ UNI[c.unidad] }}</strong> el {{ fechaCorta(c.resumen.ultima.fecha) }}</p>
      <p v-else class="cc-muted">Todavía sin lecturas. Apunta lo que marca ahora: con la siguiente ya sale lo gastado.</p>
      <p v-if="c.resumen.porAño[año] !== undefined" class="cc-agua">
        Gastado en {{ año }}: <strong>{{ num(c.resumen.porAño[año]) }} m³</strong> <span>= {{ num(c.resumen.porAño[año] * 1000, 0) }} litros</span>
      </p>
      <p v-if="otrasTierras(c).length" class="cc-muted">También riega: {{ otrasTierras(c).join(', ') }}.</p>
      <ul v-if="c.resumen.avisos.length" class="cc-avisos"><li v-for="(a, i) in c.resumen.avisos" :key="i">{{ a }}</li></ul>

      <div class="cc-fila">
        <label class="cc-field">Lo que marca ({{ UNI[c.unidad] }})<input v-model="lect(c).valor" inputmode="decimal" placeholder="p. ej. 12345,6"></label>
        <label class="cc-field corto">Día<input v-model="lect(c).fecha" type="date" :max="hoy"></label>
      </div>
      <button type="button" class="cc-btn" :disabled="ocupado || !lect(c).valor" @click="apuntar(c)">Apuntar lectura</button>

      <details class="cc-det">
        <summary>Todas las lecturas ({{ c.lecturas.length }}) y lo gastado por año</summary>
        <ul class="cc-lects">
          <li v-for="l in ordenadas(c)" :key="l.id">
            <span>{{ fechaCorta(l.fecha) }} · <strong>{{ num(l.valor) }} {{ UNI[c.unidad] }}</strong><template v-if="tramo(c, l)"> · +{{ tramo(c, l) }}</template></span>
            <button type="button" class="cc-link peligro" @click="quitarLectura(c, l)">Quitar</button>
          </li>
        </ul>
        <p v-for="(v, y) in c.resumen.porAño" :key="y" class="cc-año">{{ y }}: <strong>{{ num(v) }} m³</strong> ({{ num(v * 1000, 0) }} litros)</p>
        <p class="cc-nota">El volumen de cada año se comunica a la Confederación Hidrográfica del Duero, en m³, a primeros del año siguiente (comprueba el plazo con la CHD). Si un tramo cruza el 1 de enero, se reparte por días.</p>
      </details>
      <details class="cc-det">
        <summary>Cambiar el contador</summary>
        <label class="cc-field">Nombre<input v-model="edit(c).nombre" maxlength="80"></label>
        <label class="cc-field">Número de serie<input v-model="edit(c).numeroSerie" maxlength="60"></label>
        <fieldset class="cc-tierras">
          <legend>Tierras que riega</legend>
          <label v-for="r in recintos" :key="r._id"><input v-model="edit(c).recintoIds" type="checkbox" :value="r._id"> {{ nombreDe(r) }}</label>
        </fieldset>
        <div class="cc-acc">
          <button type="button" class="cc-btn" :disabled="ocupado" @click="guardarCambios(c)">Guardar cambios</button>
          <button type="button" class="cc-link peligro" @click="borrar(c)">Borrar el contador</button>
        </div>
      </details>
    </article>

    <!-- Uno que ya tengo, en otra tierra -->
    <div v-if="otros.length && !nuevo.abierto" class="cc-otros">
      <span>¿Es uno que ya tienes?</span>
      <button v-for="c in otros" :key="c._id" type="button" class="cc-btn sec" :disabled="ocupado" @click="enlazar(c)">Usar «{{ c.nombre }}» aquí</button>
    </div>

    <form v-if="nuevo.abierto" class="cc-nuevo" @submit.prevent="crear">
      <label class="cc-field">Nombre<input v-model="nuevo.nombre" maxlength="80" placeholder="p. ej. Pozo de la Capona" required></label>
      <label class="cc-field">Número de serie (si lo tiene)<input v-model="nuevo.numeroSerie" maxlength="60"></label>
      <fieldset class="cc-seg">
        <legend>El contador marca</legend>
        <button type="button" :aria-pressed="nuevo.unidad === 'm3'" @click="nuevo.unidad = 'm3'">m³</button>
        <button type="button" :aria-pressed="nuevo.unidad === 'litros'" @click="nuevo.unidad = 'litros'">Litros</button>
      </fieldset>
      <div class="cc-acc">
        <button type="submit" class="cc-btn" :disabled="ocupado || !nuevo.nombre.trim()">Añadir</button>
        <button type="button" class="cc-link" @click="nuevo.abierto = false">Cancelar</button>
      </div>
    </form>
    <button v-else type="button" class="cc-btn sec ancho" @click="nuevo.abierto = true">＋ Añadir {{ deEsta.length ? 'otro contador' : 'un contador' }}</button>
  </section>
</template>

<script>
// Contadores de agua de una tierra: apuntar lo que marca, ver lo gastado por año (m³ y litros) y el historial.
import { reactive, computed } from 'vue'
import { api } from '@/utils/cuaderno'

const UNI = { m3: 'm³', litros: 'litros' }
const hoyLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
const parseNum = (s) => Number(String(s || '').trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))

export default {
  name: 'CampoContadores',
  props: {
    explotacionId: { type: String, required: true },
    recintoId: { type: String, required: true },
    recintos: { type: Array, default: () => [] },
    contadores: { type: Array, default: () => [] },
    nombreDe: { type: Function, required: true },
    ocupado: { type: Boolean, default: false },
    // run(fn): lo de la app (marca ocupado y enseña los errores)
    run: { type: Function, required: true }
  },
  emits: ['actualizar'],
  setup(props, { emit }) {
    const hoy = hoyLocal()
    const año = new Date().getFullYear()
    const lecturas = reactive({})
    const ediciones = reactive({})
    const nuevo = reactive({ abierto: false, nombre: '', numeroSerie: '', unidad: 'm3' })

    const deEsta = computed(() => props.contadores.filter(c => c.recintoIds.includes(props.recintoId)))
    const otros = computed(() => props.contadores.filter(c => !c.recintoIds.includes(props.recintoId)))
    const lect = (c) => (lecturas[c._id] ||= { valor: '', fecha: hoy })
    const edit = (c) => (ediciones[c._id] ||= { nombre: c.nombre, numeroSerie: c.numeroSerie || '', recintoIds: [...c.recintoIds] })
    const otrasTierras = (c) => c.recintoIds.filter(id => id !== props.recintoId).map(id => props.recintos.find(r => r._id === id)).filter(Boolean).map(props.nombreDe)
    const ordenadas = (c) => [...c.lecturas].sort((a, b) => b.fecha.localeCompare(a.fecha))
    const num = (v, d = 2) => Number(v).toLocaleString('es-ES', { maximumFractionDigits: d })
    const fechaCorta = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
    // Lo gastado desde la lectura anterior
    function tramo(c, l) {
      const t = c.resumen.tramos.find(x => x.hasta === l.fecha)
      return t?.m3 != null ? `${num(t.m3)} m³` : null
    }

    const recargar = async () => emit('actualizar', await api.contadores(props.explotacionId))
    const crear = () => props.run(async () => {
      await api.crearContador(props.explotacionId, { nombre: nuevo.nombre, numeroSerie: nuevo.numeroSerie, unidad: nuevo.unidad, recintoIds: [props.recintoId] })
      Object.assign(nuevo, { abierto: false, nombre: '', numeroSerie: '', unidad: 'm3' })
      await recargar()
    })
    const enlazar = (c) => props.run(async () => {
      await api.editarContador(props.explotacionId, c._id, { recintoIds: [...c.recintoIds, props.recintoId] })
      await recargar()
    })
    const apuntar = (c) => {
      const valor = parseNum(lect(c).valor)
      if (!Number.isFinite(valor)) return props.run(async () => { throw new Error('Escribe solo el número que marca el contador') })
      // El id se fija antes de enviar: si se reintenta, no se apunta dos veces
      lect(c).id ||= nuevoId()
      return props.run(async () => {
        await api.guardarLectura(props.explotacionId, c._id, { id: lect(c).id, fecha: lect(c).fecha, valor })
        lecturas[c._id] = { valor: '', fecha: hoy }
        await recargar()
      })
    }
    const quitarLectura = (c, l) => props.run(async () => {
      if (!confirm(`¿Quitar la lectura del ${fechaCorta(l.fecha)}?`)) return
      await api.borrarLectura(props.explotacionId, c._id, l.id)
      await recargar()
    })
    const guardarCambios = (c) => props.run(async () => {
      await api.editarContador(props.explotacionId, c._id, edit(c))
      delete ediciones[c._id]
      await recargar()
    })
    const borrar = (c) => props.run(async () => {
      if (!confirm(`¿Borrar el contador «${c.nombre}» con todas sus lecturas?`)) return
      await api.borrarContador(props.explotacionId, c._id)
      await recargar()
    })

    return { UNI, hoy, año, nuevo, deEsta, otros, lect, edit, otrasTierras, ordenadas, num, fechaCorta, tramo, crear, enlazar, apuntar, quitarLectura, guardarCambios, borrar }
  }
}
</script>

<style scoped>
.cc h2 { margin: 0 0 8px; font-size: 18px; }
.cc-muted { margin: 0 0 10px; color: var(--text-secondary); font-size: 15px; }
.cc-cont { padding: 12px 0; border-top: 1px solid var(--border-primary); }
.cc-cont:first-of-type { border-top: 0; padding-top: 0; }
.cc-top { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; }
.cc-top small { color: var(--text-secondary); }
.cc-agua { margin: 0 0 10px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, #1e88e5 12%, var(--bg-primary)); font-size: 17px; }
.cc-agua span { color: var(--text-secondary); font-size: 15px; }
.cc-avisos { margin: 0 0 10px; padding-left: 20px; color: var(--duda); font-size: 14px; }
.cc-fila { display: flex; gap: 8px; }
.cc-field { display: flex; flex-direction: column; gap: 4px; flex: 1; margin-bottom: 10px; font-size: 14px; font-weight: 600; color: var(--text-secondary); min-width: 0; }
.cc-field.corto { flex: 0 0 150px; }
.cc-field input { min-height: 50px; width: 100%; padding: 0 12px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; font-size: 18px; }
.cc-btn { min-height: 48px; padding: 0 18px; border: 0; border-radius: 12px; background: var(--primary-color); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.cc-btn.sec { background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border-primary); }
.cc-btn.ancho { width: 100%; }
.cc-btn:disabled { opacity: 0.55; }
.cc-link { border: 0; background: none; padding: 4px 2px; color: var(--primary-color); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
.cc-link.peligro { color: var(--falla); }
.cc-det { margin-top: 10px; }
.cc-det summary { min-height: 40px; display: flex; align-items: center; color: var(--primary-color); font-weight: 600; cursor: pointer; }
.cc-lects { margin: 4px 0 8px; padding: 0; list-style: none; }
.cc-lects li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--border-primary); font-size: 15px; }
.cc-año { margin: 4px 0; }
.cc-nota { margin: 8px 0 0; color: var(--text-secondary); font-size: 13px; }
.cc-tierras { border: 0; padding: 0; margin: 0 0 10px; display: flex; flex-direction: column; gap: 6px; }
.cc-tierras legend { font-size: 14px; font-weight: 600; color: var(--text-secondary); margin-bottom: 4px; }
.cc-tierras label { display: flex; align-items: center; gap: 8px; min-height: 36px; }
.cc-tierras input { width: 22px; height: 22px; accent-color: var(--primary-color); }
.cc-acc { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.cc-otros { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; font-size: 15px; }
.cc-nuevo { margin-top: 6px; }
.cc-seg { display: flex; gap: 6px; border: 0; padding: 0; margin: 0 0 12px; }
.cc-seg legend { width: 100%; margin-bottom: 4px; font-size: 14px; font-weight: 600; color: var(--text-secondary); }
.cc-seg button { flex: 1; min-height: 46px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; cursor: pointer; }
.cc-seg button[aria-pressed="true"] { background: var(--primary-color); border-color: var(--primary-color); color: #fff; font-weight: 700; }
</style>
