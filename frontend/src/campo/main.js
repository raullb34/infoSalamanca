// «Mi campo» (/campo/): app instalable con mis tierras, el plan de la PAC de cada una y su comprobación.
// Usa la misma cuenta y la misma API que «Mi explotación» del visor (/api/cuaderno): misma web, misma sesión.
import { createApp } from 'vue'
import './instalar' // el aviso de instalar llega pronto: hay que estar escuchando antes de montar
import CampoApp from './CampoApp.vue'

createApp(CampoApp).mount('#campo')

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/campo/sw.js', { scope: '/campo/' }).catch(() => {})
