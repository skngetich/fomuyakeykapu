// Replaces the old app's service worker on its old addresses. It installs at
// once, deletes every cache the old app kept, unregisters itself and reloads
// open pages, which then show the "moved" page from the network. Saved games
// (localStorage) are left alone so that page can move them to the new address.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) await caches.delete(k);
      await self.registration.unregister();
      for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
    })(),
  );
});
