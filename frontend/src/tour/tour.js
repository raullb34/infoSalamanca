// Recorridos guiados (onboarding y tutoriales de contexto), declarativos y reutilizables.
//
//   defineTour({ id, steps, snapshot?, restore? })   → registra un recorrido
//   startTour(id, { force })                          → lo empieza (si no está hecho, o siempre con force)
//   provideTourContext(ctx)                           → acciones de la app que usan los pasos (App.vue)
//
// Cada paso: { id, title, text, icon, target, padding, radius, dim, enter(ctx, { direction }), leave(ctx, …),
//              cta: { label, run(ctx) }, primary }
//   - target: selector CSS, elemento, lista de ellos (se resalta lo que ocupan juntos) o función que los
//     devuelve; sin target, la tarjeta va sola, sin foco.
//   - enter/leave preparan y deshacen lo que enseña el paso (abrir una capa, mover el mapa…).
// Al terminar o saltarlo se marca como hecho (localStorage) y se llama a restore(ctx, snapshot) con lo que
// devolvió snapshot(ctx) al empezar: el mapa vuelve a como estaba.
import { reactive } from 'vue'

const KEY = (id) => `infosalamanca.tour.${id}`
const tours = new Map()
let ctx = {}
let snap = null

export const tourState = reactive({
  tour: null, // recorrido en curso
  index: 0,
  step: null,
  busy: false, // preparando el paso (la tarjeta espera)
  direction: 1
})

export function provideTourContext(c) { ctx = c }
export function defineTour(def) { tours.set(def.id, def); return def }

export function tourDone(id) {
  try { return localStorage.getItem(KEY(id)) === 'done' } catch { return true } // sin almacenamiento: no insistir
}
function markDone(id) {
  try { localStorage.setItem(KEY(id), 'done') } catch { /* navegación privada */ }
}

export async function startTour(id, { force = false } = {}) {
  const t = tours.get(id)
  if (!t || tourState.tour || (!force && tourDone(id))) return false
  tourState.tour = t
  // Visto en cuanto sale (no al terminarlo): si se recarga o se cierra la pestaña a medias, no vuelve.
  // Para repetirlo, el botón «?» del mapa (force)
  markDone(id)
  document.documentElement.dataset.tour = id
  try { snap = await t.snapshot?.(ctx) } catch { snap = null }
  await go(0, 1)
  return true
}

let goToken = 0
async function go(i, direction) {
  const t = tourState.tour
  if (!t) return
  const token = ++goToken
  tourState.busy = true
  const prev = tourState.step
  try { await prev?.leave?.(ctx, { direction }) } catch (e) { console.warn('Recorrido:', e) }
  if (token !== goToken || tourState.tour !== t) return
  tourState.index = i
  tourState.direction = direction
  tourState.step = t.steps[i]
  try { await tourState.step.enter?.(ctx, { direction }) } catch (e) { console.warn('Recorrido:', e) }
  if (token === goToken) tourState.busy = false
}

export function nextStep() {
  const t = tourState.tour
  if (!t) return
  if (tourState.index < t.steps.length - 1) return go(tourState.index + 1, 1)
  return endTour('done')
}
export function prevStep() {
  if (tourState.tour && tourState.index > 0) return go(tourState.index - 1, -1)
}

// reason: 'done' | 'skip' | 'cta'
export async function endTour(reason = 'done') {
  const t = tourState.tour
  if (!t) return
  goToken++
  const step = tourState.step
  markDone(t.id)
  tourState.tour = null
  tourState.step = null
  tourState.busy = false
  delete document.documentElement.dataset.tour
  try { await step?.leave?.(ctx, { direction: 0, reason }) } catch { /* nada que deshacer */ }
  try { await t.restore?.(ctx, snap, { reason }) } catch (e) { console.warn('Recorrido:', e) }
  snap = null
}

export const tourActive = () => Boolean(tourState.tour)
export const tourContext = () => ctx
