// Lo común a las páginas de lectura (/pueblo/…, /comarca/…, /pueblos, /fiestas/…): la plantilla HTML con su estilo, la
// gráfica de población y los enlaces. Son HTML normal, sin Vue: se leen enteras sin JavaScript.
const { esc, miles, unicos, NOMBRE } = require('../routes/pagina').comun

const httpUrl = (u) => (/^https?:\/\/[^\s"<>]+$/.test(u || '') ? u : null)
const enlace = (url, texto) => `<a href="${esc(url)}" rel="nofollow noopener">${esc(texto)}</a>`
const sinProtocolo = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// ---------- Gráfica ----------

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
  return `<figure class="grafica"><figcaption>${`Habitantes de ${n}`.replace(' de el ', ' del ')} en cada censo, de ${a0} a ${a1}</figcaption>` +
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

// ---------- Plantilla ----------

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
.sola{margin:1.5rem 0 1rem}
.miga{margin:1.5rem 0 .25rem;font-size:.9rem}
.miga+h1{margin-bottom:1rem}
.columnas{columns:15rem;column-gap:2rem;padding:0;margin:.5rem 0;list-style:none}
.columnas li{break-inside:avoid;padding:.2rem 0}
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
    '<footer><a href="/">Mapa de los pueblos de Salamanca</a> · <a href="/pueblos">Pueblos por comarcas</a> · <a href="/fiestas">Fiestas mes a mes</a> · <a href="/quienes-somos">Quiénes somos</a> · <a href="/privacidad.html">Privacidad y contacto</a></footer></body></html>'
}

// Datos estructurados del camino hasta la página: [['Comarcas', '/pueblos'], ['La Alberca', '/pueblo/la-alberca']]
const migas = (base, pasos) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [[NOMBRE, '/'], ...pasos].map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${base}${url}` }))
})

module.exports = { httpUrl, enlace, sinProtocolo, mayuscula, plano, tope, graficaHtml, documento, migas }
