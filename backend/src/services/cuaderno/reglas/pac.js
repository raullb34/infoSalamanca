// Reglas de la PAC para planificar la campaña: ecorrégimen de rotación o siembra directa, espacios de biodiversidad y
// la BCAM 7 de la condicionalidad. Función pura: recibe el plan (qué va en cada tierra) y las campañas anteriores, y
// devuelve qué se cumple, qué no, cuánto falta y qué tierras podrían cubrirlo. Sin euros (decisión del 4/12/2026).
//
// Cada regla dice de dónde sale y en qué estado está. Textos leídos el 4/12/2026 (ver docs/cuaderno/PLAN-APP-CAMPO.md):
//   - RD 1048/2022 consolidado (BOE, última actualización publicada el 08/07/2026): arts. 32–37 y 44, anexos XIII, XV, XVI.
//   - RD 1049/2022 consolidado (BOE): anexo II, BCAM 7.
//   - Resolución de 28/9/2026 de la DG de Política Agraria Comunitaria de Castilla y León (campaña agrícola 2026/2027):
//     rotación al 25 % y el barbecho tras leguminosa computa.
// Lo que no está comprobado lleva estado 'pendiente' y la app lo enseña así.

const FUENTES = {
  rd1048: { id: 'rd1048', texto: 'RD 1048/2022 (consolidado BOE, act. 08/07/2026)', url: 'https://www.boe.es/buscar/act.php?id=BOE-A-2022-23048', estado: 'verificada' },
  rd1049: { id: 'rd1049', texto: 'RD 1049/2022, anexo II (consolidado BOE)', url: 'https://www.boe.es/buscar/act.php?id=BOE-A-2022-23049', estado: 'verificada' },
  cyl2027: { id: 'cyl2027', texto: 'Resolución de 28/9/2026, DG de Política Agraria Comunitaria (CyL), campaña 2026/2027', url: 'https://www.ae.jcyl.es/verDocumentos/ver?loun=DNF3F9A8214CDF9GKG68L9', estado: 'verificada' }
}

// ---------- Catálogo de cultivos ----------
// familia/género/especie: para decidir qué es «cultivo distinto» (BCAM 7). mejorante y leguminosa: anexo XV del RD 1048.
// plurianual: art. 36.3 (no cuenta para la rotación salvo el año en que se implanta).
const C = (id, nombre, familia, genero, especie, extra = {}) => ({ id, nombre, familia, genero, especie, sinonimos: [], mejorante: false, leguminosa: false, plurianual: false, tipo: 'cultivo', ...extra })
const LEG = { mejorante: true, leguminosa: true }
const CULTIVOS = [
  C('trigo_blando', 'Trigo blando', 'Poaceae', 'Triticum', 'Triticum aestivum', { sinonimos: ['trigo'] }),
  C('trigo_duro', 'Trigo duro', 'Poaceae', 'Triticum', 'Triticum durum'),
  C('cebada', 'Cebada', 'Poaceae', 'Hordeum', 'Hordeum vulgare'),
  C('avena', 'Avena', 'Poaceae', 'Avena', 'Avena sativa'),
  C('centeno', 'Centeno', 'Poaceae', 'Secale', 'Secale cereale'),
  C('triticale', 'Triticale', 'Poaceae', 'Triticosecale', '×Triticosecale'),
  C('maiz', 'Maíz', 'Poaceae', 'Zea', 'Zea mays'),
  C('sorgo', 'Sorgo', 'Poaceae', 'Sorghum', 'Sorghum bicolor'),
  C('veza', 'Veza', 'Fabaceae', 'Vicia', 'Vicia sativa', { ...LEG, sinonimos: ['vezas', 'arritas', 'arrita', 'alverja'] }),
  C('yeros', 'Yeros', 'Fabaceae', 'Vicia', 'Vicia ervilia', LEG),
  C('veza_vellosa', 'Veza vellosa', 'Fabaceae', 'Vicia', 'Vicia villosa', LEG),
  C('algarroba', 'Algarrobas', 'Fabaceae', 'Vicia', 'Vicia monanthos', LEG),
  C('habas', 'Habas', 'Fabaceae', 'Vicia', 'Vicia faba', LEG),
  C('guisante', 'Guisante', 'Fabaceae', 'Pisum', 'Pisum sativum', LEG),
  C('garbanzo', 'Garbanzo', 'Fabaceae', 'Cicer', 'Cicer arietinum', LEG),
  C('lenteja', 'Lenteja', 'Fabaceae', 'Lens', 'Lens culinaris', LEG),
  C('altramuz', 'Altramuz', 'Fabaceae', 'Lupinus', 'Lupinus albus', LEG),
  C('judia', 'Alubia', 'Fabaceae', 'Phaseolus', 'Phaseolus vulgaris', { ...LEG, sinonimos: ['judía', 'judia'] }),
  C('soja', 'Soja', 'Fabaceae', 'Glycine', 'Glycine max', LEG),
  C('alfalfa', 'Alfalfa', 'Fabaceae', 'Medicago', 'Medicago sativa', { ...LEG, plurianual: true }),
  C('esparceta', 'Esparceta', 'Fabaceae', 'Onobrychis', 'Onobrychis viciifolia', { ...LEG, plurianual: true, sinonimos: ['pipirigallo'] }),
  C('girasol', 'Girasol', 'Asteraceae', 'Helianthus', 'Helianthus annuus', { mejorante: true }),
  C('cartamo', 'Cártamo', 'Asteraceae', 'Carthamus', 'Carthamus tinctorius', { mejorante: true }),
  C('colza', 'Colza', 'Brassicaceae', 'Brassica', 'Brassica napus', { mejorante: true }),
  C('camelina', 'Camelina', 'Brassicaceae', 'Camelina', 'Camelina sativa', { mejorante: true }),
  C('mostaza_blanca', 'Mostaza blanca', 'Brassicaceae', 'Sinapis', 'Sinapis alba', { mejorante: true }),
  C('ajo', 'Ajo', 'Amaryllidaceae', 'Allium', 'Allium sativum', { mejorante: true }),
  C('remolacha', 'Remolacha', 'Amaranthaceae', 'Beta', 'Beta vulgaris'),
  C('patata', 'Patata', 'Solanaceae', 'Solanum', 'Solanum tuberosum'),
  C('cebolla', 'Cebolla', 'Amaryllidaceae', 'Allium', 'Allium cepa'),
  C('forraje', 'Pradera / forraje herbáceo', 'Poaceae', null, null, { tipo: 'forraje', sinonimos: ['pasto temporal', 'hierba'] }),
  C('barbecho', 'Barbecho', null, null, null, { tipo: 'barbecho' }),
  C('barbecho_biodiversidad', 'Barbecho de biodiversidad (con cubierta)', null, null, null, { tipo: 'barbecho', espacio: 'barbecho' })
]
const POR_ID = new Map(CULTIVOS.map(c => [c.id, c]))
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

// Busca por id, nombre o sinónimo («arritas» → veza)
function cultivo(x) {
  if (!x) return null
  if (POR_ID.has(x)) return POR_ID.get(x)
  const n = norm(x)
  return CULTIVOS.find(c => norm(c.nombre) === n || c.sinonimos.some(s => norm(s) === n)) || null
}

// «Cultivo distinto» (BCAM 7): cada género; cada especie en crucíferas, solanáceas, cucurbitáceas y el género Vicia;
// el barbecho y la hierba u otros forrajes herbáceos, cada uno el suyo
const POR_ESPECIE = new Set(['Brassicaceae', 'Solanaceae', 'Cucurbitaceae'])
function claveBcam(c) {
  if (!c) return null
  if (c.tipo === 'barbecho') return 'barbecho'
  if (c.tipo === 'forraje') return 'forraje'
  if (POR_ESPECIE.has(c.familia) || c.genero === 'Vicia') return c.especie
  return c.genero
}

// ---------- Comarcas agrarias ----------
// Anexo XIII (≥ 650 mm: secano húmedo) y XVI (≤ 400 mm: 2,5 % de leguminosas en secano), comarcas de Salamanca
const COMARCAS_HUMEDAS = new Set([3707, 3708]) // Ciudad Rodrigo, La Sierra
const COMARCAS_ARIDAS = new Set([3703, 3704]) // Salamanca, Peñaranda de Bracamonte
const COMARCA_DE = {
  // La comarca agraria de Aldeaseca está sin comprobar en la tabla del MAPA (todo apunta a Peñaranda)
  37022: { codigo: 3704, nombre: 'Peñaranda de Bracamonte', estado: 'pendiente' }
}

// ---------- Parámetros por campaña ----------
const NACIONAL = {
  rotacionMin: 0.5, barbechoTrasLeguminosa: false, mejorantesMin: 0.10, leguminosasMin: 0.05, leguminosasMinArido: 0.025,
  siembraDirectaMin: 0.40, biodiversidad: { secano: 0.07, secano_humedo: 0.07, regadio: 0.04, mixta: 0.07 }, explotacionPequenaHa: 10,
  bcam7: { rotacionMin: 0.33, aniosCambio: 3, exentaHa: 10, sinControlHa: 30 },
  fuentes: [FUENTES.rd1048, FUENTES.rd1049]
}
function reglasDe({ campaña, ccaa = 'CyL' } = {}) {
  const r = { ...NACIONAL, campaña, ccaa, fuentes: [...NACIONAL.fuentes] }
  // Castilla y León, campaña agrícola 2026/2027 (solicitud única de 2027)
  if (ccaa === 'CyL' && campaña === 2027) {
    Object.assign(r, { rotacionMin: 0.25, barbechoTrasLeguminosa: true })
    r.fuentes.push(FUENTES.cyl2027)
  }
  return r
}

// ---------- Utilidades ----------
const HA = 10000
const ha = (m2) => m2 / HA
const fmtHa = (m2) => `${ha(m2).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha`
const pct = (x) => `${(x * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`
const suma = (ls) => ls.reduce((s, l) => s + (Number(l.superficie) || 0), 0)
const TIPOS = { secano: 'Secano', secano_humedo: 'Secano húmedo', regadio: 'Regadío' }

function tipoDe(linea, comarca) {
  if (linea.regimen === 'regadio') return 'regadio'
  return comarca && COMARCAS_HUMEDAS.has(comarca.codigo) ? 'secano_humedo' : 'secano'
}

/**
 * Evalúa el plan de una campaña.
 * @param plan  { campaña, ine, ecorregimenes: { secano, secano_humedo, regadio: 'rotacion'|'siembra_directa'|null, biodiversidad: bool },
 *               lineas: [{ id, recintoId, nombre, superficie (m²), cultivo (id), regimen: 'secano'|'regadio', acogida (bool, por defecto sí),
 *                          siembraDirecta (bool), espacio: null|'barbecho'|'margen'|'no_cosechado'|'lindes' }] }
 * @param previas { [campaña]: lineas } (las campañas anteriores, para la rotación)
 */
function evaluar(plan, previas = {}) {
  const campaña = Number(plan.campaña)
  const reglas = reglasDe({ campaña, ccaa: plan.ccaa || 'CyL' })
  const comarca = COMARCA_DE[plan.ine] || null
  const avisos = []
  if (comarca?.estado === 'pendiente') avisos.push(`La comarca agraria (${comarca.codigo} ${comarca.nombre}) está sin confirmar: de ella dependen el secano húmedo y el porcentaje de leguminosas.`)
  if (!comarca) avisos.push('No sé en qué comarca agraria está este municipio: calculo como secano normal, sin la rebaja de leguminosas de las comarcas áridas.')

  const todas = (plan.lineas || []).map(l => ({ ...l, superficie: Number(l.superficie) || 0, c: cultivo(l.cultivo) }))
  const decididas = todas.filter(l => l.c && l.superficie > 0)
  const sinDecidir = todas.filter(l => !l.c || !(l.superficie > 0))

  // Cultivos de las campañas anteriores en cada recinto
  const enRecinto = (año) => {
    const m = new Map()
    for (const l of previas[año] || []) {
      const c = cultivo(l.cultivo)
      if (!c) continue
      if (!m.has(l.recintoId)) m.set(l.recintoId, [])
      m.get(l.recintoId).push(c)
    }
    return m
  }
  const ant1 = enRecinto(campaña - 1)
  const ant2 = enRecinto(campaña - 2)
  const hayAnterior = Boolean(previas[campaña - 1]?.length)

  // ¿Rota esta línea frente a la campaña anterior? true | false | null (no se sabe)
  function rotacion(l, { barbechoTrasLeguminosa }) {
    const prev = ant1.get(l.recintoId)
    if (!prev?.length) return { rota: null, motivo: hayAnterior ? 'Falta qué hubo en esta tierra la campaña pasada.' : 'Falta la campaña pasada.' }
    const k = claveBcam(l.c)
    const prevK = new Set(prev.map(claveBcam))
    if (l.c.plurianual && prevK.has(k)) return { rota: null, plurianual: true, motivo: `${l.c.nombre} ya estaba: es plurianual y no cuenta para la rotación (solo el año en que se siembra).` }
    if (prevK.has(k)) return { rota: false, motivo: `Repite ${l.c.nombre.toLowerCase()} (la campaña pasada también).` }
    if (l.c.tipo === 'barbecho' && prev.every(p => p.leguminosa) && !barbechoTrasLeguminosa) {
      return { rota: false, motivo: 'Barbecho después de una leguminosa: no cuenta para la rotación del ecorrégimen (art. 36.1.a).' }
    }
    return { rota: true, motivo: `Cambia: ${prev.map(p => p.nombre.toLowerCase()).join(' y ')} → ${l.c.nombre.toLowerCase()}.` }
  }

  // Consejos de cada línea
  const lineas = {}
  for (const l of todas) {
    const tipo = tipoDe(l, comarca)
    const out = { tipo, consejos: [] }
    const p1 = ant1.get(l.recintoId) || []
    const p2 = ant2.get(l.recintoId) || []
    if (p1.length) {
      const evitar = [...new Set(p1.filter(c => !c.plurianual).map(c => c.nombre.toLowerCase()))]
      out.consejos.push(`En ${campaña - 2}-${campaña - 1} hubo ${p1.map(c => c.nombre.toLowerCase()).join(' y ')}${evitar.length ? `: para que rote, cualquier cultivo menos ${evitar.join(' o ')}` : ''}.`)
    } else out.consejos.push(`Falta qué hubo en ${campaña - 2}-${campaña - 1}: sin eso no se puede comprobar la rotación.`)
    if (l.c) {
      const r = rotacion(l, reglas)
      out.rota = r.rota
      out.rotaMotivo = r.motivo
      if (r.rota === false && l.c.tipo === 'barbecho' && p1.every(p => p.leguminosa)) out.consejos.push(r.motivo)
      // BCAM 7: cada parcela cambia al menos una vez cada tres años
      const k = claveBcam(l.c)
      if (p1.length && p2.length && p1.every(c => claveBcam(c) === k) && p2.every(c => claveBcam(c) === k) && !l.c.plurianual) {
        out.consejos.push(`Tercer año seguido de ${l.c.nombre.toLowerCase()}: la BCAM 7 (práctica de rotación) obliga a cambiar de cultivo al menos una vez cada 3 años.`)
        out.tresAnios = true
      }
      if (l.c.mejorante) out.consejos.push(l.c.leguminosa ? 'Leguminosa: cuenta para las mejorantes y para las leguminosas.' : 'Mejorante: cuenta para el 10 % de especies mejorantes.')
    }
    lineas[l.id] = out
  }

  // ---------- Ecorrégimen por tipo de tierra ----------
  const totalTierra = suma(decididas)
  const pequena = ha(totalTierra) <= reglas.explotacionPequenaHa
  const tipos = {}
  for (const tipo of Object.keys(TIPOS)) {
    const delTipo = decididas.filter(l => lineas[l.id].tipo === tipo)
    if (!delTipo.length) continue
    const practica = plan.ecorregimenes?.[tipo] || null
    const acogidas = delTipo.filter(l => l.acogida !== false)
    const S = suma(acogidas)
    const t = { nombre: TIPOS[tipo], superficie: suma(delTipo), superficieAcogida: S, practica, comprobaciones: [] }
    tipos[tipo] = t
    if (!practica || !S) continue

    const cand = (filtro, falta) => acogidas.filter(filtro).sort((a, b) => Math.abs(a.superficie - falta) - Math.abs(b.superficie - falta)).slice(0, 5)
      .map(l => ({ lineaId: l.id, recintoId: l.recintoId, nombre: l.nombre, superficie: l.superficie, ahora: l.c.nombre, antes: (ant1.get(l.recintoId) || []).map(c => c.nombre) }))

    // Rotación (en la práctica de rotación sobre toda la superficie acogida; en siembra directa, sobre la que se hace)
    const rotar = (ls, minimo, id, titulo) => {
      const conRot = ls.map(l => ({ l, r: rotacion(l, reglas) }))
      const base = conRot.filter(x => !x.r.plurianual)
      const B = suma(base.map(x => x.l))
      const si = suma(base.filter(x => x.r.rota === true).map(x => x.l))
      const nose = suma(base.filter(x => x.r.rota === null).map(x => x.l))
      const valor = B ? si / B : 0
      const c = { id, titulo, minimo, valor, fuente: minimo === reglas.rotacionMin && campaña === 2027 && reglas.ccaa === 'CyL' ? 'cyl2027' : 'rd1048' }
      if (nose > 0 && valor < minimo) {
        c.estado = (si + nose) / B >= minimo ? 'faltan_datos' : 'falla'
        c.texto = `Rota ${pct(valor)} (hace falta ${pct(minimo)}). De ${fmtHa(nose)} no sé qué hubo la campaña pasada.`
      } else if (valor >= minimo) {
        c.estado = 'ok'
        c.texto = `Rota ${pct(valor)} de ${fmtHa(B)} (hace falta ${pct(minimo)}).`
      } else {
        c.estado = 'falla'
        c.faltaM2 = minimo * B - si
        c.texto = `Rota ${pct(valor)} (hace falta ${pct(minimo)}): faltan ${fmtHa(c.faltaM2)} con un cultivo distinto al de la campaña pasada.`
        c.candidatos = cand(l => rotacion(l, reglas).rota === false, c.faltaM2)
      }
      if (reglas.barbechoTrasLeguminosa) c.nota = 'El barbecho después de una leguminosa cuenta (flexibilización de Castilla y León para 2026/2027).'
      return c
    }

    if (practica === 'rotacion') {
      if (pequena) {
        // Hasta 10 ha de tierra de cultivo: rotación o diversificación (≥ 2 cultivos, el principal ≤ 75 %), sin mejorantes
        const porClave = agrupar(acogidas)
        const mayor = Math.max(...porClave.values()) / S
        const div = porClave.size >= 2 && mayor <= 0.75
        t.comprobaciones.push({ id: 'diversificacion_pequena', titulo: 'Diversificación (explotación de 10 ha o menos)', fuente: 'rd1048', estado: div ? 'ok' : 'info', valor: mayor, minimo: null,
          texto: div ? `${porClave.size} cultivos; el principal ocupa ${pct(mayor)} (máximo 75 %). Con 10 ha o menos basta con esto y no hacen falta mejorantes.` : `Con 10 ha o menos puedes cumplir diversificando (2 cultivos, el principal sin pasar del 75 %) o rotando: ahora tienes ${porClave.size} cultivo(s) y el principal ocupa ${pct(mayor)}.` })
      }
      t.comprobaciones.push(rotar(acogidas, reglas.rotacionMin, 'rotacion', 'Rotación'))
      if (!pequena) {
        const mej = suma(acogidas.filter(l => l.c.mejorante))
        const leg = suma(acogidas.filter(l => l.c.leguminosa))
        const arido = tipo === 'secano' && comarca && COMARCAS_ARIDAS.has(comarca.codigo)
        const legMin = arido ? reglas.leguminosasMinArido : reglas.leguminosasMin
        const cMej = { id: 'mejorantes', titulo: 'Especies mejorantes', fuente: 'rd1048', minimo: reglas.mejorantesMin, valor: mej / S }
        if (mej / S >= reglas.mejorantesMin) { cMej.estado = 'ok'; cMej.texto = `${pct(mej / S)} con mejorantes, ${fmtHa(mej)} (hace falta ${pct(reglas.mejorantesMin)}).` } else {
          cMej.estado = 'falla'
          cMej.faltaM2 = reglas.mejorantesMin * S - mej
          cMej.texto = `${pct(mej / S)} con mejorantes (hace falta ${pct(reglas.mejorantesMin)}): faltan ${fmtHa(cMej.faltaM2)} de leguminosa, girasol, colza…`
          cMej.candidatos = cand(l => !l.c.mejorante, cMej.faltaM2)
        }
        const cLeg = { id: 'leguminosas', titulo: 'Leguminosas', fuente: 'rd1048', minimo: legMin, valor: leg / S }
        if (arido) cLeg.nota = `Comarca árida (anexo XVI): en secano basta con el ${pct(legMin)}.`
        if (leg / S >= legMin) { cLeg.estado = 'ok'; cLeg.texto = `${pct(leg / S)} con leguminosas, ${fmtHa(leg)} (hace falta ${pct(legMin)}).` } else {
          cLeg.estado = 'falla'
          cLeg.faltaM2 = legMin * S - leg
          cLeg.texto = `${pct(leg / S)} con leguminosas (hace falta ${pct(legMin)}): faltan ${fmtHa(cLeg.faltaM2)} de veza, guisante, garbanzo…`
          cLeg.candidatos = cand(l => !l.c.leguminosa, cLeg.faltaM2)
        }
        t.comprobaciones.push(cMej, cLeg)
      }
    }

    if (practica === 'siembra_directa') {
      const sd = acogidas.filter(l => l.siembraDirecta)
      const v = suma(sd) / S
      const c = { id: 'siembra_directa', titulo: 'Siembra directa', fuente: 'rd1048', minimo: reglas.siembraDirectaMin, valor: v }
      if (v >= reglas.siembraDirectaMin) { c.estado = 'ok'; c.texto = `Siembra directa en ${pct(v)}, ${fmtHa(suma(sd))} (hace falta ${pct(reglas.siembraDirectaMin)}).` } else {
        c.estado = 'falla'
        c.faltaM2 = reglas.siembraDirectaMin * S - suma(sd)
        c.texto = `Siembra directa en ${pct(v)} (hace falta ${pct(reglas.siembraDirectaMin)}): faltan ${fmtHa(c.faltaM2)}.`
        c.candidatos = cand(l => !l.siembraDirecta, c.faltaM2)
      }
      if (campaña === 2027 && reglas.ccaa === 'CyL') c.nota = 'Este año se permite un pase vertical (cultivador, chísel o grada de discos pequeños) sin voltear y dejando el rastrojo.'
      t.comprobaciones.push(c)
      // Donde se hace siembra directa también tiene que rotar cada tierra
      const noRotan = sd.filter(l => rotacion(l, reglas).rota === false)
      const rs = rotar(sd, 1, 'rotacion_siembra_directa', 'Rotación en la siembra directa')
      if (noRotan.length) { rs.estado = 'falla'; rs.texto = `En siembra directa cada tierra tiene que cambiar de cultivo: ${noRotan.map(l => l.nombre || l.c.nombre).join(', ')} repite.` }
      if (sd.length) t.comprobaciones.push(rs)
    }
  }

  // ---------- Espacios de biodiversidad (art. 44) ----------
  let biodiversidad = null
  if (plan.ecorregimenes?.biodiversidad) {
    const acog = decididas.filter(l => l.acogida !== false)
    const tiposPresentes = new Set(acog.map(l => lineas[l.id].tipo === 'regadio' ? 'regadio' : 'secano'))
    const esp = (ls) => suma(ls.filter(l => l.espacio || l.c.espacio))
    const filas = []
    if (tiposPresentes.size > 1) {
      const S = suma(acog)
      filas.push({ tipo: 'mixta', superficie: S, espacios: esp(acog), minimo: reglas.biodiversidad.mixta })
    } else {
      for (const tp of tiposPresentes) {
        const ls = acog.filter(l => (lineas[l.id].tipo === 'regadio' ? 'regadio' : 'secano') === tp)
        filas.push({ tipo: tp, superficie: suma(ls), espacios: esp(ls), minimo: reglas.biodiversidad[tp] })
      }
    }
    biodiversidad = filas.map(f => {
      const v = f.superficie ? f.espacios / f.superficie : 0
      const ok = v >= f.minimo
      return { ...f, valor: v, estado: ok ? 'ok' : 'falla', faltaM2: ok ? 0 : f.minimo * f.superficie - f.espacios, fuente: 'rd1048',
        texto: `${pct(v)} en espacios de biodiversidad (hace falta ${pct(f.minimo)}${f.tipo === 'mixta' ? ', explotación mixta' : ''})${ok ? '.' : `: faltan ${fmtHa(f.minimo * f.superficie - f.espacios)}.`}`,
        nota: 'Calculado sin los coeficientes de ponderación del anexo XVIII (lindes, setos y elementos en línea o punto).' }
    })
  }

  return { campaña, reglas: { fuentes: reglas.fuentes, rotacionMin: reglas.rotacionMin, barbechoTrasLeguminosa: reglas.barbechoTrasLeguminosa }, comarca, avisos,
    superficie: totalTierra, tipos, biodiversidad, bcam7: bcam7(decididas, reglas, { ant1, ant2, lineas, hayAnterior, rotacion }),
    lineas, sinDecidir: sinDecidir.map(l => ({ id: l.id, recintoId: l.recintoId, nombre: l.nombre, superficie: l.superficie })) }
}

function agrupar(ls) {
  const m = new Map()
  for (const l of ls) m.set(claveBcam(l.c), (m.get(claveBcam(l.c)) || 0) + l.superficie)
  return m
}

// ---------- BCAM 7 (RD 1049/2022, anexo II): obliga aunque no se pida ningún ecorrégimen ----------
function bcam7(ls, reglas, { ant1, lineas, hayAnterior, rotacion }) {
  const T = suma(ls)
  const b = reglas.bcam7
  const out = { superficie: T, fuente: 'rd1049', controles: ha(T) <= b.sinControlHa ? `Con ${fmtHa(T)} (30 ha o menos) no hay controles ni penalizaciones de la BCAM 7.` : null }
  if (!T) return { ...out, estado: 'info', texto: 'Sin cultivos todavía.' }
  if (ha(T) <= b.exentaHa) return { ...out, estado: 'ok', exenta: true, texto: `Exenta: ${fmtHa(T)} de tierra de cultivo (10 ha o menos).` }
  const especial = suma(ls.filter(l => l.c.leguminosa || l.c.tipo === 'barbecho' || l.c.tipo === 'forraje'))
  if (especial / T > 0.75) return { ...out, estado: 'ok', exenta: true, texto: `Exenta: más del 75 % es leguminosa, barbecho o forraje (${pct(especial / T)}).` }

  // Práctica 2: diversificación
  const porClave = [...agrupar(ls).values()].sort((a, c) => c - a)
  const n = porClave.length
  const mayor = porClave[0] / T
  const dos = (porClave[0] + (porClave[1] || 0)) / T
  const masDe30 = ha(T) > 30
  const divOk = masDe30 ? n >= 3 && mayor <= 0.75 && dos <= 0.95 : n >= 2 && mayor <= 0.75
  const diversificacion = { estado: divOk ? 'ok' : 'falla', cultivos: n, mayor, dosMayores: dos,
    texto: masDe30
      ? `${n} cultivos distintos (mínimo 3); el mayor ocupa ${pct(mayor)} (máx. 75 %) y los dos mayores ${pct(dos)} (máx. 95 %).`
      : `${n} cultivos distintos (mínimo 2); el mayor ocupa ${pct(mayor)} (máx. 75 %).` }

  // Práctica 1: rotación (33 % cada año y cada parcela cambia al menos una vez cada 3 años)
  let rot
  if (!hayAnterior) rot = { estado: 'faltan_datos', texto: 'Para comprobar la rotación hace falta la campaña pasada.' }
  else {
    const base = ls.filter(l => !l.c.plurianual)
    const B = suma(base)
    const si = suma(base.filter(l => rotacion(l, { barbechoTrasLeguminosa: true }).rota === true))
    const nose = suma(base.filter(l => rotacion(l, { barbechoTrasLeguminosa: true }).rota === null))
    const tres = ls.filter(l => lineas[l.id]?.tresAnios)
    const v = B ? si / B : 0
    rot = { valor: v, minimo: b.rotacionMin, tresAnios: tres.map(l => ({ lineaId: l.id, nombre: l.nombre, cultivo: l.c.nombre })) }
    rot.estado = v >= b.rotacionMin && !tres.length ? 'ok' : nose && v < b.rotacionMin ? 'faltan_datos' : 'falla'
    rot.texto = `Cambia de cultivo ${pct(v)} (mínimo 33 %)${tres.length ? `; repiten por tercer año: ${tres.map(l => l.nombre || l.c.nombre).join(', ')}` : ''}${nose ? `; de ${fmtHa(nose)} no sé qué hubo` : ''}.`
  }
  const estado = diversificacion.estado === 'ok' || rot.estado === 'ok' ? 'ok' : rot.estado === 'faltan_datos' ? 'faltan_datos' : 'falla'
  return { ...out, estado, diversificacion, rotacion: rot,
    texto: estado === 'ok' ? `Se cumple con ${diversificacion.estado === 'ok' ? 'la diversificación' : 'la rotación'}.` : 'Ni la diversificación ni la rotación se cumplen con este plan.' }
}

module.exports = { evaluar, reglasDe, cultivo, claveBcam, CULTIVOS, COMARCA_DE, FUENTES, _test: { tipoDe } }
