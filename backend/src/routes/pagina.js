// La portada y las fichas (/?pueblo=37001) para los buscadores. El index.html de Vue es el mismo para todas y
// llega vacío (<div id="app"></div>): Google veía 362 páginas con el mismo título y sin texto.
//   GET /api/sitio/pagina             → la portada: canónica, descripción y su texto (textoPortada)
//   GET /api/sitio/pagina?pueblo=…    → la ficha: su título, su descripción, su canónica, un párrafo y los pueblos cercanos
// Lo que va dentro de #app lo sustituye Vue al montar la página; el texto de la portada y el de la ficha los vuelve a poner.
// nginx sirve aquí «location = /»; si el backend no responde, sirve el index.html tal cual.
// El index.html se pide al contenedor del frontend (FRONTEND_INTERNAL_URL) y se guarda un minuto.
//
// El texto de la ficha se escribe con los datos de cada pueblo, para que Google vea en cada una algo propio y no solo
// lo que la ficha copia de Wikipedia: comarca, distancia a la capital, censos, fiestas locales, monumentos, ruta
// cultural, productores de Tierra de Sabor y web del ayuntamiento. Cada frase sale solo si hay dato.
// La comarca y los censos son los JSON que ya sirve el frontend (/data/comarcas.json y /data/poblacion.json): se
// piden a su contenedor y se guardan una hora; si no llegan, la ficha sale sin esas dos frases.
//
// La canónica de la ficha es la página de lectura del pueblo, /pueblo/la-alberca (routes/pueblo.js).
const express = require('express')
const MUNICIPIOS = require('../data/municipios-salamanca.json').municipios
const HISTORIA = require('../data/town-history.json').towns
const RUTAS = require('../data/rutas-culturales.json').rutas
const TIERRA_SABOR = require('../data/tierra-sabor.json').empresas
const AYUNTAMIENTOS = require('../data/ayuntamientos-web.json')
const fiestas = require('../helpers/fiestasLocales')
const { bibliotecaDe } = require('../helpers/bibliotecas')
const { COMARCAS } = require('../helpers/comarcas')
const { fiestasDe, dias } = fiestas
const { baseUrl } = require('./sitio')._test

const CERCANOS = 8
const CACHE_MS = 60 * 1000
const CACHE_DATOS_MS = 60 * 60 * 1000
const INE_CAPITAL = '37274'
const MAX_MONUMENTOS = 6
const MAX_PRODUCTORES = 4

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const miles = (n) => Number(n).toLocaleString('es-ES')

// Distancia en km entre dos pueblos (haversine)
function km(a, b) {
  const rad = (x) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

function cercanos(m, municipios, n = CERCANOS) {
  if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) return []
  return municipios
    .filter(o => o.ine !== m.ine && Number.isFinite(o.lat) && Number.isFinite(o.lon))
    .map(o => ({ ...o, km: km(m, o) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, n)
}

const ESTILO = 'max-width:42rem;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif;line-height:1.5;color:#222'

// «a, b y c»
// «A, B y C»; «e» ante i- o hi- (Bogajo e Hinojosa, pero nieve y hielo), también si va dentro de un enlace
const enumera = (xs) => {
  const ultimo = xs[xs.length - 1]
  const y = /^(<[^>]*>)?h?[ií](?![aeo])/i.test(ultimo || '') ? 'e' : 'y'
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${y} ${ultimo}`
}
const unicos = (xs) => [...new Set(xs.filter(Boolean))]

// Por pueblo (código INE): las rutas culturales que pasan por él y los productores de Tierra de Sabor
const RUTAS_POR_PUEBLO = new Map()
for (const r of RUTAS) {
  for (const p of r.tramos.flatMap(t => t.paradas || [])) {
    const ine = String(p.ine)
    if (!RUTAS_POR_PUEBLO.has(ine)) RUTAS_POR_PUEBLO.set(ine, [])
    if (!RUTAS_POR_PUEBLO.get(ine).includes(r)) RUTAS_POR_PUEBLO.get(ine).push(r)
  }
}
const PRODUCTORES_POR_PUEBLO = new Map()
for (const e of TIERRA_SABOR) {
  const ine = String(e.cod_ine)
  if (!PRODUCTORES_POR_PUEBLO.has(ine)) PRODUCTORES_POR_PUEBLO.set(ine, [])
  PRODUCTORES_POR_PUEBLO.get(ine).push(e)
}

// Los datos de un pueblo que usa el texto. extra: { comarcas, poblacion } del frontend (pueden faltar).
function datosDe(m, municipios, extra = {}) {
  const ine = String(m.ine)
  const capital = municipios.find(o => String(o.ine) === INE_CAPITAL)
  const censo = extra.poblacion?.towns?.[ine]?.pop
  const web = AYUNTAMIENTOS[ine]?.web
  return {
    comarca: extra.comarcas?.[ine] || null,
    kmCapital: capital && ine !== INE_CAPITAL && Number.isFinite(m.lat) ? Math.round(km(m, capital)) : null,
    censo: Array.isArray(censo) && Array.isArray(extra.poblacion?.years) ? { años: extra.poblacion.years, pop: censo } : null,
    fiestas: fiestasDe(ine)[0] || null, // las del último año que ha publicado la Junta
    monumentos: unicos((HISTORIA[ine]?.monuments || []).map(x => x.name)).slice(0, MAX_MONUMENTOS),
    rutas: RUTAS_POR_PUEBLO.get(ine) || [],
    productores: PRODUCTORES_POR_PUEBLO.get(ine) || [],
    web: /^https?:\/\//.test(web || '') ? web : null
  }
}

// «En 1842 tenía 252 habitantes y llegó a 1.058 en 1950; en el censo de 2021 eran 167.»
function fraseCenso(nombre, { años, pop }) {
  const puntos = años.map((a, i) => ({ a, n: pop[i] })).filter(p => Number.isFinite(p.n) && p.n > 0)
  if (puntos.length < 3) return ''
  const primero = puntos[0]
  const ultimo = puntos[puntos.length - 1]
  const max = puntos.reduce((x, p) => (p.n > x.n ? p : x))
  if (max === ultimo) {
    return `En el censo de ${primero.a} ${nombre} tenía ${miles(primero.n)} habitantes, y en el de ${ultimo.a}, ${miles(ultimo.n)}: ` +
      'nunca había tenido tantos.'
  }
  const caida = Math.round((1 - ultimo.n / max.n) * 100)
  const desde = max === primero ? `En ${primero.a} tenía ${miles(primero.n)} habitantes` :
    `En ${primero.a} tenía ${miles(primero.n)} habitantes y llegó a ${miles(max.n)} en ${max.a}`
  return `${desde}; en el censo de ${ultimo.a} eran ${miles(ultimo.n)}` + (caida > 0 ? `, un ${caida} % menos que en ${max.a}.` : '.')
}

// h: la etiqueta de los apartados. enApp: el texto que muestra la propia ficha de Vue («Sobre el pueblo»), sin las
// frases que remiten a la ficha del mapa.
function textoFicha(m, d, { h = 'h2', enApp = false } = {}) {
  const n = esc(m.name)
  const partes = []
  const donde = d.comarca ? `de la comarca de ${esc(d.comarca)}, en la provincia de Salamanca` : 'de la provincia de Salamanca'
  const lejos = d.kmCapital != null ? `, a ${d.kmCapital} km de la capital` : ''
  const hab = Number.isFinite(m.poblacion) ? ` Tiene ${miles(m.poblacion)} habitantes.` : ''
  partes.push(`<p>${n} es un municipio ${donde}${lejos}.${hab}</p>`)
  const censo = d.censo && fraseCenso(n, d.censo)
  if (censo) partes.push(`<p>${censo}</p>`)

  if (d.fiestas) {
    const uno = d.fiestas.dias.length === 1
    partes.push(`<${h}>Fiestas de ${n}</${h}><p>Fiestas locales de ${d.fiestas.año}: ${dias(d.fiestas.dias)}, según el calendario ` +
      `de la Junta de Castilla y León. ${uno ? 'El día puede' : 'Los días pueden'} cambiar de un año a otro.` +
      (enApp ? '' : ' En la ficha del mapa tienes cuántos días faltan y, si los hay, los carteles de las fiestas.') + '</p>')
  }

  const queVer = []
  if (d.monumentos.length) queVer.push(`<p>Patrimonio de ${n}: ${esc(enumera(d.monumentos))}.</p>`)
  for (const r of d.rutas) {
    const lema = r.lema.replace(/^"[^"]*":\s*/, '')
    queVer.push(`<p>${n} está en la ruta «${esc(r.nombre)}»: ${esc(lema.charAt(0).toLowerCase() + lema.slice(1))}.</p>`)
  }
  if (queVer.length) partes.push(`<${h}>Qué ver en ${n}</${h}>${queVer.join('')}`)

  if (d.productores.length) {
    const nombres = d.productores.slice(0, MAX_PRODUCTORES).map(e => esc(e.nombre))
    const mas = d.productores.length > MAX_PRODUCTORES ? ` y ${d.productores.length - MAX_PRODUCTORES} más` : ''
    const tipos = unicos(d.productores.flatMap(e => (e.productos || []).map(p => p.categoria))).slice(0, 4).map(c => esc(c.toLowerCase()))
    const que = tipos.length ? `: ${enumera(tipos)}` : ''
    const uno = d.productores.length === 1
    partes.push(`<${h}>Productos de ${n}</${h}><p>${uno ? 'Tiene un productor' : `Tiene ${d.productores.length} productores`} ` +
      `con la marca Tierra de Sabor${que}. ${uno ? 'Es' : 'Son'} ${enumera(nombres)}${mas}.</p>`)
  }

  const biblio = bibliotecaDe(m.ine)
  if (biblio) {
    partes.push(`<${h}>Biblioteca de ${n}</${h}><p><a href="${biblio.url}">Catálogo de la biblioteca</a>: ${miles(biblio.libros.length)} títulos, ` +
      'con buscador por autor, título y materia.</p>')
  }

  if (d.web) partes.push(`<p>Web del ayuntamiento: <a href="${esc(d.web)}" rel="nofollow">${esc(d.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a></p>`)
  if (enApp) partes.push(`<p><a href="/pueblo/${m.slug}">Leer más sobre ${n}: fiestas, historia y qué ver ›</a></p>`)
  if (!enApp) partes.push('<p>En infoSalamanca lo tienes en el mapa interactivo de la provincia, con el tiempo, la agenda de eventos, ' +
    'su historia y cómo ha cambiado su población.</p>')
  return partes.join('')
}

function fichaHtml(m, municipios, extra) {
  const lista = cercanos(m, municipios)
    .map(o => `<li><a href="/pueblo/${o.slug}">${esc(o.name)}</a> (${Math.round(o.km)} km)</li>`).join('')
  return `<main style="${ESTILO}">` +
    `<h1>${esc(m.name)}</h1>` +
    textoFicha(m, datosDe(m, municipios, extra)) +
    `<p><a href="/pueblo/${m.slug}">Más sobre ${esc(m.name)}: fiestas, historia y qué ver</a></p>` +
    (lista ? `<h2>Pueblos cercanos</h2><ul>${lista}</ul>` : '') +
    '<p><a href="/">Mapa de todos los pueblos de Salamanca</a></p>' +
    PIE +
    '</main>'
}

// El texto de la portada. Lo sirve el servidor y lo conserva la web: main.js lo coge antes de que Vue vacíe #app y
// PortadaTexto.vue lo pone debajo del mapa (si se entró por otro sitio, lo pide a /api/sitio/texto?portada).
function textoPortada(municipios, hoy = fiestas.hoyMadrid()) {
  const porIne = new Map(municipios.map(m => [String(m.ine), m]))
  const a = (m, texto = m.name) => `<a href="/pueblo/${m.slug}">${esc(texto)}</a>`
  const partes = []
  const total = municipios.reduce((s, m) => s + (m.poblacion || 0), 0)
  partes.push('<h1>Los pueblos de Salamanca, en un mapa y uno a uno</h1>' +
    `<p>La provincia de Salamanca tiene ${municipios.length} municipios y ${miles(total)} habitantes. Aquí está cada uno con sus fiestas, su historia, ` +
    'su patrimonio y cómo ha cambiado su población desde 1842. En el mapa se ven además el tiempo, la agenda cultural y los carteles de las fiestas.</p>' +
    '<p>Pulsa un pueblo en el mapa, búscalo por su nombre o empieza por la <a href="/pueblos">lista de pueblos por comarcas</a>.</p>')

  const prox = fiestas.todas(hoy).filter(f => f.proxima && porIne.has(f.cod_ine))
    .sort((x, y) => x.proxima.fecha.localeCompare(y.proxima.fecha)).slice(0, 6)
  if (prox.length) {
    partes.push('<h2>Próximas fiestas en los pueblos</h2><ul>' + prox.map(f =>
      `<li>${f.proxima.texto.charAt(0).toUpperCase() + f.proxima.texto.slice(1)}: ${a(porIne.get(f.cod_ine))}` +
      `${f.proxima.nombre ? `, ${esc(f.proxima.nombre)}` : ''}${f.proxima.confirmada ? '' : ' (fecha prevista, sin confirmar)'}</li>`).join('') +
      '</ul><p>Son los festivos locales que publica la Junta de Castilla y León. En el <a href="/fiestas">calendario de fiestas</a> están todos: ' +
      `${enumera(fiestas.MESES.map(m => `<a href="/fiestas/${m}">${m}</a>`))}.</p>`)
  }

  partes.push(`<h2>La provincia por comarcas</h2><ul class="columnas">${COMARCAS.map(c =>
    `<li><a href="${c.url}">${esc(c.nombre)}</a> (${c.pueblos.length === 1 ? esc(c.pueblos[0].name) : `${c.pueblos.length} pueblos`})</li>`).join('')}</ul>`)

  const conMas = municipios.map(m => ({ m, mon: unicos((HISTORIA[m.ine]?.monuments || []).map(x => x.name)) }))
    .filter(x => x.mon.length > 1).sort((x, y) => y.mon.length - x.mon.length || y.m.poblacion - x.m.poblacion)
  const enCapital = conMas.find(x => String(x.m.ine) === INE_CAPITAL)
  const fuera = conMas.filter(x => x !== enCapital).slice(0, 7)
  if (fuera.length) {
    partes.push('<h2>Pueblos con más patrimonio</h2><p>Son los que más monumentos tienen en el catálogo de la Junta de Castilla y León' +
      `${enCapital ? `, sin contar la capital: ${a(enCapital.m)} reúne ${enCapital.mon.length}` : ''}.</p><ul>` +
      fuera.map(({ m, mon }) => `<li>${a(m)}: ${esc(mon.length > 2 ? `${mon.slice(0, 2).join(', ')} y ${mon.length - 2} más` : enumera(mon))}.</li>`).join('') + '</ul>')
  }

  const rutas = RUTAS.map(r => ({ r, pueblos: unicos(r.tramos.flatMap(t => t.paradas || []).map(p => String(p.ine))).map(i => porIne.get(i)).filter(Boolean) }))
    .filter(x => x.pueblos.length)
  if (rutas.length) {
    partes.push('<h2>Rutas culturales</h2><ul>' + rutas.map(({ r, pueblos }) =>
      `<li><strong>${esc(r.nombre)}</strong>. ${esc(r.lema.replace(/^"[^"]*":\s*/, '').replace(/^./, c => c.toUpperCase()))}. ` +
      `${pueblos.length > 4 ? `Pasa por ${pueblos.length} pueblos, entre ellos ${enumera(pueblos.slice(0, 3).map(m => a(m)))}` : `Pasa por ${enumera(pueblos.map(m => a(m)))}`}.</li>`).join('') +
      '</ul><p>En el mapa se ven dibujadas: están en «Turismo», en «Rutas culturales».</p>')
  }

  partes.push('<h2>De dónde salen los datos</h2><p>Las fiestas, los monumentos y los productores de Tierra de Sabor son datos de la Junta de Castilla y León; ' +
    'los censos, del INE; parte de la agenda, de la Diputación de Salamanca, y la historia de cada pueblo, de extractos de Wikipedia. ' +
    'Cada página dice de dónde sale lo suyo. ¿Hay algo mal? En la ficha de cada pueblo puedes proponer el cambio.</p>')

  const todos = [...municipios].sort((x, y) => x.name.localeCompare(y.name, 'es'))
  partes.push(`<details><summary>Todos los pueblos, de la A a la Z</summary><ul class="columnas">${todos.map(m => `<li>${a(m)}</li>`).join('')}</ul></details>`)
  return partes.join('')
}

const portadaHtml = (municipios) => `<main style="${ESTILO}"><div id="portada">${textoPortada(municipios)}</div>${PIE}</main>`

// Enlaces fijos al pie: el tiempo y la privacidad (quién es el responsable, el contacto y los anuncios)
const PIE = '<p><a href="/pueblos">Pueblos por comarcas</a> · <a href="/fiestas">Fiestas mes a mes</a> · <a href="/tiempo.html">El tiempo en los pueblos</a> · <a href="/quienes-somos">Quiénes somos</a> · <a href="/privacidad.html">Privacidad y contacto</a></p>'
const NOMBRE = 'infoSalamanca'

const DESC_PORTADA = 'Mapa interactivo de los pueblos de Salamanca: el tiempo, la agenda de eventos, los carteles de las fiestas y la información de cada municipio.'

// Pone en el index.html de Vue la cabecera y el contenido de la página que se pide.
// query: el de la petición. Con un pueblo válido, su ficha; sin nada, la portada; con otra cosa (?carteles, ?juego…), tal cual.
// datos: { comarcas, poblacion } del frontend, para el texto de las fichas (puede faltar).
function pagina(indexHtml, { base, query = {}, municipios = MUNICIPIOS, datos = {} }) {
  const validos = municipios.filter(m => /^37\d{3}$/.test(String(m.ine)))
  const ine = String(query.pueblo || '').match(/^37\d{3}$/)?.[0]
  const m = ine && validos.find(x => String(x.ine) === ine)
  let head, cuerpo
  if (m) {
    // Lo que se busca de un pueblo: «fiestas de X», «X tiempo», «qué ver en X». Google ya pone el nombre del sitio aparte.
    const titulo = `${m.name} (Salamanca): fiestas, tiempo y qué ver`
    const desc = `Fiestas, agenda de eventos, el tiempo y qué ver en ${m.name} (Salamanca), con los carteles de las fiestas y los pueblos cercanos en el mapa interactivo.`
    head = { titulo, desc, canonica: `${base}/pueblo/${m.slug}` }
    cuerpo = fichaHtml(m, validos, datos)
  } else if (Object.keys(query).every(k => /^(utm_.*|fbclid|gclid)$/.test(k))) { // la portada, aunque venga de una campaña
    head = { titulo: null, desc: DESC_PORTADA, canonica: `${base}/`, portada: true }
    cuerpo = portadaHtml(validos)
  } else {
    return indexHtml
  }
  let html = indexHtml
  if (head.titulo) html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(head.titulo)}</title>`)
  const metas = `<meta name="description" content="${esc(head.desc)}">` +
    `<link rel="canonical" href="${esc(head.canonica)}">` +
    (head.titulo ? `<meta property="og:title" content="${esc(head.titulo)}">` : '') +
    `<meta property="og:description" content="${esc(head.desc)}">` +
    `<meta property="og:url" content="${esc(head.canonica)}">` +
    // El nombre del sitio (Google lo pone encima del título en lugar del dominio) y la imagen al compartir
    `<meta property="og:site_name" content="${NOMBRE}"><meta property="og:type" content="website"><meta property="og:locale" content="es_ES">` +
    `<meta property="og:image" content="${esc(base)}/icons/web-512.png"><meta name="twitter:card" content="summary">` +
    (head.portada ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: NOMBRE, alternateName: 'Info Salamanca', url: `${base}/` }).replace(/</g, '\\u003c')}</script>` : '')
  html = html.replace('</head>', `${metas}</head>`)
  return html.replace('<div id="app"></div>', `<div id="app">${cuerpo}</div>`)
}

// El index.html del frontend, guardado un minuto (cambia en cada despliegue)
function indexDelFrontend(env, fetchImpl = fetch) {
  let guardado = null
  let hasta = 0
  return async () => {
    if (guardado && Date.now() < hasta) return guardado
    const url = `${String(env.FRONTEND_INTERNAL_URL || 'http://frontend').replace(/\/+$/, '')}/index.html`
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    const html = await res.text()
    if (!html.includes('<div id="app"></div>')) throw new Error(`${url}: no es el index.html de la web`)
    guardado = html
    hasta = Date.now() + CACHE_MS
    return html
  }
}

// /data/comarcas.json, /data/poblacion.json y /assets/emblems.json (escudos, para /pueblo/…) del frontend, guardados una
// hora. Si fallan, {} durante cinco minutos: la ficha sale igual, sin la comarca ni los censos.
function datosDelFrontend(env, fetchImpl = fetch) {
  let guardado = null
  let hasta = 0
  const pedir = async (ruta) => {
    const url = `${String(env.FRONTEND_INTERNAL_URL || 'http://frontend').replace(/\/+$/, '')}${ruta}`
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    return res.json()
  }
  return async () => {
    if (guardado && Date.now() < hasta) return guardado
    try {
      const [comarcas, poblacion, emblemas] = await Promise.all([pedir('/data/comarcas.json'), pedir('/data/poblacion.json'),
        pedir('/assets/emblems.json').catch(() => ({}))])
      guardado = { comarcas, poblacion, emblemas }
      hasta = Date.now() + CACHE_DATOS_MS
    } catch (e) {
      console.error('[pagina] sin comarcas ni censos del frontend:', e.message)
      guardado = {}
      hasta = Date.now() + 5 * 60 * 1000
    }
    return guardado
  }
}

function createRouter({ env = process.env, municipios = MUNICIPIOS, fetchImpl } = {}) {
  const router = express.Router()
  const index = indexDelFrontend(env, fetchImpl)
  const datosFrontend = datosDelFrontend(env, fetchImpl)
  // El mismo texto para la sección «Sobre el pueblo» de la ficha de Vue: al montar, Vue sustituye lo que sirve el
  // servidor en #app, y así el texto sigue en la página que guarda Google.
  //   GET /api/sitio/texto?pueblo=37001 → { ine, nombre, html }
  //   GET /api/sitio/texto?portada      → { html }
  router.get('/sitio/texto', async (req, res) => {
    const ine = String(req.query.pueblo || '').match(/^37\d{3}$/)?.[0]
    const validos = municipios.filter(m => /^37\d{3}$/.test(String(m.ine)))
    if ('portada' in req.query) return res.set('Cache-Control', 'public, max-age=3600').json({ html: textoPortada(validos) })
    const m = ine && validos.find(x => String(x.ine) === ine)
    if (!m) return res.status(404).json({ error: 'Pueblo no encontrado' })
    const html = textoFicha(m, datosDe(m, validos, await datosFrontend()), { h: 'h4', enApp: true })
    res.set('Cache-Control', 'public, max-age=3600').json({ ine: String(m.ine), nombre: m.name, html })
  })

  router.get('/sitio/pagina', async (req, res) => {
    let html
    try {
      html = await index()
    } catch (e) {
      console.error('[pagina] sin index.html del frontend:', e.message)
      return res.status(502).type('text/plain').send('') // nginx sirve entonces el index.html tal cual
    }
    const datos = req.query.pueblo ? await datosFrontend() : {}
    res.set('Cache-Control', 'no-cache').type('text/html; charset=utf-8')
      .send(pagina(html, { base: baseUrl(env, req), query: req.query, municipios, datos }))
  })
  return router
}

module.exports = createRouter()
module.exports.createRouter = createRouter
// Lo que comparte con la página de lectura de cada pueblo (routes/pueblo.js)
module.exports.comun = { esc, miles, km, cercanos, enumera, unicos, datosDe, fraseCenso, datosDelFrontend, NOMBRE }
module.exports._test = { pagina, textoPortada, cercanos, km, fraseCenso }
