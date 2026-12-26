// La página de lectura de cada pueblo: /pueblo/la-alberca (nginx la pide en /api/sitio/pueblo/la-alberca).
// Es HTML normal, sin Vue: se lee entera sin JavaScript, y es la que se ofrece a Google (canónica y sitemap). La ficha
// del mapa (/?pueblo=37010) es la herramienta; esta, el texto. Los anuncios, si los hay, solo van aquí.
//
// Cada apartado sale solo si hay datos. Lo propio de la página es lo que se saca de cruzarlos: qué fiestas cambian de
// día, cómo ha ido la población y qué puesto ocupa, qué hay cerca. Lo que viene de Wikipedia, de la Junta o del
// ayuntamiento lleva su fuente al lado y su licencia al final.
// Las fotos de monumentos del mapa no se usan: muchas son de Turismo de Castilla y León, sin licencia libre.
const express = require('express')
const MUNICIPIOS = require('../data/municipios-salamanca.json').municipios
const HISTORIA = require('../data/town-history.json').towns
const DIPUTACION = require('../data/fiestas-diputacion.json').towns
const AYUNTAMIENTOS = require('../data/ayuntamientos-web.json')
const { fiestasDe, dias, diasCortos, resumen, FUENTE: FUENTE_FIESTAS, ULTIMO_AÑO } = require('../helpers/fiestasLocales')
const { esc, miles, cercanos, enumera, unicos, datosDe, fraseCenso, datosDelFrontend, NOMBRE } = require('./pagina').comun
const { httpUrl, enlace, sinProtocolo, mayuscula, plano, graficaHtml, documento, migas, tope } = require('../helpers/paginaLectura')
const { bibliotecaDe } = require('../helpers/bibliotecas')
const { comarcaDe } = require('../helpers/comarcas')
const { baseUrl, anuncios } = require('./sitio')._test

const MAX_HITOS = 18
const MAX_MONUMENTOS = 12
const MAX_PRODUCTORES = 10
const KM_CERCA = 20

const ruta = (m) => `/pueblo/${m.slug}`

// ---------- Historia ----------

const palabras = (s) => new Set(plano(s).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3))
function parecidos(a, b) {
  const x = palabras(a)
  const y = palabras(b)
  const comunes = [...x].filter(w => y.has(w)).length
  return comunes / Math.max(1, Math.min(x.size, y.size))
}

// Los hitos están cortados a unos 240 caracteres («…, al que…»). Si el párrafo de Wikipedia está entero, se completa la
// frase; si no, se deja hasta la última frase acabada, y solo si no hay ninguna, con los puntos suspensivos.
function completa(texto, parrafos = []) {
  if (!/…$/.test(texto)) return texto
  const base = texto.replace(/…$/, '').trim()
  for (const p of parrafos) {
    const i = p.indexOf(base)
    if (i < 0) continue
    const fin = p.slice(i + base.length).search(/[.!?](?=\s|$|\[)/)
    if (fin >= 0 && fin < 400) return p.slice(i, i + base.length + fin + 1)
  }
  const acabada = base.match(/^.{60,}[a-zñáéíóú)»]\.(?=\s)/)
  return acabada ? acabada[0] : texto
}

// Los mismos hechos vienen a la vez de Wikipedia y de la web del ayuntamiento: se queda uno
const PREFERENCIA = ['investigacion', 'wikipedia', 'ayuntamiento', 'jcyl']
function hitos(t) {
  const orden = (e) => PREFERENCIA.indexOf(e.source)
  const salen = []
  const lista = (t?.events || [])
    .filter(e => e.text && e.source !== 'jcyl') // los de la Junta repiten la descripción de los monumentos
    .sort((a, b) => orden(a) - orden(b))
  for (const e of lista) {
    const texto = completa(e.text, t.wikipedia?.paragraphs)
    if (salen.some(s => Math.abs(s.year - e.year) <= 100 && parecidos(s.texto, texto) > 0.6)) continue
    salen.push({ ...e, texto })
  }
  return salen.slice(0, MAX_HITOS).sort((a, b) => a.year - b.year)
}

const NOMBRE_FUENTE = { wikipedia: 'Wikipedia', ayuntamiento: 'web del ayuntamiento' }

function historiaHtml(n, lista) {
  if (!lista.length) return ''
  return `<section id="historia"><h2>Historia de ${n}</h2><ol class="hitos">` + lista.map(e => {
    const fuente = e.fuente || NOMBRE_FUENTE[e.source] || 'fuente'
    const url = httpUrl(e.url)
    return `<li><strong>${esc(e.label || e.year)}</strong><p>${esc(e.texto)} <span class="fuente">(${url ? enlace(url, fuente) : esc(fuente)})</span></p></li>`
  }).join('') + '</ol></section>'
}

// ---------- Fiestas ----------

function fiestasHtml(m, años, hoy) {
  const n = esc(m.name)
  const partes = []
  if (años.length) {
    const u = años[0]
    const pasado = u.año < hoy.getFullYear() || u.dias.every(d => d.iso < hoy.toISOString().slice(0, 10))
    const uno = u.dias.length === 1
    const nombres = unicos(u.dias.map(d => d.nombre))
    partes.push(`<p>${uno ? 'El día de fiesta local' : 'Los días de fiesta local'} de ${n} en ${u.año} ` +
      `${uno ? (pasado ? 'fue' : 'es') : (pasado ? 'fueron' : 'son')} el ${dias(u.dias).replace(' y ', ' y el ')}` +
      `${nombres.length ? `: ${esc(enumera(nombres))}` : ''}.` +
      `${u.año < ULTIMO_AÑO ? ` Los de ${ULTIMO_AÑO} no están en los datos de la Junta.` : ''}</p>`)
    const r = resumen(m.ine, hoy.toISOString().slice(0, 10))
    if (r.proxima && pasado) {
      partes.push(`<p>La próxima ${r.proxima.confirmada ? 'es' : 'sería'} el <strong>${r.proxima.texto} de ${r.proxima.fecha.slice(0, 4)}</strong>. ${r.nota ? esc(r.nota) : ''}</p>`)
    } else if (pasado && r.nota && u.año === ULTIMO_AÑO) partes.push(`<p>${esc(r.nota)}</p>`)
    if (años.length > 1) {
      const clave = (a) => a.dias.map(d => `${d.mes}-${d.dia}`).join()
      const fijas = años.every(a => clave(a) === clave(años[0]))
      const aa = años.map(a => a.año).sort()
      partes.push(fijas ?
        `<p>No se han movido: en ${enumera(aa)} cayeron los mismos días.</p>` :
        '<p>No caen siempre igual. Cada ayuntamiento elige sus dos días al año, y es normal que siga a una fiesta que ' +
        'cambia de fecha o que los pase al viernes o al lunes. Así han quedado los últimos años:</p>')
      partes.push('<div class="tabla"><table><thead><tr><th scope="col">Año</th><th scope="col">Fiestas locales</th></tr></thead><tbody>' +
        años.map(a => `<tr><th scope="row">${a.año}</th><td>` +
          a.dias.map(d => `${d.semana} ${d.dia} de ${d.mesTexto}${d.nombre ? ` <span class="muted">(${esc(d.nombre)})</span>` : ''}`).join('<br>') +
          '</td></tr>').join('') + '</tbody></table></div>')
    }
  } else if (DIPUTACION[m.ine]?.text) {
    partes.push(`<p>La ficha de la Diputación de Salamanca da como fiestas locales de ${n} el ${esc(DIPUTACION[m.ine].text)}, ` +
      'sin decir de qué año.</p>')
  } else return ''
  partes.push('<p class="muted">Son los dos festivos laborales del municipio; las verbenas y los actos suelen ocupar más días. ' +
    'Antes de ir, confirma el programa con el ayuntamiento.</p>')
  return `<section id="fiestas"><h2>Fiestas de ${n}</h2>${partes.join('')}</section>`
}

// ---------- Población ----------

const puesto = (k) => (k === 1 ? 'el más poblado' : `el ${k}.º más poblado`)

function poblacionHtml(m, d, municipios, comarcas) {
  const n = esc(m.name)
  const partes = []
  if (Number.isFinite(m.poblacion)) {
    const detras = (l) => l.filter(o => o.poblacion > m.poblacion).length + 1
    const comarca = d.comarca ? municipios.filter(o => comarcas?.[o.ine] === d.comarca) : []
    partes.push(`<p>Con ${miles(m.poblacion)} habitantes, ${n} es ${puesto(detras(municipios))} de los ${municipios.length} municipios de la provincia` +
      (comarca.length > 2 ? ` y ${puesto(detras(comarca))} de los ${comarca.length} de la comarca de ${esc(d.comarca)}` : '') + '.</p>')
  }
  const puntos = d.censo ? d.censo.años.map((a, i) => ({ a, n: d.censo.pop[i] })).filter(p => Number.isFinite(p.n) && p.n > 0) : []
  if (puntos.length >= 3) partes.push(`<p>${fraseCenso(n, d.censo)}</p>`, graficaHtml(n, puntos))
  return partes.length ? `<section id="poblacion"><h2>Población de ${n}</h2>${partes.join('')}</section>` : ''
}

// ---------- Qué ver ----------

const monumentosDe = (ine) => {
  const vistos = new Set()
  return (HISTORIA[ine]?.monuments || []).filter(x => x.name && !vistos.has(plano(x.name)) && vistos.add(plano(x.name)))
}

function queVerHtml(m, d, vecinos) {
  const n = esc(m.name)
  const partes = []
  const todos = monumentosDe(m.ine)
  const mon = [...todos].sort((a, b) => (b.description ? 1 : 0) - (a.description ? 1 : 0)).slice(0, MAX_MONUMENTOS)
  for (const x of mon) {
    const que = [x.type, (x.periods || []).join(', ')].filter(Boolean).join(' · ')
    partes.push(`<h3>${esc(x.name)}</h3>${que ? `<p class="muted">${esc(que)}</p>` : ''}${x.description ? `<p>${esc(x.description)}</p>` : ''}`)
  }
  if (todos.length > mon.length) partes.push(`<p>Y también: ${esc(enumera(todos.filter(x => !mon.includes(x)).map(x => x.name)))}.</p>`)

  for (const r of d.rutas) {
    const fuente = httpUrl(r.fuente?.url)
    partes.push(`<h3>${esc(r.nombre)}</h3><p>${n} está en esta ruta cultural. ${esc(r.descripcion || '')}` +
      `${fuente ? ` <span class="fuente">(${enlace(fuente, r.fuente.nombre)})</span>` : ''}</p>`)
  }

  // Lo que hay alrededor: sobre todo para los pueblos sin monumentos en el catálogo
  const cerca = vecinos.filter(o => o.km <= KM_CERCA).map(o => ({ o, mon: monumentosDe(o.ine) })).filter(x => x.mon.length).slice(0, 4)
  if (cerca.length) {
    partes.push(`<h3>Cerca de ${n}</h3><ul>` + cerca.map(({ o, mon }) =>
      `<li>En <a href="${ruta(o)}">${esc(o.name)}</a>, a ${Math.max(1, Math.round(o.km))} km: ${esc(enumera(mon.slice(0, 3).map(x => x.name)))}${mon.length > 3 ? ', entre otros' : ''}.</li>`).join('') + '</ul>')
  }
  return partes.length ? `<section id="que-ver"><h2>Qué ver en ${n}${mon.length ? '' : ' y alrededores'}</h2>${partes.join('')}</section>` : ''
}

// ---------- Productos ----------

function productosHtml(n, productores) {
  if (!productores.length) return ''
  const lista = productores.slice(0, MAX_PRODUCTORES).map(e => {
    const que = unicos((e.productos || []).map(p => p.categoria)).slice(0, 4).map(c => c.toLowerCase())
    const web = httpUrl(e.web?.estado === 'ok' ? e.web.final || e.web.url : null)
    const tienda = httpUrl(e.venta?.online?.url)
    return `<li><strong>${esc(e.nombre)}</strong>${que.length ? `: ${esc(enumera(que))}` : ''}.` +
      `${web ? ` ${enlace(web, 'Web')}` : ''}${tienda && tienda !== web ? ` · ${enlace(tienda, 'Tienda en línea')}` : ''}</li>`
  }).join('')
  const resto = productores.length - MAX_PRODUCTORES
  return `<section id="productos"><h2>Productos de ${n}</h2><p>${productores.length === 1 ? 'Un productor' : `${productores.length} productores`} de ${n} ` +
    `${productores.length === 1 ? 'lleva' : 'llevan'} la marca Tierra de Sabor, el sello de los alimentos de Castilla y León.</p><ul>${lista}</ul>` +
    `${resto > 0 ? `<p>Y ${resto} más, en la ficha del mapa.</p>` : ''}</section>`
}

// ---------- Biblioteca ----------

function bibliotecaHtml(n, b) {
  if (!b) return ''
  return `<section id="biblioteca"><h2>Biblioteca de ${n}</h2><p>El catálogo de la biblioteca se puede consultar aquí: ${miles(b.libros.length)} títulos, ` +
    'con buscador por autor, título, materia o número de registro. Está a medias: se está pasando a limpio desde los cuadernos.</p>' +
    `<p><a class="boton" href="${b.url}">Ver el catálogo de la biblioteca</a></p></section>`
}

// ---------- Alrededores ----------

function cercanosHtml(n, vecinos) {
  if (!vecinos.length) return ''
  return `<section id="cerca"><h2>Pueblos cercanos a ${n}</h2><div class="tabla"><table><thead><tr><th scope="col">Pueblo</th>` +
    `<th scope="col">Distancia</th><th scope="col">Habitantes</th><th scope="col">Fiestas ${ULTIMO_AÑO}</th></tr></thead><tbody>` +
    vecinos.map(o => {
      const f = fiestasDe(o.ine).find(a => a.año === ULTIMO_AÑO)
      return `<tr><th scope="row"><a href="${ruta(o)}">${esc(o.name)}</a></th><td>${Math.max(1, Math.round(o.km))} km</td>` +
        `<td>${Number.isFinite(o.poblacion) ? miles(o.poblacion) : '–'}</td><td>${f ? diasCortos(f.dias) : '–'}</td></tr>`
    }).join('') + '</tbody></table></div><p class="muted">Distancias en línea recta.</p></section>'
}

// ---------- Anuncio ----------

// Solo con ADSENSE_CLIENT y ADSENSE_SLOT_PUEBLO. El script de Google se pide cuando el hueco va a verse; si no hay
// anuncio o hay un bloqueador, el hueco desaparece.
function anuncioHtml(ads) {
  if (!ads?.client || !ads.slots.pueblo) return ''
  return '<aside class="ad" id="ad" aria-label="Publicidad"><span>Publicidad · <a href="/privacidad.html">Privacidad</a></span>' +
    `<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(ads.client)}" data-ad-slot="${esc(ads.slots.pueblo)}" data-ad-format="auto" data-full-width-responsive="true"></ins></aside>` +
    '<script>(function(){var c=document.getElementById("ad");function v(){var s=document.createElement("script");s.async=true;s.crossOrigin="anonymous";' +
    `s.src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ads.client)}";` +
    's.onload=function(){(window.adsbygoogle=window.adsbygoogle||[]).push({})};s.onerror=function(){c.remove()};document.head.appendChild(s)}' +
    'if(!("IntersectionObserver" in window))return v();var o=new IntersectionObserver(function(e){if(e.some(function(x){return x.isIntersecting})){o.disconnect();v()}},{rootMargin:"200px"});o.observe(c)})()</script>'
}

// ---------- La página ----------

function paginaPueblo(m, { base, municipios = MUNICIPIOS, datos = {}, ads = null, hoy = new Date() }) {
  const ine = String(m.ine)
  const n = esc(m.name)
  const d = datosDe(m, municipios, datos)
  const vecinos = cercanos(m, municipios, 40)
  const años = fiestasDe(ine)
  const h = hitos(HISTORIA[ine])
  const mon = monumentosDe(ine)
  const escudo = datos.emblemas?.[ine]?.escudo
  const conEscudo = escudo?.thumb && escudo.licencia && httpUrl(escudo.fuente)
  const sede = httpUrl(AYUNTAMIENTOS[ine]?.sede)

  const secciones = [
    ['Fiestas', fiestasHtml(m, años, hoy)],
    ['Qué ver', queVerHtml(m, d, vecinos)],
    ['Historia', historiaHtml(n, h)],
    ['Población', poblacionHtml(m, d, municipios, datos.comarcas)],
    ['Productos', productosHtml(n, d.productores)],
    ['Biblioteca', bibliotecaHtml(n, bibliotecaDe(ine))],
    ['Pueblos cercanos', cercanosHtml(n, vecinos.slice(0, 8))]
  ].filter(([, html]) => html)
  // El anuncio va tras los dos primeros apartados con texto, nunca antes de leer nada
  const conAnuncio = secciones.map(([, html], i) => html + (i === 1 ? anuncioHtml(ads) : '')).join('')

  const com = comarcaDe(ine)?.pueblos.length > 1 ? comarcaDe(ine) : null
  const donde = com ? `<a href="${com.url}">Comarca ${esc(com.de)}</a>` : 'Provincia de Salamanca'
  const capital = d.kmCapital == null && ine === '37274'
  const intro = `<p>${n} es ${capital ? 'la capital' : 'un municipio'} ${!capital && d.comarca ? `de la comarca de ${esc(d.comarca)}, en la provincia de Salamanca` : 'de la provincia de Salamanca'}` +
    `${d.kmCapital != null ? `, a ${d.kmCapital} km de la capital en línea recta` : ''}.` +
    `${Number.isFinite(m.poblacion) ? ` Tiene ${miles(m.poblacion)} habitantes.` : ''}` +
    `${vecinos[0] ? ` El pueblo más cercano es <a href="${ruta(vecinos[0])}">${esc(vecinos[0].name)}</a>.` : ''}</p>`
  const oficiales = [d.web && enlace(d.web, sinProtocolo(d.web)), sede && enlace(sede, 'sede electrónica')].filter(Boolean)

  const wiki = httpUrl(HISTORIA[ine]?.wikipedia?.url)
  const fuentes = [
    años.length && `Fiestas locales: ${enlace(FUENTE_FIESTAS.url, 'Junta de Castilla y León')}, ${FUENTE_FIESTAS.license}.`,
    d.censo && `Censos: ${enlace('https://www.ine.es/intercensal/', 'INE')}, alteraciones de los municipios desde 1842.`,
    mon.length && `Monumentos: ${enlace('https://analisis.datosabiertos.jcyl.es/explore/dataset/relacion-monumentos/', 'Junta de Castilla y León')}, CC BY 4.0.`,
    wiki && h.some(e => e.source === 'wikipedia') && `Historia: extractos de ${enlace(wiki, `«${m.name}» en Wikipedia`)}, ${enlace('https://creativecommons.org/licenses/by-sa/4.0/deed.es', 'CC BY-SA 4.0')}.`,
    d.productores.length && 'Productores: Tierra de Sabor, Junta de Castilla y León.',
    conEscudo && `Escudo: ${escudo.autor ? `${esc(String(escudo.autor).slice(0, 80))}, ` : ''}${enlace(escudo.fuente, escudo.licencia)}.`
  ].filter(Boolean)

  const trozos = []
  if (años.length) trozos.push(`fiestas locales (${dias(años[0].dias)} en ${años[0].año})`)
  if (mon.length) trozos.push(mon.length === 1 ? mon[0].name : `${mon.length} monumentos`)
  if (h.length) trozos.push('historia')
  if (d.censo) trozos.push('población desde 1842')
  trozos.push('pueblos cercanos')
  const canonica = `${base}${ruta(m)}`

  return documento({
    base,
    canonica,
    titulo: `${m.name}${capital ? '' : ' (Salamanca)'}: fiestas, historia y qué ver`,
    desc: `${m.name}${d.comarca ? `, en la comarca de ${d.comarca}` : ' (Salamanca)'}: ${enumera(trozos)}.`,
    ld: {
      '@context': 'https://schema.org',
      '@graph': [
        migas(base, [['Pueblos', '/pueblos'], ...(com ? [[com.nombre, com.url]] : []), [m.name, ruta(m)]]),
        { '@type': 'WebPage', url: canonica, name: `${m.name} (Salamanca)`, inLanguage: 'es', about: {
          '@type': 'City', name: m.name, containedInPlace: { '@type': 'AdministrativeArea', name: 'Provincia de Salamanca' },
          ...(Number.isFinite(m.lat) && Number.isFinite(m.lon) ? { geo: { '@type': 'GeoCoordinates', latitude: m.lat, longitude: m.lon } } : {}),
          ...(wiki ? { sameAs: wiki } : {})
        } }
      ]
    },
    cuerpo: '<main>' +
      `<div class="cabeza">${conEscudo ? `<img src="${esc(escudo.thumb)}" alt="Escudo de ${n}">` : ''}<div><h1>${n}</h1><p class="muted">${donde}</p></div></div>` +
      intro +
      (oficiales.length ? `<p>Ayuntamiento: ${oficiales.join(' · ')}</p>` : '') +
      `<p><a class="boton" href="/?pueblo=${ine}">Abrir ${n} en el mapa</a></p>` +
      `<p class="muted">En el mapa están el tiempo, la agenda y los carteles. También puedes ir directo al <a href="/tiempo.html?m=${esc(m.slug)}">tiempo en ${n}</a>.</p>` +
      `<nav aria-label="En esta página"><ul class="indice">${secciones.map(([t, html]) => `<li><a href="#${html.match(/id="([^"]+)"/)[1]}">${t}</a></li>`).join('')}</ul></nav>` +
      conAnuncio +
      (fuentes.length ? `<section class="fuentes"><h2>De dónde salen los datos</h2><ul>${fuentes.map(f => `<li>${f}</li>`).join('')}</ul></section>` : '') +
      '</main>'
  })
}

const noEncontrado = (base) => documento({
  base,
  robots: 'noindex',
  titulo: `Pueblo no encontrado · ${NOMBRE}`,
  desc: 'No hay ningún pueblo de Salamanca con esa dirección.',
  cuerpo: '<main><h1 style="margin-top:1.5rem">Ese pueblo no está</h1><p>No hay ningún pueblo de Salamanca con esa dirección. ' +
    'Búscalo por su nombre en el <a href="/">mapa de la provincia</a>.</p></main>'
})

function createRouter({ env = process.env, municipios = MUNICIPIOS, fetchImpl } = {}) {
  const router = express.Router()
  const datosFrontend = datosDelFrontend(env, fetchImpl)
  const porSlug = new Map(municipios.map(m => [m.slug, m]))
  const porIne = new Map(municipios.map(m => [String(m.ine), m]))

  router.get('/sitio/pueblo', (req, res) => res.redirect(302, '/'))
  router.get('/sitio/pueblo/:slug', async (req, res) => {
    const pedido = String(req.params.slug)
    const m = porSlug.get(pedido)
    if (m) {
      const datos = await datosFrontend()
      return res.set('Cache-Control', 'public, max-age=3600').type('text/html; charset=utf-8')
        .send(paginaPueblo(m, { base: baseUrl(env, req), municipios, datos, ads: anuncios(env) }))
    }
    // /pueblo/37010, /pueblo/La-Alberca, /pueblo/béjar → la buena
    const otro = porIne.get(pedido) || porSlug.get(plano(pedido).replace(/ñ/g, 'n').replace(/[\s_]+/g, '-'))
    if (otro) return res.redirect(301, ruta(otro))
    res.status(404).type('text/html; charset=utf-8').send(noEncontrado(baseUrl(env, req)))
  })
  return router
}

module.exports = createRouter()
module.exports.createRouter = createRouter
module.exports._test = { paginaPueblo, hitos, completa, tope }
