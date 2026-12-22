// Las comarcas de la provincia y sus pueblos. src/data/comarcas.json es la copia del que sirve el frontend
// (frontend/scripts/build-comarcas.py escribe los dos; test/sitio/grupos.test.js comprueba que son iguales).
const POR_INE = require('../data/comarcas.json')
const { municipios: MUNICIPIOS } = require('../data/municipios-salamanca.json')

const slugDe = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
// Dentro de una frase, con artículo y en minúscula: «la Sierra de Francia», «el Campo de Argañán», «la Armuña»; Salvatierra
// y Entresierras no lo llevan
const conArticulo = (n) => (/^(Sierra|Tierra)/.test(n) ? `la ${n}` : /^(Campo|Alto)/.test(n) ? `el ${n}` : n.replace(/^(El|La|Las) /, (a) => a.toLowerCase()))

const COMARCAS = [...new Set(Object.values(POR_INE))].sort((a, b) => a.localeCompare(b, 'es')).map(nombre => {
  const pueblos = MUNICIPIOS.filter(m => POR_INE[m.ine] === nombre).sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const con = conArticulo(nombre)
  return {
    nombre,
    slug: slugDe(nombre),
    con, // la Sierra de Francia
    de: `de ${con}`.replace(/^de el /, 'del '), // de la Sierra de Francia
    pueblos,
    lat: pueblos.reduce((s, m) => s + m.lat, 0) / pueblos.length,
    lon: pueblos.reduce((s, m) => s + m.lon, 0) / pueblos.length,
    // Socampana es solo Ciudad Rodrigo: su página es la del pueblo
    url: pueblos.length === 1 ? `/pueblo/${pueblos[0].slug}` : `/comarca/${slugDe(nombre)}`
  }
})
const porNombre = new Map(COMARCAS.map(c => [c.nombre, c]))
const comarcaDe = (ine) => porNombre.get(POR_INE[ine]) || null

module.exports = { COMARCAS, CON_PAGINA: COMARCAS.filter(c => c.pueblos.length > 1), comarcaDe }
