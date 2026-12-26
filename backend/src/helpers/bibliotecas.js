// Los catálogos de las bibliotecas municipales que tenemos, por código INE: src/data/bibliotecas/<ine>.json
//   { ine, ultimo, enBlanco, libros: [{ t: título, a: autor, m: materia, i: isbn, n: [números de registro] }] }
// ultimo: el último número de registro del cuaderno; enBlanco: los que están escritos sin ningún libro. Un número null
// es un libro sin registro. Añadir otra biblioteca es añadir su fichero: la página, los enlaces y el sitemap salen solos.
const fs = require('fs')
const path = require('path')
const MUNICIPIOS = require('../data/municipios-salamanca.json').municipios

const DIR = path.join(__dirname, '../data/bibliotecas')
const BIBLIOTECAS = new Map()
for (const f of fs.readdirSync(DIR).filter(f => /^37\d{3}\.json$/.test(f))) {
  const b = require(path.join(DIR, f))
  const m = MUNICIPIOS.find(x => String(x.ine) === String(b.ine))
  if (!m) continue
  BIBLIOTECAS.set(String(b.ine), {
    ...b,
    municipio: m,
    url: `/pueblo/${m.slug}/biblioteca`,
    registros: b.libros.reduce((s, l) => s + l.n.length, 0)
  })
}

module.exports = { BIBLIOTECAS, bibliotecaDe: (ine) => BIBLIOTECAS.get(String(ine)) || null }
