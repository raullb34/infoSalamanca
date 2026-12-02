// Memoria de un pueblo: fotos con licencia libre, las antiguas primero.
//   - Wikimedia Commons: la categoría del pueblo (data/commons-categorias.json, sacada de Wikidata), sus
//     fotos y las de sus subcategorías de historia, edificios, cultura o fiestas.
//   - Europeana (Hispana, Biblioteca Digital de Castilla y León…): solo con EUROPEANA_KEY en el .env (clave gratis
//     en pro.europeana.eu) y solo piezas de reutilización libre.
// Fuera mapas, escudos, banderas y dibujos, y lo que no tenga licencia libre. Cada foto lleva autor, licencia y enlace.
// Si Wikidata o Commons fallan, lanza el error (para no guardar en caché un «no hay fotos» que no es verdad).
const axios = require('axios')

const UA = { 'User-Agent': 'infoSalamanca-bot/1.0 (+https://infosalamanca.info)' }
const COMMONS = 'https://commons.wikimedia.org/w/api.php'
const MAX = 16 // fotos por pueblo
const MAX_FILES = 120 // ficheros que se miran como mucho
const OLD_BEFORE = 1980 // hasta aquí, «antigua»

const LICENSE_OK = /^(cc0|cc[- ]by|public domain|pd|no restrictions)/i
// Lo que no es una foto del pueblo
const NOT_PHOTO = /\b(gemeinde|map|mapa|plano|locator|localizaci[oó]n|location|escudo|coat of arms|bandera|flag|logo|firma|signature|diagram|esquema|gr[aá]fic[oa]|census|poblaci[oó]n)\b/i
// Descripciones que no describen nada
const JUNK_DESC = /tagzania|uploaded using|own work|trabajo propio|^\s*(foto|photo|image|imagen)\s*\d*\s*$/i
// Subcategorías en las que merece la pena entrar (las de «Births in…», «Maps of…» no)
const SUBCAT_OK = /histor|old|antigu|postcard|postal|\b1[89]\d\d|building|edificio|church|iglesia|culture|cultura|fiesta|festival|event|plaza|street|calle|bridge|puente|castle|castillo/i
const SUBCAT_NO = /births|deaths|people|maps|coats? of arms|flags|logos|sound|audio|video/i
const SUBCAT_OLD = /histor|old|antigu|postcard|postal|\b1[89]\d\d/i

const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const trim = (s, n) => (s.length <= n ? s : `${s.slice(0, s.lastIndexOf(' ', n))}…`)

function yearOf(...texts) {
  for (const t of texts) {
    const m = String(t || '').match(/\b(1[5-9]\d\d|20[0-2]\d)\b/)
    if (m) return Number(m[1])
  }
  return null
}

// "File:Ledesma_-_Puente romano 1925.jpg" → "Ledesma - Puente romano 1925"
const fileText = (t) => t.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim()

// Las APIs de Wikimedia responden 200 con { error } cuando están saturadas: eso también es un error
const get = (url, params, http, timeout = 12000) => http.get(url, { headers: UA, timeout, params: { format: 'json', ...params } })
  .then(r => {
    if (r.data?.error) throw new Error(`${url}: ${r.data.error.code || 'error'}`)
    return r.data
  })

// Código INE → categoría de Commons (scripts/build-commons-categorias.js, desde Wikidata)
const CATEGORIAS = require('../data/commons-categorias.json')

async function members(cat, http) {
  const d = await get(COMMONS, { action: 'query', list: 'categorymembers', cmtitle: `Category:${cat}`, cmtype: 'file|subcat', cmlimit: 200 }, http)
  const m = d?.query?.categorymembers || []
  return { files: m.filter(x => x.ns === 6).map(x => x.title), subcats: m.filter(x => x.ns === 14).map(x => x.title.replace(/^Category:/, '')) }
}

async function imageInfo(titles, http) {
  const lotes = []
  for (let i = 0; i < titles.length; i += 50) lotes.push(titles.slice(i, i + 50))
  const res = await Promise.all(lotes.map(lote => get(COMMONS, {
    action: 'query', titles: lote.join('|'), prop: 'imageinfo',
    iiprop: 'url|extmetadata|mime|size', iiurlwidth: 1024, iiextmetadatalanguage: 'es'
  }, http, 20000)))
  return res.flatMap(d => Object.values(d?.query?.pages || {}))
}

// Una página de Commons → foto, o null si no vale
function fromCommons(page, pueblo = '') {
  const ii = page.imageinfo?.[0]
  if (!ii || !/^image\/(jpeg|png|tiff|webp)$/.test(ii.mime)) return null
  if (ii.width < 500 && ii.height < 500) return null
  const md = ii.extmetadata || {}
  const licencia = strip(md.LicenseShortName?.value)
  if (!LICENSE_OK.test(licencia)) return null
  const fichero = fileText(page.title)
  const desc = strip(md.ImageDescription?.value)
  if (NOT_PHOTO.test(fichero) || NOT_PHOTO.test(desc.slice(0, 120))) return null
  // La descripción, solo si dice algo y nombra el pueblo; si no, el nombre del fichero
  const p = plain(pueblo).replace(/^(la|el|los|las) /, '')
  const buenaDesc = desc.length > 8 && !JUNK_DESC.test(desc) && (!p || plain(desc).includes(p))
  const anio = yearOf(md.DateTimeOriginal?.value, fichero)
  const src = ii.thumburl || ii.url
  return {
    src,
    // Para la tira: 330 px, uno de los anchos estándar de las miniaturas de Wikimedia
    mini: /\/\d+px-[^/]+$/.test(src) ? src.replace(/\/\d+px-([^/]+)$/, '/330px-$1') : src,
    ancho: ii.thumbwidth || ii.width,
    alto: ii.thumbheight || ii.height,
    titulo: trim(buenaDesc ? desc : fichero, 160),
    fichero: trim(fichero, 160),
    anio,
    antigua: anio !== null && anio < OLD_BEFORE,
    autor: trim(strip(md.Artist?.value) || 'Autor desconocido', 80),
    licencia,
    enlace: ii.descriptionurl,
    fuente: 'Wikimedia Commons'
  }
}

async function commons(ine, pueblo, { http = axios, categorias = CATEGORIAS } = {}) {
  const cat = categorias[ine]
  if (!cat) return []
  const top = await members(cat, http)
  // Subcategorías útiles, las de historia primero; como mucho 4, a la vez
  const subs = top.subcats.filter(c => SUBCAT_OK.test(c) && !SUBCAT_NO.test(c))
    .sort((a, b) => Number(SUBCAT_OLD.test(b)) - Number(SUBCAT_OLD.test(a)))
    .slice(0, 4)
  const sub = await Promise.allSettled(subs.map(s => members(s, http)))
  // Primero las de historia (para que entren aunque la categoría sea enorme), luego las del pueblo
  const files = [
    ...sub.flatMap((r, i) => (r.status === 'fulfilled' && SUBCAT_OLD.test(subs[i]) ? r.value.files : [])),
    ...top.files,
    ...sub.flatMap((r, i) => (r.status === 'fulfilled' && !SUBCAT_OLD.test(subs[i]) ? r.value.files : []))
  ]
  const unique = [...new Set(files)].slice(0, MAX_FILES)
  const items = (await imageInfo(unique, http)).map(pg => fromCommons(pg, pueblo)).filter(Boolean)
  // Una descripción repetida en varias fotos ("X es un municipio de…") no dice nada: el nombre del fichero
  const veces = {}
  for (const i of items) veces[i.titulo] = (veces[i.titulo] || 0) + 1
  return items.map(({ fichero, ...i }) => (veces[i.titulo] > 1 ? { ...i, titulo: fichero } : i))
}

async function europeana(nombre, { http = axios, key = process.env.EUROPEANA_KEY } = {}) {
  if (!key || !nombre) return []
  const d = await get('https://api.europeana.eu/record/v2/search.json', {
    wskey: key, query: `"${nombre}" AND Salamanca`, reusability: 'open', media: true, type: 'IMAGE', rows: 12, profile: 'rich'
  }, http)
  return (d?.items || []).map(it => {
    const src = it.edmIsShownBy?.[0] || it.edmPreview?.[0]
    if (!src) return null
    const anio = yearOf(...(it.year || []), it.title?.[0])
    return {
      src,
      titulo: trim(strip(it.title?.[0] || it.dcDescription?.[0] || ''), 160),
      anio,
      antigua: anio !== null && anio < OLD_BEFORE,
      autor: trim(strip(it.dcCreator?.[0] || it.dataProvider?.[0] || 'Autor desconocido'), 80),
      licencia: (it.rights?.[0] || '').replace(/^https?:\/\/(creativecommons\.org|rightsstatements\.org)\//, '').replace(/\/$/, ''),
      enlace: it.guid,
      fuente: `Europeana · ${strip(it.dataProvider?.[0] || '')}`.replace(/ · $/, '')
    }
  }).filter(Boolean)
}

// Las antiguas primero (de la más vieja a la más nueva); luego las demás, las más recientes primero
function ordenar(items) {
  const seen = new Set()
  const unique = items.filter(i => !seen.has(i.src) && seen.add(i.src))
  const old = unique.filter(i => i.antigua).sort((a, b) => a.anio - b.anio)
  const rest = unique.filter(i => !i.antigua).sort((a, b) => (b.anio || 0) - (a.anio || 0))
  return [...old, ...rest].slice(0, MAX)
}

async function memoria(ine, nombre, deps = {}) {
  // Commons manda: si falla, error (no se guarda en caché). Europeana es un extra: si falla, sin ella.
  const [c, e] = await Promise.all([commons(ine, nombre, deps), europeana(nombre, deps).catch(() => [])])
  return ordenar([...e, ...c])
}

module.exports = { memoria, _test: { fromCommons, ordenar, yearOf, fileText } }
