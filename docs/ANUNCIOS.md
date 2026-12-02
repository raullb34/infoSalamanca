# Anuncios (Google AdSense)

Pocos y donde no estorban: un bloque al final de la ficha del pueblo y otro al pie de la galería de carteles,
siempre con la etiqueta «Publicidad». Nada en el mapa, el asistente, el cuaderno ni el panel de administración.

Sin configurar, la web no carga nada de Google. El script de AdSense solo se pide cuando el bloque va a verse, y si
Google no tiene anuncio para él (o hay un bloqueador), el bloque desaparece sin dejar hueco (`AdSlot.vue`).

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
4. Cuando AdSense apruebe el sitio: «Anuncios» → «Por bloque de anuncios» → dos bloques **de display**
   adaptables («Ficha del pueblo» y «Carteles»), y su id (el número de `data-ad-slot`) al `.env`:
   ```
   ADSENSE_SLOT_FICHA=1234567890
   ADSENSE_SLOT_CARTELES=1234567890
   ```
   y otra vez `docker compose up -d backend`. No hace falta volver a construir el frontend.

No activar los «anuncios automáticos» de AdSense: los pone donde quiere y en la cantidad que quiere.

Nada de esto es secreto (el id de cliente sale en cada página), pero va en el `.env` para no atar el repositorio a
una cuenta.
