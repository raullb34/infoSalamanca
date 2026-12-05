// Contadores de agua de riego: el «libro de control» con todas las lecturas y el volumen gastado cada año.
//
// La Confederación Hidrográfica del Duero pide anotar todas las lecturas del contador y comunicar cada año el volumen
// captado el año anterior (en m³). Aquí se guardan las lecturas tal como las marca el contador (en m³ o en litros,
// según el aparato) y se calcula lo gastado entre lecturas y por año natural.
//
// Un contador puede regar varias tierras (recintoIds). Colección `contadores`, uno por aparato, con sus lecturas dentro.
// Varios teléfonos: el documento lleva `version`; las lecturas llevan un id fijo, así que reintentar no las duplica.
const { newId } = require('./store')

const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra })
const UNIDADES = ['m3', 'litros']
const texto = (x, n) => (x === undefined || x === null || x === '' ? null : String(x).trim().slice(0, n) || null)
const FECHA = /^\d{4}-\d{2}-\d{2}$/
const aM3 = (v, unidad) => (unidad === 'litros' ? v / 1000 : v)
const red = (v) => Math.round(v * 1000) / 1000

/**
 * Lo gastado: entre cada lectura y la anterior, y por año natural (lo de un tramo que cruza el 1 de enero se reparte
 * por días). Si una lectura es menor que la anterior (contador cambiado o que ha dado la vuelta), ese tramo no se
 * cuenta y se avisa.
 */
function consumos(contador) {
  const ls = [...(contador.lecturas || [])].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.creado || '').localeCompare(b.creado || ''))
  const tramos = []
  const porAño = {}
  const avisos = []
  const dia = (f) => Date.parse(`${f}T00:00:00Z`) / 86400000
  for (let i = 1; i < ls.length; i++) {
    const a = ls[i - 1]
    const b = ls[i]
    const dif = b.valor - a.valor
    if (dif < 0) {
      avisos.push(`La lectura del ${b.fecha} es menor que la del ${a.fecha}: si cambiaste el contador, ese tramo no se cuenta.`)
      tramos.push({ desde: a.fecha, hasta: b.fecha, m3: null })
      continue
    }
    const m3 = aM3(dif, contador.unidad)
    tramos.push({ desde: a.fecha, hasta: b.fecha, m3: red(m3) })
    // Reparto por años (por días) si el tramo cruza de año
    const d0 = dia(a.fecha)
    const d1 = dia(b.fecha)
    const sumar = (y, v) => { porAño[y] = red((porAño[y] || 0) + v) }
    if (d1 === d0) { sumar(Number(a.fecha.slice(0, 4)), m3); continue }
    for (let y = Number(a.fecha.slice(0, 4)); y <= Number(b.fecha.slice(0, 4)); y++) {
      const ini = Math.max(d0, dia(`${y}-01-01`))
      const fin = Math.min(d1, dia(`${y + 1}-01-01`))
      if (fin > ini) sumar(y, (m3 * (fin - ini)) / (d1 - d0))
    }
  }
  const ultima = ls[ls.length - 1] || null
  return { tramos, porAño, avisos, ultima, lecturas: ls.length }
}

function createService(store, { explotacionDe, now = () => new Date() }) {
  const deExpl = async (explId, id) => {
    const c = id ? await store.get('contadores', id) : null
    if (!c || c.explotacionId !== explId) throw fail(404, 'Ese contador no está en tu explotación')
    return c
  }
  const conResumen = (c) => ({ ...c, resumen: consumos(c) })

  async function recintosValidos(explId, ids) {
    if (!Array.isArray(ids)) return []
    const mios = new Set((await store.find('recintos', { explotacionId: explId })).map(r => r._id))
    const out = [...new Set(ids.map(String))]
    if (out.some(id => !mios.has(id))) throw fail(400, 'Alguna de esas tierras no está en tu explotación')
    return out
  }

  // Cambia el documento con control de versión (dos teléfonos a la vez: se vuelve a leer y aplicar)
  async function cambiar(explId, id, actor, fn) {
    for (let i = 0; i < 5; i++) {
      const c = await deExpl(explId, id)
      const patch = await fn(structuredClone(c))
      const r = await store.update('contadores', c._id, { ...patch, version: c.version + 1, actualizado: now().toISOString(), actualizadoPor: actor.id }, { version: c.version })
      if (r) return r
    }
    throw fail(409, 'El contador está cambiando desde otro dispositivo: vuelve a intentarlo')
  }

  async function listar(actor, explId) {
    await explotacionDe(actor, explId)
    return (await store.find('contadores', { explotacionId: explId })).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es')).map(conResumen)
  }

  async function crear(actor, explId, d = {}) {
    await explotacionDe(actor, explId, 'editar')
    const nombre = texto(d.nombre, 80)
    if (!nombre) throw fail(400, 'Ponle un nombre al contador (por ejemplo «Pozo de la Capona»)')
    const c = await store.insert('contadores', {
      explotacionId: explId, nombre, numeroSerie: texto(d.numeroSerie, 60), unidad: UNIDADES.includes(d.unidad) ? d.unidad : 'm3',
      recintoIds: await recintosValidos(explId, d.recintoIds), notas: texto(d.notas, 500), lecturas: [], version: 1, creado: now().toISOString(), creadoPor: actor.id
    })
    return conResumen(c)
  }

  async function editar(actor, explId, id, d = {}) {
    await explotacionDe(actor, explId, 'editar')
    const recintoIds = d.recintoIds !== undefined ? await recintosValidos(explId, d.recintoIds) : undefined
    const c = await cambiar(explId, id, actor, (c) => {
      if (d.version !== undefined && Number(d.version) !== c.version) throw fail(409, 'El contador se ha cambiado desde otro dispositivo', { conflicto: { actual: conResumen(c) } })
      const patch = {}
      if (d.nombre !== undefined) { patch.nombre = texto(d.nombre, 80); if (!patch.nombre) throw fail(400, 'El contador necesita un nombre') }
      if (d.numeroSerie !== undefined) patch.numeroSerie = texto(d.numeroSerie, 60)
      if (d.notas !== undefined) patch.notas = texto(d.notas, 500)
      if (recintoIds !== undefined) patch.recintoIds = recintoIds
      if (d.unidad !== undefined) {
        if (!UNIDADES.includes(d.unidad)) throw fail(400, 'Unidad no válida')
        if (d.unidad !== c.unidad && c.lecturas.length) throw fail(400, 'Con lecturas apuntadas no se puede cambiar la unidad')
        patch.unidad = d.unidad
      }
      return patch
    })
    return conResumen(c)
  }

  async function borrar(actor, explId, id) {
    await explotacionDe(actor, explId, 'editar')
    await deExpl(explId, id)
    await store.remove('contadores', id)
    return { ok: true }
  }

  // Apunta (o corrige) una lectura. El id lo pone el teléfono: reintentar no duplica.
  async function guardarLectura(actor, explId, id, d = {}) {
    await explotacionDe(actor, explId, 'editar')
    if (!FECHA.test(String(d.fecha || ''))) throw fail(400, 'Pon la fecha de la lectura')
    if (d.fecha > now().toISOString().slice(0, 10)) throw fail(400, 'La fecha de la lectura no puede ser de un día que no ha llegado')
    const valor = Number(d.valor)
    if (!Number.isFinite(valor) || valor < 0 || valor > 1e12) throw fail(400, 'Pon lo que marca el contador')
    const lid = texto(d.id, 64) || newId()
    let guardada
    const c = await cambiar(explId, id, actor, (c) => {
      const i = c.lecturas.findIndex(l => l.id === lid)
      guardada = { id: lid, fecha: d.fecha, valor, notas: texto(d.notas, 300), creado: i >= 0 ? c.lecturas[i].creado : now().toISOString(), por: actor.id }
      if (i >= 0) c.lecturas[i] = guardada
      else c.lecturas.push(guardada)
      return { lecturas: c.lecturas }
    })
    return { lectura: guardada, contador: conResumen(c) }
  }

  async function borrarLectura(actor, explId, id, lid) {
    await explotacionDe(actor, explId, 'editar')
    const c = await cambiar(explId, id, actor, (c) => {
      if (!c.lecturas.some(l => l.id === lid)) throw fail(404, 'Esa lectura ya no está')
      return { lecturas: c.lecturas.filter(l => l.id !== lid) }
    })
    return { contador: conResumen(c) }
  }

  return { listar, crear, editar, borrar, guardarLectura, borrarLectura }
}

module.exports = { createService, consumos }
