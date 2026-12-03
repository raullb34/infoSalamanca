// El tiempo ahora en todos los municipios (capa del mapa): normalización, rejilla, caché y sin datos inventados
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const now = require('../../src/services/weather/now');
const MUNICIPIOS = require('../../src/data/municipios-salamanca.json').municipios;
const { fromWmo, fromAemet, STATES, _test: { cellOf, parseCurrent, build, _reset } } = now;

test('códigos WMO (Open-Meteo) → estados comunes; sin código no hay estado', () => {
  assert.equal(fromWmo(0), 'despejado');
  assert.equal(fromWmo(2), 'intervalos');
  assert.equal(fromWmo(3), 'nuboso');
  assert.equal(fromWmo(45), 'niebla');
  assert.equal(fromWmo(53), 'lluvia');
  assert.equal(fromWmo(81), 'lluvia');
  assert.equal(fromWmo(73), 'nieve');
  assert.equal(fromWmo(86), 'nieve');
  assert.equal(fromWmo(95), 'tormenta');
  assert.equal(fromWmo(null), null, 'null no es despejado');
  assert.equal(fromWmo(undefined), null);
  assert.equal(fromWmo(''), null);
  assert.equal(fromWmo(42), null);
});

test('estado del cielo de AEMET → los mismos estados, con la noche', () => {
  assert.deepEqual(fromAemet('11'), { state: 'despejado', day: true });
  assert.deepEqual(fromAemet('11n'), { state: 'despejado', day: false });
  assert.equal(fromAemet('13').state, 'intervalos');
  assert.equal(fromAemet('16').state, 'nuboso');
  assert.equal(fromAemet('25').state, 'lluvia');
  assert.equal(fromAemet('44n').state, 'lluvia');
  assert.equal(fromAemet('36').state, 'nieve');
  assert.equal(fromAemet('52').state, 'tormenta');
  assert.equal(fromAemet('81').state, 'niebla');
  assert.equal(fromAemet(''), null);
  assert.equal(fromAemet('99'), null);
  for (const s of ['despejado', 'intervalos', 'nuboso', 'niebla', 'lluvia', 'tormenta', 'nieve']) assert.ok(STATES.includes(s));
});

test('rejilla: pueblos cercanos comparten celda y la provincia cabe en pocas peticiones', () => {
  assert.equal(cellOf(40.96, -5.66), cellOf(40.97, -5.67));
  assert.notEqual(cellOf(40.96, -5.66), cellOf(40.36, -5.86));
  const cells = new Set(MUNICIPIOS.map(m => cellOf(m.lat, m.lon)));
  assert.ok(cells.size < 150, `${cells.size} celdas`);
});

// Respuesta falsa de Open-Meteo: una ubicación por celda pedida, con lo que decida `value(lat, lon)`
const fakeOpenMeteo = (value) => async (params) => {
  const lats = params.latitude.split(',');
  const lons = params.longitude.split(',');
  assert.equal(params.models, 'icon_eu');
  assert.ok(lats.length <= 100, 'peticiones troceadas');
  return lats.map((lat, i) => ({ latitude: +lat, longitude: +lons[i], current: { time: 1796294700, ...value(+lat, +lons[i]) } }));
};

test('una respuesta con los 362 pueblos; el que no tiene dato se queda sin icono', async () => {
  _reset();
  const bejar = MUNICIPIOS.find(m => m.ine === '37046');
  const data = await now.current({
    fetchJson: fakeOpenMeteo((lat, lon) => (cellOf(lat, lon) === cellOf(bejar.lat, bejar.lon)
      ? { temperature_2m: null, weather_code: null, is_day: 1 }
      : { temperature_2m: 4.26, weather_code: 61, is_day: 0 }))
  });
  assert.equal(data.model.id, 'icon_eu');
  assert.equal(data.stale, false);
  assert.ok(!data.municipalities.some(m => m.id === '37046'), 'Béjar sin dato: sin icono');
  assert.ok(data.municipalities.length > 300);
  const sal = data.municipalities.find(m => m.id === '37274');
  assert.deepEqual(sal, { id: '37274', state: 'lluvia', day: false, t: 4.3 });
  assert.equal(data.validAt.toISOString(), new Date(1796294700 * 1000).toISOString());
});

test('caché: no se vuelve a pedir; si la fuente falla se sirve la última buena marcada como antigua', async () => {
  _reset();
  let calls = 0;
  const ok = fakeOpenMeteo(() => ({ temperature_2m: 10, weather_code: 0, is_day: 1 }));
  const counting = async (p) => { calls++; return ok(p); };
  await now.current({ fetchJson: counting });
  const n = calls;
  await now.current({ fetchJson: counting });
  assert.equal(calls, n, 'segunda vez, de la caché');
  const failing = async () => { throw new Error('caído'); };
  const stale = await now.current({ fetchJson: failing, now: Date.now() + 60 * 60e3 });
  assert.equal(stale.stale, true);
  assert.ok(stale.municipalities.length > 300);
  _reset();
  await assert.rejects(now.current({ fetchJson: failing }), /caído/, 'sin respuesta buena previa: error, no datos inventados');
});

test('parseCurrent ignora ubicaciones sin nada', () => {
  const r = parseCurrent([{ current: { temperature_2m: null, weather_code: null } }, { current: { temperature_2m: 3, weather_code: 3, is_day: 1 } }], ['a', 'b']);
  assert.equal(r.has('a'), false);
  assert.equal(r.get('b').state, 'nuboso');
  assert.equal(build(new Map(), MUNICIPIOS).municipalities.length, 0);
});

test('GET /api/v1/weather/now: sin Mongo, modelo y nota; 503 si no hay predicción', async () => {
  _reset();
  const original = now.current;
  const app = express();
  app.use('/api/v1/weather', require('../../src/routes/weather'));
  const server = app.listen(0);
  server.unref();
  const url = `http://127.0.0.1:${server.address().port}/api/v1/weather/now`;
  try {
    now.current = async () => build(new Map(MUNICIPIOS.map(m => [cellOf(m.lat, m.lon), { state: 'nieve', day: true, t: -1, validAt: new Date() }])));
    const r = await fetch(url);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('cache-control'), /max-age=300/);
    const body = await r.json();
    assert.equal(body.municipalities.length, 362);
    assert.ok(body.municipalities.every(m => !m.obs), 'sin base de datos no hay medidas');
    assert.ok(body.attribution.some(a => a.source === 'openmeteo'));
    now.current = async () => { throw new Error('caído'); };
    assert.equal((await fetch(url)).status, 503);
  } finally {
    now.current = original;
    server.close();
  }
});
