// El tiempo en el relieve 3D: nubes, lluvia, tormenta, nieve, niebla y cielo estrellado sobre cada pueblo,
// con los mismos datos que los iconos del 2D (GET /api/v1/weather/now, estados comunes).
//
// Rendimiento: UN sistema de partículas por tipo de efecto para todos los pueblos a la vez; el movimiento lo
// calcula la GPU en el shader a partir del tiempo (nada se recalcula en JavaScript en cada fotograma). Con
// «reducir movimiento» el tiempo se queda quieto (se ven las nubes y la lluvia, sin animación).
//
// API: setData(data), setEnabled(on), setSelected(ine), setTheme(dark), setViewport(heightPx, fovDeg),
//      update(now) → true mientras haga falta seguir pintando, dispose()

// Partículas por pueblo (con la capa encendida); el seleccionado lleva más. En el móvil, la mitad.
const PER_TOWN = {
  despejado: { stars: 6 },
  intervalos: { clouds: 3 },
  nuboso: { clouds: 7 },
  niebla: { fog: 9 },
  lluvia: { clouds: 6, rain: 34 },
  tormenta: { clouds: 8, rain: 52, storm: 1 },
  nieve: { clouds: 6, snow: 30 }
}
const SELECTED_BOOST = 2.2
const CLOUD_Y = 26 // altura de las nubes sobre la cara de arriba del pueblo
const FADE_MS = 900

// Pseudoaleatorio estable por pueblo (el mismo reparto cada vez)
function rng(seed) {
  let s = seed >>> 0 || 1
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

const COMMON_VS = `
  uniform float uTime; uniform float uScale; uniform float uFade;
`

export function createWeatherFx({ THREE, scene, byId, topOf, radiusOf, mobile = false, reduceMotion = () => false }) {
  const group = new THREE.Group()
  group.name = 'weather-fx'
  group.renderOrder = 10
  scene.add(group)

  const uniforms = {
    uTime: { value: 0 },
    uScale: { value: 400 },
    uFade: { value: 0 },
    uDark: { value: 0 }
  }
  let data = null
  let enabled = false
  let selected = null
  let fade = 0 // 0..1
  let fadeTarget = 0
  let lastNow = 0
  const t0 = performance.now()

  // ---------- Materiales (GPU) ----------
  const soft = `float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d);`
  const cloudMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `${COMMON_VS}
      attribute float aSize; attribute float aSeed; attribute float aShade; attribute float aStorm;
      varying float vShade; varying float vFlash; varying float vSeed;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.07 + aSeed * 6.283) * 3.0;
        p.z += cos(uTime * 0.05 + aSeed * 4.0) * 2.0;
        p.y += sin(uTime * 0.11 + aSeed * 9.0) * 0.8;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / -mv.z;
        vShade = aShade; vSeed = aSeed;
        // Relámpago: de vez en cuando, toda la nube del pueblo se ilumina un instante
        float bucket = floor(uTime * 7.0);
        float town = floor(aStorm);
        vFlash = aStorm > 0.0 ? step(0.988, hash(bucket * 1.7 + town)) * (0.6 + 0.4 * hash(bucket + town * 3.1)) : 0.0;
      }`,
    fragmentShader: `
      uniform float uFade; uniform float uDark;
      varying float vShade; varying float vFlash; varying float vSeed;
      void main() {
        ${soft}
        a = pow(a, 1.6);
        vec3 light = mix(vec3(0.97, 0.98, 1.0), vec3(0.78, 0.81, 0.86), uDark);
        vec3 dark = mix(vec3(0.56, 0.60, 0.66), vec3(0.38, 0.41, 0.47), uDark);
        vec3 col = mix(light, dark, vShade) * (0.93 + 0.07 * fract(vSeed * 13.0));
        // Volumen: la base de cada nube más oscura que la parte de arriba (se lee sobre el relieve claro)
        col *= mix(1.04, 0.74, smoothstep(0.3, 0.8, gl_PointCoord.y));
        col = mix(col, vec3(1.0, 0.98, 0.88), vFlash);
        gl_FragColor = vec4(col, a * (0.7 + 0.3 * vFlash) * uFade);
        if (gl_FragColor.a < 0.01) discard;
      }`
  })
  const rainMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `${COMMON_VS}
      attribute float aPhase; attribute float aFall; attribute float aSpeed; attribute float aEnd;
      varying float vAlpha;
      void main() {
        float f = mod(uTime * aSpeed + aPhase * aFall, aFall);
        vec3 p = position;
        p.y -= f + aEnd * 4.5;
        p.x += f * 0.10 + aEnd * 0.45; // un poco inclinada, como con viento
        float k = f / aFall;
        vAlpha = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.82, 1.0, k));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uFade; uniform float uDark;
      varying float vAlpha;
      void main() {
        vec3 col = mix(vec3(0.27, 0.52, 0.86), vec3(0.55, 0.74, 0.98), uDark);
        gl_FragColor = vec4(col, 0.75 * vAlpha * uFade);
      }`
  })
  const snowMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `${COMMON_VS}
      attribute float aPhase; attribute float aFall; attribute float aSpeed; attribute float aSeed;
      varying float vAlpha;
      void main() {
        float f = mod(uTime * aSpeed + aPhase * aFall, aFall);
        vec3 p = position;
        p.y -= f;
        p.x += sin(uTime * 0.9 + aSeed * 6.283) * 1.4;
        p.z += cos(uTime * 0.7 + aSeed * 3.0) * 1.0;
        float k = f / aFall;
        vAlpha = smoothstep(0.0, 0.15, k) * (1.0 - smoothstep(0.85, 1.0, k));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = 1.6 * uScale / -mv.z;
      }`,
    fragmentShader: `
      uniform float uFade; varying float vAlpha;
      void main() {
        ${soft}
        gl_FragColor = vec4(1.0, 1.0, 1.0, a * vAlpha * uFade);
        if (gl_FragColor.a < 0.01) discard;
      }`
  })
  const fogMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `${COMMON_VS}
      attribute float aSize; attribute float aSeed;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.12 + aSeed * 6.283) * 4.0;
        p.z += cos(uTime * 0.09 + aSeed * 5.0) * 2.5;
        vAlpha = 0.6 + 0.4 * sin(uTime * 0.35 + aSeed * 12.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / -mv.z;
      }`,
    fragmentShader: `
      uniform float uFade; uniform float uDark; varying float vAlpha;
      void main() {
        ${soft}
        vec3 col = mix(vec3(0.93, 0.94, 0.95), vec3(0.70, 0.73, 0.77), uDark);
        gl_FragColor = vec4(col, pow(a, 2.0) * 0.42 * vAlpha * uFade);
        if (gl_FragColor.a < 0.01) discard;
      }`
  })
  const starMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `${COMMON_VS}
      attribute float aSeed; varying float vAlpha;
      void main() {
        vAlpha = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (1.2 + aSeed) + aSeed * 40.0));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(2.0, 2.2 * uScale / -mv.z);
      }`,
    fragmentShader: `
      uniform float uFade; uniform float uDark; varying float vAlpha;
      void main() {
        ${soft}
        vec3 col = mix(vec3(0.95, 0.80, 0.35), vec3(1.0, 0.95, 0.75), uDark);
        gl_FragColor = vec4(col, a * vAlpha * uFade);
        if (gl_FragColor.a < 0.01) discard;
      }`
  })

  // ---------- Geometrías: se rehacen al cambiar los datos, la capa o el pueblo seleccionado ----------
  let objects = []
  const clear = () => {
    for (const o of objects) { group.remove(o); o.geometry.dispose() }
    objects = []
  }
  const attr = (geo, name, arr, size = 1) => geo.setAttribute(name, new THREE.Float32BufferAttribute(arr, size))

  function rebuild() {
    clear()
    if (!data) return
    const rows = enabled ? data.municipalities : (selected && data.byId.get(selected) ? [data.byId.get(selected)] : [])
    const B = { clouds: { pos: [], size: [], seed: [], shade: [], storm: [] }, rain: { pos: [], phase: [], fall: [], speed: [], end: [] }, snow: { pos: [], phase: [], fall: [], speed: [], seed: [] }, fog: { pos: [], size: [], seed: [] }, stars: { pos: [], seed: [] } }
    const factor = mobile ? 0.5 : 1
    for (const row of rows) {
      const m = byId[row.id]
      if (!m) continue
      let spec = PER_TOWN[row.state]
      if (!spec) continue
      if (row.state === 'despejado' && row.day !== false) continue // cielo despejado de día: nada encima
      const sel = row.id === selected
      const k = factor * (sel ? SELECTED_BOOST : 1)
      const n = (v) => Math.max(v ? 1 : 0, Math.round((v || 0) * k))
      const r = rng(Number(row.id) * 7919)
      const top = topOf(m)
      const rad = Math.max(10, Math.min(30, radiusOf(m))) * (sel ? 1.1 : 1)
      const around = (spread = 1) => {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad * spread
        return [m.cx + Math.cos(a) * d, m.cz + Math.sin(a) * d]
      }
      const townNum = Number(row.id.slice(2)) + 1
      // Nubes: más oscuras con lluvia, nieve y tormenta
      const shade = row.state === 'tormenta' ? 1 : row.state === 'lluvia' ? 0.7 : row.state === 'nieve' ? 0.45 : row.state === 'nuboso' ? 0.25 : 0
      for (let i = 0; i < n(spec.clouds); i++) {
        const [x, z] = around(0.75)
        B.clouds.pos.push(x, top + CLOUD_Y + r() * 8, z)
        B.clouds.size.push((row.state === 'intervalos' ? 14 : 18) + r() * 12)
        B.clouds.seed.push(r())
        B.clouds.shade.push(Math.min(1, shade + (r() - 0.5) * 0.2))
        B.clouds.storm.push(spec.storm ? townNum : 0)
      }
      for (let i = 0; i < n(spec.rain); i++) {
        const [x, z] = around(0.85)
        const fall = CLOUD_Y - 4 + r() * 4
        const phase = r(), speed = (row.state === 'tormenta' ? 46 : 36) + r() * 10
        for (const end of [0, 1]) {
          B.rain.pos.push(x, top + CLOUD_Y - 2, z)
          B.rain.phase.push(phase); B.rain.fall.push(fall); B.rain.speed.push(speed); B.rain.end.push(end)
        }
      }
      for (let i = 0; i < n(spec.snow); i++) {
        const [x, z] = around(0.9)
        B.snow.pos.push(x, top + CLOUD_Y - 2, z)
        B.snow.phase.push(r()); B.snow.fall.push(CLOUD_Y - 3 + r() * 3); B.snow.speed.push(5 + r() * 3); B.snow.seed.push(r())
      }
      for (let i = 0; i < n(spec.fog); i++) {
        const [x, z] = around(0.9)
        B.fog.pos.push(x, top + 2 + r() * 7, z)
        B.fog.size.push(20 + r() * 16)
        B.fog.seed.push(r())
      }
      for (let i = 0; i < n(spec.stars); i++) {
        const [x, z] = around(1.1)
        B.stars.pos.push(x, top + 55 + r() * 30, z)
        B.stars.seed.push(r())
      }
    }
    const add = (obj) => { obj.frustumCulled = false; obj.renderOrder = 10; group.add(obj); objects.push(obj) }
    // Orden de pintado: niebla, lluvia y nieve debajo; nubes y estrellas encima
    if (B.fog.pos.length) {
      const g = new THREE.BufferGeometry()
      attr(g, 'position', B.fog.pos, 3); attr(g, 'aSize', B.fog.size); attr(g, 'aSeed', B.fog.seed)
      add(new THREE.Points(g, fogMat))
    }
    if (B.rain.pos.length) {
      const g = new THREE.BufferGeometry()
      attr(g, 'position', B.rain.pos, 3); attr(g, 'aPhase', B.rain.phase); attr(g, 'aFall', B.rain.fall); attr(g, 'aSpeed', B.rain.speed); attr(g, 'aEnd', B.rain.end)
      add(new THREE.LineSegments(g, rainMat))
    }
    if (B.snow.pos.length) {
      const g = new THREE.BufferGeometry()
      attr(g, 'position', B.snow.pos, 3); attr(g, 'aPhase', B.snow.phase); attr(g, 'aFall', B.snow.fall); attr(g, 'aSpeed', B.snow.speed); attr(g, 'aSeed', B.snow.seed)
      add(new THREE.Points(g, snowMat))
    }
    if (B.clouds.pos.length) {
      const g = new THREE.BufferGeometry()
      attr(g, 'position', B.clouds.pos, 3); attr(g, 'aSize', B.clouds.size); attr(g, 'aSeed', B.clouds.seed); attr(g, 'aShade', B.clouds.shade); attr(g, 'aStorm', B.clouds.storm)
      add(new THREE.Points(g, cloudMat))
    }
    if (B.stars.pos.length) {
      const g = new THREE.BufferGeometry()
      attr(g, 'position', B.stars.pos, 3); attr(g, 'aSeed', B.stars.seed)
      add(new THREE.Points(g, starMat))
    }
  }

  const visibleWanted = () => Boolean(data && (enabled || selected))
  const retarget = () => {
    fadeTarget = visibleWanted() ? 1 : 0
    if (fadeTarget && !objects.length) rebuild()
  }

  return {
    setData(d) { data = d; if (visibleWanted()) rebuild(); retarget() },
    setEnabled(on) {
      if (enabled === on) return
      enabled = on
      if (on || selected) rebuild()
      retarget()
    },
    setSelected(ine) {
      if (selected === (ine || null)) return
      selected = ine || null
      if (enabled || selected) rebuild()
      retarget()
    },
    setTheme(dark) { uniforms.uDark.value = dark ? 1 : 0 },
    // Tamaño de los puntos en unidades del mundo: altura del lienzo y campo de visión de la cámara
    setViewport(heightPx, fovDeg) { uniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360)) },
    // Devuelve true si hay que seguir pintando (animación en marcha o fundido)
    update(now) {
      const dt = lastNow ? Math.min(100, now - lastNow) : 16
      lastNow = now
      const still = reduceMotion()
      if (fade !== fadeTarget) {
        fade = still ? fadeTarget : fadeTarget > fade ? Math.min(1, fade + dt / FADE_MS) : Math.max(0, fade - dt / FADE_MS)
        if (fade === 0 && fadeTarget === 0) clear()
      }
      uniforms.uFade.value = fade
      if (!still) uniforms.uTime.value = (now - t0) / 1000
      group.visible = fade > 0 && objects.length > 0
      return group.visible && (!still || fade !== fadeTarget)
    },
    dispose() {
      clear()
      scene.remove(group)
      for (const m of [cloudMat, rainMat, snowMat, fogMat, starMat]) m.dispose()
    }
  }
}
