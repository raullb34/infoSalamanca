<template>
  <!-- Un anuncio de AdSense, discreto y al final de lo que se está leyendo. Solo sale si el servidor tiene
       ADSENSE_CLIENT y el id de este bloque; el script de Google no se carga hasta que el hueco va a verse.
       Si Google no tiene anuncio para el hueco, desaparece. -->
  <aside v-if="cfg" ref="box" class="ad" aria-label="Publicidad">
    <span class="ad-label">Publicidad · <a href="/privacidad.html" target="_blank" rel="noopener">Privacidad</a></span>
    <ins
      v-if="shown"
      ref="ins"
      class="adsbygoogle"
      style="display: block"
      :data-ad-client="cfg.client"
      :data-ad-slot="cfg.slot"
      data-ad-format="auto"
      data-full-width-responsive="true"
    ></ins>
  </aside>
</template>

<script>
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { apiService } from '../services/apiService'

let scriptPromise = null
function loadAdsense(client) {
  scriptPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.async = true
    s.crossOrigin = 'anonymous'
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`
    s.onload = resolve
    s.onerror = reject // bloqueador de anuncios: no pasa nada, el hueco se queda vacío y se oculta
    document.head.appendChild(s)
  })
  return scriptPromise
}

export default {
  name: 'AdSlot',
  props: {
    hueco: { type: String, required: true } // 'ficha' | 'carteles' (ADSENSE_SLOT_FICHA, ADSENSE_SLOT_CARTELES)
  },
  setup(props) {
    const cfg = ref(null)
    const box = ref(null)
    const ins = ref(null)
    const shown = ref(false)
    let io = null

    async function show() {
      shown.value = true
      await nextTick()
      try {
        await loadAdsense(cfg.value.client)
        ;(window.adsbygoogle = window.adsbygoogle || []).push({})
      } catch {
        cfg.value = null // bloqueador o sin red: fuera el hueco entero, etiqueta incluida
      }
    }

    onMounted(async () => {
      const { anuncios } = await apiService.getSitio()
      const slotId = anuncios?.slots?.[props.hueco]
      if (!anuncios?.client || !slotId) return
      cfg.value = { client: anuncios.client, slot: slotId }
      await nextTick()
      if (!box.value) return
      if (!('IntersectionObserver' in window)) return show()
      io = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting)) { io.disconnect(); io = null; show() }
      }, { rootMargin: '200px' })
      io.observe(box.value)
    })
    onBeforeUnmount(() => io?.disconnect())

    return { cfg, box, ins, shown }
  }
}
</script>

<style scoped>
.ad {
  margin: 18px 0 8px;
  padding-top: 10px;
  border-top: 1px solid var(--border-primary);
}
/* Sin anuncio para este hueco (o con bloqueador): fuera, sin dejar un hueco en blanco */
.ad:has(ins[data-ad-status="unfilled"]) { display: none; }
.ad-label {
  display: block;
  margin-bottom: 6px;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-secondary);
}
.ad-label a { color: inherit; }
.adsbygoogle { min-height: 90px; }
</style>
