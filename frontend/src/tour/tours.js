// Recorridos de la web. El motor está en ./tour.js; las acciones (ctx) las da App.vue:
//   ctx.getState() / ctx.restoreState(s)        estado del mapa (categoría, filtro, pueblo abierto, vista)
//   ctx.demo({ category, weather, town })        lo que enseña cada paso
//   ctx.map()                                    el mapa 2D (approach, focusTown, getView, setView)
//   ctx.hasNewsletter() / ctx.openNewsletter()   la agenda semanal (newsletter y canal)
// Para añadir un tutorial de contexto: defineTour({ id, steps: [...] }) y startTour(id) donde toque.
import { defineTour } from './tour'

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const wait = (ms) => new Promise(r => setTimeout(r, reduceMotion() ? 0 : ms))
const visible = (el) => (el && el.getClientRects().length ? el : null)

// Un pueblo real para el paso 3: La Alberca (conjunto histórico, con fotos, monumentos y tiempo)
const DEMO_TOWN = { id: '37010', name: 'La Alberca' }

export const welcomeTour = defineTour({
  id: 'welcome',
  snapshot: (ctx) => ctx.getState(),
  restore: (ctx, snap) => ctx.restoreState(snap),
  steps: [
    {
      id: 'mapa',
      icon: 'map',
      title: 'Salamanca, como nunca la habías visto.',
      text: 'Descubre toda la información de nuestra provincia en un mismo lugar.',
      target: null,
      dim: 0.12,
      async enter(ctx, { direction }) {
        await ctx.demo({ category: null, weather: false, town: null, view: 'initial' })
        if (direction > 0 && !reduceMotion()) ctx.map()?.approach?.() // sin esperar: la tarjeta sale a la vez
      }
    },
    {
      id: 'categorias',
      icon: 'layers',
      title: '¿Qué quieres descubrir?',
      text: 'Explora Salamanca a través de sus diferentes categorías de información.',
      target: () => [document.querySelector('.category-bar .chip-row'), visible(document.querySelector('.category-bar .filter-tray'))],
      padding: 6,
      radius: 18,
      dim: 0.32,
      async enter(ctx) {
        // Se activa «Tiempo» y su capa: el mapa se llena de iconos, uno a uno
        await ctx.demo({ category: 'tiempo', weather: true, town: null, view: 'initial' })
        document.querySelector('.category-bar .chip.active')?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' })
        await wait(250)
      }
    },
    {
      id: 'lugar',
      icon: 'pin',
      title: 'Cada lugar tiene algo que contar.',
      text: 'Pulsa sobre cualquier municipio o punto de interés para descubrir todo lo que esconde.',
      target: () => visible(document.querySelector('#sidebar.open')),
      placement: 'left-end',
      padding: 0,
      radius: 20,
      dim: 0.3,
      async enter(ctx) {
        await ctx.demo({ category: 'tiempo', weather: true, town: DEMO_TOWN })
        await wait(380) // la ficha se abre y el mapa cambia de tamaño
        ctx.map()?.focusTown?.(DEMO_TOWN.id, { maxZoom: 3.2 })
        await wait(300)
      }
    },
    {
      id: 'buscar',
      icon: 'search',
      title: 'Encuentra lo que buscas.',
      text: 'Localiza municipios, lugares y servicios en segundos.',
      target: '.search-container',
      padding: 6,
      radius: 16,
      dim: 0.45,
      async enter(ctx) {
        await ctx.demo({ category: 'tiempo', weather: true, town: null, view: 'initial' })
        await wait(200)
      }
    },
    {
      id: 'novedades',
      icon: 'mail',
      title: 'No te pierdas nada.',
      text: '¿Quieres estar al día de las novedades de InfoSalamanca? Únete a nuestra newsletter, contacta con nosotros y forma parte del proyecto.',
      target: () => visible(document.querySelector('.dfab-btn')),
      padding: 8,
      radius: 999,
      dim: 0.45,
      primary: 'Empezar a explorar',
      cta: { label: 'Unirme a la newsletter', when: (ctx) => ctx.hasNewsletter(), run: (ctx) => ctx.openNewsletter() },
      async enter(ctx) {
        // Ya se ha enseñado la agenda: el aviso del botón (DifusionFab) no hace falta
        try { localStorage.setItem('infosalamanca.agendaHint', '1') } catch { /* navegación privada */ }
        await ctx.demo({ category: 'tiempo', weather: true, town: null })
      }
    }
  ]
})

// Tutorial de contexto: la primera vez que se enciende «El tiempo en los pueblos»
export const weatherTip = defineTour({
  id: 'tiempo-capa',
  snapshot: (ctx) => ctx.getState(),
  restore: (ctx, snap) => ctx.restoreState(snap),
  steps: [
    {
      id: 'tiempo',
      icon: 'cloud',
      title: 'El tiempo, pueblo a pueblo',
      text: 'Cada icono es la predicción para esta hora. Acércate y verás más pueblos; un punto verde junto a la temperatura indica que está medida en una estación del propio pueblo.',
      target: () => visible(document.querySelector('.category-bar .filter-tray')),
      padding: 6,
      radius: 18,
      dim: 0.18,
      primary: 'Entendido',
      async enter(ctx) {
        await ctx.demo({ category: 'tiempo', weather: true })
        await wait(200)
      }
    }
  ]
})
