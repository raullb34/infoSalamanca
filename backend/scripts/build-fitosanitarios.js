#!/usr/bin/env node
// Productos fitosanitarios autorizados para cada cultivo de «Mi campo», sacados del Registro Oficial del MAPA.
//
//   node scripts/build-fitosanitarios.js                  (descarga la exportación oficial)
//   node scripts/build-fitosanitarios.js --fichero x.json (usa una descarga ya hecha)
//
// Fuente: Registro de Productos Fitosanitarios del Ministerio de Agricultura, Pesca y Alimentación
// (https://servicio.mapa.gob.es/regfiweb). Se actualiza los viernes por la tarde. La exportación «Productos
// autorizados» (JSON) trae cada producto con su composición y sus usos: cultivo, agente (mala hierba, plaga,
// enfermedad), dosis mínima y máxima, unidad, plazo de seguridad, aplicaciones, intervalo y condicionamientos.
// La reutilización está permitida citando la fuente. Lo que manda es la etiqueta del producto.
//
// Los usos van por códigos jerárquicos de cultivo (dos cifras por nivel): un uso para «Cereales de invierno»
// (0102020000000000) vale para el trigo (0102020100000000). Por eso a cada cultivo se le suman los usos de sus
// grupos. Solo productos vigentes, uso agrario.
//
// Salida: frontend/public/data/fitosanitarios/<cultivo>.json (uno por cultivo del catálogo) e indice.json.
const fs = require('fs')
const path = require('path')
const axios = require('axios')

const URL = 'https://servicio.mapa.gob.es/regfiweb/Exportaciones/ExportJsonProductosAutorizados'
const OUT = path.resolve(__dirname, '../../frontend/public/data/fitosanitarios')
const UA = { 'User-Agent': 'infoSalamanca (cuaderno de campo)' }

// Cultivo del catálogo (reglas/pac.js) → códigos de cultivo del registro
const CODIGOS = {
  trigo_blando: ['0102020100000000'], trigo_duro: ['0102020100000000'], cebada: ['0102020200000000'],
  avena: ['0102020300000000'], centeno: ['0102020400000000'], triticale: ['0102020500000000'],
  maiz: ['0102010100000000', '0102010103000000'], sorgo: ['0102010200000000'],
  veza: ['0102080300000000'], veza_vellosa: ['0102080300000000'], yeros: ['0102081000000000'], algarroba: ['0102080900000000'],
  habas: ['0102070300000000'], guisante: ['0102070600000000', '0102080700000000'], garbanzo: ['0102070200000000'],
  lenteja: ['0102070500000000'], altramuz: ['0102070100000000'], judia: ['0102070400000000'], soja: ['0102090103000000'],
  alfalfa: ['0102080100000000'], esparceta: ['0102080800000000'],
  girasol: ['0102090102000000'], cartamo: ['0102090101000000'], colza: ['0102090104000000'], camelina: ['0102090107000000'],
  mostaza_blanca: ['0102090106000000'], ajo: ['0103010201000000'], remolacha: ['0102090500000000'], patata: ['0102100000000000'],
  cebolla: ['0103010202000000'], forraje: ['0104030000000000'],
  barbecho: ['0105000000000000'], barbecho_biodiversidad: ['0105000000000000']
}
// Familia del agente (primer número de su código) → para qué es el producto en ese uso
const FAMILIA = { 1: 'herbicida', 6: 'insecticida', 7: 'molusquicida', 8: 'fungicida', 12: 'regulador', 14: 'coadyuvante' }

// El código y todos sus grupos: 0102020100000000 → 0100…, 0102…, 010202…, 01020201…
function conGrupos(codigo) {
  const out = new Set([codigo])
  for (let n = 2; n < codigo.length; n += 2) {
    if (/^0+$/.test(codigo.slice(n))) break
    out.add(codigo.slice(0, n).padEnd(codigo.length, '0'))
  }
  return out
}
// Texto en una línea; un guion suelto es «no hay dato»
const limpio = (s) => {
  const t = s === undefined || s === null ? '' : String(s).replace(/\r\n?|\n/g, ' ').replace(/\s+/g, ' ').trim()
  return /^[-–.]$/.test(t) ? '' : t
}
const num = (x) => (x === null || x === undefined || x === '' || Number.isNaN(Number(x)) ? null : Number(x))
const fecha = (s) => (limpio(s) ? limpio(s).slice(0, 10).replace(/\//g, '-') : null)

async function descargar() {
  const r = await axios.post(URL, 'tipoExportacion=ProductosAutorizados', {
    headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 600000, responseType: 'text', maxContentLength: 500e6
  })
  return r.data
}

async function main() {
  const i = process.argv.indexOf('--fichero')
  const raw = i > 0 ? fs.readFileSync(process.argv[i + 1], 'utf8') : await descargar()
  // Viene doblemente codificado: una cadena JSON con {Id, Tipo, Contenido, Fecha}, y Contenido es otra cadena JSON
  let o = JSON.parse(raw)
  if (typeof o === 'string') o = JSON.parse(o)
  const productos = JSON.parse(o.Contenido).Productos
  const fechaDatos = fecha(o.Fecha)
  const usos = productos.reduce((t, p) => t + (p.USOS || []).length, 0)
  if (productos.length < 1500 || usos < 50000) throw new Error(`Exportación sospechosa: ${productos.length} productos, ${usos} usos`)

  fs.mkdirSync(OUT, { recursive: true })
  const indice = { fecha: fechaDatos, fuente: 'Registro de Productos Fitosanitarios, Ministerio de Agricultura, Pesca y Alimentación', url: 'https://servicio.mapa.gob.es/regfiweb', cultivos: {} }
  for (const [cultivo, codigos] of Object.entries(CODIGOS)) {
    const validos = new Set(codigos.flatMap(c => [...conGrupos(c)]))
    const lista = []
    for (const p of productos) {
      const d = p.DATOSPRODUCTO || {}
      if (d.Estado !== 'Vigente') continue
      const us = (p.USOS || []).filter(u => validos.has(u.CodigoCultivo) && u.Ambito !== 'No Agrario').map(u => ({
        cultivo: limpio(u.Cultivo),
        agente: limpio(u.Agente),
        para: FAMILIA[String(u.CodigoAgente || '').trim().split('.')[0]] || 'otro',
        min: num(u.Dosis_Min), max: num(u.Dosis_Max), unidad: limpio(u['Unidad Medida dosis']),
        plazo: limpio(u['Plazo Seguridad']) || null, aplicaciones: limpio(u.Aplicaciones) || null, intervalo: limpio(u.IntervaloAplicaciones) || null,
        caldo: limpio(u['Volumen Caldo']) || null, bbch: limpio(u.Bbch) || null, usuario: limpio(u.TipoUsuario) || null,
        condiciones: limpio(u.CondicionamientoEspecifico) || null
      }))
      if (!us.length) continue
      lista.push({
        registro: limpio(d.Num_Registro), nombre: limpio(d.Nombre), formulado: limpio(d.Formulado), titular: limpio(d.Titular),
        caduca: fecha(d.Fecha_Caducidad), limiteVenta: fecha(d.Fecha_LimiteVenta),
        otrosNombres: [...(p.OTRASDENOMINACIONES || []).map(x => limpio(x.Nombre_Origen)), ...(p.OTROSNOMBRES || []).map(x => limpio(x.Nombre))].filter(Boolean),
        usos: us
      })
    }
    lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    fs.writeFileSync(path.join(OUT, `${cultivo}.json`), JSON.stringify({ fecha: fechaDatos, cultivo, productos: lista }))
    indice.cultivos[cultivo] = lista.length
  }
  fs.writeFileSync(path.join(OUT, 'indice.json'), JSON.stringify(indice, null, 1))
  console.log(`Datos del ${fechaDatos}: ${productos.length} productos, ${usos} usos →`, indice.cultivos)
}

main().catch(e => { console.error(e.message); process.exit(1) })
