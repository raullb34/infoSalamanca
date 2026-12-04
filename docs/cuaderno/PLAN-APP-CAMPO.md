# Plan: app «Mi campo» (mis tierras, la PAC de cada tierra y el cuaderno)

Versión 0.2 · 4/12/2026 · **Borrador. No hay nada implementado.**

## 1. Qué se pide

Una app propia, instalable en el teléfono como la del tiempo, que:

1. Deja entrar con la misma cuenta desde **varios teléfonos**, y también desde el ordenador.
2. Guarda **mis tierras**.
3. En cada tierra, apunta **qué voy a hacer en la PAC**:
   - el cultivo;
   - si va en secano o en regadío;
   - el ecorrégimen al que se acoge;
   - si la aseguro o no.
4. Sobre todo, dice **qué hay que sembrar en cada tierra para cumplir la rotación, las especies mejorantes y las
   leguminosas y no ser penalizado**.

### Decisiones tomadas (4/12/2026)

- **Solo Aldeaseca de la Frontera (37022)**, que ya tiene recintos. No se amplía a la provincia de momento.
- **Para mis tierras.** Se abrirá a más gente cuando esté pulida. La verificación del correo y la recuperación de
  la cuenta quedan para antes de abrirla.
- **Sin euros.** Ni importes ni estimaciones de cobro. Lo que importa es cumplir los requisitos.
- Una tierra (un recinto) puede llevar **varios cultivos**, cada uno en una parte con sus hectáreas (por ejemplo,
  3,90 ha de veza y 3,91 ha de cebada). A veces solo se trabaja una parte del recinto.
- Por cada parte: cultivo, **regadío o secano** y **seguro sí o no**.
- Nombres de cultivo locales: «arritas» es la **veza**, una leguminosa. El catálogo admite sinónimos.
- Los datos reales de las tierras **no van al repositorio**, que es público: se meten en la app, en la explotación
  privada.

## 2. Normativa

### 2.1 Comprobado en el texto consolidado del BOE (4/12/2026)

| Norma | Versión leída |
|---|---|
| **RD 1048/2022** (pagos directos y ecorregímenes) | Consolidado, última actualización publicada el 08/07/2026; incluye los RD 1177/2023, 1028/2024 y 916/2025 |
| **RD 1049/2022** (condicionalidad reforzada, BCAM) | Consolidado del BOE, mismo día |

#### Ecorrégimen de rotación o siembra directa en tierras de cultivo (arts. 32–37)

- Hay **tres ecorregímenes según el tipo de tierra**: **secano**, **secano húmedo** y **regadío**. En cada uno se
  elige **una práctica**: rotación con especies mejorantes **o** siembra directa.
  - El pago va sobre toda la superficie de ese tipo que se declara para la práctica (arts. 33.2, 34.2 y 35.4).
- **Secano húmedo**: secano en comarcas con 650 mm de lluvia o más (anexo XIII). En Salamanca son Ciudad Rodrigo
  (3707) y La Sierra (3708).
- **Regadío** (art. 32.2):
  - lo declarado como regadío en la solicitud única, o, a petición propia, un recinto regado en alguna de las tres
    campañas anteriores;
  - siempre **con concesión de agua** de la confederación hidrográfica, o con la infraestructura de riego si no hace
    falta concesión;
  - el ecorrégimen de regadío exige además **plan de abonado** y **anotar abonado y riego en el cuaderno** (art. 35.2).
    Nuestro cuaderno ya registra las dos cosas.
- **Rotación con especies mejorantes** (art. 36):
  - **Rotación**: al menos el **50 %** de esa tierra de cultivo, con un cultivo distinto al del año anterior, según la
    BCAM 7.
    - El cultivo secundario cuenta.
    - **El barbecho que va después de una leguminosa NO cuenta.**
    - Se puede bajar al **25 %** si más del 25 % son especies plurianuales, o si la comunidad autónoma lo justifica
      por condiciones agroclimáticas adversas.
  - **Mejorantes**: al menos el **10 %** con especies del **anexo XV**, y de ellas **leguminosas al menos el 5 %** de
    la superficie acogida.
    - En las comarcas áridas del **anexo XVI**, en secano basta con el **2,5 %** de leguminosas. En Salamanca son
      Salamanca (3703) y **Peñaranda de Bracamonte (3704)**.
    - La leguminosa puede ser abono en verde, si se deja hasta el inicio de la floración.
  - **Explotaciones con 10 ha de tierra de cultivo o menos**: pueden cumplir rotando como arriba o **diversificando**
    (al menos 2 cultivos y el principal sin pasar del 75 %), **sin mejorantes**.
  - Las **plurianuales** (alfalfa, por ejemplo) cobran, pero no cuentan para el porcentaje que rota, salvo el año en
    que se implantan.
- **Siembra directa** (art. 37):
  - en al menos el **40 %** de cada tipo de tierra: no arar, sembrar sobre el rastrojo y mantenerlo todo el año, y
    **rotar en esa misma superficie**;
  - la comunidad autónoma puede permitir labor vertical excepcional.
- **Especies mejorantes (anexo XV)**:
  - **Leguminosas**: guisante, habas, altramuces, veza, yeros, algarrobas, titarros, almortas, alholva, alberjón,
    **alfalfa**, *Medicago*, esparceta, zulla, judías, **garbanzo**, **lenteja**, soja, veza vellosa, tréboles…
    - Se admiten mezclas en las que domine la leguminosa.
  - **Crucíferas**: **colza**, camelina, mostazas, rábano, nabo forrajero…
  - **Compuestas**: **girasol**, cártamo.
  - Además: **ajo** y adormidera.

#### Ecorrégimen de espacios de biodiversidad (art. 44)

- Hay que dejar espacios de biodiversidad equivalentes al:
  - **7 %** de lo declarado en secano;
  - **4 %** de lo declarado en regadío;
  - en explotaciones mixtas, **7 % del total**, repartido como se quiera.
- Cuentan:
  - lindes, setos, charcas, islas y otros elementos del paisaje;
  - **barbecho con cubierta** apta para la biodiversidad;
  - márgenes y franjas;
  - **zonas de no cosechado** de cereal, leguminosa u oleaginosa.
- Se aplican coeficientes de ponderación (anexo XVIII).
- En esos espacios **no se abona ni se trata**, salvo en el no cosechado.

#### Condicionalidad: BCAM 7 (RD 1049/2022, anexo II)

Obliga aunque no se pida ningún ecorrégimen. Se elige una de dos prácticas:

- **Rotación**:
  - cada año, al menos el **33 %** de la tierra de cultivo con un cultivo principal distinto al del año anterior;
  - **cada parcela tiene que cambiar de cultivo al menos una vez cada 3 años**;
  - el compromiso dura 3 años seguidos.
- **Diversificación**:
  - **de más de 10 ha hasta 30 ha**: al menos 2 cultivos, y el mayoritario no más del 75 %;
  - **más de 30 ha**: al menos 3 cultivos, el mayoritario no más del 75 % y los dos mayoritarios no más del 95 %.

Qué se considera **cultivo distinto**:

- cada **género** botánico (trigo, cebada y avena son distintos entre sí);
- en crucíferas, solanáceas, cucurbitáceas y el género *Vicia*, cada **especie**;
- el **barbecho** cuenta como un cultivo;
- la hierba u otros forrajes herbáceos, también;
- se tienen en cuenta los cultivos **principales** (los que hay en la parcela de mayo a julio).

Exenciones:

- explotaciones con **10 ha o menos** de tierra de cultivo;
- explotaciones con más del 75 % en forrajes, leguminosas o barbecho;
- superficies en ecológico.

Las explotaciones de **30 ha o menos** declaradas no tienen **controles ni penalizaciones de la BCAM 7**. Pero quien
pide el ecorrégimen de rotación o siembra directa no puede acogerse a las excepciones de la BCAM 7.

#### Flexibilización de Castilla y León para la campaña agrícola 2026/2027 (comprobada el 4/12/2026)

**Resolución de 28/9/2026 de la Dirección General de Política Agraria Comunitaria.** Leída en la copia auténtica
firmada (localizador `DNF3F9A8214CDF9GKG68L9`, verificable en `ae.jcyl.es/verDocumentos`). Declara toda la comunidad
zona de especial riesgo por el topillo campesino y aplica el art. 36.1.a).2.º y el art. 37.2 del RD 1048/2022:

- **Rotación**: basta con que el **25 %** de la superficie acogida cambie de cultivo, con los criterios de la BCAM 7.
- **El barbecho tras una leguminosa sí cuenta** para ese porcentaje.
- **Siembra directa**: se permite labor vertical que no voltee (cultivador, chísel o grada de discos pequeños),
  manteniendo el rastrojo todo el año.
- No cambia las mejorantes (10 %) ni las leguminosas (5 %, o 2,5 % en secano árido).

La campaña agrícola 2026/2027 es la que se declara en la **solicitud única de 2027**: el fichero de la Junta se
llama «ResolucionFlexibilidad2027».

### 2.2 Sin comprobar todavía

- **Si un recinto puede ir a la vez en rotación y en biodiversidad**: lo he dejado sin comprobar y hay que mirarlo en
  el RD. Mientras tanto, la app no permitirá las dos cosas en el mismo recinto.
- **Solicitud única de 2027**: fechas sin publicar. En 2026 fue del 1 de febrero al 30 de abril, ampliado al 15 de
  mayo.
- **Que Aldeaseca esté en la comarca agraria 3704 (Peñaranda)**: muy probable, pero hay que comprobarlo en la tabla
  de comarcas del MAPA.
- **Seguro**: es voluntario. El plan de 2027 está aprobado, pero no he encontrado subvenciones ni plazos por línea.

### 2.3 Lo que la app no hace

- **No presenta la PAC.** La solicitud la presenta el agricultor o su entidad en la aplicación de la Junta. La app
  ayuda a prepararla.
- Cada comprobación dirá **con qué reglas y de qué fecha** se ha hecho, por ejemplo «RD 1048/2022 consolidado a
  8/7/2026 + resolución de CyL de 2026/2027».
- Nada sale como «cumple» con una regla sin verificar: sale como «según la flexibilización de CyL, pendiente de
  confirmar».

## 3. Qué tenemos ya

- **Cuentas**: huella, Google, Facebook o correo. **Cada teléfono tiene su propia sesión**, así que lo de varios
  teléfonos ya funciona. Falta ver y cerrar las sesiones.
- **Recintos de Aldeaseca** (SIGPAC 2026, 898 recintos) con uso, superficie oficial y **coeficiente de regadío**.
  Ya se pueden guardar en una explotación.
- **Cultivos de campaña** (especie, variedad, secano o regadío, precedente, recintos), partes, cuaderno, PDF, CSV,
  trabajo sin conexión, versiones y conflictos.
- **App instalable** (`tiempo.html`: manifest, iconos y service worker): el patrón que se repite.

## 4. Diseño

### 4.1 Dónde vive

`infosalamanca.info/campo/`, como una página de entrada más del frontend (Vite), con su propio manifest y su service
worker limitado a `/campo/`. Al estar en el mismo dominio:

- la huella sigue valiendo, porque va ligada al dominio;
- la sesión es la misma que en el visor;
- el despliegue no cambia.

### 4.2 La pieza central: la tierra y su historial de cultivos

Para saber si una tierra rota hay que saber **qué tuvo el año anterior**, y para la BCAM 7, **los dos anteriores**.
Así que cada tierra guarda su **historial por campaña**:

| Campaña | Cultivo | Régimen | Ecorrégimen | Seguro | De dónde sale |
|---|---|---|---|---|---|
| 2025 | Trigo blando | Secano | Rotación | — | lo apunto yo (memoria o PAC de ese año) |
| 2026 | Cebada | Secano | Rotación | Sí | cultivo dado de alta en el cuaderno |
| **2027** | **(plan)** | | | | **lo que planifico** |

- Al empezar, se apuntan a mano **las dos campañas anteriores** de cada tierra. Es lo mínimo para comprobar la
  rotación y la regla de «cada 3 años». Si se puede, se copian de la solicitud de la PAC de esos años.
- A partir de entonces, la campaña pasada sale sola de los cultivos del cuaderno.

### 4.3 Catálogo de cultivos

Cada cultivo lleva lo que necesitan las reglas:

- nombre y código del producto de la solicitud única (si conseguimos el catálogo oficial);
- **familia, género y especie**, para decidir qué es «cultivo distinto» según la BCAM 7;
- marcas: **mejorante** y **leguminosa** (anexo XV), **plurianual**, **barbecho**, forraje.

Para empezar, los herbáceos de Aldeaseca y alrededores:

- cereales: trigo blando y duro, cebada, avena, centeno, triticale, maíz;
- leguminosas: guisante, veza, yeros, garbanzo, lenteja, alfalfa (plurianual);
- oleaginosas: girasol, colza;
- otros: remolacha, patata, barbecho (con cubierta o sin ella).

### 4.4 Pantallas (móvil primero, botones grandes, una decisión por pantalla)

1. **Entrar**: la pantalla de siempre.
2. **Mis tierras**: lista con nombre, pol/par/rec, hectáreas, si se puede regar y una línea por campaña: «2026
   Cebada → 2027 ¿?». Se añaden tierras con 📍 «Estoy aquí», tocándolas en el mapa o por polígono y parcela.
3. **Ficha de la tierra**: el recinto en el mapa, datos del SIGPAC, historial y **plan de 2027**.
4. **Plan de la tierra para 2027** (cada paso admite «no lo sé todavía»):
   1. **Cultivo**. Arriba, **lo que conviene en esta tierra**: «Aquí hubo cebada en 2026 y trigo en 2025. Para
      que rote, cualquier cosa menos cebada. Una leguminosa te sirve también para las mejorantes.» Si repite:
      «Esta tierra lleva el mismo cultivo desde 2025. La BCAM 7 obliga a cambiar al menos una vez cada 3 años.»
   2. **Secano o regadío**. Si el SIGPAC no da coeficiente de regadío, se explica. Si se elige regadío: «¿Tienes
      concesión de agua o comunidad de regantes?», y se recuerda que pide plan de abonado y apuntar riego y abonado.
   3. **Ecorrégimen**: ninguno, rotación con mejorantes, siembra directa o espacio de biodiversidad (barbecho con
      cubierta, margen, no cosechado). Cada opción lleva una frase con lo que exige.
   4. **Seguro**: no, sí o lo estoy pensando. Si es sí: línea o módulo, quién lo hace, fecha de la póliza y una fecha
      límite que apunto yo.
5. **Cómo va la campaña** (la explotación entera), con un semáforo:
   - **Rotación** (ecorrégimen): «Rota el 31 % del secano acogido. Hace falta el 50 % (25 % con la flexibilización
     de CyL, pendiente de confirmar).»
   - **Mejorantes**: «Hay 8 % y hacen falta 10 %: faltan **1,6 ha** de mejorante.»
   - **Leguminosas**: «Hay 3 % y hace falta 2,5 % (comarca árida de Peñaranda) ✔.»
   - **Siembra directa**: porcentaje sobre lo acogido y que esa superficie rote.
   - **Biodiversidad**: porcentaje de espacios frente al 7 % o 4 %.
   - **BCAM 7**: 33 % de rotación y «cada tierra cambia en 3 años», o diversificación (número de cultivos, 75 % y
     95 %). Además, si la explotación está exenta o no tiene controles por su tamaño.
   - **Qué haría falta**: «Te faltan 1,6 ha de mejorante. Tierras donde encajaría sin romper la rotación:
     La Hoya (2,1 ha, en 2026 trigo), El Prado (1,8 ha, en 2026 cebada)…»
   - Tierras sin decidir.
   - **Descargar el plan (PDF)**: una tabla por tierra con el cultivo de 2025, 2026 y 2027, régimen, ecorrégimen y
     seguro, más el resumen de porcentajes. Es para llevarlo a quien tramita la PAC.
6. **Cuaderno**: lo de ahora (partes, cuaderno, PDF), dentro de la app.

### 4.5 Datos

- **`cuaderno_planes`**: un documento por explotación y campaña PAC, con una línea por recinto:
  - `cultivoCatalogo`;
  - `regimen`, más `concesionAgua`;
  - `ecorregimen` (`rotacion`, `siembra_directa`, `biodiversidad` o `null`) y `espacioBiodiversidad` (tipo y
    superficie);
  - `seguro`;
  - `estado`;
  - `version`, `actualizadoPor` y `actualizadoEn`.
- **Historial**: las campañas anteriores apuntadas a mano van en el mismo documento, con `procedencia: 'declarado'`.
  Las que salen de los cultivos del cuaderno llevan `procedencia: 'cuaderno'`.
- **Reglas en un fichero versionado** (`backend/src/services/cuaderno/reglas/pac.js`):
  - porcentajes, comarcas de los anexos XIII y XVI, catálogo de mejorantes y regla de «cultivo distinto»;
  - cada regla con su artículo, fecha de la versión leída y estado («verificada» o «pendiente»);
  - las de CyL, aparte;
  - el cálculo es una función pura, con pruebas para cada caso del punto 2.
- **Del plan a los cultivos**: «Dar de alta los cultivos de 2027» crea los cultivos del cuaderno desde el plan
  (`crearCultivo`). El plan es lo previsto y el cultivo es lo hecho.

### 4.6 Varios teléfonos

- Cada línea del plan lleva `version`. Un cambio hecho sobre una versión antigua no pisa al otro: se enseñan las dos
  y se elige, igual que ya pasa con los partes.
- **Sin conexión**: los cambios se guardan en el teléfono y se envían al volver la red. La cola pasa de localStorage
  a IndexedDB.
- **Mis dispositivos**: sesiones abiertas (tipo de teléfono, última vez) y «Cerrar la sesión en ese teléfono».

## 5. Fases

| Fase | Qué se entrega | Cómo se prueba |
|---|---|---|
| **0. Comprobaciones** (unas horas) | Resolución de CyL de 2026/2027 en el BOCyL; comarca agraria de Aldeaseca; si un recinto puede ir en dos ecorregímenes; catálogo de productos de la solicitud única | Este documento, actualizado |
| **1. App y mis tierras** | `/campo/` instalable, entrar, mis tierras de Aldeaseca (las ya guardadas y añadir nuevas), historial de 2025 y 2026 a mano, mis dispositivos | Navegador a 390 px, instalar en Android, dos sesiones a la vez |
| **2. Reglas** | `reglas/pac.js` con el catálogo y el cálculo (ecorrégimen y BCAM 7) | Pruebas unitarias de cada caso: 50 % y 25 %, mejorantes 10 %, leguminosas 5 % y 2,5 %, barbecho tras leguminosa, plurianuales, ≤10 ha, BCAM 7 al 33 % y en 3 años, diversificación 75 % y 95 %, cultivo distinto por género y por especie (*Vicia*, crucíferas) |
| **3. Plan por tierra** | Asistente de 4 pasos con «lo que conviene aquí», `cuaderno_planes`, versiones, sin conexión | Pruebas del backend y del recorrido en el móvil; conflicto entre dos teléfonos |
| **4. Cómo va la campaña** | Semáforo, «qué haría falta» con tierras candidatas, PDF del plan | Pruebas con una explotación de ejemplo y revisión del PDF |
| **5. Del plan al cuaderno** | Dar de alta los cultivos desde el plan; el cuaderno dentro de la app | Recorrido completo |

Para la solicitud de 2027, que previsiblemente abre en febrero, hacen falta las fases 0 a 4.

## 6. Lo que queda por decidir

1. **Nombre y dirección**: «Mi campo» en `/campo/`, o el nombre que prefieras.
2. **Historial**: ¿tienes a mano los cultivos de 2025 y 2026 de cada tierra (la PAC de esos años)? Son necesarios
   para las comprobaciones.
3. **El visor**: ¿«Mi explotación» sigue también dentro del mapa, o se queda solo en la app nueva y el mapa enlaza a
   ella?

## Fuentes

- [RD 1048/2022, texto consolidado (BOE)](https://www.boe.es/buscar/act.php?id=BOE-A-2022-23048): arts. 32–37 y 44,
  anexos XIII, XV y XVI.
- [RD 1049/2022, texto consolidado (BOE)](https://www.boe.es/buscar/act.php?id=BOE-A-2022-23049): anexo II, BCAM 7.
- [CyL flexibiliza los ecorregímenes: rotación al 25 % (Agronews CyL, 29/9/2026)](https://www.agronewscastillayleon.com/castilla-leon-flexibiliza-ecorregimenes-pac-rotacion-25/)
- [¿Qué novedades hay en la PAC 2026? (Agrodigital)](https://www.agrodigital.com/2025/11/19/cambios-pac-2026/)
- [Plazo de la solicitud única de 2026 en CyL (ASAJA Salamanca)](https://www.asajacyl.com/salamanca/asaja-salamanca-informa/noticias/abierto-el-plazo-para-la-presentacion-de-solicitudes-unicas-de-la-pac-2026-en-castilla-y-leon)
- [Cuaderno digital voluntario (MAPA)](https://www.mapa.gob.es/es/prensa/ultimas-noticias/detalle_noticias/el-gobierno-aprueba-la-norma-que-establece-la-voluntariedad-del-cuaderno-digital-de-explotacion/85e7decb-3fc6-4b0e-899c-22dfee522c37)
- [Plan de Seguros Agrarios Combinados 2027 (MAPA)](https://www.mapa.gob.es/es/prensa/ultimas-noticias/detalle_noticias/el-gobierno-aprueba-el-plan-de-seguros-agrarios-combinados-para-2027-con-una-dotaci-n-de-315-millones-de-euros/cae0f0e1-773d-4707-a233-18af0c9cc374)
- [PAC post-2027: la propuesta (Comisión Europea)](https://agriculture.ec.europa.eu/media/news/next-chapter-cap-2025-07-17_es)
