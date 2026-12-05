// Cliente del área privada «Mi explotación» (API /api/cuaderno). Misma web, así que la sesión va en su cookie
// (httpOnly: este código no la ve). Las escrituras llevan la cabecera X-Cuaderno que pide el servidor.
//
// Partes sin conexión: se guardan en este dispositivo (localStorage, por usuario y explotación) con un identificador
// fijo y se envían cuando vuelve la red. El servidor reconoce ese identificador, así que un reintento no duplica el
// parte. Estados de sincronización: local → pendiente → guardado (o conflicto/error con su motivo).
import { reactive } from 'vue'

const BASE = '/api/cuaderno'

export class CuadernoError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data }
}

// ¿Lo último que se ha leído viene de lo guardado en el teléfono porque no hay red? (lo marca el service worker de /campo/)
export const red = reactive({ sinConexion: false })

async function call(path, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: 'same-origin',
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { 'X-Cuaderno': '1' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  } catch {
    red.sinConexion = true
    throw new CuadernoError('Sin conexión', 0)
  }
  if (method === 'GET') red.sinConexion = res.headers.get('x-offline') === '1'
  else red.sinConexion = false
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new CuadernoError(data.error || `Error ${res.status}`, res.status, data)
  return data
}

export const api = {
  cuenta: () => call('/cuenta'),
  registrar: (d) => call('/cuenta/registro', { method: 'POST', body: d }),
  entrar: (d) => call('/cuenta/entrar', { method: 'POST', body: d }),
  salir: () => call('/cuenta/salir', { method: 'POST', body: {} }),
  formas: () => call('/cuenta/formas'),
  google: (credencial) => call('/cuenta/google', { method: 'POST', body: { credencial } }),
  facebook: (token) => call('/cuenta/facebook', { method: 'POST', body: { token } }),
  huellaOpciones: (d = {}) => call('/cuenta/huella/opciones', { method: 'POST', body: d }),
  huellaCrear: (d) => call('/cuenta/huella/crear', { method: 'POST', body: d }),
  huellaEntrarOpciones: () => call('/cuenta/huella/entrar/opciones', { method: 'POST', body: {} }),
  huellaEntrar: (d) => call('/cuenta/huella/entrar', { method: 'POST', body: d }),
  quitarHuella: (id) => call(`/cuenta/huella/${id}`, { method: 'DELETE' }),
  explotaciones: () => call('/explotaciones'),
  crearExplotacion: (d) => call('/explotaciones', { method: 'POST', body: d }),
  recintos: (e) => call(`/explotaciones/${e}/recintos`),
  ponerMiembro: (e, d) => call(`/explotaciones/${e}/miembros`, { method: 'POST', body: d }),
  quitarMiembro: (e, u) => call(`/explotaciones/${e}/miembros/${u}`, { method: 'DELETE' }),
  fincas: (e) => call(`/explotaciones/${e}/fincas`),
  crearFinca: (e, d) => call(`/explotaciones/${e}/fincas`, { method: 'POST', body: d }),
  guardarRecinto: (e, d) => call(`/explotaciones/${e}/recintos`, { method: 'POST', body: d }),
  editarRecinto: (e, r, d) => call(`/explotaciones/${e}/recintos/${r}`, { method: 'PATCH', body: d }),
  cultivos: (e, campaña) => call(`/explotaciones/${e}/cultivos${campaña ? `?campaña=${campaña}` : ''}`),
  crearCultivo: (e, d) => call(`/explotaciones/${e}/cultivos`, { method: 'POST', body: d }),
  operaciones: (e) => call(`/explotaciones/${e}/operaciones`),
  operacion: (e, id) => call(`/explotaciones/${e}/operaciones/${id}`),
  crearOperacion: (e, d) => call(`/explotaciones/${e}/operaciones`, { method: 'POST', body: d }),
  rectificar: (e, id, d) => call(`/explotaciones/${e}/operaciones/${id}/rectificar`, { method: 'POST', body: d }),
  evaluar: (e, id, d) => call(`/explotaciones/${e}/operaciones/${id}/evaluacion`, { method: 'POST', body: d }),
  cuaderno: (e, campaña) => call(`/explotaciones/${e}/cuaderno?campaña=${campaña}`),
  // Mis dispositivos
  sesiones: () => call('/cuenta/sesiones'),
  cerrarSesion: (id) => call(`/cuenta/sesiones/${id}`, { method: 'DELETE' }),
  // Plan PAC por campaña (las pasadas son el historial)
  catalogoCultivos: () => call('/catalogo/cultivos'),
  partesCompartidas: () => call('/cuenta/partes-compartidas'),
  plan: (e, campaña) => call(`/explotaciones/${e}/planes/${campaña}`),
  guardarLineaPlan: (e, campaña, id, d) => call(`/explotaciones/${e}/planes/${campaña}/lineas/${id}`, { method: 'PUT', body: d }),
  borrarLineaPlan: (e, campaña, id, version) => call(`/explotaciones/${e}/planes/${campaña}/lineas/${id}?version=${version}`, { method: 'DELETE' }),
  guardarEcorregimenes: (e, campaña, d) => call(`/explotaciones/${e}/planes/${campaña}/ecorregimenes`, { method: 'PUT', body: d }),
  // Contadores de agua (libro de lecturas)
  contadores: (e) => call(`/explotaciones/${e}/contadores`),
  crearContador: (e, d) => call(`/explotaciones/${e}/contadores`, { method: 'POST', body: d }),
  editarContador: (e, c, d) => call(`/explotaciones/${e}/contadores/${c}`, { method: 'PATCH', body: d }),
  borrarContador: (e, c) => call(`/explotaciones/${e}/contadores/${c}`, { method: 'DELETE' }),
  guardarLectura: (e, c, d) => call(`/explotaciones/${e}/contadores/${c}/lecturas`, { method: 'POST', body: d }),
  borrarLectura: (e, c, l) => call(`/explotaciones/${e}/contadores/${c}/lecturas/${l}`, { method: 'DELETE' }),
  csvUrl: (e, campaña) => `${BASE}/explotaciones/${e}/cuaderno.csv?campaña=${campaña}`,
  pdfUrl: (e, campaña) => `${BASE}/explotaciones/${e}/cuaderno.pdf?campaña=${campaña}`
}

// ---------- Sesión compartida por la pantalla ----------
export const sesion = reactive({ usuario: null, comprobada: false })
export async function comprobarSesion() {
  try { sesion.usuario = (await api.cuenta()).usuario } catch { /* sin red o sin cuaderno: sigue el visor */ }
  sesion.comprobada = true
  return sesion.usuario
}

// ---------- Cola de partes sin conexión ----------
const qKey = (userId) => `cuaderno-cola-${userId}`
const readQ = (userId) => { try { return JSON.parse(localStorage.getItem(qKey(userId)) || '[]') } catch { return [] } }
const writeQ = (userId, q) => { try { localStorage.setItem(qKey(userId), JSON.stringify(q)) } catch { /* sin almacenamiento */ } }
export const cola = reactive({ items: [] })
export const cargarCola = (userId) => { cola.items = userId ? readQ(userId) : []; return cola.items }

// Identificador estable del parte (el mismo en todos los reintentos)
export const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`)

/**
 * Guarda un parte: primero en el dispositivo y luego intenta enviarlo. Si no hay red, queda pendiente.
 * → { estado: 'guardado' | 'pendiente' | 'error', operacion?, error? }
 */
export async function guardarParte(userId, explotacionId, parte) {
  const item = { id: parte.id, explotacionId, parte, estado: 'pendiente', intentos: 0, creado: new Date().toISOString() }
  const q = readQ(userId).filter(x => x.id !== parte.id)
  q.push(item)
  writeQ(userId, q)
  cola.items = q
  return enviarUno(userId, item)
}

async function enviarUno(userId, item) {
  item.intentos++
  try {
    const operacion = await api.crearOperacion(item.explotacionId, item.parte)
    writeQ(userId, readQ(userId).filter(x => x.id !== item.id))
    cola.items = readQ(userId)
    return { estado: 'guardado', operacion }
  } catch (e) {
    const q = readQ(userId)
    const it = q.find(x => x.id === item.id)
    if (it) {
      it.intentos = item.intentos
      // Sin red: sigue pendiente. Rechazado por el servidor: se queda con el motivo para corregirlo
      it.estado = e.status === 0 ? 'pendiente' : 'error'
      it.error = e.status === 0 ? null : e.message
      writeQ(userId, q)
      cola.items = q
    }
    return { estado: e.status === 0 ? 'pendiente' : 'error', error: e.message }
  }
}

// Reintenta todo lo pendiente (al volver la red o al abrir la pantalla)
export async function sincronizar(userId) {
  if (!userId) return []
  const results = []
  for (const it of readQ(userId).filter(x => x.estado === 'pendiente')) results.push(await enviarUno(userId, it))
  return results
}

export const descartarDeCola = (userId, id) => { writeQ(userId, readQ(userId).filter(x => x.id !== id)); cola.items = readQ(userId) }

// ---------- Presentación ----------
const nf = (v, d) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })
export const ha = (m2, d = 2) => (m2 === null || m2 === undefined ? '—' : `${nf(m2 / 10000, d)} ha`)
export const kg = (v, d = 1) => (v === null || v === undefined ? 'desconocido' : `${nf(v, d)} kg`)
export const PROCEDENCIA = {
  oficial: { label: 'Oficial', title: 'Importado de una fuente oficial (SIGPAC)' },
  usuario: { label: 'Declarado', title: 'Lo has declarado tú' },
  dispositivo: { label: 'Medido', title: 'Observado por el dispositivo (GPS o croquis en el mapa)' },
  historial: { label: 'Propuesto', title: 'Propuesto a partir del historial' },
  calculado: { label: 'Calculado', title: 'Calculado a partir de datos confirmados' }
}
export const UNIDADES_DOSIS = ['kg/ha', 't/ha', 'L/ha', 'm3/ha', 'kg', 't', 'L', 'm3']
// Dosis de fitosanitarios: por hectárea (campo), por peso del lote (semilla, poscosecha) o totales (instalación)
export const UNIDADES_FITO = { campo: ['L/ha', 'mL/ha', 'kg/ha', 'g/ha', 'L', 'kg'], semilla: ['mL/100kg', 'g/100kg', 'L/t', 'mL/t', 'kg/t', 'g/t', 'L', 'kg'], poscosecha: ['mL/t', 'L/t', 'g/t', 'kg/t', 'mL/100kg', 'g/100kg', 'L', 'kg'], instalacion: ['L', 'mL', 'kg', 'g'] }
export const SUBTIPOS_FITO = { campo: 'Tratamiento en campo', semilla: 'Semilla tratada', poscosecha: 'Poscosecha (lote)', instalacion: 'Instalación' }

// ---------- Siembra, riego, labores y cosecha (mismas claves que backend/src/services/cuaderno/labores.js) ----------
export const TIPOS_LABOR = { siembra: '🌱 Siembra', riego: '💧 Riego', labor: '🚜 Labor', cosecha: '🌾 Cosecha' }
export const CLASES_LABOR = {
  alzar: 'Alzar (vertedera)', subsolar: 'Subsolar', chisel: 'Chísel / cultivador pesado', gradear: 'Gradear', cultivador: 'Cultivador',
  rodillo: 'Pasar el rulo', rotovator: 'Fresadora (rotovator)', escarda: 'Escarda / binar', desbroce: 'Desbrozar', picar: 'Picar rastrojo',
  empacar: 'Empacar', otra: 'Otra labor'
}
export const SISTEMAS_RIEGO = { aspersion: 'Aspersión', pivot: 'Pívot', goteo: 'Goteo', gravedad: 'Gravedad / a manta', otro: 'Otro' }
export const DOSIS_SIEMBRA = ['kg/ha', 'semillas/m2', 'plantas/ha', 'kg']
export const VOLUMEN_RIEGO = { mm: 'mm (litros por m²)', 'm3/ha': 'm³ por hectárea', m3: 'm³ en total' }
