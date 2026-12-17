// Kickwise offline cache. App files: network first (2.5 s), cache if slow or offline.
// data.json: served from cache at once (instant open, works offline), refreshed in the background.
// Team logos and player photos: cached after first view.
const C = "kickwise-v10", IMG = "kickwise-img", SHELL = ["./", "index.html", "core.js", "fitworker.js", "app.js", "data.json", "manifest.json", "icon-192.png", "icon-512.png", "privacy.html"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const put = (req, r, name) => { if (r && (r.ok || r.type === "opaque")) { const cp = r.clone(); caches.open(name || C).then(c => c.put(req, cp)) } return r };
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.hostname === "a.espncdn.com") { e.respondWith(caches.open(IMG).then(c => c.match(e.request).then(r => r || fetch(e.request).then(x => put(e.request, x, IMG))))); return }
  if (u.origin !== location.origin) return;
  if (/data\.json$/.test(u.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => { const net = fetch(e.request).then(r => put(e.request, r)); if (hit) { e.waitUntil(net.catch(() => {})); return hit } return net }));
    return;
  }
  if (/app\.js$|core\.js$|fitworker\.js$|index\.html$|\/$/.test(u.pathname)) {
    e.respondWith(new Promise(res => { let done = false; const t = setTimeout(() => caches.match(e.request, { ignoreSearch: true }).then(r => { if (r && !done) { done = true; res(r) } }), 2500);
      fetch(e.request).then(r => { put(e.request, r); clearTimeout(t); if (!done) { done = true; res(r) } }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => { if (!done) { done = true; res(r || Response.error()) } })) }));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(x => put(e.request, x))));
});
