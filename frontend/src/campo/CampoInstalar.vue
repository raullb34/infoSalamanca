<template>
  <div v-if="!instalar.instalada && (tarjeta || !instalar.oculto)" class="ci" :class="{ tarjeta }">
    <div v-if="tarjeta">
      <p class="ci-txt"><span aria-hidden="true">📲</span> Instala «Mi campo» para abrirla desde la pantalla de inicio, como cualquier app.</p>
      <button type="button" class="ci-btn" @click="instalarApp">Instalar</button>
    </div>
    <div v-else class="ci-fila">
      <span class="ci-txt"><span aria-hidden="true">📲</span> Tenerla como app</span>
      <button type="button" class="ci-btn" @click="instalarApp">Instalar</button>
      <button type="button" class="ci-no" aria-label="Ahora no" title="Ahora no" @click="ocultarInstalar">✕</button>
    </div>
    <div v-if="pasos" class="ci-pasos" role="status">
      <template v-if="instalar.ios">
        <p><strong>En el iPhone:</strong> ábrela en <strong>Safari</strong>, toca el botón <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba, abajo en el centro) y luego <strong>«Añadir a pantalla de inicio»</strong>.</p>
      </template>
      <template v-else>
        <p><strong>En Android:</strong> toca el menú del navegador (<strong>⋮</strong>, arriba a la derecha) y luego <strong>«Instalar aplicación»</strong> o <strong>«Añadir a pantalla de inicio»</strong>.</p>
        <p>Si no aparece, ábrela en <strong>Chrome</strong>.</p>
      </template>
    </div>
  </div>
</template>

<script>
import { ref } from 'vue'
import { instalar, pedirInstalar, ocultarInstalar } from './instalar'

export default {
  name: 'CampoInstalar',
  // tarjeta: en «Cuenta», siempre (aunque se haya dicho «Ahora no» en el aviso)
  props: { tarjeta: { type: Boolean, default: false } },
  setup() {
    const pasos = ref(false)
    // Si el navegador ofrece su aviso, se abre; si no (iPhone, o ya lo rechazó), se explican los pasos
    async function instalarApp() { if (!(await pedirInstalar())) pasos.value = true }
    return { instalar, pasos, instalarApp, ocultarInstalar }
  }
}
</script>

<style scoped>
.ci { padding: 10px 12px; border-radius: 14px; background: var(--bg-primary); color: var(--text-primary); box-shadow: 0 1px 6px rgba(0, 0, 0, 0.3); }
.ci.tarjeta { padding: 16px; box-shadow: none; border: 1px solid var(--border-primary); border-radius: 16px; }
.ci-txt { margin: 0 0 10px; font-size: 15px; }
.ci-fila { display: flex; gap: 8px; align-items: center; }
.ci-fila .ci-txt { flex: 1; margin: 0; font-weight: 600; }
.ci:not(.tarjeta) { padding: 6px 6px 6px 12px; border-radius: 24px; }
.ci:not(.tarjeta) .ci-btn { min-height: 38px; border-radius: 19px; padding: 0 14px; }
.ci-btn { min-height: 44px; padding: 0 18px; border: 0; border-radius: 12px; background: var(--primary-color); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.ci-no { width: 38px; min-height: 38px; border: 0; background: none; color: var(--text-secondary); font: inherit; font-size: 18px; cursor: pointer; }
.ci-pasos { margin-top: 10px; padding: 10px; border-radius: 10px; background: var(--bg-secondary); font-size: 15px; }
.ci-pasos p { margin: 0 0 6px; }
</style>
