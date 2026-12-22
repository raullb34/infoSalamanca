import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createBootstrap } from 'bootstrap-vue-next'
import App from './App.vue'
import {Tabs, Tab} from 'vue3-tabs-component';

// Importar estilos de Bootstrap
import 'bootstrap/dist/css/bootstrap.css'
import 'bootstrap-vue-next/dist/bootstrap-vue-next.css'

// Importar sistema de temas (DEBE IR ANTES de otros estilos)
import './styles/themes.css'

// Importar estilos globales para eliminar subrayados y puntos
import './styles/global-overrides.css'

// Layout general (barra superior, paneles y mapa). Va el último para mandar sobre el resto
import './styles/layout.css'

// Crear instancia de Pinia
const pinia = createPinia()

// Crear aplicación Vue
const app = createApp(App)

// Usar Pinia y Bootstrap Vue
app.use(pinia)
app.use(createBootstrap())

// El texto de la portada que sirve el servidor (backend/src/routes/pagina.js): Vue vacía #app al montar, así que se
// guarda antes y PortadaTexto.vue lo pone debajo del mapa
app.provide('textoPortada', document.getElementById('portada')?.innerHTML || '')

// Montar la aplicación
app.component('tabs', Tabs).component('tab', Tab).mount('#app')
