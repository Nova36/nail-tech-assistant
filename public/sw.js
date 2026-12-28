/* Nail Tech Assistant Web Push service worker. */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Nail Tech Assistant';
  const options = {
    body: data.body || 'There is an update waiting in the studio.',
    tag: data.tag || 'nail-tech-assistant',
    data: { url: data.url || '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requestedUrl = event.notification.data?.url || '/';
  const targetUrl = new URL(requestedUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (new URL(client.url).origin !== self.location.origin) continue;
          if ('focus' in client) {
            return client.focus().then(() => {
              if ('navigate' in client && client.url !== targetUrl) {
                return client.navigate(targetUrl);
              }
              return undefined;
            });
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
