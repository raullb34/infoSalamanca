#!/usr/bin/env node
// Mete los hitos investigados (src/data/hitos-investigados.md) en la línea del tiempo de cada pueblo
// (src/data/town-history.json), sin volver a descargar nada. build-town-history.js también los suma al reconstruir.
//   node scripts/importar-hitos.js                 comprueba el fichero y actualiza town-history.json
//   node scripts/importar-hitos.js --comprobar     solo comprueba el formato, sin escribir
// Después, en el servidor, a la base de datos:
//   docker compose exec backend node scripts/build-town-history.js --load-only
const fs = require('fs')
const path = require('path')
const { leer, mezclar, FICHERO } = require('./history/hitosInvestigados')

const OUT = path.resolve(__dirname, '../src/data/town-history.json')
const datos = JSON.parse(fs.readFileSync(OUT, 'utf8'))
const ines = new Set(Object.keys(datos.towns))

let hitos
try {
  hitos = leer(FICHERO, { ines })
} catch (e) {
  console.error(`❌ ${path.basename(FICHERO)}, ${e.message}`)
  process.exit(1)
}
const total = Object.values(hitos).reduce((n, l) => n + l.length, 0)
console.log(`📜 ${total} hitos en ${Object.keys(hitos).length} pueblos`)
for (const [ine, l] of Object.entries(hitos)) if (!l.length) console.warn(`   ⚠️ ${ine} ${datos.towns[ine].name}: sin hitos`)
if (process.argv.includes('--comprobar')) process.exit(0)

// Los pueblos que ya no están en el fichero pierden sus hitos investigados
for (const [ine, t] of Object.entries(datos.towns)) t.events = mezclar(t.events, hitos[ine] || [])
fs.writeFileSync(OUT, JSON.stringify(datos, null, 1) + '\n')
console.log(`✅ ${path.relative(process.cwd(), OUT)} actualizado`)
