# Anuncios (Google AdSense)

Pocos y solo donde se lee: un bloque en la página de cada pueblo (`/pueblo/la-alberca`, `backend/src/routes/pueblo.js`),
después de los dos primeros apartados y con la etiqueta «Publicidad». Nada en el mapa, las fichas, la galería de
carteles, el juego, el asistente, el cuaderno ni el panel de administración.

El 22 de diciembre de 2026 AdSense rechazó el sitio por «anuncios en pantallas sin contenido del editor» y «contenido
de poco valor»: la web era un mapa sin apenas texto. Por eso los anuncios salieron del mapa y están esas páginas. No
pedir otra revisión hasta que Google las haya indexado (Search Console → Páginas).

Sin configurar, la web no carga nada de Google. El script de AdSense solo se pide cuando el bloque va a verse, y si
Google no tiene anuncio para él (o hay un bloqueador), el bloque desaparece sin dejar hueco.

## Activarlo

1. **Alta en AdSense** (adsense.google.com) con el sitio `infosalamanca.info`. Para la revisión hace falta:
   - la política de privacidad, en `/privacidad.html` (enlazada desde cada anuncio). Toma el responsable y el
     contacto de `NEWSLETTER_RESPONSABLE` y `NEWSLETTER_CONTACTO` del `.env`;
   - el `ads.txt`, que sirve el backend en `/ads.txt` en cuanto está `ADSENSE_CLIENT` (paso 3).
2. **Consentimiento (obligatorio en la UE)**: en AdSense, «Privacidad y mensajes» → «Reglamento europeo» → crear
   el mensaje de consentimiento de Google para el sitio y publicarlo. Es gratis, está certificado por Google y lo
   muestra el propio script de AdSense: no hay que tocar el código.
3. **En el `.env` del servidor**:
   ```
   ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX
   ```
   y `docker compose up -d backend`. Con eso ya se sirve el `ads.txt` y AdSense puede verificar el sitio.
4. Cuando AdSense apruebe el sitio: «Anuncios» → «Por bloque de anuncios» → un bloque **de display**
   adaptable («Página del pueblo»), y su id (el número de `data-ad-slot`) al `.env`:
   ```
   ADSENSE_SLOT_PUEBLO=1234567890
   ```
   y otra vez `docker compose up -d backend`. No hace falta volver a construir el frontend.

No activar los «anuncios automáticos» de AdSense: los pone donde quiere y en la cantidad que quiere.

Nada de esto es secreto (el id de cliente sale en cada página), pero va en el `.env` para no atar el repositorio a
una cuenta.
