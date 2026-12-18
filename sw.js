// Kickwise offline cache.
// App files: network first (bypassing the browser's HTTP cache), cached copy if slow (2.5 s) or offline.
// data.json: cached copy if it is under 30 minutes old, otherwise the network (cached copy if offline or after 8 s).
// Team logos and player photos: cached after first view. Download page and APK: never cached.
const C = "kickwise-v19", IMG = "kickwise-img", SHELL = ["./", "index.html", "core.js", "fitworker.js", "app.js", "data.json", "manifest.json", "icon-192.png", "icon-512.png", "privacy.html"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const put = (req, r, name) => { if (r && (r.ok || r.type === "opaque")) { const cp = r.clone(); caches.open(name || C).then(c => c.put(req, cp)) } return r };
const fresh = req => fetch(req.mode === "navigate" ? req : new Request(req, { cache: "no-cache" }));
// race the network against a timeout; fall back to the cached copy
const netFirst = (req, ms) => new Promise(res => {
  let done = false; const fin = r => { if (!done && r) { done = true; res(r) } };
  const cached = () => caches.match(req, { ignoreSearch: true });
  const t = setTimeout(() => cached().then(fin), ms);
  fresh(req).then(r => { if (r.ok) { put(req, r); clearTimeout(t); fin(r) } else cached().then(c => fin(c || r)) })
    .catch(() => { clearTimeout(t); cached().then(c => fin(c || Response.error())) });
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.hostname === "a.espncdn.com") { e.respondWith(caches.open(IMG).then(c => c.match(req).then(r => r || fetch(req).then(x => put(req, x, IMG)))).catch(() => fetch(req))); return }
  if (u.origin !== location.origin) return;
  // installer files and the download page are never cached, so a new app version is always what's served
  if (/\.apk$|download\.html$|version\.json$/.test(u.pathname)) return;
  if (/data\.json$/.test(u.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => {
      const age = hit ? Date.now() - Date.parse(hit.headers.get("date") || 0) : Infinity;
      if (hit && age < 30 * 60e3) return hit;
      return hit ? netFirst(req, 8000) : fresh(req).then(r => put(req, r));
    }));
    return;
  }
  if (req.mode === "navigate" || /app\.js$|core\.js$|fitworker\.js$|sw\.js$|index\.html$|\/$/.test(u.pathname)) { e.respondWith(netFirst(req, 2500)); return }
  e.respondWith(caches.match(req).then(r => r || fetch(req).then(x => put(req, x))));
});
