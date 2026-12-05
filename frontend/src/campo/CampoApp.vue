<template>
  <div class="cp">
    <header class="cp-head">
      <button v-if="vista === 'tierra'" type="button" class="cp-back" @click="volver">‹ Volver</button>
      <h1 v-else class="cp-title"><img src="/icons/campo-192.png" alt="" width="28" height="28"> Mi campo</h1>
      <span v-if="red.sinConexion" class="cp-offline" role="status" title="Se ve lo último guardado en el teléfono">Sin conexión</span>
      <label v-if="sesion.usuario && explotacionId && vista !== 'cuenta'" class="cp-camp">
        <span class="vh">Campaña</span>
        <select :value="campaña" @change="cambiarCampaña(Number($event.target.value))">
          <option v-for="c in [...campañasVisibles].reverse()" :key="c" :value="c">{{ camp(c) }}{{ c === campañaPac ? '' : ' (hubo)' }}</option>
        </select>
      </label>
    </header>

    <main class="cp-main">
      <p v-if="error" class="cp-error" role="alert">{{ error }} <button type="button" class="cp-link" @click="error = ''">Cerrar</button></p>

      <!-- Entrar -->
      <section v-if="sesion.comprobada && !sesion.usuario" class="cp-card">
        <p class="cp-lead">Tus tierras, lo que va en cada una en la PAC y si cumples la rotación y las mejorantes. Entra con tu cuenta de infoSalamanca: la misma en todos tus teléfonos.</p>
        <CuentaEntrar @entrado="alEntrar" />
      </section>

      <p v-else-if="!sesion.comprobada || cargando" class="cp-muted">Cargando…</p>

      <!-- Sin explotación todavía -->
      <section v-else-if="!explotacionId" class="cp-card">
        <h2>Empieza por tu explotación</h2>
        <p>Es donde se guardan tus tierras y tus planes. Solo la ves tú (y quien tú añadas).</p>
        <label class="cp-field">Nombre<input v-model="nuevaExplotacion" type="text" maxlength="120"></label>
        <button type="button" class="cp-btn" :disabled="ocupado" @click="crearExplotacion">Crear mi explotación</button>
      </section>

      <template v-else>
        <!-- ───────── Mis tierras ───────── -->
        <template v-if="vista === 'tierras'">
          <button v-if="resumen" type="button" class="cp-estado" :class="resumen.clase" @click="vista = 'campana'">
            <span class="cp-estado-ico" aria-hidden="true">{{ resumen.ico }}</span>
            <span><strong>{{ resumen.titulo }}</strong><br>{{ resumen.texto }}</span>
            <span aria-hidden="true">›</span>
          </button>

          <CampoInstalar />
          <section v-for="c in pendientesCompartidas" :key="c.origen" class="cp-card cp-compartida">
            <p>👤 <strong>{{ c.de }}</strong> dice que <strong>{{ haTxt(c.superficie) }}</strong> de la parcela {{ c.ref.pol }}/{{ c.ref.par }} ({{ c.municipio }}) son tuyas en la campaña {{ camp(c.campaña) }}.</p>
            <button type="button" class="cp-btn" :disabled="ocupado" @click="añadirCompartida(c)">Añadirla a mis tierras</button>
          </section>
          <section v-if="!recintos.length" class="cp-card">
            <p>Todavía no tienes tierras guardadas. Búscalas en el mapa y toca «Es mía».</p>
            <button type="button" class="cp-btn ancho" @click="verEnMapa(null, true)">🔍 Buscar mi tierra en el mapa</button>
          </section>
          <!-- Totales de la campaña -->
          <div v-if="recintos.length" class="cp-totales">
            <span v-for="g in gruposTierras" :key="g.clave" :class="g.clave">{{ g.titulo }} <strong>{{ haTxt(g.superficie) }}</strong></span>
            <span class="total">Total mío <strong>{{ haTxt(gruposTierras.filter(g => g.clave !== 'ajena').reduce((t, g) => t + g.superficie, 0)) }}</strong></span>
          </div>
          <section v-for="g in gruposTierras" :key="g.clave" class="cp-grupo">
            <h2 class="cp-grupo-tit" :class="g.clave"><span>{{ g.icono }} {{ g.titulo }}</span><span>{{ haTxt(g.superficie) }}</span></h2>
            <ul class="cp-list">
              <li v-for="it in g.items" :key="`${g.clave}-${it.r._id}`">
                <button type="button" class="cp-tierra" @click="abrirTierra(it.r._id)">
                  <span class="cp-tierra-top">
                    <strong>{{ nombreTierra(it.r) }}</strong>
                    <span class="cp-ha">{{ haTxt(it.superficie) }}<small v-if="it.parcial"> de {{ haNum(it.r.superficieOficial.valor) }}</small></span>
                  </span>
                  <span v-if="it.lineas.length" class="cp-chips">
                    <span v-for="l in it.lineas" :key="l.id" class="cp-chip" :class="estadoLinea(l)">
                      <i class="cp-sw" :style="{ background: l.titular ? COLOR_AJENA : colorCultivo(l.cultivo) }" aria-hidden="true"></i><template v-if="l.titular">De {{ l.titular.nombre || 'otra persona' }}<template v-if="l.cultivo"> ({{ nombreCultivo(l.cultivo).toLowerCase() }})</template></template><template v-else>{{ nombreCultivo(l.cultivo) || 'Sin decidir' }}</template><template v-if="it.lineas.length > 1 || it.parcial"> · {{ haTxt(l.superficie) }}</template><template v-if="l.seguro?.decision === 'si'"> · 🛡️</template>
                    </span>
                  </span>
                  <span v-else class="cp-chip vacio">Sin decidir</span>
                  <span v-if="anteriorDe(it.r._id).length" class="cp-antes">Antes: {{ anteriorDe(it.r._id).map(l => nombreCultivo(l.cultivo)).join(' + ') }}</span>
                </button>
              </li>
            </ul>
          </section>
          <button v-if="recintos.length" type="button" class="cp-btn sec ancho" @click="verEnMapa(null, true)">＋ Añadir otra tierra</button>
        </template>

        <!-- ───────── Mapa ───────── -->
        <template v-else-if="vista === 'mapa'">
          <CampoMapa :tierras="tierrasMapa" :campaña="campaña" :foco="focoMapa" :buscar-al-abrir="buscarEnMapa" :ocupado="ocupado" @abrir="abrirTierra" @guardar="(f, alias) => guardarRecinto(f, alias)">
            <template #arriba>
              <button v-if="resumen && recintos.length" type="button" class="cp-estado mini" :class="resumen.clase" @click="vista = 'campana'">
                <span class="cp-estado-ico" aria-hidden="true">{{ resumen.ico }}</span><span><strong>{{ resumen.titulo }}</strong></span><span aria-hidden="true">›</span>
              </button>
              <CampoInstalar />
            </template>
          </CampoMapa>
        </template>

        <!-- ───────── Una tierra ───────── -->
        <template v-else-if="vista === 'tierra' && tierra">
          <section class="cp-card">
            <CampoMapa v-if="tierra.geometria" :key="tierra._id" mini :tierras="tierrasMapa" :foco="tierra._id" />
            <button v-if="tierra.geometria" type="button" class="cp-link" @click="verEnMapa(tierra._id)">🗺️ Ver en el mapa, con las de alrededor</button>
            <div class="cp-tierra-head">
              <div>
                <label class="cp-field cp-alias">Nombre
                  <input v-model="aliasEdit" type="text" maxlength="80" :placeholder="`Parcela ${tierra.ref.par}`" @change="guardarAlias">
                </label>
                <p class="cp-sub">{{ tierra.municipio }} · Pol. {{ tierra.ref.pol }} · Parc. {{ tierra.ref.par }} · Rec. {{ tierra.ref.rec }}<br>
                  {{ haTxt(tierra.superficieOficial.valor) }} · {{ USOS[tierra.uso?.codigo] || tierra.uso?.codigo }} · {{ tierra.regadio?.coeficiente > 0 ? `coeficiente de regadío ${tierra.regadio.coeficiente} %` : 'sin coeficiente de regadío' }} (SIGPAC {{ tierra.campaña }})</p>
              </div>
            </div>
            <p v-if="anteriorDe(tierra._id).length" class="cp-antes-box">
              <strong>En {{ camp(campaña - 1) }}:</strong> {{ anteriorDe(tierra._id).map(l => `${nombreCultivo(l.cultivo)} (${haTxt(l.superficie)})`).join(', ') }}
            </p>
            <p v-else-if="campaña === campañaPac" class="cp-antes-box falta">
              No sé qué hubo en {{ camp(campaña - 1) }}. Apúntalo en <button type="button" class="cp-link" @click="cambiarCampaña(campaña - 1)">la campaña {{ camp(campaña - 1) }}</button>: sin eso no se puede comprobar la rotación.
            </p>
          </section>

          <h2 class="cp-h2">{{ campaña === campañaPac ? `Qué va en ${camp(campaña)}` : `Qué hubo en ${camp(campaña)}` }}</h2>
          <p v-if="campaña === campañaPac && propuestaDe(tierra._id) && !propuestaDe(tierra._id).decidida" class="cp-propuesta" :class="propuestaDe(tierra._id).propuesta">
            🧭 <strong>{{ PROPUESTAS[propuestaDe(tierra._id).propuesta] }}.</strong> {{ propuestaDe(tierra._id).texto }}
          </p>
          <p v-if="repetible" class="cp-antes-box">
            En {{ camp(campaña - 1) }} estaba dividida en {{ anteriorDe(tierra._id).length }} partes.
            <button type="button" class="cp-link" @click="repetirDivision">Dividirla igual este año</button>
          </p>
          <article v-for="(d, i) in borradoresDe(tierra._id)" :key="d.id" class="cp-card cp-linea" :class="{ sucio: d.sucio }">
            <p v-if="borradoresDe(tierra._id).length > 1 || d.geometria || d.titular" class="cp-parte-tit">
              <i :style="{ background: d.titular ? COLOR_AJENA : colorCultivo(d.cultivo) }"></i>Parte {{ i + 1 }}<small v-if="d.titular"> · de {{ d.titular.nombre || 'otra persona' }}</small><small v-if="d.geometria"> · dibujada en el mapa</small>
            </p>
            <fieldset class="cp-seg">
              <legend>¿De quién es esta parte?</legend>
              <button type="button" :aria-pressed="!d.titular" @click="d.titular = null; d.sucio = true">Mía</button>
              <button type="button" :aria-pressed="Boolean(d.titular)" @click="d.titular ||= { tipo: 'otro', nombre: '', codigo: '' }; d.sucio = true">👤 De otra persona</button>
            </fieldset>
            <template v-if="d.titular">
              <div class="cp-row">
                <label class="cp-field">Nombre<input v-model="d.titular.nombre" type="text" maxlength="80" placeholder="p. ej. Tío Paco" @input="d.sucio = true"></label>
                <label class="cp-field">Su código de persona<input v-model="d.titular.codigo" type="text" maxlength="8" autocapitalize="characters" placeholder="si usa la app" @input="d.sucio = true"></label>
              </div>
              <p class="cp-muted">No cuenta en tu PAC ni en tus hectáreas. Si pones su código (lo ve en su app, en «Cuenta»), a esa persona le saldrá esta parte para añadirla a sus tierras.</p>
            </template>
            <label class="cp-field">Cultivo
              <select v-model="d.cultivo" @change="d.sucio = true">
                <option :value="null">Sin decidir</option>
                <optgroup v-for="g in gruposCultivo" :key="g.nombre" :label="g.nombre">
                  <option v-for="c in g.cultivos" :key="c.id" :value="c.id">{{ c.nombre }}{{ c.sinonimos.length && c.id === 'veza' ? ' (arritas)' : '' }}</option>
                </optgroup>
              </select>
            </label>
            <div class="cp-row">
              <label class="cp-field">Hectáreas<input v-model="d.superficieHa" inputmode="decimal" @input="cambiarHa(d)"></label>
              <button v-if="d.superficieHa !== haNum(libreEn(tierra, d.id))" type="button" class="cp-link" @click="d.superficieHa = haNum(libreEn(tierra, d.id)); d.sucio = true">Toda la que queda ({{ haTxt(libreEn(tierra, d.id)) }})</button>
            </div>

            <template v-if="!d.titular">
            <fieldset class="cp-seg">
              <legend>Riego</legend>
              <button type="button" :aria-pressed="d.regimen === 'secano'" @click="d.regimen = 'secano'; d.sucio = true">Secano</button>
              <button type="button" :aria-pressed="d.regimen === 'regadio'" @click="d.regimen = 'regadio'; d.sucio = true">💧 Regadío</button>
            </fieldset>
            <p v-if="d.sucio && d.regimen === 'regadio' && !(tierra.regadio?.coeficiente > 0)" class="cp-aviso">En el SIGPAC esta tierra no tiene coeficiente de regadío: solo se puede declarar en regadío si se regó en alguna de las tres campañas anteriores y tienes concesión de agua o instalación de riego.</p>
            <label v-if="d.regimen === 'regadio'" class="cp-check"><input v-model="d.concesionAgua" type="checkbox" @change="d.sucio = true"> Tengo concesión de agua o instalación de riego</label>

            <fieldset class="cp-seg">
              <legend>Seguro</legend>
              <button v-for="s in SEGUROS" :key="s.v" type="button" :aria-pressed="d.seguro.decision === s.v" @click="d.seguro.decision = s.v; d.sucio = true">{{ s.t }}</button>
            </fieldset>
            <template v-if="d.seguro.decision === 'si' || d.seguro.decision === 'pensando'">
              <div class="cp-row">
                <label class="cp-field">Línea o módulo<input v-model="d.seguro.linea" type="text" maxlength="120" placeholder="p. ej. herbáceos, módulo 2" @input="d.sucio = true"></label>
                <label class="cp-field">Fecha límite<input v-model="d.seguro.fechaLimite" type="date" @change="d.sucio = true"></label>
              </div>
            </template>

            <template v-if="campaña === campañaPac">
              <label class="cp-check"><input v-model="d.acogida" type="checkbox" @change="d.sucio = true"> Va al ecorrégimen ({{ practicaDe(d) }})</label>
              <label v-if="practicaTipo(d) === 'siembra_directa'" class="cp-check"><input v-model="d.siembraDirecta" type="checkbox" @change="d.sucio = true"> Aquí hago siembra directa</label>
              <label v-if="plan?.ecorregimenes?.biodiversidad" class="cp-field">Espacio de biodiversidad
                <select v-model="d.espacio" @change="d.sucio = true">
                  <option :value="null">No</option><option value="barbecho">Barbecho con cubierta</option><option value="margen">Margen o franja</option><option value="no_cosechado">Zona de no cosechado</option><option value="lindes">Lindes, setos…</option>
                </select>
              </label>
            </template>

            <details class="cp-insumos" :open="d.insumos.length > 0 && d.sucio">
              <summary>🧪 Herbicida y abono<small v-if="d.insumos.length"> · {{ d.insumos.length }} producto{{ d.insumos.length > 1 ? 's' : '' }}</small></summary>
              <p class="cp-muted">Lo que piensas echar en esta parte, por hectárea. Te sumo cuánto hace falta en «Campaña».</p>
              <div v-for="(x, j) in d.insumos" :key="x.id" class="cp-insumo">
                <div class="cp-row">
                  <label class="cp-field">Qué
                    <select v-model="x.tipo" @change="d.sucio = true"><option value="herbicida">Herbicida</option><option value="abono">Abono</option><option value="otro">Otro</option></select>
                  </label>
                  <label class="cp-field ancho">Producto<input v-model="x.producto" type="text" maxlength="80" :placeholder="x.tipo === 'abono' ? 'p. ej. 8-15-15, urea…' : 'nombre del producto'" @input="d.sucio = true"></label>
                </div>
                <div class="cp-row">
                  <label class="cp-field">Dosis<input v-model="x.dosis" inputmode="decimal" placeholder="p. ej. 300" @input="d.sucio = true"></label>
                  <label class="cp-field">Por hectárea
                    <select v-model="x.unidad" @change="d.sucio = true"><option v-for="u in UNIDADES" :key="u" :value="u">{{ u }}</option></select>
                  </label>
                  <button type="button" class="cp-link peligro" :aria-label="`Quitar ${x.producto || 'producto'}`" @click="d.insumos.splice(j, 1); d.sucio = true">Quitar</button>
                </div>
                <p v-if="totalInsumo(x, d)" class="cp-muted">En {{ d.superficieHa }} ha: <strong>{{ totalInsumo(x, d) }}</strong></p>
              </div>
              <div class="cp-row">
                <button type="button" class="cp-btn sec" @click="añadirInsumo(d, 'herbicida')">＋ Herbicida</button>
                <button type="button" class="cp-btn sec" @click="añadirInsumo(d, 'abono')">＋ Abono</button>
              </div>
            </details>
            </template>

            <ul v-if="consejosDe(d).length && !d.titular" class="cp-consejos">
              <li v-for="(c, i) in consejosDe(d)" :key="i" :class="{ aviso: /Tercer año|coeficiente|no cuenta|Sin concesión|no llega a rotar/.test(c), falta: /^Falta/.test(c), bien: /^Repite, pero no pasa nada/.test(c) }">{{ c }}</li>
            </ul>

            <div v-if="d.conflicto" class="cp-conflicto" role="alert">
              <p><strong>Se ha cambiado desde otro dispositivo.</strong> Ahora pone: {{ nombreCultivo(d.conflicto.cultivo) || 'sin decidir' }}, {{ haTxt(d.conflicto.superficie) }}, {{ d.conflicto.regimen }}.</p>
              <button type="button" class="cp-btn sec" @click="usarActual(d)">Quedarme con lo de ahora</button>
              <button type="button" class="cp-btn" @click="guardarLinea(d, d.conflicto.version)">Guardar lo mío</button>
            </div>
            <div class="cp-acciones">
              <button type="button" class="cp-btn" :disabled="ocupado || !d.sucio" @click="guardarLinea(d)">{{ d.sucio ? 'Guardar' : 'Guardado ✔' }}</button>
              <button v-if="d.version" type="button" class="cp-link peligro" @click="borrarLinea(d)">Quitar</button>
              <button v-else type="button" class="cp-link" @click="descartar(d)">Descartar</button>
            </div>
          </article>
          <p v-if="borradoresDe(tierra._id).some(d => d.geoQuitada)" class="cp-muted">Al cambiar a mano las hectáreas de una parte dibujada se quita su dibujo (cuentan las hectáreas que pongas).</p>
          <button v-if="borradoresDe(tierra._id).filter(d => d.sucio).length > 1" type="button" class="cp-btn ancho" :disabled="ocupado" @click="guardarTodo(tierra)">Guardar todas las partes</button>
          <div class="cp-partir">
            <button v-if="libreEn(tierra) > 100" type="button" class="cp-btn sec" @click="nuevaLinea(tierra)">＋ {{ borradoresDe(tierra._id).length ? 'Otro cultivo, poniendo hectáreas' : 'Apuntar el cultivo' }} ({{ haTxt(libreEn(tierra)) }} libres)</button>
            <button v-if="tierra.geometria" type="button" class="cp-btn sec" @click="dividiendo = true">✂️ Dividir en el mapa (hasta 4 partes)</button>
          </div>

          <CampoContadores :explotacion-id="explotacionId" :recinto-id="tierra._id" :recintos="recintos" :contadores="contadores" :nombre-de="nombreTierra" :ocupado="ocupado" :run="run" @actualizar="contadores = $event" />
          <CampoDividir v-if="dividiendo" :geometria="tierra.geometria" :nombre="nombreTierra(tierra)" @cancelar="dividiendo = false" @hecho="aplicarDivision" />
        </template>

        <!-- ───────── Cómo va la campaña ───────── -->
        <template v-else-if="vista === 'campana'">
          <section v-if="campaña !== campañaPac" class="cp-card">
            <p>En {{ camp(campaña) }} solo se apunta lo que hubo (sirve para comprobar la rotación de {{ camp(campaña + 1) }}).</p>
            <button type="button" class="cp-btn" @click="cambiarCampaña(campañaPac)">Ver la campaña {{ camp(campañaPac) }}</button>
          </section>
          <template v-else-if="ev">
            <section v-if="ev.reglas.resumen" class="cp-card">
              <h2>📋 Las normas de {{ camp(campaña) }}</h2>
              <p class="cp-muted">Van sobre el total de la tierra de cada tipo (secano, regadío) que metes en el ecorrégimen, no tierra a tierra. Cambian casi cada año.</p>
              <ul class="cp-consejos"><li v-for="(r, i) in ev.reglas.resumen" :key="i">{{ r }}</li></ul>
              <p v-if="ev.reglas.aviso" class="cp-aviso">{{ ev.reglas.aviso }}</p>
            </section>

            <section v-if="propuesta" class="cp-card">
              <h2>🧭 Qué sembrar para cumplir</h2>
              <p class="cp-muted">Una propuesta a partir de lo que hubo en {{ camp(campaña - 1) }} y {{ camp(campaña - 2) }} y de lo que ya has decidido. Tú eliges el cultivo; esto solo te dice qué tierras te convienen para qué.</p>
              <div v-for="(t, k) in propuesta.tipos" :key="k" class="cp-prop-tipo">
                <h3>{{ t.nombre }} · {{ haTxt(t.superficie) }}</h3>
                <p class="cp-sub">Hace falta que roten <strong>{{ haTxt(t.necesita.rotar) }}</strong><template v-if="t.necesita.mejorantes">, <strong>{{ haTxt(t.necesita.mejorantes) }}</strong> de mejorantes y, de eso, <strong>{{ haTxt(t.necesita.leguminosas) }}</strong> de leguminosas</template>.
                  <template v-if="t.cumple"> Con esta propuesta se cumple.</template><template v-else> Con estas tierras no llega: revisa lo ya decidido.</template></p>
                <button v-for="x in t.tierras" :key="x.recintoId" type="button" class="cp-prop" :class="x.propuesta" @click="abrirTierra(x.recintoId)">
                  <span class="cp-prop-et">{{ PROPUESTAS[x.propuesta] }}</span>
                  <strong>{{ nombreTierraId(x.recintoId) }}</strong> <small>{{ haTxt(x.superficie) }} · antes {{ x.antes }}</small>
                  <span class="cp-prop-tx">{{ x.texto }}</span>
                </button>
              </div>
              <p v-if="propuesta.sinHistoria.length" class="cp-nota">Sin datos de {{ camp(campaña - 1) }}: {{ propuesta.sinHistoria.map(nombreTierraId).join(', ') }}.</p>
            </section>
            <section v-else class="cp-card">
              <h2>🧭 Qué sembrar para cumplir</h2>
              <p>Apunta lo que hubo en <button type="button" class="cp-link" @click="cambiarCampaña(campaña - 1)">{{ camp(campaña - 1) }}</button> y te propongo qué sembrar en cada tierra para cumplir la rotación y las mejorantes.</p>
            </section>

            <section class="cp-card">
              <h2>Ecorregímenes que vas a pedir</h2>
              <p class="cp-muted">Uno por tipo de tierra. El pago no cambia entre rotación y siembra directa; cambia lo que tienes que cumplir.</p>
              <div v-for="(t, k) in ev.tipos" :key="k" class="cp-eco">
                <strong>{{ t.nombre }} · {{ haTxt(t.superficie) }}</strong>
                <fieldset class="cp-seg">
                  <legend class="vh">{{ t.nombre }}</legend>
                  <button v-for="p in PRACTICAS" :key="String(p.v)" type="button" :aria-pressed="(plan.ecorregimenes?.[k] || null) === p.v" @click="ponerPractica(k, p.v)">{{ p.t }}</button>
                </fieldset>
              </div>
              <label class="cp-check"><input type="checkbox" :checked="Boolean(plan.ecorregimenes?.biodiversidad)" @change="ponerBiodiversidad($event.target.checked)"> También espacios de biodiversidad (7 % en secano, 4 % en regadío)</label>
            </section>

            <section v-for="(t, k) in ev.tipos" v-show="t.comprobaciones.length" :key="`c-${k}`" class="cp-card">
              <h2>{{ t.nombre }}: {{ PRACTICAS.find(p => p.v === t.practica)?.t }}</h2>
              <p class="cp-muted">{{ haTxt(t.superficieAcogida) }} en el ecorrégimen.</p>
              <div v-for="c in t.comprobaciones" :key="c.id" class="cp-comp" :class="c.estado">
                <span class="cp-comp-ico" aria-hidden="true">{{ ICONO[c.estado] }}</span>
                <div>
                  <strong>{{ c.titulo }}</strong>
                  <p>{{ c.texto }}</p>
                  <p v-if="c.nota" class="cp-nota">{{ c.nota }}</p>
                  <div v-if="c.candidatos?.length" class="cp-cand">
                    <span>Podría ir en:</span>
                    <button v-for="x in c.candidatos" :key="x.lineaId" type="button" class="cp-link" @click="abrirTierra(x.recintoId)">
                      {{ nombreTierraId(x.recintoId) }} ({{ haTxt(x.superficie) }}, ahora {{ x.ahora.toLowerCase() }}<template v-if="x.antes.length">, antes {{ x.antes.join(' y ').toLowerCase() }}</template>)
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section v-for="(b, i) in ev.biodiversidad || []" :key="`b-${i}`" class="cp-card">
              <h2>Espacios de biodiversidad</h2>
              <div class="cp-comp" :class="b.estado">
                <span class="cp-comp-ico" aria-hidden="true">{{ ICONO[b.estado] }}</span>
                <div><p>{{ b.texto }}</p><p class="cp-nota">{{ b.nota }}</p></div>
              </div>
            </section>

            <section class="cp-card">
              <h2>Condicionalidad: rotación o diversificación (BCAM 7)</h2>
              <p class="cp-muted">Obliga aunque no pidas ningún ecorrégimen. Basta con cumplir una de las dos.</p>
              <div class="cp-comp" :class="ev.bcam7.estado">
                <span class="cp-comp-ico" aria-hidden="true">{{ ICONO[ev.bcam7.estado] }}</span>
                <div>
                  <p><strong>{{ ev.bcam7.texto }}</strong></p>
                  <p v-if="ev.bcam7.diversificacion"><em>Diversificación:</em> {{ ev.bcam7.diversificacion.texto }}</p>
                  <p v-if="ev.bcam7.rotacion"><em>Rotación:</em> {{ ev.bcam7.rotacion.texto }}</p>
                  <p v-if="ev.bcam7.controles" class="cp-nota">{{ ev.bcam7.controles }}</p>
                </div>
              </div>
            </section>

            <section v-if="productos.length" class="cp-card">
              <h2>🧪 Herbicida y abono que hace falta</h2>
              <p class="cp-muted">Sumando la dosis por las hectáreas de cada parte.</p>
              <table class="cp-tabla">
                <thead><tr><th>Producto</th><th>Total</th><th>Dónde</th></tr></thead>
                <tbody>
                  <tr v-for="x in productos" :key="x.clave">
                    <td>{{ x.producto }}<br><small>{{ TIPO_INSUMO[x.tipo] }}</small></td>
                    <td><strong>{{ x.total }}</strong></td>
                    <td><small>{{ x.donde.join(', ') }}</small></td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section v-if="ev.sinDecidir.length || ev.avisos.length || recintosSinPlan.length" class="cp-card">
              <h2>Pendiente</h2>
              <ul class="cp-consejos">
                <li v-for="r in recintosSinPlan" :key="r._id"><button type="button" class="cp-link" @click="abrirTierra(r._id)">{{ nombreTierra(r) }}</button>: sin decidir qué va.</li>
                <li v-for="l in ev.sinDecidir" :key="l.id"><button type="button" class="cp-link" @click="abrirTierra(l.recintoId)">{{ nombreTierraId(l.recintoId) }}</button>: hay una parte sin cultivo.</li>
                <li v-for="(a, i) in ev.avisos" :key="i">{{ a }}</li>
              </ul>
            </section>

            <section class="cp-card cp-fuentes">
              <h2>Con qué reglas se ha comprobado</h2>
              <ul><li v-for="f in ev.reglas.fuentes" :key="f.id"><a :href="f.url" target="_blank" rel="noopener">{{ f.texto }}</a></li></ul>
              <p class="cp-nota">Es una ayuda para preparar la solicitud: la PAC la presentas tú o tu entidad en la aplicación de la Junta, y lo que cuenta es lo que diga la Administración.</p>
              <button type="button" class="cp-btn sec" @click="imprimir">🖨️ Imprimir o guardar en PDF</button>
            </section>
          </template>
          <!-- Agua de los contadores, para la Confederación -->
          <section v-if="contadores.length" class="cp-card">
            <h2>💧 Agua de riego</h2>
            <p class="cp-muted">Lo gastado cada año según las lecturas. El volumen de cada año se comunica a la Confederación Hidrográfica del Duero, en m³, a primeros del año siguiente.</p>
            <table class="cp-agua">
              <thead><tr><th>Contador</th><th v-for="y in añosAgua" :key="y">{{ y }}</th></tr></thead>
              <tbody>
                <tr v-for="c in contadores" :key="c._id"><td>{{ c.nombre }}</td><td v-for="y in añosAgua" :key="y">{{ c.resumen.porAño[y] !== undefined ? `${num(c.resumen.porAño[y])} m³` : '—' }}</td></tr>
                <tr v-if="contadores.length > 1" class="total"><td>Total</td><td v-for="y in añosAgua" :key="y">{{ num(contadores.reduce((s, c) => s + (c.resumen.porAño[y] || 0), 0)) }} m³</td></tr>
              </tbody>
            </table>
          </section>
        </template>

        <!-- ───────── Mi cuenta ───────── -->
        <template v-else-if="vista === 'cuenta'">
          <section class="cp-card">
            <h2>{{ sesion.usuario.nombre || 'Mi cuenta' }}</h2>
            <p v-if="sesion.usuario.codigo" class="cp-muted">Tu código de persona: <strong>{{ codigoBonito(sesion.usuario.codigo) }}</strong></p>
            <label v-if="explotaciones.length > 1" class="cp-field">Explotación
              <select v-model="explotacionId" @change="cargarTodo">
                <option v-for="e in explotaciones" :key="e._id" :value="e._id">{{ e.nombre }}</option>
              </select>
            </label>
          </section>
          <CampoInstalar tarjeta />
          <section class="cp-card">
            <h2>Mis dispositivos</h2>
            <p class="cp-muted">Puedes usar la misma cuenta en todos tus teléfonos. Si pierdes uno, cierra aquí su sesión.</p>
            <ul class="cp-res">
              <li v-for="s in sesiones" :key="s.id">
                <span><strong>{{ s.dispositivo }}</strong><template v-if="s.esta"> (este)</template><br><small>Último uso: {{ fecha(s.usada) }}</small></span>
                <button v-if="!s.esta" type="button" class="cp-link peligro" @click="cerrarSesion(s)">Cerrar la sesión</button>
              </li>
            </ul>
          </section>
          <section class="cp-card">
            <h2>Cuaderno de campo</h2>
            <p class="cp-muted">Los partes de abonado, tratamientos, siembra, riego y cosecha están en el mapa, en «Mi explotación».</p>
            <a class="cp-btn sec" :href="`/?explotacion=${explotacionId}`">Abrir el cuaderno en el mapa</a>
          </section>
          <button type="button" class="cp-btn sec ancho" @click="salir">Salir de esta cuenta en este teléfono</button>
        </template>
      </template>
    </main>

    <nav v-if="sesion.usuario && explotacionId" class="cp-tabs" aria-label="Secciones">
      <button type="button" :aria-current="vista === 'mapa' ? 'page' : null" @click="verEnMapa(null)"><span aria-hidden="true">🗺️</span>Mapa</button>
      <button type="button" :aria-current="vista === 'tierras' || vista === 'tierra' ? 'page' : null" @click="vista = 'tierras'"><span aria-hidden="true">🌾</span>Mis tierras</button>
      <button type="button" :aria-current="vista === 'campana' ? 'page' : null" @click="vista = 'campana'"><span aria-hidden="true">{{ resumen?.ico || '✔' }}</span>Campaña</button>
      <button type="button" :aria-current="vista === 'cuenta' ? 'page' : null" @click="abrirCuenta"><span aria-hidden="true">👤</span>Cuenta</button>
    </nav>

    <!-- Para imprimir: el plan de la campaña en una tabla -->
    <section v-if="plan && ev" class="cp-print">
      <h1>Plan PAC {{ camp(campaña) }} · {{ explotacionNombre }}</h1>
      <table>
        <thead><tr><th>Tierra</th><th>Pol./Parc./Rec.</th><th>{{ camp(campaña - 1) }}</th><th>Cultivo {{ camp(campaña) }}</th><th>Ha</th><th>Riego</th><th>Ecorrégimen</th><th>Seguro</th></tr></thead>
        <tbody>
          <tr v-for="l in lineasOrdenadas" :key="l.id">
            <td>{{ nombreTierraId(l.recintoId) }}</td><td>{{ refCorta(l.recintoId) }}</td>
            <td>{{ anteriorDe(l.recintoId).map(x => nombreCultivo(x.cultivo)).join(' + ') }}</td>
            <td>{{ nombreCultivo(l.cultivo) || '—' }}</td><td>{{ haNum(l.superficie) }}</td>
            <td>{{ l.regimen === 'regadio' ? 'Regadío' : 'Secano' }}</td><td>{{ l.acogida ? practicaDe(l) : 'No' }}</td>
            <td>{{ { si: 'Sí', no: 'No', pensando: 'Pendiente' }[l.seguro?.decision] || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <p><strong>{{ gruposTierras.map(g => `${g.titulo}: ${haTxt(g.superficie)}`).join(' · ') }} · Total mío: {{ haTxt(gruposTierras.filter(g => g.clave !== 'ajena').reduce((t, g) => t + g.superficie, 0)) }}</strong></p>
      <template v-for="(t, k) in ev.tipos" :key="`p-${k}`">
        <h2 v-if="t.comprobaciones.length">{{ t.nombre }}</h2>
        <p v-for="c in t.comprobaciones" :key="c.id">{{ ICONO[c.estado] }} {{ c.titulo }}: {{ c.texto }}</p>
      </template>
      <h2>BCAM 7</h2><p>{{ ev.bcam7.texto }} {{ ev.bcam7.diversificacion?.texto }}</p>
      <p class="cp-nota">Hecho con infoSalamanca · Mi campo, {{ fecha(new Date().toISOString()) }}. Reglas: {{ ev.reglas.fuentes.map(f => f.texto).join('; ') }}. Es una ayuda para preparar la solicitud, no la solicitud.</p>
    </section>
  </div>
</template>

<script>
import { ref, reactive, computed, onMounted, defineAsyncComponent } from 'vue'
import { api, sesion, comprobarSesion, red } from '@/utils/cuaderno'
import CuentaEntrar from '@/components/CuentaEntrar.vue'
import { colorDe, COLORES } from './colores'
const COLOR_AJENA = COLORES.ajena
import CampoInstalar from './CampoInstalar.vue'
import CampoContadores from './CampoContadores.vue'
// El mapa (Leaflet y la ortofoto) solo se carga cuando se abre
const CampoMapa = defineAsyncComponent(() => import('./CampoMapa.vue'))
const CampoDividir = defineAsyncComponent(() => import('./CampoDividir.vue'))

const HA = 10000
const ICONO = { ok: '✔', falla: '✖', faltan_datos: '?', info: 'ℹ' }
const USOS = { TA: 'tierra arable', IM: 'improductivo', PS: 'pastizal', PR: 'pasto arbustivo', PA: 'pasto arbolado', FO: 'forestal', CA: 'viales', ED: 'edificaciones', ZU: 'zona urbana', AG: 'agua', TH: 'huerta', FY: 'frutales', OV: 'olivar', VI: 'viñedo' }
const UNIDADES = ['kg/ha', 'l/ha', 'g/ha', 'cc/ha']
const TIPO_INSUMO = { herbicida: 'Herbicida', abono: 'Abono', otro: 'Otro' }
const PROPUESTAS = { cambiar: 'Cambiar de cultivo', leguminosa: 'Leguminosa', mejorante: 'Mejorante', cereal: 'Cereal', repetir: 'Puede repetir', decidida: 'Ya decidida' }
// «1,5» o «1.5» son lo mismo; «1.500» con coma decimal aparte es mil quinientos
const parseDosis = (s) => { const t = String(s ?? '').trim().replace(/\s/g, ''); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) }
const SEGUROS = [{ v: 'si', t: '🛡️ Sí' }, { v: 'no', t: 'No' }, { v: 'pensando', t: 'Lo estoy pensando' }]
const PRACTICAS = [{ v: null, t: 'Ninguno' }, { v: 'rotacion', t: 'Rotación con mejorantes' }, { v: 'siembra_directa', t: 'Siembra directa' }]
// La solicitud única de un año es la de la campaña agrícola que se siembra en otoño del anterior: desde septiembre, la siguiente
const campañaActual = () => { const d = new Date(); return d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear() }
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

export default {
  name: 'CampoApp',
  components: { CuentaEntrar, CampoMapa, CampoInstalar, CampoContadores, CampoDividir },
  setup() {
    // Como en los visores SIGPAC: se abre en el mapa
    const vista = ref('mapa')
    const vistaAnterior = ref('mapa')
    const error = ref('')
    const cargando = ref(false)
    const ocupado = ref(false)
    const explotaciones = ref([])
    const explotacionId = ref(null)
    const nuevaExplotacion = ref('Mi explotación')
    const recintos = ref([])
    const catalogo = ref([])
    const campañaPac = campañaActual()
    const campaña = ref(campañaPac)
    const datos = ref(null) // GET plan de la campaña: { plan, evaluacion, avisosLinea }
    const anterior = ref(null) // plan de la campaña anterior (para enseñar qué hubo)
    const borradores = reactive({}) // id de línea → borrador editable
    const tierraId = ref(null)
    const aliasEdit = ref('')
    const sesiones = ref([])
    const focoMapa = ref(null)
    const contadores = ref([])
    const compartidas = ref([]) // partes que otras personas han marcado como mías
    const dividiendo = ref(false)
    const buscarEnMapa = ref(false)

    const run = async (fn) => {
      ocupado.value = true
      try { return await fn() } catch (e) { error.value = e.status === 0 ? 'Sin conexión: no se ha guardado. Inténtalo cuando tengas cobertura.' : e.message; return undefined } finally { ocupado.value = false }
    }

    // ---------- Datos ----------
    const plan = computed(() => datos.value?.plan || null)
    const ev = computed(() => datos.value?.evaluacion || null)
    const propuesta = computed(() => datos.value?.propuesta || null)
    const propuestaDe = (id) => { for (const t of Object.values(propuesta.value?.tipos || {})) { const x = t.tierras.find(y => y.recintoId === id); if (x) return x } return null }
    // Herbicida y abono: la dosis por hectárea por las hectáreas de cada parte
    const UD_TOTAL = { 'kg/ha': 'kg', 'l/ha': 'l', 'g/ha': 'g', 'cc/ha': 'cc' }
    const fmtCant = (v, u) => `${v.toLocaleString('es-ES', { maximumFractionDigits: v < 10 ? 2 : 0 })} ${u}${u === 'kg' && v >= 1000 ? ` (${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} t)` : ''}`
    function totalInsumo(x, d) {
      const dosis = parseDosis(x.dosis)
      const has = Number(String(d.superficieHa || '').replace(/\./g, '').replace(',', '.'))
      return dosis > 0 && has > 0 ? fmtCant(dosis * has, UD_TOTAL[x.unidad] || '') : ''
    }
    function añadirInsumo(d, tipo) {
      d.insumos.push({ id: nuevoId(), tipo, producto: '', dosis: '', unidad: tipo === 'herbicida' ? 'l/ha' : 'kg/ha', momento: null })
      d.sucio = true
    }
    const productos = computed(() => {
      const m = new Map()
      for (const l of (plan.value?.lineas || []).filter(x => !x.titular)) {
        for (const x of l.insumos || []) {
          if (!(x.dosis > 0)) continue
          const clave = `${x.tipo}|${(x.producto || '').toLowerCase()}|${x.unidad}`
          if (!m.has(clave)) m.set(clave, { clave, tipo: x.tipo, producto: x.producto || TIPO_INSUMO[x.tipo], unidad: UD_TOTAL[x.unidad], cant: 0, donde: [] })
          const y = m.get(clave)
          y.cant += x.dosis * l.superficie / 10000
          const n = nombreTierraId(l.recintoId)
          if (!y.donde.includes(n)) y.donde.push(n)
        }
      }
      return [...m.values()].map(y => ({ ...y, total: fmtCant(y.cant, y.unidad) })).sort((a, b) => a.tipo.localeCompare(b.tipo) || a.producto.localeCompare(b.producto))
    })
    const explotacionNombre = computed(() => explotaciones.value.find(e => e._id === explotacionId.value)?.nombre || '')
    const porId = computed(() => new Map(recintos.value.map(r => [r._id, r])))
    const tierra = computed(() => porId.value.get(tierraId.value) || null)
    // Desde la 2023-2024 (la primera de esta PAC) hasta la que se prepara ahora
    const campañasVisibles = computed(() => [campañaPac - 3, campañaPac - 2, campañaPac - 1, campañaPac])

    async function cargarPlanes() {
      const [p, a] = await Promise.all([api.plan(explotacionId.value, campaña.value), api.plan(explotacionId.value, campaña.value - 1).catch(() => null)])
      datos.value = p
      anterior.value = a?.plan || null
      // Borradores: se rehacen los que no se están editando
      const vivos = new Set(p.plan.lineas.map(l => l.id))
      for (const id of Object.keys(borradores)) if (!borradores[id].sucio && !vivos.has(id)) delete borradores[id]
      for (const l of p.plan.lineas) if (!borradores[l.id]?.sucio) borradores[l.id] = aBorrador(l)
    }
    async function cargarTodo() {
      cargando.value = true
      try {
        const [rs, cat, cs] = await Promise.all([api.recintos(explotacionId.value), catalogo.value.length ? catalogo.value : api.catalogoCultivos(), api.contadores(explotacionId.value).catch(() => [])])
        recintos.value = rs
        contadores.value = cs
        api.partesCompartidas().then(x => { compartidas.value = x }).catch(() => {})
        catalogo.value = cat
        await cargarPlanes()
      } catch (e) { error.value = e.message } finally { cargando.value = false }
    }
    async function cargarExplotaciones() {
      explotaciones.value = await api.explotaciones()
      const guardada = localStorage.getItem('campo-explotacion')
      explotacionId.value = explotaciones.value.find(e => e._id === guardada)?._id || explotaciones.value[0]?._id || null
      if (explotacionId.value) await cargarTodo()
    }
    async function alEntrar(usuario) {
      sesion.usuario = usuario
      await run(cargarExplotaciones)
    }
    const crearExplotacion = () => run(async () => {
      const e = await api.crearExplotacion({ nombre: nuevaExplotacion.value })
      explotaciones.value = [e]
      explotacionId.value = e._id
      await cargarTodo()
    })
    async function cambiarCampaña(c) {
      campaña.value = c
      for (const id of Object.keys(borradores)) delete borradores[id]
      await run(cargarPlanes)
    }

    // ---------- Tierras ----------
    const nombreTierra = (r) => r.alias || `Parcela ${r.ref.par}${r.ref.rec > 1 ? ` (rec. ${r.ref.rec})` : ''}`
    const nombreTierraId = (id) => (porId.value.get(id) ? nombreTierra(porId.value.get(id)) : 'Tierra')
    const refCorta = (id) => { const r = porId.value.get(id); return r ? `${r.ref.pol}/${r.ref.par}/${r.ref.rec}` : '' }
    const recintosOrdenados = computed(() => [...recintos.value].sort((a, b) => nombreTierra(a).localeCompare(nombreTierra(b), 'es')))
    const lineasDe = (rid) => (plan.value?.lineas || []).filter(l => l.recintoId === rid)
    const anteriorDe = (rid) => (anterior.value?.lineas || []).filter(l => l.recintoId === rid)
    const lineasOrdenadas = computed(() => [...(plan.value?.lineas || [])].sort((a, b) => nombreTierraId(a.recintoId).localeCompare(nombreTierraId(b.recintoId), 'es')))
    // «Mis tierras» por regadío y secano (las partes de cada tierra en su grupo) con las hectáreas de cada grupo
    const gruposTierras = computed(() => {
      const g = { regadio: [], secano: [], nada: [], ajena: [] }
      const grupo = (l) => (l.titular ? 'ajena' : l.regimen === 'regadio' ? 'regadio' : 'secano')
      for (const r of recintosOrdenados.value) {
        const ls = lineasDe(r._id)
        if (!ls.length) { g.nada.push({ r, lineas: [], superficie: r.superficieOficial.valor, parcial: false }); continue }
        for (const k of ['regadio', 'secano', 'ajena']) {
          const de = ls.filter(l => grupo(l) === k)
          if (!de.length) continue
          const sup = de.reduce((t, l) => t + l.superficie, 0)
          g[k].push({ r, lineas: de, superficie: sup, parcial: sup < r.superficieOficial.valor * 0.995 })
        }
      }
      const META = { regadio: ['💧', 'Regadío'], secano: ['🌾', 'Secano'], nada: ['❔', 'Sin decidir'], ajena: ['👤', 'De otras personas'] }
      return Object.entries(g).filter(([, items]) => items.length).map(([clave, items]) => ({
        clave, icono: META[clave][0], titulo: META[clave][1], items, superficie: items.reduce((t, i) => t + i.superficie, 0)
      }))
    })
    const recintosSinPlan = computed(() => recintos.value.filter(r => r.uso?.codigo === 'TA' && !lineasDe(r._id).length))
    function abrirTierra(id) {
      if (vista.value !== 'tierra') vistaAnterior.value = vista.value
      tierraId.value = id
      aliasEdit.value = porId.value.get(id)?.alias || ''
      vista.value = 'tierra'
      if (!borradoresDe(id).length) nuevaLinea(porId.value.get(id))
      window.scrollTo(0, 0)
    }
    const guardarAlias = () => run(async () => {
      const r = await api.editarRecinto(explotacionId.value, tierraId.value, { alias: aliasEdit.value.trim() || null })
      recintos.value = recintos.value.map(x => (x._id === r._id ? r : x))
    })

    // Se guarda desde el mapa y se sigue en el mapa: así se marcan varias seguidas
    const guardarRecinto = (f, alias) => run(async () => {
      const r = await api.guardarRecinto(explotacionId.value, { ine: '37022', ref: { agr: f.agr, zona: f.zona, pol: f.pol, par: f.par, rec: f.rec }, alias: alias?.trim() || null })
      recintos.value = [...recintos.value.filter(x => x._id !== r._id), r]
    })
    const volver = () => { vista.value = vistaAnterior.value; window.scrollTo(0, 0) }

    // ---------- Líneas del plan (cada cultivo en una tierra) ----------
    const haNum = (m2) => (Math.round(m2 / 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })
    const haTxt = (m2) => `${(m2 / HA).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha`
    const parseHa = (s) => Number(String(s || '').replace(/\./g, '').replace(',', '.'))
    function aBorrador(l) {
      return { ...structuredClone(l), insumos: (l.insumos || []).map(x => ({ ...x, id: x.id || nuevoId(), dosis: x.dosis === null || x.dosis === undefined ? '' : String(x.dosis).replace('.', ',') })), titular: l.titular ? { ...l.titular, codigo: l.titular.codigo || '' } : null, geometria: l.geometria || null, superficieGuardada: l.superficie, superficieHa: haNum(l.superficie), seguro: { decision: null, linea: null, fechaLimite: null, notas: null, ...(l.seguro || {}) }, sucio: false, conflicto: null }
    }
    const borradoresDe = (rid) => Object.values(borradores).filter(d => d.recintoId === rid).sort((a, b) => (a.version ? 0 : 1) - (b.version ? 0 : 1))
    // Superficie libre en la tierra (sin contar la línea `excepto`)
    function libreEn(r, excepto = null) {
      if (!r) return 0
      const usado = borradoresDe(r._id).filter(d => d.id !== excepto).reduce((s, d) => s + (parseHa(d.superficieHa) * HA || 0), 0)
      return Math.max(0, r.superficieOficial.valor - usado)
    }
    function nuevaLinea(r) {
      if (!r) return
      const id = nuevoId()
      const previa = anteriorDe(r._id)[0]
      borradores[id] = { id, recintoId: r._id, titular: null, origen: null, insumos: [], superficieHa: haNum(libreEn(r)), cultivo: null, regimen: previa?.regimen || 'secano', concesionAgua: null, acogida: true, siembraDirecta: false, espacio: null, seguro: { decision: null, linea: null, fechaLimite: null, notas: null }, sucio: true, conflicto: null }
    }
    function descartar(d) { delete borradores[d.id] }
    async function guardarLinea(d, versionForzada) {
      const superficie = Math.round(parseHa(d.superficieHa) * HA)
      if (!(superficie > 0)) { error.value = 'Pon las hectáreas (por ejemplo 3,90).'; return }
      await run(async () => {
        try {
          const body = { recintoId: d.recintoId, superficie, insumos: d.titular ? [] : d.insumos.map(x => ({ ...x, dosis: x.dosis === '' ? null : parseDosis(x.dosis) })), titular: d.titular || null, origen: d.origen || null, geometria: d.geometria || null, cultivo: d.cultivo, regimen: d.regimen, concesionAgua: d.concesionAgua, acogida: d.acogida, siembraDirecta: d.siembraDirecta, espacio: d.espacio, seguro: d.seguro, notas: d.notas }
          const version = versionForzada ?? d.version
          const r = await api.guardarLineaPlan(explotacionId.value, campaña.value, d.id, version ? { ...body, version } : body)
          borradores[d.id] = aBorrador(r.linea)
          await cargarPlanes()
        } catch (e) {
          if (e.status === 409 && e.data?.conflicto?.actual) { d.conflicto = e.data.conflicto.actual; return }
          throw e
        }
      })
    }
    // Una parte que otra persona ha marcado como mía: se guarda la tierra (si no la tengo) y la parte con su dibujo
    const pendientesCompartidas = computed(() => compartidas.value.filter(c => !c.añadida))
    const añadirCompartida = (c) => run(async () => {
      if (c.ine !== '37022') throw new Error('De momento solo se pueden añadir tierras de Aldeaseca de la Frontera')
      let r = recintos.value.find(x => x.ine === c.ine && ['pol', 'par', 'rec'].every(k => x.ref[k] === c.ref[k]))
      if (!r) {
        r = await api.guardarRecinto(explotacionId.value, { ine: c.ine, ref: c.ref })
        recintos.value = [...recintos.value, r]
      }
      await api.guardarLineaPlan(explotacionId.value, c.campaña, nuevoId(), { recintoId: r._id, superficie: c.superficie, geometria: c.geometria, origen: c.origen, cultivo: c.cultivo || null })
      c.añadida = true
      if (campaña.value !== c.campaña) await cambiarCampaña(c.campaña)
      else await cargarPlanes()
      abrirTierra(r._id)
    })
    // Hectáreas a mano: si la parte estaba dibujada, el dibujo ya no vale
    function cambiarHa(d) {
      d.sucio = true
      if (d.geometria) { d.geometria = null; d.geoQuitada = true }
    }
    // Varias partes a la vez: primero las que encogen, para que en ningún momento sumen más que la tierra
    async function guardarTodo(r) {
      const sucios = borradoresDe(r._id).filter(d => d.sucio)
        .sort((a, b) => (parseHa(a.superficieHa) * HA - (a.superficieGuardada || 0)) - (parseHa(b.superficieHa) * HA - (b.superficieGuardada || 0)))
      for (const d of sucios) {
        error.value = ''
        await guardarLinea(d)
        if (error.value || d.conflicto) return
      }
    }
    // Lo que sale de «Dividir en el mapa» (2 a 4 partes): cada parte a una línea, en orden; si faltan líneas, se crean
    function aplicarDivision(partes) {
      dividiendo.value = false
      const r = tierra.value
      let ds = borradoresDe(r._id)
      if (ds.length > partes.length) { error.value = `Esta tierra tiene ${ds.length} partes apuntadas y has dibujado ${partes.length}: quita las que sobran y vuelve a dividirla.`; return }
      while (ds.length < partes.length) { nuevaLinea(r); ds = borradoresDe(r._id) }
      partes.forEach((x, i) => Object.assign(ds[i], { geometria: x.geometria, superficieHa: haNum(x.superficie), sucio: true, geoQuitada: false }))
    }
    // Como el año anterior: mismas partes (dibujo y hectáreas), sin cultivo
    const repetible = computed(() => tierra.value && campaña.value === campañaPac && anteriorDe(tierra.value._id).length > 1 && !lineasDe(tierra.value._id).length)
    function repetirDivision() {
      const r = tierra.value
      for (const d of borradoresDe(r._id)) if (!d.version) delete borradores[d.id]
      for (const l of anteriorDe(r._id)) {
        nuevaLinea(r)
        const d = borradoresDe(r._id).filter(x => !x.version).pop()
        Object.assign(d, { superficieHa: haNum(l.superficie), geometria: l.geometria || null, regimen: l.regimen })
      }
    }
    function usarActual(d) { borradores[d.id] = aBorrador(d.conflicto) }
    const borrarLinea = (d) => run(async () => {
      if (!confirm(`¿Quitar ${nombreCultivo(d.cultivo) || 'esta parte'} de esta tierra?`)) return
      await api.borrarLineaPlan(explotacionId.value, campaña.value, d.id, d.version)
      delete borradores[d.id]
      await cargarPlanes()
    })

    // ---------- Catálogo ----------
    const nombreCultivo = (id) => catalogo.value.find(c => c.id === id)?.nombre || null
    const gruposCultivo = computed(() => {
      const g = [
        { nombre: 'Cereales y otros', cultivos: [] }, { nombre: 'Leguminosas (mejorantes)', cultivos: [] },
        { nombre: 'Otras mejorantes', cultivos: [] }, { nombre: 'Barbecho y forraje', cultivos: [] }
      ]
      for (const c of catalogo.value) g[c.tipo !== 'cultivo' ? 3 : c.leguminosa ? 1 : c.mejorante ? 2 : 0].cultivos.push(c)
      return g
    })

    // ---------- Evaluación ----------
    const tipoDeLinea = (d) => ev.value?.lineas?.[d.id]?.tipo || (d.regimen === 'regadio' ? 'regadio' : 'secano')
    const practicaTipo = (d) => plan.value?.ecorregimenes?.[tipoDeLinea(d)] || null
    const practicaDe = (d) => (practicaTipo(d) ? PRACTICAS.find(p => p.v === practicaTipo(d)).t.toLowerCase() : `aún sin elegir para el ${tipoDeLinea(d) === 'regadio' ? 'regadío' : 'secano'}: en «Campaña»`)
    function consejosDe(d) {
      if (d.sucio && !d.version) return []
      return [...(datos.value?.avisosLinea?.[d.id] || []), ...(ev.value?.lineas?.[d.id]?.consejos || [])]
    }
    function estadoLinea(l) {
      if (l.titular) return 'ajena'
      const x = ev.value?.lineas?.[l.id]
      if (!l.cultivo) return 'vacio'
      if (x?.tresAnios || x?.repiteFalla || datos.value?.avisosLinea?.[l.id]) return 'mal'
      return x?.rota ? 'bien' : ''
    }
    const resumen = computed(() => {
      if (campaña.value !== campañaPac || !ev.value) return null
      const comps = [...Object.values(ev.value.tipos).flatMap(t => t.comprobaciones), ...(ev.value.biodiversidad || []), ev.value.bcam7]
      const fallan = comps.filter(c => c.estado === 'falla').length
      const faltan = comps.filter(c => c.estado === 'faltan_datos').length + (recintosSinPlan.value.length ? 1 : 0)
      if (!plan.value?.lineas.length) return { clase: 'info', ico: 'ℹ', titulo: `Campaña ${camp(campañaPac)}`, texto: 'Apunta qué va en cada tierra y te digo si cumples la rotación y las mejorantes.' }
      if (fallan) return { clase: 'falla', ico: '✖', titulo: `${fallan} ${fallan === 1 ? 'cosa' : 'cosas'} por arreglar`, texto: 'Mira qué falta y en qué tierras podría ir.' }
      if (faltan) return { clase: 'faltan_datos', ico: '?', titulo: 'Faltan datos', texto: 'Sin lo que hubo el año pasado, o con tierras sin decidir, no puedo comprobarlo todo.' }
      return { clase: 'ok', ico: '✔', titulo: 'Todo en orden', texto: 'Con este plan se cumple lo que he podido comprobar.' }
    })
    const ponerPractica = (tipo, v) => run(async () => {
      await api.guardarEcorregimenes(explotacionId.value, campaña.value, { ...(plan.value.ecorregimenes || {}), [tipo]: v })
      await cargarPlanes()
    })
    const ponerBiodiversidad = (v) => run(async () => {
      await api.guardarEcorregimenes(explotacionId.value, campaña.value, { ...(plan.value.ecorregimenes || {}), biodiversidad: v })
      await cargarPlanes()
    })

    // ---------- Mapa ----------
    // Mis tierras para el mapa, coloreadas por el cultivo que más superficie ocupa en la campaña
    const tierrasMapa = computed(() => recintos.value.map(r => {
      const todas = [...lineasDe(r._id)].sort((a, b) => b.superficie - a.superficie)
      const ls = todas.filter(l => !l.titular)
      const cat = (id) => catalogo.value.find(c => c.id === id)
      return {
        id: r._id, ref: r.ref, geometria: r.geometria, nombre: nombreTierra(r), superficie: r.superficieOficial.valor, uso: r.uso?.codigo,
        color: colorDe(cat(ls[0]?.cultivo)), mal: ls.some(l => estadoLinea(l) === 'mal'),
        lineas: ls.map(l => ({ nombre: nombreCultivo(l.cultivo) || 'Sin decidir', superficie: l.superficie, color: colorDe(cat(l.cultivo)) })),
        ajenas: todas.filter(l => l.titular).map(l => ({ nombre: `De ${l.titular.nombre || 'otra persona'}`, superficie: l.superficie, color: COLOR_AJENA })),
        partes: todas.filter(l => l.geometria).map(l => ({ geometria: l.geometria, color: l.titular ? COLOR_AJENA : colorDe(cat(l.cultivo)) }))
      }
    }))
    // La campaña se nombra por sus dos años: la 2027 es la que se siembra en otoño de 2026 y se cosecha en 2027
    const camp = (c) => `${c - 1}-${c}`
    const colorCultivo = (id) => colorDe(catalogo.value.find(c => c.id === id))
    const num = (v) => Number(v).toLocaleString('es-ES', { maximumFractionDigits: 1 })
    const añosAgua = computed(() => { const y = new Date().getFullYear(); return [y - 1, y] })
    function verEnMapa(id, buscar = false) { focoMapa.value = id; buscarEnMapa.value = buscar; vista.value = 'mapa'; window.scrollTo(0, 0) }

    // ---------- Cuenta ----------
    const codigoBonito = (c) => `${c.slice(0, 3)} ${c.slice(3)}`
    const fecha = (iso) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    const abrirCuenta = () => { vista.value = 'cuenta'; run(async () => { sesiones.value = await api.sesiones() }) }
    const cerrarSesion = (s) => run(async () => { await api.cerrarSesion(s.id); sesiones.value = await api.sesiones() })
    const salir = () => run(async () => { await api.salir(); sesion.usuario = null; explotacionId.value = null; datos.value = null })

    const imprimir = () => window.print()

    onMounted(async () => {
      if (!sesion.comprobada) await comprobarSesion()
      if (sesion.usuario) await run(cargarExplotaciones)
    })

    return {
      vista, error, cargando, ocupado, sesion, red, explotaciones, explotacionId, nuevaExplotacion, recintos, campaña, campañaPac, campañasVisibles, plan, ev, explotacionNombre,
      tierra, aliasEdit, sesiones, buscarEnMapa, volver, contadores, dividiendo, repetible, run, resumen, recintosOrdenados, recintosSinPlan, gruposTierras, lineasOrdenadas, gruposCultivo,
      alEntrar, crearExplotacion, cargarTodo, cambiarCampaña, nombreTierra, nombreTierraId, refCorta, lineasDe, anteriorDe, abrirTierra, guardarAlias, guardarRecinto,
      haNum, haTxt, borradoresDe, libreEn, nuevaLinea, descartar, guardarLinea, usarActual, borrarLinea, nombreCultivo, practicaTipo, practicaDe, consejosDe, estadoLinea,
      ponerPractica, ponerBiodiversidad, codigoBonito, fecha, abrirCuenta, cerrarSesion, salir, imprimir, tierrasMapa, focoMapa, verEnMapa, camp, cambiarHa, guardarTodo, propuesta, propuestaDe, PROPUESTAS, UNIDADES, TIPO_INSUMO, totalInsumo, añadirInsumo, productos, pendientesCompartidas, añadirCompartida, COLOR_AJENA, aplicarDivision, repetirDivision, colorCultivo, num, añosAgua,
      ICONO, USOS, SEGUROS, PRACTICAS
    }
  }
}
</script>

<style>
/* Variables que usan los componentes compartidos (CuentaEntrar) */
:root {
  --primary-color: #2e7d32; --primary-hover: #1b5e20; --bg-primary: #ffffff; --bg-secondary: #f1f4ef; --text-primary: #1d2b1f;
  --text-secondary: #55635a; --border-primary: #d5ddd3; --ok: #2e7d32; --falla: #c62828; --duda: #b26a00;
  color-scheme: light dark;
  /* Alto de la cabecera y de las pestañas (el mapa ocupa lo que queda entre las dos) */
  --cp-head: 56px; --cp-tabs: 63px;
}
@media (prefers-color-scheme: dark) {
  :root { --bg-primary: #17201a; --bg-secondary: #0f1612; --text-primary: #e8efe9; --text-secondary: #a9b8ad; --border-primary: #2f3d33; --primary-color: #66bb6a; --ok: #81c784; --falla: #ef9a9a; --duda: #ffcc80; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg-secondary); color: var(--text-primary); font: 17px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
</style>

<style scoped>
.cp { min-height: 100dvh; padding-bottom: calc(76px + env(safe-area-inset-bottom)); }
.cp-head { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: calc(var(--cp-head) + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 12px 0 16px; background: var(--primary-color); color: #fff; }
.cp-camp { margin-left: auto; }
.cp-camp select { min-height: 40px; max-width: 52vw; padding: 0 30px 0 12px; border: 0; border-radius: 20px; background: rgba(255, 255, 255, 0.95) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%231d2b1f' stroke-width='2'/%3E%3C/svg%3E") no-repeat right 11px center; color: #1d2b1f; font: inherit; font-size: 15px; font-weight: 700; appearance: none; }
.cp-title { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 20px; }
.cp-title img { border-radius: 7px; }
.cp-back { border: 0; background: none; color: #fff; font: inherit; font-weight: 700; padding: 6px 0; cursor: pointer; }
.cp-offline { margin-left: auto; white-space: nowrap; padding: 3px 9px; border-radius: 999px; background: rgba(0, 0, 0, 0.25); font-size: 13px; }
.cp-main { max-width: 680px; margin: 0 auto; padding: 12px 12px 24px; display: flex; flex-direction: column; gap: 12px; }
.cp-card { background: var(--bg-primary); border: 1px solid var(--border-primary); border-radius: 16px; padding: 16px; }
.cp-card h2, .cp-h2 { margin: 0 0 8px; font-size: 18px; }
.cp-h2 { margin: 8px 4px 0; }
.cp-lead { margin-top: 0; }
.cp-muted { color: var(--text-secondary); margin: 0 0 10px; font-size: 15px; }
.cp-error { margin: 0; padding: 12px; border-radius: 12px; background: color-mix(in srgb, var(--falla) 14%, var(--bg-primary)); color: var(--text-primary); }
.cp-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 50px; padding: 0 18px; border: 0; border-radius: 12px; background: var(--primary-color); color: #fff; font: inherit; font-weight: 700; cursor: pointer; text-decoration: none; }
.cp-btn.sec { background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border-primary); }
.cp-btn.ancho { width: 100%; }
.cp-btn:disabled { opacity: 0.55; cursor: default; }
.cp-link { border: 0; background: none; padding: 4px 2px; color: var(--primary-color); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; text-align: left; }
.cp-link.peligro { color: var(--falla); }
.cp-field { display: flex; flex-direction: column; gap: 4px; margin: 0 0 12px; font-size: 14px; font-weight: 600; color: var(--text-secondary); flex: 1; }
.cp-field input, .cp-field select { min-height: 50px; padding: 0 12px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; font-size: 17px; }
.cp-row { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
.cp-row .cp-btn, .cp-row .cp-link { margin-bottom: 12px; }
.cp-check { display: flex; gap: 10px; align-items: center; min-height: 44px; margin-bottom: 6px; font-size: 16px; }
.cp-check input { width: 24px; height: 24px; accent-color: var(--primary-color); }
.cp-seg { display: flex; flex-wrap: wrap; gap: 6px; border: 0; padding: 0; margin: 0 0 12px; }
.cp-seg legend { width: 100%; margin-bottom: 4px; font-size: 14px; font-weight: 600; color: var(--text-secondary); }
.cp-seg button { flex: 1 1 auto; min-height: 48px; padding: 0 14px; border: 1px solid var(--border-primary); border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; cursor: pointer; }
.cp-seg button[aria-pressed="true"] { background: var(--primary-color); border-color: var(--primary-color); color: #fff; font-weight: 700; }
.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }


.cp-estado { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px; border: 1px solid var(--border-primary); border-radius: 16px; background: var(--bg-primary); color: var(--text-primary); font: inherit; text-align: left; cursor: pointer; }
.cp-estado.mini { padding: 8px 12px; border-radius: 22px; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.3); font-size: 15px; }
.cp-estado.mini .cp-estado-ico { flex-basis: 28px; height: 28px; }
.cp-estado-ico { display: grid; place-items: center; flex: 0 0 40px; height: 40px; border-radius: 50%; color: #fff; font-weight: 800; background: var(--text-secondary); }
.cp-estado > span:nth-child(2) { flex: 1; }
.cp-estado.ok .cp-estado-ico { background: var(--ok); }
.cp-estado.falla .cp-estado-ico { background: var(--falla); }
.cp-estado.faltan_datos .cp-estado-ico { background: var(--duda); }

.cp-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.cp-tierra { display: flex; flex-direction: column; gap: 6px; width: 100%; padding: 14px; border: 1px solid var(--border-primary); border-radius: 16px; background: var(--bg-primary); color: var(--text-primary); font: inherit; text-align: left; cursor: pointer; }
.cp-tierra-top { display: flex; justify-content: space-between; gap: 10px; font-size: 18px; }
.cp-ha { font-weight: 700; white-space: nowrap; }
.cp-sub { color: var(--text-secondary); font-size: 14px; margin: 0; }
.cp-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cp-chip { padding: 4px 10px; border-radius: 999px; background: var(--bg-secondary); border: 1px solid var(--border-primary); font-size: 14px; font-weight: 600; }
.cp-chip.bien { border-color: var(--ok); }
.cp-chip.mal { border-color: var(--falla); color: var(--falla); }
.cp-chip.vacio { color: var(--text-secondary); border-style: dashed; align-self: flex-start; }
.cp-antes { color: var(--text-secondary); font-size: 13px; }

.cp-res { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.cp-res li { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--border-primary); }

.cp-tierra-head { display: flex; gap: 14px; align-items: flex-start; }
.cp-tierra-head { margin-top: 6px; }
.cp-alias { margin-bottom: 6px; }
.cp-antes-box { margin: 12px 0 0; padding: 10px 12px; border-radius: 12px; background: var(--bg-secondary); font-size: 15px; }
.cp-antes-box.falta { background: color-mix(in srgb, var(--duda) 16%, var(--bg-primary)); }

.cp-parte-tit { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-weight: 700; }
.cp-parte-tit i { width: 16px; height: 16px; border-radius: 4px; border: 1px solid rgba(0, 0, 0, 0.25); }
.cp-parte-tit small { color: var(--text-secondary); font-weight: 400; }
.cp-partir { display: flex; flex-direction: column; gap: 8px; }
.cp-agua { width: 100%; border-collapse: collapse; font-size: 15px; }
.cp-agua th, .cp-agua td { padding: 6px 4px; border-bottom: 1px solid var(--border-primary); text-align: right; }
.cp-agua th:first-child, .cp-agua td:first-child { text-align: left; }
.cp-agua tr.total td { font-weight: 700; }
.cp-sw { display: inline-block; width: 14px; height: 14px; margin-right: 6px; border-radius: 4px; border: 1px solid rgba(0, 0, 0, 0.25); vertical-align: -2px; }
.cp-insumos { margin: 12px 0 4px; border: 1px solid var(--border-primary); border-radius: 12px; padding: 0 12px; }
.cp-insumos summary { min-height: 48px; display: flex; align-items: center; gap: 6px; font-weight: 700; cursor: pointer; }
.cp-insumos[open] { padding-bottom: 12px; }
.cp-insumo { border-top: 1px dashed var(--border-primary); padding-top: 8px; margin-top: 8px; }
.cp-field.ancho { flex: 2; }
.cp-consejos li.bien { color: var(--text-secondary); }
.cp-propuesta { margin: 0 0 12px; padding: 10px 12px; border-radius: 12px; background: #e8f5e9; color: #1b5e20; }
.cp-propuesta.cambiar { background: #fff3e0; color: #8a4b00; }
.cp-prop-tipo h3 { margin: 14px 0 4px; font-size: 18px; }
.cp-prop { display: block; width: 100%; text-align: left; margin-top: 8px; padding: 10px 12px; border: 1px solid var(--border-primary); border-left-width: 6px; border-radius: 12px; background: var(--bg-primary); color: var(--text-primary); font: inherit; cursor: pointer; }
.cp-prop.cambiar { border-left-color: #ef6c00; }
.cp-prop.leguminosa { border-left-color: #43a047; }
.cp-prop.mejorante { border-left-color: #26c6da; }
.cp-prop.cereal { border-left-color: #f9a825; }
.cp-prop.repetir, .cp-prop.decidida { border-left-color: var(--border-primary); }
.cp-prop-et { display: block; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: var(--text-secondary); }
.cp-prop-tx { display: block; margin-top: 2px; font-size: 15px; color: var(--text-secondary); }
.cp-tabla { width: 100%; border-collapse: collapse; font-size: 15px; }
.cp-tabla th, .cp-tabla td { text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--border-primary); vertical-align: top; }
.cp-chip.ajena { border-style: dashed; color: var(--text-secondary); }
.cp-compartida { border-color: #1e88e5; }
.cp-compartida p { margin: 0 0 10px; }
.cp-totales { display: flex; flex-wrap: wrap; gap: 6px; }
.cp-totales span { padding: 6px 12px; border-radius: 999px; background: var(--bg-primary); border: 1px solid var(--border-primary); font-size: 15px; }
.cp-totales .regadio { border-color: #1e88e5; }
.cp-totales .total { background: var(--primary-color); border-color: var(--primary-color); color: #fff; }
.cp-grupo { display: flex; flex-direction: column; gap: 8px; }
.cp-grupo-tit { display: flex; justify-content: space-between; margin: 8px 4px 0; font-size: 18px; }
.cp-grupo-tit.regadio { color: #1565c0; }
@media (prefers-color-scheme: dark) { .cp-grupo-tit.regadio { color: #64b5f6; } }
.cp-ha small { font-weight: 400; color: var(--text-secondary); font-size: 13px; }
.cp-linea.sucio { border-color: var(--primary-color); }
.cp-aviso { margin: -4px 0 10px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--duda) 16%, var(--bg-primary)); font-size: 14px; }
.cp-consejos { margin: 4px 0 10px; padding-left: 20px; font-size: 15px; color: var(--text-secondary); }
.cp-consejos li { margin-bottom: 4px; }
.cp-consejos li.aviso { color: var(--falla); font-weight: 600; }
.cp-consejos li.falta { color: var(--duda); }
.cp-conflicto { padding: 12px; border-radius: 12px; background: color-mix(in srgb, var(--duda) 16%, var(--bg-primary)); margin-bottom: 10px; display: flex; flex-wrap: wrap; gap: 8px; }
.cp-conflicto p { margin: 0 0 4px; width: 100%; }
.cp-acciones { display: flex; align-items: center; gap: 14px; }

.cp-eco { padding: 10px 0; border-top: 1px solid var(--border-primary); }
.cp-eco strong { display: block; margin-bottom: 6px; }
.cp-comp { display: flex; gap: 12px; padding: 10px 0; border-top: 1px solid var(--border-primary); }
.cp-comp p { margin: 2px 0; }
.cp-comp-ico { flex: 0 0 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; color: #fff; font-weight: 800; background: var(--text-secondary); }
.cp-comp.ok .cp-comp-ico { background: var(--ok); }
.cp-comp.falla .cp-comp-ico { background: var(--falla); }
.cp-comp.faltan_datos .cp-comp-ico { background: var(--duda); }
.cp-nota { color: var(--text-secondary); font-size: 14px; }
.cp-cand { display: flex; flex-direction: column; align-items: flex-start; margin-top: 6px; font-size: 15px; }
.cp-fuentes ul { padding-left: 20px; font-size: 14px; }
.cp-fuentes a { color: var(--primary-color); }

.cp-tabs { position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; display: flex; background: var(--bg-primary); border-top: 1px solid var(--border-primary); padding-bottom: env(safe-area-inset-bottom); }
.cp-tabs button { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; min-height: 62px; border: 0; background: none; color: var(--text-secondary); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.cp-tabs button span { font-size: 22px; }
.cp-tabs button[aria-current="page"] { color: var(--primary-color); }

.cp-print { display: none; }
@media print {
  .cp-head, .cp-main, .cp-tabs { display: none !important; }
  .cp-print { display: block; color: #000; font-size: 11pt; }
  .cp-print table { width: 100%; border-collapse: collapse; margin: 8pt 0; }
  .cp-print th, .cp-print td { border: 1px solid #999; padding: 3pt 5pt; text-align: left; }
  .cp-print h1 { font-size: 16pt; } .cp-print h2 { font-size: 12pt; margin: 10pt 0 4pt; }
  :global(body) { background: #fff; }
}
</style>
