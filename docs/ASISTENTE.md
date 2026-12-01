# Asistente (SaLLMantino)

`POST /api/chat` (`backend/src/routes/asistente.js`). Para cada pregunta:

1. **Respuesta fija** para saludos y agradecimientos (sin buscar ni gastar el modelo).
2. **Pueblos** que nombra (`services/rag/towns.js`). En "¿y sus fiestas?", los de la pregunta anterior.
3. **Temas** (`detectIntents` en `services/rag/liveData.js`): el tiempo, fiestas, agenda, ciencia, bibliobús, lonja, cine,
   carteles, distancias y rutas culturales. En "¿y mañana?" o "¿y en Béjar?", los de la pregunta anterior.
4. **Cuándo** (`services/rag/cuando.js`): hoy, mañana, este fin de semana, esta semana, este mes, "en diciembre", "el
   sábado". Con eso se filtran la agenda y la previsión, y el prompt dice qué días son "este fin de semana".
5. **Datos en directo** de cada tema y **búsqueda en el índice** (historia, patrimonio, fiestas y Tierra de Sabor, en
   SQLite FTS5).
6. **Reparto de los 8 huecos.** Se reparten por turnos entre los temas, para que la agenda no tape a la ciencia. Luego
   va el índice, que no entra con temas de datos (el tiempo, la lonja…) y entra poco si no se nombra pueblo.
7. **Redacción con Groq** (`services/rag/llm.js`). Si falla, la respuesta es una plantilla con los fragmentos.

La agenda entiende temas que la gente pregunta así, sin decir "agenda": matanza, castañada, belén, mercadillo, Navidad,
concierto… Va antes lo de un día que lo que dura semanas. Si no hay nada, lo dice.

## Cupo de Groq

El plan gratuito da **8.000 tokens por minuto por modelo**, y una pregunta gasta unos 2.000. Por eso:

- se reparten entre `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` y `openai/gpt-oss-20b` (este, el último, porque la
  prensa también lo usa);
- el modelo que contesta 429 descansa lo que pide Groq;
- los fragmentos son cortos.

Para cambiar los modelos, `GROQ_MODELS=a,b,c` en el `.env`. Si se queda corto, el plan de pago de Groq sube el límite.

## Banco de pruebas

`test/asistente/banco/casos.json` tiene unas 46 preguntas como las haría la gente, con lo que la respuesta debe decir y
lo que no. Las de fechas (matanzas, fin de semana) hay que revisarlas cada temporada.

```
docker compose exec backend node scripts/asistente-banco.js            # todas, contra el backend del contenedor
docker compose exec backend node scripts/asistente-banco.js --cat agenda --pausa 5000
```

Imprime ✓/✗ por pregunta y deja las respuestas en `test/asistente/banco/ultima.json` para leerlas: que pase la
comprobación no quiere decir que la respuesta sea buena. Gasta una llamada a Groq por pregunta.

El 1 de diciembre de 2026, el asistente que había en producción sacaba **16 de 46**: Groq sin cupo; nada de matanzas,
lonja ni cine; la agenda tapaba la ciencia; no entendía «¿y mañana?» ni «helar». Con estos cambios, en el mismo servidor,
saca **43 de 46**, y las tres que fallan son detalles ya corregidos.

Pruebas sin red: `test/asistente/asistente.test.js`.
