#!/usr/bin/env node
// Banco de pruebas del asistente: hace las preguntas de test/asistente/banco/casos.json a un /api/chat de verdad
// (producción o local) y comprueba cada respuesta (lo que debe decir, lo que no, que cite fuentes, que no salga
// la plantilla). Guarda las respuestas en un JSON para leerlas.
//   node scripts/asistente-banco.js [--base http://127.0.0.1:4000] [--solo id1,id2] [--cat agenda] [--salida f.json]
// En el servidor, dentro del contenedor (así no cuenta el límite de 8 preguntas por minuto de cada persona):
//   docker compose exec backend node scripts/asistente-banco.js
// Gasta una llamada a Groq por pregunta que no esté en la caché.
const fs = require('fs')
const path = require('path')

const arg = (name, def = null) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def }
const BASE = arg('base', `http://127.0.0.1:${process.env.PORT || 4000}`)
const SOLO = arg('solo') ? new Set(arg('solo').split(',')) : null
const CAT = arg('cat')
const SALIDA = arg('salida', path.resolve(__dirname, '../test/asistente/banco/ultima.json'))
const PAUSA = Number(arg('pausa', 2500)) // entre preguntas, para no agotar el cupo por minuto de Groq

const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase()
const re = (s) => new RegExp(plain(s), 'i')

function revisar(caso, r) {
  const fallos = []
  if (!r.success) return [`error: ${r.error || r.status}`]
  const txt = plain(r.answer)
  // 'fija': saludos y gracias, sin modelo (está bien); 'plantilla': el modelo falló o no tenía cupo
  if (r.mode !== 'llm' && !(r.mode === 'fija' && caso.fija)) fallos.push(`respuesta por plantilla (${r.mode})`)
  for (const p of caso.todas || []) if (!re(p).test(txt)) fallos.push(`no dice /${p}/`)
  if (caso.alguna?.length && !caso.alguna.some(p => re(p).test(txt))) fallos.push(`no dice ninguna de ${caso.alguna.map(p => `/${p}/`).join(' ')}`)
  for (const p of caso.nunca || []) if (re(p).test(txt)) fallos.push(`dice /${p}/`)
  if (!caso.sinFuentes && !r.sources?.length) fallos.push('sin fuentes citadas')
  if (/fragmento/.test(txt)) fallos.push('habla de «fragmentos»')
  if (/\*\*|^#/m.test(r.answer)) fallos.push('markdown')
  if (r.answer.split(/\s+/).length > 190) fallos.push(`larga (${r.answer.split(/\s+/).length} palabras)`)
  return fallos
}

async function preguntar(caso, i) {
  const history = (caso.historia || []).map(([role, text]) => ({ role, text }))
  const t0 = Date.now()
  const res = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    // Una "persona" distinta por pregunta: dentro del contenedor no pasa por el nginx y el límite va por esta cabecera
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `banco-${process.pid}-${i}, 127.0.0.1` },
    body: JSON.stringify({ question: caso.q, history })
  })
  const body = await res.json().catch(() => ({}))
  return { status: res.status, ms: Date.now() - t0, ...body }
}

async function main() {
  const { casos } = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../test/asistente/banco/casos.json'), 'utf8'))
  const lista = casos.filter(c => (!SOLO || SOLO.has(c.id)) && (!CAT || c.cat === CAT))
  const salida = []
  let ok = 0
  for (const [i, caso] of lista.entries()) {
    let r
    try { r = await preguntar(caso, i) } catch (err) { r = { success: false, error: err.message } }
    const fallos = revisar(caso, r)
    if (!fallos.length) ok++
    console.log(`${fallos.length ? '✗' : '✓'} ${caso.id.padEnd(28)} ${String(r.ms || '').padStart(6)} ms ${fallos.join(' · ')}`)
    salida.push({ id: caso.id, cat: caso.cat, q: caso.q, ok: !fallos.length, fallos, mode: r.mode, ms: r.ms, towns: r.towns, answer: r.answer || r.error, sources: r.sources })
    if (i < lista.length - 1) await new Promise(s => setTimeout(s, PAUSA))
  }
  const porCat = {}
  for (const s of salida) { porCat[s.cat] ||= [0, 0]; porCat[s.cat][1]++; if (s.ok) porCat[s.cat][0]++ }
  console.log(`\n${ok}/${lista.length} bien · ` + Object.entries(porCat).map(([c, [a, b]]) => `${c} ${a}/${b}`).join(' · '))
  fs.writeFileSync(SALIDA, JSON.stringify({ fecha: new Date().toISOString(), base: BASE, ok, total: lista.length, casos: salida }, null, 2))
  console.log(`Respuestas en ${SALIDA}`)
}

main().catch(err => { console.error('❌', err.message); process.exit(1) })
