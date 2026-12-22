// Datos que cambian (fiestas, bibliobús, agenda cultural, ciencia, el tiempo, la lonja, los cines, los carteles) y los
// que se calculan (distancias, rutas culturales): se piden a las rutas y servicios del propio backend, que ya tienen
// caché, según de qué trate la pregunta. Devuelven fragmentos como los del índice: { town, title, text, source, url }.
const fs = require('fs')
const path = require('path')
const axios = require('axios')
const fiestasLocales = require('../../helpers/fiestasLocales')
const { parseWhen } = require('./cuando')
const { findTown } = require('../../helpers/townIndex')
const agendas = require('../agendas')
const agendaCultural = require('../agendaCultural')

const BASE = `http://127.0.0.1:${process.env.PORT || 4000}/api/towns`
const WEATHER = `http://127.0.0.1:${process.env.PORT || 4000}/api/v1/weather`
const get = async (path) => {
  const { data } = await axios.get(BASE + path, { timeout: 15000 })
  return Array.isArray(data) ? data : data?.data || []
}
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Fiestas y eventos con nombre propio que la gente pregunta así, sin decir "agenda": "¿dónde hay matanza?"
const TOPICS = {
  matanza: /matanza/i,
  castanada: /casta[ñn]ada|magosto/i,
  belen: /bel[eé]n(es)?\b|nacimiento viviente/i,
  mercado: /mercad(o|illo)s?/i,
  navidad: /navidad|navide[ñn]|encendido|luces de navidad|cabalgata|reyes magos|nochevieja|campanadas|san silvestre/i,
  carnaval: /carnaval|antruejo/i,
  concierto: /concierto|recital|orquesta|banda de m[uú]sica|coro\b|coral\b/i,
  teatro: /teatro|obra de teatro|comedia|mon[oó]logo/i,
  feria: /feria/i,
  procesion: /procesi[oó]n|semana santa/i,
  verbena: /verbena|baile|charanga|discomóvil|disco m[oó]vil/i,
  ruta_gastro: /ruta gastron[oó]mica|tapas|pinchos|jornadas gastron[oó]micas/i
}
const topicsIn = (q) => Object.keys(TOPICS).filter(k => TOPICS[k].test(q))

const INTENTS = {
  fiestas: /fiesta|patr[oó]n|patrona|festej|romer[ií]a/i,
  bibliobus: /bibliob[uú]s|biblioteca|libros?\b|pr[eé]stamo/i,
  // Espectáculos, exposiciones y charlas, talleres y lecturas (la función agenda decide cuáles según la pregunta)
  agenda: new RegExp('teatro|obra|funci[oó]n(es)?\\b|espect[aá]culo|concierto|m[uú]sica|danza|t[ií]teres|circo|exposici[oó]n|museo|charla|taller|curso|' +
    'cuentacuentos|club de lectura|lectura|evento|agenda|planes?\\b|qu[eé] hacer|fin de semana|finde|esta semana|actividad|ocio|' +
    Object.values(TOPICS).map(r => r.source).join('|'), 'i'),
  ciencia: /ciencia|cient[ií]fic|congreso|divulgaci[oó]n|investigaci[oó]n|investigador|tecnolog[ií]a|innovaci[oó]n|jornadas? (t[eé]cnic|m[eé]dic|cient)|conferencia|universidad|usal\b/i,
  // Cotizaciones de la lonja: hace falta que se pregunte por un precio, no basta con "jamón ibérico"
  lonja: /lonja|cotiza|precios?\b|a c[oó]mo (est[aá]n?|va|van|se paga|anda|andan|pagan)|cu[aá]nto (vale|valen|se paga|pagan|est[aá] el|est[aá]n los)/i,
  cine: /(^|[^\p{L}])cines?($|[^\p{L}])|pel[ií]culas?|cartelera|estrenos?|qu[eé] (echan|ponen|dan) en/iu,
  carteles: /cartel(es)?\b/i,
  distancia: /distancia|kil[oó]metros|(^|\s)km\b|lejos|m[aá]s cerca|cerca de|cu[aá]nto se tarda|c[oó]mo (llego|se llega|ir) a/i,
  rutas: /rutas?\b|itinerario|camino de|v[ií]a de la plata|recorrido/i
}

// "El tiempo" en español casi siempre es el meteorológico, salvo en giros como "cuánto tiempo", "tiempo libre",
// "a tiempo", "hace mucho tiempo" o "la línea del tiempo"
// (\b no entiende de tildes: los límites de palabra van a mano con (^|[^\p{L}]) y la bandera u)
const WEATHER_WORDS = /llov|lluev|lluvi|nev(ar|ad|ó|ará)|niev|temperatura|grados|calor|(^|[^\p{L}])fr[ií]o($|[^\p{L}])|viento|hel(ad|ar|ará|ó)|hiela|escarcha|niebla|tormenta|granizo|pron[oó]stico|meteo|paraguas|soleado|nublado|nubes|(^|[^\p{L}])clima($|[^\p{L}])|(hace|har[aá]|habr[aá]|saldr[aá] el) sol($|[^\p{L}])/iu
const TIEMPO = /(^|[^\p{L}])tiempo($|[^\p{L}])/iu
const NOT_WEATHER = /(^|[^\p{L}])(cu[aá]nt[oa]s?|mucho|poco|m[aá]s|menos|suficiente|al mismo|a|un|otro|el mismo|cada)\s+tiempo($|[^\p{L}])|tiempo\s+(libre|atr[aá]s|de\s+(viaje|espera|recorrido|visita|coche|camino|llegada))|l[ií]nea del tiempo|(^|[^\p{L}])tiempos($|[^\p{L}])|se tarda/iu
const isWeather = (q) => WEATHER_WORDS.test(q) || (TIEMPO.test(q) && !NOT_WEATHER.test(q))

// Con una pregunta del tiempo ("¿lloverá el fin de semana?"), la agenda solo si se pide expresamente
const EVENTS_EXPLICIT = /teatro|obra|funci[oó]n(es)?\b|espect[aá]culo|concierto|exposici[oó]n|taller|charla|evento|agenda|actividad|planes?(\s|$)|qu[eé] hacer|matanza|mercad|bel[eé]n/i
// "¿Qué hay en Alba este mes?": decir cuándo ya es preguntar por la agenda
const WHAT_IS_ON = /qu[eé] (hay|se hace|pasa|se celebra|celebran)|algo (que hacer|para hacer)|d[oó]nde (hay|ir)/i
function detectIntents(question) {
  const weather = isWeather(question)
  const others = Object.keys(INTENTS).filter(k => INTENTS[k].test(question) && !(weather && k === 'agenda' && !EVENTS_EXPLICIT.test(question)))
  // Las fiestas del pueblo y la agenda a la vez solo si la pregunta es de eventos ("fiestas de la matanza")
  if (!weather && !others.includes('agenda') && WHAT_IS_ON.test(question) && parseWhen(question)) others.push('agenda')
  // El precio de una entrada o de un menú no es la lonja; y "el trigo esta semana" no es la agenda
  if (others.includes('lonja') && !/lonja|cotiza/i.test(question)) {
    const drop = EVENTS_EXPLICIT.test(question) || others.includes('cine') || /entrada|men[uú]|hotel|casa rural|alquiler/i.test(question) ? 'lonja' : 'agenda'
    if (others.includes(drop)) others.splice(others.indexOf(drop), 1)
  } else if (others.includes('lonja') && others.includes('agenda') && !EVENTS_EXPLICIT.test(question)) {
    others.splice(others.indexOf('agenda'), 1)
  }
  return weather ? ['tiempo', ...others] : others // el tiempo, primero
}

const WEEKDAY = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' })
const fmtDate = (d) => WEEKDAY.format(d)
const inDays = (n) => (n === 0 ? 'hoy' : n === 1 ? 'mañana' : `dentro de ${n} días`)

const textoFiestas = (f) => `Fiestas locales de ${f.municipality_name}${f.año ? ` en ${f.año}` : ''}: ${f.texto}${f.nombres.length ? ` (${f.nombres.join(' y ')})` : ''}.`

async function fiestas(towns) {
  const hoy = fiestasLocales.hoyMadrid()
  const faltan = (f) => Math.round((Date.parse(f.proxima.fecha) - Date.parse(hoy)) / 86400000)
  const all = fiestasLocales.todas(hoy)
  if (towns.length) {
    const ines = new Set(towns.map(t => t.ine))
    return all.filter(f => ines.has(f.cod_ine)).map(f => ({
      town: f.municipality_name, kind: 'fiestas', title: `Fiestas de ${f.municipality_name}`,
      text: textoFiestas(f) + (f.proxima ? ` La próxima es el ${f.proxima.texto} de ${f.proxima.fecha.slice(0, 4)} (${inDays(faltan(f))}).` : '') +
        (f.nota ? ` ${f.nota}` : ''),
      source: f.fuente, url: null
    }))
  }
  const soon = all.filter(f => f.proxima && faltan(f) <= 30).sort((a, b) => a.proxima.fecha.localeCompare(b.proxima.fecha)).slice(0, 12)
  if (!soon.length) return []
  return [{
    town: null, kind: 'fiestas', title: 'Fiestas en los próximos 30 días',
    text: 'Fiestas locales en los próximos 30 días: ' +
      soon.map(f => `${f.municipality_name} (${f.proxima.texto}${f.proxima.confirmada ? '' : ', fecha prevista sin confirmar'})`).join('; ') + '.',
    source: 'Junta de Castilla y León', url: null
  }]
}

async function bibliobus(towns) {
  if (!towns.length) {
    return [{
      town: null, kind: 'bibliotecas', title: 'Bibliobuses de Salamanca',
      text: 'Tres bibliobuses con base en Salamanca recorren la provincia con rutas que paran una vez al mes en cada pueblo que no tiene biblioteca propia. Pregunta por un pueblo concreto para saber su próxima visita.',
      source: 'Junta de Castilla y León', url: 'https://bibliotecas.jcyl.es/'
    }]
  }
  const ines = new Set(towns.map(t => t.ine))
  const [points, libs] = await Promise.all([get('/bibliobus/points?maxPages=40'), get('/libraries?maxPages=6')])
  const out = []
  const conBiblioteca = new Set()
  for (const l of libs.filter(l => ines.has(String(l.cod_ine)))) {
    conBiblioteca.add(String(l.cod_ine))
    out.push({ town: l.municipio, kind: 'bibliotecas', title: l.nombre, text: `${l.nombre}${l.direccion ? `, ${l.direccion}` : ''}.`, source: 'Junta de Castilla y León', url: l.enlace })
  }
  const today = Date.now() - 86400000
  for (const t of towns) {
    const stops = points.filter(p => String(p.cod_ine) === t.ine && p.nextDate && new Date(p.nextDate).getTime() >= today)
      .sort((a, b) => new Date(a.nextDate) - new Date(b.nextDate))
    if (!stops.length) {
      // Que no se quede en "no tengo información": el bibliobús no para ahí (si tiene biblioteca, decirlo)
      const pasa = points.some(p => String(p.cod_ine) === t.ine)
      out.push({
        town: t.name, kind: 'bibliobus', title: `Bibliobús en ${t.name}`,
        text: pasa
          ? `El bibliobús tiene parada en ${t.name}, pero el calendario de la Junta no trae todavía la fecha de su próxima visita.`
          : `El bibliobús no tiene parada en ${t.name} según el calendario de la Junta${conBiblioteca.has(t.ine) ? ': el pueblo tiene biblioteca pública propia' : ''}.`,
        source: 'Junta de Castilla y León', url: 'https://bibliotecas.jcyl.es/'
      })
      continue
    }
    const s = stops[0]
    out.push({
      town: t.name, kind: 'bibliobus', title: `Bibliobús en ${t.name}`,
      text: `El bibliobús pasa por ${t.name}${s.localidad && s.localidad !== t.name ? ` (${s.localidad})` : ''} el ${shortDay(s.dia)}${s.hora ? `, ${String(s.hora).replace(/\s*\n\s*/g, ' · ')}` : ''}${s.lugar ? `, en ${s.lugar}` : ''}.${s.incidencias ? ` Aviso: ${s.incidencias}` : ''}`,
      source: 'Junta de Castilla y León', url: s.enlace || null
    })
  }
  return out
}

const stripHtml = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim()

// ---------- Agenda cultural ----------
// Espectáculos, exposiciones y charlas, talleres y lecturas de las agendas oficiales, la prensa y el circuito de
// matanzas, ya juntas y sin repetir en services/agendaCultural.js. La pregunta decide:
//  - de qué: "¿hay teatro?", solo espectáculos; "¿dónde hay matanza?", solo las matanzas (por el título)…
//  - cuándo: "este fin de semana", "en diciembre", "hoy"… (cuando.js); sin fecha, lo próximo
//  - para quién: con "niños", "familia", "peques"…, solo lo pensado para niños o familias.
// Lo de un día va antes que lo que dura semanas (una exposición, un ciclo), que si no lo tapa todo.
const GROUPS = {
  espectaculos: /teatro|obra|funci[oó]n(es)?\b|espect[aá]culo|concierto|m[uú]sica|danza|t[ií]teres|circo|mon[oó]logo|zarzuela|[oó]pera/i,
  exposiciones: /exposici[oó]n|exposiciones|muestra|museo|galer[ií]a|pintura|fotograf[ií]a|(^|[^\p{L}])arte($|[^\p{L}])/iu,
  actividades: /charla|conferencia|taller|curso|club de lectura|cuentacuentos|cuentos|presentaci[oó]n de(l| un)? libro|visita guiada|juego de pistas|ajedrez|debate/i
}
const KIDS_WORDS = /niñ[oa]s?|infantil|familia|peques|hij[oa]s|cr[ií][oa]s|beb[eé]s/i
const GROUP_LABEL = { espectaculos: 'Espectáculo', exposiciones: 'Exposición', actividades: 'Actividad' }
const FULL_DATE = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' })
const dayOf = (v) => {
  if (!v) return null
  const s = String(v)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const d = new Date(s)
  return isNaN(d) ? null : d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
}
const AGENDA_MAX = 8

async function agenda(towns, question = '', { now = new Date(), all = null } = {}) {
  const todayISO = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
  const today = new Date(`${todayISO}T00:00:00`)
  all = all || await agendaCultural.getAll()
  const topics = topicsIn(question)
  const asked = Object.keys(GROUPS).filter(g => GROUPS[g].test(question))
  // Con un tema ("matanza", "belén"), en los tres grupos: la matanza puede venir como actividad o como fiesta
  const groups = topics.length || !asked.length ? Object.keys(GROUPS) : asked
  const kids = KIDS_WORDS.test(question)
  const when = parseWhen(question, now)
  let events = groups.flatMap(g => all[g].map(e => ({ ...e, grupo: g })))
    .filter(e => !kids || e.infantil)
    .map(e => ({ ...e, ine: e.cod_ine || findTown([e.municipio], e.cp)?.ine, from: dayOf(e.fecha_inicio), to: dayOf(e.fecha_fin) || dayOf(e.fecha_inicio) }))
    .filter(e => e.from && e.to >= todayISO)
  if (when) events = events.filter(e => e.from <= when.to && e.to >= when.from)
  if (towns.length) {
    const ines = new Set(towns.map(t => t.ine))
    events = events.filter(e => ines.has(e.ine))
  }
  if (topics.length) {
    const byTopic = events.filter(e => topics.some(k => TOPICS[k].test(`${e.titulo} ${e.categoria || ''} ${e.tematica || ''}`)))
    // Si el título no lo dice, en la descripción ("habrá matanza tradicional y degustación")
    events = byTopic.length ? byTopic : events.filter(e => topics.some(k => TOPICS[k].test(stripHtml(e.descripcion).slice(0, 400))))
  }
  const span = (e) => (new Date(e.to) - new Date(e.from)) / 86400000
  const largo = (e) => span(e) > 7
  events.sort((a, b) => Number(largo(a)) - Number(largo(b)) || (a.from < todayISO ? todayISO : a.from).localeCompare(b.from < todayISO ? todayISO : b.from))
  // Lo ya empezado (una exposición, un ciclo): "abierto hasta el…"; con el año si no es este
  const withYear = (d) => (d.getFullYear() !== today.getFullYear() ? FULL_DATE.format(d) : fmtDate(d))
  const day = (iso) => new Date(`${iso}T12:00:00`)
  const whenTxt = (e) => (e.to > e.from
    ? (e.from < todayISO ? `abierto hasta el ${withYear(day(e.to))}` : `del ${fmtDate(day(e.from))} al ${withYear(day(e.to))}`)
    : fmtDate(day(e.from)))
  const out = events.slice(0, AGENDA_MAX).map(e => ({
    town: e.municipio, kind: 'agenda', title: e.titulo,
    text: `${GROUP_LABEL[e.grupo]}${e.grupo === 'actividades' && (e.tematica || e.categoria) ? ` (${e.tematica || e.categoria})` : ''}${e.infantil ? ', para niños y familias' : ''}: ${e.titulo}, ${whenTxt(e)}${e.hora_inicio ? `, ${e.hora_inicio}` : ''} en ${e.municipio}${e.lugar_celebracion ? ` (${e.lugar_celebracion})` : ''}.${e.precio ? ` Precio: ${e.precio}.` : ''} ${stripHtml(e.descripcion).slice(0, 160)}`.trim(),
    source: e.fuente === 'Junta de Castilla y León' ? 'Junta de Castilla y León (agenda cultural)' : e.fuente === 'Diputación de Salamanca' ? 'Diputación de Salamanca (La Salina)' : e.fuente,
    url: e.enlace_contenido || null
  }))
  // Que el modelo sepa que ha buscado y no hay (y no diga "no tengo información" a secas)
  if (!out.length && (topics.length || when || towns.length)) {
    const que = topics.length ? topics.map(t => t.replace('_', ' ')).join(', ') : 'eventos'
    out.push({
      town: towns[0]?.name || null, kind: 'agenda', title: 'Agenda de la provincia',
      text: `En las agendas de la Junta, la Diputación, Turismo de Salamanca y la prensa local no hay ${que}${towns.length ? ` en ${towns.map(t => t.name).join(' ni en ')}` : ''}${when ? ` ${when.label}` : ' próximamente'}.`,
      source: 'Agendas de la Junta, la Diputación, Turismo de Salamanca y prensa local', url: null
    })
  }
  return out
}

// ---------- Ciencia ----------
// Congresos, jornadas y divulgación (Salamanca Tech, Convention Bureau, Turismo de Salamanca) y las últimas
// noticias de ciencia de la Universidad de Salamanca
async function ciencia(towns) {
  const [eventos, noticias] = await Promise.all([agendas.scienceEvents(), agendas.scienceNews()])
  const ines = new Set(towns.map(t => t.ine))
  const pick = towns.length ? eventos.filter(e => ines.has(e.cod_ine)) : eventos
  const out = pick.slice(0, 6).map(e => ({
    town: e.municipio, kind: 'ciencia', title: e.titulo,
    text: `${e.titulo} (${e.categoria}): ${e.fecha_fin ? `del ${fmtDate(new Date(e.fecha_inicio))} al ${fmtDate(new Date(e.fecha_fin))}` : fmtDate(new Date(e.fecha_inicio))}${e.hora_inicio ? `, ${e.hora_inicio} h` : ''} en ${e.municipio}${e.lugar_celebracion ? ` (${e.lugar_celebracion})` : ''}.${e.precio ? ` Precio: ${e.precio}.` : ''} ${stripHtml(e.descripcion).slice(0, 160)}`.trim(),
    source: e.fuente, url: e.enlace_contenido
  }))
  for (const n of noticias.slice(0, 2)) {
    out.push({
      town: null, kind: 'ciencia', title: n.titulo,
      text: `Noticia del ${fmtDate(new Date(n.fecha))}: ${n.titulo}. ${n.resumen}`,
      source: 'Universidad de Salamanca (noticias de ciencia)', url: n.enlace
    })
  }
  return out
}

// ---------- El tiempo ----------
// Lo medido en las estaciones cercanas (con su distancia y altitud, porque no es el pueblo) y la previsión.
// Sin pueblo en la pregunta, Salamanca capital.
const SKY = [[[0], 'despejado'], [[1], 'poco nuboso'], [[2], 'intervalos nubosos'], [[3], 'cubierto'], [[45, 48], 'niebla'],
  [[51, 53, 55, 56, 57], 'llovizna'], [[61, 63, 66, 80, 81], 'lluvia'], [[65, 67, 82], 'lluvia fuerte'], [[71, 73, 75, 77, 85, 86], 'nieve'], [[95, 96, 99], 'tormenta']]
const sky = (code) => SKY.find(([c]) => c.includes(Number(code)))?.[1] || null
const num = (v, dec = 0) => (v === null || v === undefined ? null : Number(v).toLocaleString('es-ES', { maximumFractionDigits: dec }))
const HOUR = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
const DAY = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', timeZone: 'Europe/Madrid' })
const NETS = { aemet: 'AEMET', inforiego: 'InfoRiego', meteoclimatic: 'Meteoclimatic' }

async function tiempo(towns, question = '') {
  const town = towns[0] || { ine: '37274', name: 'Salamanca' }
  const [cur, fc] = await Promise.all([
    axios.get(`${WEATHER}/municipalities/${town.ine}/current`, { timeout: 15000 }).then(r => r.data).catch(() => null),
    axios.get(`${WEATHER}/municipalities/${town.ine}/forecast`, { params: { hours: 48 }, timeout: 20000 }).then(r => r.data).catch(() => null)
  ])
  const name = cur?.municipality?.name || fc?.municipality?.name || town.name
  const elev = cur?.municipality?.elevation ?? fc?.municipality?.elevation ?? null
  const out = []

  const obs = (cur?.observations || []).filter(o => o.recent && o.variables?.temperature).sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 3)
  if (obs.length) {
    const lines = obs.map(o => {
      const v = o.variables
      const alt = o.altitude ? `, a ${o.altitude} m de altitud${Number.isFinite(o.altitudeDiff) && Math.abs(o.altitudeDiff) >= 50 ? ` (${Math.abs(o.altitudeDiff)} m más ${o.altitudeDiff > 0 ? 'alta' : 'baja'} que el pueblo)` : ''}` : ''
      const bits = [`${num(v.temperature.value, 1)} °C`]
      if (v.relative_humidity) bits.push(`humedad ${num(v.relative_humidity.value)} %`)
      if (v.wind_speed) bits.push(`viento ${num(v.wind_speed.value * 3.6)} km/h`)
      if (v.precipitation && v.precipitation.value > 0) bits.push(`${num(v.precipitation.value, 1)} mm de lluvia`)
      return `estación ${o.name} (${NETS[o.network] || o.network}, a ${num(o.distanceKm)} km${alt}), a las ${HOUR.format(new Date(o.lastObservationAt))}: ${bits.join(', ')}`
    })
    out.push({
      town: name, kind: 'tiempo', title: `Tiempo medido cerca de ${name}`,
      text: `Medido ahora en estaciones cercanas a ${name}${elev !== null ? ` (el pueblo está a ${Math.round(elev)} m)` : ''}; son mediciones de esas estaciones, no del pueblo: ${lines.join('; ')}.`,
      source: obs.map(o => NETS[o.network]).filter((v, i, a) => a.indexOf(v) === i).join(', '), url: null
    })
  }

  const models = fc?.models || []
  const main = models.find(m => m.model === 'ecmwf_ifs025') || models[0]
  if (main?.daily?.time?.length) {
    // Siete días ("el fin de semana" tiene que entrar también un lunes); si la pregunta dice cuándo, solo esos días
    const when = parseWhen(question)
    const dayISO = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
    let idx = main.daily.time.slice(0, 7).map((t, i) => i)
    if (when) {
      const inWhen = idx.filter(i => dayISO(main.daily.time[i]) >= when.from && dayISO(main.daily.time[i]) <= when.to)
      if (inWhen.length) idx = inWhen
    }
    const days = idx.map(i => [main.daily.time[i], i]).map(([t, i]) => {
      const d = main.daily
      const rain = d.precipitation_sum?.[i]
      const prob = d.precipitation_probability_max?.[i]
      const min = d.temperature_min?.[i]
      return `${DAY.format(new Date(t))}: ${[sky(d.weather_code?.[i]), `máxima ${num(d.temperature_max?.[i])} °C`, `mínima ${num(min)} °C${min !== null && min !== undefined && min <= 0 ? ' (helada)' : ''}`,
        prob ? `probabilidad de lluvia ${num(prob)} %` : prob === 0 ? 'sin lluvia' : null, rain ? `${num(rain, 1)} mm` : null,
        d.wind_speed_max?.[i] ? `viento hasta ${num(d.wind_speed_max[i] * 3.6)} km/h` : null].filter(Boolean).join(', ')}`
    })
    const now = (cur?.forecastNow || []).find(m => m.model === main.model)
    // ¿Coinciden los modelos? Máxima de hoy y de mañana según cada uno
    const spread = models.length > 1 ? ' Máximas de hoy y mañana según cada modelo: ' + models.map(m => `${m.label} ${num(m.daily?.temperature_max?.[0])}/${num(m.daily?.temperature_max?.[1])} °C`).join(', ') + '.' : ''
    out.push({
      town: name, kind: 'tiempo', title: `Previsión del tiempo en ${name}`,
      text: `Previsión para ${name} (modelo ${main.label}${main.issuedAt ? `, pasada de las ${HOUR.format(new Date(main.issuedAt))}` : ''}).${now ? ` Ahora: ${sky(now.weather_code) || ''}, ${num(now.temperature, 1)} °C.` : ''} ${days.join('. ')}.${spread}`,
      source: 'Open-Meteo (modelos ECMWF, ICON-EU y GFS)', url: 'https://open-meteo.com/'
    })
  }
  return out
}

// ---------- Lonja de Salamanca ----------
// Las cotizaciones de la última sesión de los productos por los que se pregunta ("¿a cómo está el cerdo ibérico?",
// "precio del trigo"). Sin producto reconocible, las mesas que hay.
const LONJA_SYN = {
  cerdo: 'porcino', cerdos: 'porcino', cochino: 'porcino', cochinos: 'porcino', marrano: 'porcino', lechones: 'lechon',
  vaca: 'bovino vacas', vacas: 'bovino vacas', ternero: 'terneros', terneras: 'terneros', ternera: 'terneros', toro: 'bovino', novillo: 'anojos', anojo: 'anojos', añojo: 'anojos', añojos: 'anojos',
  cordero: 'corderos', lechazo: 'lechazos', oveja: 'ovino ovejas', ovejas: 'ovino ovejas', borrego: 'corderos',
  patatas: 'patata', iberico: 'iberico', ibericos: 'iberico', bellota: 'bellota', cebo: 'cebo', campo: 'campo',
  grano: 'cereales', cereal: 'cereales', pienso: 'cereales'
}
const LONJA_STOP = new Set('lonja precio precios cotiza cotizacion cotizaciones como esta estan semana salamanca hoy cuanto vale valen paga pagan kilo anda andan esta este actual ahora del los las que'.split(' '))
let lonjaService = null
async function lonja(towns, question) {
  lonjaService ||= require('../lonjaService')
  const { products, source } = await lonjaService.products()
  const active = products.filter(p => p.active)
  const words = plain(question).split(/[^a-z0-9ñ]+/).filter(w => w.length > 2 && !LONJA_STOP.has(w))
    .flatMap(w => (LONJA_SYN[w] || w).split(' '))
  // El producto y la categoría cuentan el doble que la mesa: "cerdo ibérico" es el Porcino Ibérico, no el blanco
  // (los dos están en la mesa "Porcino Blanco e Ibérico")
  const score = (p) => {
    const own = plain(`${p.producto} ${p.categoria}`)
    const mesa = plain(p.mesa)
    return words.reduce((s, w) => s + (own.includes(w) ? 2 : 0) + (mesa.includes(w) ? 1 : 0), 0)
  }
  const best = Math.max(0, ...active.map(score))
  const src = { source: source?.name || 'Lonja de Salamanca', url: source?.url || null }
  const DAY_FMT = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  if (!best) {
    const mesas = [...new Set(active.map(p => p.mesa))]
    return [{ town: 'Salamanca', kind: 'lonja', title: 'Lonja de Salamanca', text: `La Lonja Agropecuaria de Salamanca cotiza cada lunes estas mesas: ${mesas.join(', ')}. Pregunta por un producto (por ejemplo, "¿a cómo está el cebo ibérico?") para saber su precio.`, ...src }]
  }
  const picked = active.filter(p => score(p) === best).slice(0, 10)
  const pct = (v) => (v === null || v === undefined ? null : `${v > 0 ? '+' : ''}${num(v, 1)} %`)
  const byMesa = new Map()
  for (const p of picked) byMesa.set(p.mesa, [...(byMesa.get(p.mesa) || []), p])
  return [...byMesa.entries()].map(([mesa, list]) => ({
    town: 'Salamanca', kind: 'lonja', title: `Lonja de Salamanca: ${mesa}`,
    text: `Lonja de Salamanca, mesa de ${mesa}, sesión del ${DAY_FMT.format(new Date(`${list[0].last}T12:00:00Z`))}: ` +
      list.map(p => `${p.producto}${p.categoria ? ` ${p.categoria}` : ''}: ${num(p.lastPrice, 3)} ${p.unit}${p.weekChange !== null ? ` (${pct(p.weekChange)} en la semana` : ''}${p.yearChange !== null ? `${p.weekChange !== null ? '; ' : ' ('}${pct(p.yearChange)} en un año)` : p.weekChange !== null ? ')' : ''}`).join('; ') +
      '. Más detalle y gráficas en la sección Lonja de la web.',
    ...src
  }))
}

// ---------- Cines ----------
// La cartelera de los cines de la provincia (services/cinesService.js): las películas de hoy y los próximos días
let cinesService = null
async function cine(towns) {
  cinesService ||= require('../cinesService')
  const { cines } = await cinesService.cartelera()
  const ines = new Set(towns.map(t => t.ine))
  const pick = (towns.length ? cines.filter(c => ines.has(c.cod_ine)) : cines).filter(c => c.peliculas?.length)
  if (!pick.length) {
    return [{ town: towns[0]?.name || null, kind: 'cine', title: 'Cines', text: towns.length ? `No hay cine con cartelera en ${towns.map(t => t.name).join(' ni en ')}. Hay cines en: ${[...new Set(cines.map(c => c.pueblo))].join(', ')}.` : 'No se ha podido leer la cartelera de los cines.', source: 'Webs de los cines', url: null }]
  }
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
  const DIA = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
  return pick.slice(0, 4).map(c => {
    const films = c.peliculas.map(p => {
      const ses = (p.sesiones || []).map(s => s.inicio).filter(s => s && s.slice(0, 10) >= hoy).sort()
      if (!ses.length) return null
      const deHoy = ses.filter(s => s.slice(0, 10) === hoy).map(s => s.slice(11, 16))
      return `${p.titulo} (${deHoy.length ? `hoy ${deHoy.slice(0, 4).join(', ')}` : `desde el ${DIA.format(new Date(`${ses[0].slice(0, 10)}T12:00:00Z`))}`})`
    }).filter(Boolean).slice(0, 10)
    return {
      town: c.pueblo, kind: 'cine', title: `Cartelera de ${c.nombre}`,
      text: `${c.nombre} (${c.pueblo}${c.direccion ? `, ${c.direccion}` : ''}): ${films.length ? films.join('; ') : 'sin sesiones anunciadas'}.${c.telefono ? ` Teléfono ${c.telefono}.` : ''}`,
      source: c.nombre, url: c.web || c.fuente || null
    }
  })
}

// ---------- Carteles ----------
// Carteles aprobados de los próximos eventos (matanzas, verbenas, conciertos…): los mismos que el botón «🎨 Carteles»
async function carteles(towns) {
  const mongoose = require('mongoose')
  if (mongoose.connection.readyState !== 1) return []
  const { upcoming } = require('../posterService')
  const lists = towns.length ? await Promise.all(towns.map(t => upcoming({ codIne: t.ine, limit: 6 }))) : [await upcoming({ limit: 10 })]
  const list = lists.flat()
  const base = (process.env.PUBLIC_URL || 'https://infosalamanca.info').replace(/\/$/, '')
  if (!list.length) return [{ town: towns[0]?.name || null, kind: 'carteles', title: 'Carteles', text: `No hay carteles de próximos eventos${towns.length ? ` en ${towns.map(t => t.name).join(' ni en ')}` : ''}.`, source: 'infoSalamanca', url: `${base}/?carteles` }]
  const day = (iso) => new Date(`${iso}T12:00:00Z`)
  const F = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  return [{
    town: towns[0]?.name || null, kind: 'carteles', title: 'Carteles de próximos eventos',
    text: 'Carteles de próximos eventos (se ven en el botón «🎨 Carteles» de la web): ' + list.map(p => `${p.evento.titulo} en ${p.municipality_name}, ${p.evento.fecha_fin && p.evento.fecha_fin !== p.evento.fecha_inicio ? `del ${F.format(day(p.evento.fecha_inicio))} al ${F.format(day(p.evento.fecha_fin))}` : F.format(day(p.evento.fecha_inicio))}`).join('; ') + '.',
    source: 'infoSalamanca (carteles revisados)', url: `${base}/?carteles`
  }]
}

// ---------- Distancias ----------
// En línea recta, entre los pueblos que se nombran y de cada uno a Salamanca capital
let coords = null
function coordsOf(ine) {
  coords ||= new Map(require('../../data/municipios-salamanca.json').municipios.map(m => [String(m.ine), m]))
  return coords.get(String(ine))
}
function km(a, b) {
  const R = 6371
  const rad = (x) => x * Math.PI / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
async function distancia(towns) {
  const capital = coordsOf('37274')
  const list = towns.map(t => ({ ...t, c: coordsOf(t.ine) })).filter(t => t.c)
  if (!list.length) return []
  const pares = []
  for (const t of list) if (t.ine !== '37274') pares.push(`${t.name} está a ${Math.round(km(t.c, capital))} km de Salamanca capital`)
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) pares.push(`${list[i].name} y ${list[j].name} están a ${Math.round(km(list[i].c, list[j].c))} km`)
  if (!pares.length) return []
  return [{
    town: list[0].name, kind: 'distancia', title: 'Distancias',
    text: `Distancias en línea recta (por carretera son algo más): ${pares.join('; ')}.`,
    source: 'Coordenadas de los municipios (INE)', url: null
  }]
}

// ---------- Rutas culturales ----------
// Las rutas oficiales de la provincia (backend/src/data/rutas-culturales.json, copia de la del mapa)
let rutasData = null
async function rutas(towns) {
  const file = path.resolve(__dirname, '../../data/rutas-culturales.json')
  rutasData ||= fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).rutas : []
  const ines = new Set(towns.map(t => t.ine))
  const pick = towns.length ? rutasData.filter(r => r.tramos.some(t => t.paradas.some(p => ines.has(String(p.ine))))) : rutasData
  return pick.slice(0, 6).map(r => {
    const paradas = [...new Set(r.tramos.flatMap(t => t.paradas.map(p => p.municipio)))]
    return {
      town: towns[0]?.name || null, kind: 'rutas', title: r.nombre,
      text: `${r.nombre}: ${r.lema}. ${String(r.descripcion || '').slice(0, 260)} Pasa por ${paradas.slice(0, 12).join(', ')}${paradas.length > 12 ? '…' : ''}. Se ve en el mapa de la web (Rutas culturales).`,
      source: r.fuente?.nombre || 'Turismo de la Diputación de Salamanca', url: r.fuente?.url || null
    }
  })
}

const TASKS = { fiestas, bibliobus, agenda, tiempo, ciencia, lonja, cine, carteles, distancia, rutas }

// Fragmentos en directo para la pregunta (nunca lanza: si una fuente falla, se sigue sin ella).
// intents: los de la pregunta o, en "¿y mañana?", los de la anterior (los decide el asistente).
// Devuelve también cada lista por separado, para repartir los huecos entre temas.
async function liveFragments(question, towns, { intents = null } = {}) {
  intents = intents || detectIntents(question)
  const lists = await Promise.all(intents.map(i => TASKS[i](towns, question).catch(e => {
    console.warn(`⚠️ Asistente, datos de ${i}:`, e.message)
    return []
  })))
  return { intents, lists, fragments: lists.flat() }
}

module.exports = { liveFragments, detectIntents, isWeather, _test: { agenda, topicsIn, lonja, distancia } }
