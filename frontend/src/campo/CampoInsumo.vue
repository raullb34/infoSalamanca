<template>
  <div class="ci">
    <div class="ci-fila">
      <label class="ci-field">Qué
        <select v-model="x.tipo" @change="cambio">
          <option value="herbicida">Herbicida</option><option value="fungicida">Fungicida</option><option value="insecticida">Insecticida</option>
          <option value="abono">Abono</option><option value="otro">Otro</option>
        </select>
      </label>
      <label class="ci-field ancho">Producto
        <input v-model="x.producto" type="text" maxlength="80" :list="esFito ? listaId : null" autocomplete="off"
          :placeholder="x.tipo === 'abono' ? 'p. ej. 8-15-15, urea 46…' : (opciones.length ? `${opciones.length} autorizados: escribe para buscar` : 'nombre del producto')"
          @input="alEscribir">
      </label>
      <datalist v-if="esFito" :id="listaId">
        <option v-for="p in opciones" :key="p.registro" :value="etiquetaProducto(p)"></option>
      </datalist>
    </div>
    <div class="ci-fila">
      <label class="ci-field">Dosis<input v-model="x.dosis" inputmode="decimal" placeholder="p. ej. 300" @input="cambio"></label>
      <label class="ci-field">Unidad
        <select v-model="x.unidad" @change="cambio"><option v-for="u in UNIDADES" :key="u" :value="u">{{ u }}</option></select>
      </label>
      <button type="button" class="ci-quitar" :aria-label="`Quitar ${x.producto || 'producto'}`" @click="$emit('quitar')">Quitar</button>
    </div>

    <!-- Fitosanitario: lo que dice el registro para este cultivo -->
    <template v-if="esFito && cultivo">
      <div v-if="producto" class="ci-ficha" :class="{ mal: fueraDeDosis }">
        <p><strong>✔ Autorizado en {{ nombreCultivo.toLowerCase() }}</strong> · nº {{ producto.registro }} · {{ producto.formulado }}</p>
        <ul>
          <li v-for="(u, i) in usosVisibles" :key="i">
            <strong>{{ u.agente }}</strong>: {{ rango(u) }}<template v-if="u.plazo"> · plazo de seguridad {{ u.plazo }}</template><template v-if="u.aplicaciones"> · {{ u.aplicaciones }} aplicación(es)</template><template v-if="u.intervalo"> cada {{ u.intervalo }}</template>
            <small v-if="u.cultivo.toLowerCase() !== nombreCultivo.toLowerCase()"> (autorizado para «{{ u.cultivo }}»)</small>
            <details v-if="u.condiciones"><summary>Condiciones</summary>{{ u.condiciones }}</details>
          </li>
        </ul>
        <p v-if="usosOcultos" class="ci-nota">Y {{ usosOcultos }} uso(s) más para otras plagas o con otros tipos de producto.</p>
        <p v-if="fueraDeDosis" class="ci-aviso" role="status">⚠ {{ fueraDeDosis }}</p>
        <p v-if="producto.limiteVenta" class="ci-aviso">Fecha límite de venta: {{ fechaTxt(producto.limiteVenta) }}.</p>
      </div>
      <p v-else-if="x.producto && x.producto.length > 2 && datos" class="ci-aviso">No lo encuentro entre los productos autorizados para {{ nombreCultivo.toLowerCase() }}. Si es un fitosanitario, elígelo de la lista: si no sale, no está autorizado para este cultivo.</p>
      <p v-if="datos" class="ci-nota">Registro de Productos Fitosanitarios del Ministerio de Agricultura, datos del {{ fechaTxt(datos.fecha) }}. Manda la etiqueta del producto.</p>
    </template>
    <p v-else-if="esFito && !cultivo" class="ci-nota">Elige primero el cultivo y te digo qué productos están autorizados y a qué dosis.</p>

    <!-- Abono: nutrientes que aporta -->
    <p v-if="x.tipo === 'abono' && nutrientes" class="ci-ficha">Aporta por hectárea <strong>{{ kg(nutrientes.N) }} de N</strong>, {{ kg(nutrientes.P) }} de P₂O₅ y {{ kg(nutrientes.K) }} de K₂O.</p>
    <p v-else-if="x.tipo === 'abono' && x.producto && dosis > 0 && x.unidad === 'kg/ha'" class="ci-nota">Pon la riqueza en el nombre (p. ej. «8-15-15» o «urea 46») y te calculo el nitrógeno que aporta.</p>
    <p v-if="total" class="ci-nota">En {{ superficieHa }} ha: <strong>{{ total }}</strong></p>
  </div>
</template>

<script>
import { ref, computed, watch } from 'vue'
import { cargarFito, PARA, buscarProducto, etiquetaProducto, unidadApp, aporte } from './fito'

const UNIDADES = ['kg/ha', 'l/ha', 'g/ha', 'cc/ha', '%', 'l/hl', 'ml/hl', 'g/hl', 'kg/hl']
const UD_TOTAL = { 'kg/ha': 'kg', 'l/ha': 'l', 'g/ha': 'g', 'cc/ha': 'cc' }
let ids = 0
const parseDosis = (s) => { const t = String(s ?? '').trim().replace(/\s/g, ''); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) }
const fmt = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: v < 10 ? 2 : 0 })

export default {
  name: 'CampoInsumo',
  props: {
    x: { type: Object, required: true },
    cultivo: { type: String, default: null },
    nombreCultivo: { type: String, default: '' },
    superficieHa: { type: [String, Number], default: '' }
  },
  emits: ['cambio', 'quitar'],
  setup(props, { emit }) {
    const listaId = `ci-lista-${++ids}`
    const datos = ref(null)
    watch(() => props.cultivo, async (c) => { datos.value = await cargarFito(c) }, { immediate: true })
    const esFito = computed(() => props.x.tipo !== 'abono')
    const para = computed(() => PARA[props.x.tipo] || null)
    const sirve = (u) => !para.value || para.value.includes(u.para)
    const opciones = computed(() => (datos.value?.productos || []).filter(p => p.usos.some(sirve)))
    const producto = computed(() => (esFito.value ? buscarProducto(datos.value, props.x.producto) : null))
    const usosDelTipo = computed(() => (producto.value?.usos || []).filter(sirve))
    const usosVisibles = computed(() => (usosDelTipo.value.length ? usosDelTipo.value : producto.value?.usos || []).slice(0, 6))
    const usosOcultos = computed(() => (producto.value?.usos.length || 0) - usosVisibles.value.length)
    const dosis = computed(() => parseDosis(props.x.dosis))
    const rango = (u) => (u.min !== null && u.max !== null && u.min !== u.max ? `${fmt(u.min)}–${fmt(u.max)} ${u.unidad}` : u.max !== null ? `${fmt(u.max)} ${u.unidad}` : u.unidad || 'dosis en la etiqueta')

    // Dosis: se compara con los usos de la misma unidad (la más alta autorizada para este cultivo)
    const fueraDeDosis = computed(() => {
      if (!producto.value || !(dosis.value > 0)) return ''
      const us = (usosDelTipo.value.length ? usosDelTipo.value : producto.value.usos).filter(u => unidadApp(u.unidad) === props.x.unidad && u.max !== null)
      if (!us.length) return ''
      const max = Math.max(...us.map(u => u.max))
      const min = Math.min(...us.map(u => u.min ?? u.max))
      if (dosis.value > max) return `${fmt(dosis.value)} ${props.x.unidad} pasa de la dosis máxima autorizada en ${props.nombreCultivo.toLowerCase()} (${fmt(max)} ${props.x.unidad}).`
      if (dosis.value < min) return `${fmt(dosis.value)} ${props.x.unidad} está por debajo de la dosis mínima de la etiqueta (${fmt(min)} ${props.x.unidad}).`
      return ''
    })

    function alEscribir() {
      const p = producto.value
      if (p) {
        props.x.producto = p.nombre
        props.x.registro = p.registro
        const u = unidadApp((usosDelTipo.value[0] || p.usos[0])?.unidad)
        if (u) props.x.unidad = u
      } else props.x.registro = null
      emit('cambio')
    }
    const cambio = () => emit('cambio')

    const nutrientes = computed(() => (props.x.tipo === 'abono' ? aporte(props.x.producto, dosis.value, props.x.unidad) : null))
    const kg = (v) => `${fmt(v)} kg`
    const total = computed(() => {
      const has = Number(String(props.superficieHa || '').replace(/\./g, '').replace(',', '.'))
      const u = UD_TOTAL[props.x.unidad]
      return u && dosis.value > 0 && has > 0 ? `${fmt(dosis.value * has)} ${u}${u === 'kg' && dosis.value * has >= 1000 ? ` (${fmt(dosis.value * has / 1000)} t)` : ''}` : ''
    })
    const fechaTxt = (f) => (f ? new Date(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '')

    return { UNIDADES, listaId, datos, esFito, opciones, producto, usosVisibles, usosOcultos, fueraDeDosis, dosis, rango, alEscribir, cambio, nutrientes, kg, total, fechaTxt, etiquetaProducto }
  }
}
</script>

<style scoped>
.ci { border-top: 1px dashed var(--border-primary); padding-top: 8px; margin-top: 8px; }
.ci-fila { display: flex; gap: 8px; align-items: flex-end; flex-wrap: wrap; }
.ci-field { display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0; font-size: 15px; color: var(--text-secondary); }
.ci-field.ancho { flex: 1 1 100%; }
.ci-field input, .ci-field select { min-height: 48px; padding: 0 12px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; font-size: 17px; width: 100%; box-sizing: border-box; }
.ci-quitar { min-height: 48px; border: 0; background: none; color: var(--falla, #c62828); font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
.ci-ficha { margin: 10px 0 0; padding: 10px 12px; border-radius: 12px; background: #e8f5e9; color: #1b5e20; font-size: 15px; }
.ci-ficha.mal { background: #fff3e0; color: #8a4b00; }
.ci-ficha p { margin: 0 0 6px; }
.ci-ficha ul { margin: 0; padding-left: 18px; }
.ci-ficha li { margin-bottom: 6px; }
.ci-ficha details { font-size: 14px; color: var(--text-secondary); }
.ci-ficha summary { cursor: pointer; font-weight: 600; }
.ci-aviso { margin: 8px 0 0; color: #8a4b00; font-weight: 600; font-size: 15px; }
.ci-nota { margin: 6px 0 0; color: var(--text-secondary); font-size: 13px; }
</style>
