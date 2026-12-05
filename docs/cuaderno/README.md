# Mi explotación y cuaderno de campo

Ampliación del visor agrícola (`docs/CARTOGRAFIA-AGRICOLA.md`): ubicación GPS, área privada «Mi explotación»,
cultivos por campaña y un cuaderno que se rellena con el trabajo realmente hecho. Plan completo: fases 0–6 del encargo.
Este documento recoge lo entregado, cómo probarlo y lo pendiente.

## Fase 0 · Línea base (21/11/2026)

- **Visor**: `frontend/src/components/CartografiaAgricola.vue` (Leaflet 1.9.4, ortofoto PNOA y mapa del IGN por WMTS),
  selección de recintos, ficha, búsqueda por polígono/parcela, medición de distancia y superficie, suma de recintos.
- **Datos**: `backend/scripts/build-sigpac.js` genera `frontend/public/data/sigpac/<ine>.json` desde el ITACyL.
  Índice público: `index.json` (21/11/2026: solo Aldeaseca de la Frontera, 37022, campaña 2026, 898 recintos; ese
  número es de esa publicación, no una constante de la aplicación).
  - Esquema por recinto: geometría GeoJSON (Polygon/MultiPolygon, con huecos), `agr`, `zona`, `pol`, `par`, `rec`,
    `uso` (código SIGPAC), `sup` (m², la superficie oficial del SIGPAC, redondeada a m²), `reg` (coeficiente de
    regadío, %), `cat` (referencia catastral de la parcela).
  - Coordenadas ETRS89 geográficas (lon, lat) con 6 decimales (≈ 10 cm).
  - Procedencia: `fuente` (ITACyL, URL del ZIP), `fechaReferencia` de la cartografía (15/12/2025 para 2026),
    licencia IGCYL-NC (uso gratuito, no comercial).
- **Reutilizado**: Express + Mongo del backend, patrón de servicio con almacén inyectable (como la newsletter), el
  visor y su medición, `rateLimit`. **No existía** autenticación de usuarios (solo la clave del panel): se ha creado.

## Qué hay (incremento 1: primer recorrido)

| Pieza | Dónde |
|---|---|
| Cuentas propias (sin credenciales de la Junta), sesión en cookie httpOnly | `backend/src/services/cuaderno/cuentas.js` |
| Explotaciones, papeles (titular, ejecutor, confirmador, asesor), recintos, cultivos, partes, cuaderno | `…/cuaderno/explotacion.js` |
| Cálculo del abonado (cantidades, masa, N/P₂O₅/K₂O, pendientes) | `…/cuaderno/fertilizacion.js` |
| Superficie geodésica (croquis, huecos, multipolígonos) | `…/cuaderno/geo.js` |
| Almacén (Mongo, colecciones `cuaderno_*`, separadas de lo público; memoria en pruebas) | `…/cuaderno/store.js` |
| Exportación CSV con ámbito, versión, pendientes y enlace al parte | `…/cuaderno/exportar.js` |
| API `/api/cuaderno/…` | `backend/src/routes/cuaderno.js` |
| «Estoy aquí», candidatos en lindes, «Mi explotación» en el visor | `CartografiaAgricola.vue`, `MiExplotacion.vue`, `utils/sigpac.js`, `utils/cuaderno.js` |

### El recorrido

1. Móvil: Aldeaseca → **📍 Estoy aquí** (o tocar un recinto) → **⭐ Guardar en mi explotación** → crear cuenta y
   explotación → guardar el recinto (la superficie oficial la pone el servidor desde el SIGPAC publicado, no el móvil).
2. **Cultivos** → nuevo cultivo de la campaña (especie, régimen, fechas, recintos y superficie cultivada).
3. **Partes** → **Parte de abonado**: fecha, dónde y cuánta superficie se abonó de verdad, producto con su riqueza,
   dosis y unidad, quién lo hizo → **Revisar y confirmar** (resumen de cultivo, dónde, fecha, producto, dosis,
   superficie y cantidad) → **Confirmar**.
4. Ordenador: misma cuenta → **Cuaderno**: el mismo parte, la superficie aplicada, los nutrientes calculados, su
   procedencia y la bandeja de pendientes; **Descargar hoja de cálculo**. Cada fila del CSV enlaza al parte original.
5. El visor público sigue igual sin cuenta.

### Reglas del modelo que ya se cumplen

- Superficies separadas: **oficial** (recinto SIGPAC), **cultivada** (cada cultivo en cada recinto) y **ejecutada**
  (cada parte), en m², cada una con `metodo` (completa, declarada, croquis) y procedencia (oficial, usuario,
  dispositivo, historial, calculado). Redondeo solo al presentar.
- Sin doble cómputo: los cultivos que coinciden en el tiempo en un recinto no pueden sumar más que su superficie
  oficial (tolerancia 0,5 %); uno sucesivo, sí.
- Lo desconocido se queda desconocido: riqueza vacía → nutriente desconocido (no cero); dosis en litros sin densidad
  → masa y nutrientes pendientes.
- Un parte con varias unidades es **un** parte con varias imputaciones.
- Mismo identificador = mismo parte (los reintentos de un móvil sin red no duplican).
- Rectificar guarda la versión anterior y recalcula; una edición desde otro dispositivo con versión antigua no pisa:
  queda como **conflicto** con las dos versiones.
- Nueva campaña SIGPAC de un recinto guardado: se actualiza y conserva la anterior (`versionesAnteriores`); los
  cultivos guardan la campaña SIGPAC con la que se dieron de alta.
- Estados independientes: trabajo (borrador, confirmado), sincronización (`sync`, y en el móvil local/pendiente/
  guardado) e intercambio oficial (`oficial.estado`: sin_enviar…). Solo lo confirmado entra en el cuaderno.
- Permisos en el servidor en cada lectura y escritura; a quien no es miembro, 404 (no se revela la explotación).
  Las escrituras exigen la cabecera `X-Cuaderno` además de la cookie (SameSite=Lax).

## Cómo probar

```
cd backend && npm test                # incluye test/cuaderno/*.test.js
```

- `fertilizacion.test.js`: 918 kg / 137,7 kg, litros sin densidad, riqueza desconocida, unidades no admitidas,
  excluir una franja.
- `recorrido.test.js`: recorrido completo, permisos entre cuentas, dos cultivos simultáneos y uno sucesivo, finca de
  varios recintos, reintentos, borrador fuera de totales, plazo de registro, rectificación y conflicto, nueva campaña
  SIGPAC, croquis, CSV.
- `api.test.js`: la API por HTTP (cookie, cabecera, 404 a otra cuenta, 401 sin sesión, CSV).
- `gps.test.js`: «Estoy aquí» con los recintos reales de Aldeaseca (seguro, linde, imprecisión, fuera).

Probado además en el navegador (Edge, móvil 390 px y escritorio): recorrido completo, el mismo parte en el
ordenador, enlace del CSV al parte, permiso de ubicación denegado y posición fuera del municipio.

Sin Mongo local, el backend de desarrollo puede montar la API con el almacén en memoria:
`require('./src/routes/cuaderno').createRouter({ store: memoryStore(), fuente, needsDb: false })`.

## Incremento 2: tratamientos fitosanitarios

- Parte **Tratamiento** con cuatro supuestos y su ámbito explícito: **en campo** (cultivo y superficie tratada),
  **semilla tratada** y **poscosecha** (un lote, sin superficie) e **instalación** (sin superficie).
- Campos: problema, justificación, fecha y hora, producto con nº de registro, dosis y unidad (por hectárea, por peso
  del lote o total), aplicador y carné, equipo e inscripción, asesor, evaluación prevista.
- Cantidad de producto calculada (p. ej. 5,10 ha × 1,5 L/ha = 7,65 L; 2.000 kg × 150 mL/100 kg = 3 L).
- **Uso autorizado**: siempre «sin comprobar» (pendiente, regla FITO-01) hasta tener el Registro de Productos
  Fitosanitarios; nunca se da por comprobado.
- **Evaluación de eficacia**: se programa al registrar y se registra después (nueva versión del parte); vencida, sale
  en la bandeja.
- Cuaderno y CSV con la sección de tratamientos. Pruebas: `fitosanitarios.test.js`; probado en el navegador
  (tratamiento en campo y semilla tratada, hasta el cuaderno).

## Incremento 3: personas y fincas

- **Personas** (pestaña del titular): dar y quitar acceso a otras cuentas con su papel: asesor (ve todo, no registra),
  ejecutor (registra partes, que quedan en borrador), confirmador y titular. Siempre queda un titular; la persona
  tiene que haber creado su cuenta. Un parte en borrador lo confirma quien puede, con el botón «Confirmar el parte».
- **Fincas de trabajo**: nombre habitual, otros nombres, recintos o partes de recintos (fincas discontinuas), accesos
  con coordenadas y observaciones; su superficie es la suma de sus partes.
- Pruebas: `miembros.test.js`; probado en el navegador con dos cuentas (ejecutor registra, titular confirma).

## Incremento 4: entrar sin contraseñas

- Huella, cara o PIN del teléfono (cuenta nueva solo con el nombre), Google y Facebook; el correo con contraseña queda
  como otra forma. Tras entrar, «La próxima vez, entra con la huella». Código de persona para añadirla sin su correo.
- Detalle, decisiones de seguridad, cómo activar Google y Facebook y pruebas: [`CUENTAS.md`](CUENTAS.md).

## Incremento 5: partes por finca y zona dibujada en el mapa

- **«¿Dónde?» → En una finca**: se elige «La Hoya» y el servidor la convierte en los cultivos que había en sus recintos
  ese día (los dados de alta con fechas, o por campaña: un cereal sembrado en otoño es de la campaña siguiente). Una
  parte de recinto en la finca se respeta sin pasar de lo cultivado. Un recinto sin cultivo ese día no se inventa: se
  avisa («no se anotará») y queda en el parte (`finca.sinCultivo`). Antes de guardar se ve lo que se va a anotar.
  Procedencia «Propuesto» (historial: sale de la finca guardada). La ficha del parte y el CSV (columna «Finca») la
  muestran.
- **Zona dibujada**: en «Elegir cultivo y recintos», cada recinto tiene «✏️ Dibujar en el mapa». El visor se acerca al
  recinto, la herramienta de superficie dibuja la zona (barra abajo, con Deshacer / Cancelar / Listo) y no la acepta si
  una esquina cae fuera del recinto (5 m de margen). El parte guarda `metodo: croquis`, procedencia «dispositivo» y la
  geometría; el servidor recalcula la superficie.
- El formulario ofrece los cultivos que había en el campo el día del trabajo, sea de la campaña que sea (antes, en
  noviembre no salía el trigo sembrado en octubre, que es de la campaña siguiente).
- Pruebas: `partes-finca.test.js`; probado en el navegador a 390 px con recintos reales de Aldeaseca: parte por finca
  confirmado (4,63 ha + 1 ha, tercer recinto avisado) y parte con zona dibujada (una esquina fuera rechazada; 0,24 ha
  guardadas con su geometría).

## Incremento 6: siembra, riego, labores y cosecha

- Cuatro partes nuevos (`backend/src/services/cuaderno/labores.js`), con el mismo «¿Dónde?» (finca, recintos o zona
  dibujada), borrador/confirmado, sin conexión, rectificación con versiones y la ficha del parte:
  - **Siembra**: variedad, lote, proveedor, certificada, tratada, dosis (kg/ha, semillas/m², plantas/ha o total),
    sembradora → semilla usada. **Cada hecho una vez**: al confirmarla, el cultivo toma la fecha de siembra y la
    variedad si no las tenía (`autorrelleno` dice de qué parte salen); una resiembra no las pisa.
  - **Riego**: agua en mm, m³/ha o m³ totales, sistema, horas, origen → m³ y mm (1 mm en 1 ha = 10 m³).
  - **Labor**: alzar, subsolar, gradear, rulo, escarda, desbrozar… con máquina y profundidad.
  - **Cosecha**: qué se recoge, cantidad (kg o t), humedad, destino, lote → rendimiento (kg/ha).
- Lo que falta para confirmar: variedad y dosis; agua; qué labor; cuánto se cosechó (y siempre fecha, dónde y quién).
- Cuaderno: sección «Siembra, riego, labores y cosecha» (pantalla y CSV), con semilla, agua y cosecha repartidas por
  superficie entre los recintos. El cuaderno se abre en la campaña de lo que hoy está en el campo.
- Corregido: la fila de totales del abonado en el CSV quedaba una columna a la izquierda desde que se añadió «Finca»
  (la prueba ahora comprueba que cada total cae bajo su columna).
- Pruebas: `labores.test.js`; en el navegador (390 px): siembra en una finca (2.228 kg de semilla; el cultivo toma
  fecha y variedad) y riego (30 mm → 3.931,7 m³), y las dos en la pestaña Cuaderno.

## Incremento 7: cuaderno en PDF

- «⬇️ Descargar el cuaderno (PDF)» en la pestaña Cuaderno (`GET …/cuaderno.pdf?campaña=`, `services/cuaderno/pdf.js`,
  pdfkit): A4 apaisado con abonado (y totales), tratamientos, siembra/riego/labores/cosecha y lo pendiente de revisar;
  la cabecera de cada tabla se repite al cambiar de página; cada fila lleva la referencia corta del parte y su versión;
  el pie de cada página dice que es un registro propio, no una comunicación a la Administración.
- Pruebas: `pdf.test.js` (60 partes → 4 páginas, secciones, pie numerado) y la descarga en `api.test.js`.

## Incremento 8: app «Mi campo» (/campo/)

- App instalable aparte (`frontend/campo/index.html`, `src/campo/`, manifiesto y service worker en `public/campo/`),
  como la del tiempo; misma cuenta y misma API que «Mi explotación». Plan y legislación: `PLAN-APP-CAMPO.md`.
- Mis tierras (Aldeaseca, 37022): alta por polígono y parcela del SIGPAC, alias, y por campaña las partes de cada
  tierra con cultivo, superficie, secano/regadío (concesión de agua), seguro (sí/no/pensando, línea, fecha límite),
  ecorrégimen, siembra directa y espacio de biodiversidad (`services/cuaderno/planes.js`, colección `planes`).
- Comprobación sin euros (`services/cuaderno/reglas/pac.js`, función pura con fuente de cada regla): rotación,
  mejorantes y leguminosas por secano/regadío, siembra directa, espacios de biodiversidad y BCAM 7, con las
  modificaciones de Castilla y León para 2027 (rotación 25 %, barbecho tras leguminosa cuenta). Las campañas pasadas
  son el historial; cada tierra dice qué se puede sembrar para que rote.
- Varios teléfonos con la misma cuenta: «Mis dispositivos» (nombre del teléfono, último uso, cerrar su sesión);
  versión por línea y 409 con lo que hay ahora si dos teléfonos cambian lo mismo.
- Mapa (`src/campo/CampoMapa.vue`, Leaflet, se carga al abrirlo): ortofoto del PNOA o mapa del IGN con los recintos
  del SIGPAC del pueblo y mis tierras coloreadas por el cultivo de la campaña (borde rojo si hay algo que revisar);
  tocar un recinto ajeno permite guardarlo como mío; «¿Dónde estoy?» dice en qué recinto estás (y si es tuyo). Cada
  tierra se ve sobre la ortofoto en su ficha.
- Como los visores SIGPAC del móvil, se abre en el mapa a pantalla completa: «🔍 Buscar» por polígono y parcela,
  «📍 Dónde estoy», tocar un recinto y «Es mía» para guardarlo (se sigue en el mapa para marcar varias). La lista
  de tierras ya no lleva formulario; la campaña se elige arriba. Botón «Instalar» (`src/campo/instalar.js`: el aviso
  del navegador en Android; en el iPhone, los pasos de Safari), también en «Cuenta».
- Partes de una tierra: cada campaña la tierra puede ir en varias partes, poniendo las hectáreas o dibujándolas.
  «✂️ Dividir en el mapa» (`CampoDividir.vue`, `partir.js`), hasta 4 partes: se tocan los dos extremos de la linde
  y la tierra se parte con esa raya; «Partir otra parte» traza otra raya dentro de la parte que se toque. Al poner
  las hectáreas de una parte, la raya que la separó de su vecina se mueve en paralelo hasta cuadrar. La línea
  del plan guarda la `geometria` (el servidor comprueba que cae en la tierra y toma su superficie). «Dividirla igual
  este año» repite las partes de la campaña anterior; «Guardar todas las partes» guarda primero las que encogen.
- Contadores de agua (`services/cuaderno/contadores.js`, colección `contadores`): nombre, número de serie, unidad
  (m³ o litros) y tierras que riega; lecturas con id fijo (reintentar no duplica). Calcula lo gastado entre lecturas
  y por año natural (un tramo que cruza el 1 de enero se reparte por días; si una lectura baja, ese tramo no cuenta
  y se avisa). La CHD pide el libro de lecturas y comunicar el volumen del año, en m³, a primeros del siguiente.
  Pruebas: `contadores.test.js`.
- Una parte de la tierra puede ser de otra persona: la línea lleva `titular {tipo:'otro', nombre, userId, codigo}`.
  Esas líneas no se evalúan en mi PAC ni suman en mis hectáreas (salen aparte, «De otras personas», en gris), pero
  sí ocupan sitio en la tierra. Si se pone su código de persona (solo por código, nunca por correo), a esa persona
  le sale en «Mis tierras» (`GET /cuenta/partes-compartidas`) y puede añadirla a las suyas: se le crea la tierra si
  no la tiene y una línea con la misma superficie, dibujo y cultivo, con `origen` apuntando a la original.
- Las normas cambian casi cada año: `reglas/pac.js` tiene una tabla `FLEX` por comunidad y campaña con lo que cambia
  y su resolución. Castilla y León: 2025-2026 (Res. 18/2/2026: rotación 25 %, barbecho tras leguminosa, leguminosas
  2,5 %, siembra directa 25 %) y 2026-2027 (Res. 28/9 y 5/10/2026: rotación 25 %, barbecho tras leguminosa, siembra
  directa 25 %). 2023-2024 y 2024-2025 van con las reglas generales y la app lo avisa (sin comprobar si hubo cambios).
  La rotación va sobre el total de cada tipo de tierra: una tierra que repite solo se marca si ese total no llega.
- Propuesta de qué sembrar (`proponer` en `reglas/pac.js`, en `GET …/planes/:campaña` como `propuesta`): con las dos
  campañas anteriores y lo ya decidido, dice qué tierras convienen para leguminosa, otra mejorante, volver a cereal o
  cambiar (BCAM 7, o para llegar al mínimo de rotación) y cuáles pueden repetir. Es orientativa.
- Herbicida y abono previstos por parte (`insumos: [{tipo, producto, dosis, unidad}]`, dosis por hectárea); en
  «Campaña» se suma cuánto hace falta de cada producto. Es el plan, no el cuaderno de tratamientos.
- Fitosanitarios cruzados con el Registro Oficial del MAPA: `backend/scripts/build-fitosanitarios.js` descarga la
  exportación «Productos autorizados» (JSON, se actualiza los viernes) y genera
  `frontend/public/data/fitosanitarios/<cultivo>.json` con los productos vigentes y sus usos para ese cultivo y sus
  grupos (dosis mínima y máxima, unidad, plazo de seguridad, aplicaciones, condiciones). En la app, el producto se
  elige de la lista de autorizados para el cultivo de esa parte; avisa si no está autorizado o si la dosis se sale de
  la etiqueta. Hay que volver a lanzar el script para tener los datos al día (de momento a mano).
- Abonos: el nitrógeno, fósforo y potasio por hectárea salen de la riqueza escrita en el nombre («8-15-15»,
  «urea 46», «NAC 27»…). Sin límites todavía: falta comprobar si Aldeaseca está en zona vulnerable a nitratos
  (Decreto 5/2020 y su revisión) y leer en el BOCYL la tabla de nitrógeno máximo por cultivo de la Orden MAV/398/2022.
- Se ven las campañas desde la 2023-2024 (la primera de esta PAC). En pantalla la campaña se nombra por sus dos años («2026-2027» es la que se siembra en otoño de 2026; en los datos
  sigue siendo 2027). En el mapa, mis tierras llevan borde morado; si hay algo que revisar, su nombre sale en rojo con ⚠.
- Sin conexión solo se lee lo último visto; escribir necesita red. Imprimir usa el navegador (sin PDF propio).
- Pruebas: `reglas-pac.test.js` (12 casos) y `planes.test.js` (dos teléfonos, conflicto, permisos, cerrar sesión);
  en el navegador a 390 px con datos inventados.

## Pendiente (relación precisa)

- **Fase 1**: favoritos/alias en la interfaz (la API ya los guarda), capas, ver en el mapa las zonas dibujadas de los
  partes ya guardados, recortar la zona dibujada al borde del recinto (hoy se rechazan las esquinas de fuera), medición
  caminando, entrada real con foto y navegación hasta ella.
- **Fase 2**: fotos de accesos (y elegir los accesos de una finca en el mapa), importación por fichero con vista previa,
  asignación masiva, rotaciones/fin de cultivo en la interfaz, divisiones y fusiones SIGPAC entre campañas (hoy se
  conserva la versión anterior del mismo recinto; una división crea recintos nuevos sin enlazar).
- **Fase 3**: comprobación del uso autorizado de fitosanitarios (necesita el registro oficial); proponer cerrar el
  cultivo al registrar la última cosecha; catálogos de personas, máquinas y productos (hoy se escriben); adjuntos;
  cola sin conexión persistente para adjuntos y paquete de jornada (hoy la cola de partes usa localStorage).
- **Fase 4**: exportación estructurada documentada con geometrías, revisión por asesor en la interfaz, gestión
  de un asesor en la interfaz (comentarios y visto bueno).
- **Fase 5**: intercambio con la Junta (REACyL, Cuecyl): no iniciado, depende de acceso (ver `obligaciones.md`).
- **Fase 6**: más municipios (el importador ya vale para cualquier código), incidencias, encargos, notas de voz,
  costes, meteorología, GeoJSON/KML/GPX.
- Verificación del correo de la cuenta y recuperación de contraseña (necesitan el correo configurado).
- Copia y restauración de la base y adjuntos: sin probar todavía.
- «Mi campo»: cola de escrituras sin conexión, PDF del plan, dar de alta los cultivos del cuaderno desde el plan,
  confirmar la comarca agraria de Aldeaseca (hoy «pendiente»), si un recinto puede ir a dos ecorregímenes, y el
  catálogo oficial de productos de la PAC.
