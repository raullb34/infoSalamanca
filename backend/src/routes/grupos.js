// Las páginas de lectura que agrupan pueblos (plantilla: helpers/paginaLectura.js). nginx las pide en /api/sitio/…
//   /pueblos              los 362 pueblos, por comarcas
//   /comarca/:slug        una comarca: sus pueblos, su población, qué ver, rutas, productores y comarcas vecinas
//   /fiestas              las próximas y el resumen de los doce meses
//   /quienes-somos        qué es la web, de dónde salen los datos, cómo corregirlos y el contacto
//   /fiestas/:mes         las fiestas locales de un mes, día a día (y las matanzas, en invierno)
// Todo sale de cruzar los datos de los pueblos; las fechas, siempre con su año (helpers/fiestasLocales.js).
const express = require('express')
const { municipios: MUNICIPIOS } = require('../data/municipios-salamanca.json')
const HISTORIA = require('../data/town-history.json').towns
const { COMARCAS, comarcaDe } = require('../helpers/comarcas')
const fiestas = require('../helpers/fiestasLocales')
const matanzas = require('../services/matanzas')
const { esc, miles, km, enumera, datosDe, fraseCenso, datosDelFrontend } = require('./pagina').comun
const { httpUrl, enlace, mayuscula, plano, graficaHtml, documento, migas } = require('../helpers/paginaLectura')
const { baseUrl } = require('./sitio')._test

const { MESES, ULTIMO_AÑO, FUENTE } = fiestas
const INE_CAPITAL = '37274'
const aPueblo = (m) => `<a href="/pueblo/${m.slug}">${esc(m.name)}</a>`
const POR_INE = new Map(MUNICIPIOS.map(m => [String(m.ine), m]))
const plural = (n, uno, varios) => `${n === 1 ? uno : `${miles(n)} ${varios}`}`
const veces = (xs) => [...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1])
const tabla = (cabeza, filas) => '<div class="tabla"><table><thead><tr>' + cabeza.map(c => `<th scope="col">${c}</th>`).join('') +
  '</tr></thead><tbody>' + filas.map(f => `<tr><th scope="row">${f[0]}</th>${f.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`).join('') + '</tbody></table></div>'
const fuentes = (l) => `<section class="fuentes"><h2>De dónde salen los datos</h2><ul>${l.filter(Boolean).map(f => `<li>${f}</li>`).join('')}</ul></section>`
const F_FIESTAS = `Fiestas locales: ${enlace(FUENTE.url, 'Junta de Castilla y León')}, ${FUENTE.license}.`
const F_COMARCAS = 'Comarcas: las de la ficha de cada municipio en Wikipedia. No hay una división oficial, y en otros sitios algún pueblo sale en otra.'
const pagina = ({ base, ruta, titulo, desc, pasos, tipo = 'CollectionPage', cuerpo }) => documento({
  base,
  canonica: `${base}${ruta}`,
  titulo,
  desc,
  ld: { '@context': 'https://schema.org', '@graph': [migas(base, pasos), { '@type': tipo, url: `${base}${ruta}`, name: titulo, inLanguage: 'es' }] },
  cuerpo: `<main>${cuerpo}</main>`
})

// ---------- Los pueblos, por comarcas ----------

function paginaPueblos({ base }) {
  const orden = [...MUNICIPIOS].sort((a, b) => b.poblacion - a.poblacion)
  const menos100 = MUNICIPIOS.filter(m => m.poblacion < 100).length
  const total = MUNICIPIOS.reduce((s, m) => s + m.poblacion, 0)
  return pagina({
    base,
    ruta: '/pueblos',
    titulo: `Los ${MUNICIPIOS.length} pueblos de Salamanca, por comarcas`,
    desc: `Lista de los ${MUNICIPIOS.length} municipios de la provincia de Salamanca, agrupados en ${COMARCAS.length} comarcas, con sus habitantes y una página de cada uno.`,
    pasos: [['Pueblos', '/pueblos']],
    cuerpo: '<h1 class="sola">Los pueblos de Salamanca, por comarcas</h1>' +
      `<p>La provincia tiene ${MUNICIPIOS.length} municipios y ${miles(total)} habitantes, y el ${Math.round((orden[0].poblacion / total) * 100)} % vive en la capital. ` +
      `Después van ${enumera(orden.slice(1, 5).map(m => `${aPueblo(m)} (${miles(m.poblacion)})`))}. ` +
      `En el otro extremo, ${menos100} pueblos no llegan a los cien vecinos; el más pequeño es ${aPueblo(orden[orden.length - 1])}, con ${orden[orden.length - 1].poblacion}.</p>` +
      '<p><a class="boton" href="/">Verlos en el mapa</a></p>' +
      `<nav aria-label="Comarcas"><ul class="indice">${COMARCAS.map(c => `<li><a href="#${c.slug}">${esc(c.nombre)}</a></li>`).join('')}</ul></nav>` +
      COMARCAS.map(c => `<section id="${c.slug}"><h2>${esc(c.nombre)}</h2>` +
        (c.pueblos.length > 1 ? `<p>${c.pueblos.length} pueblos y ${miles(c.pueblos.reduce((s, m) => s + m.poblacion, 0))} habitantes. <a href="${c.url}">Página ${esc(c.de)}</a></p>` : '') +
        `<ul class="columnas">${c.pueblos.map(m => `<li>${aPueblo(m)} <span class="muted">${miles(m.poblacion)}</span></li>`).join('')}</ul></section>`).join('') +
      fuentes(['Habitantes: Registro de municipios de Castilla y León, Junta de Castilla y León.', F_COMARCAS])
  })
}

// ---------- Una comarca ----------

// Habitantes de la comarca en cada censo: solo los años en que están todos sus pueblos
function censoDe(c, poblacion) {
  if (!Array.isArray(poblacion?.years)) return null
  const series = c.pueblos.map(m => poblacion.towns?.[m.ine]?.pop)
  if (series.some(s => !Array.isArray(s))) return null
  const años = []
  const pop = []
  poblacion.years.forEach((a, i) => {
    if (series.some(s => !Number.isFinite(s[i]))) return
    años.push(a)
    pop.push(series.reduce((s, x) => s + x[i], 0))
  })
  return años.length >= 3 ? { años, pop } : null
}

function paginaComarca(c, { base, datos = {} }) {
  const n = esc(c.con)
  const de = esc(c.de)
  const total = c.pueblos.reduce((s, m) => s + m.poblacion, 0)
  const porHab = [...c.pueblos].sort((a, b) => b.poblacion - a.poblacion)
  const [mayor, menor] = [porHab[0], porHab[porHab.length - 1]]
  const info = new Map(c.pueblos.map(m => [m.ine, datosDe(m, MUNICIPIOS, datos)]))
  const capital = POR_INE.get(INE_CAPITAL)
  const lejos = Math.round(km(c, capital))
  const partes = []

  // Pueblos
  partes.push(['pueblos', 'Pueblos', `<h2>Los ${c.pueblos.length} pueblos ${de}</h2>` + tabla(['Pueblo', 'Habitantes', `Fiestas ${ULTIMO_AÑO}`], c.pueblos.map(m => {
    const f = fiestas.fiestasDe(m.ine).find(a => a.año === ULTIMO_AÑO)
    return [aPueblo(m), miles(m.poblacion), f ? fiestas.diasCortos(f.dias) : '–']
  })) + `<p class="muted">Las fiestas son los dos festivos locales de ${ULTIMO_AÑO}, y pueden cambiar de un año a otro. «–»: no están en los datos de la Junta.</p>`])

  // Próximas
  const prox = c.pueblos.map(m => ({ m, p: fiestas.proxima(m.ine) })).filter(x => x.p).sort((a, b) => a.p.fecha.localeCompare(b.p.fecha)).slice(0, 6)
  if (prox.length) {
    partes.push(['fiestas', 'Próximas fiestas', `<h2>Próximas fiestas ${de}</h2><ul>` + prox.map(({ m, p }) =>
      `<li>${mayuscula(p.texto)} de ${p.fecha.slice(0, 4)}: ${aPueblo(m)}${p.nombre ? `, ${esc(p.nombre)}` : ''}${p.confirmada ? '' : ' <span class="muted">(prevista)</span>'}</li>`).join('') +
      '</ul>' + (prox.some(x => !x.p.confirmada) ? '<p class="muted">«Prevista»: ese día se ha repetido los últimos años, pero el calendario aún no está publicado.</p>' : '') +
      '<p><a href="/fiestas">Fiestas de toda la provincia, mes a mes</a></p>'])
  }

  // Qué ver
  const conMon = c.pueblos.map(m => {
    const vistos = new Set()
    return { m, mon: (HISTORIA[m.ine]?.monuments || []).filter(x => x.name && !vistos.has(plano(x.name)) && vistos.add(plano(x.name))) }
  }).filter(x => x.mon.length).sort((a, b) => b.mon.length - a.mon.length)
  const rutas = [...new Set(c.pueblos.flatMap(m => info.get(m.ine).rutas))]
  if (conMon.length || rutas.length) {
    partes.push(['que-ver', 'Qué ver', `<h2>Qué ver en ${n}</h2>` +
      (conMon.length ? `<p>El catálogo de monumentos de la Junta recoge patrimonio en ${conMon.length === 1 ? 'un pueblo' : `${conMon.length} pueblos`} ${de}. La descripción está en la página de cada uno.</p><ul>` +
        conMon.map(({ m, mon }) => `<li><strong>${aPueblo(m)}</strong>: ${esc(enumera(mon.slice(0, 6).map(x => x.name)))}${mon.length > 6 ? ` y ${mon.length - 6} más` : ''}.</li>`).join('') + '</ul>' : '') +
      rutas.map(r => {
        const pasa = c.pueblos.filter(m => info.get(m.ine).rutas.includes(r))
        const f = httpUrl(r.fuente?.url)
        return `<h3>${esc(r.nombre)}</h3><p>${esc(r.descripcion || '')} Aquí pasa por ${enumera(pasa.map(aPueblo))}.${f ? ` <span class="fuente">(${enlace(f, r.fuente.nombre)})</span>` : ''}</p>`
      }).join('')])
  }

  // Población
  const censo = censoDe(c, datos.poblacion)
  const puesto = [...COMARCAS].map(x => x.pueblos.reduce((s, m) => s + m.poblacion, 0)).filter(t => t > total).length + 1
  const mitad = porHab.reduce((r, m) => (r.s * 2 >= total ? r : { s: r.s + m.poblacion, l: [...r.l, m] }), { s: 0, l: [] }).l
  partes.push(['poblacion', 'Población', `<h2>Población ${de}</h2><p>Con ${miles(total)} habitantes es ${puesto === 1 ? 'la comarca más poblada' : `la ${puesto}.ª comarca más poblada`} de las ${COMARCAS.length} de la provincia. ` +
    (mitad.length === 1 ? `Más de la mitad vive en ${aPueblo(mitad[0])}.` : `La mitad vive en ${mitad.length} de sus ${c.pueblos.length} pueblos${mitad.length <= 5 ? `: ${enumera(mitad.map(aPueblo))}` : ''}.`) + '</p>' +
    (censo ? `<p>${fraseCenso('la comarca', censo)}</p>` + graficaHtml(c.con, censo.años.map((a, i) => ({ a, n: censo.pop[i] }))) : '')])

  // Productores
  const prod = c.pueblos.map(m => ({ m, l: info.get(m.ine).productores })).filter(x => x.l.length)
  const nProd = prod.reduce((s, x) => s + x.l.length, 0)
  if (nProd) {
    partes.push(['productos', 'Productos', `<h2>Productos ${de}</h2><p>${plural(nProd, 'Un productor lleva', 'productores llevan')} la marca Tierra de Sabor:</p><ul>` +
      prod.map(({ m, l }) => `<li><strong>${aPueblo(m)}</strong>: ${esc(enumera(l.slice(0, 8).map(e => e.nombre)))}${l.length > 8 ? ` y ${l.length - 8} más` : ''}.</li>`).join('') + '</ul>'])
  }

  const vecinas = COMARCAS.filter(x => x !== c).map(x => ({ x, d: km(c, x) })).sort((a, b) => a.d - b.d).slice(0, 4)
  partes.push(['cerca', 'Comarcas cercanas', '<h2>Comarcas cercanas</h2><ul>' + vecinas.map(({ x }) =>
    `<li><a href="${x.url}">${esc(x.pueblos.length === 1 ? `${x.pueblos[0].name} (${x.nombre})` : x.nombre)}</a>${x.pueblos.length > 1 ? `, ${x.pueblos.length} pueblos` : ''}</li>`).join('') +
    '</ul><p><a href="/pueblos">Todas las comarcas de la provincia</a></p>'])

  return pagina({
    base,
    ruta: c.url,
    titulo: `Pueblos ${c.de} (Salamanca): fiestas y qué ver`,
    desc: `Los ${c.pueblos.length} pueblos ${c.de}: ${porHab.slice(0, 3).map(m => m.name).join(', ')} y los demás. Fiestas, ${conMon.length ? 'monumentos, ' : ''}población y comarcas cercanas.`,
    pasos: [['Pueblos', '/pueblos'], [c.nombre, c.url]],
    cuerpo: `<p class="miga"><a href="/pueblos">Comarcas de Salamanca</a></p><h1>${esc(c.nombre)}</h1>` +
      `<p>${esc(mayuscula(c.con))} es una comarca de la provincia de Salamanca con ${c.pueblos.length} pueblos y ${miles(total)} habitantes` +
      `${lejos >= 15 ? `, a unos ${lejos} km de la capital` : ''}. El pueblo más grande es ${aPueblo(mayor)}, con ${miles(mayor.poblacion)}, y el más pequeño ${aPueblo(menor)}, con ${miles(menor.poblacion)}.</p>` +
      `<nav aria-label="En esta página"><ul class="indice">${partes.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('')}</ul></nav>` +
      partes.map(([id, , html]) => `<section id="${id}">${html}</section>`).join('') +
      fuentes([F_COMARCAS, F_FIESTAS, censo && `Censos: ${enlace('https://www.ine.es/intercensal/', 'INE')}, alteraciones de los municipios desde 1842.`,
        conMon.length && `Monumentos: ${enlace('https://analisis.datosabiertos.jcyl.es/explore/dataset/relacion-monumentos/', 'Junta de Castilla y León')}, CC BY 4.0.`,
        nProd && 'Productores: Tierra de Sabor, Junta de Castilla y León.'])
  })
}

// ---------- Fiestas ----------

// Lo que se celebra cada mes, para situar las fechas. Solo santoral y costumbres conocidas.
const SOBRE = {
  enero: 'Es el mes de San Antón (el 17), San Sebastián (el 20) y San Vicente (el 22), las fiestas del invierno en muchos pueblos.',
  febrero: 'Empieza con las Candelas (el 2) y San Blas (el 3). El Carnaval suele caer también en febrero y se mueve con la Pascua.',
  marzo: 'Es el mes con menos fiestas locales: casi todo cae en Cuaresma. La fecha fija es San José, el 19.',
  abril: 'Manda la Pascua. El Lunes de Pascua es fiesta en muchos pueblos y, una semana después, llega el Lunes de Aguas, el día de salir al campo a comer el hornazo.',
  mayo: 'Santa Cruz (el 3) y San Isidro Labrador (el 15) reparten buena parte de las fiestas. La Ascensión y el Corpus se mueven con la Pascua.',
  junio: 'Se juntan San Juan de Sahagún (el 12, patrón de la capital), San Antonio (el 13), San Juan (el 24) y San Pedro (el 29), además del Corpus.',
  julio: 'El Carmen (el 16) y Santiago (el 25) son las fechas del santoral, y varios pueblos traen aquí sus fiestas de verano.',
  agosto: 'Es el mes grande de las fiestas de los pueblos, con la Asunción (el 15, festivo en toda España) y San Roque (el 16) en el centro, y San Bartolomé (el 24) al final.',
  septiembre: 'Las fiestas se agrupan en torno al 8, la Natividad de la Virgen, y al 14, el día del Cristo. San Miguel, el 29, cierra el mes.',
  octubre: 'Baja mucho el ritmo tras el verano. La fecha más señalada es la Virgen del Rosario, el 7.',
  noviembre: 'Hay pocas fiestas locales: San Martín (el 11) y San Andrés (el 30). Es cuando empieza la temporada de matanzas.',
  diciembre: 'Santa Bárbara (el 4) abre un mes con pocas fiestas locales, algunas pegadas ya a la Navidad.'
}

const deMes = (año, mes) => fiestas.confirmadas(`${año}-${String(mes).padStart(2, '0')}-01`, `${año}-${String(mes).padStart(2, '0')}-31`)
  .map(f => ({ ...f, m: POR_INE.get(f.ine) })).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.pueblo.localeCompare(b.pueblo, 'es'))
const previstasDeMes = (año, mes) => MUNICIPIOS.flatMap(m => fiestas.previstasDe(m.ine, año).filter(d => d.mes === mes).map(d => ({ fecha: d.iso, nombre: d.nombre, m })))
  .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.m.name.localeCompare(b.m.name, 'es'))

// Una fila por día: «sábado 15» → los pueblos, con el nombre de la fiesta si se sabe
function porDias(lista) {
  const dias = new Map()
  for (const f of lista) dias.set(f.fecha, [...(dias.get(f.fecha) || []), f])
  return tabla(['Día', 'Pueblos'], [...dias].map(([iso, l]) => {
    const d = fiestas.fecha(iso)
    return [`${mayuscula(d.semana)}\u00a0${d.dia}`, l.map(f => aPueblo(f.m) + (f.nombre ? ` <span class="muted">(${esc(f.nombre)})</span>` : '')).join(', ')]
  }))
}

function paginaMes(i, { base, hoy = fiestas.hoyMadrid() }) {
  const mes = MESES[i]
  const num = i + 1
  const lista = deMes(ULTIMO_AÑO, num)
  const pueblos = new Set(lista.map(f => f.ine)).size
  // El próximo mes de ese nombre: este año o el que viene. Si aún no está publicado, lo que se puede prever
  const [este, mesHoy] = [+hoy.slice(0, 4), +hoy.slice(5, 7)]
  const que = num >= mesHoy ? este : este + 1
  const previstas = que > ULTIMO_AÑO ? previstasDeMes(que, num) : []
  const pasado = `${ULTIMO_AÑO}-${String(num).padStart(2, '0')}` < hoy.slice(0, 7)

  const dias = veces(lista.map(f => f.fecha))
  const top = dias.filter(([, k]) => k === dias[0]?.[1])
  const comarcas = veces(lista.map(f => comarcaDe(f.ine)?.nombre).filter(Boolean))
  const nombres = veces(lista.map(f => f.nombre).filter(x => x && !/^fiestas? /i.test(x))).filter(([, k]) => k > 1).slice(0, 4)
  const datos = [`En ${mes} de ${ULTIMO_AÑO} ${pasado ? 'hubo' : 'hay'} fiesta local en ${plural(pueblos, 'un pueblo', 'pueblos')} de la provincia.`]
  if (top.length === 1 && top[0][1] > 1) {
    const d = fiestas.fecha(top[0][0])
    datos.push(`El día con más pueblos de fiesta ${pasado ? 'fue' : 'es'} el ${d.semana} ${d.dia}, con ${top[0][1]}.`)
  }
  if (nombres.length) datos.push(`Entre las que tienen nombre en el calendario, ${nombres.length === 1 ? 'la que más se repite es' : 'las que más se repiten son'} ${esc(enumera(nombres.map(([x]) => x)))}.`)
  if (comarcas.length > 1 && comarcas[0][1] > comarcas[1][1]) {
    const c = COMARCAS.find(x => x.nombre === comarcas[0][0])
    datos.push(`La comarca con más fechas es <a href="${c.url}">${esc(c.nombre)}</a>.`)
  }

  const deMatanza = matanzas.events().filter(e => e.fecha_inicio.slice(5, 7) === String(num).padStart(2, '0') && e.fecha_inicio >= hoy)
  const secciones = []
  if (previstas.length) {
    secciones.push(`<section id="previstas"><h2>Previstas para ${mes} de ${que}</h2><p>El calendario de ${que} aún no está publicado. Estos pueblos han celebrado su fiesta el mismo día los últimos años ` +
      `(o a la misma distancia de la Pascua), así que lo normal es que se repita. Confírmalo antes de ir.</p>${porDias(previstas)}</section>`)
  } else if (que > ULTIMO_AÑO) {
    secciones.push(`<section id="previstas"><h2>${mayuscula(mes)} de ${que}</h2><p>El calendario de ${que} aún no está publicado, y ninguna de las fiestas de este mes cae siempre igual como para darla por prevista.</p></section>`)
  }
  if (lista.length) secciones.push(`<section id="dias"><h2>Día a día: ${mes} de ${ULTIMO_AÑO}</h2>${pasado ? `<p>Son las fechas ya publicadas y sirven de orientación: muchos pueblos cambian de día cada año.</p>` : ''}${porDias(lista)}</section>`)
  if (deMatanza.length) {
    const f = httpUrl(deMatanza[0].enlace_contenido)
    const porFecha = new Map()
    for (const e of deMatanza) porFecha.set(e.fecha_inicio, [...(porFecha.get(e.fecha_inicio) || []), e])
    secciones.push(`<section id="matanzas"><h2>Matanzas tradicionales en ${mes}</h2><p>Citas que quedan del circuito de matanzas de la Diputación esta temporada.${f ? ` <span class="fuente">(${enlace(f, 'Diputación de Salamanca')})</span>` : ''}</p>` +
      tabla(['Día', 'Pueblos'], [...porFecha].sort(([a], [b]) => a.localeCompare(b)).map(([iso, l]) => {
        const d = fiestas.fecha(iso)
        return [`${mayuscula(d.semana)}\u00a0${d.dia}`, l.map(e => { const m = POR_INE.get(String(e.cod_ine)); return m ? `<a href="/pueblo/${m.slug}">${esc(e.nombre_localidad)}</a>` : esc(e.nombre_localidad) }).join(', ')]
      })) + '</section>')
  }

  return pagina({
    base,
    ruta: `/fiestas/${mes}`,
    titulo: `Fiestas de ${mes} en los pueblos de Salamanca`,
    desc: `Qué pueblos de Salamanca están de fiesta en ${mes}, día a día: ${pueblos} pueblos en ${ULTIMO_AÑO}${previstas.length ? ` y las fechas previstas para ${que}` : ''}.`,
    pasos: [['Fiestas', '/fiestas'], [mayuscula(mes), `/fiestas/${mes}`]],
    cuerpo: `<p class="miga"><a href="/fiestas">Fiestas de Salamanca</a></p><h1>Fiestas de ${mes} en los pueblos de Salamanca</h1>` +
      `<p>${SOBRE[mes]}</p><p>${datos.join(' ')}</p>` + secciones.join('') +
      `<nav class="meses" aria-label="Otros meses"><h2>Otros meses</h2><ul class="indice">${MESES.map((x, j) => (j === i ? '' : `<li><a href="/fiestas/${x}">${mayuscula(x)}</a></li>`)).join('')}</ul></nav>` +
      '<p class="muted">Son los festivos locales de cada municipio: las verbenas y los actos suelen ocupar más días. El programa lo publica el ayuntamiento.</p>' +
      fuentes([F_FIESTAS, F_COMARCAS])
  })
}


function paginaFiestas({ base, hoy = fiestas.hoyMadrid() }) {
  const año = MESES.map((mes, i) => ({ mes, lista: deMes(ULTIMO_AÑO, i + 1) }))
  const total = año.reduce((s, x) => s + x.lista.length, 0)
  const max = año.reduce((a, b) => (b.lista.length > a.lista.length ? b : a))
  const min = año.reduce((a, b) => (b.lista.length < a.lista.length ? b : a))
  const conDatos = new Set(año.flatMap(x => x.lista.map(f => f.ine))).size
  const verano = año.slice(5, 9).reduce((s, x) => s + x.lista.length, 0)
  const prox = fiestas.todas(hoy).filter(f => f.proxima).sort((a, b) => a.proxima.fecha.localeCompare(b.proxima.fecha)).slice(0, 12)
  const [dia, k] = veces(año.flatMap(x => x.lista.map(f => f.fecha)))[0]
  const d = fiestas.fecha(dia)
  return pagina({
    base,
    ruta: '/fiestas',
    titulo: 'Fiestas de los pueblos de Salamanca, mes a mes',
    desc: `Cuándo son las fiestas de los pueblos de Salamanca: las próximas y el calendario de los doce meses, con las fechas de ${ULTIMO_AÑO} de ${conDatos} municipios.`,
    pasos: [['Fiestas', '/fiestas']],
    cuerpo: '<h1 class="sola">Fiestas de los pueblos de Salamanca</h1>' +
      `<p>Cada municipio tiene hasta dos festivos locales al año, a menudo los de sus patrones. En ${ULTIMO_AÑO} suman ${miles(total)} fechas en los ${conDatos} pueblos de los que hay datos, ` +
      `y el ${Math.round((verano / total) * 100)} % cae entre junio y septiembre. El mes con más es <a href="/fiestas/${max.mes}">${max.mes}</a>, con ${max.lista.length}, y el que menos, <a href="/fiestas/${min.mes}">${min.mes}</a>, con ${min.lista.length}. ` +
      `El día en que más pueblos coinciden es el ${d.dia} de ${d.mesTexto}: ${k} a la vez.</p>` +
      '<section id="proximas"><h2>Las próximas</h2>' + tabla(['Día', 'Pueblo'], prox.map(f => [
        `${mayuscula(f.proxima.texto)}`, `<a href="/pueblo/${POR_INE.get(f.cod_ine).slug}">${esc(f.municipality_name)}</a>${f.proxima.nombre ? `, ${esc(f.proxima.nombre)}` : ''}${f.proxima.confirmada ? '' : ' <span class="muted">(prevista)</span>'}`])) +
      (prox.some(f => !f.proxima.confirmada) ? '<p class="muted">«Prevista»: ese día se ha repetido los últimos años, pero el calendario aún no está publicado.</p>' : '') + '</section>' +
      '<section id="meses"><h2>Mes a mes</h2>' + tabla(['Mes', `Fiestas en ${ULTIMO_AÑO}`, 'Día con más pueblos'], año.map(({ mes, lista }) => {
        const [[f, c] = []] = veces(lista.map(x => x.fecha))
        return [`<a href="/fiestas/${mes}">${mayuscula(mes)}</a>`, lista.length, f && c > 1 ? `${fiestas.fecha(f).dia} de ${mes} (${c})` : '–']
      })) + '</section>' +
      '<section id="como"><h2>Por qué cambian de fecha</h2><p>De los catorce festivos laborales del año, dos los propone cada ayuntamiento, y la Junta publica la lista. ' +
      'Unos pueblos eligen siempre el día del santo. Otros lo pasan al viernes o al lunes si cae en fin de semana, y otros siguen a la Pascua, que se mueve. ' +
      'Por eso aquí cada fecha lleva su año, y las que aún no se han publicado salen como previstas solo si se repiten siempre.</p></section>' +
      '<p>Si buscas un pueblo concreto, está en la <a href="/pueblos">lista por comarcas</a>.</p>' + fuentes([F_FIESTAS])
  })
}

// ---------- Quiénes somos ----------

// Firma infoSalamanca, sin nombres ni correo: el responsable legal y el contacto están en /privacidad.html
function paginaQuienes({ base, canal = null }) {
  const total = MUNICIPIOS.length
  const conFiestas = fiestas.todas().length
  return pagina({
    base,
    ruta: '/quienes-somos',
    titulo: 'Quiénes somos: qué es infoSalamanca y de dónde salen sus datos',
    desc: 'infoSalamanca reúne la información pública de los 362 pueblos de Salamanca. Qué hay en la web, de dónde sale cada dato, cómo corregirlo y cómo contactar.',
    pasos: [['Quiénes somos', '/quienes-somos']],
    tipo: 'AboutPage',
    cuerpo: '<h1 class="sola">Quiénes somos</h1>' +
      `<p>infoSalamanca es una web sobre los ${total} pueblos de la provincia de Salamanca. Reúne información pública que está repartida por muchos sitios ` +
      'y la ordena por pueblos, para que saber cuándo son las fiestas de uno o qué hay que ver en él no lleve media tarde.</p>' +
      '<p>No es una web oficial: no es de la Diputación, ni de la Junta, ni de ningún ayuntamiento. Para un trámite o un dato con valor legal hay que ir a la fuente, y por eso la citamos.</p>' +
      '<section id="que-hay"><h2>Qué hay en la web</h2><ul>' +
      '<li><strong><a href="/">El mapa</a></strong>: la ficha de cada pueblo, el tiempo, la agenda cultural, los carteles de las fiestas y las rutas.</li>' +
      '<li><strong><a href="/pueblos">Una página por pueblo</a></strong>: fiestas, qué ver, historia, población desde 1842 y pueblos cercanos.</li>' +
      `<li><strong><a href="/fiestas">El calendario de fiestas</a></strong>, mes a mes. Tenemos fechas de ${conFiestas} de los ${total} pueblos.</li>` +
      (canal ? `<li><strong>La agenda de la semana</strong>, por correo y en el ${enlace(canal, 'canal de WhatsApp')}.</li>` : '') +
      '</ul></section>' +
      '<section id="datos"><h2>De dónde salen los datos</h2>' + tabla(['Qué', 'Fuente'], [
        ['Fiestas locales', enlace(FUENTE.url, 'Junta de Castilla y León')],
        ['Monumentos', enlace('https://analisis.datosabiertos.jcyl.es/explore/dataset/relacion-monumentos/', 'Junta de Castilla y León')],
        ['Productores', 'Tierra de Sabor, Junta de Castilla y León'],
        ['Censos desde 1842', enlace('https://www.ine.es/intercensal/', 'INE')],
        ['El tiempo', 'AEMET, InfoRiego, Meteoclimatic y Open-Meteo'],
        ['Agenda cultural', 'Junta de Castilla y León, Diputación y Turismo de Salamanca'],
        ['Historia', 'Extractos de Wikipedia, con enlace al artículo']
      ]) + '</section>' +
      '<section id="como"><h2>Cómo trabajamos</h2>' +
      '<p>El texto de las páginas de los pueblos se compone a partir de esos datos, con el mismo esquema para todos. Si de un pueblo no hay un dato, ese apartado no sale: preferimos un hueco a rellenarlo.</p>' +
      '<p>Las fiestas llevan siempre su año, porque muchos pueblos cambian de día. Cuando el calendario del año siguiente no está publicado, solo damos como «prevista» una fecha que se ha repetido los años anteriores, y lo decimos.</p>' +
      '<p>El asistente del mapa (la rana) redacta sus respuestas con inteligencia artificial a partir de los datos de la web. Puede equivocarse: si la fecha o el horario importan, compruébalos en la ficha del pueblo o en el ayuntamiento.</p></section>' +
      '<section id="corregir"><h2>Si algo está mal</h2>' +
      '<p>Dínoslo, sobre todo si es tu pueblo. En la ficha de cada uno, en el mapa, puedes proponer un cambio o mandar el cartel de las fiestas. Lo revisamos a mano antes de publicarlo. ' +
      'Para cualquier otra cosa, el correo de contacto está en <a href="/privacidad.html">Privacidad y contacto</a>.</p></section>' +
      '<section id="dinero"><h2>Cómo se paga</h2>' +
      '<p>Consultar la web es gratis y no hace falta registrarse. Para pagar el dominio y el servidor, las páginas de los pueblos pueden llevar un anuncio de Google, siempre marcado como «Publicidad». ' +
      'Los productores que aparecen están ahí porque tienen la marca Tierra de Sabor, no porque paguen.</p>' +
      '<p>Quién es el responsable de los datos personales y qué guardamos está en <a href="/privacidad.html">Privacidad</a>.</p></section>'
  })
}

// ---------- Rutas ----------

function createRouter({ env = process.env, fetchImpl } = {}) {
  const router = express.Router()
  const datosFrontend = datosDelFrontend(env, fetchImpl)
  const enviar = (res, html) => res.set('Cache-Control', 'public, max-age=3600').type('text/html; charset=utf-8').send(html)
  const noEsta = (req, res, donde, texto) => res.status(404).type('text/html; charset=utf-8').send(documento({
    base: baseUrl(env, req), robots: 'noindex', titulo: 'Página no encontrada · infoSalamanca', desc: 'No hay ninguna página con esa dirección.',
    cuerpo: `<main><h1 class="sola">Esa página no está</h1><p>Prueba en <a href="${donde}">${texto}</a>.</p></main>`
  }))

  router.get('/sitio/pueblos', (req, res) => enviar(res, paginaPueblos({ base: baseUrl(env, req) })))
  router.get('/sitio/quienes-somos', (req, res) => enviar(res, paginaQuienes({
    base: baseUrl(env, req), canal: httpUrl(String(env.WHATSAPP_CHANNEL_URL || '').trim())
  })))
  router.get('/sitio/comarca', (req, res) => res.redirect(302, '/pueblos'))
  router.get('/sitio/comarca/:slug', async (req, res) => {
    const c = COMARCAS.find(x => x.slug === plano(req.params.slug))
    if (!c) return noEsta(req, res, '/pueblos', 'la lista de pueblos por comarcas')
    if (c.url !== `/comarca/${req.params.slug}`) return res.redirect(301, c.url)
    enviar(res, paginaComarca(c, { base: baseUrl(env, req), datos: await datosFrontend() }))
  })
  router.get('/sitio/fiestas', (req, res) => enviar(res, paginaFiestas({ base: baseUrl(env, req) })))
  router.get('/sitio/fiestas/:mes', (req, res) => {
    const pedido = plano(req.params.mes)
    const i = MESES.indexOf(pedido)
    if (i < 0) return noEsta(req, res, '/fiestas', 'el calendario de fiestas')
    if (pedido !== req.params.mes) return res.redirect(301, `/fiestas/${pedido}`)
    enviar(res, paginaMes(i, { base: baseUrl(env, req) }))
  })
  return router
}

module.exports = createRouter()
module.exports.createRouter = createRouter
module.exports._test = { paginaPueblos, paginaComarca, paginaMes, paginaFiestas, paginaQuienes, censoDe }
