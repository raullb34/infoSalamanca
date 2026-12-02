// Datos públicos de la web que salen del .env (nada aquí es secreto):
//   GET /api/sitio          → responsable y contacto (para la política de privacidad) y los anuncios, si los hay
//   GET /api/sitio/ads.txt  → el ads.txt de AdSense (nginx lo sirve en /ads.txt)
// Los anuncios solo salen con ADSENSE_CLIENT (ca-pub-…) y el id de cada bloque (ADSENSE_SLOT_FICHA,
// ADSENSE_SLOT_CARTELES): sin ellos, la web no carga nada de Google.
const express = require('express')

const CLIENT = /^ca-pub-\d{10,20}$/
const SLOT = /^\d{6,12}$/

function anuncios(env = process.env) {
  const client = String(env.ADSENSE_CLIENT || '').trim()
  if (!CLIENT.test(client)) return null
  const slots = {}
  for (const [k, v] of Object.entries({ ficha: env.ADSENSE_SLOT_FICHA, carteles: env.ADSENSE_SLOT_CARTELES })) {
    if (SLOT.test(String(v || '').trim())) slots[k] = String(v).trim()
  }
  return { client, slots }
}

function adsTxt(env = process.env) {
  const a = anuncios(env)
  // f08c47fec0942fa0: el identificador de Google en ads.txt (el mismo para todos)
  return a ? `google.com, ${a.client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` : null
}

function createRouter({ env = process.env } = {}) {
  const router = express.Router()
  router.get('/sitio', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300')
    res.json({
      responsable: String(env.NEWSLETTER_RESPONSABLE || '').trim() || null,
      contacto: String(env.NEWSLETTER_CONTACTO || '').trim() || null,
      anuncios: anuncios(env)
    })
  })
  router.get('/sitio/ads.txt', (req, res) => {
    const txt = adsTxt(env)
    if (!txt) return res.status(404).type('text/plain').send('')
    res.set('Cache-Control', 'public, max-age=3600').type('text/plain').send(txt)
  })
  return router
}

module.exports = createRouter()
module.exports.createRouter = createRouter
module.exports._test = { anuncios, adsTxt }
