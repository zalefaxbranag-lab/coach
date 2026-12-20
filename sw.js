const CACHE = "coach-v15";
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

/* ---------- Notifications ---------- */
// Le relais envoie à l'heure le texte que l'app a préparé et chiffré pour ce téléphone ; iOS le déchiffre et le donne ici.
// Juste avant de l'afficher : ta récup du matin (montre), la pesée déjà arrivée, une séance pas notée qui change la suite.
// iOS exige une notification à chaque envoi : quoi qu'il arrive, il y en a une.
const GAR_URL = "https://otyavxlxfswmchnmtyno.supabase.co/functions/v1/coach-garmin";
const KV = { p: null,
  db() { return this.p ||= new Promise((ok, ko) => { const r = indexedDB.open("coach-sw", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); KV.p = null; }; d.onclose = () => { KV.p = null; }; ok(d); }; r.onerror = () => { KV.p = null; ko(r.error); }; }); },
  async run(mode, f) { const d = await this.db(); return new Promise((ok, ko) => { try { const t = d.transaction("kv", mode), q = f(t.objectStore("kv")); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => ko(t.error); } catch (e) { KV.p = null; ko(e); } }); },
  get(k) { return this.run("readonly", s => s.get(k)); },
  set(k, v) { return this.run("readwrite", s => s.put(v, k)); } };
const isO = v => v && typeof v === "object" && !Array.isArray(v);
const pad = n => String(n).padStart(2, "0");
const hm = s => { const [h, m] = String(s || "0:0").split(":"); return (+h || 0) * 60 + (+m || 0); };
const gN = v => { if (v == null || v === "" || typeof v === "boolean") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const gP = v => { const n = gN(v); return n != null && n > 0 ? n : null; };
const gI = v => { const n = gP(v); return n == null ? null : Math.round(n); };
// Mêmes lectures d'horodatage que l'app (GMT → heure du téléphone ; « local » de Garmin = heure locale écrite en UTC).
function gTs(v) {
  if (typeof v === "string" && /^\d{11,14}$/.test(v.trim())) v = +v;
  if (typeof v === "number") return v > 0 ? v : NaN;
  const m = typeof v === "string" && v.trim().match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?(?:\.\d+)?\s*(Z|[+-]\d\d:?\d\d)?$/i); if (!m) return NaN;
  let t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (m[7] && !/z/i.test(m[7])) { const z = m[7].replace(":", ""); t -= (z[0] === "-" ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(3, 5)) * 60000; }
  return t;
}
const gLocHM = v => { if (typeof v === "string" && /^\d{11,14}$/.test(v.trim())) v = +v; if (typeof v === "number" && v > 0) { const d = new Date(v); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); } const m = typeof v === "string" && v.trim().match(/^\d{4}-\d\d-\d\d[T ](\d\d):(\d\d)/); return m ? m[1] + ":" + m[2] : null; };
const gHM = (gmt, loc) => { const t = gTs(gmt); if (t > 0) { const d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); } return gLocHM(loc); };
const hDur = s => { const m = Math.round(s / 60); return `${Math.floor(m / 60)} h ${pad(m % 60)}`; };
const HRV_FR = { BALANCED: "équilibrée", UNBALANCED: "déséquilibrée", LOW: "basse", POOR: "faible" };
const arr = v => Array.isArray(v) ? v : [];
// Récup du jour k : même calcul que l'app (sommeil, VFC, FC au repos face à ta normale, Body Battery au réveil ; 2 signaux au moins).
function recOf(j, k, base) {
  const day = arr(j.days?.data ?? j.days).find(x => x?.calendarDate === k) || {}, sl = arr(j.sleep).find(x => x?.calendarDate === k), hv = arr(j.hrv?.hrvSummaries).find(x => x?.calendarDate === k);
  let pts = 0, n = 0; const why = [], sig = (lvl, t) => { n++; pts += lvl; if (lvl) why.push(t); };
  const s = gN(sl?.sleepTimeSeconds), w = s && s >= 600 ? gHM(sl.sleepEndTimestampGMT, sl.sleepEndTimestampLocal) : null;
  if (s && s >= 600) sig(s < 6 * 3600 ? 2 : s < 7 * 3600 ? 1 : 0, `sommeil ${hDur(s)}`);
  const st = typeof hv?.status === "string" ? hv.status.toUpperCase() : null;
  if (HRV_FR[st]) sig(/LOW|POOR/.test(st) ? 2 : st === "UNBALANCED" ? 1 : 0, `VFC ${HRV_FR[st]}`);
  const rhr = gI(day.heartRate?.restingValue), b = gP(base);
  if (rhr && b) sig(rhr >= b + 5 ? 2 : rhr >= b + 3 ? 1 : 0, `FC au repos ${rhr} au lieu de ${Math.round(b)}`);
  const bx = gN(day.bodyBattery?.maxValue), bmax = bx != null && bx >= 0 && bx <= 100 ? Math.round(bx) : null, lt = gLocHM(day.wellnessChronology?.endTimestampLocal);
  if (bmax != null && w && lt && hm(lt) >= hm(w)) sig(bmax < 40 ? 2 : bmax < 60 ? 1 : 0, `Body Battery ${bmax} au réveil`);
  return n < 2 ? null : { lvl: pts >= 3 ? 0 : pts >= 1 ? 1 : 2, why };
}
const weighed = (j, k) => arr(j.weight?.dailyWeightSummaries).some(s => s?.summaryDate === k && (arr(s.allWeightMetrics).some(x => gP(x?.weight)) || gP(s.latestWeight?.weight)));
// Données du jour k par le relais Garmin (le même que l'app), 5 s au plus. La clé et le jeton ne servent qu'à ça.
async function garDay(k, gk) {
  const call = async withKey => {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(GAR_URL, { method: "POST", cache: "no-store", signal: ctl.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(withKey ? { key: gk.key } : {}), ...(gk.token ? { token: gk.token } : {}), from: k, to: k }) });
      let j = null; try { j = await r.json(); } catch (e) {}
      return { st: r.status, j: isO(j) ? j : {} };
    } finally { clearTimeout(tm); }
  };
  const tokOk = !!gk.token && (+gk.exp || 0) - Date.now() > 3600e3;
  let r = await call(!tokOk); if (r.st === 401 && tokOk) r = await call(true);
  if (r.st !== 200 || !r.j.ok) return null;
  if (typeof r.j.token === "string" && r.j.token !== gk.token) { // jeton neuf : gardé ici pour les prochaines fois (l'app garde le sien)
    try { const m = await KV.get("mirror"); if (isO(m) && m.gk && m.gk.key === gk.key) { m.gk = { ...m.gk, token: r.j.token, exp: +r.j.exp || 0 }; await KV.set("mirror", m); } } catch (e) {}
  }
  return r.j;
}
const fillWhy = (s, why) => s.replace(" ({why})", why.length ? ` (${why.join(", ")})` : "");
async function adjust(p) {
  let t = p.t, b = p.b, todo = arr(p.todo).filter(x => typeof x === "string");
  const m = await KV.get("mirror").catch(() => undefined);
  // Une séance d'avant pas notée : le texte prévu supposait qu'elle était faite. Autre texte, qui dit quoi faire.
  if (arr(p.dep).length && isO(p.alt) && typeof p.alt.t === "string" && isO(m)) {
    const done = new Set(arr(m.done)); if (p.dep.some(k => !done.has(k))) return { t: p.alt.t, b: p.alt.b || "", todo };
  }
  if ((p.g || p.w) && isO(m) && isO(m.gk) && m.gk.key) {
    let rc = await KV.get("rec").catch(() => null);
    if (!(isO(rc) && rc.k === p.k && Date.now() - rc.at < 3 * 3600e3)) {
      const j = await garDay(p.k, m.gk).catch(() => null);
      if (j) { rc = { k: p.k, at: Date.now(), r: recOf(j, p.k, p.base), wd: weighed(j, p.k) }; KV.set("rec", rc).catch(() => {}); }
      else if (!(isO(rc) && rc.k === p.k)) rc = null; // relais injoignable : la récup déjà lue aujourd'hui sert encore
    }
    if (rc) {
      if (p.g && rc.r && Array.isArray(p.rt) && Array.isArray(p.rb)) { const l = rc.r.lvl; if (p.rt[l]) t = p.rt[l]; if (p.rb[l]) b = fillWhy(p.rb[l], rc.r.why) + (b ? "\n" + b : ""); }
      if (p.w && rc.wd) todo = todo.filter(x => x !== p.w);
    }
  }
  return { t, b, todo };
}
const safeUrl = u => typeof u === "string" && /^\.\/(\?v=[a-z]{2,12})?$/.test(u) ? u : "./";
self.addEventListener("push", e => {
  let p = null; try { p = e.data ? e.data.json() : null; } catch (x) {}
  if (!isO(p) || typeof p.t !== "string" || !p.t) p = { t: "Coach", b: "Ouvre l'app : ta journée t'attend.", url: "./" };
  if (typeof p.b !== "string") p.b = "";
  e.waitUntil((async () => {
    let n = { t: p.t, b: p.b, todo: arr(p.todo) };
    try { n = await Promise.race([adjust(p), new Promise(ok => setTimeout(() => ok(n), 6500))]) || n; } catch (x) {}
    const body = [n.b, n.todo.length ? `À faire : ${n.todo.join(", ")}.` : ""].filter(Boolean).join("\n");
    await self.registration.showNotification(String(n.t).slice(0, 120), { body: body.slice(0, 1000), tag: String(p.tag || "coach").slice(0, 64), icon: "icon-180.png", data: { url: safeUrl(p.url) } });
  })());
});
// Toucher la notification : l'app s'ouvre sur le bon onglet (Aujourd'hui, ou Séance 30 min avant).
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(safeUrl(e.notification.data?.url), self.registration.scope).href, v = new URL(url).searchParams.get("v");
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const c = all.find(x => "focus" in x);
    if (c) { try { await c.focus(); } catch (x) {} if (v) c.postMessage({ go: v }); return; }
    if (self.clients.openWindow) await self.clients.openWindow(url);
  })());
});
