// Service worker de Polyagent (ADR-0053). Il ne garde que la page et ses fichiers statiques, pour
// que l'application s'ouvre et dise « injoignable » hors ligne. Jamais les réponses de l'API, les
// flux temps réel, les aperçus ni l'appairage : ils viennent toujours du serveur.
const CACHE = 'polyagent-v4';
const SHELL = [
  '/',
  '/hors-ligne.html',
  '/manifest.webmanifest',
  '/icone.svg',
  '/icone-192.png',
  '/icone-512.png',
];
/** Chemins jamais gardés : ce qui vit sur le serveur. */
const LIVE = /^\/(api|ws|live|preview|replay|appairer)(\/|$)/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || LIVE.test(url.pathname)) {
    return;
  }
  // La page : du serveur d'abord (toujours à jour), la copie gardée ou « injoignable » sinon.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(async () => (await caches.match('/')) ?? caches.match('/hors-ligne.html')),
    );
    return;
  }
  // Les fichiers compilés ont un nom qui change avec leur contenu : la copie gardée suffit.
  if (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (kept) =>
          kept ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});

// Notifications (ADR-0053): « <agent> vous attend », nothing more. Always shown, even when
// Polyagent is in front: Safari on iPhone drops the subscription of a page that receives pushes
// without showing them. The tag replaces the earlier notice of the same agent.
self.addEventListener('push', (event) => {
  let notice = { title: 'Polyagent', body: 'Un agent vous attend', tag: 'polyagent', url: '/' };
  try {
    notice = { ...notice, ...event.data.json() };
  } catch {
    // An empty or unreadable message: the generic notice.
  }
  event.waitUntil(
    self.registration.showNotification(notice.title, {
      body: notice.body,
      tag: notice.tag,
      renotify: true,
      icon: '/icone-192.png',
      badge: '/icone-192.png',
      data: { url: notice.url },
    }),
  );
});

// Touching it opens Polyagent on that agent: the window already open if there is one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) return open.navigate(url).then((w) => (w ?? open).focus());
      return self.clients.openWindow(url);
    }),
  );
});
