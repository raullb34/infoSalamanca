# Prensa local

Los periódicos de la provincia son donde más se anuncian las fiestas, los conciertos y las actividades de los
pueblos. La web los lee para completar la agenda y la ficha de cada pueblo (`backend/src/services/prensa/`).

## Qué periódicos

Los que publican RSS (`feeds.js`): Noticias a Tiempo (Peñaranda), Salamanca al Día, La Gaceta de Salamanca,
Salamanca Hoy, La Crónica de Salamanca, Salamanca Diario, Vuelve Salamanca, Radio Guijuelo e i-bejar. Tribuna de
Salamanca no tiene RSS y El Norte de Castilla bloquea los robots. Para añadir uno, una línea en `feeds.js`.

Solo se usan el título, el resumen, la fecha, la imagen y el enlace que da el RSS. La web enseña el titular, el
periódico y la fecha, y enlaza a la noticia: no copia el texto.

## Qué se hace con cada noticia (cada 30 minutos)

1. **De qué pueblo es** (`towns.js`): los 362 nombres oficiales, con su mayúscula, con o sin artículo y las formas
   cortas de la prensa ("Peñaranda", "Villares", "Santa Marta"). Los nombres que también son palabras corrientes
   o apellidos ("Vecinos", "Pastores", "Valero"…) solo cuentan tras una preposición ("en Vecinos").
2. **Fuera** (`topics.js`): sucesos y tráfico, política y esquelas.
3. **¿Anuncia algo?** Las de los últimos 7 días que anuncian algo en el título (fiestas, conciertos, ferias,
   charlas, "acogerá", "este sábado"…) y no son crónicas se le pasan a la IA (`extract.js`, Groq con un modelo
   pequeño que no gasta el cupo del asistente; como mucho 150 al día, una cada 12 segundos y, si Groq corta por
   ir deprisa, se espera un minuto y se reintenta una vez). La IA devuelve los eventos con fecha, hora, lugar y
   tipo; se comprueba que la fecha sea válida y no anterior a la noticia y que el pueblo sea de la provincia y lo
   nombre la noticia. Fuera lo que no es un acto para el público (`lowValue` en `extract.js`): reuniones y
   asambleas, encuentros solo para profesionales, misas, rodajes, plazos de inscripción, programas de varias
   semanas sin un acto concreto. Los cursos, talleres y ferias (también las de empleo) sí entran. El bibliobús
   tampoco entra como evento: el pueblo tiene su tarjeta "🚌 El bibliobús viene dentro de N días", con el
   calendario oficial de la Junta.
4. **Sin repetidos**: cuando varios periódicos cuentan lo mismo, sale una vez (lo de la noticia publicada antes).
   Son el mismo si son del mismo pueblo, del mismo día (o uno es un ciclo corto que lo incluye) y comparten las
   palabras que importan; también el resumen de un periódico frente a los actos sueltos de otro (`dedupe` en
   `index.js`). El filtro y la fusión se aplican al leer: valen también para lo ya analizado.
5. **Dónde sale**:
   - Los eventos, en la agenda (Espectáculos, Exposiciones, Charlas, talleres y lecturas) y en el pueblo, con el
     nombre del periódico y el enlace a la noticia. Si una agenda oficial ya tiene el mismo evento, manda la oficial.
   - **Carteles** (`services/prensa/carteles.js`): de cada noticia con eventos, del tipo que sean (fiestas,
     matanzas, castañadas, conciertos, ferias…), se abre la página y se miran las imágenes del cuerpo, no solo la
     del RSS (que casi siempre es una foto). Cada imagen se mide: proporción (los carteles son verticales, de
     folio: alto/ancho ≈ 1,41), entropía (diseño plano ≈ 4–5,5 frente a fotografía ≈ 7–7,5), el pie o el nombre
     del fichero («cartel», «programa», imagen de WhatsApp) y si la noticia habla del cartel. Las dudosas se le
     preguntan a la IA con visión de Groq (`PRENSA_VISION_MODEL`, por defecto `qwen/qwen3.8-27b`; `off` para no
     usarla). Si hay cartel, se propone en `/admin/carteles.html` ligado a su evento (título, tipo y fechas) y con el
     porqué; no se publica hasta aprobarlo.
   - Los carteles aprobados de eventos que no han pasado salen en el botón **«🎨 Carteles»** (el primero de la barra
     de categorías, con su número; enlace directo `/?carteles`) y en la ficha de su pueblo («🎨 Carteles»).
     En "🎉 Fiestas" del pueblo solo sale un cartel que no sea de otro evento (el de la matanza no es el de las
     fiestas patronales).
   - `scripts/carteles-revisar.js [--aplicar]` liga los carteles de prensa ya aprobados a su evento y, si el cartel
     de verdad de la noticia no es la imagen aprobada, lo propone como pendiente.
   - Las noticias de cada pueblo (las que lo nombran en el título), en su ficha: "📰 En la prensa".

Lo analizado se guarda en `uploads/posters/prensa/noticias.json` (el volumen de los carteles), para no repetir
llamadas a la IA al reiniciar; las noticias se olvidan a los 60 días. En el panel, **Inicio** dice cuántas noticias
hay, cuántos eventos y cuántas llamadas a la IA lleva el día.

Pruebas: `backend/test/prensa/prensa.test.js` (sin red ni IA).
