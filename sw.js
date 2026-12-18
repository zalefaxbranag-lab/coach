const CACHE = "coach-v6";
const FONTS = ["BarlowCondensed-500", "BarlowCondensed-600", "BarlowCondensed-700", "BarlowCondensed-700i", "BarlowCondensed-800", "BarlowCondensed-800i", "Figtree-400-800"].map(f => `fonts/${f}.woff2`);
const FILES = ["./", "index.html", "app.js", "data.js", "plan.enc", "manifest.json", "icon-180.png", "icon-512.png", ...FONTS];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
// Polices : cache d'abord. Le reste : réseau d'abord (mises à jour), cache si hors ligne.
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.includes("/fonts/")) { e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))); return; }
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error()))));
});
