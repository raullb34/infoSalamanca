#!/usr/bin/env node
// Código INE → categoría de Wikimedia Commons de cada municipio de Salamanca, desde Wikidata (P772 y P373).
// La usa services/memoria.js (fotos de cada pueblo). Así no se pregunta a Wikidata en cada visita.
//   node scripts/build-commons-categorias.js
const fs = require('fs')
const path = require('path')
const axios = require('axios')

const OUT = path.resolve(__dirname, '../src/data/commons-categorias.json')
const QUERY = `SELECT ?ine ?cat WHERE {
  ?m wdt:P772 ?ine .
  FILTER(STRSTARTS(?ine, "37") && STRLEN(?ine) = 5)
  ?m wdt:P373 ?cat .
}`

async function main() {
  const r = await axios.get('https://query.wikidata.org/sparql', {
    params: { query: QUERY, format: 'json' },
    headers: { 'User-Agent': 'infoSalamanca-bot/1.0 (+https://infosalamanca.info)', Accept: 'application/sparql-results+json' },
    timeout: 60000
  })
  const map = {}
  for (const b of r.data.results.bindings) map[b.ine.value] ||= b.cat.value
  const sorted = Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)))
  fs.writeFileSync(OUT, JSON.stringify(sorted, null, 1) + '\n')
  console.log(`${Object.keys(sorted).length} municipios con categoría en Commons → ${OUT}`)
}

main().catch(err => { console.error('❌', err.message); process.exit(1) })
