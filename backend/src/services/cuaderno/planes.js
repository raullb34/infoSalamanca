// Plan PAC de cada campaña: qué va en cada tierra (cultivo, secano o regadío, ecorrégimen, seguro) y su evaluación
// con las reglas (reglas/pac.js). Las campañas pasadas se guardan igual, como «declarado»: son el historial que hace
// falta para comprobar la rotación.
//
// Un documento por explotación y campaña (colección `planes`), con una línea por cada parte de una tierra: una tierra
// (recinto) puede llevar varios cultivos, cada uno con sus hectáreas, y a veces solo se trabaja una parte.
//
// Una parte puede ser de otra persona (`titular`: { tipo: 'otro', nombre, userId?, codigo? }): se apunta para saber
// cómo está la tierra, pero no cuenta en mi PAC. Si se pone el código de persona de alguien que usa la app, a esa
// persona le sale la parte (con su dibujo) para añadirla a sus tierras; `origen` enlaza su línea con la mía.
//
// Varios teléfonos a la vez: cada línea lleva su `version`. Un cambio hecho sobre una versión vieja no pisa al otro:
// se responde 409 con la línea tal como está ahora, para elegir. El documento lleva además su propia versión para que
// dos cambios de líneas distintas a la vez no se pierdan (se reintenta).
const { newId } = require('./store')
const pac = require('./reglas/pac')
const { geometryArea, validGeometry } = require('./geo')

const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra })
const TOLERANCIA = 1.005
const ESPACIOS = ['barbecho', 'margen', 'no_cosechado', 'lindes']
const PRACTICAS = ['rotacion', 'siembra_directa']
const SEGURO = ['si', 'no', 'pensando']
// Lo que se piensa echar en esa parte (herbicida, abono…): producto y dosis por hectárea. Es el plan, no el cuaderno.
const TIPOS_INSUMO = ['herbicida', 'fungicida', 'insecticida', 'abono', 'otro']
const UNIDADES = ['kg/ha', 'l/ha', 'g/ha', 'cc/ha', '%', 'l/hl', 'ml/hl', 'g/hl', 'kg/hl']
function validarInsumos(xs) {
  if (xs === undefined || xs === null) return []
  if (!Array.isArray(xs) || xs.length > 20) throw fail(400, 'Lista de productos no válida')
  return xs.map(x => {
    const dosis = x?.dosis === null || x?.dosis === '' || x?.dosis === undefined ? null : Number(x.dosis)
    if (dosis !== null && !(dosis >= 0 && dosis <= 100000)) throw fail(400, 'Dosis no válida')
    return { id: texto(x?.id, 40) || null, tipo: TIPOS_INSUMO.includes(x?.tipo) ? x.tipo : 'otro', producto: texto(x?.producto, 80), registro: texto(x?.registro, 20), dosis, unidad: UNIDADES.includes(x?.unidad) ? x.unidad : 'kg/ha', momento: texto(x?.momento, 80) }
  }).filter(x => x.producto || x.dosis !== null)
}
const texto = (x, n) => (x === undefined || x === null || x === '' ? null : String(x).trim().slice(0, n) || null)

/**
 * @param explotacionDe  (actor, explId, accion) → { explotacion, roles }  (permisos de explotacion.js)
 */
function createService(store, { explotacionDe, now = () => new Date() }) {
  const campañaValida = (c) => {
    const n = Number(c)
    if (!Number.isInteger(n) || n < 2015 || n > 2100) throw fail(400, 'Campaña no válida')
    return n
  }

  async function leer(explId, campaña) {
    const [p] = await store.find('planes', { explotacionId: explId, campaña })
    return p || null
  }
  // Lee el plan (o lo crea vacío la primera vez que se escribe)
  async function leerOCrear(explId, campaña, actor) {
    const p = await leer(explId, campaña)
    if (p) return p
    try {
      return await store.insert('planes', { explotacionId: explId, campaña, ecorregimenes: {}, lineas: [], version: 1, creado: now().toISOString(), actualizadoPor: actor.id })
    } catch (err) {
      if (err.code === 11000) return leer(explId, campaña) // otro teléfono lo creó a la vez
      throw err
    }
  }

  // Aplica un cambio al documento con control de versión (si otro lo cambió entre medias, se vuelve a leer y aplicar)
  async function cambiar(explId, campaña, actor, fn) {
    for (let i = 0; i < 5; i++) {
      const p = await leerOCrear(explId, campaña, actor)
      const patch = await fn(structuredClone(p))
      const r = await store.update('planes', p._id, { ...patch, version: p.version + 1, actualizado: now().toISOString(), actualizadoPor: actor.id }, { version: p.version })
      if (r) return r
    }
    throw fail(409, 'El plan está cambiando desde otro dispositivo: vuelve a intentarlo')
  }

  async function recintosDe(explId) {
    return new Map((await store.find('recintos', { explotacionId: explId })).map(r => [r._id, r]))
  }

  // ---------- Lectura con evaluación ----------
  async function obtener(actor, explId, campañaIn) {
    const { explotacion } = await explotacionDe(actor, explId)
    const campaña = campañaValida(campañaIn)
    const recintos = await recintosDe(explId)
    const plan = (await leer(explId, campaña)) || { explotacionId: explId, campaña, ecorregimenes: {}, lineas: [], version: 0 }
    const previas = {}
    // Lo de otras personas no cuenta en mi PAC (ni en la rotación)
    const mia = (l) => !l.titular
    for (const c of [campaña - 1, campaña - 2]) previas[c] = ((await leer(explId, c))?.lineas || []).filter(mia)
    const ine = [...recintos.values()][0]?.ine || null
    const evaluacion = pac.evaluar({ ...plan, lineas: plan.lineas.filter(mia), ine }, previas)
    // Avisos que dependen del recinto (no de la regla): regadío sin coeficiente en el SIGPAC
    const avisosLinea = {}
    for (const l of plan.lineas.filter(mia)) {
      const r = recintos.get(l.recintoId)
      const a = []
      if (l.regimen === 'regadio' && r && !(r.regadio?.coeficiente > 0)) {
        a.push(`En el SIGPAC ${r.campaña} esta tierra no tiene coeficiente de regadío. Para declararla en regadío tiene que haberse regado en alguna de las tres campañas anteriores y tener concesión de agua o instalación de riego (RD 1048/2022, art. 32.2).`)
      }
      if (l.regimen === 'regadio' && l.concesionAgua === false) a.push('Sin concesión de agua ni instalación de riego no se puede declarar en regadío.')
      if (a.length) avisosLinea[l.id] = a
    }
    const propuesta = pac.proponer({ ...plan, lineas: plan.lineas.filter(mia), ine }, previas)
    return { plan, evaluacion, propuesta, avisosLinea, explotacion: { id: explotacion._id, nombre: explotacion.nombre }, campañas: await campañas(explId) }
  }

  async function campañas(explId) {
    return (await store.find('planes', { explotacionId: explId })).map(p => p.campaña).sort((a, b) => b - a)
  }

  // ---------- Una línea: una parte de una tierra con su cultivo ----------
  // Dibujo de la parte (opcional): tiene que caer dentro de la tierra; si lo hay, la superficie es la suya
  function validarGeometria(g, recinto) {
    if (g === undefined || g === null) return null
    if (!validGeometry(g)) throw fail(400, 'El dibujo de la parte no es una superficie válida')
    const pts = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat(2)
    if (pts.length > 5000) throw fail(400, 'El dibujo de la parte tiene demasiados puntos')
    const rp = recinto.geometria ? (recinto.geometria.type === 'Polygon' ? [recinto.geometria.coordinates] : recinto.geometria.coordinates).flat(2) : null
    if (rp) {
      const m = 0.0003 // ~25 m de margen
      const [x0, x1, y0, y1] = [Math.min(...rp.map(p => p[0])) - m, Math.max(...rp.map(p => p[0])) + m, Math.min(...rp.map(p => p[1])) - m, Math.max(...rp.map(p => p[1])) + m]
      if (pts.some(p => p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1)) throw fail(400, 'El dibujo de la parte se sale de la tierra')
    }
    return { type: g.type, coordinates: g.coordinates }
  }

  // ¿De quién es la parte? Solo se busca por código de persona (no por correo: no se puede tantear quién tiene cuenta)
  async function validarTitular(t, actor) {
    if (!t || t.tipo !== 'otro') return null
    const nombre = texto(t.nombre, 80)
    const c = String(t.codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (c) {
      if (c.length !== 6) throw fail(400, 'El código de persona tiene 6 letras y números (por ejemplo «K7P 3QM»)')
      const [u] = await store.find('usuarios', { codigo: c })
      if (!u) throw fail(400, 'No hay nadie con ese código de persona: compruébalo en su app, en «Cuenta»')
      if (u._id === actor.id) throw fail(400, 'Ese código es el tuyo: entonces la parte es tuya')
      return { tipo: 'otro', nombre: nombre || u.nombre || null, userId: u._id, codigo: c }
    }
    if (!nombre) throw fail(400, 'Pon de quién es esta parte (o su código de persona si usa la app)')
    return { tipo: 'otro', nombre, userId: null, codigo: null }
  }

  function validarLinea(d, recinto, otras) {
    const geometria = validarGeometria(d.geometria, recinto)
    const superficie = geometria ? geometryArea(geometria) : Number(d.superficie)
    if (!(superficie > 0)) throw fail(400, 'Indica las hectáreas de esta parte')
    const disponible = recinto.superficieOficial.valor
    const usadas = otras.filter(o => o.recintoId === recinto._id).reduce((s, o) => s + o.superficie, 0)
    if (superficie + usadas > disponible * TOLERANCIA) {
      throw fail(400, `Entre todas las partes suman ${((superficie + usadas) / 10000).toFixed(2)} ha y la tierra tiene ${(disponible / 10000).toFixed(2)} ha`)
    }
    let cultivo = null
    if (d.cultivo) {
      const c = pac.cultivo(d.cultivo)
      if (!c) throw fail(400, `No conozco el cultivo «${String(d.cultivo).slice(0, 40)}»`)
      cultivo = c.id
    }
    const seguro = d.seguro && typeof d.seguro === 'object' ? {
      decision: SEGURO.includes(d.seguro.decision) ? d.seguro.decision : null,
      linea: texto(d.seguro.linea, 120), notas: texto(d.seguro.notas, 500),
      fechaLimite: /^\d{4}-\d{2}-\d{2}$/.test(String(d.seguro.fechaLimite || '')) ? d.seguro.fechaLimite : null
    } : { decision: null, linea: null, notas: null, fechaLimite: null }
    return {
      recintoId: recinto._id, superficie: Math.round(superficie), geometria, cultivo, variedad: texto(d.variedad, 80),
      regimen: d.regimen === 'regadio' ? 'regadio' : 'secano',
      concesionAgua: d.regimen === 'regadio' && typeof d.concesionAgua === 'boolean' ? d.concesionAgua : null,
      acogida: d.acogida !== false, siembraDirecta: Boolean(d.siembraDirecta),
      espacio: ESPACIOS.includes(d.espacio) ? d.espacio : null,
      seguro, insumos: validarInsumos(d.insumos), notas: texto(d.notas, 1000), origen: texto(d.origen, 120)
    }
  }

  // Crea o cambia una línea. `version` es la de la línea que vio este teléfono (sin ella, la línea es nueva).
  async function guardarLinea(actor, explId, campañaIn, lineaId, d = {}) {
    await explotacionDe(actor, explId, 'editar')
    const campaña = campañaValida(campañaIn)
    const recinto = await store.get('recintos', d.recintoId)
    if (!recinto || recinto.explotacionId !== explId) throw fail(404, 'Esa tierra no está en tu explotación')
    const titular = await validarTitular(d.titular, actor)
    let guardada
    const plan = await cambiar(explId, campaña, actor, (p) => {
      const i = p.lineas.findIndex(l => l.id === lineaId)
      const actual = i >= 0 ? p.lineas[i] : null
      if (actual && d.version !== undefined && Number(d.version) !== actual.version) {
        throw fail(409, 'Esta parte se ha cambiado desde otro dispositivo', { conflicto: { actual, tuya: d } })
      }
      const otras = p.lineas.filter(l => l.id !== lineaId)
      guardada = { id: lineaId || newId(), ...validarLinea(d, recinto, otras), titular, version: (actual?.version || 0) + 1, actualizado: now().toISOString(), actualizadoPor: actor.id }
      if (i >= 0) p.lineas[i] = guardada
      else p.lineas.push(guardada)
      return { lineas: p.lineas }
    })
    return { linea: guardada, version: plan.version }
  }

  async function borrarLinea(actor, explId, campañaIn, lineaId, { version } = {}) {
    await explotacionDe(actor, explId, 'editar')
    const campaña = campañaValida(campañaIn)
    if (!(await leer(explId, campaña))) throw fail(404, 'No hay plan de esa campaña')
    await cambiar(explId, campaña, actor, (p) => {
      const actual = p.lineas.find(l => l.id === lineaId)
      if (!actual) throw fail(404, 'Esa parte ya no existe')
      if (version !== undefined && Number(version) !== actual.version) throw fail(409, 'Esta parte se ha cambiado desde otro dispositivo', { conflicto: { actual } })
      return { lineas: p.lineas.filter(l => l.id !== lineaId) }
    })
    return { ok: true }
  }

  // A qué ecorrégimen se acoge cada tipo de tierra (una práctica por tipo) y si se piden espacios de biodiversidad
  async function guardarEcorregimenes(actor, explId, campañaIn, d = {}) {
    await explotacionDe(actor, explId, 'editar')
    const campaña = campañaValida(campañaIn)
    const e = {}
    for (const t of ['secano', 'secano_humedo', 'regadio']) e[t] = PRACTICAS.includes(d[t]) ? d[t] : null
    e.biodiversidad = Boolean(d.biodiversidad)
    const p = await cambiar(explId, campaña, actor, () => ({ ecorregimenes: e }))
    return { ecorregimenes: p.ecorregimenes, version: p.version }
  }

  // Partes que otras personas han marcado como mías (con mi código): para añadirlas a mis tierras con su dibujo
  async function compartidasConmigo(actor) {
    if (!actor) throw fail(401, 'Entra con tu cuenta')
    const out = []
    for (const p of await store.find('planes', { 'lineas.titular.userId': actor.id })) {
      for (const l of p.lineas.filter(x => x.titular?.userId === actor.id)) {
        const r = await store.get('recintos', l.recintoId)
        if (!r) continue
        const quien = l.actualizadoPor ? await store.get('usuarios', l.actualizadoPor) : null
        const origen = `${p._id}:${l.id}`
        out.push({
          origen, añadida: (await store.find('planes', { 'lineas.origen': origen })).length > 0, campaña: p.campaña, de: quien?.nombre || 'Otra persona',
          ine: r.ine, municipio: r.municipio, ref: r.ref, superficie: l.superficie, geometria: l.geometria || null, cultivo: l.cultivo
        })
      }
    }
    return out.sort((a, b) => b.campaña - a.campaña)
  }

  return { obtener, guardarLinea, compartidasConmigo, borrarLinea, guardarEcorregimenes, campañas: async (actor, explId) => (await explotacionDe(actor, explId), campañas(explId)) }
}

module.exports = { createService }
