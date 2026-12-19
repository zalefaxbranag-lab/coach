const CACHE = "coach-v10";
const FONTS = ["BarlowCondensed-500", "BarlowCondensed-600", "BarlowCondensed-700", "BarlowCondensed-700i", "BarlowCondensed-800", "BarlowCondensed-800i", "Figtree-400-800"].map(f => `fonts/${f}.woff2`);
const FILES = ["index.html", "app.js", "data.js", "plan.enc", "manifest.json", "icon-180.png", "icon-512.png", "vendor/anthropic.js", ...FONTS];
const CORE = ["index.html", "app.js", "data.js", "plan.enc"];
// cache: "reload" : on passe outre le cache HTTP (10 min sur GitHub Pages), sinon une nouvelle version pourrait garder d'anciens fichiers.
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Ouverture toujours depuis le cache : instantanée, même sans réseau ou avec une seule barre en sous-sol.
// Les fichiers d'une version sont servis ensemble, jamais un mélange ancien/nouveau.
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = e.request.mode === "navigate" ? await c.match("index.html") : await c.match(e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
// Mises à jour : l'app demande une vérification à l'ouverture et au retour. Si un fichier a changé sur le serveur, toute la
// nouvelle version est mise en cache d'un coup, puis l'app se recharge dès que c'est sans risque (rien en cours de saisie).
let checking = null;
async function check() {
  const fresh = await Promise.all(CORE.map(f => fetch(f, { cache: "no-cache" }).then(r => r.ok ? r : Promise.reject(new Error(f)))));
  const c = await caches.open(CACHE); let changed = false;
  for (let i = 0; i < CORE.length; i++) { const old = await c.match(CORE[i]); if (!old || await fresh[i].clone().text() !== await old.text()) changed = true; }
  if (changed) await Promise.all(CORE.map((f, i) => c.put(f, fresh[i])));
  return changed;
}
self.addEventListener("message", e => {
  if (e.data !== "check") return;
  checking ||= check().catch(() => false).finally(() => { checking = null; });
  e.waitUntil(checking.then(changed => { if (changed) e.source?.postMessage("updated"); }));
});
