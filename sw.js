// Kickwise offline cache: app shell cache-first, data network-first.
const C = "kickwise-v6", SHELL = ["./", "index.html", "core.js", "fitworker.js", "app.js", "manifest.json", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  if (/data\.json$|app\.js$|core\.js$|fitworker\.js$|index\.html$|\/$/.test(u.pathname)) e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
  else e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
