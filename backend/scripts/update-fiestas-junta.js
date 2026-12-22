#!/usr/bin/env node
// Días de fiesta local de cada municipio, año a año y con el nombre de la fiesta, de los datos abiertos de la Junta
// de Castilla y León (CC BY 4.0). La Diputación (update-fiestas.js) solo da los de un año y sin decir cuál: en
// noviembre de 2026 su ficha seguía con los de 2025, y muchos pueblos cambian de día cada año.
//
// Uso (desde backend/):  node scripts/update-fiestas-junta.js   → src/data/fiestas-junta.json
// La Junta añade cada año a principios del siguiente (los de 2026 llegaron en febrero de 2026).
const fs = require('fs')
const path = require('path')

const OUT = path.resolve(__dirname, '../src/data/fiestas-junta.json')
const DATASET = 'fiestas-locales-calendario-de-fiestas-de-caracter-local'
const PORTAL = 'https://analisis.datosabiertos.jcyl.es'

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'a'])
const ACENTOS = { sebastian: 'Sebastián', asuncion: 'Asunción', ramon: 'Ramón', martin: 'Martín', agustin: 'Agustín', fabian: 'Fabián', angeles: 'Ángeles', maria: 'María', julian: 'Julián', cristobal: 'Cristóbal', ascension: 'Ascensión', senora: 'Señora', roman: 'Román', santisimo: 'Santísimo' }

// «NTRA. SRA. DE LA ASUNCIÓN» → «Nuestra Señora de la Asunción»; «FIESTA LOCAL» no dice nada: null
function nombreFiesta(texto) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim().toLowerCase()
    .replace(/\bntra\.?\s/g, 'nuestra ').replace(/\bsra\.?(?=\s|$)/g, 'señora')
    .replace(/(^|\s)m[ªa]\.?\s/g, '$1maría ').replace(/\bsto\.?\s/g, 'santo ').replace(/\bsta\.?\s/g, 'santa ')
  if (!t || /^fiestas? local(es)?\.?$/.test(t)) return null
  return t.split(' ').map((w, i) => {
    if (i && MINUSCULAS.has(w)) return w
    if (ACENTOS[w]) return ACENTOS[w]
    return w.replace(/\p{L}/u, c => c.toUpperCase())
  }).join(' ')
}

async function main() {
  const where = encodeURIComponent('provincia="SALAMANCA"')
  const res = await fetch(`${PORTAL}/api/explore/v2.1/catalog/datasets/${DATASET}/exports/json?where=${where}`, { signal: AbortSignal.timeout(60000) })
  if (!res.ok) throw new Error(`Junta: ${res.status}`)
  const towns = {}
  for (const r of await res.json()) {
    const ine = String(r.ine)
    if (!/^37\d{3}$/.test(ine) || !/^\d{4}-\d{2}-\d{2}$/.test(r.fecha_fiesta || '')) continue
    const lista = (towns[ine] ||= [])
    if (!lista.some(x => x.fecha === r.fecha_fiesta)) {
      const nombre = nombreFiesta(r.nombre_fiesta)
      lista.push(nombre ? { fecha: r.fecha_fiesta, nombre } : { fecha: r.fecha_fiesta })
    }
  }
  if (Object.keys(towns).length < 300) throw new Error(`Solo ${Object.keys(towns).length} municipios: no se guarda`)
  for (const l of Object.values(towns)) l.sort((a, b) => a.fecha.localeCompare(b.fecha))
  const ordenados = Object.fromEntries(Object.entries(towns).sort(([a], [b]) => a.localeCompare(b)))
  fs.writeFileSync(OUT, JSON.stringify({
    generated: new Date().toISOString(),
    source: { name: 'Junta de Castilla y León · Calendario de fiestas locales', license: 'CC BY 4.0', url: `${PORTAL}/explore/dataset/${DATASET}/` },
    towns: ordenados
  }, null, 1) + '\n')
  console.log(`✅ fiestas-junta.json: ${Object.keys(towns).length} municipios`)
}

if (require.main === module) main().catch(e => { console.error('❌', e.message); process.exit(1) })
module.exports = { nombreFiesta }
