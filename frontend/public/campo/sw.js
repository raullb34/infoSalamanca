// Service worker de «Mi campo» (/campo/). Solo para esta app:
//  - la página y sus ficheros se guardan para abrir sin conexión (los de /assets/ llevan su huella en el nombre);
//  - los datos (/api/cuaderno/… de lectura) van siempre a la red y, si no hay, se sirve lo último guardado con la
//    cabecera x-offline: 1 para que la app lo diga. Las escrituras nunca pasan por aquí: sin red, no se guardan.
// Al cambiar CACHE se borra la versión anterior.
const CACHE = 'campo-v1'
const SHELL = ['/campo/', '/icons/campo-192.png', '/campo/manifest.webmanifest']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('campo-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})

async function networkFirst(request, { markOffline = false } = {}) {
  const cache = await caches.open(CACHE)
  try {
    const res = await fetch(request, { cache: 'no-cache' })
    if (res.ok) cache.put(request, res.clone())
    return res
  } catch (err) {
    const hit = await cache.match(request)
    if (!hit) throw err
    if (!markOffline) return hit
    const headers = new Headers(hit.headers)
    headers.set('x-offline', '1')
    return new Response(await hit.blob(), { status: hit.status, headers })
  }
}
async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok) cache.put(request, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (url.pathname === '/campo/' || url.pathname === '/campo/index.html') e.respondWith(networkFirst(new Request('/campo/')))
  else if (url.pathname.startsWith('/assets/')) e.respondWith(cacheFirst(e.request))
  else if (url.pathname.startsWith('/data/sigpac/')) e.respondWith(networkFirst(e.request))
  else if (url.pathname.startsWith('/api/cuaderno/')) e.respondWith(networkFirst(e.request, { markOffline: true }))
})
