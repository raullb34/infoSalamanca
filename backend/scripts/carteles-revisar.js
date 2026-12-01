#!/usr/bin/env node
// Repasa los carteles que vinieron de la prensa (services/prensa/carteles.js):
//  1. liga cada uno a su evento (título, tipo y fechas), sacándolo de la noticia guardada: así la galería de
//     próximos carteles y la ficha del pueblo saben cuándo enseñarlo;
//  2. vuelve a abrir la noticia y busca el cartel de verdad en el cuerpo. Si no es la imagen que ya estaba (casi
//     siempre era la foto de portada), lo propone como cartel pendiente para revisarlo en /admin/carteles.html.
// Sin --aplicar solo cuenta lo que haría. En el servidor:
//   docker compose exec backend node scripts/carteles-revisar.js [--aplicar]
const path = require('path')
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') })
const mongoose = require('mongoose')
const FestivalPoster = require('../src/models/festivalPoster')
const posters = require('../src/services/posterService')
const prensa = require('../src/services/prensa')
const { detectorReal } = require('../src/services/prensa/carteles')

const APLICAR = process.argv.includes('--aplicar')

async function main() {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('Falta MONGODB_URI')
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
  const detector = detectorReal()
  const lista = await FestivalPoster.find({ found_by: 'prensa', status: { $in: ['approved', 'pending'] } }).lean()
  const vistas = new Set()
  let ligados = 0
  let nuevos = 0
  for (const p of lista) {
    const n = prensa.noticiaDe(p.source_url)
    // El evento: el que da título al cartel («Fiesta de la Matanza (Salamanca al Día)»); si no, el principal
    const titulo = String(p.title || '').replace(/\s*\([^)]*\)$/, '').trim().toLowerCase()
    const ev = n?.eventos?.length ? (n.eventos.find(e => e.titulo.trim().toLowerCase() === titulo) || prensa.principal(n)) : null
    const evento = ev ? { titulo: ev.titulo, tipo: ev.tipo, fecha_inicio: ev.fecha_inicio, fecha_fin: ev.fecha_fin || null, lugar: ev.lugar || null } : null
    if (!p.evento?.fecha_inicio && evento) {
      ligados++
      console.log(`🔗 ${p.municipality_name}: «${p.title}» → ${evento.tipo} ${evento.fecha_inicio}${evento.fecha_fin ? `–${evento.fecha_fin}` : ''}`)
      if (APLICAR) await FestivalPoster.updateOne({ _id: p._id }, { $set: { evento } })
    } else if (!evento && !p.evento?.fecha_inicio) {
      console.log(`·  ${p.municipality_name}: «${p.title}» sin noticia guardada (no se puede ligar)`)
    }
    // Una vez por noticia
    if (vistas.has(p.source_url)) continue
    vistas.add(p.source_url)
    let hallado = null
    try { hallado = await detector.buscar({ enlace: p.source_url, imagenRss: n?.imagen || p.image_url }) } catch (err) { console.log(`⚠️ ${p.source_url}: ${err.message}`); continue }
    if (!hallado) continue
    const deteccion = { puntuacion: hallado.puntuacion, motivos: hallado.motivos, ancho: hallado.ancho, alto: hallado.alto }
    if (hallado.imagen === p.image_url) {
      if (APLICAR) await FestivalPoster.updateOne({ _id: p._id }, { $set: { deteccion } })
      continue
    }
    nuevos++
    console.log(`🎨 ${p.municipality_name}: el cartel de verdad es ${hallado.imagen} (${hallado.puntuacion}: ${hallado.motivos.join('; ')})`)
    if (APLICAR) {
      await posters.addCandidate({
        cod_ine: p.cod_ine, municipality_name: p.municipality_name, year: p.year,
        source_url: p.source_url, image_url: hallado.imagen, title: p.title, snippet: p.snippet,
        found_by: 'prensa', score: hallado.puntuacion, evento: evento || p.evento, deteccion
      })
    }
  }
  console.log(`\n${lista.length} carteles de prensa · ${ligados} ligados a su evento · ${nuevos} carteles nuevos propuestos${APLICAR ? '' : ' (prueba: usa --aplicar para guardarlo)'}`)
  await mongoose.disconnect()
}

main().catch(err => { console.error('❌', err.message); process.exit(1) })
