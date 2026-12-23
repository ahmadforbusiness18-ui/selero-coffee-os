const CACHE = 'selero-coffee-os-v13'
const APP_ROOT = new URL('./', self.registration.scope).href
const MANIFEST_URL = new URL('manifest.webmanifest', APP_ROOT).href
self.addEventListener('install', event => event.waitUntil(Promise.all([caches.open(CACHE).then(cache => cache.addAll([APP_ROOT, MANIFEST_URL])), self.skipWaiting()])))
self.addEventListener('activate', event => event.waitUntil(Promise.all([caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))), self.clients.claim()])))
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/rest/') || url.pathname.startsWith('/auth/')) return
  event.respondWith(fetch(event.request).then(response => { const copy = response.clone(); void caches.open(CACHE).then(cache => cache.put(event.request, copy)); return response }).catch(() => caches.match(event.request).then(cached => cached || caches.match(APP_ROOT)))
})
self.addEventListener('push', event => {
  let payload = {}
  try { payload = event.data ? event.data.json() : {} } catch { payload = { body: event.data?.text() || '' } }
  const title = payload.title || 'SELERO COFFEE'
  const options = {
    body: payload.body || 'Ada pembaruan baru untuk usaha Anda.',
    icon: new URL('icons/icon-192.png', APP_ROOT).href,
    badge: new URL('icons/icon-192.png', APP_ROOT).href,
    tag: payload.tag || 'selero-business-update',
    data: { url: payload.url || APP_ROOT },
    renotify: true,
  }
  event.waitUntil(self.registration.showNotification(title, options))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = event.notification.data?.url || APP_ROOT
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    for (const client of windows) if (client.url.startsWith(APP_ROOT) && 'focus' in client) return client.focus()
    return clients.openWindow(target)
  }))
})

