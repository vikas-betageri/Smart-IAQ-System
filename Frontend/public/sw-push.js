// Web Push & Notification click handler imported by Workbox generated Service Worker

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Smart IAQ Air Alert',
    body: 'Indoor air quality threshold exceeded on your paired monitor.',
    tag: 'smart-iaq-alert',
    url: '/?view=alerts',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || '/pwa-192x192.png',
      badge: payload.badge || '/pwa-192x192.png',
      tag: payload.tag || 'smart-iaq-alert',
      renotify: true,
      requireInteraction: payload.severity === 'high',
      vibrate: [200, 100, 200],
      data: {
        url: payload.url || '/?view=alerts',
        alertId: payload.alertId || null,
        deviceId: payload.deviceId || null,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/?view=alerts';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client && client.url.includes(self.location.origin)) {
          client.postMessage({ type: 'OPEN_ALERTS_VIEW', data: event.notification.data || {} });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
