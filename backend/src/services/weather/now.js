// El tiempo ahora en los 362 municipios, para la capa del mapa: UNA respuesta para todos (la web no pide
// pueblo a pueblo al encender el filtro).
//
// - Cielo y temperatura: modelo ICON-EU de Open-Meteo (~7 km, el de más resolución de los tres que ya usamos),
//   valor "current" (paso de 15 min). Los pueblos se agrupan en una rejilla de 0,125° (~10-14 km, del orden de
//   la resolución efectiva del modelo) y se pide un punto por celda: ~130 puntos en vez de 362, para quedar
//   holgados dentro del uso gratuito de Open-Meteo (< 10 000 llamadas/día; cada punto cuenta como una).
// - Caché de 40 minutos en memoria. Si Open-Meteo falla, se sirve la última respuesta buena marcada como
//   antigua (stale); si no hay ninguna, error (nunca se inventa un dato).
// - Las observaciones de estaciones las añade la ruta (routes/weather.js), separadas del modelo.
//
// Estados visuales comunes (los mismos para cualquier fuente): despejado, intervalos, nuboso, niebla,
// lluvia, tormenta, nieve; más `day` (de noche, el despejado es luna y estrellas).
const axios = require('axios');
const MUNICIPIOS = require('../../data/municipios-salamanca.json').municipios;

const API = 'https://api.open-meteo.com/v1/forecast';
const UA = 'infoSalamanca-bot/1.0 (+https://infosalamanca.info)';
const MODEL = { id: 'icon_eu', label: 'ICON-EU', centre: 'DWD (Servicio Meteorológico Alemán)', resolution: '~7 km' };
const GRID = 0.125;
const TTL_MS = 40 * 60 * 1000;
const CHUNK = 100; // puntos por petición (la URL no debe crecer sin límite)

const STATES = ['despejado', 'intervalos', 'nuboso', 'niebla', 'lluvia', 'tormenta', 'nieve'];

// Código WMO (Open-Meteo: ICON, ECMWF, GFS) → estado común
function fromWmo(code) {
  if (code === null || code === undefined || code === '') return null; // Number(null) sería 0: despejado inventado
  const c = Number(code);
  if (!Number.isInteger(c)) return null;
  if (c === 0) return 'despejado';
  if (c === 1 || c === 2) return 'intervalos';
  if (c === 3) return 'nuboso';
  if (c === 45 || c === 48) return 'niebla';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'lluvia';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'nieve';
  if (c >= 95 && c <= 99) return 'tormenta';
  return null;
}

// Estado del cielo de AEMET (predicción municipal: "11", "12n", "43"…) → estado común y día/noche.
// https://opendata.aemet.es (descripción de estadoCielo)
function fromAemet(code) {
  const m = String(code ?? '').trim().match(/^(\d{2})(n?)$/);
  if (!m) return null;
  const c = Number(m[1]);
  const day = !m[2];
  let state = null;
  if (c === 11) state = 'despejado';
  else if (c === 12 || c === 13 || c === 17) state = 'intervalos'; // poco nuboso, intervalos, nubes altas
  else if (c >= 14 && c <= 16) state = 'nuboso'; // nuboso, muy nuboso, cubierto
  else if ((c >= 23 && c <= 26) || (c >= 43 && c <= 46)) state = 'lluvia';
  else if ((c >= 33 && c <= 36) || (c >= 71 && c <= 74)) state = 'nieve';
  else if ((c >= 51 && c <= 54) || (c >= 61 && c <= 64)) state = 'tormenta';
  else if (c >= 81 && c <= 83) state = 'niebla'; // niebla, bruma, calima: visibilidad reducida
  return state ? { state, day } : null;
}

// Celda de la rejilla de un punto
const cellOf = (lat, lon) => `${(Math.round(lat / GRID) * GRID).toFixed(3)},${(Math.round(lon / GRID) * GRID).toFixed(3)}`;

const get = (params) => axios.get(API, { params, timeout: 30000, headers: { 'User-Agent': UA } }).then(r => r.data);

// Respuesta de Open-Meteo (una o varias ubicaciones) → valores por celda
function parseCurrent(json, cells) {
  const list = Array.isArray(json) ? json : [json];
  const out = new Map();
  list.forEach((loc, i) => {
    const cur = loc?.current;
    const key = cells[i];
    if (!cur || !key) return;
    const state = fromWmo(cur.weather_code);
    const t = Number.isFinite(cur.temperature_2m) ? cur.temperature_2m : null;
    if (!state && t === null) return;
    out.set(key, {
      state,
      day: cur.is_day === 0 ? false : cur.is_day === 1 ? true : null,
      t,
      validAt: Number.isFinite(cur.time) ? new Date(cur.time * 1000) : null
    });
  });
  return out;
}

async function fetchCells(cells, fetchJson = get) {
  const out = new Map();
  for (let i = 0; i < cells.length; i += CHUNK) {
    const part = cells.slice(i, i + CHUNK);
    const json = await fetchJson({
      latitude: part.map(c => c.split(',')[0]).join(','),
      longitude: part.map(c => c.split(',')[1]).join(','),
      current: 'temperature_2m,weather_code,is_day',
      models: MODEL.id,
      timeformat: 'unixtime'
    });
    if (json?.error) throw new Error(`Open-Meteo: ${json.reason}`);
    for (const [k, v] of parseCurrent(json, part)) out.set(k, v);
  }
  return out;
}

// { generatedAt, validAt, model, stale, municipalities: [{ id, state, day, t }] }
function build(byCell, municipios = MUNICIPIOS) {
  const rows = [];
  let validAt = null;
  for (const m of municipios) {
    const v = byCell.get(cellOf(m.lat, m.lon));
    if (!v) continue; // sin dato: ese pueblo no lleva icono
    if (v.validAt && (!validAt || v.validAt > validAt)) validAt = v.validAt;
    rows.push({ id: m.ine, state: v.state, day: v.day, t: v.t === null ? null : Math.round(v.t * 10) / 10 });
  }
  return { generatedAt: new Date(), validAt, model: MODEL, stale: false, municipalities: rows };
}

let cache = null; // { at, data }
let inflight = null;

async function current({ fetchJson = get, now = Date.now() } = {}) {
  if (cache && now - cache.at < TTL_MS) return cache.data;
  if (!inflight) {
    inflight = (async () => {
      const cells = [...new Set(MUNICIPIOS.map(m => cellOf(m.lat, m.lon)))];
      try {
        const data = build(await fetchCells(cells, fetchJson));
        if (!data.municipalities.length) throw new Error('Open-Meteo sin datos');
        cache = { at: Date.now(), data };
        return data;
      } catch (err) {
        if (!cache) throw err;
        // Última buena, marcada como antigua; se reintenta en 5 minutos
        cache = { at: Date.now() - TTL_MS + 5 * 60 * 1000, data: { ...cache.data, stale: true } };
        return cache.data;
      }
    })().finally(() => { inflight = null; });
  }
  return inflight;
}

const _reset = () => { cache = null; inflight = null; };

module.exports = { current, fromWmo, fromAemet, STATES, MODEL, _test: { cellOf, parseCurrent, build, fetchCells, _reset } };
