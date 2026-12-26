// El catálogo de la biblioteca de un pueblo: /pueblo/aldeaseca-de-la-frontera/biblioteca (nginx lo pide en
// /api/sitio/pueblo/…/biblioteca). La lista entera va en el HTML, así que se lee sin JavaScript; con él se busca, se
// filtra por materia y se ven los números de registro que faltan (#faltan). Sin anuncios.
// La página está en src/plantillas/biblioteca.html y los datos, en helpers/bibliotecas.js.
const express = require('express')
const fs = require('fs')
const path = require('path')
const { esc, miles, NOMBRE } = require('./pagina').comun
const { migas } = require('../helpers/paginaLectura')
const { BIBLIOTECAS } = require('../helpers/bibliotecas')
const { baseUrl } = require('./sitio')._test

const PLANTILLA = fs.readFileSync(path.join(__dirname, '../plantillas/biblioteca.html'), 'utf8')

// Los títulos se ordenan sin el artículo, como en las bibliotecas («El camino», por la C)
const clave = (t) => t.replace(/^[«¿¡]/, '').replace(/^(el|la|los|las|un|una)\s+/i, '')
const comparar = new Intl.Collator('es', { numeric: true }).compare

const json = (x) => JSON.stringify(x).replace(/</g, '\\u003c')

const fila = (l) => `<li><div class="t"><strong>${esc(l.t)}</strong><small>${esc(l.m)}${l.i ? ` · ISBN ${esc(l.i)}` : ''}</small></div>` +
  `<div>${esc(l.a)}</div><div class="n">${l.n.map(n => (n == null ? 'Sin n.º' : `R. ${n}`)).join('<br>')}</div></li>`

function paginaBiblioteca(b, { base }) {
  const { name, slug } = b.municipio
  const titulo = `Biblioteca de ${name}: catálogo de libros`
  const desc = `Catálogo de la biblioteca de ${name} (Salamanca): ${miles(b.libros.length)} títulos para buscar por autor, título, materia o número de registro.`
  const canonica = `${base}${b.url}`
  const ld = { '@context': 'https://schema.org', '@graph': [migas(base, [['Pueblos', '/pueblos'], [name, `/pueblo/${slug}`], ['Biblioteca', b.url]])] }
  const poner = {
    CABEZA: `<title>${esc(titulo)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(canonica)}">` +
      `<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonica)}">` +
      `<meta property="og:site_name" content="${NOMBRE}"><meta property="og:type" content="website"><meta property="og:locale" content="es_ES">` +
      `<meta property="og:image" content="${esc(base)}/icons/web-512.png"><meta name="twitter:card" content="summary"><link rel="icon" href="/favicon.ico">` +
      `<script type="application/ld+json">${json(ld)}</script>`,
    PUEBLO: esc(name),
    VOLVER: `/pueblo/${esc(slug)}`,
    RESUMEN: `${miles(b.libros.length)} títulos y ${miles(b.registros)} registros.`,
    LISTA: [...b.libros].sort((x, y) => comparar(clave(x.t), clave(y.t))).map(fila).join('')
  }
  return PLANTILLA
    .replace(/<!--(CABEZA|PUEBLO|VOLVER|RESUMEN|LISTA)-->/g, (_, k) => poner[k])
    .replace('/*DATOS*/', () => json(b.libros))
    .replace('/*ULTIMO*/', () => json(b.ultimo))
    .replace('/*BLANCO*/', () => json(b.enBlanco || []))
}

function createRouter({ env = process.env } = {}) {
  const router = express.Router()
  const porSlug = new Map([...BIBLIOTECAS.values()].map(b => [b.municipio.slug, b]))
  router.get('/sitio/pueblo/:slug/biblioteca', (req, res) => {
    const b = porSlug.get(String(req.params.slug))
    // Sin catálogo: a la página del pueblo, que responde 404 si tampoco existe
    if (!b) return res.redirect(302, `/pueblo/${encodeURIComponent(req.params.slug)}`)
    res.set('Cache-Control', 'public, max-age=3600').type('text/html; charset=utf-8').send(paginaBiblioteca(b, { base: baseUrl(env, req) }))
  })
  return router
}

module.exports = createRouter()
module.exports.createRouter = createRouter
module.exports._test = { paginaBiblioteca }
