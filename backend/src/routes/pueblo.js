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
const { baseUrl, anuncios } = require('./sitio')._test

const MAX_HITOS = 18
const MAX_MONUMENTOS = 12
const MAX_PRODUCTORES = 10
const KM_CERCA = 20

const httpUrl = (u) => (/^https?:\/\/[^\s"<>]+$/.test(u || '') ? u : null)
const enlace = (url, texto) => `<a href="${esc(url)}" rel="nofollow noopener">${esc(texto)}</a>`
const sinProtocolo = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const ruta = (m) => `/pueblo/${m.slug}`

// ---------- Historia ----------

const plano = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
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

// El tope del eje: el primer número redondo por encima del máximo
function tope(max) {
  const p = 10 ** Math.floor(Math.log10(max))
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(v => v >= max)
}

function graficaHtml(n, puntos) {
  const alto = tope(Math.max(...puntos.map(p => p.n)))
  const [a0, a1] = [puntos[0].a, puntos[puntos.length - 1].a]
  const x = (p) => +(((p.a - a0) / (a1 - a0)) * 100).toFixed(2)
  const y = (p) => +((1 - p.n / alto) * 100).toFixed(2)
  const max = puntos.reduce((q, p) => (p.n > q.n ? p : q))
  const ult = puntos[puntos.length - 1]
  const linea = puntos.map(p => `${x(p)},${y(p)}`).join(' ')
  const lado = (p) => (x(p) > 75 ? ' der' : x(p) < 25 ? ' izq' : '')
  const rotulos = max === ult ? [ult] : [max, ult]
  const marcas = [a0, 1900, 1950, a1].filter((a, i, l) => a >= a0 && a <= a1 && l.indexOf(a) === i && (a === a0 || a === a1 || (a - a0 > 25 && a1 - a > 25)))
  return `<figure class="grafica"><figcaption>Habitantes de ${n} en cada censo, de ${a0} a ${a1}</figcaption>` +
    `<div class="lienzo"><div class="eje" aria-hidden="true">${[alto, alto / 2, 0].map((v, i) => `<span style="top:${i * 50}%">${miles(v)}</span>`).join('')}</div>` +
    '<div class="plano"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
    '<path class="rejilla" d="M0 0H100M0 50H100M0 100H100"/>' +
    `<polygon class="area" points="0,100 ${linea} 100,100"/><polyline class="linea" points="${linea}"/></svg>` +
    rotulos.map(p => `<span class="rotulo${p === ult ? ' fin' : lado(p)}" style="left:${x(p)}%;top:${y(p)}%" aria-hidden="true">${miles(p.n)}</span>`).join('') +
    puntos.map(p => `<span class="punto${p === max || p === ult ? ' fijo' : ''}${lado(p)}" style="left:${x(p)}%;top:${y(p)}%" aria-hidden="true"><b>${p.a}: ${miles(p.n)}</b></span>`).join('') +
    '</div></div>' +
    `<div class="años" aria-hidden="true">${marcas.map(a => `<span class="${a === a0 ? 'izq' : a === a1 ? 'der' : ''}" style="left:${x({ a })}%">${a}</span>`).join('')}</div>` +
    '<details><summary>Ver los números</summary><div class="tabla"><table><thead><tr><th scope="col">Censo</th><th scope="col">Habitantes</th></tr></thead><tbody>' +
    puntos.map(p => `<tr><th scope="row">${p.a}</th><td>${miles(p.n)}</td></tr>`).join('') + '</tbody></table></div></details></figure>'
}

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

const CSS = `
:root{--bg:#fbfaf7;--fg:#1f2421;--muted:#5d6660;--line:#dfe3dc;--accent:#2e7d32;--serie:#2e7d32;--sobre:#fff;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#161917;--fg:#e8ebe7;--muted:#a3aca5;--line:#2d332e;--accent:#7fc783;--serie:#4fa356;--sobre:#10210f}}
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;background:var(--bg);color:var(--fg);font:1.0625rem/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer{max-width:44rem;margin:0 auto;padding:0 1rem}
header{padding-top:1rem}
header a{text-decoration:none;font-weight:600}
main{padding-bottom:2rem}
h1,h2,h3{line-height:1.25;text-wrap:balance}
h1{font-size:clamp(1.9rem,1.5rem + 2vw,2.5rem);margin:0}
h2{font-size:1.4rem;margin:2.75rem 0 .75rem}
h3{font-size:1.1rem;margin:1.5rem 0 .25rem}
p,li{text-wrap:pretty;overflow-wrap:break-word}
p{margin:.5rem 0 .9rem}
a{color:var(--accent);text-underline-offset:.15em}
a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
section{scroll-margin-top:1rem}
.muted,.fuente{color:var(--muted);font-size:.9rem}
.cabeza{display:flex;gap:1rem;align-items:center;margin:1.5rem 0 1rem}
.cabeza img{width:auto;height:72px;max-width:64px;object-fit:contain;flex:none}
.cabeza p{margin:.15rem 0 0}
.boton{display:inline-block;background:var(--accent);color:var(--sobre);padding:.65rem 1.1rem;border-radius:.6rem;text-decoration:none;font-weight:600}
.indice{display:flex;flex-wrap:wrap;gap:.25rem 1.1rem;padding:0;margin:1.25rem 0 0;list-style:none}
.indice a{display:inline-block;padding:.3rem 0}
.hitos{list-style:none;margin:0;padding:0 0 0 1.1rem;border-left:2px solid var(--line)}
.hitos li{margin:0 0 1.1rem}
.hitos p{margin:.1rem 0 0}
.tabla{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.95rem;font-variant-numeric:tabular-nums}
th,td{text-align:left;vertical-align:top;padding:.5rem .75rem .5rem 0;border-bottom:1px solid var(--line)}
thead th{color:var(--muted);font-weight:600;font-size:.85rem}
tbody th{font-weight:600}
.grafica{margin:1.25rem 0}
figcaption{font-weight:600;font-size:.95rem;margin-bottom:1.75rem}
.lienzo{position:relative;padding:0 3.2rem 0 3.4rem}
.eje span{position:absolute;left:0;transform:translateY(-50%);width:2.9rem;text-align:right;font-size:.8rem;color:var(--muted);line-height:1}
.eje,.plano{height:200px}
.eje{position:absolute;inset:0 auto auto 0}
.plano{position:relative}
.plano svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.plano svg *{vector-effect:non-scaling-stroke}
.rejilla{stroke:var(--line);stroke-width:1;fill:none}
.linea{stroke:var(--serie);stroke-width:2;fill:none;stroke-linejoin:round;stroke-linecap:round}
.area{fill:var(--serie);opacity:.1}
.punto{position:absolute;width:24px;height:100px;margin:-50px 0 0 -12px}
.punto::before{content:"";position:absolute;left:50%;top:50%;width:8px;height:8px;margin:-4px;border-radius:50%;background:var(--serie);box-shadow:0 0 0 2px var(--bg);opacity:0}
.punto.fijo::before,.punto:hover::before{opacity:1}
.punto b{position:absolute;z-index:2;left:50%;top:0;transform:translateX(-50%);display:none;white-space:nowrap;background:var(--fg);color:var(--bg);font-size:.8rem;line-height:1.2;padding:.35rem .5rem;border-radius:.35rem}
.punto.der b{left:auto;right:0;transform:none}
.punto.izq b{left:0;transform:none}
.punto:hover b{display:block}
.rotulo{position:absolute;transform:translate(-50%,-170%);font-size:.85rem;font-weight:600;line-height:1}
.rotulo.der{transform:translate(-100%,-170%)}
.rotulo.izq{transform:translate(0,-170%)}
.rotulo.fin{transform:translate(.6rem,-50%)}
.años{position:relative;height:1.4rem;margin:.4rem 3.2rem .5rem 3.4rem;font-size:.8rem;color:var(--muted)}
.años span{position:absolute;transform:translateX(-50%)}
.años .izq{transform:none}
.años .der{transform:translateX(-100%)}
summary{cursor:pointer;color:var(--accent)}
.ad{margin:2.5rem 0;padding-top:.75rem;border-top:1px solid var(--line)}
.ad:has(ins[data-ad-status="unfilled"]){display:none}
.ad>span{display:block;font-size:.75rem;color:var(--muted);margin-bottom:.4rem}
.ad>span a{color:inherit}
.ad ins{min-height:90px}
.fuentes{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--line);font-size:.9rem;color:var(--muted)}
.fuentes h2{font-size:1rem;margin:0 0 .5rem;color:var(--fg)}
.fuentes ul{padding-left:1.1rem;margin:.5rem 0}
footer{padding-top:1rem;padding-bottom:3rem;font-size:.9rem}
@media (max-width:30rem){th,td{padding-right:.5rem}table{font-size:.88rem}.punto{width:18px;margin-left:-9px}}
@media print{.boton,.indice,.ad,header{display:none}}
`.trim().replace(/\n/g, '')

function documento({ titulo, desc, canonica, base, ld, robots, cuerpo }) {
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<meta name="color-scheme" content="light dark"><title>${esc(titulo)}</title><meta name="description" content="${esc(desc)}">` +
    (robots ? `<meta name="robots" content="${robots}">` : '') +
    (canonica ? `<link rel="canonical" href="${esc(canonica)}"><meta property="og:url" content="${esc(canonica)}">` : '') +
    `<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="article">` +
    `<meta property="og:site_name" content="${NOMBRE}"><meta property="og:locale" content="es_ES"><meta property="og:image" content="${esc(base)}/icons/web-512.png">` +
    '<meta name="twitter:card" content="summary"><link rel="icon" href="/favicon.ico">' +
    (ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '') +
    `<style>${CSS}</style></head><body><header><a href="/">‹ ${NOMBRE}</a></header>${cuerpo}` +
    '<footer><a href="/">Mapa de los pueblos de Salamanca</a> · <a href="/privacidad.html">Privacidad y contacto</a></footer></body></html>'
}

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
    ['Pueblos cercanos', cercanosHtml(n, vecinos.slice(0, 8))]
  ].filter(([, html]) => html)
  // El anuncio va tras los dos primeros apartados con texto, nunca antes de leer nada
  const conAnuncio = secciones.map(([, html], i) => html + (i === 1 ? anuncioHtml(ads) : '')).join('')

  const donde = d.comarca ? `Comarca de ${d.comarca}` : 'Provincia de Salamanca'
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
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: NOMBRE, item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: m.name, item: canonica }
        ] },
        { '@type': 'WebPage', url: canonica, name: `${m.name} (Salamanca)`, inLanguage: 'es', about: {
          '@type': 'City', name: m.name, containedInPlace: { '@type': 'AdministrativeArea', name: 'Provincia de Salamanca' },
          ...(Number.isFinite(m.lat) && Number.isFinite(m.lon) ? { geo: { '@type': 'GeoCoordinates', latitude: m.lat, longitude: m.lon } } : {}),
          ...(wiki ? { sameAs: wiki } : {})
        } }
      ]
    },
    cuerpo: '<main>' +
      `<div class="cabeza">${conEscudo ? `<img src="${esc(escudo.thumb)}" alt="Escudo de ${n}">` : ''}<div><h1>${n}</h1><p class="muted">${esc(donde)}</p></div></div>` +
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
