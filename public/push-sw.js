/* Thông báo đẩy: loaded into the service worker (workbox importScripts). The server sends
   { title, body, url, tag } (src/account/pushProtocol.ts PushMessage). */
self.addEventListener('push', (event) => {
  let msg = {}
  try {
    msg = event.data ? event.data.json() : {}
  } catch {
    msg = {}
  }
  const title = typeof msg.title === 'string' ? msg.title : 'Kotoba'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof msg.body === 'string' ? msg.body : '',
      tag: typeof msg.tag === 'string' ? msg.tag : 'kotoba',
      icon: 'icons/pwa-192x192.png',
      badge: 'icons/pwa-192x192.png',
      data: { url: typeof msg.url === 'string' ? msg.url : '#/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '#/', self.registration.scope).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of windows) {
        if (w.url.startsWith(self.registration.scope) && 'focus' in w) {
          await w.focus()
          if ('navigate' in w) await w.navigate(target).catch(() => undefined)
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
