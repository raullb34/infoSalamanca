// Redacción de respuestas con Groq (API compatible con la de OpenAI).
// GROQ_API_KEY en el .env del servidor; GROQ_MODELS (lista separada por comas) opcional, o GROQ_MODEL y
// GROQ_FALLBACK_MODEL como antes.
// Si no hay clave, se acaba el cupo o falla, lanza un error y el asistente responde por plantilla.
//
// El cupo gratuito de Groq es de 8.000 tokens por minuto POR MODELO (dic. 2026), y una pregunta del asistente gasta
// unos 2.000–3.500: con un solo modelo caben dos o tres preguntas por minuto en toda la web. Por eso se reparten
// entre varios modelos y, cuando uno dice 429, se deja descansar lo que pide Groq en vez de volver a llamarlo.
const axios = require('axios')

const URL = 'https://api.groq.com/openai/v1/chat/completions'
// Los modelos de Groq cambian: en nov. 2026 ya no están los Llama 3.x (404)
const MODELS = () => (process.env.GROQ_MODELS
  ? process.env.GROQ_MODELS.split(',').map(s => s.trim()).filter(Boolean)
  // gpt-oss-20b, el último: la prensa también lo usa (services/prensa/extract.js) y le gasta el cupo cada media hora
  : [process.env.GROQ_MODEL || 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', process.env.GROQ_FALLBACK_MODEL || 'openai/gpt-oss-20b'])

const enabled = () => !!process.env.GROQ_API_KEY

// Modelos sin cupo: hasta cuándo no se les llama (ms)
const resting = new Map()
// "32.9s", "1m26.4s", "262ms" → ms
function parseReset(v) {
  if (!v) return null
  const s = String(v)
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s) * 1000 // retry-after en segundos
  let ms = 0
  for (const [, n, u] of s.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) ms += Number(n) * { ms: 1, s: 1000, m: 60000, h: 3600000 }[u]
  return ms || null
}

// maxTokens incluye el razonamiento de los modelos gpt-oss (se les pide poco). models: otros modelos en vez de los
// del asistente (la prensa usa uno pequeño, que en Groq tiene su propio cupo y no gasta el del asistente)
async function complete(messages, { maxTokens = 1500, temperature = 0.2, models = null, now = Date.now } = {}) {
  if (!enabled()) throw new Error('Sin GROQ_API_KEY')
  let lastError
  const list = [...new Set(models || MODELS())]
  // Primero los que tienen cupo; si todos descansan, se prueba igualmente el que antes vuelva
  const order = [...list.filter(m => !(resting.get(m) > now())), ...list.filter(m => resting.get(m) > now()).sort((a, b) => resting.get(a) - resting.get(b))]
  for (const model of order) {
    if (resting.get(model) > now() && order.indexOf(model) > 0) continue
    try {
      const body = { model, messages, temperature, max_tokens: maxTokens }
      if (/gpt-oss/.test(model)) body.reasoning_effort = 'low'
      if (/qwen3/.test(model)) body.reasoning_effort = 'none'
      const { data } = await axios.post(URL, body, {
        timeout: 25000,
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' }
      })
      const text = data?.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
      if (text) return { text, model }
      lastError = new Error('Respuesta vacía')
    } catch (err) {
      const status = err.response?.status
      lastError = new Error(`Groq ${model}: ${status || err.code || err.message}`)
      if (status === 429) {
        const h = err.response.headers || {}
        const wait = parseReset(h['retry-after']) || parseReset(h['x-ratelimit-reset-tokens']) || 20000
        resting.set(model, now() + Math.min(wait, 10 * 60000))
      }
      // Sin cupo, modelo retirado o error del servicio: probar el siguiente modelo; clave mala: parar
      if (status === 401 || status === 403) break
    }
  }
  throw lastError
}

module.exports = { complete, enabled, _test: { parseReset, resting } }
