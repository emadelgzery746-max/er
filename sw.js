const CACHE = 'er-study-v104';
const SHELL = ['./', './index.html', './styles.css', './app.js', './seed.js', './supabase.js', './vendor/supabase.js', './vendor/pdf/pdf.min.mjs', './vendor/pdf/pdf.worker.min.mjs',
  './manifest.json', './fonts/cairo-arabic.woff2', './fonts/cairo-latin.woff2',
  './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Navigation: network first so a redeploy lands, cache as the offline fallback.
   Everything else: serve from cache, refresh the copy in the background. */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== location.origin) return;
  if (/version\.json$/.test(new URL(req.url).pathname)) return; /* always live */
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('./index.html').then(hit => hit || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => {
    /* revalidate with the server so a new build is picked up, and fall back
       to the stored copy when offline */
    const net = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});

/* the page can ask the waiting worker to take over at once */
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });


/* tap on a system notification: open (or focus) the app on the messages screen */
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = (event.notification.data && event.notification.data.url) || './#/notices';
    event.waitUntil((async () => {
        const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const c of all) {
            if (c.url.indexOf(self.registration.scope) === 0) {
                try { await c.focus(); } catch (e) {}
                try { await c.navigate(new URL(target, self.registration.scope).href); } catch (e) {}
                return;
            }
        }
        await self.clients.openWindow(new URL(target, self.registration.scope).href);
    })());
});
