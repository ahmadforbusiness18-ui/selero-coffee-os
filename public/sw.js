const CACHE = 'selero-coffee-os-v10'
const APP_ROOT = new URL('./', self.registration.scope).href
const MANIFEST_URL = new URL('manifest.webmanifest', APP_ROOT).href
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([APP_ROOT, MANIFEST_URL]))))
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))))
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/rest/') || url.pathname.startsWith('/auth/')) return
  event.respondWith(fetch(event.request).then(response => { const copy = response.clone(); void caches.open(CACHE).then(cache => cache.put(event.request, copy)); return response }).catch(() => caches.match(event.request).then(cached => cached || caches.match(APP_ROOT)))
})

