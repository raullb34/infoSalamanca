// Instalar «Mi campo» en el teléfono. Chrome y Edge en Android avisan con `beforeinstallprompt` (hay que guardarlo al
// arrancar para poder abrirlo desde un botón). En el iPhone no hay aviso: se instala desde Compartir en Safari.
import { reactive } from 'vue'

const ua = navigator.userAgent
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true

export const instalar = reactive({
  evento: null,
  instalada: standalone(),
  ios: /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1),
  oculto: localStorage.getItem('campo-instalar-oculto') === '1'
})

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalar.evento = e })
window.addEventListener('appinstalled', () => { instalar.instalada = true; instalar.evento = null })

// Abre el aviso del navegador; si no lo hay, el que llama enseña los pasos a mano
export async function pedirInstalar() {
  if (!instalar.evento) return false
  instalar.evento.prompt()
  const { outcome } = await instalar.evento.userChoice
  instalar.evento = null
  if (outcome === 'accepted') instalar.instalada = true
  return true
}

export function ocultarInstalar() {
  instalar.oculto = true
  try { localStorage.setItem('campo-instalar-oculto', '1') } catch { /* sin almacenamiento */ }
}
