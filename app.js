import { DEMO_PLAN, FOODS } from "./data.js";

/* ================= Outils ================= */
const pad = n => String(n).padStart(2, "0");
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// La journée change à 4 h du matin, pas à minuit : à 0 h 40, tu notes encore sur la veille.
const DAY_START = 4;
const today = () => { const d = new Date(); if (d.getHours() < DAY_START) d.setDate(d.getDate() - 1); return keyOf(d); }; // juste aussi les jours de changement d'heure
const dOf = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (k, n) => { const d = dOf(k); d.setDate(d.getDate() + n); return keyOf(d); };
const diffDays = (a, b) => Math.round((dOf(b) - dOf(a)) / 864e5);
const dow = k => dOf(k).getDay();
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const hm = s => { const [h, m] = String(s || "0:0").split(":"); return (+h || 0) * 60 + (+m || 0); };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + (d.getHours() < DAY_START ? 1440 : 0); };
const tOrd = t => { const v = hm(t); return v < DAY_START * 60 ? v + 1440 : v; }; // 0 h 30 se range après 23 h
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nb = s => esc(s).replace(/ (?=(h|g|kg|min|%)(\s|$))/g, "&nbsp;");
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
const uid = () => Math.random().toString(36).slice(2, 10);
const norm = s => String(s).toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'`]/g, " ").replace(/\s+/g, " ").trim();
const fmt = (n, d = 1) => (Math.round((+n || 0) * 10 ** d) / 10 ** d).toLocaleString("fr-FR");
const int = n => Math.round(+n || 0).toLocaleString("fr-FR");
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + pad(s % 60); };
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
const plural = (n, w, ws = w + "s") => `${n} ${n > 1 ? ws : w}`;
const er = (t, k) => dOf(k).getDate() === 1 ? t.replace(/(^|\s)1(?=\s)/, "$11er") : t; // « le 1er février », pas « le 1 février »
const longDate = k => cap(er(dOf(k).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }), k));
const shortDate = k => er(dOf(k).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(".", ""), k);
const hmTxt = t => t ? t.replace(/^0?(\d+):(\d\d)$/, (_, h, m) => m === "00" ? `${h} h` : `${h} h ${m}`) : ""; // « 19 h », « 9 h 30 »
const restTxt = s => s >= 60 ? (s % 60 ? `${Math.floor(s / 60)} min ${s % 60}` : `${s / 60} min`) : `${s} s`;
const round2 = n => Math.round(n * 100) / 100;
const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  warn() { if (!LS.warned) { LS.warned = true; setTimeout(() => toast("Mémoire de Coach pleine : sauvegarde tes données (Réglages) avant tout."), 0); } } };

/* ================= État ================= */
const KEY = "coach.v1";
const blankDay = () => ({ meals: [], sets: [], checks: {}, workout: null, done: false });
const fresh = () => ({ v: 3, plan: null, days: {}, weights: [], waist: [], next: {}, active: null, rest: null, adjust: [], lastSummary: null, photos: [], badges: {}, seen: {}, deload: null, refeed: null, refeeds: [], deloads: [], lvlSeen: null, ov: {}, prefs: {}, cons: [], ui: { kcal: "left" } });
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
function migrate(s) {
  const b = fresh(); if (!s || typeof s !== "object") return b;
  const m = { ...b, ...s, v: 3, ui: { ...b.ui, ...(isObj(s.ui) ? s.ui : {}) } };
  m.days = isObj(m.days) ? m.days : {};
  // Une entrée abîmée est ignorée, jamais l'ensemble : une seule donnée cassée ne doit pas effacer des mois de suivi.
  for (const k in m.days) { const d = m.days[k]; if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isObj(d)) { delete m.days[k]; continue; }
    m.days[k] = { ...blankDay(), ...d, checks: isObj(d.checks) ? d.checks : {}, meals: Array.isArray(d.meals) ? d.meals.filter(isObj) : [], sets: Array.isArray(d.sets) ? d.sets.filter(isObj) : [], ...(d.acts ? { acts: Array.isArray(d.acts) ? d.acts.filter(isObj) : [] } : {}) }; }
  for (const f of ["weights", "waist", "adjust", "photos", "refeeds", "deloads"]) m[f] = Array.isArray(m[f]) ? m[f].filter(x => isObj(x) && (f === "adjust" ? typeof x.text === "string" && typeof x.phase === "string" && Number.isFinite(+x.kcal) : typeof x.d === "string" || x.from)) : [];
  // Pesée ou tour de taille saisi en texte (« 84,5 ») dans une vieille sauvegarde : converti, sinon ignoré, jamais un graphique cassé.
  for (const [f, u] of [["weights", "kg"], ["waist", "cm"]]) m[f] = m[f].map(x => ({ ...x, [u]: +String(x[u]).replace(",", ".") })).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.d) && x[u] > 0 && x[u] < 1000);
  for (const f of ["badges", "seen"]) if (!m[f] || typeof m[f] !== "object" || Array.isArray(m[f])) m[f] = {};
  if (!m.next || typeof m.next !== "object") m.next = {};
  // Ce que tu (ou le coach) as décidé pour un jour, tes horaires, tes contraintes : une entrée abîmée est ignorée.
  m.ov = isObj(m.ov) ? m.ov : {};
  for (const k in m.ov) if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isObj(m.ov[k])) delete m.ov[k];
  m.prefs = isObj(m.prefs) ? m.prefs : {}; for (const f of ["train", "bed"]) if (m.prefs[f] != null && !/^\d{2}:\d{2}$/.test(m.prefs[f])) delete m.prefs[f];
  m.cons = Array.isArray(m.cons) ? m.cons.filter(c => isObj(c) && typeof c.text === "string" && Array.isArray(c.ex)) : [];
  // Séance en cours : une forme abîmée (sans exercices, sans séries) empêcherait l'app de s'ouvrir. Elle est écartée, tes séries déjà notées restent.
  const a = m.active, okAct = isObj(a) && a.v3 && typeof a.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.k) && typeof a.dayId === "string" && Array.isArray(a.exs) && a.exs.length > 0
    && a.exs.every(e => isObj(e) && Array.isArray(e.sets) && e.sets.length > 0 && e.sets.every(isObj));
  if (m.active && !okAct) { m.active = null; m.rest = null; }
  if (m.active) { m.active.cur = Math.min(Math.max(0, Math.trunc(+m.active.cur) || 0), m.active.exs.length - 1); if (!Number.isFinite(+m.active.start)) m.active.start = Date.now(); if (!isObj(m.active.fin)) m.active.fin = {}; if (typeof m.active.name !== "string") m.active.name = "Séance"; }
  if (m.rest != null && (!m.active || !isObj(m.rest) || !Number.isFinite(+m.rest.until) || !Number.isFinite(+m.rest.total))) m.rest = null;
  for (const f of ["ai", "program", "goals", "exercises", "advice", "planText"]) delete m[f];
  if (m.gar != null) { const g = m.gar; if (!isObj(g)) delete m.gar; else { // données de la montre : une entrée abîmée est ignorée
    for (const f of ["d", "a"]) if (!isObj(g[f])) g[f] = {}; if (!Array.isArray(g.w)) g.w = [];
    for (const k in g.d) if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isObj(g.d[k])) delete g.d[k];
    for (const id in g.a) { const a = g.a[id]; if (!isObj(a) || typeof a.k !== "string" || typeof a.cd !== "string" || typeof a.t !== "string") delete g.a[id]; }
    g.w = g.w.filter(k => typeof k === "string"); } }
  return m;
}
let S = (() => { const raw = LS.get(KEY); try { return migrate(JSON.parse(raw)); } catch (e) { if (raw) LS.set(KEY + ".broken", raw); return fresh(); } })(); // illisible : gardé à part, jamais écrasé
let PLAN = S.plan || DEMO_PLAN;
let planSrc = S.plan ? "local" : "demo";
let locked = false, hasEnc = false;
// Jour affiché : aujourd'hui, ou un jour passé que l'utilisateur corrige.
let sel = null;
// Repas noté sur un jour passé : l'heure du premier repas prévu pas encore noté, sinon 20 h.
const pastTime = (k = cur()) => { const d = peek(k); return dayPlan(k).meals.find(x => !d.meals.some(y => y.planId === x.id))?.time || "20:00"; };
const mealTime = planT => past() ? planT || pastTime() : planT && tOrd(planT) <= nowMin() ? planT : nowHM();
function setDay(k) { const t = today(); if (!k || k > t) k = t; sel = k === t ? null : k; openDay = null; render(); window.scrollTo(0, 0); }
const cur = () => sel && sel < today() ? sel : today();
const past = () => cur() !== today();
const day = (k = cur()) => (S.days[k] ||= blankDay());
const peek = k => S.days[k] || blankDay();

/* ================= Hôte : téléphone seul ou dans Claude ================= */
const Host = { kind: "local", col: null, ready: false, sample: null, dict: null, written: {}, busy: {}, again: false, note: "" };
function coreDoc() { const { v, weights, waist, next, active, rest, adjust, lastSummary, ui, photos, badges, seen, deload, refeed, refeeds, deloads, lvlSeen, ov, prefs, cons } = S; return { v, weights, waist, next, active, rest, adjust, lastSummary, ui, photos, badges, seen, deload, refeed, refeeds, deloads, lvlSeen, ov, prefs, cons }; }
let flushT, pushHook = null; // pushHook : refait le planning des notifications après chaque changement
// Mémoire du téléphone pleine : on libère d'abord la place prise par la conversation du coach (tes données passent avant).
function save() { memo = null; const j = JSON.stringify(S); if (!LS.set(KEY, j)) { try { CH.seg = null; CH.view = CH.view.slice(-40); jset(CHATK, CH); } catch (e) {} if (!LS.set(KEY, j)) { LS.full = true; LS.warn(); } } if (LS.full && LS.get(KEY) === j) LS.full = false; pushHook?.(); if (Host.ready && Host.col) { clearTimeout(flushT); flushT = setTimeout(flush, 600); } }
function flush() {
  const docs = { core: coreDoc() };
  for (const k in S.days) docs["d-" + k] = S.days[k];
  for (const id in docs) {
    const j = JSON.stringify(docs[id]);
    if (Host.written[id] === j) continue;
    if (Host.busy[id]) { Host.again = true; continue; }
    Host.busy[id] = true;
    Host.col.doc(id).set(JSON.parse(j)).then(() => { Host.written[id] = j; if (Host.note) { Host.note = ""; render(); } })
      .catch(e => { if (e?.code === "unavailable") Host.again = true; else { Host.note = "Sauvegarde dans Claude impossible (" + (e?.code || "erreur") + "). Tes données restent sur cet appareil."; render(); } })
      .finally(() => { Host.busy[id] = false; if (Host.again) { Host.again = false; clearTimeout(flushT); flushT = setTimeout(flush, 1500); } });
  }
}
async function claudeBoot() {
  if (!window.claude?.use) return;
  Host.kind = "claude";
  const use = n => Promise.resolve().then(() => window.claude.use(n)).catch(() => null);
  use("sample").then(s => { if (s) { Host.sample = s; render(); } });
  use("dictation").then(d => { if (!d) return; Host.dict = d;
    try {
      d.onFinal(({ text }) => { const el = document.getElementById("mealText"); if (el && text) { el.value = (el.value ? el.value + " " : "") + text; el.dispatchEvent(new Event("input", { bubbles: true })); } });
      d.onState(({ state }) => { dictating = state === "listening"; document.querySelector('[data-act="dictate"]')?.classList.toggle("on", dictating); });
    } catch (e) {}
    render(); });
  const [db, user] = await Promise.all([use("db"), use("user")]);
  if (!db || !user) return;
  const id = await Promise.resolve().then(() => user.id()).catch(() => null);
  if (!id) return;
  Host.col = db.collection("data/users/" + id);
  const boot = {}; for (const k in S.days) boot[k] = JSON.stringify(S.days[k]); // pour reconnaître ce qui a été noté pendant le chargement
  const timer = setTimeout(() => { Host.note = "Tes données Claude ne répondent pas encore. Continue : tout est gardé ici."; render(); }, 10000);
  try {
    const snap = await Host.col.get();
    clearTimeout(timer);
    if (!snap.empty) {
      const n = fresh(); n.plan = S.plan;
      for (const d of snap.docs) {
        const v = d.data(); if (!v) continue;
        Host.written[d.id] = JSON.stringify(v);
        if (d.id === "core") Object.assign(n, structuredClone(v));
        else if (d.id.startsWith("d-")) n.days[d.id.slice(2)] = structuredClone(v);
      }
      // Jours présents seulement ici, ou modifiés pendant le chargement : ils sont gardés et renvoyés, jamais écrasés.
      for (const k in S.days) if (!n.days[k] || JSON.stringify(S.days[k]) !== boot[k]) n.days[k] = S.days[k];
      S = migrate(n); Host.ready = true; Host.note = ""; save(); render();
    } else if (!snap.metadata?.fromCache) { Host.ready = true; Host.note = ""; save(); render(); }
    else { Host.note = "Synchronisation avec Claude en attente."; render(); }
  } catch (e) { clearTimeout(timer); Host.note = "Tes données Claude ne sont pas accessibles pour l'instant (" + (e?.code || "erreur") + ")."; render(); }
}

/* ================= Programme chiffré ================= */
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const normCode = s => norm(s).replace(/[^a-z0-9]+/g, " ").trim();
async function decryptPlan(code) {
  const enc = await (await fetch("plan.enc", { cache: "no-store" })).json();
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(normCode(code)), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(enc.salt), iterations: enc.it, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(enc.iv) }, key, b64(enc.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function loadPlan() {
  if (window.claude) try { const r = await fetch("plan.json", { cache: "no-store" }); if (r.ok) { const p = await r.json(); if (p?.program) { PLAN = p; planSrc = "file"; return; } } } catch (e) {}
  if (S.plan) { hasEnc = true; return; } // programme déjà déverrouillé : pas d'attente réseau au lancement
  try { const r = await fetch("plan.enc", { cache: "no-store" }); hasEnc = r.ok; } catch (e) {}
  if (!S.plan && hasEnc && !S.ui.demo) locked = true;
}

/* ================= Plan : phases, journées, séances ================= */
const phaseOf = k => PLAN.phases.find(p => k >= p.from && k <= p.to) || null;
const phaseNear = k => phaseOf(k) || (k < PLAN.phases[0].from ? PLAN.phases[0] : PLAN.phases[PLAN.phases.length - 1]);
// Aliments d'un repas du plan : « 250 g de patate douce » → quantité, aliment, famille. Seuls féculents et gras peuvent varier.
const ITEMC = new Map();
function foodIn(t) { let hit = null; for (const x of FOOD_IDX) { const mm = t.match(x.re); if (mm && (!hit || mm.index < hit.i)) hit = { f: x.f, i: mm.index }; } return hit?.f || null; }
function parseItem(raw) {
  const t = norm(raw).replace(/(\d),(\d)/g, "$1.$2"), m = t.match(/^(\d+(?:\.\d+)?)\s*(kg|g|ml|cl)?(?=\s|$)/), u = m?.[2] || "";
  const q = m ? Math.round(+m[1] * (u === "kg" ? 1000 : u === "cl" ? 10 : 1)) : null, f = foodIn(m ? t.slice(m[0].length) : t);
  const cls = !f || q == null || !/^k?g$/.test(u) ? "fix" : f.p * 4 >= f.k * .4 ? "prot" : f.k <= 45 ? "veg" : f.f * 9 >= f.k * .6 ? "fat" : f.c * 4 >= f.k * .55 ? "carb" : "fix";
  return { raw: String(raw).trim(), q, g: /^k?g$/.test(u), f, cls };
}
function itemsOf(txt) { const key = String(txt || ""); if (!ITEMC.has(key)) ITEMC.set(key, key.split(/,\s*/).filter(x => x.trim()).map(parseItem)); return ITEMC.get(key).map(x => ({ ...x })); }
const withQ = (it, g) => it.raw.replace(/^\s*\d+(?:[.,]\d+)?\s*(kg|g)?/i, `${g} g`);
const bareFood = it => it.raw.replace(/^\s*\d+(?:[.,]\d+)?\s*(kg|g|ml|cl)?\s*(de |d['’]\s*)?/i, "");
const itemsTxt = its => its.filter(i => !i.g || i.q > 0).map(i => i.g ? withQ(i, i.q) : i.raw).join(", ");
// « Ajoute 40 g de riz sec au dîner », « Enlève les 50 g de riz du dîner » : la règle de ton plan, reportée dans la liste du repas.
function adjItems(its, text) {
  const m = String(text || "").match(/\b(ajoute|enl[eè]ve|retire)\s+(?:les\s+)?(\d+)\s*g\s+(?:de\s+|d['’]\s*)?([^:(.]+)/i); if (!m) return false;
  const sign = /^ajoute/i.test(m[1]) ? 1 : -1, g = +m[2], what = m[3].split(/\s+(?:au|à la|du|de la|dans|pour)\s+/i)[0].trim(), f = foodIn(norm(what)); if (!f) return false;
  const it = its.find(i => i.f === f && i.g); if (it) { it.q = Math.max(0, it.q + sign * g); return true; }
  if (sign < 0) return false;
  its.push(parseItem(`${g} g de ${what}`)); return true;
}
const ORD = ["Premier", "Deuxième", "Troisième", "Quatrième", "Cinquième", "Sixième", "Septième"];
const POSTRE = /salle|s[ée]ance|sport|entra[iî]n|training/i;
// Le plan de repas d'un jour : type de journée de la phase, règles appliquées, et le repas « après la salle » qui suit la vraie séance.
// Jour de repos : pas de repas d'après séance. Séance le soir : c'est le repas qui suit qui le devient. Un repas prévu pendant la séance passe juste après.
function dayPlan(k) { return M("dp" + k, () => {
  const ph = phaseNear(k), N = PLAN.nutrition.days, rf = refeedOn(k) && N[PLAN.phases[0].day], base = rf || N[ph.day] || Object.values(N)[0];
  const adj = rf ? [] : S.adjust.filter(a => a.phase === ph.id && (!a.d || a.d <= k) && (!a.end || k < a.end));
  let meals = base.meals.map(m => { const a = adj.filter(x => x.meal === m.id); if (!a.length) return m;
    const its = itemsOf(m.items), ok = a.map(x => adjItems(its, x.text)).every(Boolean);
    return { ...m, kcal: m.kcal + sum(a, x => x.kcal), c: m.c + sum(a, x => x.c || 0), adj: a.map(x => x.text), ...(ok ? { items: itemsTxt(its), adjIn: true } : {}) }; });
  const mt = S.ov[k]?.mt || {}; meals = meals.map(m => mt[m.id] ? { ...m, time: mt[m.id], moved: m.time, byYou: true } : m);
  const ag = agenda(k), trains = ag.type === "train" || ag.type === "done" || (S.active?.k === k && !S.active.edit), win = trains ? sessWin(k) : null;
  let postId = null;
  if (win) {
    meals = meals.map(m => { const t0 = tOrd(m.time); return !m.byYou && t0 >= win.s - 30 && t0 < win.e ? { ...m, time: hmOfMin(Math.ceil((win.e + 15) / 5) * 5), moved: m.moved || m.time, byGym: true } : m; });
    postId = meals.filter(m => tOrd(m.time) >= win.e - 15).sort((a, b) => tOrd(a.time) - tOrd(b.time))[0]?.id || null;
  } else if (trains) postId = meals.find(m => m.post)?.id || null;
  meals = meals.map((m, i) => m.id === postId ? (m.post ? m : { ...m, post: true, postMoved: true }) : m.post ? { ...m, post: false, slot: POSTRE.test(m.slot) ? `${ORD[i] || "Autre"} repas` : m.slot, wasPost: true } : m)
    .sort((a, b) => tOrd(a.time) - tOrd(b.time));
  return { ...base, kcal: base.kcal + sum(adj, a => a.kcal), c: base.c + sum(adj, a => a.c || 0), meals, phase: ph, ag, win, trains };
}); }
// Ce qui est fait de chaque repas du plan : coché, remplacé par un repas noté librement vers la même heure
// (au moins 40 % de ses calories, à 2 h près), ou sauté. « C'était en plus » sur un repas libre l'empêche de remplacer.
function mealSt(k) { return M("ms" + k, () => {
  const d = peek(k), dp = dayPlan(k), now = k === today() ? nowMin() : 1e5, skip = new Set(S.ov[k]?.skip || []), by = new Map(), claimed = new Map();
  for (const x of d.meals) if (x.planId && !by.has(x.planId)) by.set(x.planId, x);
  for (const x of d.meals.filter(y => !y.planId && !y.extra && y.time && tOrd(y.time) <= now).sort((a, b) => tOrd(a.time) - tOrd(b.time))) {
    const t = tOrd(x.time), c = dp.meals.filter(m => !by.has(m.id) && !claimed.has(m.id) && !skip.has(m.id) && Math.abs(tOrd(m.time) - t) <= 120 && x.kcal >= m.kcal * .4)
      .sort((a, b) => Math.abs(tOrd(a.time) - t) - Math.abs(tOrd(b.time) - t))[0];
    if (c) claimed.set(c.id, x); }
  return { by, claimed, skip, done: id => by.has(id) || claimed.has(id) };
}); }
// Portions du jour : ce qui reste à manger s'ajuste pour finir la journée sur l'objectif, sans rien sauter.
// Seuls féculents et gras bougent (−60 % à +50 %) ; protéines et légumes jamais ; aucun repas sous la moitié de sa taille.
// Un repas passé depuis 1 h 30 sans être coché compte comme mangé tel que prévu (tu as pu oublier de le cocher).
function liveMeals(k) { return M("lm" + k, () => {
  const dp = dayPlan(k), out = { dp, meals: dp.meals, delta: 0, got: 0, on: false };
  if (k !== today()) return out;
  const d = peek(k), now = nowMin(), st = mealSt(k), skip = st.skip, eaten = st.done, due = m => tOrd(m.time) + 90 < now;
  const rem = dp.meals.filter(m => !eaten(m.id) && !skip.has(m.id) && !due(m));
  const consumed = macros(d.meals).kcal + sum(dp.meals.filter(m => !eaten(m.id) && !skip.has(m.id) && due(m)), m => m.kcal), delta = Math.round(dp.kcal - consumed - sum(rem, m => m.kcal));
  if (!rem.length || Math.abs(delta) < 120) return { ...out, delta };
  const P = rem.map(m => { const its = itemsOf(m.items), flex = sum(its.filter(i => i.cls === "carb" || i.cls === "fat"), i => i.q * i.f.k / 100);
    return { m, its, flex, lo: Math.max(.4, flex ? 1 - m.kcal * .5 / flex : 1), hi: 1.5 }; }).filter(p => p.flex >= 40);
  if (!P.length) return { ...out, delta };
  const tot = f => sum(P, p => (Math.min(p.hi, Math.max(p.lo, f)) - 1) * p.flex);
  let lo = 0, hi = 2; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (tot(mid) < delta) lo = mid; else hi = mid; }
  const f = (lo + hi) / 2, by = {};
  for (const p of P) {
    const fm = Math.min(p.hi, Math.max(p.lo, f)), chg = []; let dk = 0, dpr = 0, dc = 0, dfa = 0; if (Math.abs(fm - 1) < .04) continue;
    for (const it of p.its) { if (it.cls !== "carb" && it.cls !== "fat") continue; const ng = Math.max(0, Math.round(it.q * fm / 5) * 5); if (ng === it.q) continue;
      const dg = ng - it.q; dk += dg * it.f.k / 100; dpr += dg * it.f.p / 100; dc += dg * it.f.c / 100; dfa += dg * it.f.f / 100;
      chg.push({ food: bareFood(it), from: it.q, to: ng }); it.q = ng; }
    if (chg.length) by[p.m.id] = { ...p.m, items: itemsTxt(p.its), kcal: Math.round(p.m.kcal + dk), p: Math.round(p.m.p + dpr), c: Math.round(p.m.c + dc), f: Math.round(p.m.f + dfa), live: chg, plan0: p.m };
  }
  const meals = dp.meals.map(m => by[m.id] || m);
  return { dp, meals, delta, got: Math.round(sum(Object.values(by), m => m.kcal - m.plan0.kcal)), on: Object.keys(by).length > 0 };
}); }
const deW = w => (/^(?:[aeiouàâäéèêëîïôöùûüœæ]|h(?:u[iî]|erb))/i.test(w) ? "d'" : "de ") + w; // « d'avocat », « d'huile », « de riz », « de haricots »
const chgTxt = c => c.to ? `${c.to} g ${deW(c.food)} au lieu de ${c.from}` : `pas ${deW(c.food)}`;
const progDays = () => PLAN.program.days;
function exSets(ex, k) {
  if (Array.isArray(ex.sets)) return ex.sets.map(s => ({ min: s.min, max: s.max, kg: s.kg ?? ex.kg ?? 0 }));
  const n = ex.setsUntil && k <= ex.setsUntil.date ? ex.setsUntil.n : ex.sets;
  return Array.from({ length: n }, () => ({ min: ex.min, max: ex.max, kg: ex.kg ?? 0 }));
}
const rangeTxt = (a, b) => a === b ? `${a}` : `${a}-${b}`;
function schemeOf(sets, unit) {
  const g = []; sets.forEach(x => { const r = rangeTxt(x.min, x.max), L = g[g.length - 1]; if (L && L.r === r) L.n++; else g.push({ r, n: 1 }); });
  return g.map(x => `${x.n} × ${x.r}${unit === "sec" ? " s" : ""}`).join(" + ");
}
const totalSets = (pd, k) => sum(pd.exercises, e => { const n = exSets(e, k).length; return lightOn(k) ? Math.max(1, n - 1) : n; }); // séance ou semaine allégée : une série de moins
/* ================= Agenda : ce que chaque jour est, une seule source pour toute l'app ================= */
// Jours d'entraînement : ceux de ton programme (lun → ven). Les autres : repos.
// Séances en tour complet : la suivante est la première pas encore faite du tour, dans l'ordre du programme.
// Séance ratée : elle reste à faire et décale les suivantes (règle de ton plan). Jamais deux le même jour.
// S.ov[jour] : ce que tu (ou le coach) as décidé pour ce jour : repos imprévu, séance choisie, heure, séance prudente ou allégée, repas sauté ou déplacé.
const trainDow = k => progDays().some(x => x.dow === dow(k));
const pdOf = id => progDays().find(x => x.id === id) || null;
const durMin = pd => (String(pd?.duration || "").match(/\d+/g) || []).map(Number).pop() || 60;
const natural = k => progDays().find(x => x.dow === dow(k)) || null;
const OFFW = { malade: "malade", blesse: "blessé", indispo: "pas dispo", ferme: "salle fermée", repos: "repos", voyage: "en déplacement", famille: "repas de famille" };
const offTxt = o => OFFW[o] || String(o || "repos");
function wList() { return M("wl", () => Object.keys(S.days).sort().filter(k => S.days[k].workout && pdOf(S.days[k].workout.dayId)).map(k => ({ k, id: S.days[k].workout.dayId }))); }
// Tour en cours : la séance qui l'a ouvert, et celles déjà faites. Séance refaite avant la fin : un nouveau tour part d'elle.
function cycStep(c, id, n) {
  c = !c || c.done.has(id) ? { a: id, done: new Set() } : { a: c.a, done: new Set(c.done) };
  c.done.add(id); if (c.done.size >= n) c = { a: c.a, done: new Set() }; // tour complet : le suivant repart du même point
  return c;
}
function cycleBefore(k) { return M("cy" + k, () => { const n = progDays().length; let c = null; for (const w of wList()) { if (w.k >= k) break; c = cycStep(c, w.id, n); } return c; }); }
function firstPending(c, k, res) {
  const P = progDays(); if (!P.length) return null;
  const a0 = c ? c.a : (natural(k) || P.find(x => x.dow > dow(k)) || P[0]).id, a = Math.max(0, P.findIndex(x => x.id === a0));
  const order = P.slice(a).concat(P.slice(0, a)), done = c?.done || new Set();
  return order.find(p => !done.has(p.id) && !res?.has(p.id)) || order.find(p => !done.has(p.id)) || order[0];
}
// Les 3 semaines qui viennent, à partir d'aujourd'hui : chaque séance à faire va sur le prochain jour d'entraînement libre.
const AG_H = 22;
function projection() { return M("proj", () => {
  const t = today(), n = progDays().length, out = {}, ks = Array.from({ length: AG_H }, (_, i) => addDays(t, i)); let c = cycleBefore(t);
  ks.forEach((k, i) => {
    const d = peek(k), o = S.ov[k] || {}, live = S.active && S.active.k === k && !S.active.edit ? pdOf(S.active.dayId) : null;
    if (d.workout && pdOf(d.workout.dayId)) { out[k] = { type: "done", pd: pdOf(d.workout.dayId) }; c = cycStep(c, d.workout.dayId, n); return; }
    if (live) { out[k] = { type: "train", pd: live, live: true }; c = cycStep(c, live.id, n); return; }
    if (o.off) { out[k] = { type: "off", why: o.off }; return; }
    if (!o.session && !trainDow(k)) { out[k] = { type: "rest" }; return; }
    const res = new Set(); for (let j = i + 1; j < Math.min(AG_H, i + 8); j++) { const x = S.ov[ks[j]]; if (x?.session && !x.off) res.add(x.session); } // gardées pour le jour choisi
    const pd = (o.session && pdOf(o.session)) || firstPending(c, k, res); if (!pd) { out[k] = { type: "rest" }; return; }
    out[k] = { type: "train", pd, picked: !!(o.session && pdOf(o.session)) }; c = cycStep(c, pd.id, n);
  });
  // Retard ou avance au début de chaque jour : + 1 par jour d'entraînement sans séance, − 1 par séance un jour de repos.
  let lag = histLag(t); for (const k of ks) { const a = out[k], s = a.type === "train" || a.type === "done"; a.lag = lag; if (lag != null) lag += trainDow(k) ? (s ? 0 : 1) : (s ? -1 : 0); }
  // Rattrapage : un jour de repos où tu as vraiment une séance de retard (jamais quand une séance en plus t'a mis en avance). Facultatif, un seul par week-end.
  ks.forEach((k, i) => { const a = out[k]; if (a.type !== "rest") return;
    const nk = ks.slice(i + 1).find(x => out[x].type === "train"), nx = nk ? out[nk] : null; if (!nx) return;
    a.next = { k: nk, pd: nx.pd };
    const y = addDays(k, -1), yw = peek(y).workout && !trainDow(y), no = S.ov[k]?.nomake || (!trainDow(y) && S.ov[y]?.nomake);
    const L = !yw && !no && !nx.picked && !nx.live && startKey() <= k ? lagOf(nx.pd, nk, nx.lag) : 0; if (L > 0) { a.makeup = nx.pd; a.behind = L; } });
  for (const k of ks) if (out[k].type === "off" && !out[k].next) { const nk = ks.find(x => x > k && out[x].type === "train"); if (nk) out[k].next = { k: nk, pd: out[nk].pd }; }
  return out;
}); }
// Retard (> 0) ou avance (< 0) sur la semaine type au début du jour t, en séances. On part du dernier jour « aligné »
// (séance faite = celle du programme ce jour-là) : + 1 par jour d'entraînement sans séance, − 1 par séance un jour de repos.
function histLag(t) { return M("hl" + t, () => {
  const s0 = startKey(); let j = addDays(t, -1), n = 0;
  for (; j >= s0; j = addDays(j, -1)) { const pd = pdOf(peek(j).workout?.dayId), nat = natural(j); if (pd && nat && pd.id === nat.id) break; if (++n > 42) return null; }
  let lag = 0; for (let x = addDays(j, 1); x < t; x = addDays(x, 1)) { const w = !!pdOf(peek(x).workout?.dayId); if (trainDow(x) && !w) lag++; else if (!trainDow(x) && w) lag--; }
  return lag;
}); }
// La séance pd le jour k face à la semaine type : > 0 séances de retard (une ratée décale la suite), < 0 d'avance (séance en plus), 0 celle du jour.
function lagOf(pd, k, lag) {
  const P = progDays(), n = P.length, nat = natural(k); if (!pd || !nat || pd.id === nat.id || n < 2) return 0;
  const ix = id => P.findIndex(x => x.id === id), dd = ((ix(nat.id) - ix(pd.id)) % n + n) % n;
  if (lag && ((lag % n) + n) % n === dd) return lag; // l'historique explique l'écart : il donne le sens (3 jours malade = 3 de retard, pas 2 d'avance)
  return dd <= n / 2 ? dd : dd - n; // sinon, le plus court chemin dans le tour
}
// Le jour k : { type: train | done | missed | rest | off, pd (séance du jour, ou la prochaine), next, makeup, why, shifted (en retard), ahead (séances d'avance) }
function agenda(k) { return M("ag" + k, () => {
  const t = today(), d = peek(k), o = S.ov[k] || {};
  if (k >= t && k < addDays(t, AG_H)) { const a = projection()[k], lg = a.type === "train" && !a.picked && !a.live ? lagOf(a.pd, k, a.lag) : 0; return { ...a, pd: a.pd || a.next?.pd || null, shifted: lg > 0, ahead: lg < 0 ? -lg : 0 }; }
  if (d.workout) return { type: "done", pd: pdOf(d.workout.dayId) || natural(k) };
  if (o.off) return { type: "off", why: o.off, pd: firstPending(cycleBefore(k), k) };
  if (k > t) return trainDow(k) ? { type: "train", pd: natural(k) } : { type: "rest", pd: null };
  if (k < startKey()) return { type: "rest", pd: null, pre: true };
  if ((o.session && pdOf(o.session)) || trainDow(k)) return { type: "missed", pd: (o.session && pdOf(o.session)) || firstPending(cycleBefore(k), k) };
  return { type: "rest", pd: firstPending(cycleBefore(k), k) };
}); }
// Séance attendue ce jour-là (pour le score et les bilans) : un jour d'entraînement, pas un repos ni un rattrapage facultatif.
const planned = k => { const a = agenda(k); return a.type === "train" || a.type === "missed" || (a.type === "done" && (trainDow(k) || !!S.ov[k]?.session)); };
// Compatibilité : { pd, done, rest }
function sessionFor(k) { const a = agenda(k); return { pd: a.pd || progDays()[0] || null, done: a.type === "done", rest: !["train", "done", "missed"].includes(a.type), a }; }
// Heure de séance : celle dite pour ce jour, ton heure habituelle, sinon la médiane de tes dernières séances chronométrées.
function learnedTrain() { return M("lt", () => { const v = wList().slice(-12).map(w => S.days[w.k].workout).filter(w => w.start && !w.late).map(w => { const x = new Date(w.start); return x.getHours() * 60 + x.getMinutes(); }).filter(m => m >= DAY_START * 60);
  if (v.length < 3) return null; v.sort((a, b) => a - b); const m = v[v.length >> 1]; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }); }
const trainTime = k => S.ov[k]?.time ? { t: S.ov[k].time, src: "day" } : S.prefs.train ? { t: S.prefs.train, src: "pref" } : learnedTrain() ? { t: learnedTrain(), src: "learn" } : null;
const minOfTs = ts => { const x = new Date(ts); return tOrd(pad(x.getHours()) + ":" + pad(x.getMinutes())); };
const hmOfMin = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); };
// Créneau de la séance du jour, en minutes de la journée de l'app : réel, en cours, ou prévu.
function sessWin(k) {
  const d = peek(k), w = d.workout, a = S.active?.k === k && !S.active.edit && !S.active.late ? S.active : null, ag = agenda(k);
  if (w?.start && w?.end) return { s: minOfTs(w.start), e: minOfTs(w.end), real: true };
  if (a) return { s: minOfTs(a.start), e: minOfTs(a.start) + durMin(pdOf(a.dayId)), live: true };
  if (!w && ag.type !== "train") return null;
  const tt = trainTime(k); return tt ? { s: tOrd(tt.t), e: tOrd(tt.t) + durMin(ag.pd), src: tt.src } : null;
}
// Séance du jour : normale, prudente (récup faible : tu gardes ta réserve) ou allégée (une série de moins partout).
const lightOn = k => deloadOn(k) || S.ov[k]?.mode === "light";
function sessMode(k) { return M("sm" + k, () => {
  const o = S.ov[k];
  if (deloadOn(k)) return { m: "light", why: "semaine allégée du plan" };
  if (o?.mode && o.mode !== "normal") return { m: o.mode, why: o.modeWhy || "" };
  if (o?.mode === "normal") return { m: "normal", why: "" };
  if (k === today()) { const rc = garRecovery(k); if (rc?.lvl === 0) return { m: "prudent", why: `récup faible${rc.why.length ? " : " + rc.why.join(", ") : ""}`, auto: true }; }
  return { m: "normal", why: "" };
}); }
const MODEW = { normal: "normale", prudent: "prudente", light: "allégée" };
const dayName = k => { const n = diffDays(today(), k); return n === 0 ? "aujourd'hui" : n === 1 ? "demain" : n === -1 ? "hier" : n > 1 && n < 7 ? dOf(k).toLocaleDateString("fr-FR", { weekday: "long" }) : dOf(k).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" }).replace(".", ""); };
const inTxt = m => m <= 0 ? (m > -60 ? "maintenant" : "en retard") : m < 60 ? `dans ${m} min` : `dans ${Math.floor(m / 60)} h${m % 60 ? " " + pad(m % 60) : ""}`;
// Ce que tu décides pour un jour (repos, heure, intensité, repas sauté) : une entrée par jour, vidée quand il n'y a plus rien.
function ovSet(k, f) { const o = S.ov[k] || (S.ov[k] = {}); f(o); for (const x in o) if (o[x] == null || o[x] === false || (Array.isArray(o[x]) && !o[x].length) || (isObj(o[x]) && !Object.keys(o[x]).length)) delete o[x]; if (!Object.keys(o).length) delete S.ov[k]; }
// Contraintes (douleur, matériel) : exercices évités jusqu'à une date, remplacés par l'alternative du programme.
const consOn = k => S.cons.filter(c => (!c.from || c.from <= k) && (!c.until || k <= c.until));
const avoidOf = (name, k) => consOn(k).find(c => c.ex.includes(name)) || null;
// Tonnage : charge × reps, ×2 pour un exercice « kg par main », rien pour un exercice en secondes.
let exMap = null, exMapP = null;
const exOf = n => { if (exMapP !== PLAN) { exMapP = PLAN; exMap = new Map(); for (const e of PLAN.program.days.flatMap(p => p.exercises)) for (const x of [e.name, e.alt]) if (x && !exMap.has(x)) exMap.set(x, e); } return exMap.get(n) || null; };
const volOf = sets => sum(sets, s => { const e = exOf(s.ex); return e?.unit === "sec" ? 0 : (+s.reps || 0) * (+s.kg || 0) * (e?.perHand ? 2 : 1); });
function history(name, wid, before) { return Object.keys(S.days).sort().filter(k => !before || k < before).map(k => ({ k, sets: S.days[k].sets.filter(s => s.ex === name && (!wid || s.wid !== wid)) })).filter(x => x.sets.length); }
const lastSession = (name, wid, before) => { const h = history(name, wid, before); return h[h.length - 1] || null; };
// Record : mieux que le meilleur des séances d'avant, et que les séries déjà validées plus tôt dans cette séance.
function isPR(name, wid, k, st, others) {
  let b = best(name, wid, k); if (!b) return false;
  for (const o of others) if (o !== st && o.done && (o.t || 0) < (st.t || Infinity) && (o.kg > b.kg || (o.kg === b.kg && o.reps > b.reps))) b = o;
  return st.kg > b.kg || (st.kg === b.kg && st.reps > b.reps);
}
function best(name, wid, before) { let b = null; for (const { k, sets } of history(name, wid, before)) for (const s of sets) if (!b || s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps)) b = { ...s, k }; return b; }
const score = s => s.kg > 0 ? s.kg * (1 + s.reps / 30) : s.reps;
function stalled(name) { const h = history(name).slice(-4).map(x => Math.max(...x.sets.map(score))); return h.length === 4 && Math.max(h[1], h[2], h[3]) <= h[0]; }

/* ================= Toast, annuler, son, confettis ================= */
let undoSnap = null, undoMore = null, toastT; // undoMore : ce qu'Annuler remet en plus (mémoire et conversation après une restauration)
function toast(msg, undo = false, ms = 2600) {
  if (LS.full && undo) { msg = "Pas enregistré : mémoire du téléphone pleine."; undo = false; } // jamais « noté ✓ » sur un ajout perdu
  document.getElementById("toastText").textContent = msg;
  document.getElementById("toastUndo").classList.toggle("hidden", !undo);
  const t = document.getElementById("toast"); t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms);
}
function act(msg, fn) { undoSnap = JSON.stringify(S); fn(); save(); render(); if (msg) toast(msg, true); }
let audio;
function unlockAudio() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== "running") audio.resume().catch(() => {}); } catch (e) {} }
function beep() {
  try { navigator.vibrate?.([180, 90, 180]); } catch (e) {}
  if (!audio) return;
  try { if (audio.state !== "running") audio.resume().catch(() => {}); } catch (e) {} // iOS met le son en pause après un appel ou une coupure
  try { [0, .22, .44].forEach((d, i) => { const o = audio.createOscillator(), g = audio.createGain(); o.type = "sine"; o.frequency.value = i === 2 ? 1320 : 880; o.connect(g); g.connect(audio.destination); const t = audio.currentTime + d; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .18); o.start(t); o.stop(t + .2); }); } catch (e) {}
}
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas"); c.className = "confetti"; document.body.appendChild(c);
  const W = c.width = innerWidth * 2, H = c.height = innerHeight * 2, x = c.getContext("2d");
  const cols = ["#FF7A3D", "#FF3D5E", "#E8247A", "#FFC547", "#2FD08A", "#9AA8FF", "#ffffff"];
  const P = Array.from({ length: 140 }, () => ({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * 34, vy: -Math.random() * 38 - 12, r: Math.random() * 360, vr: (Math.random() - .5) * 20, w: 10 + Math.random() * 12, h: 6 + Math.random() * 8, c: cols[Math.random() * cols.length | 0] }));
  let f = 0; (function step() { x.clearRect(0, 0, W, H); for (const p of P) { p.vy += 1.3; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r * Math.PI / 180); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); } if (++f < 110) requestAnimationFrame(step); else c.remove(); })();
}

/* ================= Icônes ================= */
const ic = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  home: ic('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  gym: ic('<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>', 2.2),
  food: ic('<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8a2 2 0 0 1-2 2M17 21V3c-2.2 1-3.3 4-3.3 7.5S15 15 17 15"/>'),
  chart: ic('<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-7"/>'),
  user: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  check: ic('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3),
  plus: ic('<path d="M12 5v14M5 12h14"/>', 2.6),
  minus: ic('<path d="M5 12h14"/>', 2.6),
  del: ic('<path d="M20 6H9l-6 6 6 6h11a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1zM12 10l4 4M16 10l-4 4"/>'),
  send: ic('<path d="M5 12h13M13 6l6 6-6 6"/>', 2.6),
  mic: ic('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  spark: ic('<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/>'),
  flame: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2s5.5 5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.4 1.2-4.2 1.2-4.2S8.4 11.5 10.5 11.5C10.5 7 12 2 12 2z"/></svg>',
  trophy: ic('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4.5M17 6h3a3 3 0 0 1-3 4.5"/>'),
  swap: ic('<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>'),
  clock: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  info: ic('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  warn: ic('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>'),
  bell: ic('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>'),
  scale: ic('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 9a5 5 0 0 1 8 0l-3 3"/>'),
  tape: ic('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="2"/><path d="M17 10v7h4"/>'),
  pill: ic('<path d="M10.5 3.5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7z"/><path d="m7 10 7 7"/>'),
  can: ic('<path d="M7 5h10l-1 15H8zM7 5l1-2h8l1 2"/><path d="M4 4l16 16"/>'),
  cup: ic('<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2M12 3v2"/>'),
  moon: ic('<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>'),
  camera: ic('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  lock: ic('<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  star: ic('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
  target: ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
  book: ic('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5"/>'),
  watch: ic('<rect x="6" y="6" width="12" height="12" rx="3.5"/><path d="M9 6l.8-3.5h4.4L15 6M9 18l.8 3.5h4.4L15 18M12 9.5V12l1.6 1.2"/>'),
  sync: ic('<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9"/><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2"/>'),
};
const small = (svg, s = 16) => svg.replace("<svg", `<svg style="width:${s}px;height:${s}px"`);

/* ================= Composants ================= */
function ring(pct, color, size, w, inner = "", track = "") {
  const r = (size - w) / 2, c = 2 * Math.PI * r, p = Math.min(1, Math.max(0, pct));
  return `<div class="ringwrap" style="width:${size}px;height:${size}px"><svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${w}" ${track ? `style="stroke:${track}"` : ""}/><circle class="pr" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${w}" stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${p > 0 ? c * (1 - p) : c}" style="--c:${c}"/></svg>${inner ? `<div class="ringin">${inner}</div>` : ""}</div>`;
}
function kcalRing(pct, size, w, inner) {
  const r = (size - w) / 2, c = 2 * Math.PI * r, p = Math.min(1, Math.max(0, pct));
  return `<div class="ringwrap" style="width:${size}px;height:${size}px"><svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><linearGradient id="kg${size}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF7A3D"/><stop offset=".55" stop-color="#FF3D5E"/><stop offset="1" stop-color="#E8247A"/></linearGradient></defs><circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${w}"/><circle class="pr" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${w}" stroke="url(#kg${size})" stroke-dasharray="${c}" stroke-dashoffset="${p > 0 ? c * (1 - p) : c}" style="--c:${c}"/></svg><div class="ringin">${inner}</div></div>`;
}
// Couleurs des grandeurs, les mêmes partout (vérifiées : lisibles sur fond sombre, distinctes pour les daltoniens).
const COL = { kcal: ["#FF7A3D", "#E8247A"], prot: ["#7C8CF8", "#B3BCFF"], steps: ["#6AAE2A", "#B4E45E"], hab: ["#E5A21B", "#FFD36B"] };
// Anneaux concentriques façon montre : un par grandeur, la piste teintée de sa couleur.
// Anneaux concentriques. Chaque anneau part de sa dernière valeur affichée : il se remplit sous tes yeux quand tu notes quelque chose.
const RPREV = {};
function rings(rs, size, w, gap, inner) {
  let defs = "", body = "";
  rs.forEach((r, i) => {
    const rad = (size - w) / 2 - i * (w + gap), c = 2 * Math.PI * rad, p = Math.min(1, Math.max(0, r.p || 0)), id = `rg${r.id}${size}`;
    const to = +(p > 0 ? c * (1 - p) : c).toFixed(2), from = RPREV[id] ?? to; RPREV[id] = to;
    defs += `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${r.c[0]}"/><stop offset="1" stop-color="${r.c[1]}"/></linearGradient>`;
    body += `<circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${rad}" stroke-width="${w}"/><circle class="pr" cx="${size / 2}" cy="${size / 2}" r="${rad}" stroke-width="${w}" stroke="url(#${id})" stroke-dasharray="${c}" stroke-dashoffset="${from}" data-to="${to}" style="--c:${c}"/>`;
  });
  return `<div class="ringwrap" style="width:${size}px;height:${size}px"><svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><defs>${defs}</defs>${body}</svg>${inner ? `<div class="ringin rcen">${inner}</div>` : ""}</div>`;
}
function ringsGo(root = document) { const n = root.querySelectorAll(".ring .pr[data-to]"); if (n.length) requestAnimationFrame(() => requestAnimationFrame(() => n.forEach(e => e.setAttribute("stroke-dashoffset", e.dataset.to)))); }
// Retour haptique sur iPhone (iOS 18 et plus) : un interrupteur caché, « touché » au moment du geste. Sans effet ailleurs.
let hapL = null;
function hapt() {
  try { if (!hapL) { hapL = document.createElement("label"); hapL.setAttribute("aria-hidden", "true"); hapL.style.cssText = "position:fixed;left:-300px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none"; hapL.innerHTML = '<input type="checkbox" switch tabindex="-1">'; document.body.appendChild(hapL); } hapL.click(); } catch (e) {}
}
const GRAD = "linear-gradient(90deg,#FF7A3D,#E8247A)";
const bar = (pct, color) => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, pct * 100))}%;background:${color}"></i></div>`;
const macroRow = (l, v, g, c) => `<div class="macro"><span class="lbl">${l}</span><span class="v">${int(v)}<small> / ${int(g)} g</small></span>${bar(v / (g || 1), c)}</div>`;
const note = (k, t, icon) => `<div class="note ${k}">${icon || { warn: I.warn, ok: I.check, info: I.info, ai: I.spark, next: I.clock }[k] || I.info}<div>${t}</div></div>`;
function lineChart(points, { color = "#FF5A36", target = null, avg = null, unit = "kg", h = 150 } = {}) {
  if (points.length < 2) return `<div class="empty">Il faut au moins 2 mesures pour tracer la courbe.</div>`;
  // Tracé à gauche, échelle (haut / bas, en valeurs) dans une marge à droite : l'axe ne part pas de zéro, il faut pouvoir le lire.
  const W = 340, PW = W - 46, H = h, gid = "lg" + color.slice(1), vals = points.map(p => p.v).concat(target ? [target] : []).concat(avg ? avg.map(a => a.v) : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1.5) { const m = (hi + lo) / 2; lo = m - .75; hi = m + .75; }
  const t0 = dOf(points[0].d).getTime(), t1 = dOf(points[points.length - 1].d).getTime();
  const X = d => 6 + (dOf(d).getTime() - t0) / Math.max(1, t1 - t0) * (PW - 12), Y = v => 12 + (hi - v) / (hi - lo) * (H - 30);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
  for (let i = 0; i < 3; i++) { const y = 12 + i * (H - 30) / 2; s += `<line x1="0" x2="${PW}" y1="${y}" y2="${y}" stroke="#ffffff0d"/>`; }
  s += `<text x="${W}" y="16" text-anchor="end">${fmt(hi)}</text><text x="${W}" y="${H - 14}" text-anchor="end">${fmt(lo)} ${unit}</text>`;
  if (target) s += `<line x1="0" x2="${PW}" y1="${Y(target)}" y2="${Y(target)}" stroke="#2FD08A" stroke-dasharray="4 5" opacity=".8"/><text x="4" y="${Y(target) - 6}" style="fill:#2FD08A">cible ${fmt(target)} ${unit}</text>`;
  const line = arr => arr.map((p, i) => (i ? "L" : "M") + X(p.d).toFixed(1) + " " + Y(p.v).toFixed(1)).join(" ");
  const src = avg && avg.length > 1 ? avg : points;
  s += `<path d="${line(src)} L${X(src[src.length - 1].d)} ${H - 18} L${X(src[0].d)} ${H - 18}Z" fill="url(#${gid})"/>`;
  if (src === avg) for (const p of points) s += `<circle cx="${X(p.d)}" cy="${Y(p.v)}" r="2.6" fill="#ffffff55"/>`;
  s += `<path d="${line(src)}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  if (src !== avg && points.length <= 24) for (const p of points.slice(0, -1)) s += `<circle cx="${X(p.d)}" cy="${Y(p.v)}" r="3.5" fill="${color}" stroke="#15171C" stroke-width="2"/>`;
  const L = src[src.length - 1]; s += `<circle cx="${X(L.d)}" cy="${Y(L.v)}" r="6" fill="${color}" stroke="#15171C" stroke-width="3"/>`;
  s += `<text x="0" y="${H - 2}">${shortDate(points[0].d)}</text><text x="${PW}" y="${H - 2}" text-anchor="end">${shortDate(points[points.length - 1].d)}</text>`;
  return s + "</svg>";
}
// Barres. o.goal : ligne d'objectif en pointillés, les jours qui l'atteignent en plein, les autres en pâle.
// Sans objectif : la dernière barre (la période en cours) en couleur, les autres en o.dim (ou en pâle).
function bars(vals, labels, color, o = {}) {
  const W = 340, H = 110, n = vals.length, max = Math.max(...vals, o.goal ? o.goal * 1.08 : 1, 1), bw = W / n;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + 18}">`;
  vals.forEach((v, i) => { const h = Math.max(4, v / max * H), x = i * bw + bw * .18, w = bw * .64, on = o.goal ? v >= o.goal : i === n - 1;
    s += `<rect x="${x}" y="${H - h}" width="${w}" height="${h}" rx="${Math.min(6, w / 2)}" fill="${v <= 0 ? "#272B34" : on || !o.dim ? color : o.dim}" opacity="${v <= 0 || on || o.dim ? 1 : .42}"/>`; if (labels[i]) s += `<text x="${x + w / 2}" y="${H + 15}" text-anchor="middle">${labels[i]}</text>`; });
  if (o.goal) { const y = H - o.goal / max * H; s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#F5F6F8" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="4 4"/>`; }
  return s + "</svg>";
}

/* ================= Nutrition : analyse locale ================= */
const FOOD_IDX = FOODS.flatMap(f => f.a.map(a => ({ a, f, re: new RegExp("(^|\\s)" + escRe(a).replace(/ /g, "s? ") + "s?(?=\\s|$)") }))).sort((x, y) => y.a.length - x.a.length);
const WORDN = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, demi: .5, demie: .5 };
const UNITW = { poignee: 30, bol: 250, assiette: 300, verre: 200, canette: 330, carre: 10, scoop: 30, dose: 25, cuillere: 15, cas: 15, cac: 5, pot: 125, tranche: 35, part: 120 };
function parseTime(t) { const m = t.match(/(?:\b(?:a|vers)\s+)?\b(\d{1,2})\s*h\s*(\d{2})?(?=\s|$)/); if (!m || +m[1] > 23) return { time: null, rest: t }; return { time: pad(+m[1]) + ":" + pad(+(m[2] || 0)), rest: t.replace(m[0], " ") }; }
// Analyse locale (sans IA) : « 1,5 kg de poulet », « 200 g poulet 100 g riz », « steak frites salade », « skyr 0% », « 1/2 baguette ».
const COOKED = { "Riz (cru)": "Riz cuit", "Pâtes (sèches)": "Pâtes cuites" }; // un bol ou une assiette, c'est cuit
const STOPW = /\b(j ai|jai|mange|manger|bu|boire|pris|ce midi|ce soir|ce matin|a midi|le soir|le matin|un peu|du|de la|des|de|d|le|la|les|l|un|une|au|aux|a la|en|fait|ecart|craque|triche|cheat|plus|aussi|encore|avec|sans|petit|petite|gros|grosse|bon|bonne|tres|vers|environ)\b/g;
function qtyOf(q, f) { // quantité lue dans un bout de texte, en g ou ml ; null si rien
  const mq = q.match(/(\d+(?:\.\d+)?)\s*(kg|g|gr|grammes?|ml|cl|l|litres?)\b/);
  if (mq) { const n = parseFloat(mq[1]), u = mq[2]; return { g: /^(kg|l|litre)/.test(u) ? n * 1000 : u === "cl" ? n * 10 : n }; }
  const mn = q.match(/(\d+(?:\.\d+)?)/), mw = q.match(/\bdemie?\b/) || q.match(/\b(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\b/);
  const uw = Object.keys(UNITW).find(w => new RegExp("\\b" + w + "s?\\b").test(q));
  const n = mn ? parseFloat(mn[1]) : mw ? WORDN[mw[1] || mw[0]] : null;
  if (n == null && !uw) return null;
  return { n, uw };
}
function parseLocal(text) {
  let t = norm(text).replace(/(\d),(\d)/g, "$1.$2").replace(/\b(\d+)\s*\/\s*(\d+)\b/g, (m, x, y) => +y ? String(+x / +y) : m).replace(/\b(\d+(?:\.\d+)?)\s*%/g, "$1 %");
  const tm = parseTime(t); t = tm.rest;
  t = t.replace(/\bomelettes?\s+(?:de\s+|a\s+|aux?\s+|avec\s+)?(\d+(?:\.\d+)?|deux|trois|quatre|cinq|six)\s+(oeufs?)\b/g, "$1 $2"); // « omelette 3 oeufs » : les œufs, une fois
  // « 5 % », « 0 % » : sert à reconnaître l'aliment (steak haché 5 % ≠ 15 %), jamais compté comme une quantité.
  const noPct = s => s.replace(/\d+(?:\.\d+)?\s%|%/g, m => " ".repeat(m.length));
  const ecart = /\b(ecart|craque|triche|cheat)/.test(t);
  const chunks = t.split(/,|;|\+|\bet\b|\bavec\b|\bpuis\b/).map(s => s.trim()).filter(s => s.length > 1);
  const items = [], unknown = [];
  for (const ch of chunks) {
    // tous les aliments du morceau, dans l'ordre ; chacun prend la quantité juste avant lui, sinon juste après
    let rest = ch; const hits = [];
    for (const x of FOOD_IDX) { const m = rest.match(x.re); if (!m) continue; const at = m.index + m[1].length, len = m[0].length - m[1].length;
      hits.push({ f: x.f, at, end: at + len }); rest = rest.slice(0, at) + " ".repeat(len) + rest.slice(at + len); }
    rest = noPct(rest);
    if (!hits.length) { if (noPct(ch).replace(STOPW, "").replace(/[\d.]+/g, "").trim().length > 1) unknown.push(ch); continue; }
    hits.sort((p, q) => p.at - q.at);
    const cq = noPct(ch), segs = hits.map((h, i) => cq.slice(i ? hits[i - 1].end : 0, h.at)).concat(cq.slice(hits[hits.length - 1].end)), used = new Set();
    hits.forEach((h, i) => {
      let f = h.f, q = null;
      for (const j of [i, i + 1]) { if (used.has(j)) continue; q = qtyOf(segs[j], f); if (q) { used.add(j); break; } }
      if (q?.uw && /bol|assiette|part/.test(q.uw) && COOKED[f.n]) f = FOODS.find(x => x.n === COOKED[f.n]) || f;
      let g = !q ? (f.d || f.u || 100) : q.g != null ? q.g : (q.uw ? UNITW[q.uw] : (f.u || f.d || 100)) * (q.n ?? 1);
      g = Math.round(g); if (!(g > 0)) return;
      const liquid = /lait|jus|soda|biere|vin|boisson|cafe|alcool|\bthe\b/.test(norm(f.n));
      items.push({ name: `${f.n} · ${g} ${liquid ? "ml" : "g"}`, kcal: Math.round(f.k * g / 100), prot: round2(f.p * g / 100), carbs: round2(f.c * g / 100), fat: round2(f.f * g / 100), ecart: !!f.x, food: norm(f.n) });
    });
    const left = rest.replace(/(\d+(?:\.\d+)?)\s*(kg|g|gr|grammes?|ml|cl|l|litres?)\b/g, " ").replace(new RegExp("\\b(" + Object.keys(UNITW).join("|") + ")s?\\b", "g"), " ").replace(STOPW, " ").replace(/\b(deux|trois|quatre|cinq|six|sept|huit|neuf|dix|demie?)\b/g, " ").replace(/[\d.]+/g, " ").replace(/\s+/g, " ").trim();
    if (left.length > 3) unknown.push(left);
  }
  return { items, unknown, time: tm.time, ecart };
}
const macros = meals => ({ kcal: sum(meals, m => m.kcal), protein: sum(meals, m => m.prot), carbs: sum(meals, m => m.carbs), fat: sum(meals, m => m.fat) });
function weekCheats(k) { const mon = addDays(k, -((dOf(k).getDay() + 6) % 7)); let n = 0; for (let i = 0; i < 7; i++) n += peek(addDays(mon, i)).meals.filter(m => m.kind === "cheat").length; return n; }

/* ================= Coach (règles du plan) ================= */
function foodTips(k) {
  const L = liveMeals(k), dp = dayPlan(k), d = peek(k), m = macros(d.meals), now = nowMin(), isToday = k === today(), tips = [], ms = mealSt(k), skip = ms.skip;
  const eaten = ms.done;
  const trained = !!d.workout || (S.active && S.active.k === k && !S.active.edit);
  const post = L.meals.find(x => x.post), wEnd = d.workout?.end ? minOfTs(d.workout.end) : null;
  // Repas d'après séance : coché dans le plan, ou au moins 20 g de protéines notés après la fin de la séance.
  const after = wEnd != null ? wEnd - 15 : post ? tOrd(post.time) - 60 : 0;
  const postOk = post && (eaten(post.id) || sum(d.meals.filter(x => tOrd(x.time) >= after), x => x.prot) >= 20);
  if (isToday && post && !postOk && trained) tips.push({ k: "warn", id: "post", t: `<b>${esc(post.slot)} · après la salle : obligatoire.</b> ${esc(post.items)}.` });
  const ban = PLAN.habits.find(h => h.id === "noenergy");
  if (ban && (!ban.until || k <= ban.until) && d.meals.some(x => /boisson energisante/.test(x.food || norm(x.name)))) tips.push({ k: "warn", t: "Monster ou Celsius noté : c'est la première piste pour ta fatigue. Un café avant 15 h à la place." });
  if (d.meals.some(x => /^cafe/.test(x.food || norm(x.name)) && tOrd(x.time) >= 15 * 60)) tips.push({ k: "warn", t: "Café après 15 h : il coûte environ 45 min de sommeil. Demain, avant 15 h." });
  if (d.meals.some(x => x.ecart && x.kind !== "cheat")) tips.push({ k: "info", t: L.on ? "Écart noté. Pas de panique : tu ne sautes rien, la suite de ta journée s'ajuste un peu." : "Écart noté. Pas de panique : reprends le plan au prochain repas, sans rien sauter." });
  const cheat = PLAN.nutrition.cheat;
  if (cheat && weekCheats(k) > cheat.perWeek) tips.push({ k: "warn", t: `Déjà ${weekCheats(k)} écarts (${esc(cheat.label.toLowerCase())}) cette semaine : la limite, c'est ${cheat.perWeek}.` });
  const left = dp.kcal - m.kcal, leftP = dp.p - m.protein;
  if (left < -150) tips.push({ k: "warn", t: `Tu dépasses de ${int(-left)} kcal. Pour la suite : protéines maigres et légumes, pas de féculents ni de sucre.` });
  if (isToday) {
    if (L.on) { const ch = L.meals.filter(x => x.live); tips.push({ k: "info", id: "live", t: `<b>Ta journée s'ajuste.</b> ${L.delta < 0 ? `${int(-L.delta)} kcal de plus que prévu jusqu'ici` : `${int(L.delta)} kcal de moins que prévu jusqu'ici`} : ${ch.map(x => `${esc(x.slot.toLowerCase())}, ${x.live.map(c => esc(chgTxt(c))).join(", ")}`).join(" ; ")}. Protéines inchangées.` }); }
    const next = L.meals.find(x => !eaten(x.id) && !skip.has(x.id) && tOrd(x.time) + 90 >= now);
    const missed = L.meals.filter(x => !eaten(x.id) && !skip.has(x.id) && tOrd(x.time) + 90 < now);
    if (next && left > 0) tips.push({ k: "next", id: "next", t: `<b>Prochain repas à ${hmTxt(next.time)} · ${esc(next.slot)}</b><br><span class="mut">${esc(next.items)}</span>` });
    if (missed.length && left > 300) tips.push({ k: "info", id: "missed", t: `${missed.map(x => esc(x.slot)).join(", ")} : pas encore coché${missed.length > 1 ? "s" : ""}. Mangé ? Touche « Mangé » dans le plan, plus bas.` });
    // Repas sauté : ses protéines manquent. Le reste s'ajuste en calories, mais pas en protéines.
    const pExp = m.protein + sum(L.meals.filter(x => !eaten(x.id) && !skip.has(x.id)), x => x.p), gap = Math.round(dp.p - pExp);
    if (skip.size && gap >= 15) { const sk = Math.ceil(gap / .11 / 50) * 50; tips.push({ k: "warn", id: "prot", t: `Repas sauté : il te manquera <b>${gap} g de protéines</b>. Ajoute ${sk} g de skyr (ou du blanc de poulet) à ton prochain repas.` }); }
    else if (leftP > 30 && now > 18 * 60 && left > -150) tips.push({ k: "info", id: "prot", t: `Il te manque ${int(leftP)} g de protéines : ne saute ni la collation ni le dîner.` });
  }
  if (!tips.length) tips.push({ k: "ok", t: Math.abs(left) <= 150 ? "Journée pile dans le plan. Parfait." : "Tout est dans le plan. Continue comme ça." });
  return tips;
}
function habitDone(h, k) {
  const d = peek(k);
  if (h.auto === "weight") return S.weights.some(w => w.d === k);
  if (h.auto === "waist") return S.waist.some(w => w.d === k);
  if (h.food === "creatine" && d.meals.some(m => /creatine/.test(m.food || norm(m.name)))) return true;
  return !!d.checks[h.id];
}
const habitsFor = k => PLAN.habits.filter(h => (!h.until || k <= h.until) && (h.dow == null || h.dow === dow(k)));
/* ================= Séance : logique ================= */
const exT = e => ({ rest: e.rest || 90, inc: e.inc ?? 2.5, unit: e.unit || "", rir: e.rir || "", cue: e.cue || "", perHand: !!e.perHand, muscle: e.muscle || "" });
function startWorkout(dayId, form = "ok", after = false) {
  const k = cur(), back = k < today(), late = back || after, pd = progDays().find(d => d.id === dayId); if (!pd) return;
  if (peek(k).workout) { toast(late ? "Séance déjà notée ce jour-là : touche Corriger." : "Séance déjà faite aujourd'hui. Jamais deux le même jour."); return; }
  unlockAudio();
  const wid = uid(), lt = lightOn(k), avoided = [];
  const exs = pd.exercises.map(e => {
    // Contrainte du moment (douleur, matériel) : l'alternative du programme d'office.
    const av = avoidOf(e.name, k), useAlt = !!(av && e.alt), nm = useAlt ? e.alt : e.name; if (av) avoided.push({ e: e.name, alt: useAlt ? e.alt : "", why: av.text });
    const rec = back ? null : S.next[nm], prev = lastSession(nm, null, k);
    const sets = exSets(e, k).slice(0, lt ? Math.max(1, exSets(e, k).length - 1) : undefined).map((s, i) => {
      const r = rec?.sets?.[i], p = prev?.sets[i] || prev?.sets[prev.sets.length - 1];
      // Première fois : reps au bas de la fourchette. Cocher sans modifier ne doit pas faire monter la charge la fois suivante.
      return { id: uid(), min: s.min, max: s.max, kg: r?.kg ?? p?.kg ?? s.kg ?? 0, reps: r?.reps ?? p?.reps ?? s.min, done: false };
    });
    return { name: e.name, alt: e.alt || "", useAlt, t: exT(e), sets, ...(av ? { why: av.text } : {}) };
  });
  act(null, () => { S.active = { v3: 1, id: wid, k, dayId, name: pd.name, start: Date.now(), cur: 0, warm: false, fin: {}, exs, form, deload: deloadOn(k), ...(lt && !deloadOn(k) ? { light: true } : {}), ...(late ? { late: true } : {}) }; S.rest = null; tab = "gym"; });
  window.scrollTo(0, 0);
  const avTxt = avoided.length ? ` ${avoided.map(x => x.alt ? `${x.e} → ${x.alt}` : `${x.e} : à éviter`).join(" · ")} (${avoided[0].why}).` : "";
  if (avTxt && !back) { toast(`Adapté :${avTxt}`); return; }
  toast(back ? `Séance du ${longDate(k).toLowerCase()} : touche ✓ sur chaque série faite.` : late ? "Touche ✓ sur chaque série faite, puis Enregistrer." : deloadOn(k) ? "Semaine allégée : une série de moins partout." : lt ? "Séance allégée : une série de moins partout." : form === "top" ? "En forme : vise le haut de la fourchette, sans toucher à la réserve. 🔥" : form === "vide" ? "Séance normale, en gardant ta réserve. Je surveille." : "C'est parti. Bonne séance 💪");
}
const exName = e => e.useAlt && e.alt ? e.alt : e.name;
// Rouvre une séance terminée pour corriger charges, répétitions, séries oubliées.
function reopenWorkout(k) {
  const d = peek(k), w = d.workout; if (!w || S.active) return;
  const pd = progDays().find(x => x.id === w.dayId), byI = (a, b) => (a.i ?? 0) - (b.i ?? 0) || (a.t || 0) - (b.t || 0);
  const used = new Set(), exs = [];
  for (const e of pd?.exercises || []) {
    const mine = d.sets.filter(s => !used.has(s.id) && (s.ex === e.name || (e.alt && s.ex === e.alt))).sort(byI), plan = exSets(e, k);
    mine.forEach(s => used.add(s.id));
    exs.push({ name: e.name, alt: e.alt || "", useAlt: !!e.alt && mine.some(s => s.ex === e.alt), t: exT(e), sets: Array.from({ length: Math.max(plan.length, mine.length) }, (_, i) => {
      const s = mine[i], p = plan[i] || plan[plan.length - 1];
      return s ? { id: s.id, min: p.min, max: p.max, kg: s.kg, reps: s.reps, done: true, t: s.t } : { id: uid(), min: p.min, max: p.max, kg: mine[mine.length - 1]?.kg ?? p.kg ?? 0, reps: p.max, done: false };
    }) });
  }
  for (const name of [...new Set(d.sets.filter(s => !used.has(s.id)).map(s => s.ex))]) exs.push({ name, alt: "", useAlt: false, t: exT({}), sets: d.sets.filter(s => s.ex === name).sort(byI).map(s => ({ id: s.id, min: 8, max: 12, kg: s.kg, reps: s.reps, done: true, t: s.t })) });
  const wid = d.sets.find(s => s.wid)?.wid || uid();
  for (const e of exs) for (const st of e.sets) if (st.done) st.pr = isPR(exName(e), wid, k, st, e.sets); // records gardés à la réouverture
  act(null, () => { S.active = { v3: 1, id: wid, k, dayId: w.dayId, name: w.name, start: w.start || Date.now(), cur: 0, warm: !!w.warm, fin: { ...(w.fin || {}) }, exs, form: w.form || "ok", deload: deloadOn(k), edit: { workout: JSON.parse(JSON.stringify(w)), sets: d.sets.map(s => ({ ...s })) } }; S.rest = null; tab = "gym"; });
  window.scrollTo(0, 0);
  toast("Corrige ce que tu veux, puis touche Enregistrer.");
}
function curIndex() { const a = S.active; if (a.edit && a.exs[a.cur]) return a.cur; if (a.exs[a.cur]?.sets.some(s => !s.done)) return a.cur; const i = a.exs.findIndex(e => e.sets.some(s => !s.done)); return i < 0 ? a.cur : i; }
function toggleSet(ei, si) {
  const a = S.active, ex = a.exs[ei], st = ex.sets[si], name = exName(ex);
  unlockAudio();
  if (st.done) { act("Série annulée", () => { st.done = false; st.pr = false; const d = day(a.k); d.sets = d.sets.filter(x => x.id !== st.id); S.rest = null; }); return; }
  undoSnap = JSON.stringify(S);
  st.done = true; st.t = Date.now(); const pr = st.pr = isPR(name, a.id, a.k, st, ex.sets);
  day(a.k).sets.push({ id: st.id, ex: name, reps: st.reps, kg: st.kg, t: st.t, wid: a.id, i: si });
  if (ex.sets.every(s => s.done)) { const ni = a.exs.findIndex(e => e.sets.some(s => !s.done)); if (ni >= 0) a.cur = ni; } else a.cur = ei;
  const finished = a.exs.every(e => e.sets.every(s => s.done));
  const after = a.late || a.edit; // saisie après coup : pas de minuteur de repos
  S.rest = finished || after ? null : { until: Date.now() + ex.t.rest * 1000, total: ex.t.rest, beeped: false };
  save(); render();
  if (pr) { confetti(); toast(`🏆 Record sur ${name} : ${fmt(st.kg)} kg × ${st.reps}`); }
  else toast(finished ? (after ? "Tout est noté. Touche Enregistrer." : "Dernière série ! Termine ta séance.") : after ? "Série notée" : `Série validée · repos ${restTxt(ex.t.rest)}`, true);
}
function recommend(ex) {
  const done = ex.sets.filter(s => s.done); if (!done.length) return null;
  const t = ex.t, u = t.unit === "sec" ? "s" : "reps", inc = t.inc || 0;
  const tiers = {}; ex.sets.forEach((s, i) => { (tiers[s.min + "-" + s.max] ||= []).push({ s, i }); });
  const out = ex.sets.map(s => ({ kg: s.kg, reps: s.reps })), tips = []; let up = false;
  const multi = Object.keys(tiers).length > 1;
  for (const key in tiers) {
    const arr = tiers[key], ds = arr.filter(x => x.s.done); if (!ds.length) continue;
    const { min, max } = arr[0].s, kg = Math.max(...ds.map(x => x.s.kg)), lab = multi ? (arr[0].i === 0 ? "1re série : " : "les suivantes : ") : "";
    const allTop = ds.length === arr.length && ds.every(x => x.s.reps >= max && x.s.kg >= kg);
    if (allTop) {
      if (inc > 0 && kg > 0) { const nk = round2(kg + inc); arr.forEach(x => out[x.i] = { kg: nk, reps: min }); tips.push(`${lab}tout au max à ${fmt(kg)} kg, passe à ${fmt(nk)} kg et vise ${min} ${u}`); up = true; }
      else if (kg === 0 && u === "reps" && inc > 0) { arr.forEach(x => out[x.i] = { kg, reps: max }); tips.push(`${lab}note ta charge la prochaine fois, je calculerai ta progression`); }
      else { arr.forEach(x => out[x.i] = { kg, reps: max }); tips.push(`${lab}au max : ralentis la descente`); }
    } else if (ds.some(x => x.s.reps < min)) { arr.forEach(x => out[x.i] = { kg, reps: min }); tips.push(`${lab}garde ${fmt(kg)} kg, vise ${min} ${u} partout`); }
    else { const tg = Math.min(max, Math.min(...ds.map(x => x.s.reps)) + 1); arr.forEach(x => out[x.i] = { kg, reps: tg }); tips.push(`${lab}garde ${fmt(kg)} kg, vise ${tg} ${u}`); }
  }
  let tip = cap(tips.join(" · ")) + ".";
  if (up) tip += " Cran trop gros ? Nouvelle charge sur la 1re série seulement.";
  return { sets: out, tip, up };
}
function finishWorkout() {
  const a = S.active; if (!a) return;
  const sets = a.exs.flatMap(e => e.sets.filter(s => s.done).map(s => ({ ...s, ex: exName(e) })));
  const prs = [...new Set(sets.filter(s => s.pr).map(s => s.ex))];
  const recs = a.exs.map(e => ({ name: exName(e), r: recommend(e) })).filter(x => x.r);
  const old = a.edit?.workout, late = !!(a.late || old?.late);
  // Séance restée ouverte (app fermée sans « Terminer ») : elle finit 2 min après la dernière série, pas au réveil.
  const lastT = Math.max(0, ...sets.map(x => x.t || 0)), endNow = lastT && Date.now() - lastT > 45 * 60000 ? lastT + 2 * 60000 : Date.now();
  const start = old ? old.start : late ? null : a.start, end = old ? old.end : late ? null : endNow;
  const later = name => Object.keys(S.days).some(k => k > a.k && S.days[k].sets.some(s => s.ex === name));
  const latest = !Object.keys(S.days).some(k => k > a.k && S.days[k].workout);
  const summary = { name: a.name, k: a.k, dur: start && end ? end - start : null, sets: sets.length, volume: volOf(sets), prs, recs, edit: !!a.edit, late };
  act(null, () => {
    recs.forEach(x => { if (!later(x.name)) S.next[x.name] = { sets: x.r.sets, tip: x.r.tip }; }); // une vieille séance ne remplace pas la consigne d'une plus récente
    const d = day(a.k); d.done = true;
    d.workout = { dayId: a.dayId, name: a.name, start, end, volume: summary.volume, sets: summary.sets, fin: a.fin, warm: a.warm, form: a.form || "ok", ...(late ? { late: true } : {}) };
    S.active = null; S.rest = null; if (latest) S.lastSummary = summary; tab = "today";
  });
  summary.stalled = recs.map(x => x.name).filter(stalled);
  showSummary(summary, !a.edit);
}
let sumShown = null;
function showSummary(s, party) {
  const post = dayPlan(s.k || today()).meals.find(m => m.post); if (sumShown !== s && !AIOUT.aiOut?.live) delete AIOUT.aiOut; sumShown = s; // pas l'analyse de la séance d'avant
  sheet(`<h3>${s.edit ? "Séance corrigée" : s.late ? "Séance notée" : "Séance terminée"}</h3>${s.k && s.k !== today() ? `<div class="lbl" style="margin:-6px 2px 12px">${longDate(s.k)}</div>` : ""}
  <div class="kpis"><div class="card"><div class="num">${s.dur ? Math.max(1, Math.round(s.dur / 60000)) : "—"}<span class="sm mut"> min</span></div><div class="lbl">durée</div></div>
  <div class="card"><div class="num">${s.sets}</div><div class="lbl">séries</div></div><div class="card"><div class="num">${int(s.volume)}</div><div class="lbl">kg soulevés</div></div></div>
  ${s.prs.length ? note("ok", `<b>${plural(s.prs.length, "record")}</b> : ${s.prs.map(esc).join(", ")}`, I.trophy) : ""}
  ${(s.stalled || []).length ? note("warn", `<b>Rien ne bouge depuis 3 séances</b> sur ${s.stalled.map(esc).join(", ")}. Vérifie sommeil, repas et repos avant de changer l'exercice.`) : ""}
  <h2>La prochaine fois</h2>
  <div class="list">${s.recs.map(x => `<div class="item"><div class="grow"><div class="t">${esc(x.name)}</div><div class="sm mut">${esc(x.r.tip)}</div></div></div>`).join("") || `<div class="empty">Aucune série validée.</div>`}</div>
  ${post && s.k === today() ? note("next", `<b>Maintenant : ${esc(post.slot).toLowerCase()}, obligatoire.</b> ${esc(post.items)}.`) : ""}
  ${Host.sample ? `<div style="height:10px"></div><button class="cta soft sm" data-act="aiWorkout">${I.spark} Analyse du coach (Claude)</button><div id="aiOut" style="margin-top:10px">${aiShow("aiOut")}</div>` : ""}
  <div style="height:10px"></div><button class="cta sm" data-act="closeSheet">Fermer</button>`);
  if (party) confetti();
}

/* ================= Progression : points, niveaux, bilans, paliers ================= */
let memo = null, xpLast = null, photosOK = true;
const M = (key, f) => { memo ||= new Map(); if (!memo.has(key)) memo.set(key, f()); return memo.get(key); };
const byD = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
const monday = k => addDays(k, -((dOf(k).getDay() + 6) % 7));
const startKey = () => PLAN.start || PLAN.phases[0]?.from || today();
// Premier jour noté : début du plan, ou premier jour où l'app a servi s'il a commencé après. Les jours d'avant ne sont pas des zéros.
const scoreFrom = () => M("from", () => { const s0 = startKey(), wd = new Set(S.weights.filter(w => w.src !== "garmin").map(w => w.d)); // une pesée de la balance n'est pas une journée où l'app a servi
  return Object.keys(S.days).filter(k => { const d = S.days[k]; return k >= s0 && (d.meals?.length || d.sets?.length || d.workout || d.acts?.length || wd.has(k) || Object.values(d.checks || {}).some(Boolean)); }).sort()[0] || s0; });
function allKeys() { return M("keys", () => { const s = new Set(Object.keys(S.days)); for (const a of [S.weights, S.waist, S.photos]) for (const x of a) s.add(x.d); return [...s].filter(k => k <= today()).sort(); }); }
function dayScore(k) { return M("sc" + k, () => {
  const d = peek(k), dp = dayPlan(k), m = macros(d.meals), hs = habitsFor(k), hd = hs.filter(h => habitDone(h, k)).length, pl = planned(k);
  const train = d.workout ? 40 : pl ? 0 : 40, logged = d.meals.length > 0, dev = logged ? Math.abs(m.kcal - dp.kcal) / dp.kcal : 1;
  const kcal = !logged ? 0 : dev <= .1 ? 25 : dev <= .2 ? 12 : 0;
  const prot = logged ? Math.round(20 * Math.min(1, m.protein / (dp.p * .9))) : 0;
  const hab = hs.length ? Math.round(15 * hd / hs.length) : 15;
  return { total: train + kcal + prot + hab, train, kcal, prot, hab, hd, hn: hs.length, pl, logged, kcalOk: kcal === 25, protOk: prot === 20, m, dp };
}); }
const valid = k => dayScore(k).total >= 70;
function prEvents() { return M("prs", () => { // records : une série qui bat tout ce qui a été fait avant ce jour-là
  const bestOf = {}, out = {};
  for (const k of Object.keys(S.days).sort()) {
    const sets = S.days[k].sets, names = new Set();
    for (const s of sets) { const b = bestOf[s.ex]; if (b && (s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps))) names.add(s.ex); }
    for (const s of sets) { const b = bestOf[s.ex]; if (!b || s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps)) bestOf[s.ex] = s; }
    if (names.size) out[k] = [...names];
  }
  return out;
}); }
function dayXP(k) { return M("xp" + k, () => {
  const d = peek(k), sc = dayScore(k);
  return d.sets.length * 2 + (d.workout ? 40 : 0) + (prEvents()[k]?.length || 0) * 15 + Math.min(5, d.meals.length) * 3 + sc.hd * 5
    + (S.photos.some(p => p.d === k) ? 15 : 0) + (sc.protOk ? 20 : 0) + (sc.kcalOk ? 20 : 0) + (sc.total >= 70 ? 25 : 0);
}); }
const xpTotal = () => M("xpT", () => sum(allKeys(), dayXP));
const LVL_T = ["Recrue", "Lancé", "Régulier", "Solide", "Discipliné", "Costaud", "Machine", "Athlète", "Bête de salle", "Titan", "Légende"];
function level(xp = xpTotal()) { let n = 1; while (50 * n * (n + 1) <= xp) n++; const lo = 50 * (n - 1) * n, hi = 50 * n * (n + 1); return { n, lo, hi, xp, pct: (xp - lo) / (hi - lo), title: LVL_T[Math.min(LVL_T.length - 1, Math.floor((n - 1) / 3))] }; }
function streak() { return M("streak", () => {
  const t = today(), st = startKey(); let n = 0, k = valid(t) ? t : addDays(t, -1);
  while (k >= st && valid(k)) { n++; k = addDays(k, -1); }
  let best = 0, run = 0;
  for (let j = st; j <= t; j = addDays(j, 1)) { if (valid(j)) { run++; best = Math.max(best, run); } else if (j !== t) run = 0; }
  return { n, best: Math.max(best, n) };
}); }
function perfectWeeks() { return M("pw", () => { let n = 0; for (let mon = monday(startKey()); addDays(mon, 6) < today(); mon = addDays(mon, 7)) { const ks = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).filter(k => k >= startKey()); if (ks.length === 7 && ks.filter(k => peek(k).workout).length >= ks.filter(planned).length && ks.filter(valid).length >= 5) n++; } return n; }); }
const avg7 = (k, min = 3) => { const a = S.weights.filter(w => w.d >= addDays(k, -6) && w.d <= k); return a.length >= min ? sum(a, w => w.kg) / a.length : null; };
function periodStats(from, to) {
  const t = today(), end = to > t ? t : to, ks = []; for (let k = from; k <= end; k = addDays(k, 1)) ks.push(k);
  // Le jour en cours ne pèse sur la note et les moyennes qu'une fois validé : un mardi à 19 h ne doit pas plomber la semaine.
  const live = ks[ks.length - 1] === t && dayScore(t).total < 70, f0 = scoreFrom(), kd = (live ? ks.slice(0, -1) : ks).filter(k => k >= f0);
  const sc = kd.map(dayScore), sets = ks.flatMap(k => peek(k).sets), logged = kd.filter(dayComplete);
  const plannedN = ks.filter(k => planned(k) && k >= f0 && (k < t || peek(k).workout)).length, done = ks.filter(k => peek(k).workout).length;
  const mk = k => macros(peek(k).meals), prs = [...new Set(ks.flatMap(k => prEvents()[k] || []))];
  const ups = [];
  for (const name of new Set(sets.map(s => s.ex))) {
    const before = Object.keys(S.days).filter(k => k < from).flatMap(k => S.days[k].sets.filter(s => s.ex === name)), inW = sets.filter(s => s.ex === name);
    if (!before.length) continue; const b0 = before.reduce((a, s) => score(s) > score(a) ? s : a), b1 = inW.reduce((a, s) => score(s) > score(a) ? s : a);
    if (score(b1) > score(b0)) ups.push({ name, a: b0, b: b1, gain: score(b1) / score(b0) - 1 });
  }
  // Volume : comparé aux mêmes jours de la période d'avant (lundi → mercredi contre lundi → mercredi), jamais à une période commencée avant toi.
  const L = diffDays(from, to) + 1, [y0, m0] = from.split("-").map(Number), pad2 = x => String(x).padStart(2, "0");
  const prevFrom = from.slice(5) === "01-01" && L >= 365 ? `${y0 - 1}-01-01` : from.slice(8) === "01" && L >= 28 && L <= 31 ? (m0 === 1 ? `${y0 - 1}-12-01` : `${y0}-${pad2(m0 - 1)}-01`) : addDays(from, -L);
  const pe = addDays(prevFrom, ks.length - 1), prevEnd = pe < from ? pe : addDays(from, -1);
  const prevVol = L > 1 && prevFrom >= f0 ? sum(Object.keys(S.days).filter(k => k >= prevFrom && k <= prevEnd), k => volOf(S.days[k].sets)) : 0, prevPart = end < to;
  const waistIn = S.waist.filter(w => w.d >= from && w.d <= end).sort(byD), waistPrev = S.waist.filter(w => w.d < from).sort(byD).pop();
  return {
    from, start: ks.find(k => k >= f0) || from, end, days: kd.length, live, sc, avg: sc.length ? sum(sc, s => s.total) / sc.length : 0, valid: sc.filter(s => s.total >= 70).length,
    plannedN, done, sets: sets.length, vol: volOf(sets), prevVol, prevPart, prs, ups: ups.sort((a, b) => b.gain - a.gain),
    logged: logged.length, kcal: logged.length ? sum(logged, k => mk(k).kcal) / logged.length : null, planKcal: logged.length ? sum(logged, k => dayPlan(k).kcal) / logged.length : null,
    prot: logged.length ? sum(logged, k => mk(k).protein) / logged.length : null, planProt: logged.length ? sum(logged, k => dayPlan(k).p) / logged.length : null,
    hab: sum(sc, s => s.hd) / Math.max(1, sum(sc, s => s.hn)), weighN: S.weights.filter(w => w.d >= from && w.d <= end).length,
    w0: avg7(addDays(from, -1), 2), w1: avg7(end, 2), waist0: waistPrev || waistIn[0], waist1: waistIn[waistIn.length - 1],
    photos: new Set(S.photos.filter(p => p.d >= from && p.d <= end).map(p => p.d)).size, xp: sum(ks, dayXP), gar: garPeriod(from, end), cheats: ks.reduce((n, k) => n + peek(k).meals.filter(m => m.kind === "cheat").length, 0),
  };
}
const grade = s => s >= 90 ? "A+" : s >= 80 ? "A" : s >= 70 ? "B" : s >= 55 ? "C" : "D";
const gradeCol = s => s >= 80 ? "var(--ok)" : s >= 70 ? "#9BE15D" : s >= 55 ? "var(--warn)" : "#FF6B6B";

/* ---------- Adaptation : dépense réelle, rythme, plancher, semaine allégée ---------- */
function paceBand(ph) { const rs = PLAN.tracking.rules?.[ph.id] || [], lo = rs.find(r => r.metric && r.op === "<"), hi = rs.find(r => r.metric && r.op === ">"); return lo && hi ? { metric: lo.metric, lo: Math.min(lo.v, hi.v), hi: Math.max(lo.v, hi.v) } : null; }
// Journée complète : chaque repas du plan coché, remplacé ou sauté, ou au moins 90 % du plan noté. Les autres (repas oubliés)
// ne comptent dans aucune moyenne : un oubli ne doit jamais passer pour une journée où tu as peu mangé.
function dayComplete(k) { return M("dc" + k, () => { const d = peek(k); if (!d.meals.length) return false; const st = mealSt(k), dp = dayPlan(k);
  return dp.meals.every(m => st.done(m.id) || st.skip.has(m.id)) || macros(d.meals).kcal >= dp.kcal * .9; }); }
function adaptive() { return M("adapt", () => {
  const t = today(), from = addDays(t, -20), ks = []; for (let k = from; k < t; k = addDays(k, 1)) ks.push(k);
  const logged = ks.filter(dayComplete);
  const wA = avg7(addDays(from, 6)), wB = avg7(addDays(t, -1)), span = diffDays(addDays(from, 6), addDays(t, -1));
  const floor = (PLAN.tracking.goals || []).flatMap(g => g.items).find(i => i.floor)?.floor || null;
  const cur = avg7(t) ?? avg7(t, 1), ph = phaseNear(t), band = paceBand(ph);
  const base = { logged: logged.length, need: Math.max(0, 10 - logged.length), floor, cur, band, ph };
  if (logged.length < 10 || wA == null || wB == null) return { ok: false, ...base };
  const intake = sum(logged, k => macros(peek(k).meals).kcal) / logged.length, plan = sum(logged, k => dayPlan(k).kcal) / logged.length;
  const change = wB - wA, perWeek = change / span * 7;
  return { ok: true, ...base, intake, plan, over: intake - plan, perWeek, tdee: Math.round((intake - change * 7700 / span) / 10) * 10 };
}); }

/* ---------- La décision de la semaine : un seul moteur, lu partout (Suivi, bilans, Aujourd'hui, coach) ---------- */
// On compare des semaines complètes (lundi → dimanche), entières dans la phase, après les semaines que ton plan dit d'ignorer
// et après le dernier changement (ajustement : 2 semaines pour juger ; semaine de récupération : on attend que l'eau retombe).
// Chaque règle répond oui, non, ou « pas encore » : il manque des pesées → on attend en le disant, jamais « rien à changer ».
// Un levier (riz en plus, avoine en moins) est actif ou non : jamais deux fois, un seul par repas ; le levier inverse annule
// d'abord celui en cours (retour au plan de base). Tu manges hors plan : on te dit de coller au plan avant de toucher aux calories.
const wkW = mon => { const ws = S.weights.filter(w => w.d >= mon && w.d <= addDays(mon, 6)); return { mon, n: ws.length, v: ws.length >= 3 ? sum(ws, w => w.kg) / ws.length : null }; };
const leversOn = (ph, k) => S.adjust.filter(a => a.phase === ph.id && (!a.d || a.d <= k) && (!a.end || k < a.end));
const nextMon = k => { const m = monday(k); return m < k ? addDays(m, 7) : m; };
const kgTxt = loss => Math.abs(loss) < .005 ? "0 kg" : `${loss >= 0 ? "−" : "+"}${fmt(Math.abs(loss), 2)} kg`; // perte positive = poids en baisse
const quo = t => `« ${String(t).replace(/[.\s]+$/, "")} »`;
function decide() { return M("decide", () => {
  const t = today(), ph = phaseNear(t), rules = PLAN.tracking.rules?.[ph.id] || [], end = PLAN.phases[PLAN.phases.length - 1].to;
  const els = rules.find(r => r.else), skip = rules.find(r => r.skipWeeks), floor = adaptive().floor, cur = avg7(t) ?? avg7(t, 1);
  const out = (verdict, o) => ({ ph, verdict, kind: verdict === "adjust" ? "warn" : verdict === "wait" ? "info" : o.reason ? "warn" : "ok", why: "", when: null, rule: null, action: null, reason: null, W, intake: null, ...o });
  // Début des semaines qu'on peut comparer.
  let start = addDays(nextMon(ph.from), 7 * (skip?.skipWeeks || 0)), cause = skip ? "first" : "phase", chg = null;
  for (const a of S.adjust) if (a.phase === ph.id) for (const x of [a.d, a.end]) if (x && x <= t && nextMon(x) > start) { start = nextMon(x); cause = "adj"; chg = x; }
  for (const r of [S.refeed, ...(S.refeeds || [])]) if (r && r.to >= ph.from && r.from <= t) { const s0 = addDays(nextMon(addDays(r.to, 1)), 7); if (s0 > start) { start = s0; cause = "refeed"; chg = r.to; } }
  const W = []; for (let m = start; addDays(m, 6) < t && addDays(m, 6) <= ph.to; m = addDays(m, 7)) W.push(wkW(m));
  if (t > end) return out("stick", { do: "Ton plan est terminé.", why: "Fais le point avec le coach pour la suite." });
  const metric = rules.filter(r => r.metric);
  if (!metric.length) return out("stick", { do: els?.do || "Rien à changer.", rule: els || null });
  const L = W.length - 1, nm = addDays(monday(t), 7);
  // Variation d'une semaine par rapport à la précédente. undefined : pas encore de semaine ; null : pas assez de pesées.
  const lossAt = i => i < 1 ? undefined : W[i - 1].v == null || W[i].v == null ? null : W[i - 1].v - W[i].v;
  const val = (r, j) => { const x = lossAt(L - j); return x == null ? x : r.metric === "gain" ? -x : x; };
  const test = r => { const vs = Array.from({ length: r.weeks || 1 }, (_, j) => val(r, j)), ok = v => r.op === ">" ? v > r.v : v < r.v;
    return vs.some(v => v != null && !ok(v)) ? "no" : vs.every(v => v != null) ? "yes" : "unknown"; };
  let hit = null, unk = null;
  for (const r of metric) { const s0 = test(r); if (s0 === "unknown") { unk ||= r; continue; } if (s0 === "yes" && !unk) { hit = r; break; } }
  const l1 = lossAt(L), l2 = lossAt(L - 1);
  const facts = l1 == null ? "" : l2 != null && (hit || unk)?.weeks === 2 ? `Deux dernières semaines : ${kgTxt(l2)} puis ${kgTxt(l1)}.` : `Semaine du ${shortDate(W[L].mon)} : ${fmt(W[L].v, 1)} kg de moyenne, ${kgTxt(l1)} par rapport à la semaine d'avant.`;
  const ks = W.slice(-2).flatMap(w => Array.from({ length: 7 }, (_, i) => addDays(w.mon, i))).filter(dayComplete);
  const intake = ks.length >= 5 ? { n: ks.length, kcal: sum(ks, k => macros(peek(k).meals).kcal) / ks.length, plan: sum(ks, k => dayPlan(k).kcal) / ks.length } : null;
  if (hit) {
    if (!hit.kcal) return out("stick", { do: hit.do, why: facts, rule: hit });
    const on = leversOn(ph, t), same = on.find(a => a.text === hit.do), opp = on.filter(a => Math.sign(a.kcal) !== Math.sign(hit.kcal)).sort(byD).pop(),
      full = on.find(a => a !== same && a.meal === hit.meal && Math.sign(a.kcal) === Math.sign(hit.kcal));
    if (same || full) return out("stick", { reason: "talk", rule: hit, intake, do: "Rien de plus dans ton plan : parles-en au coach.", why: `${facts} Ton plan dit ${quo(hit.do)} : c'est déjà fait depuis le ${shortDate((same || full).d)}.` });
    const action = opp ? { type: "remove", adj: opp } : { type: "add", rule: hit }, dk = opp ? -opp.kcal : hit.kcal;
    if (dk < 0 && floor && cur != null && cur <= floor + .5) return out("stick", { reason: "floor", rule: hit, intake, do: `Ne coupe rien : tu approches du plancher de ${fmt(floor)} kg.`, why: `Ta moyenne est à ${fmt(cur)} kg. Ton plan : jamais sous ${fmt(floor)} kg sans en reparler.` });
    const over = intake ? intake.kcal - intake.plan : 0;
    if (dk < 0 && over > 150) return out("stick", { reason: "eat", rule: hit, intake, do: "Colle au plan cette semaine, sans rien enlever.", why: `${facts} Mais tu as mangé en moyenne ${int(over)} kcal de plus que prévu par jour (${plural(intake.n, "journée complète", "journées complètes")}) : le plan n'est pas en cause.` });
    if (dk > 0 && over < -150) return out("stick", { reason: "eat", rule: hit, intake, do: "Mange tout ton plan cette semaine, sans rien ajouter.", why: `${facts} Mais tu as mangé en moyenne ${int(-over)} kcal de moins que prévu par jour (${plural(intake.n, "journée complète", "journées complètes")}) : commence par manger ce qui est prévu.` });
    return out("adjust", { rule: hit, action, intake, do: opp ? `Retour au plan de base : on annule ${quo(opp.text)}.` : hit.do, why: opp ? `${facts} Ton plan dit ${quo(hit.do)}, mais l'ajustement du ${shortDate(opp.d)} va dans l'autre sens : on l'annule d'abord.` : facts });
  }
  if (unk) {
    if (W.length < 2) { const when = addDays(start, 14) > nm ? addDays(start, 14) : nm;
      return out("wait", { when, do: `Rien à changer. Premier verdict ${longDate(when).toLowerCase()}.`, why: cause === "first" ? skip.do : cause === "adj" ? `Plan ajusté le ${shortDate(chg)} : on lui laisse 2 semaines complètes avant de juger.` : cause === "refeed" ? "Semaine de récupération : on attend que l'eau retombe avant de comparer." : "Il faut deux semaines complètes dans la phase pour comparer." }); }
    if (l1 == null) { const w = W[L].v == null ? W[L] : W[L - 1];
      return out("wait", { when: nm, reason: "weigh", do: "Pèse-toi au moins 3 matins cette semaine.", why: `${w.n ? plural(w.n, "seule pesée", "pesées seulement") : "Aucune pesée"} la semaine du ${shortDate(w.mon)} : il en faut 3 (4 idéalement) pour comparer les semaines. Sans ça, je ne change rien.` }); }
    return out("wait", { when: nm, rule: unk, do: "Rien à changer cette semaine.", why: `${facts} Si la semaine prochaine va dans le même sens, ton plan dit : ${quo(unk.do)}.` });
  }
  return out("stick", { rule: els || null, intake, do: !els || els.do.length < 12 ? "Rien à changer : tu es dans le rythme." : els.do, why: facts });
}); }
// Applique la décision de la semaine (ton geste, ou le coach avec ton accord) : un levier ajouté, ou le levier inverse annulé.
function applyDecision(D) {
  const a = D?.action, t = today(); if (D?.verdict !== "adjust" || !a) return false;
  if (a.type === "add") S.adjust.push({ id: uid(), phase: D.ph.id, meal: a.rule.meal || (/collation/i.test(a.rule.do) ? "m3" : "m4"), kcal: a.rule.kcal, c: a.rule.c || 0, text: a.rule.do, d: t });
  else { const x = S.adjust.find(y => y.id === a.adj.id); if (!x) return false; if (!x.d || x.d >= t) S.adjust = S.adjust.filter(y => y !== x); else x.end = t; }
  return true;
}
function coachCalls() {
  const ad = adaptive(), D = decide(), out = [{ k: D.kind, t: `<b>${esc(D.do)}</b>${D.why ? ` ${esc(D.why)}` : ""}` }];
  if (ad.floor && ad.cur != null && ad.cur <= ad.floor + .5 && D.reason !== "floor") out.push({ k: "warn", t: `<b>Plancher en vue.</b> Ta moyenne est à ${fmt(ad.cur)} kg, ton plan dit jamais sous ${fmt(ad.floor)} kg : on arrête de descendre.` });
  if (ad.ok) {
    const tgt = weightTarget(), goal = (PLAN.tracking.goals || []).find(g => g.items.some(i => i.type === "weight"));
    if (tgt && goal && ad.cur != null && goal.date > today()) { const proj = ad.cur + ad.perWeek * diffDays(today(), goal.date) / 7; out.push({ k: Math.abs(proj - tgt) <= .7 ? "ok" : "info", t: `Au rythme actuel : environ <b>${fmt(Math.max(ad.floor || 0, proj))} kg</b> le ${shortDate(goal.date)}, pour une cible de ${fmt(tgt)} kg.` }); }
  }
  const dr = drops(); if (dr.length >= 2 && !deloadOn(today())) out.push({ k: "info", t: `${plural(dr.length, "exercice")} en baisse (${dr.slice(0, 3).map(esc).join(", ")}). Si tu te sens vidé, ton plan prévoit une semaine avec une série de moins : je te la proposerai au début de la séance.` });
  return out;
}
function drops() { return M("drops", () => { const t = today(), lim = addDays(t, -14), names = [...new Set(Object.keys(S.days).filter(k => k >= lim).flatMap(k => S.days[k].sets.map(s => s.ex)))];
  return names.filter(n => { const h = history(n).slice(-2); if (h.length < 2 || h[1].k < lim) return false; return Math.max(...h[1].sets.map(score)) < Math.max(...h[0].sets.map(score)) * .97; }); }); }
const inR = (r, k) => !!r && k >= r.from && k <= r.to;
const deloadOn = k => inR(S.deload, k) || (S.deloads || []).some(r => inR(r, k));
const refeedOn = k => inR(S.refeed, k) || (S.refeeds || []).some(r => inR(r, k));
const rangeAt = (cur, arc, k) => [cur, ...(arc || [])].find(r => inR(r, k)) || cur || { to: k }; // la plage (en cours ou archivée) qui contient ce jour
const archive = (f, r, until) => { if (r && r.from <= until) (S[f] ||= []).push({ from: r.from, to: r.to < until ? r.to : until }); }; // garde le passé d'une période remplacée ou arrêtée
const refeedRule = () => (PLAN.tracking.manual || []).find(r => /faim|fatigue/i.test(r.t));

/* ---------- Paliers ---------- */
function badgeList() { return M("badges", () => {
  const ws = Object.values(S.days).filter(d => d.workout).length, prN = Object.values(prEvents()).reduce((a, x) => a + x.length, 0);
  const tons = sum(Object.values(S.days), d => volOf(d.sets)) / 1000, st = streak(), lv = level(), ph = new Set(S.photos.map(p => p.d)).size, pw = perfectWeeks();
  const B = [["w1", "Première séance", ws, 1, "gym"], ["w10", "10 séances", ws, 10, "gym"], ["w50", "50 séances", ws, 50, "gym"], ["w100", "100 séances", ws, 100, "gym"], ["w250", "250 séances", ws, 250, "gym"],
    ["pr1", "Premier record", prN, 1, "trophy"], ["pr10", "10 records", prN, 10, "trophy"], ["pr50", "50 records", prN, 50, "trophy"], ["pr100", "100 records", prN, 100, "trophy"],
    ["t10", "10 tonnes soulevées", tons, 10, "gym"], ["t100", "100 tonnes", tons, 100, "gym"], ["t1000", "1 000 tonnes", tons, 1000, "gym"],
    ["s3", "3 jours validés d'affilée", st.best, 3, "flame"], ["s7", "7 jours d'affilée", st.best, 7, "flame"], ["s30", "30 jours d'affilée", st.best, 30, "flame"], ["s100", "100 jours d'affilée", st.best, 100, "flame"], ["s365", "Un an d'affilée", st.best, 365, "flame"],
    ["pw1", "Semaine parfaite", pw, 1, "star"], ["pw4", "4 semaines parfaites", pw, 4, "star"], ["pw12", "12 semaines parfaites", pw, 12, "star"],
    ["l5", "Niveau 5", lv.n, 5, "star"], ["l10", "Niveau 10", lv.n, 10, "star"], ["l20", "Niveau 20", lv.n, 20, "star"], ["l30", "Niveau 30", lv.n, 30, "star"],
    ["ph1", "Première photo", ph, 1, "camera"], ["ph6", "6 séances photo", ph, 6, "camera"], ["wg10", "10 pesées", S.weights.length, 10, "scale"], ["wg100", "100 pesées", S.weights.length, 100, "scale"]]
    .map(([id, t, v, n, icon]) => ({ id, t, v, n, icon, ok: v >= n }));
  for (const g of PLAN.tracking.goals || []) for (const it of g.items) { const s = goalStatus(it); B.push({ id: "g:" + it.label, t: it.label, v: s.ok ? 1 : 0, n: 1, icon: "target", ok: s.ok, goal: g.title }); }
  return B;
}); }
function celebrate() {
  if (locked || PLAN.demo) return;
  const lv = level(), fresh = badgeList().filter(b => b.ok && !S.badges[b.id]);
  let msg = "";
  if (fresh.length) { const many = fresh.length > 1; fresh.forEach(b => { S.badges[b.id] = today(); }); msg = many ? `🏅 ${fresh.length} paliers débloqués` : `🏅 Palier débloqué : ${fresh[0].t}`; }
  if (S.lvlSeen == null) S.lvlSeen = lv.n; else if (lv.n > S.lvlSeen) { S.lvlSeen = lv.n; msg = `⭐ Niveau ${lv.n} · ${lv.title}`; }
  if (xpLast != null && lv.xp > xpLast) xpPop(lv.xp - xpLast);
  xpLast = lv.xp;
  // Anneaux bouclés et journée validée : fêtés une fois chacun, le jour même. La première fois, on prend l'état actuel sans fêter.
  const t = today(), sc = dayScore(t), r = garOn() ? gDay(t) : null, first = !S.ui.rc;
  const shut = { kcal: sc.kcalOk, prot: sc.protOk, steps: r?.st != null && r.st >= (r.sg || 10000), hab: sc.hn > 0 && sc.hd === sc.hn };
  if (S.ui.rc?.k !== t) S.ui.rc = { k: t, d: [] };
  const nowShut = Object.keys(shut).filter(x => shut[x] && !S.ui.rc.d.includes(x)), RN = { kcal: "Calories dans le plan", prot: "Protéines atteintes", steps: "Objectif de pas atteint", hab: "Toutes tes habitudes cochées" };
  let big = false;
  if (nowShut.length) { S.ui.rc.d.push(...nowShut); if (!first && !msg) msg = `✓ ${RN[nowShut[nowShut.length - 1]]}`; }
  if (sc.total >= 70 && S.ui.vd !== t) { if (!first) { const n = streak().n, v = `🔥 Journée validée${n > 1 ? ` · ${n} jours de série` : ""}`; msg = msg && !msg.startsWith("✓") ? `${msg} · ${v.slice(3)}` : v; big = true; } S.ui.vd = t; }
  if (first || nowShut.length || big) save();
  if (msg) { save(); setTimeout(() => { if (big || fresh.length || msg.startsWith("⭐")) confetti(); toast(msg); }, 700); }
}
function xpPop(n) { const el = document.getElementById("xpPop"); if (!el) return; el.textContent = `+${n} XP`; el.classList.remove("show"); void el.offsetWidth; el.classList.add("show"); }

/* ---------- Vues : progression ---------- */
function progressCard() {
  const k = cur(), lv = level(), st = streak(), sc = dayScore(k), need = Math.max(0, 70 - sc.total);
  return `<button class="card tap prog" data-act="bilan" data-b="d" style="text-align:left">
    ${kcalRing(lv.pct, 64, 7, `<span class="num lvn">${lv.n}</span>`)}
    <div class="grow"><div class="row" style="gap:8px"><span class="b">Niveau ${lv.n} · ${esc(lv.title)}</span></div>
      <div class="xs mut" style="margin-top:2px">${int(lv.xp - lv.lo)} / ${int(lv.hi - lv.lo)} XP pour le niveau ${lv.n + 1}</div>
      <div class="sm" style="margin-top:6px">${past() ? `Score du ${dOf(k).toLocaleDateString("fr-FR", { weekday: "long" })}` : "Score du jour"} <b class="num" style="font-size:18px;color:${gradeCol(sc.total)}">${sc.total}</b><span class="mut">/100${need ? (past() ? ` · il manquait ${need}` : ` · encore ${need} pour valider`) : " · journée validée ✓"}</span></div></div>
    <div class="streak ${st.n ? "on" : ""}">${I.flame}<b class="num">${st.n}</b><span>${st.n > 1 ? "jours" : "jour"}</span></div></button>`;
}
function periodOf(kind, off) {
  const t = today();
  if (kind === "d") { const k = addDays(t, -off); return { from: k, to: k, label: off ? longDate(k) : "Aujourd'hui" }; }
  if (kind === "w") { const m = addDays(monday(t), -7 * off); return { from: m, to: addDays(m, 6), label: off === 0 ? "Cette semaine" : off === 1 ? "Semaine dernière" : `Semaine du ${shortDate(m)}` }; }
  if (kind === "m") { const d = dOf(t); d.setDate(1); d.setMonth(d.getMonth() - off); const from = keyOf(d), e = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12); return { from, to: keyOf(e), label: cap(d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })) }; }
  const y = dOf(t).getFullYear() - off; return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Année ${y}` };
}
function bilanHTML(kind, off) {
  const P = periodOf(kind, off), s = periodStats(P.from, P.to), t = today();
  if (P.from > t || (P.to < startKey() && !allKeys().some(k => k >= P.from && k <= P.to))) return `<div class="empty">Rien sur cette période.</div>`;
  const g = Math.round(s.avg), good = [], bad = [];
  if (kind === "d") {
    const d = dayScore(P.from), rows = [["Séance", d.train, 40, d.pl ? (peek(P.from).workout ? "faite" : P.from === t ? "à faire" : "manquée") : peek(P.from).workout ? "faite en plus" : agenda(P.from).type === "off" ? `repos (${offTxt(agenda(P.from).why)})` : "repos prévu"], ["Calories", d.kcal, 25, d.logged ? `${int(d.m.kcal)} / ${int(d.dp.kcal)} kcal` : "rien noté"], ["Protéines", d.prot, 20, `${int(d.m.protein)} / ${d.dp.p} g`], ["Habitudes", d.hab, 15, `${d.hd}/${d.hn}`]];
    return `<div class="bhead"><div><div class="lbl">${esc(P.label)}</div><div class="num big">${d.total}<small>/100</small></div></div><div class="grade" style="--g:${gradeCol(d.total)}">${grade(d.total)}</div></div>
    ${rows.map(([l, v, mx, tx]) => `<div class="brow"><span class="b sm">${l}</span><span class="xs mut grow">${tx}</span><span class="num">${v}<small>/${mx}</small></span></div>${bar(v / mx, v >= mx ? "var(--ok)" : v ? "var(--warn)" : "var(--s3)")}`).join("")}
    <div class="xs mut" style="margin-top:10px">${d.total >= 70 ? "Journée validée : elle compte pour ta série." : `Il faut 70 pour valider la journée. ${P.from === t ? "Encore " + (70 - d.total) + " points." : ""}`} · +${dayXP(P.from)} XP</div>${(() => { const r = gDay(P.from); const x = r ? [r.st != null ? `${int(r.st)} pas` : "", r.sl?.s ? `sommeil ${hDur(r.sl.s)}` : "", r.rhr ? `FC repos ${r.rhr}` : "", r.hv?.n ? `VFC ${r.hv.n} ms` : ""].filter(Boolean) : []; return x.length ? `<div class="xs mut" style="margin-top:6px">Montre : ${x.join(" · ")}</div>` : ""; })()}`;
  }
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  if (s.plannedN) (s.done >= s.plannedN ? good : bad).push(s.done >= s.plannedN ? `Toutes les séances faites (${s.done}/${s.plannedN}).` : `${plural(s.plannedN - s.done, "séance manquée", "séances manquées")}. Règle du plan : tu la fais à la place de la suivante.`);
  if (s.prs.length) good.push(`${plural(s.prs.length, "record")} : ${s.prs.slice(0, 3).map(esc).join(" · ")}${s.prs.length > 3 ? "…" : "."}`);
  const prevW = { w: "la semaine d'avant", m: "le mois d'avant", y: "l'année d'avant" }[kind] || "la période d'avant";
  if (s.prevVol && s.vol) (s.vol >= s.prevVol ? good : bad).push(`Volume ${s.vol >= s.prevVol ? "+" : "−"}${Math.abs(Math.round((s.vol / s.prevVol - 1) * 100))} % ${s.prevPart ? `sur les mêmes jours que ${prevW}` : `par rapport à ${prevW}`}.`);
  if (s.logged < s.days * .7 && s.days >= 3) bad.push(`Journées notées en entier : ${s.logged}/${s.days}. Un repas oublié rend la journée inutilisable pour ajuster ton plan : coche-le ou touche « Sauté ».`);
  if (s.prot != null) (s.prot >= s.planProt * .9 ? good : bad).push(`Protéines : ${pct(s.prot, s.planProt)} % de ta cible en moyenne.`);
  if (s.kcal != null && Math.abs(s.kcal - s.planKcal) > 150) bad.push(`Calories : ${s.kcal > s.planKcal ? "+" : "−"}${int(Math.abs(s.kcal - s.planKcal))} kcal par jour par rapport au plan.`); else if (s.kcal != null) good.push("Calories dans le plan.");
  if (s.days >= 5 && s.weighN < Math.floor(s.days / 7 * 3)) bad.push(`${plural(s.weighN, "pesée")} : il en faut 3 par semaine pour lire la tendance.`);
  if (s.hab < .6 && s.days >= 3) bad.push(`Habitudes tenues à ${Math.round(s.hab * 100)} %.`);
  const G = s.gar; if (G?.sl.n >= 3) (G.sl.v >= 7 * 3600 ? good : bad).push(G.sl.v >= 7 * 3600 ? `Sommeil moyen ${hDur(G.sl.v)} : bon pour la récup.` : `Sommeil moyen ${hDur(G.sl.v)} : sous 7 h, la récup et les résultats en pâtissent. Avance ton coucher d'abord.`);
  const kp = [[`${s.done}<small>/${s.plannedN}</small>`, "séances"], [`${fmt(s.vol / 1000)}<small> t</small>`, "soulevées"], [s.prs.length, "records"], [s.kcal != null ? int(s.kcal) : "—", "kcal / jour"], [s.prot != null ? `${pct(s.prot, s.planProt)}<small> %</small>` : "—", "protéines"],
    [s.w0 != null && s.w1 != null ? `${s.w1 <= s.w0 ? "−" : "+"}${fmt(Math.abs(s.w1 - s.w0))}<small> kg</small>` : s.w1 != null ? `${fmt(s.w1)}<small> kg</small>` : "—", s.w0 != null && s.w1 != null ? "poids moyen" : "poids"]];
  const coach = kind === "w" && off === 0 ? coachCalls() : [];
  return `<div class="bhead"><div><div class="lbl">${esc(P.label)} · ${shortDate(s.start)} → ${shortDate(s.end)}</div><div class="num big">${s.days ? `${g}<small>/100</small>` : "—"}</div><div class="xs mut">${s.days ? `${s.valid}/${s.days} ${s.days > 1 ? "jours validés" : "jour validé"}` : "Note dès le premier jour validé"}${s.live && s.days ? " · aujourd'hui compté une fois validé" : ""} · +${int(s.xp)} XP</div></div>${s.days ? `<div class="grade" style="--g:${gradeCol(g)}">${grade(g)}</div>` : ""}</div>
  <div class="kgrid">${kp.map(([v, l]) => `<div><div class="num">${v}</div><div class="xs mut">${l}</div></div>`).join("")}</div>
  ${G ? `<div class="lbl" style="margin:14px 0 6px">Ta montre</div><div class="kgrid">${[[G.st.v != null ? int(G.st.v) : "—", "pas / jour"], [G.sl.v != null ? hDur(G.sl.v) : "—", "sommeil / nuit"], [G.rhr.v != null ? `${Math.round(G.rhr.v)}<small> bpm</small>` : "—", "FC au repos"], [G.hv.v != null ? `${Math.round(G.hv.v)}<small> ms</small>` : "—", "VFC"], [G.ka.v != null ? int(G.ka.v) : "—", "kcal actives / jour"], [G.nAct, G.nAct > 1 ? "activités cardio" : "activité cardio"]].map(([v, l]) => `<div><div class="num">${v}</div><div class="xs mut">${l}</div></div>`).join("")}</div>` : ""}
  ${s.ups.length ? `<div class="lbl" style="margin:14px 0 6px">Tes plus gros progrès</div>${s.ups.slice(0, 3).map(u => `<div class="brow"><span class="sm b grow">${esc(u.name)}</span><span class="xs mut">${fmt(u.a.kg)}×${u.a.reps} → </span><span class="num" style="color:var(--ok)">${fmt(u.b.kg)}×${u.b.reps}</span></div>`).join("")}` : ""}
  ${good.length ? `<div class="lbl" style="margin:14px 0 6px">Ce qui a marché</div>${good.map(x => note("ok", x)).join("")}` : ""}
  ${bad.length ? `<div class="lbl" style="margin:14px 0 6px">À corriger</div>${bad.map(x => note("warn", x)).join("")}` : ""}
  ${coach.length ? `<div class="lbl" style="margin:14px 0 6px">Décision du coach</div>${coach.map(c => note(c.k, c.t)).join("")}` : ""}
  ${kind === "y" ? `<div class="xs mut" style="margin-top:12px">Meilleure série : ${plural(streak().best, "jour")} · niveau ${level().n} · ${plural(s.photos, "séance photo", "séances photo")}</div>` : ""}`;
}
function bilansCard() {
  const kind = S.ui.bil || "w", off = S.ui.boff || 0;
  return `<div class="card"><div class="row" style="justify-content:space-between;margin-bottom:14px"><div class="seg">${[["d", "Jour"], ["w", "Semaine"], ["m", "Mois"], ["y", "Année"]].map(([k, l]) => `<button class="${k === kind ? "on" : ""}" data-act="bilan" data-b="${k}">${l}</button>`).join("")}</div>
    <div class="row" style="gap:6px"><button class="round sm" data-act="bilNav" data-n="1" aria-label="Période précédente">‹</button><button class="round sm" data-act="bilNav" data-n="-1" aria-label="Période suivante" ${off ? "" : "disabled"}>›</button></div></div>
    ${bilanHTML(kind, off)}${Host.sample ? `<div style="height:12px"></div><button class="cta soft sm" data-act="bilanAI">${I.spark} Analyse du coach sur ce bilan</button>` : ""}</div>`;
}
function bilanBrief(kind, off) {
  const P = periodOf(kind, off), s = periodStats(P.from, P.to), ad = adaptive(), n = v => v != null ? int(v) : "?";
  return `Bilan ${P.label} (${s.start} → ${s.end}) : note ${Math.round(s.avg)}/100, ${s.valid}/${s.days} jours validés, séances ${s.done}/${s.plannedN}, volume ${int(s.vol)} kg (${s.prevVol ? `mêmes jours de la période d'avant : ${int(s.prevVol)} kg` : "pas de période d'avant comparable"}), ${s.prs.length} records, ${s.ups.slice(0, 3).map(u => u.name + " " + u.a.kg + "×" + u.a.reps + " → " + u.b.kg + "×" + u.b.reps).join(", ") || "pas de progrès notable"}. Calories moyennes ${n(s.kcal)} pour ${n(s.planKcal)} prévues, protéines ${n(s.prot)} g pour ${n(s.planProt)} g, repas notés ${s.logged}/${s.days} jours, habitudes ${Math.round(s.hab * 100)} %, ${s.cheats} écarts. Poids moyen ${s.w0 != null ? fmt(s.w0) : "?"} → ${s.w1 != null ? fmt(s.w1) : "?"} kg. Métabolisme mesuré : ${ad.ok ? `${ad.tdee} kcal/j, ${fmt(ad.perWeek, 2)} kg/sem` : "pas encore assez de données"}. Exercices en baisse : ${drops().join(", ") || "aucun"}.${s.gar ? ` Montre : ${s.gar.st.v != null ? int(s.gar.st.v) : "?"} pas/jour, sommeil ${s.gar.sl.v != null ? hDur(s.gar.sl.v) : "?"} par nuit, FC au repos ${s.gar.rhr.v != null ? Math.round(s.gar.rhr.v) : "?"}, VFC ${s.gar.hv.v != null ? Math.round(s.gar.hv.v) + " ms" : "?"}, ${plural(s.gar.nAct, "activité cardio", "activités cardio")}, ${s.gar.im} min intensives.` : ""}`;
}
function badgesCard() {
  const B = badgeList(), ok = B.filter(b => b.ok), next = B.filter(b => !b.ok && !b.goal).sort((a, b) => b.v / b.n - a.v / b.n).slice(0, 3);
  const tile = b => `<div class="badge ${b.ok ? "on" : ""}"><span class="bi">${I[b.icon] || I.star}</span><span class="bt">${esc(b.t)}</span>${b.ok ? `<span class="xs mut">${S.badges[b.id] ? shortDate(S.badges[b.id]) : ""}</span>` : `<span class="xs mut">${b.goal ? esc(b.goal) : `${int(Math.min(b.v, b.n))}/${int(b.n)}`}</span>${b.goal ? "" : bar(b.v / b.n, "var(--acc)")}`}</div>`;
  return `<h2>Paliers <small>${ok.length}/${B.length}</small></h2>
  ${next.length ? `<div class="lbl" style="margin:0 4px 8px">Les prochains</div><div class="badges">${next.map(tile).join("")}</div>` : ""}
  <details class="card" style="margin-top:12px"><summary class="row"><span class="grow b">Tous les paliers</span><span class="mut">+</span></summary><div class="badges" style="margin-top:12px">${ok.concat(B.filter(b => !b.ok)).map(tile).join("")}</div></details>`;
}
function adaptCard() {
  const ad = adaptive(), band = ad.band, calls = coachCalls();
  let body;
  if (!ad.ok) body = `<div class="sm">Je calcule ta vraie dépense à partir de ce que tu manges et de ton poids. Il me faut <b>10 jours de repas notés</b> sur 3 semaines et 3 pesées par semaine.</div>${bar(ad.logged / 10, "var(--info)")}<div class="xs mut" style="margin-top:6px">${ad.logged}/10 jours notés${ad.need ? ` · encore ${plural(ad.need, "jour")}` : " · il manque des pesées"}</div>`;
  else { const pace = band?.metric === "loss" ? -ad.perWeek : ad.perWeek, inBand = band ? pace >= band.lo && pace <= band.hi : true;
    body = `<div class="row" style="align-items:flex-end"><div class="grow"><div class="num" style="font-size:40px;line-height:1">${int(ad.tdee)}<small class="sm mut b"> kcal/jour</small></div><div class="xs mut">ta dépense réelle estimée</div></div>
      <div style="text-align:right"><div class="num" style="font-size:22px;color:${inBand ? "var(--ok)" : "var(--warn)"}">${ad.perWeek <= 0 ? "−" : "+"}${fmt(Math.abs(ad.perWeek), 2)} kg</div><div class="xs mut">par semaine</div></div></div>
      ${band ? `<div class="xs mut" style="margin-top:8px">Rythme visé par ton plan (${esc(ad.ph.name)}) : ${band.metric === "loss" ? `perte de ${fmt(band.lo)} à ${fmt(band.hi)} kg` : `entre ${band.lo < 0 ? "−" : "+"}${fmt(Math.abs(band.lo))} et +${fmt(band.hi)} kg`} par semaine.</div>` : ""}
      <div class="xs mut" style="margin-top:4px">Tu manges en moyenne ${int(ad.intake)} kcal, ton plan en prévoit ${int(ad.plan)}.</div>`; }
  return `<div class="card"><div class="lbl" style="margin-bottom:10px">Ton métabolisme, mesuré</div>${body}${calls.length > 1 ? calls.slice(1).map(c => `<div style="height:10px"></div>${note(c.k, c.t)}`).join("") : ""}
  ${refeedRule() && phaseNear(today()).day !== PLAN.phases[0].day ? (refeedOn(today()) ? `<div style="height:10px"></div>${note("info", `Semaine à ${int(dayPlan(today()).kcal)} kcal jusqu'au ${shortDate(rangeAt(S.refeed, S.refeeds, today()).to)}.`)}<div style="height:8px"></div><button class="btn" data-act="stopRefeed">Arrêter maintenant</button>` : `<div style="height:10px"></div><button class="btn" data-act="refeedAsk">Fatigue ou faim permanente ?</button>`) : ""}</div>`;
}

// La décision de la semaine, telle que le moteur la donne : quoi faire, pourquoi, et le bouton pour l'appliquer.
function decisionCard(full) {
  const D = decide(), t = today(), on = leversOn(D.ph, t), W = D.W.slice(-3);
  const btn = D.verdict === "adjust" ? `<div style="height:10px"></div><button class="cta acc sm" data-act="applyAdj">${D.action.type === "remove" ? "Revenir au plan de base" : "Appliquer au plan"}</button>` : "";
  const rows = full && W.some(w => w.n) ? `<div style="margin-top:12px">${W.map((w, i) => { const p = i ? W[i - 1] : D.W[D.W.length - W.length - 1], d = p?.v != null && w.v != null ? p.v - w.v : null;
    return `<div class="brow"><span class="sm grow">Sem. du ${shortDate(w.mon)}</span><span class="xs mut">${plural(w.n, "pesée")}</span><span class="num" style="min-width:74px;text-align:right">${w.v != null ? fmt(w.v) + " kg" : "—"}</span><span class="xs b" style="min-width:64px;text-align:right">${d != null ? kgTxt(d) : ""}</span></div>`; }).join("")}</div>` : "";
  return `<div class="card"><div class="lbl" style="margin-bottom:8px">Ce que tu fais cette semaine</div>${note(D.kind, `<b>${esc(D.do)}</b>${D.why ? `<br><span class="xs">${esc(D.why)}</span>` : ""}`)}${btn}${rows}
    ${full ? on.map(x => `<div class="row" style="margin-top:10px"><span class="sm grow">Actif depuis le ${shortDate(x.d)} : ${esc(x.text)}</span><button class="btn" data-act="rmAdj" data-id="${x.id}">Retirer</button></div>`).join("") : ""}
    ${full && (PLAN.tracking.manual || []).length ? `<details style="margin-top:12px"><summary class="sm b mut">Autres signaux à surveiller +</summary>${PLAN.tracking.manual.map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}</details>` : ""}</div>`;
}
// Sur Aujourd'hui, seulement quand ton plan demande un changement cette semaine.
const todayDecision = () => { const D = decide(); return D.verdict === "adjust" ? `<div class="card tight"><div class="lbl" style="margin-bottom:8px">Ton plan s'ajuste cette semaine</div>${note("warn", `<b>${esc(D.do)}</b><br><span class="xs">${esc(D.why)}</span>`)}<div style="height:10px"></div><button class="cta acc sm" data-act="applyAdj">${D.action.type === "remove" ? "Revenir au plan de base" : "Appliquer"}</button></div>` : ""; };

/* ---------- Photos : sur le téléphone, jamais envoyées ---------- */
const POSES = [["face", "Corps de face"], ["dos", "Corps de dos"], ["profil", "Corps de profil"], ["vface", "Visage de face"], ["vprofil", "Visage de profil"]];
const poseName = p => (POSES.find(x => x[0] === p) || POSES[0])[1];
const PDB = {
  p: null,
  open() { return this.p ||= new Promise((res, rej) => { try { const r = indexedDB.open("coach-photos", 1); r.onupgradeneeded = () => r.result.createObjectStore("p");
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); PDB.p = null; }; d.onclose = () => { PDB.p = null; }; res(d); }; r.onerror = () => { PDB.p = null; rej(r.error); }; } catch (e) { PDB.p = null; rej(e); } }); },
  // iOS coupe parfois la base quand l'app dort (« connexion perdue ») : on la rouvre une fois au lieu d'échouer jusqu'au prochain lancement.
  async run(mode, f, again = true) { const db = await this.open();
    try { return await new Promise((res, rej) => { const tx = db.transaction("p", mode), r = f(tx.objectStore("p")); tx.oncomplete = () => res(r.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); }
    catch (e) { if (!again || !/InvalidStateError|UnknownError/.test(e?.name)) throw e; if (this.p) { try { db.close(); } catch (x) {} this.p = null; } return this.run(mode, f, false); } },
  put(id, b) { return this.run("readwrite", s => s.put(b, id)); }, get(id) { return this.run("readonly", s => s.get(id)); }, del(id) { return this.run("readwrite", s => s.delete(id)); },
};
const purl = new Map();
async function hydratePhotos(root = document) {
  for (const img of root.querySelectorAll("img[data-pid]")) {
    const id = img.dataset.pid; if (img.dataset.done === id) continue; img.dataset.done = id;
    try { let u = purl.get(id); if (!u) { const b = await PDB.get(id); if (!b) { img.classList.add("missing"); continue; } u = URL.createObjectURL(b); purl.set(id, u); } img.src = u; } catch (e) { img.classList.add("missing"); }
  }
}
const b64of = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(b); });
async function shrink(file, max = 1440) {
  let src; try { src = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
  const s = Math.min(1, max / Math.max(src.width, src.height)), c = document.createElement("canvas"); c.width = Math.round(src.width * s); c.height = Math.round(src.height * s);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b || file), "image/jpeg", .85));
}
async function addPhoto(file) {
  const pose = S.ui.pose || "face", k = today();
  try { const b = await shrink(file), id = uid(); await PDB.put(id, b);
    closeSheet(); photoFiles = null; act(`Photo enregistrée · ${poseName(pose)}`, () => { const old = S.photos.filter(p => p.d === k && p.pose === pose); (S.ui.trash ||= []).push(...old.map(o => o.id)); S.photos = S.photos.filter(p => !old.includes(p)); S.photos.push({ id, d: k, pose }); });
  } catch (e) { toast("Impossible d'enregistrer la photo sur cet appareil."); }
}
function photosCard() {
  if (!photosOK) return "";
  const ds = [...new Set(S.photos.map(p => p.d))].sort(), last = ds[ds.length - 1], ps = S.photos.filter(p => p.d === last).sort((a, b) => POSES.findIndex(x => x[0] === a.pose) - POSES.findIndex(x => x[0] === b.pose));
  return `<div class="card"><div class="row"><div class="grow"><div class="b">Photos de progression</div><div class="sm mut">${ds.length ? `${plural(ds.length, "séance photo", "séances photo")} · dernière le ${shortDate(last)}` : "Même lumière, même tenue, même heure : c'est ce qui rend la comparaison juste."}</div></div><button class="btn main" data-act="photoAdd">${I.camera} Photo</button></div>
  ${ps.length ? `<div class="pgrid">${ps.map(p => `<button class="pth" data-act="photoView" data-id="${p.id}"><img data-pid="${p.id}" alt="${esc(poseName(p.pose))}"><span>${esc(poseName(p.pose))}</span></button>`).join("")}</div>` : ""}
  ${ds.length >= 2 ? `<div style="height:12px"></div><button class="cta soft sm" data-act="photoCmp">Comparer avant / après</button>` : ""}
  <div class="xs mut row" style="gap:6px;margin-top:10px">${small(I.lock, 13)} Gardées sur ce téléphone, jamais envoyées.</div></div>`;
}
function photoAddSheet() {
  const pose = S.ui.pose || "face";
  sheet(`<h3>Nouvelle photo</h3><p class="sm mut" style="margin:-6px 2px 12px">Choisis la pose, puis prends la photo ou choisis-la dans ta galerie.</p>
  <div class="quick" style="flex-wrap:wrap;margin:0 0 14px;padding:0">${POSES.map(([k, l]) => `<button class="pill ${k === pose ? "on" : ""}" data-act="pose" data-p="${k}">${l}</button>`).join("")}</div>
  <button class="cta acc" data-act="photoPick">${I.camera} Prendre ou choisir</button><input type="file" id="photoIn" accept="image/*" style="display:none">`);
}
function cmpSheet() {
  const poses = POSES.map(x => x[0]).filter(p => S.photos.filter(x => x.pose === p).length >= 2);
  if (!poses.length) { toast("Il faut deux photos de la même pose pour comparer."); return; }
  const pose = poses.includes(S.ui.cpose) ? S.ui.cpose : poses[0], list = S.photos.filter(p => p.pose === pose).sort(byD);
  const a = list.find(p => p.id === S.ui.ca) || list[0], b = list.find(p => p.id === S.ui.cb && p.id !== a.id) || list[list.length - 1];
  const wa = avg7(a.d, 1), wb = avg7(b.d, 1);
  sheet(`<h3>Avant / après</h3>
  ${poses.length > 1 ? `<div class="quick" style="flex-wrap:wrap;margin:0 0 12px;padding:0">${poses.map(p => `<button class="pill ${p === pose ? "on" : ""}" data-act="cpose" data-p="${p}">${poseName(p)}</button>`).join("")}</div>` : `<div class="lbl" style="margin:-4px 2px 10px">${poseName(pose)}</div>`}
  <div class="cmp"><img data-pid="${b.id}" alt="Après"><div class="cmpb" id="cmpB"><img data-pid="${a.id}" alt="Avant"></div><i class="cmpl" id="cmpL"></i><span class="ctag l">${shortDate(a.d)}</span><span class="ctag r">${shortDate(b.d)}</span></div>
  <input type="range" id="cmpR" class="range" min="0" max="100" value="50" aria-label="Glisse pour comparer">
  <div class="row" style="gap:8px;margin-top:10px"><select class="sel" data-change="cmpA" aria-label="Avant">${list.map(p => `<option value="${p.id}" ${p.id === a.id ? "selected" : ""}>${shortDate(p.d)}</option>`).join("")}</select><select class="sel" data-change="cmpB" aria-label="Après">${list.map(p => `<option value="${p.id}" ${p.id === b.id ? "selected" : ""}>${shortDate(p.d)}</option>`).join("")}</select></div>
  <div class="sm mut" style="margin-top:10px">${plural(diffDays(a.d, b.d), "jour")} d'écart${wa != null && wb != null ? ` · ${fmt(wa)} → ${fmt(wb)} kg` : ""}</div>
  ${Host.sample?.api ? `<div style="height:12px"></div><button class="cta soft sm" data-act="photoAI" data-a="${a.id}" data-b="${b.id}">${I.spark} Analyser avec Claude</button><div class="xs mut" style="margin-top:6px">Envoie ces 2 photos à Anthropic pour cette analyse, rien d'autre.</div><div id="pa-${a.id}-${b.id}" style="margin-top:10px">${aiShow(`pa-${a.id}-${b.id}`)}</div>` : ""}`);
  hydratePhotos(document.getElementById("sheet"));
}
function photoViewSheet(id) {
  const p = S.photos.find(x => x.id === id); if (!p) return;
  sheet(`<h3>${esc(poseName(p.pose))}</h3><div class="lbl" style="margin:-6px 2px 12px">${longDate(p.d)}</div><div class="cmp"><img data-pid="${p.id}" alt="${esc(poseName(p.pose))}"></div><div style="height:12px"></div><button class="cta soft sm" style="color:#FF6B6B" data-act="photoDel" data-id="${p.id}">Supprimer la photo</button>`);
  hydratePhotos(document.getElementById("sheet"));
}

/* ---------- Forme du jour, semaine allégée, bilans automatiques ---------- */
function formSheet(id) {
  const rc = garRecovery(today()), rec = sessMode(today()).m === "prudent" ? "vide" : rc ? ["vide", "ok", "top"][rc.lvl] : null;
  sheet(`<h3>Comment tu te sens ?</h3><p class="sm mut" style="margin:-6px 2px 14px">Je cale ta séance là-dessus.</p>
  <div class="forms">${[["vide", "Vidé", "😮‍💨"], ["ok", "Normal", "🙂"], ["top", "En forme", "🔥"]].map(([f, l, e]) => `<button class="formb ${f === rec ? "rec" : ""}" data-act="startForm" data-id="${id}" data-f="${f}"><span class="emo">${e}</span>${l}${f === rec ? "<small>conseillé</small>" : ""}</button>`).join("")}</div>
  ${garFormNote()}${deloadOn(today()) ? `<div style="height:12px"></div>${note("info", `Semaine allégée jusqu'au ${shortDate(rangeAt(S.deload, S.deloads, today()).to)} : une série de moins partout.`)}` : ""}
  <div style="height:14px"></div><button class="cta soft sm" data-act="startLate" data-id="${id}">${I.check} Déjà faite : la noter sans chrono</button>`);
}
// Ce que l'app reprend quand l'heure fixée pour aujourd'hui est retirée.
const dayTimeBack = () => S.prefs.train ? `séance à ${hmTxt(S.prefs.train)}, ton heure d'habitude` : learnedTrain() ? `séance vers ${hmTxt(learnedTrain())}, d'après tes séances` : "plus d'heure fixe";
// Adapter la séance du jour : heure (les repas suivent), intensité, ou pas de séance (elle passe au prochain jour d'entraînement).
function adaptSheet() {
  const k = today(), ag = agenda(k), sm = sessMode(k), tt = trainTime(k), dl = deloadOn(k);
  sheet(`<h3>Ta séance d'aujourd'hui</h3><p class="sm mut" style="margin:-6px 2px 14px">${ag.pd ? `<b style="color:var(--ink)">${esc(ag.pd.name)}</b>. ` : ""}Je recale ta journée en fonction : repas, et suite de la semaine.</p>
  <div class="lbl" style="margin:0 2px 8px">Heure de la séance</div>
  <div class="row" style="gap:8px"><input type="time" id="adT" class="tin" value="${tt?.t || ""}" aria-label="Heure de la séance"><button class="cta soft sm" style="width:auto;padding:0 20px" data-act="setTime">OK</button>${tt?.src === "day" ? `<button class="round" data-act="clearTime" aria-label="Retirer l'heure du jour">×</button>` : ""}</div>
  ${tt?.src === "day" ? `<p class="xs mut" style="margin:8px 2px 0;line-height:1.4">Fixée pour aujourd'hui. × la retire : ${dayTimeBack()}.</p>` : ""}
  <div style="height:18px"></div><div class="lbl" style="margin:0 2px 8px">Intensité</div>
  ${dl ? `${note("info", `Semaine allégée de ton plan jusqu'au ${shortDate(rangeAt(S.deload, S.deloads, k).to)} : une série de moins partout.`)}<div style="height:8px"></div><button class="btn" data-act="stopDeload">Arrêter la semaine allégée</button>` : `<div class="seg" role="radiogroup" aria-label="Intensité">${[["normal", "Normale"], ["prudent", "Prudente"], ["light", "Allégée"]].map(([m, l]) => `<button class="${sm.m === m ? "on" : ""}" role="radio" aria-checked="${sm.m === m}" data-act="setMode" data-m="${m}">${l}</button>`).join("")}</div>
  <p class="xs mut" style="margin:8px 2px 0;line-height:1.4">Prudente : charges habituelles, tu gardes ta réserve, pas de record. Allégée : une série de moins partout.${sm.auto ? " Ta montre conseille prudente aujourd'hui." : ""}</p>`}
  <div style="height:18px"></div><div class="lbl" style="margin:0 2px 8px">Pas de séance aujourd'hui</div>
  <div class="btns">${["malade", "blesse", "indispo", "ferme", "repos"].map(r => `<button class="btn" data-act="dayOff" data-r="${r}">${cap(OFFW[r])}</button>`).join("")}</div>
  ${ag.pd ? `<p class="xs mut" style="margin:10px 2px 0;line-height:1.4">${esc(ag.pd.name)} passe au prochain jour d'entraînement et la suite se décale : la règle de ton plan.</p>` : ""}`);
}
function checkpointPopup() {
  if (locked || PLAN.demo) return;
  const t = today(), mon = monday(t), mo = t.slice(0, 7), seen = S.seen || (S.seen = {});
  if (!seen.w) { seen.w = mon; seen.m = mo; save(); return; }
  const has = kind => { const P = periodOf(kind, 1); return allKeys().some(k => k >= P.from && k <= P.to); };
  // Un mois qui commence un lundi : les deux bilans, sans en perdre un.
  const m = seen.m < mo && has("m"), w = seen.w < mon && has("w"); seen.m = mo; seen.w = mon; save();
  if (!m && !w) return;
  const kind = w ? "w" : "m", D = decide(); S.ui.bil = kind; S.ui.boff = 1;
  sheet(`<h3>${w ? "Bilan de la semaine" : "Bilan du mois"}</h3>${bilanHTML(kind, 1)}
    ${w ? `<div class="lbl" style="margin:14px 0 6px">Pour cette semaine</div>${note(D.kind, `<b>${esc(D.do)}</b>${D.why ? `<br><span class="xs">${esc(D.why)}</span>` : ""}`)}${D.verdict === "adjust" ? `<div style="height:10px"></div><button class="cta acc sm" data-act="applyAdj">${D.action.type === "remove" ? "Revenir au plan de base" : "Appliquer au plan"}</button>` : ""}` : ""}
    <div style="height:12px"></div><button class="cta ${w && D.verdict === "adjust" ? "soft" : "acc"} sm" data-act="bilan" data-b="${kind}" data-off="1" data-go="1">Voir dans Suivi</button>
    ${m && w ? `<div style="height:8px"></div><button class="cta soft sm" data-act="bilan" data-b="m" data-off="1" data-go="1">Et le bilan du mois</button>` : ""}`);
  confetti();
}

/* ================= Vues ================= */
let tab = "today", statEx = null, busy = false, pad0 = null, lastTab = null, openDay = null, dictating = false;
const TABS = [["today", "Aujourd'hui", I.home], ["gym", "Séance", I.gym], ["food", "Repas", I.food], ["coach", "Coach", I.spark], ["track", "Suivi", I.chart]];
function phaseChip(k) {
  const ph = phaseOf(k); if (!ph) return k < PLAN.phases[0].from ? `<span class="chip">Départ le ${shortDate(PLAN.phases[0].from)}</span>` : "";
  if (PLAN.demo) return `<span class="chip">Démo</span>`;
  const d = diffDays(ph.from, k) + 1, tot = diffDays(ph.from, ph.to) + 1;
  return `<span class="chip acc">${esc(ph.name)} · ${tot > 21 ? `sem. ${Math.ceil(d / 7)}/${Math.ceil(tot / 7)}` : `j ${d}/${tot}`}</span>`;
}
const header = (kicker, title, under = "", right = "") => `<div class="top${under ? " hu" : ""}"><div><div class="kicker">${kicker}</div><h1>${title}</h1></div><div class="row" style="gap:8px">${right}<button class="avatar" data-act="settings" aria-label="Réglages">${I.user}</button></div></div>${under ? `<div class="under">${under}</div>` : ""}`;
const greet = () => { const h = new Date().getHours(); return h >= DAY_START && h < 12 ? "Bonjour" : h >= 12 && h < 18 ? "Salut" : "Bonsoir"; };
// Série en cours (bouton vers le bilan de la semaine) et niveau, toujours visibles en haut d'Aujourd'hui.
function streakPill() { const st = streak(); return `<button class="streakp ${st.n ? "on" : ""}" data-act="bilan" data-b="w" aria-label="Série : ${plural(st.n, "jour validé", "jours validés")} d'affilée">${I.flame}<span class="num">${st.n}</span></button>`; }
function levelChip() { const lv = level(); return `<span class="chip lv" title="${int(lv.xp - lv.lo)} / ${int(lv.hi - lv.lo)} XP">Niv. ${lv.n} · ${esc(lv.title)}<i><b style="width:${Math.max(4, Math.round(lv.pct * 100))}%"></b></i></span>`; }
function weekStrip(k) {
  const t = today(), mon = monday(k), L = ["L", "M", "M", "J", "V", "S", "D"], C = { done: ["done", "séance faite"], train: ["plan", "séance prévue"], missed: ["miss", "séance pas faite"], off: ["off", "repos"] };
  return `<div class="week">${L.map((l, i) => { const dk = addDays(mon, i), c = C[agenda(dk).type] || ["", "repos"];
    return `<button class="wd ${dk === k ? "today" : ""} ${dk === t && dk !== k ? "now" : ""} ${c[0]}" data-act="pickDay" data-k="${dk}" ${dk > t ? "disabled" : ""} aria-label="${longDate(dk)}, ${c[1]}">${l}<b>${dOf(dk).getDate()}</b><i></i></button>`; }).join("")}</div>`;
}
function dayBar(k, week = false) {
  const p = k !== today(), h = new Date().getHours();
  const sub = p ? "Jour passé · tout ce que tu notes va ici" : h < DAY_START ? `Aujourd'hui · ta journée finit à ${DAY_START} h` : "Aujourd'hui";
  return `<div class="dbar ${p ? "past" : ""}"><div class="row" style="gap:8px"><button class="round" data-act="dayNav" data-n="-1" aria-label="Jour précédent">‹</button>
    <label class="dmid"><span class="b">${longDate(k)}</span><span class="xs ${p ? "wtx" : "mut"}">${sub}</span><input type="date" id="dayIn" value="${k}" max="${today()}" aria-label="Choisir un jour"></label>
    <button class="round" data-act="dayNav" data-n="1" ${p ? "" : "disabled"} aria-label="Jour suivant">›</button></div>
    ${week ? weekStrip(k) : ""}${p ? `<button class="btn back" data-act="dayToday">Revenir à aujourd'hui</button>` : ""}</div>`;
}
// Séance démarrée puis app fermée sans « Terminer » : plus aucune série depuis 45 min, ou commencée un autre jour.
const staleActive = () => { const a = S.active; if (!a || a.edit || a.late) return false;
  const lastT = Math.max(a.start || 0, ...a.exs.flatMap(e => e.sets.filter(s => s.done).map(s => s.t || 0)));
  return a.k < today() || Date.now() - lastT > 45 * 60000; };
function sessionHero(k) {
  const a = S.active, p = k !== today();
  if (a && staleActive()) { const n = sum(a.exs, e => e.sets.filter(s => s.done).length);
    return `<div class="card hero live"><div class="lbl">Séance restée ouverte · ${shortDate(a.k)}</div><h3>${esc(a.name)}</h3><p class="sm" style="margin:-4px 0 14px;color:#fff;opacity:.92">${n ? `${plural(n, "série")} notée${n > 1 ? "s" : ""}. Termine-la : elle s'arrête à ta dernière série, pas maintenant.` : "Aucune série notée."}</p>
      <div class="row" style="gap:8px">${n ? `<button class="cta" data-act="finish">${I.check} Terminer</button>` : ""}<button class="cta soft${n ? " sm" : ""}" data-act="go" data-t="gym">Reprendre</button></div><button class="cta sm" style="background:none;color:var(--mut);margin-top:6px" data-act="cancelWorkout">Abandonner la séance</button></div>`; }
  if (a) { const n = sum(a.exs, e => e.sets.filter(s => s.done).length), t = sum(a.exs, e => e.sets.length), after = a.edit || a.late;
    return `<div class="card hero live"><div class="lbl">${a.deload ? "Semaine allégée · " : a.light ? "Séance allégée · " : ""}${after ? `${a.edit ? "Correction" : "Saisie"} en cours · ${shortDate(a.k)}` : `Séance en cours · <span id="elapsed2">${mmss((Date.now() - a.start) / 1000)}</span>`}</div><h3>${esc(a.name)}</h3><div class="chips"><span class="chip ghost">${n}/${t} séries</span></div><button class="cta" data-act="go" data-t="gym">${I.play} Reprendre</button></div>`; }
  const ag = agenda(k), pd = ag.pd, nx = ag.next;
  if (ag.type === "done" && pd) { const w = peek(k).workout;
    return `<div class="card hero done"><div class="lbl">${p ? "Séance faite ce jour-là ✓" : "Séance faite ✓"}</div><h3>${esc(pd.name)}</h3><div class="chips"><span class="chip ok">${small(I.check, 14)} ${w.sets} séries</span><span class="chip">${int(w.volume)} kg</span>${w.start && w.end ? `<span class="chip">${Math.max(1, Math.round((w.end - w.start) / 60000))} min</span>` : ""}</div>
      <div class="row" style="gap:8px">${!p && S.lastSummary?.k === k ? `<button class="cta soft sm" data-act="lastSummary">Voir le bilan</button>` : ""}<button class="cta soft sm" data-act="reopen">Corriger la séance</button></div></div>`; }
  if (p) {
    if (ag.type === "off") return `<div class="card hero rest"><div class="lbl">Repos ce jour-là · ${esc(offTxt(ag.why))}</div><h3>Pas de séance.</h3><p class="sm mut" style="margin:-4px 0 14px">Tu t'es entraîné finalement ? Note ta séance, sans chrono.</p><div class="row" style="gap:8px"><button class="cta soft sm" data-act="go" data-t="gym">${I.plus} Noter une séance</button><button class="cta soft sm" data-act="dayOn">Enlever le repos</button></div></div>`;
    const miss = ag.type === "missed" && pd;
    return `<div class="card hero ${miss ? "" : "rest"}"><div class="lbl">${miss ? "Séance prévue ce jour-là · pas notée" : "Jour de repos ce jour-là"}</div><h3>${miss ? esc(pd.name) : "Rien de noté."}</h3><p class="sm ${miss ? "" : "mut"}" style="margin:-4px 0 14px;${miss ? "color:#fff;opacity:.92" : ""}">Tu l'as faite et pas notée ? Note tes séries maintenant, sans chrono.${miss ? " Pas faite ? Elle reste à faire : la suite s'est décalée d'un jour." : ""}</p>
      <div class="row" style="gap:8px"><button class="cta ${miss ? "sm" : "soft sm"}" data-act="go" data-t="gym">${I.plus} Noter une séance</button>${miss ? `<button class="cta soft sm" data-act="offPast">J'étais en repos</button>` : ""}</div></div>`;
  }
  if (ag.type === "off") return `<div class="card hero rest"><div class="lbl">Repos · ${esc(offTxt(ag.why))}</div><h3>${/malade|blesse/.test(ag.why) ? "Soigne-toi." : "Pas de séance."}</h3><p class="mut sm" style="margin:-4px 0 14px">${nx ? `<b style="color:var(--ink)">${esc(nx.pd.name)}</b> passe à ${dayName(nx.k)}, la suite se décale. ` : ""}Tes repas sont ceux d'un jour de repos.</p><button class="cta soft sm" data-act="dayOn">Finalement, je m'entraîne</button></div>`;
  if (ag.type === "rest" || !pd) { const mk = ag.makeup;
    return `<div class="card hero rest"><div class="lbl">Jour de repos</div><h3>Récupère.</h3><p class="mut sm" style="margin:-4px 0 14px">${nx ? `Prochaine séance : <b style="color:var(--ink)">${esc(nx.pd.name)}</b>, ${dayName(nx.k)}. ` : ""}Les muscles grandissent maintenant.</p>
      ${mk && nx ? `${note("info", `Tu as ${ag.behind > 1 ? `${ag.behind} séances` : "une séance"} de retard sur ta semaine. Tu peux rattraper <b>${esc(mk.name)}</b> aujourd'hui, ou la garder pour ${dayName(nx.k)} : la suite reste décalée${ag.behind > 1 ? "" : " d'un jour"}.`)}<div style="height:12px"></div><div class="row" style="gap:8px"><button class="cta acc sm" data-act="start" data-id="${mk.id}">Rattraper aujourd'hui</button><button class="cta soft sm" data-act="noMakeup">Non, ${dayName(nx.k)}</button></div>`
      : nx ? `<button class="cta soft sm" data-act="start" data-id="${nx.pd.id}">La faire quand même</button>` : ""}</div>`; }
  const sm = sessMode(k), tt = trainTime(k), nat = natural(k), lines = [];
  if (ag.shifted && nat) lines.push(`Décalée : <b>${esc(pd.name)}</b> reste à faire avant ${esc(nat.name)}. Ton plan : une séance ratée prend la place de la suivante.`);
  if (ag.ahead && nat) lines.push(`En avance ${ag.ahead > 1 ? `de ${ag.ahead} séances` : "d'une séance"} : <b>${esc(pd.name)}</b> aujourd'hui au lieu de ${esc(nat.name)}, ta séance en plus a fait avancer la suite.`);
  if (sm.m === "prudent") lines.push(`Séance prudente${sm.why ? ` (${esc(sm.why)})` : ""} : charges habituelles, garde ta réserve, pas de record aujourd'hui.`);
  if (sm.m === "light" && !deloadOn(k)) lines.push(`Une série de moins partout${sm.why ? ` (${esc(sm.why)})` : ""}, mêmes charges.`);
  for (const c of consOn(k)) { const hit = pd.exercises.filter(e => c.ex.includes(e.name)); if (hit.length) lines.push(`${esc(c.text)} : ${hit.map(e => e.alt ? `${esc(e.name)} → <b>${esc(e.alt)}</b>` : `${esc(e.name)} à éviter`).join(", ")}${c.until ? ` (jusqu'au ${shortDate(c.until)})` : ""}.`); }
  const meta = `<div class="chips"><span class="chip ghost">${plural(pd.exercises.length, "exercice")}</span><span class="chip ghost">${totalSets(pd, k)} séries</span>${pd.duration ? `<span class="chip ghost">${esc(pd.duration)}</span>` : ""}${tt ? `<span class="chip ghost">${small(I.clock, 13)} ${tt.src === "learn" ? "vers " : ""}${hmTxt(tt.t)}</span>` : ""}</div>`;
  return `<div class="card hero"><div class="lbl">${deloadOn(k) ? "Semaine allégée · une série de moins" : sm.m === "light" ? "Séance allégée" : sm.m === "prudent" ? "Séance du jour · prudente" : "Séance du jour"}</div><h3>${esc(pd.name)}</h3>${meta}${lines.map(l => `<p class="herop">${l}</p>`).join("")}<button class="cta" data-act="start" data-id="${pd.id}">${I.play} Commencer</button><button class="herolink" data-act="adaptSheet">Autre heure, allégée ou repos</button></div>`;
}
function mealInput(big) {
  const ai = !!Host.sample, p = past();
  return `<div class="say"><textarea id="mealText" rows="1" placeholder="${p ? `Mangé ce ${dOf(cur()).toLocaleDateString("fr-FR", { weekday: "long" })}…` : big ? "Ex. 200 g de poulet et du riz" : "J'ai mangé…"}" enterkeyhint="send" aria-label="Ce que tu as mangé"></textarea>
  ${Host.dict ? `<button class="send mic ${dictating ? "on" : ""}" data-act="dictate" aria-label="Dicter">${I.mic}</button>` : ""}
  <button class="send" data-act="mealSubmit" aria-label="Ajouter">${busy ? '<span class="spin"></span>' : I.send}</button></div>
  ${p ? `<div class="hint wtx">${I.clock}Va sur le ${longDate(cur()).toLowerCase()}. Donne l'heure si tu l'as (« à 13 h »).</div>` : big ? `<div class="hint">${ai ? I.spark : I.mic}${ai ? (Host.sample.api ? `${AI_NAME} analyse ce que tu écris ou dictes (micro du clavier).` : "Claude analyse ce que tu écris, avec ton abonnement.") : "Touche le micro du clavier pour dicter. Analyse sur le téléphone."}</div>` : ""}`;
}
// Ta journée en un coup d'œil : 3 anneaux (calories, protéines, pas de la montre ou habitudes), le score au centre,
// et ce qui rapporte le plus de points pour valider la journée, en un toucher.
function dayHero(k) {
  const p = k !== today(), sc = dayScore(k), m = sc.m, dp = sc.dp, r = garOn() ? gDay(k) : null, left = dp.kcal - m.kcal, leftP = dp.p - m.protein;
  const st = r?.st != null ? { v: r.st, g: r.sg || 10000 } : null;
  const R = [{ id: "kcal", p: m.kcal / dp.kcal, c: COL.kcal }, { id: "prot", p: m.protein / dp.p, c: COL.prot }, st ? { id: "steps", p: st.v / st.g, c: COL.steps } : { id: "hab", p: sc.hn ? sc.hd / sc.hn : 0, c: COL.hab }];
  const row = (id, l, v, ok, a) => `<button ${a}><i style="background:${COL[id][0]}"></i><span class="l">${l}${ok ? I.check : ""}</span><span class="v">${v}</span></button>`;
  const leg = row("kcal", "Calories", `${int(m.kcal)}<small> / ${int(dp.kcal)}</small>`, sc.kcalOk, 'data-act="go" data-t="food"')
    + row("prot", "Protéines", `${int(m.protein)}<small> / ${int(dp.p)} g</small>`, sc.protOk, 'data-act="go" data-t="food"')
    + (st ? row("steps", "Pas", `${int(st.v)}<small> / ${int(st.g)}</small>`, st.v >= st.g, 'data-act="jump" data-id="garToday"')
      : row("hab", "Habitudes", `${sc.hd}<small> / ${sc.hn}</small>`, sc.hn && sc.hd === sc.hn, 'data-act="jump" data-id="habits"'));
  const pP = leftP > 0 ? ` et <b>${int(leftP)} g</b> de protéines` : "";
  const rest = !sc.logged ? (p ? "Rien de noté ce jour-là." : `<b>${int(dp.kcal)} kcal</b> et <b>${int(dp.p)} g</b> de protéines au programme`)
    : left > 0 ? `${p ? "Il restait" : "Reste"} <b>${int(left)} kcal</b>${pP}` : -left <= dp.kcal * .1 ? `Calories atteintes${pP}` : `<span style="color:var(--warn)">${int(-left)} kcal au-dessus du plan</span>${pP}`;
  let todo;
  if (sc.total >= 70) todo = `<div class="todo ok">${I.check}${p ? "Journée validée" : `Journée validée${streak().n > 1 ? ` · ${streak().n} jours de série` : ""}`}</div>`;
  else if (p) todo = `<div class="todo"><span class="tl" style="margin:0">Il manquait ${70 - sc.total} points pour valider cette journée.</span></div>`;
  else { const g = [];
    if (sc.pl && !peek(k).workout) g.push([40, "Séance", 'data-act="go" data-t="gym"']);
    if (!sc.logged) g.push([45, "Noter tes repas", 'data-act="go" data-t="food"']);
    else { if (sc.prot < 20) g.push([20 - sc.prot, "Protéines", 'data-act="go" data-t="food"']); if (sc.kcal < 25 && left > 0) g.push([25 - sc.kcal, "Calories", 'data-act="go" data-t="food"']); }
    if (sc.hab < 15) g.push([15 - sc.hab, "Habitudes", 'data-act="jump" data-id="habits"']);
    todo = `<div class="todo"><span class="tl">Encore ${70 - sc.total} points pour valider ta journée</span>${g.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([n, l, a]) => `<button class="pill" ${a}>${l} <b>+${n}</b></button>`).join("")}</div>`; }
  return `<div class="card dayh" id="dayHero"><div class="rw"><button class="rbtn" data-act="bilan" data-b="d" aria-label="Score ${p ? "de ce jour" : "du jour"} : ${sc.total} sur 100. Voir le détail">${rings(R, 136, 11, 3, `<span class="num">${sc.total}</span><small>score</small>`)}</button>
    <div class="leg">${leg}<div class="rest">${rest}</div></div></div>${todo}</div>`;
}
// Ta journée : ce qui vient, dans l'ordre (repas du jour, ajustés si besoin ; séance ; coucher), et les repas passés à confirmer.
// Un toucher sur « Mangé » ou « Sauté » : la suite se recalcule aussitôt.
function dayCard(k) {
  if (k !== today()) return "";
  const L = liveMeals(k), st = mealSt(k), ag = agenda(k), d = peek(k), now = nowMin(), it = [];
  for (const m of L.meals) if (!st.done(m.id) && !st.skip.has(m.id) && tOrd(m.time) + 90 >= now) it.push({ t: tOrd(m.time), m });
  const w = ag.type === "train" && !d.workout && !S.active ? sessWin(k) : null; if (w && w.e > now) it.push({ t: w.s, w, pd: ag.pd });
  const bed = bedOf(k);
  if (bed && tOrd(bed.t) > now - 30) it.push({ t: tOrd(bed.t), bed });
  it.sort((a, b) => a.t - b.t);
  const missed = L.meals.filter(m => !st.done(m.id) && !st.skip.has(m.id) && tOrd(m.time) + 90 < now);
  if (!it.length && !missed.length) return "";
  const x = it[0], rest = it.slice(1, 4), post = m => m.post && dayPlan(k).trains;
  const what = m => `${esc(m.slot)}${post(m) ? ` <span class="chip warn sm">après la salle</span>` : ""}`;
  let head = "";
  if (x?.m) { const m = x.m;
    head = `<div class="row" style="gap:12px"><span class="ic2">${I.clock}</span><div class="grow"><div class="lbl">${hmTxt(m.time)} · ${inTxt(x.t - now)}</div><div class="b">${what(m)}</div></div><button class="btn main" data-act="eatPlan" data-id="${m.id}">${I.check} Mangé</button></div>
    <div class="items">${esc(m.items)}${m.live ? `<br><b style="color:var(--info)">Ajusté : ${m.live.map(c => esc(chgTxt(c))).join(", ")}</b>` : ""}${m.byGym ? `<br>Décalé après ta séance (prévu ${hmTxt(m.moved)}).` : ""}<br><span class="num" style="color:var(--ink);font-size:15px">${int(m.kcal)} kcal · ${fmt(m.p, 0)} g P</span></div>`; }
  else if (x?.w) head = `<div class="row" style="gap:12px"><span class="ic2">${I.gym}</span><div class="grow"><div class="lbl">${hmTxt(hmOfMin(x.t))} · ${inTxt(x.t - now)}</div><div class="b">Séance · ${esc(x.pd.name)}</div><div class="xs mut" style="margin-top:2px">${durMin(x.pd)} min${x.w.src === "learn" ? " · ton heure habituelle" : ""}</div></div></div>`;
  else if (x?.bed) head = `<div class="row" style="gap:12px"><span class="ic2">${I.moon}</span><div class="grow"><div class="lbl">${hmTxt(x.bed.t)} · ${inTxt(x.t - now)}</div><div class="b">Coucher</div><div class="xs mut" style="margin-top:2px">${x.bed.src === "pref" ? "Ton heure fixe." : "Ta moyenne sur 7 nuits (montre)."}</div></div></div>`;
  const rows = rest.map(y => `<div class="tlr"><span class="tm">${hmTxt(y.m ? y.m.time : y.bed ? y.bed.t : hmOfMin(y.t))}</span><span class="grow">${y.m ? `${what(y.m)}${y.m.live ? ' <span class="xs" style="color:var(--info)">ajusté</span>' : ""}` : y.w ? `<b>Séance</b> · ${esc(y.pd.name)}` : "Coucher"}</span><span class="xs mut">${y.m ? int(y.m.kcal) + " kcal" : y.w ? durMin(y.pd) + " min" : ""}</span></div>`).join("");
  const miss = missed.slice(0, 2).map(m => `<div class="tlr miss"><span class="tm">${hmTxt(m.time)}</span><span class="grow">${esc(m.slot)} <span class="xs mut">· pas coché</span></span><button class="btn sm2 main" data-act="eatPlan" data-id="${m.id}">Mangé</button><button class="btn sm2" data-act="skipMeal" data-id="${m.id}">Sauté</button></div>`).join("");
  return `<div class="card tight nextm" id="dayCard"><div class="lbl" style="margin-bottom:${head ? 10 : 6}px">Ta journée · ${ag.type === "train" || ag.type === "done" ? "séance" : ag.type === "off" ? "repos imprévu" : "repos"}</div>${head}${rows ? `<div class="tl2">${rows}</div>` : ""}${miss ? `<div class="tl2 mt">${miss}</div>` : ""}</div>`;
}
function viewToday() {
  const k = cur(), p = past(), d = peek(k), tips = foodTips(k).filter(t => p || !["next", "missed", "prot"].includes(t.id)), rem = p ? [] : PLAN.reminders.filter(r => k >= r.from && k <= r.to), hs = habitsFor(k);
  const adv = S.ui.advice?.k === k ? S.ui.advice.t : "";
  return header(p ? "Correction" : greet(), p ? "Jour passé" : PLAN.owner ? esc(PLAN.owner) : "Aujourd'hui", phaseChip(k) + (p ? "" : levelChip()), p ? "" : streakPill()) + fullCard() + (p ? "" : installCard()) + dayBar(k, true) + sessionHero(k) + dayHero(k) + (p ? "" : backupCard()) + `
  ${Host.note ? note("warn", esc(Host.note)) + '<div style="height:12px"></div>' : ""}
  ${dayCard(k)}${p ? "" : todayDecision()}
  ${adv ? note("ai", esc(adv)) : ""}${tips.slice(0, 2).map(t => note(t.k, t.t)).join("")}
  <div style="height:12px"></div>${Host.sample?.api ? coachCard(k) : mealInput(false)}
  ${garTodayCard(k)}
  ${d.acts?.length ? `<h2>Activité <small>${[sum(d.acts, a => a.min) ? int(sum(d.acts, a => a.min)) + " min" : "", sum(d.acts, a => a.steps) ? int(sum(d.acts, a => a.steps)) + " pas" : ""].filter(Boolean).join(" · ")}</small></h2><div class="list">${d.acts.slice().sort((a, b) => tOrd(a.time || "23:59") - tOrd(b.time || "23:59")).map(a => `<div class="item"><span class="grow"><span class="b">${esc(a.label || KINDS[a.kind] || "Activité")}</span><span class="sm mut" style="display:block">${esc([a.time, a.min ? a.min + " min" : "", a.km ? fmt(a.km) + " km" : "", a.steps ? int(a.steps) + " pas" : "", a.kcal ? int(a.kcal) + " kcal" : ""].filter(Boolean).join(" · "))}</span></span><button class="round sm" data-act="delAct" data-id="${a.id}" aria-label="Supprimer">×</button></div>`).join("")}</div>` : ""}
  <h2 id="habits">Tes habitudes <small>${hs.filter(h => habitDone(h, k)).length}/${hs.length}</small></h2>
  <div class="tiles ${hs.length === 2 || hs.length === 4 ? "c2" : ""}">${hs.map(h => `<button class="tile ${habitDone(h, k) ? "on" : ""}" data-act="habit" data-id="${h.id}" aria-pressed="${habitDone(h, k)}"><span class="ic">${habitDone(h, k) ? I.check : I[h.icon] || I.check}</span>${nb(h.label)}</button>`).join("")}</div>
  ${rem.length ? `<h2>Rappels</h2>${rem.map(r => note("info", esc(r.text), /photo/i.test(r.text) ? I.camera : I.bell)).join("")}` : ""}
  ${Host.sample && !p && !Host.sample.api ? `<div style="height:16px"></div><button class="cta soft" data-act="askCoach">${I.spark} Demander au coach</button>` : ""}`;
}
// Sauvegarde : tout vit sur ce téléphone. Rappel tous les 7 jours, tant qu'il y a une semaine de données à perdre.
let photoFiles = null;
async function prepPhotos() { // fichiers prêts AVANT le geste : Safari n'ouvre le partage que dans la seconde qui suit le toucher
  const key = S.photos.map(p => p.id).join(); if (photoFiles?.key === key || !S.photos.length || !window.indexedDB) return;
  try { const out = []; for (const ph of S.photos.slice().sort((a, b) => a.d < b.d ? -1 : 1)) { const b = await PDB.get(ph.id); if (b) out.push(new File([b], `coach-${ph.d}-${ph.pose}.jpg`, { type: "image/jpeg" })); } photoFiles = Object.assign(out, { key }); } catch (e) {}
}
function backupDue() {
  if (Host.kind === "claude" || allKeys().length < 7) return false;
  if (S.ui.backupSnooze && diffDays(S.ui.backupSnooze, today()) < 3) return false;
  return !S.ui.lastBackup || diffDays(S.ui.lastBackup, today()) >= 7;
}
// Le téléphone refuse d'enregistrer : la carte reste tant que ça dure, sur tous les jours.
const fullCard = () => LS.full && Host.kind !== "claude" ? `<div class="card tight bk" style="border-color:#FF6B6B55"><div class="row" style="gap:12px;align-items:flex-start"><span class="ic2" style="color:#FF6B6B">${I.warn}</span><div class="grow"><div class="b">Mémoire du téléphone pleine</div>
    <div class="xs mut" style="margin-top:3px;line-height:1.4">Tes derniers ajouts ne sont pas enregistrés. Sauvegarde tout de suite, puis libère de la place sur l'iPhone (Réglages › Général › Stockage).</div></div></div>
    <div class="row" style="gap:8px;margin-top:12px"><button class="cta acc sm" data-act="export">Sauvegarder maintenant</button></div></div>` : "";
function backupCard() {
  if (LS.full || !backupDue()) return "";
  const last = S.ui.lastBackup, n = allKeys().length; if (S.photos.length) prepPhotos();
  return `<div class="card tight bk"><div class="row" style="gap:12px;align-items:flex-start"><span class="ic2">${I.lock}</span><div class="grow"><div class="b">${last ? `Dernière sauvegarde il y a ${plural(diffDays(last, today()), "jour")}` : "Ta progression n'est sauvegardée nulle part"}</div>
    <div class="xs mut" style="margin-top:3px;line-height:1.4">${plural(n, "jour")} de séances, repas et pesées vivent seulement sur ce téléphone. Range une copie dans Fichiers, sur iCloud Drive.${S.photos.length ? " Tes photos : dans Photos." : ""}</div></div></div>
    <div class="row" style="gap:8px;margin-top:12px"><button class="cta acc sm" data-act="export">Sauvegarder</button>${S.photos.length ? `<button class="cta soft sm" data-act="photoExport">Mes photos</button>` : ""}<button class="cta soft sm" data-act="backupLater">Plus tard</button></div></div>`;
}
// Accueil : une seule entrée pour tout raconter au coach ; il remplit repas, séance, marche, habitudes et pesée.
function coachCard(k) {
  const last = [...CH.view].reverse().find(m => m.r === "co" && m.text && !m.pending);
  return `<button class="card tap coachcard" data-act="go" data-t="coach" style="text-align:left;width:100%"><div class="row" style="gap:12px;align-items:center"><span class="cic">${I.spark}</span>
    <span class="grow"><span class="b" style="display:block">${k !== today() ? `Raconte le ${shortDate(k)} au coach` : "Raconte ta journée au coach"}</span><span class="sm mut" style="display:block;margin-top:2px">${last ? esc(last.text.replace(/\s+/g, " ").slice(0, 90)) + (last.text.length > 90 ? "…" : "") : "Repas, séance, marche, habitudes, pesée : dis-le comme tu parles, il remplit tout."}</span></span>
    <span class="mut" style="font-size:22px">›</span></div></button>`;
}
function viewGym() {
  if (S.active) return viewLive();
  const k = cur(), p = past(), s = sessionFor(k), nextId = !s.done ? s.pd?.id : null, wd = dOf(k).toLocaleDateString("fr-FR", { weekday: "long" });
  if (s.done) { const nx = p ? null : Object.entries(projection()).find(([x, a]) => x > k && a.type === "train");
    return header(esc(PLAN.program.name), "Séances") + dayBar(k) + sessionHero(k) + (p ? "" : `<p class="sm mut" style="margin:0 4px 14px">Séance du jour faite.${nx ? ` Prochaine : <b style="color:var(--ink)">${esc(nx[1].pd.name)}</b>, ${dayName(nx[0])}.` : ""}</p>${weekCard(k)}`) + (S.lastSummary && !p ? `<button class="cta soft sm" data-act="lastSummary">Revoir la dernière séance</button>` : ""); }
  return header(esc(PLAN.program.name), "Séances") + dayBar(k) + (p ? note("info", `Choisis la séance faite ce ${wd}, puis touche ✓ sur chaque série. Pas de chrono, pas de repos : juste la saisie.`) + '<div style="height:12px"></div>' : weekCard(k)) + progDays().map(pd => {
    const isNext = pd.id === nextId, open = openDay === pd.id || (openDay == null && isNext);
    return `<div class="card day ${isNext ? "next" : ""}"><button class="head" style="width:100%" data-act="openDay" data-id="${pd.id}"><span class="dnum"><b>${["D", "L", "M", "M", "J", "V", "S"][pd.dow] ?? "•"}</b><span>${["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][pd.dow] || ""}</span></span>
      <span class="grow" style="text-align:left"><span class="t" style="display:block">${esc(pd.name)}</span><span class="sm mut">${plural(pd.exercises.length, "exercice")} · ${totalSets(pd, k)} séries${pd.duration ? " · " + esc(pd.duration) : ""}</span></span>${isNext ? `<span class="chip acc">${p ? "Prévue" : "À faire"}</span>` : ""}</button>
      ${open ? `<div class="exl">${pd.exercises.map(e => { const nx = S.next[e.name], kg = nx?.sets?.[0]?.kg ?? exSets(e, k)[0].kg; return `<div class="exr"><span>${esc(e.name)}</span><span>${schemeOf(exSets(e, k), e.unit)}${kg ? ` · ${fmt(kg)} kg` : ""}</span></div>`; }).join("")}</div>
      <div style="height:12px"></div><button class="cta ${isNext ? "acc" : "soft"} sm" data-act="start" data-id="${pd.id}">${p ? `${I.plus} Noter ${esc(pd.short || pd.name).toLowerCase()} du ${wd}` : `${I.play} Démarrer ${esc(pd.short || pd.name).toLowerCase()}`}</button>` : ""}</div>`;
  }).join("") + `<details class="card"><summary class="row"><span class="grow b">${I.book.replace("<svg", '<svg style="width:18px;height:18px;vertical-align:-3px;margin-right:8px"')}Les règles de ton coach</span><span class="mut">+</span></summary><div style="margin-top:10px">${PLAN.program.rules.map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}</div></details>
  ${S.lastSummary ? `<button class="cta soft sm" data-act="lastSummary">Revoir la dernière séance</button>` : ""}`;
}
// Ta semaine : la séance de chaque jour telle qu'elle est vraiment (faite, prévue, décalée, pas faite, repos).
function weekCard(k) {
  const mon = monday(k), t = today(), W = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  return `<div class="card tight wk"><div class="lbl" style="margin-bottom:4px">Ta semaine</div>${W.map((w, i) => { const dk = addDays(mon, i), a = agenda(dk), has = ["done", "train", "missed"].includes(a.type) && a.pd;
    const st = a.type === "done" ? `<span class="chip ok sm">${small(I.check, 13)} faite</span>` : a.type === "missed" ? '<span class="chip warn sm">pas faite</span>' : a.type === "off" ? `<span class="chip sm">${esc(offTxt(a.why))}</span>` : a.type === "train" ? (dk === t ? '<span class="chip acc sm">aujourd\'hui</span>' : a.shifted ? '<span class="chip sm">décalée</span>' : a.ahead ? '<span class="chip sm">en avance</span>' : "") : a.makeup && dk >= t ? '<span class="chip sm">rattrapage possible</span>' : "";
    return `<div class="wrow ${dk === t ? "now" : ""} ${has ? "" : "rest"}"><span class="wdn">${w} <b>${dOf(dk).getDate()}</b></span><span class="grow">${has ? esc(a.pd.name) : "Repos"}</span>${st}</div>`; }).join("")}</div>`;
}
function viewLive() {
  const a = S.active, ci = curIndex(), done = sum(a.exs, e => e.sets.filter(s => s.done).length), tot = sum(a.exs, e => e.sets.length), after = a.edit || a.late;
  const vol = sum(a.exs, e => volOf(e.sets.filter(s => s.done).map(s => ({ ...s, ex: e.name }))));
  const pd = progDays().find(d => d.id === a.dayId) || { finish: [], warmup: "" };
  const fins = (pd.finish || []).map(id => ({ id, ...PLAN.program.finishers[id] })).filter(f => f.label);
  return `${staleActive() ? note("warn", `<b>Séance restée ouverte</b> depuis ${a.k < today() ? shortDate(a.k) : "un moment"}. Touche Terminer : la durée s'arrête à ta dernière série.`) + '<div style="height:10px"></div>' : ""}<div class="live-head"><div class="row"><div class="grow"><div class="t">${esc(a.name)}</div><div class="row" style="gap:10px;margin-top:4px">${after ? `<span class="chip warn">${a.edit ? "Correction" : "Saisie"} · ${shortDate(a.k)}</span>` : `<span class="timer" id="elapsed">${mmss((Date.now() - a.start) / 1000)}</span>`}<span class="sm mut">${done}/${tot} séries · ${int(vol)} kg</span></div></div>
    <button class="cta acc sm" style="width:auto;padding:0 18px" data-act="finish">${after ? "Enregistrer" : "Terminer"}</button></div>${bar(done / tot, GRAD)}</div>
  ${pd.warmup ? `<div class="card tight"><button class="check ${a.warm ? "on" : ""}" data-act="warm"><span class="box">${I.check}</span><span class="grow"><span class="b ct">Échauffement</span><span class="sm mut" style="display:block">${esc(pd.warmup)}</span></span></button></div>` : ""}
  ${a.exs.map((e, ei) => exCard(e, ei, ei === ci)).join("")}
  <button class="cta soft sm" data-act="addEx" style="margin-bottom:12px">${I.plus} Ajouter un exercice</button>
  ${fins.length ? `<div class="card"><div class="b" style="margin-bottom:4px">Après les poids</div>${fins.map(f => `<button class="check ${a.fin[f.id] ? "on" : ""}" data-act="fin" data-id="${f.id}"><span class="box">${I.check}</span><span class="grow"><span class="b ct">${esc(f.label)}</span><span class="sm mut" style="display:block">${esc(f.detail)}${f.short?.[dow(a.k)] ? " " + esc(f.short[dow(a.k)]) : ""}</span></span></button>`).join("")}</div>` : ""}
  <button class="cta sm" style="background:none;color:var(--mut)" data-act="cancelWorkout">${a.edit ? "Annuler les modifications" : a.late ? "Abandonner la saisie" : "Abandonner la séance"}</button>
  ${a.edit ? `<button class="cta sm" style="background:none;color:#FF6B6B" data-act="delWorkout">Supprimer cette séance</button>` : ""}`;
}
function exCard(e, ei, open) {
  const t = e.t, nd = e.sets.filter(s => s.done).length, name = exName(e), u = t.unit === "sec" ? "s" : "reps";
  const prev = lastSession(name, S.active.id, S.active.k), b = best(name, S.active.id, S.active.k), nx = S.active.late || S.active.edit ? null : S.next[name];
  const scheme = schemeOf(e.sets, t.unit), fin = nd === e.sets.length;
  if (!open) return `<button class="card ex tap ${fin ? "fin" : ""}" data-act="openEx" data-i="${ei}" style="text-align:left"><div class="row"><span class="idx">${fin ? small(I.check) : ei + 1}</span><div class="grow"><div class="b">${esc(name)}</div><div class="sm mut">${scheme}${e.sets[0].kg ? ` · ${fmt(e.sets[0].kg)} kg` : ""}</div></div><div class="dots">${e.sets.map(s => `<i class="${s.done ? "on" : ""}"></i>`).join("")}</div></div></button>`;
  const tip = nx?.tip || (prev ? null : "Première fois : cale une charge où tu gardes la réserve indiquée.");
  return `<div class="card ex cur"><div class="row" style="align-items:flex-start"><span class="idx">${ei + 1}</span><div class="grow"><div class="name">${esc(name)}</div><div class="sm mut" style="margin-top:2px">${esc(t.muscle)}${b ? ` · record ${fmt(b.kg)} × ${b.reps}` : ""}</div></div></div>
    <div class="tags"><span class="chip">${scheme}</span>${t.rir ? `<span class="chip">Réserve ${esc(t.rir)}</span>` : ""}<span class="chip">${I.clock}${restTxt(t.rest)}</span>${t.perHand ? '<span class="chip">kg par main</span>' : ""}</div>
    ${t.cue ? `<div class="cue">${esc(t.cue)}</div>` : ""}
    ${e.why ? `<div class="coachtip" style="background:#FFB02014;border-color:#FFB02033">${I.warn}<div>${e.useAlt ? `À la place de ${esc(e.name)} : ${esc(e.why)}.` : `${esc(e.why)} : évite-le aujourd'hui. S'il tire, passe à l'exercice suivant.`}</div></div>` : ""}
    ${tip ? `<div class="coachtip">${I.spark}<div>${esc(tip)}</div></div>` : ""}
    <div class="grid ghead"><span>Série</span><span>Avant</span><span>kg</span><span>${u === "s" ? "Sec." : "Reps"}</span><span></span></div>
    ${e.sets.map((s, si) => { const p = prev?.sets[si]; return `<div class="grid srow ${s.done ? "done" : ""} ${s.pr ? "pr" : ""}"><span class="sn">${si + 1}<small>${rangeTxt(s.min, s.max)}</small></span><span class="prev">${p ? `${fmt(p.kg)}×${p.reps}` : "—"}</span>
      <button class="cell" data-act="pad" data-i="${ei}" data-s="${si}" data-f="kg" aria-label="Charge série ${si + 1}">${fmt(s.kg)}</button>
      <button class="cell" data-act="pad" data-i="${ei}" data-s="${si}" data-f="reps" aria-label="${u === "s" ? "Secondes" : "Répétitions"} série ${si + 1}">${s.reps}</button>
      <button class="ok" data-act="set" data-i="${ei}" data-s="${si}" aria-label="${s.done ? "Annuler" : "Valider"} la série ${si + 1}">${I.check}</button></div>`; }).join("")}
    <div class="addset"><button class="btn" data-act="addSet" data-i="${ei}">${I.plus} Série</button>${e.sets.length > 1 && e.sets.some(s => !s.done) ? `<button class="btn" data-act="delSet" data-i="${ei}">${I.minus} Série</button>` : ""}</div>
    ${e.alt ? `<button class="swap ${e.useAlt ? "on" : ""}" data-act="swapEx" data-i="${ei}">${I.swap}<span>${e.useAlt ? `Alternative : <b>${esc(e.alt)}</b> · revenir à ${esc(e.name)}` : `Poste occupé plus de 90 s ? <b>${esc(e.alt)}</b>`}</span></button>` : ""}</div>`;
}
function restHTML() {
  const r = S.rest; if (!r || !S.active || tab !== "gym") return "";
  const left = (r.until - Date.now()) / 1000;
  if (left <= 0) return `<div class="restbar go" role="status">${ring(1, "var(--ok)", 48, 5, `<span style="color:var(--ok)">${small(I.check, 20)}</span>`, "#ffffff14")}<div class="grow"><div class="b">C'est reparti</div><div class="sm mut">Série suivante</div></div><button class="round" data-act="skipRest">OK</button></div>`;
  return `<div class="restbar" role="timer">${ring(1 - left / r.total, "#7DA2FF", 48, 5, "", "#ffffff14")}<div class="grow"><div class="xs mut b">Repos</div><div class="rt" id="restT">${mmss(left)}</div></div><button class="round" data-act="addRest" data-n="-15">−15</button><button class="round" data-act="addRest" data-n="15">+15</button><button class="round" data-act="skipRest">Passer</button></div>`;
}
function viewFood() {
  const k = cur(), p = past(), d = peek(k), dp = dayPlan(k), m = macros(d.meals), left = dp.kcal - m.kcal, now = p ? 1e5 : nowMin();
  const mode = S.ui.kcal || "left", tips = foodTips(k).filter(t => t.id !== "next"); // le plan du jour, juste en dessous, montre déjà le prochain repas
  const L = p ? { meals: dp.meals } : liveMeals(k), st = mealSt(k), eatenBy = id => st.by.get(id);
  const nextId = p ? null : L.meals.find(x => !st.done(x.id) && !st.skip.has(x.id) && tOrd(x.time) + 90 >= now)?.id;
  const cheat = PLAN.nutrition.cheat;
  return header(esc(dp.name), "Repas", phaseChip(k)) + dayBar(k) + (refeedOn(k) ? note("info", `Semaine de récupération : journée à ${int(dp.kcal)} kcal jusqu'au ${shortDate(rangeAt(S.refeed, S.refeeds, k).to)}.`) + '<div style="height:12px"></div>' : "") + `
  <div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><div class="bignum" style="${left < 0 && mode === "left" ? "color:var(--warn)" : ""}">${int(mode === "left" ? Math.abs(left) : m.kcal)}</div><div class="lbl" style="margin-top:6px">${mode === "left" ? (left >= 0 ? `kcal restantes sur ${int(dp.kcal)}` : "kcal au-dessus du plan") : `kcal mangées sur ${int(dp.kcal)}`}</div></div>
    <div class="seg"><button class="${mode === "left" ? "on" : ""}" data-act="kcalMode" data-m="left">Reste</button><button class="${mode === "eaten" ? "on" : ""}" data-act="kcalMode" data-m="eaten">Mangé</button></div></div>
    <div style="margin-top:16px">${bar(m.kcal / dp.kcal, GRAD)}</div>
    <div class="mac3">${[["Protéines", m.protein, dp.p, "var(--p)"], ["Glucides", m.carbs, dp.c, "var(--c)"], ["Lipides", m.fat, dp.f, "var(--f)"]].map(([l, v, g, c]) => `<div><span class="lbl">${l}</span><span class="v">${int(mode === "left" ? Math.max(0, g - v) : v)}<small> ${mode === "left" ? "g" : `/ ${int(g)} g`}</small></span>${bar(v / g, c)}</div>`).join("")}</div></div>
  ${mealInput(true)}
  <div class="quick">${["Café", "Créatine 5 g", "Pomme", "Banane", "Skyr 200 g", "Amandes 15 g", "Monster"].map(q => `<button class="pill" data-act="quick" data-q="${q}">${I.plus}${q}</button>`).join("")}</div>
  <h2>Ton coach</h2>${tips.slice(0, 4).map(t => note(t.k, t.t)).join("")}
  <h2>${p ? "Plan de ce jour-là" : "Plan du jour"} <small>${dp.trains ? "séance" : "repos"} · ${int(dp.kcal)} kcal · ${dp.p} g P</small></h2>
  <div class="timeline">${L.meals.map(x => { const e = eatenBy(x.id), cl = !e && st.claimed.get(x.id), sk = !e && !cl && st.skip.has(x.id), late = !e && !cl && !sk && tOrd(x.time) + 90 < now;
    const why = [x.adj ? `<b style="color:var(--info)">${x.adj.map(esc).join(" · ")}</b>` : "", !e && !cl && x.live ? `<b style="color:var(--info)">Ajusté pour finir ta journée pile : ${x.live.map(c => esc(chgTxt(c))).join(", ")}</b>` : "",
      x.byGym ? `Décalé après ta séance (prévu ${hmTxt(x.moved)}).` : x.byYou ? `Déplacé (prévu ${hmTxt(x.moved)}).` : ""].filter(Boolean).join("<br>");
    return `<div class="card meal ${e || cl ? "eaten" : ""} ${sk ? "skip" : ""} ${x.id === nextId ? "nextm" : ""} ${late ? "late" : ""}"><div class="row"><span class="time">${hmTxt(x.time)}</span><span class="grow b">${esc(x.slot)}</span>${x.post && dp.trains && !e && !cl && !sk ? '<span class="chip warn">après la salle · obligatoire</span>' : ""}${e ? `<span class="chip ok">${small(I.check, 14)} ${hmTxt(e.time)}</span>` : cl ? `<span class="chip ok">${small(I.check, 14)} remplacé</span>` : sk ? '<span class="chip">sauté</span>' : ""}</div>
    <div class="items">${cl ? `Noté à la place : ${esc(cl.name)} · ${hmTxt(cl.time)}` : esc(e?.kind === "cheat" ? "À la place : " + (cheat?.label || "écart").toLowerCase() : e?.swap ? e.swap : x.items)}${why ? `<br>${why}` : ""}<br><span class="num" style="color:var(--ink);font-size:16px">${int(e ? e.kcal : cl ? cl.kcal : x.kcal)} kcal · ${fmt(e ? e.prot : cl ? cl.prot : x.p, 0)} g P</span></div>
    ${e ? "" : cl ? `<div class="btns"><button class="btn" data-act="notClaim" data-id="${cl.id}">C'était en plus</button></div>` : sk ? `<div class="btns"><button class="btn" data-act="unskip" data-id="${x.id}">Remettre</button></div>` : `<div class="btns"><button class="btn main" data-act="eatPlan" data-id="${x.id}">${I.check} Mangé</button>${PLAN.nutrition.swaps.some(s => s.meals.includes(x.id)) ? `<button class="btn" data-act="swapMeal" data-id="${x.id}">${I.swap} Remplacer</button>` : ""}${cheat && cheat.meal === x.id ? `<button class="btn" data-act="cheat" data-id="${x.id}">${esc(cheat.label)}</button>` : ""}<button class="btn" data-act="skipMeal" data-id="${x.id}">Sauté</button></div>`}</div>`; }).join("")}</div>
  ${dp.note ? `<p class="sm mut" style="margin:-2px 4px 6px">${esc(dp.note)}</p>` : ""}
  <h2>Journal <small>${plural(d.meals.length, "entrée")}</small></h2>
  <div class="list">${d.meals.length ? d.meals.slice().sort((a, b) => tOrd(a.time) - tOrd(b.time)).map(x => `<button class="log" data-act="editMeal" data-id="${x.id}"><span class="tm">${hmTxt(x.time) || "—"}</span><span class="grow"><span class="b" style="display:block">${esc(x.name)}${x.ecart ? ' <span class="chip warn" style="height:22px;padding:0 8px">écart</span>' : ""}</span><span class="sm mut">${int(x.kcal)} kcal · ${fmt(x.prot)} P · ${fmt(x.carbs)} G · ${fmt(x.fat)} L</span></span></button>`).join("") : `<div class="empty">Rien de noté. Coche un repas du plan ou écris ce que tu manges.</div>`}</div>
  <button class="cta soft sm" data-act="manualMeal">${I.plus} Saisie manuelle</button>
  <details class="card" style="margin-top:12px"><summary class="row"><span class="grow b">Les règles du plan</span><span class="mut">+</span></summary><div style="margin-top:10px">${PLAN.nutrition.rules.concat(PLAN.nutrition.supps || []).map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}${PLAN.nutrition.intro ? `<div class="rule mut">${esc(PLAN.nutrition.intro)}</div>` : ""}</div></details>`;
}
function viewTrack() {
  const k = today(), ph = phaseNear(k), a0 = avg7(k), a1 = avg7(addDays(k, -7)), l1 = a0 != null && a1 != null ? a1 - a0 : null, ws = S.weights.slice().sort((a, b) => a.d < b.d ? -1 : 1), last = ws[ws.length - 1];
  const pts = ws.slice(-90).map(w => ({ d: w.d, v: w.kg }));
  const avgPts = pts.map(p => { const from = addDays(p.d, -6), arr = ws.filter(w => w.d >= from && w.d <= p.d); return { d: p.d, v: sum(arr, w => w.kg) / arr.length }; });
  const phs = PLAN.phases;
  const wl = S.waist.slice().sort((a, b) => a.d < b.d ? -1 : 1), lw = wl[wl.length - 1], pw = wl[wl.length - 2];
  const names = [...new Set(Object.values(S.days).flatMap(d => d.sets.map(s => s.ex)))];
  statEx = names.includes(statEx) ? statEx : names[0] || null;
  const exPts = statEx ? history(statEx).map(h => ({ d: h.k, v: Math.max(...h.sets.map(s => s.kg)) })) : [];
  const weeks = Array.from({ length: 8 }, (_, i) => { const mon = addDays(k, -((dOf(k).getDay() + 6) % 7) - 7 * (7 - i)); let v = 0, n = 0; for (let j = 0; j < 7; j++) { const dd = peek(addDays(mon, j)); v += volOf(dd.sets); if (dd.workout) n++; } return { mon, v, n }; });
  const tw = weeks[7];
  const tgt = weightTarget();
  const secs = [["bil", "Bilans"], ["corps", "Corps"], ["force", "Force"]].concat(garOn() && Object.keys(S.gar?.d || {}).length ? [["montre", "Montre"]] : []);
  const sec = secs.some(x => x[0] === S.ui.sec) ? S.ui.sec : "bil";
  const nav = `<div class="sec"><div class="seg" role="tablist">${secs.map(([id, l]) => `<button class="${id === sec ? "on" : ""}" data-act="sec" data-s="${id}" role="tab" aria-selected="${id === sec}">${l}</button>`).join("")}</div></div>`;
  let out;
  if (sec === "bil") out = bilansCard() + `
  ${(PLAN.tracking.goals || []).map(g => `<div class="card"><div class="row" style="margin-bottom:6px"><span class="grow" style="font:800 22px var(--fd)">${esc(g.title)}</span><span class="chip">${diffDays(k, g.date) > 0 ? `J-${diffDays(k, g.date)}` : diffDays(k, g.date) === 0 ? "Jour J" : "passé"}</span></div>${g.items.map(it => { const st = goalStatus(it); return `<div class="goal ${st.ok ? "ok" : ""}"><span class="gi">${I.check}</span><div class="grow"><div class="b sm">${esc(it.label)}</div><div class="xs mut">${esc(st.txt)}</div></div></div>`; }).join("")}</div>`).join("")}
  ${badgesCard()}`;
  else if (sec === "corps") out = `
  ${phs.length > 1 ? `<div class="card"><div class="row"><div class="grow"><div class="lbl">Phase en cours</div><div class="b" style="font-size:19px">${esc(ph.name)}</div></div>${phaseChip(k)}</div>
    <div class="phases">${phs.map(p => { const len = diffDays(p.from, p.to) + 1, done = Math.min(1, Math.max(0, (diffDays(p.from, k) + 1) / len)); return `<div style="flex:${len}"><i style="transform:scaleX(${done})"></i></div>`; }).join("")}</div>
    <div class="phl">${phs.map(p => `<span>${esc(p.name)}<br><span class="mut2">${shortDate(p.from)}</span></span>`).join("")}</div>
    <p class="sm mut" style="margin-top:12px">${esc(ph.desc)}</p></div>` : ""}
  <div class="card"><div class="row" style="align-items:flex-start"><div class="grow"><div class="lbl">Poids · moyenne 7 jours</div><div class="bignum" style="font-size:52px">${a0 != null ? fmt(a0) : last ? fmt(last.kg) : "—"}<span class="sm mut b"> kg</span></div>
    <div class="sm" style="margin-top:6px">${l1 != null ? `<span class="b">${kgTxt(l1)}</span> <span class="mut">vs les 7 jours d'avant</span>` : `<span class="mut">${last ? `Dernière pesée : ${fmt(last.kg)} kg le ${shortDate(last.d)}` : "Aucune pesée pour l'instant"}</span>`}</div></div>
    <button class="btn main" data-act="weight" data-today="1">${I.plus} Pesée</button></div>
    <div style="margin-top:14px">${lineChart(pts, { avg: avgPts, target: tgt })}</div>
    <p class="xs mut" style="margin-top:8px">${esc(PLAN.tracking.weigh)}</p>
    ${ws.length ? `<details style="margin-top:10px"><summary class="sm b mut">Corriger une pesée, en ajouter une oubliée +</summary><div class="list" style="margin-top:8px">${ws.slice(-14).reverse().map(w => `<button class="log" data-act="editWeight" data-d="${w.d}"><span class="grow b">${longDate(w.d)}</span>${w.src === "garmin" ? '<span class="xs mut">balance Garmin</span>' : ""}<span class="num" style="font-size:17px">${fmt(w.kg)} kg</span></button>`).join("")}</div><button class="btn" style="margin-top:8px" data-act="weight" data-today="1" data-other="1">${I.plus} Pesée d'un autre jour</button></details>` : ""}</div>
  ${adaptCard()}
  ${decisionCard(true)}
  ${PLAN.tracking.waist ? `<div class="card"><div class="row"><div class="grow"><div class="lbl">Tour de taille</div><div class="num" style="font-size:34px">${lw ? fmt(lw.cm) : "—"}<span class="sm mut b"> cm</span></div><div class="sm mut">${lw && pw ? `${lw.cm <= pw.cm ? "−" : "+"}${fmt(Math.abs(lw.cm - pw.cm))} cm depuis le ${shortDate(pw.d)}` : esc(PLAN.tracking.waist)}</div></div><button class="btn" data-act="waist" data-today="1">${I.plus} Mesure</button></div>
    ${wl.length ? `<details style="margin-top:10px"><summary class="sm b mut">Corriger une mesure +</summary><div class="list" style="margin-top:8px">${wl.slice(-8).reverse().map(w => `<button class="log" data-act="editWaist" data-d="${w.d}"><span class="grow b">${longDate(w.d)}</span><span class="num" style="font-size:17px">${fmt(w.cm)} cm</span></button>`).join("")}</div></details>` : ""}</div>` : ""}
  ${photosCard()}
`;
  else if (sec === "force") out = `
  <div class="kpis"><div class="card"><div class="num">${tw.n}</div><div class="lbl">séances cette semaine</div></div><div class="card"><div class="num">${fmt(tw.v / 1000)}<span class="sm mut"> t</span></div><div class="lbl">soulevées</div></div><div class="card"><div class="num">${names.length}</div><div class="lbl">exercices suivis</div></div></div>
  <div class="card"><div class="b" style="margin-bottom:12px">Charge par exercice</div>${names.length ? `<select class="sel" data-change="statEx" aria-label="Exercice">${names.map(x => `<option ${x === statEx ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>${lineChart(exPts, { color: "#9AA8FF" })}` : `<div class="empty">Ta première séance remplira ce graphique.</div>`}</div>
  <div class="card"><div class="b" style="margin-bottom:12px">Volume par semaine</div>${bars(weeks.map(w => w.v), weeks.map(w => String(dOf(w.mon).getDate())), "#FF5A36", { dim: "#3A3F4B" })}</div>
  <h2>Records <small>${names.length || ""}</small></h2>${recordsHTML(names)}`;
  else out = garTrackCard();
  return header(esc(PLAN.title || "Suivi"), "Suivi") + nav + out;
}
function recordsHTML(names) {
  if (!names.length) return `<div class="list"><div class="empty">Tes records apparaîtront ici.</div></div>`;
  const goals = new Set((PLAN.tracking.goals || []).flatMap(g => g.items).filter(i => i.ex).map(i => i.ex));
  const rows = names.map(n => ({ n, b: best(n) })).filter(x => x.b).sort((x, y) => (goals.has(y.n) - goals.has(x.n)) || (y.b.k > x.b.k ? 1 : -1));
  const row = x => `<div class="item"><span class="t grow">${esc(x.n)}</span><span class="num" style="font-size:18px">${x.b.kg ? fmt(x.b.kg) + " kg × " : ""}${x.b.reps}</span></div>`;
  return `<div class="list">${rows.slice(0, 6).map(row).join("")}</div>` + (rows.length > 6 ? `<details class="list"><summary class="item b mut">Voir les ${rows.length - 6} autres</summary>${rows.slice(6).map(row).join("")}</details>` : "");
}
function weightTarget() {
  const g = (PLAN.tracking.goals || []).flatMap(x => x.items).find(i => i.type === "weight"); if (!g) return null;
  const ref = S.weights.filter(w => w.d >= addDays(g.ref, -3) && w.d <= addDays(g.ref, 3)); if (!ref.length) return null;
  return Math.max(g.floor || 0, sum(ref, w => w.kg) / ref.length + g.delta);
}
function goalStatus(it) {
  if (it.type === "weight") { const t = weightTarget(), a0 = avg7(today()); return t ? { ok: a0 != null && a0 <= t + .2, txt: `Cible ${fmt(t)} kg · moyenne actuelle ${a0 != null ? fmt(a0) + " kg" : "—"}` } : { ok: false, txt: `Référence : tes pesées autour du ${shortDate(it.ref)}` }; }
  if (it.type === "lift") { const h = history(it.ex), okS = h.find(x => x.sets.filter(s => s.kg >= it.kg && s.reps >= it.reps).length >= it.sets), bb = best(it.ex); return { ok: !!okS, txt: okS ? `Atteint le ${shortDate(okS.k)}` : bb ? `Meilleur : ${fmt(bb.kg)} kg × ${bb.reps}` : "Pas encore fait" }; }
  if (it.type === "waist") { const wl = S.waist.slice().sort((a, b) => a.d < b.d ? -1 : 1); if (wl.length < 2) return { ok: false, txt: "Mesure le lundi pour suivre" };
    const l = wl[wl.length - 1];
    if (it.dir === "down") { const from = it.ref || PLAN.phases[1]?.from || wl[0].d, ref = wl.find(w => w.d >= from); if (!ref) return { ok: false, txt: `Référence : ta mesure du ${shortDate(from)}` };
      return l.d > ref.d ? { ok: l.cm < ref.cm, txt: `${fmt(ref.cm)} → ${fmt(l.cm)} cm` } : { ok: false, txt: `Référence ${fmt(ref.cm)} cm le ${shortDate(ref.d)}` }; }
    const ref = wl.filter(w => w.d <= it.ref).pop(); if (!ref || today() < it.ref || l.d <= it.ref) return { ok: false, txt: ref && today() >= it.ref ? `Référence ${fmt(ref.cm)} cm : mesure-toi lundi` : `Référence le ${shortDate(it.ref)}` };
    return { ok: l.cm <= ref.cm + 1, txt: `${fmt(ref.cm)} → ${fmt(l.cm)} cm` }; }
  return { ok: false, txt: "" };
}
function viewLock() {
  if (!lockOk && installCard(true)) return `<div class="lock"><div class="logo">${I.flame}</div><div><h1>Ton coach est prêt.</h1></div>${installCard(true)}<button class="link" data-act="lockAnyway">Continuer dans Safari quand même</button></div>`;
  return `<div class="lock"><div class="logo">${I.flame}</div><div><h1>Ton coach est prêt.</h1><p class="mut" style="margin-top:8px">Ton programme est chiffré : sans ton code, personne ne peut le lire, même sur Internet. Entre-le une seule fois sur ce téléphone.</p></div>
  <div class="say"><input id="codeIn" placeholder="Ton code en 5 mots" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="Code"><button class="send" data-act="unlock" aria-label="Déverrouiller">${busy ? '<span class="spin"></span>' : I.send}</button></div>
  <button class="link" data-act="demo">Voir la démo sans code</button></div>`;
}

/* ================= Feuilles ================= */
function sheet(html) { document.getElementById("sheetBody").innerHTML = html; const sh = document.getElementById("sheet"); sh.setAttribute("aria-label", sh.querySelector("h3")?.textContent || "Fenêtre"); sh.classList.add("show"); document.getElementById("sheetBg").classList.add("show"); }
function closeSheet() { document.getElementById("sheet").classList.remove("show"); document.getElementById("sheetBg").classList.remove("show"); pad0 = null; }
const field = (id, label, v = "", mode = "decimal", ph = "") => `<div class="field"><span>${label}</span><input id="${id}" aria-label="${esc(String(label).replace(/<[^>]+>/g, ""))}" inputmode="${mode}" value="${esc(v ?? "")}" placeholder="${esc(ph)}"></div>`;
const val = id => document.getElementById(id)?.value ?? "";
const num = id => parseFloat(String(val(id)).replace(",", "."));
function mealSheet(m, isNew) {
  sheet(`<h3>${isNew ? "Ajouter un aliment" : "Modifier"}</h3>${past() ? `<div class="lbl" style="margin:-6px 2px 12px">${longDate(cur())}</div>` : ""}<div class="list">
  <div class="field"><span>Nom</span><input id="eName" class="wide" value="${esc(m.name || "")}" placeholder="Ex. Poke bowl"></div>
  ${field("eKcal", "Calories", m.kcal || "", "numeric", "0")}${field("eProt", "Protéines (g)", m.prot || "", "decimal", "0")}${field("eCarbs", "Glucides (g)", m.carbs || "", "decimal", "0")}${field("eFat", "Lipides (g)", m.fat || "", "decimal", "0")}
  <div class="field"><span>Heure</span><input id="eTime" type="time" value="${esc(m.time || (past() ? pastTime() : nowHM()))}"></div>
  <label class="field"><span>C'était un écart</span><input id="eEcart" type="checkbox" ${m.ecart ? "checked" : ""}></label></div>
  <button class="cta sm" data-act="saveMeal" data-id="${m.id || ""}" data-k="${cur()}">Enregistrer</button>${isNew ? "" : `<div style="height:8px"></div><button class="cta soft sm" style="color:#FF6B6B" data-act="delMeal" data-id="${m.id}" data-k="${cur()}">Supprimer</button>`}`);
}
function padSheet() {
  const p = pad0; if (!p) return;
  const isDec = p.f !== "reps";
  const unit = p.f === "kg" || p.f === "weight" ? "kg" : p.f === "waist" ? "cm" : p.unit === "sec" ? "s" : "reps";
  const quick = p.f === "kg" ? [-5, -2.5, 2.5, 5] : p.f === "reps" ? (p.unit === "sec" ? [20, 30, 40, 45, 60] : [6, 8, 10, 12, 15]) : [];
  const dated = p.f === "weight" || p.f === "waist", had = dated && (p.f === "weight" ? S.weights : S.waist).some(w => w.d === p.d);
  sheet(`<h3>${esc(p.title)}</h3>${dated ? `<div class="field" style="margin:-4px 0 8px"><span>Jour</span><input id="padDate" type="date" value="${p.d}" max="${today()}"></div>` : ""}
  <div class="padv"><button class="stepb" data-act="padStep" data-d="-1" aria-label="Moins">${I.minus}</button><div class="bignum" id="padV">${esc(p.v || "0")}<small>${unit}</small></div><button class="stepb" data-act="padStep" data-d="1" aria-label="Plus">${I.plus}</button></div>
  ${quick.length ? `<div class="quick" style="margin:0 0 4px;padding:0;justify-content:center;flex-wrap:wrap">${quick.map(q => `<button class="pill" data-act="padQuick" data-q="${q}">${p.f === "kg" && q > 0 ? "+" : ""}${String(q).replace(".", ",")}</button>`).join("")}</div>` : ""}
  <div class="keys">${["1", "2", "3", "4", "5", "6", "7", "8", "9", isDec ? "," : "", "0", "del"].map(x => x === "" ? "<span></span>" : `<button class="key" data-act="padKey" data-k="${x}" aria-label="${x === "del" ? "Effacer" : x}">${x === "del" ? I.del : x}</button>`).join("")}</div>
  <div style="height:12px"></div><button class="cta acc" data-act="padOk">${p.ok || "OK"}</button>${had ? `<div style="height:8px"></div><button class="cta soft sm" style="color:#FF6B6B" data-act="padDel">Supprimer la mesure du ${shortDate(p.d)}</button>` : ""}`);
}
function openPad(o) { pad0 = { fresh: true, ...o, v: String(o.v ?? "").replace(".", ",") }; padSheet(); }
const padNum = () => parseFloat(String(pad0.v).replace(",", ".")) || 0;
const padShow = () => { const el = document.getElementById("padV"); if (el) el.firstChild.textContent = pad0.v || "0"; };
function aiCard() {
  const c = aiCost(), eur = v => v.toLocaleString("fr-FR", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  if (apiKey()) return `<div class="card tight"><div class="lbl">Coach IA</div><div class="b" style="margin-top:2px">${AI_NAME} · effort moyen</div>
    <div class="sm" style="margin-top:4px">Actif avec ta clé API : repas, coach, séances, bilans, photos. Ce mois : <b>${eur(c.usd)}</b> estimés · ${plural(c.n, "demande")}. La clé reste sur ce téléphone, hors sauvegarde.</div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="cta soft sm" data-act="testKey">${busy ? '<span class="spin"></span>' : "Tester"}</button><button class="cta soft sm" data-act="delKey">Retirer la clé</button></div></div>`;
  return `<div class="card tight"><div class="lbl">Coach IA</div><div class="b" style="margin-top:2px">Brancher ${AI_NAME}</div>
    <div class="sm" style="margin-top:4px">Colle ta clé API Anthropic (elle commence par sk-ant-). L'app l'utilise en effort moyen pour tes repas, le coach, tes séances, tes bilans et tes photos. Payé sur ton compte API, environ 1 à 3 centimes par demande. Mets un plafond de dépense dans la console Anthropic.</div>
    <div class="say" style="margin-top:10px"><input id="keyIn" type="password" placeholder="sk-ant-…" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="Clé API"><button class="send" data-act="saveKey" aria-label="Activer">${busy ? '<span class="spin"></span>' : I.send}</button></div>
    <div class="xs mut" style="margin-top:8px">Sans clé : tout marche quand même, analyse hors ligne sur le téléphone.</div></div>`;
}
function settingsSheet() {
  if (S.photos.length) prepPhotos();
  sheet(`<h3>Réglages</h3>
  <div class="card tight"><div class="lbl">Programme</div><div class="b" style="margin-top:2px">${esc(PLAN.title || PLAN.program.name)}</div><div class="sm mut">${planSrc === "demo" ? "Démo. Déverrouille ton programme avec ton code." : planSrc === "file" ? "Servi en privé dans Claude." : "Déchiffré et gardé sur ce téléphone."}</div></div>
  <div class="card tight"><div class="lbl">Tes données</div><div class="sm" style="margin-top:4px">${Host.kind === "claude" ? (Host.ready ? "Sauvegardées en privé sur ton compte Claude et synchronisées entre tes appareils. Toi seul peux les lire." : "Gardées sur cet appareil. Synchronisation Claude en attente.") : `Gardées uniquement sur ce téléphone. Rien n'est envoyé sur GitHub ni ailleurs. ${S.ui.lastBackup ? `Dernière sauvegarde : ${S.ui.lastBackup === today() ? "aujourd'hui" : `il y a ${plural(diffDays(S.ui.lastBackup, today()), "jour")}`}.` : "<b>Jamais sauvegardées.</b>"} Les photos restent hors du fichier : « Mes photos » les met dans l'app Photos.${(() => { const n = [KEY, CHATK, MEMK].reduce((a, k) => a + (LS.get(k) || "").length, 0); return n > 1e6 ? ` Place occupée : ${fmt(round2(n / 1e6))} Mo sur 5 environ.` : ""; })()}`}</div></div>
  ${notifCard()}
  ${Host.kind === "claude" ? `<div class="card tight"><div class="lbl">Coach IA</div><div class="sm" style="margin-top:4px">${Host.sample ? "Actif : Claude analyse tes repas et répond avec ton abonnement. Aucune clé, aucun coût en plus." : "En attente de ton accord : il sera demandé à la première analyse."}</div></div>` : aiCard() + garSetCard()}
  ${hasEnc ? `<button class="cta ${planSrc === "demo" ? "acc" : "soft"} sm" data-act="relock">${I.lock} ${planSrc === "demo" ? "Entrer mon code" : "Recharger mon programme"}</button><div style="height:8px"></div>` : ""}
  ${Host.kind !== "claude" ? `<div class="row" style="gap:8px"><button class="cta soft sm" data-act="export">Sauvegarder</button><button class="cta soft sm" data-act="import">Restaurer</button>${S.photos.length ? `<button class="cta soft sm" data-act="photoExport">Mes photos</button>` : ""}</div><input type="file" id="imp" accept="application/json,.json" class="hidden"><div style="height:8px"></div>` : ""}
  <button class="cta soft sm" data-act="closeSheet">Fermer</button>`);
  notifFill();
}

/* ================= IA par clé API : Claude Opus 5.5, effort moyen ================= */
// Hors de Claude, l'app parle directement à l'API Anthropic avec la clé de l'utilisateur, gardée sur ce téléphone seulement.
const AI_MODEL = "claude-opus-5-5", AI_NAME = "Claude Opus 5.5", KEYK = "coach.apikey", COSTK = "coach.aicost", SPEND_CAP = 20; // limite mensuelle réglée dans la console Anthropic
let SDK = null;
const apiKey = () => { try { return localStorage.getItem(KEYK) || ""; } catch (e) { return ""; } };
const priceOf = (u, model) => { const r = /opus-5-5/.test(model || AI_MODEL) ? [4, 20] : [5, 25]; // $ le million de jetons, entrée / sortie (réflexion comprise)
  return ((u.input_tokens || 0) * r[0] + (u.cache_creation_input_tokens || 0) * r[0] * 1.25 + (u.cache_read_input_tokens || 0) * r[0] * .05 + (u.output_tokens || 0) * r[1]) / 1e6; };
function aiCost(u, model) {
  const m = today().slice(0, 7); let c = {}; try { c = JSON.parse(localStorage.getItem(COSTK) || "{}"); } catch (e) {}
  if (c.m !== m) c = { m, usd: 0, n: 0 };
  if (u) { // après un repli, usage.iterations détaille chaque tentative : chacune au tarif de son modèle
    const its = Array.isArray(u.iterations) && u.iterations.length ? u.iterations : null;
    c.usd += its ? sum(its, it => priceOf(it, it.model || (it.type === "fallback_message" ? model : AI_MODEL))) : priceOf(u, model); c.n++;
    try { localStorage.setItem(COSTK, JSON.stringify(c)); } catch (e) {}
  }
  return c;
}
// Garde-fou : un flux qui ne donne plus signe de vie (téléphone verrouillé, réseau à moitié coupé) est coupé au lieu de
// tourner sans fin. Chaque octet reçu (pings d'Anthropic compris) le relance.
const WD = { last: 0, limit: 90000, stops: new Set() };
const wdBeat = () => { WD.last = Date.now(); WD.limit = 90000; };
function wdWatch(st) { wdBeat(); const ab = () => { st.cut = true; try { st.abort(); } catch (e) {} };
  const iv = setInterval(() => { if (Date.now() - WD.last > WD.limit) ab(); }, 2000); WD.stops.add(ab); return () => { clearInterval(iv); WD.stops.delete(ab); }; }
const beatFetch = async (url, init) => { const r = await fetch(url, init); wdBeat();
  if (!r.body || typeof TransformStream === "undefined") return r;
  return new Response(r.body.pipeThrough(new TransformStream({ transform(ch, c) { wdBeat(); c.enqueue(ch); } })), { status: r.status, statusText: r.statusText, headers: r.headers }); };
async function apiClient(key = apiKey()) {
  if (!key) throw Object.assign(new Error("no key"), { code: "no_key" });
  try { SDK ||= (await import("./vendor/anthropic.js")).default; } catch (e) { throw Object.assign(new Error("sdk"), { code: "offline" }); }
  return new SDK({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 60000, fetch: beatFetch });
}
const apiReq = (content, { format, max = 6000 } = {}) => ({
  model: AI_MODEL, max_tokens: max, thinking: { type: "adaptive" }, output_config: { effort: "medium", ...(format ? { format } : {}) },
  betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", // si Opus 5.5 décline, Anthropic relance sur le modèle de secours recommandé
  messages: [{ role: "user", content }],
});
function apiErr(e, st) {
  if (st?.cut) return Object.assign(new Error("cut"), { code: "cut" });
  if (e?.code && !e?.status) return e;
  const is = n => SDK?.[n] && e instanceof SDK[n];
  const msg = e?.error?.error?.message || e?.message || "api", ec = e?.error?.error?.details?.error_code;
  // Crédits épuisés (400) ; limite de dépense fixée par l'utilisateur (400) ; plafond du palier atteint (429 sans retry-after).
  const code = /credit balance is too low/i.test(msg) ? "no_credit" : ec === "enforced_spend_limit_reached" || /reached your (specified )?(workspace )?API usage limits/i.test(msg) ? "spend_limit"
    : is("AuthenticationError") || is("PermissionDeniedError") ? "bad_key" : is("RateLimitError") ? "rate_limited" : is("APIConnectionError") ? "offline" : is("BadRequestError") ? "bad_request" : "api";
  return Object.assign(new Error(msg), { code, status: e?.status });
}
function apiText(msg) {
  if (msg.stop_reason === "refusal") throw Object.assign(new Error("refusal"), { code: "refusal" });
  const text = textOf(msg.content);
  if (!text || msg.stop_reason === "max_tokens") throw Object.assign(new Error("empty"), { code: msg.stop_reason === "max_tokens" ? "too_long" : "empty" });
  return text;
}
async function apiStream(content, onText, opts) {
  let text = "", st = null, done = () => {};
  try {
    const c = await apiClient();
    st = c.beta.messages.stream(apiReq(content, opts)); done = wdWatch(st);
    for await (const ev of st) if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { text += ev.delta.text; onText?.(text); }
    const msg = await st.finalMessage(); aiCost(msg.usage, msg.model);
    return { text: apiText(msg), model: msg.model };
  } catch (e) { throw apiErr(e, st); } finally { done(); }
}
const apiSample = Object.assign(prompt => apiStream(prompt), {
  json: async (prompt, schema) => { const r = await apiStream(prompt, null, schema ? { format: { type: "json_schema", schema } } : {}); try { return JSON.parse(r.text); } catch (e) { throw Object.assign(new Error("json"), { code: "empty" }); } },
  stream: (content, onText, opts) => apiStream(content, onText, opts),
  api: true,
});
function aiBoot() { if (!window.claude && apiKey()) Host.sample = apiSample; }
function aiWhy(e) {
  return { bad_key: "Clé refusée par Anthropic. Vérifie-la ou crées-en une nouvelle.", rate_limited: "Trop de demandes d'un coup. Réessaie dans une minute.", offline: "Pas de réseau. Réessaie une fois connecté.",
    refusal: "Claude a refusé cette demande.", too_long: "Réponse trop longue, coupée. Reformule plus court.", no_key: "Aucune clé API sur ce téléphone.",
    cut: "Connexion coupée pendant sa réponse (téléphone verrouillé ou réseau). Renvoie ton message.", empty: "Réponse vide de Claude. Renvoie ton message.",
    no_credit: "Plus de crédit sur ton compte Anthropic. Recharge sur platform.claude.com, menu Billing.",
    spend_limit: "Limite de dépense du mois atteinte. L'IA reprend le 1er du mois, ou monte la limite dans la console Anthropic.",
    bad_request: "Anthropic refuse la demande : " + String(e?.message || "").slice(0, 140), not_granted: "Pas d'accord pour Claude." }[e?.code] || "Claude n'a pas répondu. Réessaie.";
}
// Sorties de l'IA par zone : survivent aux rafraîchissements de l'écran, s'affichent en direct pendant la réponse.
const AIOUT = {};
const aiShow = id => { const o = AIOUT[id]; return !o ? "" : o.err ? note("warn", esc(o.err)) : o.text ? note("ai", `<div style="white-space:pre-wrap">${esc(o.text)}</div>${o.live ? "" : `<div class="xs mut" style="margin-top:6px">${esc(o.by || "Claude")}</div>`}`) : note("ai", `<span class="spin"></span> ${esc(o.wait || "Le coach réfléchit…")}`); };
const aiPaint = id => { const el = document.getElementById(id); if (el) el.innerHTML = aiShow(id); };
async function aiInto(id, content, wait, opts) {
  if (!Host.sample || (AIOUT[id]?.live && !AIOUT[id].prep)) return; AIOUT[id] = { wait, live: true }; aiPaint(id); // double appui : une seule requête payée
  try {
    const r = Host.sample.stream ? await Host.sample.stream(content, t => { AIOUT[id] = { text: t, live: true }; aiPaint(id); }, opts) : await Host.sample(content);
    AIOUT[id] = { text: r.text, by: Host.sample.api ? `${AI_NAME} · effort moyen` + (r.model && r.model !== AI_MODEL ? ` (relayé par ${r.model})` : "") : "Claude" };
  } catch (e) { AIOUT[id] = { err: aiWhy(e) }; }
  aiPaint(id);
}

/* ---------- Installation sur l'écran d'accueil ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
let hideInstall = false, lockOk = false;
function installCard(lock = false) {
  if (window.claude || installed() || !isIOS || (hideInstall && !lock)) return "";
  const step = (n, t) => `<div class="row" style="gap:12px;align-items:flex-start;margin-top:12px"><span class="istep">${n}</span><div class="sm">${t}</div></div>`;
  return `<div class="card install"><div class="lbl">Installe Coach sur ton iPhone</div><div class="b" style="margin-top:4px">4 gestes, une seule fois. Ensuite tu l'ouvres depuis son icône, comme une vraie app.</div>
    ${step(1, "<b>Ouvre cette page dans Safari.</b> Si tu la lis dans Claude, Gmail ou une autre app : touche ⋯ ou la boussole, puis « Ouvrir dans Safari ». Ou copie le lien ci-dessous et colle-le dans Safari.")}
    ${step(2, "Dans Safari, touche <b>⋯</b> en bas à droite, puis <b>Partager</b> (ou directement le bouton Partager, le carré avec une flèche).")}
    ${step(3, "Touche <b>Sur l'écran d'accueil</b>. Fais défiler la liste vers le bas si tu ne le vois pas.")}
    ${step(4, "Laisse <b>Ouvrir comme app web</b> activé, touche <b>Ajouter</b>. L'icône Coach apparaît : ouvre-la.")}
    <div class="sm mut" style="margin-top:12px">${lock ? "Entre ton code dans l'app installée, pas ici : Safari et l'app ne partagent pas leurs données." : "L'app installée repart de zéro : Safari et l'app ne partagent pas leurs données. Fais-le avant de noter quoi que ce soit."}</div>
    <div class="row" style="gap:8px;margin-top:12px"><button class="cta acc sm" data-act="copyLink">${I.check} Copier le lien</button>${lock ? "" : `<button class="cta soft sm" data-act="laterInstall">Plus tard</button>`}</div></div>`;
}

/* ================= IA (dans Claude, avec l'abonnement) ================= */
function planContext(k) {
  const dp = dayPlan(k), d = peek(k), m = macros(d.meals), s = sessionFor(k), p = k !== today();
  return `Phase : ${dp.phase.name} (${dp.phase.desc})
Objectifs du jour : ${dp.kcal} kcal, ${dp.p} g protéines, ${dp.c} g glucides, ${dp.f} g lipides.
Repas prévus : ${dp.meals.map(x => `${x.time} ${x.slot}${x.post ? " (obligatoire)" : ""} : ${x.items} (${x.kcal} kcal, ${x.p} g P)${d.meals.some(y => y.planId === x.id) ? " [mangé]" : ""}`).join(" | ")}
Règles : ${PLAN.nutrition.rules.map(r => r.t).join(" ; ")}
${p ? `Saisie après coup pour le ${longDate(k).toLowerCase()} (jour passé). Déjà noté ce jour-là :` : `Mangé aujourd'hui (il est ${nowHM()}) :`} ${d.meals.map(x => `${x.time} ${x.name} ${int(x.kcal)} kcal ${fmt(x.prot)} g P${x.ecart ? " (écart)" : ""}`).join(" ; ") || "rien"}
Total : ${int(m.kcal)} kcal, ${int(m.protein)} g P, ${int(m.carbs)} g G, ${int(m.fat)} g L.
Séance : ${s.done ? "faite (" + s.pd.name + ")" : s.rest ? "jour de repos" : "prévue : " + (s.pd?.name || "")}.`;
}
const MEAL_SCHEMA = { type: "object", additionalProperties: false, required: ["items", "time", "advice"], properties: {
  items: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "kcal", "protein", "carbs", "fat", "ecart"],
    properties: { name: { type: "string" }, kcal: { type: "number" }, protein: { type: "number" }, carbs: { type: "number" }, fat: { type: "number" }, ecart: { type: "boolean" } } } },
  time: { type: "string" }, advice: { type: "string" } } };
async function aiMeal(text, k = today()) {
  const prompt = `Tu es le coach nutrition de l'utilisateur. Réponds en français, tutoiement, ton direct.
Transforme ce qu'il dit avoir mangé en aliments avec quantités réalistes et valeurs estimées. Viande, riz et patate douce : poids crus sauf mention « cuit ». Un élément par aliment. Quantité absente : portion standard, indiquée dans le nom (ex. « Riz cuit · 200 g »).
ecart = true si l'aliment sort du plan (sucré, alcool, fast-food, boisson énergisante).
time = heure dite au format HH:MM, sinon "".
advice = ${k !== today() ? "1 phrase : le bilan de ce jour passé par rapport au plan, une fois ce repas ajouté. Il ne peut plus rien manger ce jour-là." : "1 à 2 phrases concrètes : ce qu'il doit encore manger ou éviter aujourd'hui pour coller au plan."} Pas de conseil médical.
Réponds UNIQUEMENT avec ce JSON : {"items":[{"name":"","kcal":0,"protein":0,"carbs":0,"fat":0,"ecart":false}],"time":"","advice":""}
Contexte :
${planContext(k)}
Message : """${text.slice(0, 600)}"""`;
  const r = await Host.sample.json(prompt, MEAL_SCHEMA);
  if (!r || !Array.isArray(r.items)) throw new Error("format");
  return r;
}
async function submitMeal(textArg, localOnly = false) {
  const el = document.getElementById("mealText"), text = (textArg ?? el?.value ?? "").trim(), k = cur(); if (!text || (busy && !localOnly)) return;
  let res = null, why = "";
  if (Host.sample && !localOnly) {
    busy = true; render(); restore("mealText", text);
    try { const r = await aiMeal(text, k); res = { items: r.items.filter(i => i && i.name).map(i => ({ name: String(i.name).slice(0, 80), kcal: Math.round(+i.kcal || 0), prot: round2(+i.protein || 0), carbs: round2(+i.carbs || 0), fat: round2(+i.fat || 0), ecart: !!i.ecart, food: norm(i.name) })), unknown: [], time: /^\d{1,2}:\d{2}$/.test(r.time || "") ? r.time.padStart(5, "0") : null, advice: String(r.advice || "").slice(0, 400), ai: true }; }
    catch (e) { why = aiWhy(e) + " Analyse sur l'appareil."; if (e?.code === "not_granted") Host.sample = null; }
    busy = false;
  }
  if (!res) res = parseLocal(text);
  if (!res.items.length) { render(); restore("mealText", text); toast(why || "Aliment non reconnu : saisis-le à la main."); if (res.unknown?.length) mealSheet({ name: res.unknown[0] }, true); return; }
  if (!textArg) { const box = document.getElementById("mealText"); if (box) box.value = ""; }
  const time = res.time || (k !== today() ? pastTime(k) : nowHM());
  act(`${plural(res.items.length, "aliment ajouté", "aliments ajoutés")} · ${int(sum(res.items, i => i.kcal))} kcal${k !== today() ? " · " + shortDate(k) : ""}`, () => {
    res.items.forEach(i => day(k).meals.push({ id: uid(), ...i, ecart: i.ecart || res.ecart || false, time, src: res.ai ? "claude" : "local" }));
    if (res.advice) S.ui.advice = { k, t: res.advice };
  });
  if (res.advice) setTimeout(() => sheet(`<h3>Noté</h3>${note("ai", esc(res.advice))}<div style="height:12px"></div><button class="cta sm" data-act="closeSheet">OK</button>`), 250);
  else if (res.unknown?.length) setTimeout(() => toast("Pas reconnu : " + res.unknown.join(", ")), 2700);
  else if (why) setTimeout(() => toast(why), 2700);
}
function coachSheet() {
  sheet(`<h3>Demander au coach</h3><p class="sm mut" style="margin:-6px 2px 12px">Claude connaît ton plan, ta journée et tes 7 derniers jours. ${Host.sample?.api ? `${AI_NAME}, effort moyen, avec ta clé API.` : "Réponse avec ton abonnement."}</p>
  <div class="quick" style="margin:0 0 12px;padding:0;flex-wrap:wrap">${["Que manger ce soir ?", "Je suis fatigué, j'adapte quoi ?", "Bilan de ma semaine", "J'ai faim, quoi prendre ?"].map(q => `<button class="pill" data-act="ask" data-q="${q}">${q}</button>`).join("")}</div>
  <div class="say"><textarea id="askText" rows="1" placeholder="Ta question" aria-label="Question"></textarea><button class="send" data-act="ask" aria-label="Envoyer">${I.send}</button></div>
  <div id="askOut" style="margin-top:12px">${aiShow("askOut")}</div>`);
}
async function ask(q, extra = "") {
  if (!q || !Host.sample) return;
  const k = today(), a0 = avg7(k), D = decide();
  const recent = Object.keys(S.days).sort().slice(-7).map(x => { const d = S.days[x], m = macros(d.meals); return `${x} : ${int(m.kcal)} kcal, ${int(m.protein)} g P${d.workout ? ", séance " + d.workout.name : ""}`; }).join(" | ");
  await aiInto("askOut", `Tu es le coach sport et nutrition de l'utilisateur. Français, tutoiement, direct, concret, ${extra ? 180 : 120} mots maximum, pas de titre. Tu t'appuies sur son plan ci-dessous et tu ne contredis pas ses règles. Pas de conseil médical : en cas de symptôme, renvoie vers un médecin.
${planContext(k)}
Poids moyen 7 j : ${a0 != null ? fmt(a0) + " kg" : "inconnu"}. Décision de la semaine selon son plan : ${D.do} ${D.why}
7 derniers jours : ${recent}${extra ? "\n" + extra : ""}
Question : """${q.slice(0, 500)}"""`);
}

/* ================= Coach : une conversation qui continue, une mémoire, et il remplit l'app ================= */
// La transcription envoyée à l'API est gardée telle quelle, réflexion comprise, et seulement allongée : le cache d'Anthropic
// et la réflexion d'Opus 5.5 restent valides d'un message à l'autre. Nouvelle session chaque jour (4 h) ou au-delà de
// ~30 000 jetons, avec les derniers échanges repris en tête : la discussion reste logique et le coût reste bas.
const CHATK = "coach.chat", MEMK = "coach.mem", FEATK = "coach.feat";
const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
let CH = (() => { const c = jget(CHATK, null); return c && Array.isArray(c.view) ? c : { v: 1, seg: null, view: [] }; })();
let MEM = jget(MEMK, []); if (!Array.isArray(MEM)) MEM = [];
let FEAT = { cache: true, bind: true, eager: true, ...jget(FEATK, {}) };
if (FEAT.at && Date.now() - FEAT.at > 7 * 864e5) FEAT = { cache: true, bind: true, eager: true }; // une option refusée par l'API est retentée au bout d'une semaine
let chatBusy = false, chatLive = "", chatStep = "", chatReply = null, chatStick = true;
// App fermée pendant une réponse : avec quelque chose de noté, on le dit ; sans rien, la bulle vide part et son message se renvoie.
CH.view = CH.view.filter((m, i, V) => { if (!m.pending) return true; m.pending = false;
  if (m.acts?.length) { m.text ||= ""; m.err = "Interrompu avant la fin. Ce qui est listé est noté."; return true; }
  const me = V.slice(0, i).reverse().find(x => x.r === "me"); if (me && !me.err) me.err = "Interrompu avant sa réponse."; return false; });
function chatSave() { CH.view = CH.view.slice(-300); if (!jset(CHATK, CH)) { CH.seg = null; jset(CHATK, CH); } }
const memSave = () => jset(MEMK, MEM);
const hashStr = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const KINDS = { marche: "Marche", course: "Course", velo: "Vélo", natation: "Natation", sport: "Sport", autre: "Activité" };
const actTxt = a => [a.time, a.label || KINDS[a.kind] || "Activité", a.min ? a.min + " min" : "", a.km ? fmt(a.km) + " km" : "", a.steps ? int(a.steps) + " pas" : ""].filter(Boolean).join(" · ");
const tsOf = (k, t) => { const [y, m, d] = k.split("-").map(Number), [h, mi] = t.split(":").map(Number); return new Date(y, m - 1, d + (h < DAY_START ? 1 : 0), h, mi).getTime(); };
const hmOfTs = ts => { const d = new Date(ts); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };

/* ---------- Ce que le coach sait : le plan (fixe) et l'état de l'app (à chaque message) ---------- */
function coachSystem() {
  const P = PLAN, k0 = today(), fin = P.program.finishers || {};
  const prog = P.program.days.map(d => `- [${d.id}] ${d.name} : ${d.exercises.map(e => `${e.name}${e.alt ? ` (ou ${e.alt})` : ""} ${schemeOf(exSets(e, k0), e.unit)}${e.unit === "sec" ? "" : " reps"}${e.perHand ? ", kg par main" : ""}`).join(" ; ")}${d.finish?.length ? ` | fin : ${d.finish.join(", ")}` : ""}`).join("\n");
  const food = Object.entries(P.nutrition.days).map(([id, n]) => `- ${n.name} (${id}) : ${n.kcal} kcal, ${n.p} g P, ${n.c} g G, ${n.f} g L\n${n.meals.map(m => `  [${m.id}] ${m.time} ${m.slot}${m.post ? " (repas d'après séance les jours de séance : obligatoire)" : ""} : ${m.items} — ${m.kcal} kcal, ${m.p} g P`).join("\n")}`).join("\n");
  return `Tu es le coach sport et nutrition de ${P.owner || "l'utilisateur"}, dans son app Coach sur iPhone. Vous parlez dans une conversation qui continue : tu te souviens de ce qui a été dit plus haut et tu enchaînes logiquement, sans repartir de zéro.

Comment tu réponds
- Français, tutoiement, direct et concret. Court : 2 à 5 phrases ; une liste seulement si elle aide. Pas de titre.
- Tu t'appuies sur son plan ci-dessous et tu ne contredis pas ses règles. Pas de conseil médical : symptôme inquiétant, médecin.
- Chacun de ses messages commence par un bloc <etat> écrit par l'app, pas par lui : date, heure, ce qui est déjà noté, ce que tu sais de lui. C'est la vérité de l'app, fie-toi à lui plutôt qu'à tes souvenirs. S'il répond à un de tes messages précis, l'app l'indique en tête de son texte.

Remplir l'app à sa place (le plus important)
- Dès qu'il raconte ce qu'il a mangé, bu ou pris (créatine, café), sa séance, sa marche, ses pas, son poids, son tour de taille ou ses habitudes : tu le notes toi-même avec les outils, sans demander la permission. Il dicte souvent à la voix : devine le sens malgré les fautes de transcription.
- La journée de l'app va de 4 h à 4 h : à 1 h du matin, « aujourd'hui » est encore la veille du calendrier. Convertis « ce matin », « hier », « vendredi » en date AAAA-MM-JJ avec <etat>. Jamais de date future pour ce qu'il a fait (repas, séance, pesée) ; plan_day et plan_meal acceptent les jours à venir.
- Heures en HH:MM. Heure inconnue : celle du repas prévu qui correspond, sinon une heure plausible.
- Repas du plan mangé tel quel (« comme prévu », « mon repas de midi ») : log_meals avec plan_meal_id et as_planned: true, sans rien estimer. S'il a changé quelque chose, note les aliments un par un.
- Écart prévu par son plan (burger, tacos…) : cheat: true ; l'app le compte dans sa limite par semaine. Au-delà de la limite, dis-le franchement.
- Autres repas : un élément par aliment, quantité dans le nom (« Avoine · 60 g »). Valeurs réalistes ; viande, riz et patate douce en poids cru sauf s'il dit « cuit ». S'il a mangé un repas du plan, mets son plan_meal_id. ecart = hors plan (sucré, alcool, fast-food, boisson énergisante).
- Séance de muscu : log_workout avec les noms d'exercices du programme et seulement les séries faites. Charge inconnue : reprends celle de sa dernière séance (get_exercise) et dis-le.
- Marche, pas, cardio hors séance : log_activity${garOn() ? ", seulement si sa montre ne l'a pas déjà enregistré" : ""}. Le tapis de fin de séance : finishers de log_workout.
- Pas de doublon : regarde « Déjà noté » dans <etat> (un repas du plan marqué « noté » l'est déjà), ou get_day pour un autre jour. Pour corriger : update_meal, delete_entry, ou log_workout qui remplace les exercices du même nom.
- S'il manque une info qui change beaucoup le résultat (quantité d'un plat calorique, charge d'un exercice), note ce qui est sûr puis pose UNE question courte. Quand il répond, complète sans renoter le reste.
- Après avoir noté : une ligne qui résume, puis ton conseil ou ta question. L'app affiche aussi la liste exacte de ce que tu as noté, avec un bouton pour annuler.

Adapter son plan à sa vie (aussi important que la saisie)
- Son programme est fixe et il vise 100 % : tu l'aides à le suivre malgré la vraie vie, et tu réajustes dès qu'il te dit quelque chose ou que ses données le montrent. L'agenda de <etat> est celui de l'app (séances décalées, repos, rattrapages) : fie-toi à lui, jamais au seul jour de la semaine. Un jour sans séance, il n'y a pas de repas d'après séance : ne parle jamais de « repas après la salle » ces jours-là.
- Il ne peut pas s'entraîner un jour (malade, blessé, pas dispo, salle fermée, déplacement) : plan_day rest avec la raison. La séance n'est pas perdue : l'app la passe au prochain jour d'entraînement et décale la suite (règle de son plan). Dis-lui ce qui bouge.
- Il veut rattraper un jour de repos, ou s'entraîne finalement : plan_day train. Jamais deux séances le même jour. Un rattrapage reste facultatif : ne le pousse pas s'il est fatigué.
- Il s'entraîne à une autre heure : plan_day train avec time ; l'app recale ses repas (celui d'après séance suit la séance, un repas prévu pendant la séance passe juste après).
- Récup faible (nuit courte, VFC basse, Body Battery bas, grosses courbatures, stress) : séance prudente ou allégée (plan_day mode) plutôt que pas de séance. Fatigue qui dure plusieurs séances et charges qui baissent : propose la semaine allégée de son plan (plan_rule deload_week).
- Repas sauté, décalé ou pris ailleurs : plan_meal. L'app recalcule les portions des repas qui restent pour finir la journée sur son objectif : seuls féculents et gras bougent, jamais les protéines ni les légumes. Donne-lui les quantités que l'outil renvoie. Il a mangé hors plan : note-le avec log_meals, la suite s'ajuste toute seule.
- Ses horaires habituels (séance, coucher) : set_routine. Douleur, gêne, matériel indisponible : set_constraint avec les exercices à éviter ; l'app met l'alternative du programme à la place. Douleur aiguë, qui dure ou qui empire : il arrête le mouvement et voit un kiné ou un médecin.
- Changement d'un seul jour (repos, heure, intensité, repas) : fais-le dès qu'il te le dit. Changement de plusieurs jours (plan_rule, contrainte de plus de 2 semaines) : propose-le, applique seulement après son oui.
- Après chaque changement, une phrase sur ce qui change concrètement (quel jour passe la séance, nouvelles quantités, heure). Rien que l'app ne sait pas faire : pas de séance en plus, pas d'exercice inventé, pas de nouveau programme.

Juger sa progression
- « Où il en est » dans <etat> vient des calculs de l'app (les mêmes que l'onglet Suivi) : moyenne de poids, rythme, maintenance mesurée, objectifs datés de son plan. Appuie-toi dessus, chiffres à l'appui. Une pesée isolée ne veut rien dire.
- Les calories ne bougent que par plan_rule : la décision de la semaine (règle de son plan, moyennes de semaines complètes) ou la semaine de récupération de son plan (fatigue ou faim qui durent). Décision AJUSTER : propose-la et applique-la s'il dit oui. ATTENDRE ou NE RIEN CHANGER : n'invente pas d'ajustement. Jamais de protéines en moins, jamais un repas supprimé pour compenser un écart.

${garOn() ? `Sa montre Garmin
- L'app lit sa montre toute seule : pas, sommeil, VFC, FC au repos, Body Battery, stress, dépense, activités enregistrées, pesées de sa balance Garmin. Tu les vois dans les lignes « Montre » de <etat> et de get_day. C'est déjà dans l'app : ne les renote jamais avec log_activity ou log_body.
- Sers-t'en pour juger sa récup et ajuster sa journée : sommeil court, VFC basse ou FC au repos au-dessus de sa normale = séance prudente (plan_day mode prudent, avec la raison), coucher plus tôt. L'app passe déjà la séance en prudente quand sa montre montre une récup faible : si lui se sent bien, plan_day mode normal.
- La dépense en calories de la montre est indicative : la maintenance mesurée par l'app (poids et repas) fait foi. Ne propose jamais de manger plus parce que la montre affiche une grosse dépense.
- « synchronisée jusqu'à HH:MM » dit jusqu'à quand la montre a envoyé ses données. Si c'est vieux et que ça compte pour ta réponse, dis-lui d'ouvrir l'app Garmin Connect.

` : ""}Mémoire
- remember : un fait durable sur lui qui servira plus tard (préférences, contraintes, horaires habituels, matériel, douleur signalée, objectif perso). Pas ce que l'app enregistre déjà (repas, séances, pesées). forget : s'il dit que ce n'est plus vrai.

Son plan
Phases : ${P.phases.map(p => `${p.name} du ${p.from} au ${p.to} (journée ${p.day})`).join(" ; ")}.
Programme, séances en rotation, identifiant entre crochets :
${prog}
Fins de séance : ${Object.entries(fin).map(([id, f]) => `${id} = ${f.label}`).join(" ; ") || "aucune"}.
Règles d'entraînement : ${P.program.rules.map(r => r.t + " : " + r.d).join(" ")}
Nutrition par type de journée, repas avec identifiant :
${food}
Règles nutrition : ${P.nutrition.rules.map(r => r.t).join(" ; ")}.
${P.nutrition.cheat ? `Écart prévu : ${P.nutrition.cheat.label}, ${P.nutrition.cheat.perWeek} par semaine maximum, à la place du dîner.` : ""}
Habitudes, identifiant = nom : ${P.habits.map(h => `${h.id} = ${h.label}${h.auto ? " (se coche avec log_body)" : ""}`).join(" ; ")}.`;
}
// Les repas du plan ce jour-là, tels que l'app les montre : heure (décalée ou non), après séance, portions du jour, et ce qui en est fait.
function mealsTxt(k) {
  const t = today(), dp = dayPlan(k), st = mealSt(k), now = k === t ? nowMin() : k < t ? 1e5 : -1, list = k === t ? liveMeals(k).meals : dp.meals;
  return list.map(m => { const f = [];
    if (m.post && dp.trains) f.push("après séance");
    if (m.byGym) f.push(`décalé après la séance (prévu ${m.moved})`); else if (m.byYou) f.push(`déplacé (prévu ${m.moved})`);
    if (m.adj) f.push("ajusté par la règle de son plan");
    if (m.live) f.push(`portions du jour : ${m.live.map(chgTxt).join(", ")}`);
    const s = st.by.has(m.id) ? "noté" : st.claimed.has(m.id) ? `remplacé par « ${st.claimed.get(m.id).name} »` : st.skip.has(m.id) ? "sauté" : tOrd(m.time) + 90 < now ? (k === t ? "pas coché, compté comme mangé" : "pas noté") : "à venir";
    return `[${m.id}] ${m.time} ${m.slot} ${int(m.kcal)} kcal${f.length ? ", " + f.join(", ") : ""} : ${s}`; }).join(" ; ");
}
function dayLine(k, full) {
  const d = peek(k), dp = dayPlan(k), m = macros(d.meals), w = S.weights.find(x => x.d === k), wa = S.waist.find(x => x.d === k);
  const L = [`Agenda : ${agTxt(k)}.`, `Objectifs : ${int(dp.kcal)} kcal, ${int(dp.p)} g P (${dp.name}${refeedOn(k) ? ", semaine de récupération" : ""}, ${dp.trains ? "jour de séance" : "jour sans séance"}).`, `Repas du plan : ${mealsTxt(k)}.`,
    `Déjà noté, repas : ${d.meals.length ? d.meals.slice().sort((a, b) => tOrd(a.time) - tOrd(b.time)).map(x => `[${x.id}] ${x.time} ${x.name} ${int(x.kcal)} kcal ${fmt(x.prot)} g P${x.ecart ? " écart" : ""}`).join(" ; ") : "rien"}. Total ${int(m.kcal)} kcal, ${int(m.protein)} g P, ${int(m.carbs)} g G, ${int(m.fat)} g L.`];
  if (d.workout) { const by = {}; for (const s of d.sets) (by[s.ex] ||= []).push(`${s.reps}×${fmt(s.kg)}`);
    L.push(`Séance : ${d.workout.name}${d.workout.start && d.workout.end ? ` de ${hmOfTs(d.workout.start)} à ${hmOfTs(d.workout.end)}` : ""} — ${full ? Object.entries(by).map(([n, a]) => `${n} ${a.join(", ")}`).join(" ; ") : `${d.sets.length} séries`}${Object.keys(d.workout.fin || {}).filter(f => d.workout.fin[f]).length ? `, fin : ${Object.keys(d.workout.fin).filter(f => d.workout.fin[f]).join(", ")}` : ""}.`); }
  else L.push(S.active?.k === k ? "Séance : en cours de saisie dans l'app." : "Séance : aucune notée.");
  if (d.acts?.length) L.push(`Activités : ${d.acts.map(a => `[${a.id}] ${actTxt(a)}`).join(" ; ")}.`);
  const gl = garLine(k); if (gl) L.push(gl);
  L.push(`Habitudes : ${habitsFor(k).map(h => `${h.id} ${habitDone(h, k) ? "oui" : "non"}`).join(", ")}.${w ? ` Poids ${fmt(w.kg)} kg.` : ""}${wa ? ` Taille ${fmt(wa.cm)} cm.` : ""}`);
  return L.join("\n");
}
// Ce que l'app sait de sa progression, en clair pour le coach : mêmes calculs que l'onglet Suivi.
function coachProgress() {
  const t = today(), D = decide(), ad = adaptive(), ph = phaseNear(t), a0 = avg7(t), L = [], strip = h => String(h).replace(/<[^>]+>/g, "").replace(/&(#39|quot|lt|gt|amp);/g, (_, e) => ({ "#39": "'", quot: '"', lt: "<", gt: ">", amp: "&" })[e]);
  const wk = Math.floor(diffDays(ph.from, t) / 7) + 1, nW = Math.ceil((diffDays(ph.from, ph.to) + 1) / 7);
  L.push(`Phase ${ph.name}, semaine ${Math.max(1, Math.min(wk, nW))}/${nW}.${deloadOn(t) ? ` Semaine allégée de son plan jusqu'au ${rangeAt(S.deload, S.deloads, t).to} (une série de moins partout).` : ""}${refeedOn(t) ? ` Semaine de récupération de son plan jusqu'au ${rangeAt(S.refeed, S.refeeds, t).to} (${int(dayPlan(t).kcal)} kcal/jour).` : ""}`);
  L.push(a0 != null ? `Poids moyen sur les 7 derniers jours : ${fmt(a0, 2)} kg.` : "Poids moyen : pas assez de pesées ces 7 derniers jours (3 minimum).");
  const W = D.W.slice(-3).filter(w => w.n); if (W.length) L.push(`Semaines complètes comparées (lundi → dimanche) : ${W.map(w => `${w.mon} ${w.v != null ? fmt(w.v, 2) + " kg" : "pas assez de pesées"} (${plural(w.n, "pesée")})`).join(" ; ")}.`);
  if (ad.band) L.push(`Rythme visé par son plan : ${ad.band.metric === "loss" ? "perte" : "prise"} de ${fmt(ad.band.lo, 1)} à ${fmt(ad.band.hi, 1)} kg par semaine.`);
  L.push(ad.ok ? `Mesuré sur 3 semaines : maintenance ≈ ${int(ad.tdee)} kcal ; il mange ${int(ad.intake)} kcal/j en moyenne pour ${int(ad.plan)} prévues ; ${ad.perWeek <= 0 ? "−" : "+"}${fmt(Math.abs(ad.perWeek), 2)} kg/sem.` : `Maintenance pas encore mesurable : encore ${plural(ad.need, "jour")} de repas notés en entier.`);
  L.push(`Décision de la semaine (calculée par l'app avec les règles de son plan, la même que dans Suivi) : ${D.verdict === "adjust" ? "AJUSTER, pas encore appliqué" : D.verdict === "wait" ? "ATTENDRE" : "NE RIEN CHANGER"}. « ${D.do} » ${D.why}${D.verdict === "adjust" ? " Il peut l'appliquer dans Suivi, ou toi avec plan_rule (weekly_rule) s'il te dit oui." : ""}`);
  const on = leversOn(ph, t); if (on.length) L.push(`Ajustements de calories actifs : ${on.map(a => `« ${a.text} » depuis le ${a.d}`).join(" ; ")}.`);
  for (const g of (PLAN.tracking.goals || []).filter(g => g.date >= t)) L.push(`Objectifs au ${longDate(g.date).toLowerCase()} : ${g.items.map(i => { if (i.ref && i.ref > t) return `${i.label} → à suivre (référence le ${longDate(i.ref).toLowerCase()})`; const st = goalStatus(i); return `${i.label} → ${st.ok ? "atteint" : st.txt || "à suivre"}`; }).join(" ; ")}.`);
  const calls = coachCalls().slice(1).map(c => strip(c.t)); // [0] : la décision de la semaine, déjà au-dessus
  if (calls.length) L.push(`Alertes de l'app : ${calls.join(" ")}`);
  const stal = [...new Set(progDays().flatMap(p => p.exercises.map(e => e.name)))].filter(stalled); if (stal.length) L.push(`Stagnation sur 4 séances : ${stal.join(", ")}.`);
  if (PLAN.nutrition.cheat) L.push(`Écarts cette semaine : ${weekCheats(t)}/${PLAN.nutrition.cheat.perWeek}.`);
  const st = streak(); L.push(`Série : ${plural(st.n, "jour validé", "jours validés")} d'affilée (record ${st.best}). Score du jour : ${dayScore(t).total}/100.`);
  const gp = garProgress(); if (gp) L.push(gp);
  return L.join("\n");
}
function coachState(first, me) {
  const t = today(), y = addDays(t, -1), h = new Date().getHours(), und = CH.undone || [];
  const shown = sel && cur() !== t ? `\nJour affiché dans l'app : ${longDate(cur())} (${cur()}) : il corrige peut-être ce jour-là.` : "";
  if (!first) return `<etat>
Maintenant : ${longDate(t)} (${t}), ${nowHM()}.${h < DAY_START ? ` Il est après minuit : pour l'app c'est encore le ${t}.` : ""}${shown}${und.length ? `\nIl a annulé ou effacé : ${und.join(" ; ")}. Ne le renote pas sans lui demander.` : ""}
Aujourd'hui (${t}) :
${dayLine(t, true)}${shown ? `\nJour affiché (${cur()}) :\n${dayLine(cur(), true)}` : ""}
Agenda des jours qui viennent :
${Array.from({ length: 6 }, (_, i) => agLine(addDays(t, i + 1))).join("\n")}
${routineTxt()}
Ce que tu sais de lui : ${CH.seg?.mh === hashStr(JSON.stringify(MEM)) ? "inchangé (voir plus haut)" : MEM.length ? MEM.map(m => `[${m.id}] ${m.text}`).join(" ; ") : "rien pour l'instant"}.${PLAN.nutrition.cheat ? `\nÉcarts cette semaine : ${weekCheats(t)}/${PLAN.nutrition.cheat.perWeek}.` : ""}
Le reste (hier, jours d'avant, progression) : vu plus haut dans la conversation, ou get_day.
</etat>`;
  const week = Array.from({ length: 6 }, (_, i) => addDays(t, -2 - i)).map(k => { const d = peek(k), m = macros(d.meals), w = S.weights.find(x => x.d === k);
    return `${k} : ${d.meals.length ? `${int(m.kcal)} kcal, ${int(m.protein)} g P` : "repas non notés"}${d.workout ? `, séance ${d.workout.name}` : ""}${d.acts?.length ? `, ${d.acts.map(actTxt).join(" + ")}` : ""}${w ? `, ${fmt(w.kg)} kg` : ""}${garWeekTxt(k)}`; }).join("\n");
  const prev = first ? CH.view.filter(m => m !== me && m.text && !m.pending && m.r).slice(-12) : [];
  return `<etat>
Maintenant : ${longDate(t)} (${t}), ${nowHM()}.${h < DAY_START ? ` Il est après minuit : pour l'app c'est encore le ${t}.` : ""}${shown}
Ce que tu sais de lui : ${MEM.length ? MEM.map(m => `[${m.id}] ${m.text}`).join(" ; ") : "rien pour l'instant"}.${und.length ? `\nIl a annulé ou effacé : ${und.join(" ; ")}. Ne le renote pas sans lui demander.` : ""}
Aujourd'hui (${t}) :
${dayLine(t, true)}
Hier (${y}) :
${dayLine(y, true)}
Jours d'avant :
${week}
Agenda (celui de l'app : séances faites, décalées, repos, rattrapages) :
${Array.from({ length: diffDays(monday(t), t) + 8 }, (_, i) => agLine(addDays(monday(t), i))).join("\n")}
${routineTxt()}
Où il en est :
${coachProgress()}${prev.length ? `
Nouvelle session de conversation : voici vos derniers échanges, pour enchaîner logiquement :
${prev.map(m => `${m.r === "me" ? "Lui" : "Toi"} (${new Date(m.t).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}) : ${String(m.text).replace(/\s+/g, " ").slice(0, 500)}`).join("\n")}` : ""}
</etat>`;
}

/* ---------- Les outils : ce que le coach peut écrire dans l'app ---------- */
function coachTools() {
  const D = { type: "string", description: "Jour de l'app, AAAA-MM-JJ" }, T = { type: "string", description: "Heure HH:MM" }, N = d => ({ type: "number", description: d });
  const tools = [
    { name: "log_meals", description: "Note des aliments ou boissons consommés, un élément par aliment. Plusieurs repas ou plusieurs jours : un seul appel avec tous les éléments.",
      input_schema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { day: D, time: T, name: { type: "string", description: "Aliment et quantité, ex. « Avoine · 60 g »" }, kcal: N("kcal"), protein: N("protéines, g"), carbs: N("glucides, g"), fat: N("lipides, g"), ecart: { type: "boolean" },
        plan_meal_id: { type: "string", description: "Identifiant du repas du plan auquel il correspond (m1…), sinon absent" },
        as_planned: { type: "boolean", description: "true = repas du plan mangé tel quel : l'app reprend ses valeurs exactes (plan_meal_id requis ; name et valeurs inutiles)" },
        cheat: { type: "boolean", description: "true = l'écart prévu par son plan (voir « Écart prévu ») : compté dans sa limite par semaine. Valeurs du plan si tu n'en donnes pas" } }, required: ["day"] } } }, required: ["items"] } },
    { name: "update_meal", description: "Corrige un aliment déjà noté (id donné dans <etat> ou get_day). Ne donne que les champs à changer.",
      input_schema: { type: "object", properties: { day: D, id: { type: "string" }, name: { type: "string" }, time: T, kcal: N("kcal"), protein: N("g"), carbs: N("g"), fat: N("g"), ecart: { type: "boolean" } }, required: ["day", "id"] } },
    { name: "delete_entry", description: "Supprime un aliment ou une activité déjà noté, par son id.",
      input_schema: { type: "object", properties: { day: D, id: { type: "string" } }, required: ["day", "id"] } },
    { name: "log_workout", description: "Note une séance de musculation faite, avec seulement les séries faites. Si une séance existe déjà ce jour-là, les exercices donnés remplacent ceux du même nom et les autres restent ; replace=true remplace toute la séance.",
      input_schema: { type: "object", properties: { day: D, session_id: { type: "string", description: "Identifiant de la séance du programme (entre crochets dans le plan)" }, start: T, end: T,
        exercises: { type: "array", items: { type: "object", properties: { name: { type: "string" }, sets: { type: "array", items: { type: "object", properties: { reps: { type: "integer", description: "répétitions, ou secondes pour un exercice en secondes" }, kg: N("charge en kg, 0 au poids du corps") }, required: ["reps", "kg"] } } }, required: ["name", "sets"] } },
        finishers: { type: "array", items: { type: "string" }, description: "Fins de séance faites (identifiants)" }, replace: { type: "boolean" } }, required: ["day", "session_id", "exercises"] } },
    { name: "log_activity", description: `Note une activité hors musculation : marche, pas de la journée, course, vélo, natation, sport.${garOn() ? " Jamais ce que sa montre a déjà enregistré (lignes « Montre »)." : ""}`,
      input_schema: { type: "object", properties: { day: D, time: T, kind: { type: "string", enum: Object.keys(KINDS) }, label: { type: "string", description: "Court, ex. « Marche jusqu'au bureau »" }, minutes: N("durée"), steps: N("nombre de pas"), km: N("distance"), kcal: N("dépense estimée, si connue") }, required: ["day", "kind"] } },
    { name: "set_habits", description: "Coche ou décoche des habitudes d'un jour (identifiants du plan ; poids et tour de taille passent par log_body).",
      input_schema: { type: "object", properties: { day: D, habits: { type: "object", description: "identifiant → true ou false", additionalProperties: { type: "boolean" } } }, required: ["day", "habits"] } },
    { name: "log_body", description: "Note le poids (kg) et/ou le tour de taille (cm) d'un jour.",
      input_schema: { type: "object", properties: { day: D, weight_kg: N("kg"), waist_cm: N("cm") }, required: ["day"] } },
    { name: "get_day", description: "Lit tout ce qui est noté un jour donné : repas avec id, séance détaillée, activités, habitudes, pesée.",
      input_schema: { type: "object", properties: { day: D }, required: ["day"] } },
    { name: "get_exercise", description: "Historique d'un exercice : ses 8 dernières séances (reps × kg).",
      input_schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
    { name: "remember", description: "Retient un fait durable sur lui, relu à chaque message, même les jours suivants.",
      input_schema: { type: "object", properties: { fact: { type: "string", description: "Une phrase courte" } }, required: ["fact"] } },
    { name: "forget", description: "Oublie un fait retenu, par son id (donné dans <etat>).",
      input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
    { name: "plan_day", description: "Adapte un jour de son agenda d'entraînement, de 14 jours en arrière à 14 jours à l'avance. rest : pas de séance ce jour-là ; la séance prévue passe au prochain jour d'entraînement et la suite se décale (règle de son plan) ; sur un jour passé : il était en repos. train : il s'entraîne ce jour-là (rattrapage un jour de repos, retour après un repos noté, autre heure, autre intensité) ; jamais un jour passé (log_workout). reset : ce jour-là revient au programme. Renvoie l'agenda recalculé et ses repas recalés.",
      input_schema: { type: "object", properties: { day: { type: "string", description: "AAAA-MM-JJ, jour de l'app" }, action: { type: "string", enum: ["rest", "train", "reset"] }, reason: { type: "string", enum: Object.keys(OFFW), description: "Avec rest : pourquoi" },
        session_id: { type: "string", description: "Avec train : séance du programme (identifiant entre crochets). Absent : celle que l'agenda prévoit" }, time: { type: "string", description: "Avec train : heure de début prévue HH:MM" },
        mode: { type: "string", enum: Object.keys(MODEW), description: "Avec train : normal ; prudent = charges habituelles, réserve gardée, pas de record ; light = une série de moins partout" }, why: { type: "string", description: "Raison courte du mode, affichée dans l'app (« nuit de 5 h »)" } }, required: ["day", "action"] } },
    { name: "plan_meal", description: "Saute ou déplace un repas du plan : aujourd'hui (par défaut), un jour passé, ou jusqu'à 7 jours à l'avance. Aujourd'hui, l'app recalcule les portions des repas qui restent et te les renvoie.",
      input_schema: { type: "object", properties: { day: { type: "string", description: "AAAA-MM-JJ, absent = aujourd'hui" }, meal_id: { type: "string", description: "Identifiant du repas du plan (m1…)" }, skipped: { type: "boolean", description: "true : il ne le mange pas ; false : remis dans la journée" }, time: { type: "string", description: "Nouvelle heure HH:MM ; chaîne vide = heure du plan" } }, required: ["meal_id"] } },
    { name: "set_routine", description: "Retient ses horaires habituels : heure de séance (son agenda et ses repas des jours de séance la suivent) et heure de coucher. Chaîne vide = oublier.",
      input_schema: { type: "object", properties: { train_time: { type: "string", description: "HH:MM" }, bed_time: { type: "string", description: "HH:MM" } } } },
    { name: "set_constraint", description: "Douleur, gêne ou matériel indisponible : des exercices de son programme à éviter jusqu'à une date. Dans ses séances, l'app met l'alternative du programme à la place, ou le signale à éviter s'il n'y en a pas. remove : lève une contrainte (id dans <etat>).",
      input_schema: { type: "object", properties: { text: { type: "string", description: "Court : « Douleur épaule droite »" }, avoid: { type: "array", items: { type: "string" }, description: "Noms d'exercices principaux de son programme" }, until: { type: "string", description: "Dernier jour AAAA-MM-JJ, 60 jours au plus ; absent = 14 jours" }, remove: { type: "string", description: "Id de la contrainte à lever" } } } },
    { name: "plan_rule", description: "Applique un levier de son plan, seulement après son accord explicite dans la conversation. weekly_rule : la décision de calories de la semaine calculée par l'app (seulement quand <etat> dit AJUSTER). recovery_week : la semaine de récupération de son plan (fatigue ou faim qui durent), 7 jours. deload_week : la semaine allégée de son plan (une série de moins partout, mêmes charges), 7 jours. stop_recovery, stop_deload : les arrêter.",
      input_schema: { type: "object", properties: { lever: { type: "string", enum: ["weekly_rule", "recovery_week", "stop_recovery", "deload_week", "stop_deload"] } }, required: ["lever"] } },
  ];
  return FEAT.eager ? tools.map(t => ({ ...t, eager_input_streaming: true })) : tools;
}
const tErr = m => Object.assign(new Error(m), { tool: true });
function vDay(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || "")) throw tErr(`day invalide : « ${v} ». Format AAAA-MM-JJ.`);
  if (keyOf(dOf(v)) !== v) throw tErr(`date impossible : ${v}.`);
  if (v > today()) throw tErr(`${v} est dans le futur : aujourd'hui, pour l'app, c'est le ${today()}.`);
  if (v < addDays(today(), -120)) throw tErr("Plus de 120 jours en arrière : refusé.");
  return v;
}
function vHM(v, fb) { if (v == null || v === "") return fb; const m = String(v).trim().match(/^(\d{1,2})\s*[:h]\s*(\d{2})?$/); if (!m || +m[1] > 23 || +(m[2] || 0) > 59) throw tErr(`heure invalide : « ${v} ». Format HH:MM.`); return pad(+m[1]) + ":" + (m[2] || "00"); }
const given = v => v != null && v !== "";
function vNum(v, lo, hi, name) { if (!given(v)) return 0; const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw tErr(`${name} invalide : ${v}`); return round2(n); }
function canonEx(name, pd) {
  const n = norm(name), all = [...(pd ? pd.exercises : []), ...progDays().flatMap(d => d.exercises)]; if (!n) return "";
  for (const e of all) { if (norm(e.name) === n) return e.name; if (e.alt && norm(e.alt) === n) return e.alt; }
  if (n.length >= 4) for (const e of all) { const en = norm(e.name); if (en.includes(n) || (en.length >= 4 && n.includes(en))) return e.name; }
  return name;
}
// Jour d'agenda : passé (back jours au plus) ou à venir (fwd jours au plus).
function vDayAg(v, back, fwd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || "")) throw tErr(`day invalide : « ${v} ». Format AAAA-MM-JJ.`);
  if (keyOf(dOf(v)) !== v) throw tErr(`date impossible : ${v}.`);
  const t = today();
  if (v > addDays(t, fwd)) throw tErr(fwd ? `Trop loin : ${fwd} jours à l'avance au plus (jusqu'au ${addDays(t, fwd)}).` : `${v} est dans le futur : aujourd'hui, pour l'app, c'est le ${t}.`);
  if (v < addDays(t, -back)) throw tErr(back ? `Trop loin en arrière : ${back} jours au plus.` : `${v} est passé : aujourd'hui, pour l'app, c'est le ${t}.`);
  return v;
}
// Ce que l'agenda de l'app prévoit un jour, en clair pour le coach : la même source que l'écran.
function agTxt(k) {
  const a = agenda(k), d = peek(k), o = S.ov[k] || {}, t = today();
  if (S.active?.k === k && !S.active.edit) return `séance en cours : ${S.active.name}`;
  if (a.type === "done") return `séance faite : ${d.workout?.name || a.pd?.name || "séance"}`;
  if (a.type === "off") return `repos (${offTxt(a.why)})${a.next && k >= t ? `, ${a.next.pd.name} passe au ${a.next.k}` : ""}`;
  if (a.type === "missed") return `séance prévue, rien de noté : [${a.pd?.id}] ${a.pd?.name}`;
  if (a.type === "rest") return `repos${a.makeup ? `, rattrapage possible (facultatif, ${a.behind > 1 ? `${a.behind} séances` : "une séance"} de retard) : [${a.makeup.id}] ${a.makeup.name}` : ""}${o.nomake ? ", il a dit non au rattrapage" : ""}`;
  const sm = sessMode(k), tt = trainTime(k), nat = natural(k);
  return `séance prévue : [${a.pd?.id}] ${a.pd?.name}${tt ? ` ${tt.src === "learn" ? "vers" : "à"} ${tt.t}` : ""}${sm.m !== "normal" ? `, ${MODEW[sm.m]}${sm.why ? ` (${sm.why})` : ""}` : ""}${a.shifted && nat ? `, décalée (à l'origine ${nat.name})` : a.ahead && nat ? `, en avance ${a.ahead > 1 ? `de ${a.ahead} séances` : "d'une séance"} (à l'origine ${nat.name})` : ""}${!trainDow(k) ? ", jour de repos d'habitude" : ""}`;
}
const agLine = k => `${dOf(k).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")} (${k})${k === today() ? ", aujourd'hui" : ""} : ${agTxt(k)}`;
// Les prochaines séances prévues à partir d'un jour, pour dire au coach ce qu'un changement a décalé.
function agSoon(from, n = 4) { const t = today(), out = []; for (let i = 0, k = from < t ? t : from; out.length < n && i < AG_H - 1; i++, k = addDays(k, 1)) { const a = agenda(k); if (a.type === "train") out.push(`${k} [${a.pd?.id}] ${a.pd?.name}`); } return out.join(" ; ") || "aucune dans les 3 semaines"; }
function routineTxt() {
  const t = today(), lt = learnedTrain(), gb = garOn() ? garBed(addDays(t, -1)) : null, cs = consOn(t);
  return `Routine : ${S.prefs.train ? `séance d'habitude à ${S.prefs.train} (retenu)` : lt ? `séance d'habitude vers ${lt} (d'après ses dernières séances)` : "heure de séance habituelle inconnue"} ; ${S.prefs.bed ? `coucher à ${S.prefs.bed} (retenu)` : gb ? `coucher vers ${gb.avg} (montre, dernières nuits)` : "heure de coucher inconnue"}.
Contraintes en cours : ${cs.length ? cs.map(c => `[${c.id}] ${c.text} : ${c.ex.map(n => exOf(n)?.alt ? `${n} → ${exOf(n).alt}` : `${n} à éviter`).join(", ")}, jusqu'au ${c.until}`).join(" ; ") : "aucune"}.`;
}
// Leviers de calories et d'entraînement : copie, pour l'annulation.
const lvSnap = () => JSON.parse(JSON.stringify({ adjust: S.adjust, refeed: S.refeed, refeeds: S.refeeds || [], deload: S.deload, deloads: S.deloads || [] }));
const ovJ = k => JSON.stringify(S.ov[k] ?? null);
function ovOp(R, k, before) { const after = ovJ(k); if (after === before) return false; R.ops.push({ t: "ov", k, prev: JSON.parse(before), val: JSON.parse(after) }); memo = null; return true; }
const COACH_RUN = {
  log_meals(x, R) {
    if (!Array.isArray(x.items) || !x.items.length) throw tErr("items vide.");
    if (x.items.length > 40) throw tErr("40 éléments maximum par appel.");
    const seen = new Set();
    const rows = x.items.map(i => {
      const k = vDay(i.day), pm = i.plan_meal_id ? (k === today() ? liveMeals(k) : dayPlan(k)).meals.find(m => m.id === i.plan_meal_id) : null;
      if (i.plan_meal_id && !pm) throw tErr(`plan_meal_id inconnu : ${i.plan_meal_id}`);
      // Repas du plan mangé tel quel : mêmes valeurs que le bouton « Mangé », au gramme près (c'est sur elles que l'app mesure ta maintenance).
      if (i.as_planned) { if (!pm) throw tErr("as_planned demande un plan_meal_id.");
        const dup = peek(k).meals.find(m => m.planId === pm.id); if (dup || seen.has(k + pm.id)) throw tErr(`[${pm.id}] ${pm.slot} est déjà noté le ${k}${dup ? ` ([${dup.id}] ${dup.name})` : ""} : rien n'a été noté dans cet appel. Ne le renote pas ; s'il l'a vraiment mangé deux fois, note les aliments un par un sans as_planned.`);
        seen.add(k + pm.id); return { k, m: { id: uid(), name: `${pm.slot} (plan)`, kcal: pm.kcal, prot: pm.p, carbs: pm.c, fat: pm.f, time: vHM(i.time, pm.time), planId: pm.id, src: "coach", ...(pm.live ? { adj: pm.live.map(chgTxt).join(", ") } : {}) } }; }
      const c = i.cheat ? PLAN.nutrition.cheat : null; if (i.cheat && !c) throw tErr("Son plan ne prévoit pas d'écart.");
      const name = String(i.name || c?.label || "").trim().slice(0, 80); if (!name) throw tErr("name vide.");
      if (!c && !given(i.kcal)) throw tErr(`kcal manquant pour « ${name} ».`);
      const v = (f, d, lo, hi) => given(i[f]) ? vNum(i[f], lo, hi, f) : d || 0;
      return { k, m: { id: uid(), name, kcal: Math.round(v("kcal", c?.kcal, 0, 5000)), prot: v("protein", c?.p, 0, 400), carbs: v("carbs", c?.c, 0, 800), fat: v("fat", c?.f, 0, 400), ecart: !!(i.ecart || c), time: vHM(i.time, pm?.time || (c && dayPlan(k).meals.find(m => m.id === c.meal)?.time) || nowHM()), food: norm(name), src: "coach",
        ...(c ? { kind: "cheat", planId: pm?.id || c.meal } : pm ? { planId: pm.id } : {}) } };
    });
    for (const { k, m } of rows) { day(k).meals.push(m); R.ops.push({ t: "meal", k, id: m.id }); R.acts.push({ k, tab: "food", txt: `${m.time} · ${m.name} · ${int(m.kcal)} kcal${m.kind === "cheat" ? ` · écart ${weekCheats(k)}/${PLAN.nutrition.cheat.perWeek} de la semaine` : ""}` }); }
    const ch = rows.find(r => r.m.kind === "cheat");
    return "Noté : " + rows.map(({ k, m }) => `[${m.id}] ${k} ${m.time} ${m.name} ${int(m.kcal)} kcal`).join(" ; ") + (ch ? `. Écarts de cette semaine : ${weekCheats(ch.k)}/${PLAN.nutrition.cheat.perWeek}.` : "");
  },
  update_meal(x, R) {
    const k = vDay(x.day), m = peek(k).meals.find(y => y.id === x.id); if (!m) throw tErr(`Aucun aliment ${x.id} le ${k}. Regarde get_day.`);
    const n = { ...m };
    if (given(x.name)) { n.name = String(x.name).trim().slice(0, 80); n.food = norm(n.name); }
    if (given(x.time)) n.time = vHM(x.time, m.time);
    if (given(x.kcal)) n.kcal = Math.round(vNum(x.kcal, 0, 5000, "kcal"));
    for (const [f, g, hi] of [["protein", "prot", 400], ["carbs", "carbs", 800], ["fat", "fat", 400]]) if (given(x[f])) n[g] = vNum(x[f], 0, hi, f);
    if (x.ecart != null) n.ecart = !!x.ecart;
    R.ops.push({ t: "mealSet", k, id: m.id, prev: { ...m } }); Object.assign(m, n);
    R.acts.push({ k, tab: "food", txt: `Corrigé : ${m.time} · ${m.name} · ${int(m.kcal)} kcal` });
    return "Corrigé.";
  },
  delete_entry(x, R) {
    const k = vDay(x.day), d = day(k); let i = d.meals.findIndex(y => y.id === x.id);
    if (i >= 0) { const [m] = d.meals.splice(i, 1); R.ops.push({ t: "mealDel", k, item: m, i }); R.acts.push({ k, tab: "food", txt: `Supprimé : ${m.name}` }); return "Supprimé."; }
    i = (d.acts || []).findIndex(y => y.id === x.id);
    if (i >= 0) { const [a] = d.acts.splice(i, 1); R.ops.push({ t: "actDel", k, item: a, i }); R.acts.push({ k, tab: "today", txt: `Supprimé : ${actTxt(a)}` }); return "Supprimé."; }
    throw tErr(`Aucune entrée ${x.id} le ${k}.`);
  },
  log_workout(x, R) {
    const k = vDay(x.day);
    if (S.active?.k === k) throw tErr("Une séance de ce jour est ouverte dans l'app : demande-lui de l'enregistrer ou de l'annuler d'abord.");
    const pd = progDays().find(p => p.id === x.session_id) || null;
    if (!Array.isArray(x.exercises) || !x.exercises.length) throw tErr("exercises vide.");
    const exs = x.exercises.map(e => {
      const raw = String(e.name || "").trim().slice(0, 80); if (!raw) throw tErr("Nom d'exercice vide."); const name = canonEx(raw, pd);
      const sets = (Array.isArray(e.sets) ? e.sets : []).map(s => ({ reps: Math.round(vNum(s.reps, 0, 600, "reps")), kg: vNum(s.kg, 0, 1000, "kg") })).filter(s => s.reps > 0);
      if (!sets.length) throw tErr(`${name} : aucune série faite.`); if (sets.length > 20) throw tErr(`${name} : 20 séries maximum.`);
      return { name, sets };
    });
    const start = given(x.start) ? vHM(x.start) : null, end = given(x.end) ? vHM(x.end) : null;
    const d = day(k), prevW = d.workout ? JSON.parse(JSON.stringify(d.workout)) : null, names = new Set(exs.map(e => e.name));
    const wid = d.sets.find(s => s.wid)?.wid || uid(), now = Date.now(), added = [];
    const removed = x.replace ? d.sets.slice() : d.sets.filter(s => names.has(s.ex));
    d.sets = x.replace ? [] : d.sets.filter(s => !names.has(s.ex));
    exs.forEach(e => e.sets.forEach((s, i) => { const id = uid(); added.push(id); d.sets.push({ id, ex: e.name, reps: s.reps, kg: s.kg, t: now, wid, i, src: "coach" }); }));
    const st = start ? tsOf(k, start) : prevW?.start ?? null, en0 = end ? tsOf(k, end) : prevW?.end ?? null, en = st && en0 && en0 > st ? en0 : null;
    const fin = { ...(prevW?.fin || {}) }, newFin = (Array.isArray(x.finishers) ? x.finishers : []).filter(f => PLAN.program.finishers?.[f]); newFin.forEach(f => fin[f] = true);
    const pdx = pd || progDays().find(p => p.id === prevW?.dayId) || sessionFor(k).pd;
    d.workout = { dayId: pdx?.id, name: pdx?.name || "Séance", start: en ? st : null, end: en, volume: volOf(d.sets), sets: d.sets.length, fin, warm: !!prevW?.warm, form: prevW?.form || "ok", ...(en ? {} : { late: true }), src: "coach" };
    d.done = true;
    // Progression : même moteur que la saisie à la main, et jamais par-dessus une séance plus récente.
    const next = {};
    for (const e of exs) {
      if (Object.keys(S.days).some(z => z > k && S.days[z].sets.some(s => s.ex === e.name))) continue;
      const pe = progDays().flatMap(p => p.exercises).find(q => q.name === e.name || q.alt === e.name); if (!pe) continue;
      const plan = exSets(pe, k), r = recommend({ t: exT(pe), sets: e.sets.map((s, i) => { const p = plan[i] || plan[plan.length - 1]; return { min: p.min, max: p.max, kg: s.kg, reps: s.reps, done: true }; }) });
      if (r) { next[e.name] = S.next[e.name] ?? null; S.next[e.name] = { sets: r.sets, tip: r.tip }; }
    }
    R.ops.push({ t: "workout", k, prevW, removed, added, next });
    R.acts.push({ k, tab: "gym", txt: `Séance ${d.workout.name} : ${exs.map(e => `${e.name} ${e.sets.map(s => `${s.reps}×${fmt(s.kg)}`).join(", ")}`).join(" · ")}${newFin.length ? " · fin : " + newFin.map(f => PLAN.program.finishers[f].label).join(", ") : ""}` });
    return `Séance notée le ${k} : ${d.sets.length} séries au total.${exs.some(e => !progDays().some(p => p.exercises.some(q => q.name === e.name || q.alt === e.name))) ? " Attention : un exercice ne figure pas au programme, nom gardé tel quel." : ""}`;
  },
  log_activity(x, R) {
    const k = vDay(x.day), kind = KINDS[x.kind] ? x.kind : "autre";
    const a = { id: uid(), kind, label: String(x.label || "").trim().slice(0, 60), time: vHM(x.time, ""), min: Math.round(vNum(x.minutes, 0, 1440, "minutes")), steps: Math.round(vNum(x.steps, 0, 150000, "steps")), km: vNum(x.km, 0, 400, "km"), kcal: Math.round(vNum(x.kcal, 0, 6000, "kcal")), src: "coach" };
    if (!a.min && !a.steps && !a.km) throw tErr("Donne au moins minutes, steps ou km.");
    (day(k).acts ||= []).push(a); R.ops.push({ t: "act", k, id: a.id }); R.acts.push({ k, tab: "today", txt: actTxt(a) });
    return `Noté : [${a.id}] ${k} ${actTxt(a)}`;
  },
  set_habits(x, R) {
    const k = vDay(x.day), h = x.habits && typeof x.habits === "object" ? x.habits : {}, ids = Object.keys(h); if (!ids.length) throw tErr("habits vide.");
    const known = PLAN.habits.filter(z => !z.auto);
    for (const id of ids) if (!known.some(z => z.id === id)) throw tErr(`Habitude inconnue : ${id}. Connues : ${known.map(z => z.id).join(", ")}.`);
    const c = day(k).checks, prev = {}, val = {}; for (const id of ids) { prev[id] = c[id] ?? null; c[id] = val[id] = !!h[id]; }
    R.ops.push({ t: "checks", k, prev, val }); R.acts.push({ k, tab: "today", txt: ids.map(id => `${h[id] ? "✓" : "✗"} ${PLAN.habits.find(z => z.id === id).label}`).join(" · ") });
    return "Noté.";
  },
  log_body(x, R) {
    const k = vDay(x.day), w = given(x.weight_kg) ? vNum(x.weight_kg, 25, 300, "weight_kg") : null, c = given(x.waist_cm) ? vNum(x.waist_cm, 40, 200, "waist_cm") : null;
    if (w == null && c == null) throw tErr("Rien à noter : donne weight_kg ou waist_cm.");
    if (w != null) { const pw = S.weights.find(z => z.d === k); R.ops.push({ t: "weight", k, val: w, prev: pw?.kg ?? null, prevSrc: pw?.src }); S.weights = S.weights.filter(z => z.d !== k); S.weights.push({ d: k, kg: w }); R.acts.push({ k, tab: "track", txt: `Pesée : ${fmt(w)} kg` }); }
    if (c != null) { R.ops.push({ t: "waist", k, val: c, prev: S.waist.find(z => z.d === k)?.cm ?? null }); S.waist = S.waist.filter(z => z.d !== k); S.waist.push({ d: k, cm: c }); R.acts.push({ k, tab: "track", txt: `Tour de taille : ${fmt(c)} cm` }); }
    return "Noté.";
  },
  get_day: x => { const k = vDay(x.day); return `${longDate(k)} (${k})\n${dayLine(k, true)}`; },
  get_exercise: x => { const n = canonEx(String(x.name || ""), null); if (!n) throw tErr("name vide."); const h = history(n).slice(-8); return h.length ? `${n} : ${h.map(z => `${z.k} ${z.sets.map(s => `${s.reps}×${fmt(s.kg)}`).join(", ")}`).join(" | ")}${S.next[n] ? `\nConsigne pour la prochaine : ${S.next[n].tip}` : ""}` : `Aucune séance notée pour ${n}.`; },
  remember(x, R) {
    const text = String(x.fact || "").trim().slice(0, 240); if (!text) throw tErr("fact vide.");
    if (MEM.some(m => norm(m.text) === norm(text))) return "Déjà retenu.";
    if (MEM.length >= 80) throw tErr("Mémoire pleine (80 faits) : oublie d'abord un fait périmé avec forget.");
    const m = { id: "f" + uid().slice(0, 5), t: Date.now(), text }; MEM.push(m);
    R.ops.push({ t: "mem", id: m.id }); R.acts.push({ k: today(), tab: "coach", txt: `Retenu : ${text}`, mem: true });
    return `Retenu [${m.id}].`;
  },
  forget(x, R) {
    const i = MEM.findIndex(m => m.id === x.id); if (i < 0) throw tErr(`Aucun fait ${x.id}.`);
    const [m] = MEM.splice(i, 1); R.ops.push({ t: "memDel", item: m, i }); R.acts.push({ k: today(), tab: "coach", txt: `Oublié : ${m.text}`, mem: true });
    return "Oublié.";
  },
  // Son agenda d'entraînement, jour par jour : mêmes règles que les boutons de l'app (repos, rattrapage, heure, intensité).
  plan_day(x, R) {
    const t = today(), k = vDayAg(x.day, 14, 14), a = x.action, d = peek(k), live = S.active?.k === k && !S.active.edit;
    if (!["rest", "train", "reset"].includes(a)) throw tErr("action : rest, train ou reset.");
    const pd = given(x.session_id) ? pdOf(x.session_id) : null; if (given(x.session_id) && !pd) throw tErr(`session_id inconnu : ${x.session_id}. Séances : ${progDays().map(p => p.id).join(", ")}.`);
    const tm = given(x.time) ? vHM(x.time) : null, md = given(x.mode) ? x.mode : null; if (md && !MODEW[md]) throw tErr("mode : normal, prudent ou light.");
    if (a !== "train" && (pd || tm || md)) throw tErr("session_id, time et mode vont avec action train.");
    if (a === "train" && k < t) throw tErr(`${k} est passé : une séance faite ce jour-là se note avec log_workout.`);
    if (a !== "reset" && (d.workout || live)) throw tErr(`Séance ${d.workout ? "déjà notée" : "en cours"} le ${k} : ${a === "rest" ? "pas de repos possible ce jour-là" : "jamais deux séances le même jour"}.`);
    if (pd) for (let i = -7; i <= 7; i++) { const j = addDays(k, i); if (j !== k && j >= t && S.ov[j]?.session === pd.id && !S.ov[j].off) throw tErr(`${pd.name} est déjà choisie pour le ${j} : remets ce jour-là au programme (reset) d'abord.`); }
    const before = ovJ(k), a0 = agenda(k);
    ovSet(k, o => {
      if (a === "rest") { o.off = OFFW[x.reason] ? x.reason : "repos"; o.session = o.time = o.mode = o.modeWhy = null; }
      else if (a === "reset") o.off = o.session = o.time = o.mode = o.modeWhy = o.nomake = null;
      else { o.off = null;
        if (pd) o.session = pd.id; else if (!trainDow(k) && !o.session) o.session = (a0.makeup || a0.next?.pd || a0.pd)?.id || null;
        if (tm) o.time = tm;
        if (md) { o.mode = md; o.modeWhy = md === "normal" ? null : String(x.why || "").trim().slice(0, 80) || null; } }
    });
    if (!ovOp(R, k, before)) return `Rien ne change le ${k} : ${agTxt(k)}.`;
    const a1 = agenda(k), dp = dayPlan(k), post = dp.trains ? dp.meals.find(m => m.post) : null, moved = dp.meals.filter(m => m.byGym), nm = cap(dayName(k));
    const last = a1.pd && a === "train" ? wList().filter(w => w.id === a1.pd.id && w.k < k).pop() : null;
    R.acts.push({ k: k > t ? t : k, tab: "today", txt: a === "rest" ? `${nm} : repos${x.reason && x.reason !== "repos" ? ` (${offTxt(x.reason)})` : ""}${k >= t && a1.next ? ` · ${a1.next.pd.name} passe à ${dayName(a1.next.k)}` : ""}`
      : a === "reset" ? `${nm} : retour au programme${a1.type === "train" ? ` · ${a1.pd.name}` : ""}` : `${nm} : ${a1.pd?.name || "séance"}${tm ? ` à ${hmTxt(tm)}` : ""}${md ? ` · séance ${MODEW[md]}` : ""}` });
    return `OK. ${k} : ${agTxt(k)}.${a1.type === "train" && post ? ` Repas d'après séance : [${post.id}] ${post.slot} à ${post.time}.` : ""}${moved.length ? ` Repas décalés après la séance : ${moved.map(m => `[${m.id}] ${m.slot} ${m.moved} → ${m.time}`).join(", ")}.` : ""}${a === "train" && !trainDow(k) && a0.type === "rest" && !a0.makeup ? " Il n'avait pas de séance en retard : celle-ci le met en avance, les séances suivantes avancent d'un cran." : ""} Prochaines séances : ${agSoon(addDays(k, 1))}.${last && diffDays(last.k, k) < 4 ? ` Attention : ${a1.pd.name} a déjà été faite le ${last.k}, il y a moins de 4 jours.` : ""}${md === "normal" && garRecovery(k)?.lvl === 0 ? " Sa montre montre une récup faible : séance normale à sa demande." : ""}`;
  },
  // Un repas du plan sauté ou déplacé : aujourd'hui, l'app recalcule les portions de ce qui reste.
  plan_meal(x, R) {
    const t = today(), k = given(x.day) ? vDayAg(x.day, 120, 7) : t, dp = dayPlan(k), m = dp.meals.find(y => y.id === x.meal_id);
    if (!m) throw tErr(`meal_id inconnu le ${k}. Repas : ${dp.meals.map(y => `${y.id} ${y.slot}`).join(", ")}.`);
    if (x.skipped == null && x.time == null) throw tErr("Donne skipped et/ou time.");
    const tm = x.time == null ? undefined : x.time === "" ? null : vHM(x.time);
    if (x.skipped === true && k <= t && mealSt(k).done(m.id)) throw tErr(`[${m.id}] ${m.slot} est déjà noté comme mangé le ${k}. S'il ne l'a pas mangé, supprime d'abord ce qui est noté (delete_entry).`);
    const before = ovJ(k);
    ovSet(k, o => {
      if (x.skipped === true) o.skip = [...new Set([...(o.skip || []), m.id])];
      else if (x.skipped === false && o.skip) o.skip = o.skip.filter(i => i !== m.id);
      if (tm !== undefined) { o.mt = { ...(o.mt || {}) }; if (tm && tm !== (m.moved && m.byYou ? m.moved : m.time)) o.mt[m.id] = tm; else delete o.mt[m.id]; }
    });
    if (!ovOp(R, k, before)) return "Rien ne change.";
    const nm = k === t ? "" : `${cap(dayName(k))} : `;
    const what = x.skipped === true ? `Sauté : ${m.slot}` : x.skipped === false ? `Remis : ${m.slot}` : `${m.slot} :`, when = tm === undefined ? "" : tm ? ` à ${hmTxt(tm)}` : " à l'heure du plan";
    R.acts.push({ k: k > t ? t : k, tab: "food", txt: `${what}${when}${k !== t ? ` (${dayName(k)})` : x.skipped === true ? " · la suite s'ajuste" : ""}` });
    const warn = x.skipped === true && m.post && dp.trains ? ` Attention : c'est son repas d'après séance, obligatoire dans son plan.` : "";
    if (k !== t) return `OK pour le ${k}.${warn}`;
    const L = liveMeals(t), st = mealSt(t), rem = L.meals.filter(y => !st.done(y.id) && !st.skip.has(y.id) && tOrd(y.time) + 90 >= nowMin());
    return `OK.${warn} Suite de sa journée (${int(dayPlan(t).kcal)} kcal visées) : ${rem.map(y => `[${y.id}] ${y.time} ${y.slot} ${int(y.kcal)} kcal${y.live ? `, ajusté : ${y.live.map(chgTxt).join(", ")}` : ""} (${y.items})`).join(" ; ") || "plus aucun repas prévu"}.${L.on ? "" : Math.abs(L.delta) >= 120 ? ` Écart de ${L.delta > 0 ? "+" : ""}${int(L.delta)} kcal que les portions ne peuvent pas rattraper.` : ""}`;
  },
  set_routine(x, R) {
    if (x.train_time == null && x.bed_time == null) throw tErr("Donne train_time et/ou bed_time.");
    const prev = { ...S.prefs }, n = { ...S.prefs };
    for (const [f, g] of [["train_time", "train"], ["bed_time", "bed"]]) if (x[f] != null) { if (x[f] === "") delete n[g]; else n[g] = vHM(x[f]); }
    if (JSON.stringify(n) === JSON.stringify(prev)) return "Déjà noté.";
    S.prefs = n; memo = null; R.ops.push({ t: "prefs", prev, val: { ...n } });
    R.acts.push({ k: today(), tab: "today", txt: [x.train_time != null ? (n.train ? `Séance d'habitude à ${hmTxt(n.train)}` : "Heure de séance : celle de tes dernières séances") : "", x.bed_time != null ? (n.bed ? `Coucher vers ${hmTxt(n.bed)}` : "Heure de coucher oubliée") : ""].filter(Boolean).join(" · ") });
    const nx = agSoon(today(), 1); return `Noté. ${routineTxt().split("\n")[0]} Les jours de séance sans heure précise, l'agenda et les repas suivent cette heure. Prochaine séance : ${nx}.`;
  },
  set_constraint(x, R) {
    const t = today(), prev = JSON.parse(JSON.stringify(S.cons)), done = () => { memo = null; R.ops.push({ t: "cons", prev, val: JSON.parse(JSON.stringify(S.cons)) }); };
    if (given(x.remove)) { const c = S.cons.find(y => y.id === x.remove); if (!c) throw tErr(`Aucune contrainte ${x.remove}.`);
      S.cons = S.cons.filter(y => y !== c); done(); R.acts.push({ k: t, tab: "gym", txt: `Contrainte levée : ${c.text}` }); return "Levée : ces exercices reviennent dans ses séances."; }
    const text = String(x.text || "").trim().slice(0, 120); if (!text) throw tErr("text vide (ex. « Douleur épaule droite »).");
    const main = [...new Set(progDays().flatMap(p => p.exercises.map(e => e.name)))];
    const ex = [...new Set((Array.isArray(x.avoid) ? x.avoid : []).map(n => canonEx(String(n || "").trim(), null)).filter(Boolean))];
    if (!ex.length) throw tErr(`avoid vide : donne les exercices du programme à éviter (${main.join(", ")}).`);
    const bad = ex.filter(n => !main.includes(n)); if (bad.length) throw tErr(`Pas des exercices principaux de son programme : ${bad.join(", ")}. Exercices : ${main.join(", ")}.`);
    const until = given(x.until) ? vDayAg(x.until, 0, 60) : addDays(t, 13);
    if (consOn(t).length >= 12) throw tErr("12 contraintes en cours au plus : lève d'abord celles qui ne servent plus.");
    const c = { id: "c" + uid().slice(0, 5), text, ex, from: t, until }; S.cons.push(c); done();
    const how = ex.map(n => exOf(n)?.alt ? `${n} → ${exOf(n).alt}` : `${n} : à éviter (pas d'alternative au programme)`);
    R.acts.push({ k: t, tab: "gym", txt: `${text} : ${how.join(", ")} · jusqu'au ${shortDate(until)}` });
    return `Noté [${c.id}] jusqu'au ${until} : ${how.join(" ; ")}. Ses séances le montrent et l'app met l'alternative à la place.`;
  },
  // Leviers de son plan (calories de la semaine, semaine de récupération, semaine allégée) : seulement avec son accord.
  plan_rule(x, R) {
    const t = today(), y = addDays(t, -1), prev = lvSnap(), lv = x.lever; let txt;
    if (lv === "weekly_rule") { const D = decide(); if (D.verdict !== "adjust") throw tErr(`Rien à appliquer cette semaine. Décision de l'app : « ${D.do} » ${D.why}`.trim());
      applyDecision(D); txt = D.action.type === "remove" ? `Retour au plan de base : fin de « ${D.action.adj.text} »` : D.action.rule.do; }
    else if (lv === "recovery_week") { if (!refeedRule() || phaseNear(t).day === PLAN.phases[0].day) throw tErr("Pas de semaine de récupération dans cette phase : il mange déjà à sa maintenance.");
      if (refeedOn(t)) throw tErr(`Semaine de récupération déjà en cours jusqu'au ${rangeAt(S.refeed, S.refeeds, t).to}.`);
      archive("refeeds", S.refeed, y); S.refeed = { from: t, to: addDays(t, 6) }; txt = `Semaine de récupération jusqu'au ${shortDate(S.refeed.to)}`; }
    else if (lv === "stop_recovery") { if (!refeedOn(t)) throw tErr("Aucune semaine de récupération en cours."); archive("refeeds", S.refeed, y); S.refeed = null; txt = "Fin de la semaine de récupération"; }
    else if (lv === "deload_week") { if (deloadOn(t)) throw tErr(`Semaine allégée déjà en cours jusqu'au ${rangeAt(S.deload, S.deloads, t).to}.`);
      archive("deloads", S.deload, y); S.deload = { from: t, to: addDays(t, 6) }; txt = `Semaine allégée jusqu'au ${shortDate(S.deload.to)} : une série de moins partout`; }
    else if (lv === "stop_deload") { if (!deloadOn(t)) throw tErr("Aucune semaine allégée en cours."); archive("deloads", S.deload, y); S.deload = null; txt = "Fin de la semaine allégée"; }
    else throw tErr("lever : weekly_rule, recovery_week, stop_recovery, deload_week ou stop_deload.");
    memo = null; R.ops.push({ t: "lever", prev, val: lvSnap() }); R.acts.push({ k: t, tab: /deload/.test(lv) ? "gym" : "track", txt });
    const dp = dayPlan(t), adj = dp.meals.filter(m => m.adj);
    return `Appliqué : ${txt.charAt(0).toLowerCase() + txt.slice(1)}.${/deload/.test(lv) ? (lv === "deload_week" ? " Mêmes charges." : " Ses séances reprennent leur nombre de séries normal.") : ` Aujourd'hui : ${int(dp.kcal)} kcal prévues${adj.length ? ` ; repas ajustés : ${adj.map(m => `[${m.id}] ${m.slot} ${int(m.kcal)} kcal (${m.items})`).join(" ; ")}` : ""}.`}`;
  },
};
// dead : ce qu'ont créé des messages déjà annulés. Annuler dans le désordre ne doit jamais faire revenir ces éléments.
// Annuler réglage par réglage : chaque réglage que le message a changé reprend sa valeur d'avant, sauf s'il a encore bougé depuis
// (autre message, geste dans l'app) : ce changement plus récent reste, et on le compte. sets : listes d'ids, maps : id → valeur, ids : listes d'objets à id.
function unpatch(cur, prev, val, sp = {}) {
  const fl = o => { const r = new Map(); for (const [f, v] of Object.entries(o || {})) { if (v == null) continue;
      if (sp.sets?.includes(f) && Array.isArray(v)) v.forEach(x => r.set(f + "\u0000" + x, true));
      else if (sp.maps?.includes(f) && isObj(v)) Object.entries(v).forEach(([g, w]) => r.set(f + "\u0001" + g, w));
      else if (sp.ids?.includes(f) && Array.isArray(v)) v.forEach(x => r.set(f + "\u0002" + x.id, x));
      else r.set(f, v); } return r; };
  const C = fl(cur), P = fl(prev), V = fl(val), J = v => JSON.stringify(v ?? null); let kept = 0;
  for (const p of new Set([...P.keys(), ...V.keys()])) { const pv = J(P.get(p)), vv = J(V.get(p)); if (pv === vv) continue;
    const cv = J(C.get(p)); if (cv !== vv) { if (cv !== pv) kept++; continue; } if (P.get(p) == null) C.delete(p); else C.set(p, JSON.parse(pv)); }
  const out = {}; for (const [p, v] of C) { const [f, x] = p.split(/[\u0000-\u0002]/), sep = p.charCodeAt(f.length);
    if (x == null) out[f] = v; else if (sep === 0) (out[f] ||= []).push(x); else if (sep === 1) (out[f] ||= {})[x] = v; else (out[f] ||= []).push(v); }
  return { out, kept };
}
// Renvoie le nombre de choses gardées parce qu'elles ont changé depuis le message (l'app le dit au lieu de faire croire que tout est annulé).
function undoOps(ops, dead = new Set()) {
  let kept = 0;
  for (const o of ops.slice().reverse()) {
    // Agenda, routine, contraintes, leviers : réglage par réglage (jamais un jour vide créé pour rien).
    if (o.t === "ov") { const r = unpatch(S.ov[o.k], o.prev, o.val, { sets: ["skip"], maps: ["mt"] }); kept += r.kept; ovSet(o.k, x => { for (const f in x) delete x[f]; Object.assign(x, r.out); }); continue; }
    if (o.t === "prefs") { const r = unpatch(S.prefs, o.prev, o.val); kept += r.kept; S.prefs = r.out; continue; }
    if (o.t === "cons") { const r = unpatch({ c: S.cons }, { c: o.prev }, { c: o.val }, { ids: ["c"] }); kept += r.kept; S.cons = r.out.c || []; continue; }
    if (o.t === "lever") { const r = unpatch(lvSnap(), o.prev, o.val, { ids: ["adjust"] }); kept += r.kept;
      for (const f of ["adjust", "refeed", "refeeds", "deload", "deloads"]) S[f] = r.out[f] ?? (/s$/.test(f) || f === "adjust" ? [] : null); continue; }
    const d = o.k ? day(o.k) : null;
    if (o.t === "meal") d.meals = d.meals.filter(m => m.id !== o.id);
    else if (o.t === "mealSet") { const m = d.meals.find(y => y.id === o.id); if (m) { for (const f in m) delete m[f]; Object.assign(m, o.prev); } }
    else if (o.t === "mealDel") { if (!dead.has(o.item.id) && !d.meals.some(m => m.id === o.item.id)) d.meals.splice(Math.min(o.i, d.meals.length), 0, o.item); }
    else if (o.t === "act") d.acts = (d.acts || []).filter(a => a.id !== o.id);
    else if (o.t === "actDel") { if (!dead.has(o.item.id) && !(d.acts || []).some(a => a.id === o.item.id)) (d.acts ||= []).splice(Math.min(o.i, d.acts.length), 0, o.item); }
    else if (o.t === "workout") { // retire seulement les séries de ce message : une correction faite après reste en place
      const add = new Set(o.added || []), back = (o.removed || []).filter(s => !dead.has(s.id) && !d.sets.some(x => x.id === s.id));
      d.sets = d.sets.filter(s => !add.has(s.id)).concat(back);
      if (!d.sets.length) { d.workout = o.prevW && !o.prevW.sets ? o.prevW : null; d.done = !!d.workout; }
      else d.workout = { ...(o.prevW || d.workout), volume: volOf(d.sets), sets: d.sets.length };
      for (const n in o.next || {}) { if (o.next[n] == null) delete S.next[n]; else S.next[n] = o.next[n]; }
    }
    else if (o.t === "checks") for (const id in o.prev) { if (o.val && d.checks[id] !== o.val[id]) { if ((d.checks[id] ?? null) !== (o.prev[id] ?? null)) kept++; continue; } if (o.prev[id] == null) delete d.checks[id]; else d.checks[id] = o.prev[id]; }
    else if (o.t === "weight") { const cw = S.weights.find(w => w.d === o.k)?.kg ?? null; if (o.val != null && cw !== o.val) { if (cw !== (o.prev ?? null)) kept++; continue; } S.weights = S.weights.filter(w => w.d !== o.k); if (o.prev != null) S.weights.push({ d: o.k, kg: o.prev, ...(o.prevSrc ? { src: o.prevSrc } : {}) }); }
    else if (o.t === "waist") { const cw = S.waist.find(w => w.d === o.k)?.cm ?? null; if (o.val != null && cw !== o.val) { if (cw !== (o.prev ?? null)) kept++; continue; } S.waist = S.waist.filter(w => w.d !== o.k); if (o.prev != null) S.waist.push({ d: o.k, cm: o.prev }); }
    else if (o.t === "mem") MEM = MEM.filter(m => m.id !== o.id);
    else if (o.t === "memDel") MEM.splice(Math.min(o.i, MEM.length), 0, o.item);
  }
  memo = null; return kept;
}
// Chaque outil lit l'état à jour : les calculs gardés en mémoire (agenda, portions) sont refaits avant et après lui.
function runTool(u, R) {
  memo = null;
  try {
    const f = COACH_RUN[u.name]; if (!f) throw tErr(`Outil inconnu : ${u.name}`);
    if (!u.input || typeof u.input !== "object" || Array.isArray(u.input)) throw tErr("Entrée illisible : renvoie l'appel complet.");
    return { type: "tool_result", tool_use_id: u.id, content: String(f(u.input, R) ?? "OK").slice(0, 8000) };
  } catch (e) { return { type: "tool_result", tool_use_id: u.id, is_error: true, content: e.tool ? e.message : "Erreur dans l'app : " + String(e?.message || e).slice(0, 200) }; }
  finally { memo = null; }
}

/* ---------- Un tour de conversation : question → outils → réponse ---------- */
// Après un repli de modèle, on ne renvoie pas la réflexion ni les appels d'outils d'avant le repli (règle de l'API).
const echoContent = c => { const last = c.map(b => b.type).lastIndexOf("fallback"); return last < 0 ? c : c.filter((b, i) => i >= last || b.type === "text"); };
// Après un repli en cours de réponse, le modèle de secours continue le texte déjà écrit : on affiche tout.
const textOf = c => c.filter(b => b.type === "text").map(b => b.text).join("").trim();
async function coachCall(c, sys, tools, msgs, co) {
  // Si l'API a refusé le cache automatique, on pose le point de cache sur le dernier bloc (copie : la transcription ne change pas).
  if (!FEAT.cache) msgs = msgs.map((m, i) => i < msgs.length - 1 ? m : { ...m, content: m.content.map((b, j) => j < m.content.length - 1 ? b : { ...b, cache_control: { type: "ephemeral" } }) });
  const req = {
    model: AI_MODEL, max_tokens: 32000,
    thinking: { type: "adaptive", ...(FEAT.bind ? { block_binding: { prefix_mismatch_behavior: "drop_block" } } : {}) },
    output_config: { effort: "medium" },
    betas: ["server-side-fallback-2026-07-01", ...(FEAT.bind ? ["thinking-binding-controls-2026-08-01"] : [])], fallbacks: "default",
    system: [{ type: "text", text: sys, cache_control: { type: "ephemeral" } }],
    tools, messages: msgs, ...(FEAT.cache ? { cache_control: { type: "ephemeral" } } : {}),
  };
  let st = null, done = () => {};
  try {
    st = c.beta.messages.stream(req); done = wdWatch(st); let text = "";
    for await (const ev of st) {
      if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") { chatStep = "Je note dans l'app…"; chatPaint(co.id); }
      else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { text += ev.delta.text; chatLive = text; chatPaint(co.id); }
    }
    const msg = await st.finalMessage(); aiCost(msg.usage, msg.model); return msg;
  } catch (e) {
    const er = apiErr(e, st), m = String(er.message || "");
    if (er.code === "bad_request") { // une option que l'API refuse : on la coupe (retentée dans une semaine) et on relance le tour
      const f = /block_binding|thinking-binding/i.test(m) ? "bind" : /eager_input_streaming/i.test(m) ? "eager" : /cache_control/i.test(m) ? "cache" : null;
      if (f && FEAT[f]) { FEAT[f] = false; FEAT.at = Date.now(); jset(FEATK, FEAT); throw Object.assign(new Error(m), { code: "feat" }); }
    }
    throw er;
  } finally { done(); }
}
async function coachTurn(me, co, R) {
  const c = await apiClient(), sys = coachSystem(), tools = coachTools(), h = hashStr(sys + JSON.stringify(tools)), t = today(), seg = CH.seg;
  // Nouvelle session : autre jour, plan ou outils changés, conversation trop longue, ou longue ET cache froid
  // (le cache d'Anthropic expire après 5 min : relire 20 000 jetons sans cache coûte cher, une reprise courte non).
  const cold = Date.now() - (seg?.at || 0) > 5 * 60000;
  const fresh = !seg || seg.h !== h || seg.day !== t || (seg.tok || 0) > 40000 || seg.msgs.length > 120 || (cold && (seg.tok || 0) > 12000);
  const msgs = fresh ? [] : seg.msgs.slice();
  const said = `${me.re ? `[Il répond à ton message : « ${String(me.re.text).replace(/\s+/g, " ").slice(0, 300)} »]\n` : ""}${me.text}${me.data ? `\n\n${me.data}` : ""}`;
  const blocks = [{ type: "text", text: coachState(fresh, me) }, { type: "text", text: said }];
  if (msgs.length && msgs[msgs.length - 1].role === "user") msgs[msgs.length - 1] = { role: "user", content: [...msgs[msgs.length - 1].content, ...blocks] };
  else msgs.push({ role: "user", content: blocks });
  let final = "", model = AI_MODEL, tok = seg && !fresh ? seg.tok : 0, stop = "";
  const commit = () => { CH.seg = { h, day: t, msgs: msgs.slice(), tok, at: Date.now(), mh: hashStr(JSON.stringify(MEM)) }; R.steps = (R.steps || 0) + 1; save(); memSave(); chatSave(); };
  for (let i = 0; i < 10; i++) {
    const msg = await coachCall(c, sys, tools, msgs, co);
    if (msg.stop_reason === "refusal") throw Object.assign(new Error("refusal"), { code: "refusal" });
    const u = msg.usage || {}; tok = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0); model = msg.model || model; stop = msg.stop_reason;
    // Un bloc de texte vide serait refusé par l'API au message suivant et bloquerait toute la conversation : on l'enlève.
    const content = echoContent(msg.content).filter(b => b.type !== "text" || String(b.text || "").trim());
    const txt = textOf(content); if (txt) final = txt;
    const uses = content.filter(b => b.type === "tool_use");
    if (!content.some(b => b.type === "text" || b.type === "tool_use")) { commit(); break; } // réponse sans texte ni appel : rien à garder
    msgs.push({ role: "assistant", content });
    if (!uses.length) { commit(); break; }
    chatStep = "Je note dans l'app…"; chatLive = ""; chatPaint(co.id);
    // Réponse coupée par la limite de longueur : seul le dernier appel peut être incomplet, les autres sont exécutés.
    const cutLast = stop === "max_tokens" && content[content.length - 1]?.type === "tool_use";
    const results = uses.map((b, j) => cutLast && j === uses.length - 1 ? { type: "tool_result", tool_use_id: b.id, is_error: true, content: "Appel coupé avant la fin (réponse trop longue) : rien de cet appel n'est noté. Refais-le, en plusieurs appels plus courts si besoin." } : runTool(b, R));
    msgs.push({ role: "user", content: results });
    undoSnap = null; co.acts = R.acts.slice(); co.ops = R.ops.slice(); commit(); render();
    if (stop !== "tool_use" && stop !== "max_tokens") break;
  }
  if (!final && !R.acts.length) throw Object.assign(new Error("empty"), { code: stop === "max_tokens" ? "too_long" : "empty" });
  return { text: final + (stop === "max_tokens" && final ? "…" : ""), model };
}
async function coachSend(text, retryId, data) {
  text = String(text || "").trim(); if (!text || chatBusy) return;
  if (!Host.sample?.api) { toast("Branche ta clé API dans Réglages pour parler au coach."); return; }
  let me;
  if (retryId) { me = CH.view.find(x => x.id === retryId); if (!me) return; me.err = null; }
  else { me = { id: uid(), r: "me", text: text.slice(0, 6000), t: Date.now(), k: today(), ...(chatReply ? { re: { id: chatReply.id, text: chatReply.text.slice(0, 300) } } : {}), ...(data ? { data } : {}) }; CH.view.push(me); chatReply = null; }
  const co = { id: uid(), r: "co", text: "", t: Date.now(), pending: true };
  CH.view.push(co); chatBusy = true; chatLive = ""; chatStep = ""; chatStick = true; chatSave();
  if (tab !== "coach") go("coach"); else { render(); chatScroll(true); }
  // Montre lue il y a plus de 10 min : on la relit d'abord (6 s maximum), pour que le coach parte des chiffres du moment.
  if (garOn() && Date.now() - (S.gar?.at || 0) > 10 * 60000 && Date.now() >= garNext) { chatStep = "Je regarde ta montre…"; chatPaint(co.id); await Promise.race([garSync(), new Promise(r => setTimeout(r, 6000))]); chatStep = ""; }
  const R = { acts: [], ops: [] }, undSent = (CH.undone || []).length; let segBefore = CH.seg, healed = false;
  let res = null, err = null;
  for (let a = 0; a < 5 && !res; a++) {
    try { res = await coachTurn(me, co, R); }
    catch (e) { err = e; if (R.steps) break; if (e?.code === "feat") continue;
      // Transcription refusée par l'API : on repart sur une session neuve (reprise des derniers échanges) au lieu de rester bloqué.
      if (e?.code === "bad_request" && CH.seg && !healed) { healed = true; CH.seg = null; segBefore = null; continue; }
      break; }
  }
  chatBusy = false; co.pending = false; co.t = Date.now(); co.acts = R.acts; co.ops = R.ops;
  if (res || R.acts.length) CH.undone = (CH.undone || []).slice(undSent); // ces annulations ont été dites au coach
  if (res) { co.text = res.text || "C'est noté."; if (res.model && res.model !== AI_MODEL) co.by = res.model; }
  else if (R.acts.length) { co.text = ""; co.err = `${aiWhy(err)} Ce qui est listé est bien noté.`; }
  else { CH.view = CH.view.filter(x => x !== co); me.err = aiWhy(err); CH.seg = segBefore; } // rien n'est noté : on efface ce tour de la transcription, « Renvoyer » le rejoue proprement
  chatSave(); render(); chatScroll(true);
}

/* ---------- Écran Coach ---------- */
const chatFmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
function chatBubble(m) {
  if (m.r === "me") return `<div class="msg me">${m.re ? `<div class="quote">${esc(String(m.re.text).slice(0, 140))}</div>` : ""}<div class="bub">${chatFmt(m.text)}</div>${m.data ? `<div class="xs mut" style="text-align:right;margin-top:4px">+ données du bilan</div>` : ""}
    ${m.err ? `<div class="merr">${I.warn}<span class="grow">${esc(m.err)}</span><button class="pill" data-act="chatRetry" data-id="${esc(m.id)}">Renvoyer</button></div>` : ""}</div>`;
  const live = m.pending;
  return `<div class="msg co"><div class="bub" id="cb-${esc(m.id)}">${live ? chatLiveHTML() : m.text ? chatFmt(m.text) : ""}${m.err ? `<div class="merr" style="margin-top:${m.text ? 8 : 0}px">${I.warn}<span>${esc(m.err)}</span></div>` : ""}</div>
    ${m.acts?.length ? `<div class="rcpt ${m.undone ? "undone" : ""}"><div class="row" style="gap:8px;margin-bottom:6px"><span class="grow lbl" style="color:${m.undone ? "var(--mut)" : "var(--ok)"}">${m.undone ? "Annulé" : `${I.check} Noté dans l'app`}</span>${m.undone || live ? "" : `<button class="pill sm" data-act="chatUndo" data-id="${esc(m.id)}">Annuler</button>`}</div>
      ${m.acts.map(a => `<button class="ri" data-act="chatSee" data-k="${esc(a.k)}" data-t="${esc(a.tab)}"><span class="xs mut">${a.k === today() ? "Auj." : shortDate(a.k)}</span><span class="grow">${esc(a.txt)}</span></button>`).join("")}</div>` : ""}
    ${live ? "" : `<div class="mfoot"><span class="xs mut2">${new Date(m.t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}${m.by ? ` · relayé par ${esc(m.by)}` : ""}</span><button class="xs b mut" data-act="chatReply" data-id="${esc(m.id)}">Répondre</button></div>`}</div>`;
}
const chatLiveHTML = () => chatLive ? chatFmt(chatLive) : `<span class="typing"><i></i><i></i><i></i></span> <span class="sm mut">${esc(chatStep || "Le coach réfléchit…")}</span>`;
function chatPaint(id) { const el = document.getElementById("cb-" + id); if (el) { el.innerHTML = chatLiveHTML(); chatScroll(); } }
function chatScroll(force) { if (tab !== "coach") return; if (force || chatStick) requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight)); }
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, recOn = false, srOff = (() => { try { return localStorage.getItem("coach.sroff") === today(); } catch (e) { return false; } })();
function viewCoach() {
  if (!Host.sample?.api) return header("Coach", "Ton coach") + (Host.kind === "claude" ? `<button class="cta soft" data-act="askCoachOld">${I.spark} Demander au coach</button>` : aiCard() + `<div style="height:12px"></div>` + note("info", "Avec ta clé, le coach garde toute la conversation, se souvient de toi et remplit l'app quand tu lui racontes ta journée."));
  const c = aiCost(), V = CH.view; let lastDay = "";
  const thread = V.map(m => { const dk = appKey(m.t), sep = dk !== lastDay ? `<div class="dsep">${dk === today() ? "Aujourd'hui" : longDate(dk)}</div>` : ""; lastDay = dk; return sep + chatBubble(m); }).join("");
  const intro = `<div class="card"><div class="lbl">${AI_NAME} · effort moyen</div><p style="margin:8px 0 0;line-height:1.45">Raconte-lui ta journée comme tu parles, au clavier ou au micro : « ce matin 60 g d'avoine à 9 h, marché 40 min, séance dos, rowing 3 × 10 à 60 kg… ». <b>Il note tout dans l'app</b>, te pose les questions qui manquent, et suit la conversation d'un message à l'autre.</p></div>
    <div class="quick" style="flex-wrap:wrap;margin:0 0 12px;padding:0">${["Qu'est-ce qu'il me reste à manger aujourd'hui ?", "Bilan de ma semaine", "Je suis fatigué, j'adapte quoi ?"].map(q => `<button class="pill" data-act="chatQuick" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>`;
  const usd = v => v.toLocaleString("fr-FR", { style: "currency", currency: "USD", maximumFractionDigits: v < 10 ? 2 : 0 }), now = new Date(Date.now() - DAY_START * 36e5), dom = now.getDate(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const proj = dom >= 3 && c.usd > 0 ? c.usd / dom * dim : null, cut = proj > SPEND_CAP ? Math.ceil(SPEND_CAP / (c.usd / dom)) : null;
  const warn = cut && cut <= dim ? note("warn", `À ce rythme : environ ${usd(proj)} ce mois. Ta limite de ${SPEND_CAP} $ couperait l'IA vers le ${cut}. Regroupe ce que tu as à dire en un message : c'est le nombre de messages qui coûte.`) : "";
  return header(`Ce mois : ${usd(c.usd)}${proj ? ` · ~${usd(proj)} au rythme actuel` : ""}`, "Coach", `<button class="chip" data-act="coachMem">${small(I.book, 14)} Ce qu'il retient · ${MEM.length}</button>`)
    + warn + `<div class="chat">${V.length ? thread : intro}</div>`;
}
// La zone de saisie vit hors de l'écran redessiné : le clavier reste ouvert et le texte en cours n'est jamais perdu.
function composerSync() {
  const box = document.getElementById("composer"); if (!box) return;
  const on = tab === "coach" && !!Host.sample?.api && !locked;
  box.classList.toggle("show", on); document.body.classList.toggle("chatmode", on);
  if (!on) return;
  if (!document.getElementById("chatIn")) box.innerHTML = `<div id="qbar"></div><div class="say"><textarea id="chatIn" rows="1" enterkeyhint="send" aria-label="Message au coach"></textarea><span id="micSlot" style="display:contents"></span><button class="send" id="chatGo" data-act="chatSend" aria-label="Envoyer"></button></div>`;
  document.getElementById("qbar").innerHTML = chatReply ? `<div class="qbar"><span class="grow">Réponse à : ${esc(chatReply.text.replace(/\s+/g, " ").slice(0, 90))}${chatReply.text.length > 90 ? "…" : ""}</span><button class="round sm" data-act="chatReplyOff" aria-label="Ne plus répondre à ce message">×</button></div>` : "";
  document.getElementById("micSlot").innerHTML = SR && !srOff ? `<button class="send mic ${recOn ? "on" : ""}" data-act="chatMic" aria-label="${recOn ? "Arrêter la dictée" : "Dicter"}">${I.mic}</button>` : "";
  const btn = document.getElementById("chatGo"); btn.innerHTML = chatBusy ? '<span class="spin"></span>' : I.send; btn.classList.toggle("wait", chatBusy);
  document.getElementById("chatIn").placeholder = recOn ? "Je t'écoute…" : sel && cur() !== today() ? `Raconte le ${shortDate(cur())}…` : "Raconte ta journée…";
}
function memSheet() {
  sheet(`<h3>Ce que ton coach retient</h3><p class="sm mut" style="margin:-6px 2px 12px">En plus de tout ce qui est noté dans l'app. Il relit ces faits à chaque message. Dis-lui « retiens que… » ou « oublie que… ».</p>
  <div class="list">${MEM.length ? MEM.map(m => `<div class="item"><span class="grow sm">${esc(m.text)}</span><button class="round" style="height:34px;min-width:34px" data-act="memDel" data-id="${esc(m.id)}" aria-label="Oublier">×</button></div>`).join("") : `<div class="empty">Rien pour l'instant.</div>`}</div>
  ${S.prefs.train || S.prefs.bed || consOn(today()).length ? `<div class="lbl" style="margin:14px 2px 8px">Ton agenda en tient compte</div><div class="list">
    ${[["train", "Séance d'habitude à "], ["bed", "Coucher vers "]].filter(([f]) => S.prefs[f]).map(([f, l]) => `<div class="item"><span class="grow sm">${l}${hmTxt(S.prefs[f])}</span><button class="round" style="height:34px;min-width:34px" data-act="prefDel" data-f="${f}" aria-label="Oublier">×</button></div>`).join("")}
    ${consOn(today()).map(c => `<div class="item"><span class="grow sm">${esc(c.text)} : ${c.ex.map(n => exOf(n)?.alt ? `${esc(n)} → ${esc(exOf(n).alt)}` : `${esc(n)} à éviter`).join(", ")}<br><span class="xs mut">jusqu'au ${shortDate(c.until)}</span></span><button class="round" style="height:34px;min-width:34px" data-act="consDel" data-id="${esc(c.id)}" aria-label="Lever">×</button></div>`).join("")}</div>` : ""}
  <button class="cta soft sm" data-act="chatClear">Effacer la conversation</button><p class="xs mut" style="margin:8px 2px 0">Efface les messages. Tes données et ce qu'il retient restent.</p>`);
}
// keep = false (message envoyé) : on coupe sans laisser la fin de la dictée réécrire la zone de saisie.
function micStop(keep) { if (!rec) return; if (!keep) { rec.onresult = null; rec.onend = () => { recOn = false; composerSync(); }; }
  try { !keep && rec.abort ? rec.abort() : rec.stop(); } catch (e) { recOn = false; composerSync(); } }
function micToggle() {
  if (recOn) { micStop(true); return; }
  const off = msg => { srOff = true; recOn = false; try { localStorage.setItem("coach.sroff", today()); } catch (e) {} composerSync(); toast(msg); };
  try {
    rec = new SR(); rec.lang = "fr-FR"; rec.continuous = true; rec.interimResults = true;
    const box = document.getElementById("chatIn"), base = box && box.value.trim() ? box.value.trim() + " " : ""; let fin = "";
    rec.onresult = e => { const f = []; let mid = ""; for (let i = 0; i < e.results.length; i++) { const r = e.results[i], s = r[0].transcript.trim(); if (!s) continue; if (r.isFinal) f.push(s); else mid += (mid ? " " : "") + s; }
      fin = f.join(" "); const b = document.getElementById("chatIn"); if (b) { b.value = base + fin + (mid ? (fin ? " " : "") + mid : ""); b.style.height = "auto"; b.style.height = Math.min(160, b.scrollHeight) + "px"; } };
    // Refus du micro : on cache le bouton jusqu'au lendemain (un refus par erreur ne le supprime pas pour de bon). Coupure passagère (appel, réseau) : un simple message.
    rec.onerror = e => { if (/not-allowed|service-not-allowed/.test(e.error)) off("Dictée indisponible ici : touche le micro du clavier iPhone."); else if (/audio-capture|network/.test(e.error)) toast("Dictée coupée. Réessaie, ou touche le micro du clavier iPhone."); };
    rec.onend = () => { recOn = false; composerSync(); const b = document.getElementById("chatIn"); if (b && (base + fin).trim()) b.value = (base + fin).trim(); };
    rec.start(); recOn = true; composerSync();
  } catch (e) { off("Dictée indisponible ici : touche le micro du clavier iPhone."); }
}

/* ================= Garmin : ta montre remplit l'app toute seule ================= */
// API personnelle Garmin : officielle, gratuite, en lecture seule. Garmin refuse les appels venant d'un navigateur : un relais privé
// (fonction Supabase « coach-garmin », code dans relay/) fait l'aller-retour. La clé reste sur ce téléphone, hors sauvegarde ;
// le relais ne garde rien. Ce qui est reçu va dans S.gar (sauvegardé avec le reste) : d = jours, a = activités, w = pesées importées.
const GAR_URL = "https://otyavxlxfswmchnmtyno.supabase.co/functions/v1/coach-garmin", GARK = "coach.garmin";
const GAR_PAGE = "https://connect.garmin.com/app/settings/personalApiToken";
const garCfg = () => { const c = jget(GARK, null); return isObj(c) && typeof c.key === "string" && c.key ? c : null; };
const garOn = () => Host.kind !== "claude" && !!garCfg();
const G0 = () => { if (!isObj(S.gar)) S.gar = {}; const g = S.gar; for (const f of ["d", "a"]) if (!isObj(g[f])) g[f] = {}; if (!Array.isArray(g.w)) g.w = []; return g; };
const gDay = k => garOn() ? S.gar?.d?.[k] || null : null;
const gActs = k => garOn() && isObj(S.gar?.a) ? Object.values(S.gar.a).filter(a => a.k === k).sort((a, b) => tOrd(a.t) - tOrd(b.t)) : [];
const gN = v => { if (v == null || v === "" || typeof v === "boolean") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const gP = v => { const n = gN(v); return n != null && n > 0 ? n : null; };
const gI = v => { const n = gP(v); return n == null ? null : Math.round(n); };
const gClean = o => { for (const f in o) if (o[f] == null || o[f] === "") delete o[f]; return o; };
// Horodatage GMT : nombre en ms, ou texte ISO (sans fuseau = UTC). Converti à l'heure du téléphone.
function gTs(v) {
  if (typeof v === "string" && /^\d{11,14}$/.test(v.trim())) v = +v; // « en ms » écrit en texte
  if (typeof v === "number") return v > 0 ? v : NaN;
  const m = typeof v === "string" && v.trim().match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?(?:\.\d+)?\s*(Z|[+-]\d\d:?\d\d)?$/i); if (!m) return NaN;
  let t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (m[7] && !/z/i.test(m[7])) { const z = m[7].replace(":", ""); t -= (z[0] === "-" ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(3, 5)) * 60000; }
  return t;
}
// Horodatage « local » de Garmin : l'heure locale écrite comme si c'était de l'UTC.
const gLocHM = v => { if (typeof v === "string" && /^\d{11,14}$/.test(v.trim())) v = +v; if (typeof v === "number" && v > 0) { const d = new Date(v); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); } const m = typeof v === "string" && v.trim().match(/^\d{4}-\d\d-\d\d[T ](\d\d):(\d\d)/); return m ? m[1] + ":" + m[2] : null; };
const gHM = (gmt, loc) => { const t = gTs(gmt); return t > 0 ? hmOfTs(t) : gLocHM(loc); };
const hDur = s => { const m = Math.round(s / 60); return `${Math.floor(m / 60)} h ${pad(m % 60)}`; };
const GTY = { running: "Course", trail_running: "Trail", treadmill_running: "Course sur tapis", track_running: "Course sur piste", walking: "Marche", casual_walking: "Marche", speed_walking: "Marche rapide", hiking: "Randonnée",
  cycling: "Vélo", road_biking: "Vélo de route", mountain_biking: "VTT", gravel_cycling: "Gravel", indoor_cycling: "Vélo d'intérieur", e_bike_fitness: "Vélo électrique", lap_swimming: "Natation", open_water_swimming: "Natation en eau libre",
  strength_training: "Musculation", indoor_cardio: "Cardio", hiit: "HIIT", yoga: "Yoga", pilates: "Pilates", elliptical: "Elliptique", stair_climbing: "Escaliers", indoor_rowing: "Rameur", rowing: "Aviron",
  tennis: "Tennis", padel: "Padel", soccer: "Foot", basketball: "Basket", boxing: "Boxe", mixed_martial_arts: "Sports de combat", breathwork: "Respiration", fitness_equipment: "Fitness", other: "Activité" };
const gTy = a => GTY[a.ty] || (a.ty ? cap(a.ty.replace(/_/g, " ")) : "Activité");
const HRV_FR = { BALANCED: "équilibrée", UNBALANCED: "déséquilibrée", LOW: "basse", POOR: "faible" };
const STRESS_FR = { calm: "calme", balanced: "équilibré", stressful: "stressé", very_stressful: "très stressé" };
const garHas = r => isObj(r) && ((r.st || 0) > 0 || !!r.rhr || !!r.sl); // un jour où la montre a vraiment envoyé quelque chose
const GMISS = { days: "pas et journée", sleep: "sommeil", hrv: "VFC", acts: "activités", weight: "pesées" };

/* ---------- Ce que Garmin envoie (schéma officiel) → ce que l'app garde ---------- */
function garDayRec(x) {
  const mv = x.movement || {}, ca = x.calories || {}, hr = x.heartRate || {}, im = x.intensityMinutes || {}, st = x.stress || {}, bb = x.bodyBattery || {};
  const mo = gN(im.moderate), vi = gN(im.vigorous), sa = gN(st.avgLevel), bv = v => { const n = gN(v); return n != null && n >= 0 && n <= 100 ? Math.round(n) : null; };
  return gClean({ st: gN(mv.steps?.value) != null && mv.steps.value >= 0 ? Math.round(mv.steps.value) : null, sg: gI(mv.steps?.goal), dm: gI(mv.steps?.distanceInMeters), fl: gN(mv.floorsAscended?.value) != null ? Math.max(0, Math.round(mv.floorsAscended.value)) : null,
    kt: gI(ca.burnedTotal), ka: gN(ca.burnedActive) != null && ca.burnedActive >= 0 ? Math.round(ca.burnedActive) : null, kr: gI(ca.burnedResting), rhr: gI(hr.restingValue), hmx: gI(hr.maxValue),
    im: mo == null && vi == null ? null : Math.max(0, Math.round((mo || 0) + 2 * (vi || 0))), ig: gI(im.goal), // Garmin compte double une minute intense
    sa: sa != null && sa >= 0 ? Math.round(sa) : null, sq: typeof st.qualifier === "string" ? st.qualifier.toLowerCase().replace(/_awake$/, "") : null,
    bmin: bv(bb.minValue), bmax: bv(bb.maxValue), bnow: bv(bb.latestValue ?? bb.endOfDayValue), bch: bv(bb.chargedValue), bdr: bv(bb.drainedValue),
    lt: gLocHM(x.wellnessChronology?.endTimestampLocal) });
}
function garSleepRec(x) {
  const s = gN(x.sleepTimeSeconds); if (!s || s < 600) return null;
  const sc = isObj(x.sleepScores?.overall) ? x.sleepScores.overall : {};
  return gClean({ s: Math.round(s), d: gI(x.deepSleepSeconds), l: gI(x.lightSleepSeconds), r: gI(x.remSleepSeconds), a: gI(x.awakeSleepSeconds), n: gI(x.napTimeSeconds),
    sc: gI(sc.value), q: typeof sc.qualifierKey === "string" ? sc.qualifierKey : null,
    b: gHM(x.sleepStartTimestampGMT, x.sleepStartTimestampLocal), w: gHM(x.sleepEndTimestampGMT, x.sleepEndTimestampLocal), hr: gI(x.avgHeartRate), ac: gN(x.awakeCount), ss: gI(x.avgSleepStress) });
}
function garHrvRec(x) {
  const n = gI(x.lastNightAvg), s = typeof x.status === "string" ? x.status.toUpperCase() : null; if (n == null && !HRV_FR[s]) return null;
  return gClean({ n, w: gI(x.weeklyAvg), s, lo: gI(x.baseline?.balancedLow), hi: gI(x.baseline?.balancedUpper) });
}
function garActRec(a) {
  if (!isObj(a) || a.activityId == null) return null;
  const m = String(a.startTimeLocal || "").match(/^(\d{4}-\d\d-\d\d)[T ](\d\d):(\d\d)/); if (!m) return null;
  const cd = m[1], dur = gP(a.duration), dist = gP(a.distance);
  return gClean({ id: String(a.activityId), k: +m[2] < DAY_START ? addDays(cd, -1) : cd, cd, t: m[2] + ":" + m[3], ty: String(a.activityType?.typeKey || "").slice(0, 40), n: String(a.activityName || "").trim().slice(0, 60),
    min: dur ? Math.max(1, Math.round(dur / 60)) : null, km: dist && dist >= 50 ? Math.round(dist / 10) / 100 : null, kcal: gI(a.calories), hr: gI(a.averageHR), hmx: gI(a.maxHR), st: gI(a.steps),
    te: gP(a.aerobicTrainingEffect) ? Math.round(a.aerobicTrainingEffect * 10) / 10 : null, ld: gI(a.activityTrainingLoad), sets: gI(a.activeSets ?? a.totalSets), reps: gI(a.totalReps), bb: gN(a.differenceBodyBattery) });
}
function garMerge(j, from, to) {
  const g = G0(), arr = v => Array.isArray(v) ? v : [], ok = k => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= to, at = Date.now();
  let nw = 0;
  for (const x of arr(j.days?.data ?? j.days)) if (ok(x?.calendarDate)) { const k = x.calendarDate, o = g.d[k] || {}; g.d[k] = { ...garDayRec(x), ...(o.sl ? { sl: o.sl } : {}), ...(o.hv ? { hv: o.hv } : {}), u: at }; }
  for (const x of arr(j.sleep)) if (ok(x?.calendarDate)) { const s = garSleepRec(x); if (s) (g.d[x.calendarDate] ||= { u: at }).sl = s; }
  for (const x of arr(j.hrv?.hrvSummaries)) if (ok(x?.calendarDate)) { const h = garHrvRec(x); if (h) (g.d[x.calendarDate] ||= { u: at }).hv = h; }
  if (Array.isArray(j.acts)) {
    const seen = new Set();
    for (const a of j.acts) { const r = garActRec(a); if (r) { g.a[r.id] = r; seen.add(r.id); } }
    // Activité supprimée dans Garmin : retirée ici aussi (jours du milieu de la plage seulement, et liste complète).
    if (j.acts.length < 100) for (const id in g.a) { const a = g.a[id]; if (a.cd > from && a.cd < to && !seen.has(id)) delete g.a[id]; }
  }
  // Pesées de sa balance Garmin : la première de la journée (celle du matin), jamais par-dessus une pesée notée à la main,
  // jamais réimportée si tu l'as effacée ou corrigée dans l'app.
  const wd = Array.isArray(j.weight?.dailyWeightSummaries) ? j.weight.dailyWeightSummaries : null, got = new Map();
  for (const s of wd || []) {
    const k = s?.summaryDate; if (!ok(k)) continue;
    const ms = arr(s.allWeightMetrics).filter(isObj), list = ms.length ? ms : isObj(s.latestWeight) ? [s.latestWeight] : [];
    const tOf = x => { const t = gTs(x.timestampGMT ?? x.date); return Number.isFinite(t) ? t : Infinity; };
    const first = list.filter(x => gP(x.weight)).sort((a, b) => tOf(a) - tOf(b))[0];
    let kg = gP(first?.weight); if (!kg) continue; if (kg > 1000) kg /= 1000; kg = Math.round(kg * 10) / 10; // en grammes chez certains comptes
    if (kg >= 30 && kg <= 300) got.set(k, kg);
  }
  // Corrigée ou effacée dans Garmin Connect (quelqu'un d'autre sur la balance…) : suivie ici aussi, tant que tu n'y as pas touché dans l'app.
  // Effacée : seulement les jours du milieu de la plage relue, et la liste complète reçue.
  if (wd) for (const w of S.weights.filter(x => x.src === "garmin" && x.d > from && x.d < to)) { const kg = got.get(w.d);
    if (kg == null) { S.weights = S.weights.filter(x => x !== w); g.w = g.w.filter(x => x !== w.d); } else if (kg !== w.kg) w.kg = kg; }
  for (const [k, kg] of got) { if (k > today() || k < startKey() || g.w.includes(k) || S.weights.some(w => w.d === k)) continue; S.weights.push({ d: k, kg, src: "garmin" }); g.w.push(k); nw++; }
  const lim = addDays(to, -400);
  for (const k in g.d) if (k < lim) delete g.d[k];
  for (const id in g.a) if (!(g.a[id].cd >= lim)) delete g.a[id];
  g.w = g.w.filter(k => k >= lim);
  return nw;
}

/* ---------- Synchro : à l'ouverture, au retour, toutes les 5 min, avant de parler au coach ---------- */
let garP = null, garNext = 0;
function garSync(force) {
  if (garP) return garP;
  const c = garCfg();
  if (!c || Host.kind === "claude" || (!force && Date.now() < garNext)) return Promise.resolve(null);
  garP = (async () => {
    try {
      // Jours de Garmin = jours du calendrier. Chaque lecture (pas, sommeil, VFC, activités, pesées) a son propre repère :
      // une lecture ratée est reprise à la synchro suivante. Et on relit toujours au moins 7 jours, car la montre envoie parfois
      // plusieurs jours d'un coup, en retard.
      const to = keyOf(new Date()), min = addDays(to, -27), tos = isObj(S.gar?.tos) ? S.gar.tos : {}, marks = Object.keys(GMISS).map(n => tos[n]);
      let from = marks.every(m => typeof m === "string" && m <= to) ? addDays(marks.sort()[0], -2) : min;
      if (from > addDays(to, -6)) from = addDays(to, -6);
      // Montre muette quelques jours (oubliée, Bluetooth coupé) : elle envoie tout d'un coup plus tard. On relit donc depuis le dernier
      // jour où elle a vraiment envoyé quelque chose (27 jours au plus) : jamais de trou dans tes pas, ton sommeil, tes pesées.
      const last = Object.keys(S.gar?.d || {}).filter(k => k <= to && garHas(S.gar.d[k])).sort().pop(); if (last && addDays(last, -1) < from) from = addDays(last, -1);
      if (from < min) from = min;
      const tokOk = !!c.token && (+c.exp || 0) - Date.now() > 3600e3;
      const call = async withKey => {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 30000);
        try {
          const r = await fetch(GAR_URL, { method: "POST", cache: "no-store", signal: ctl.signal, headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...(withKey ? { key: c.key } : {}), ...(c.token ? { token: c.token } : {}), from, to }) });
          let j = null; try { j = await r.json(); } catch (e) {}
          return { st: r.status, j: isObj(j) ? j : {} };
        } finally { clearTimeout(tm); }
      };
      let r;
      try { r = await call(!tokOk); if (r.st === 401 && tokOk) r = await call(true); } catch (e) { r = { st: 0, j: {} }; }
      if (garCfg()?.key !== c.key) return { gone: true }; // clé retirée ou changée pendant ce temps : ce résultat ne compte plus
      const g = G0();
      if (r.st === 200 && r.j.ok) {
        jset(GARK, { key: c.key, token: typeof r.j.token === "string" ? r.j.token : "", exp: +r.j.exp || 0 });
        const nw = garMerge(r.j, from, to), errs = isObj(r.j.errs) ? r.j.errs : {};
        g.tos = { ...(isObj(g.tos) ? g.tos : {}) }; for (const n in GMISS) if (!(n in errs)) g.tos[n] = to;
        Object.assign(g, { at: Date.now(), to, err: "", miss: Object.keys(errs).filter(x => GMISS[x]) });
        garNext = Date.now() + 3 * 60000; save();
        return { ok: true, nw };
      }
      const err = r.st === 401 && /^(key|token)$/.test(r.j.error) ? "key" : r.st === 429 ? "rate" : r.st === 0 ? "net" : "garmin";
      g.err = err; g.errAt = Date.now(); garNext = Date.now() + { key: 60, rate: 15, net: 2, garmin: 5 }[err] * 60000; save();
      return { ok: false, err };
    } catch (e) { return { ok: false, err: "garmin" }; }
  })().then(res => { garP = null; garAfter(res); return res; });
  return garP;
}
function garAfter(res) {
  if (!res || res.gone) { garPaint(); return; }
  const ae = document.activeElement, typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
  // Nouvelle pesée : tout l'écran change (habitude, score, courbe). Sinon seules les cartes de la montre sont redessinées.
  if (res.nw && !typing && !chatBusy && tab !== "coach" && !document.getElementById("sheet").classList.contains("show")) render(); else garPaint();
}
function garPaint() {
  memo = null;
  const ae = document.activeElement;
  for (const [id, f] of [["garToday", () => garTodayCard(cur())], ["dayHero", () => dayHero(cur())], ["garTrack", garTrackCard], ["garCard", garSetCard]]) {
    const el = document.getElementById(id); if (!el || (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && el.contains(ae))) continue;
    const tp = document.createElement("template"); tp.innerHTML = f().trim(); const n = tp.content.firstElementChild; if (n) { el.replaceWith(n); ringsGo(n); }
  }
  celebrate();
}
function garErrTxt(e) {
  return { key: "Garmin refuse ta clé : elle a expiré ou a été supprimée. Crée-en une nouvelle et colle-la dans Réglages.", rate: "Garmin limite les lectures pour l'instant. Nouvel essai tout seul dans 15 minutes.",
    net: "Pas de réseau, ou le relais ne répond pas. Nouvel essai tout seul.", garmin: "Garmin ne répond pas pour l'instant. Nouvel essai tout seul dans quelques minutes." }[e] || "Lecture de la montre impossible pour l'instant.";
}
const agoTxt = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 24 * 60 ? `il y a ${plural(Math.round(m / 60), "heure")}` : `le ${shortDate(keyOf(new Date(ts)))} à ${hmTxt(hmOfTs(ts))}`; };

/* ---------- Lecture : normales, moyennes, récupération ---------- */
const gVal = (r, f) => !r ? null : f === "sl" ? r.sl?.s ?? null : f === "hv" ? r.hv?.n ?? null : r[f] ?? null;
function garStat(from, to, f) { let s = 0, n = 0; if (isObj(S.gar?.d)) for (let k = from; k <= to; k = addDays(k, 1)) { const v = gVal(S.gar.d[k], f); if (v > 0) { s += v; n++; } } return { v: n ? s / n : null, n }; }
// Ta normale : médiane des 28 jours d'avant (7 valeurs au moins).
function garBase(k, f) { return M("gb" + f + k, () => { const v = []; for (let i = 1; i <= 28; i++) { const x = gVal(S.gar?.d?.[addDays(k, -i)], f); if (x > 0) v.push(x); } if (v.length < 7) return null; v.sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }); }
// Récup du jour : sommeil, VFC, FC au repos par rapport à ta normale, Body Battery au réveil. Deux signaux au moins pour juger.
function garRecovery(k) { return M("grec" + k, () => {
  const r = gDay(k); if (!r) return null;
  let pts = 0, n = 0; const why = [], sig = (lvl, t) => { n++; pts += lvl; if (lvl) why.push(t); };
  if (r.sl?.s) sig(r.sl.s < 6 * 3600 ? 2 : r.sl.s < 7 * 3600 ? 1 : 0, `sommeil ${hDur(r.sl.s)}`);
  if (HRV_FR[r.hv?.s]) sig(/LOW|POOR/.test(r.hv.s) ? 2 : r.hv.s === "UNBALANCED" ? 1 : 0, `VFC ${HRV_FR[r.hv.s]}`);
  const b = garBase(k, "rhr"); if (r.rhr && b) sig(r.rhr >= b + 5 ? 2 : r.rhr >= b + 3 ? 1 : 0, `FC au repos ${r.rhr} au lieu de ${Math.round(b)}`);
  // Le maximum du jour n'est le niveau du réveil qu'une fois la montre synchronisée après le lever.
  if (r.bmax != null && (k < today() || (r.sl?.w && r.lt && hm(r.lt) >= hm(r.sl.w)))) sig(r.bmax < 40 ? 2 : r.bmax < 60 ? 1 : 0, `Body Battery ${r.bmax} au réveil`);
  if (n < 2) return null;
  return { lvl: pts >= 3 ? 0 : pts >= 1 ? 1 : 2, why, n };
}); }
const RECT = ["Récup faible", "Récup moyenne", "Bien récupéré"];
function garAdvice(rc, k) {
  if (k !== today()) return "";
  const s = sessionFor(k), todo = s.pd && !s.done && !s.rest;
  return [todo ? "Fais ta séance, mais choisis « Vidé » au départ : tu gardes ta réserve. Ce soir, couche-toi tôt." : "Priorité au sommeil ce soir : couche-toi tôt.",
    todo ? "Séance normale, sans forcer de record si ça tire." : "Garde ton heure de coucher ce soir.",
    todo ? "Feu vert : séance normale, vise le haut de tes fourchettes." : "Feu vert."][rc.lvl];
}
// Régularité du coucher sur les dernières nuits (heure moyenne, écart moyen).
function garBed(to, n = 7) {
  const v = []; for (let i = 0; i < n; i++) { const b = S.gar?.d?.[addDays(to, -i)]?.sl?.b; if (b) { let m = hm(b); if (m < 12 * 60) m += 1440; v.push(m); } }
  if (v.length < 3) return null;
  const avg = sum(v, x => x) / v.length, a = Math.round(avg) % 1440;
  return { avg: pad(Math.floor(a / 60)) + ":" + pad(a % 60), dev: Math.round(sum(v, x => Math.abs(x - avg)) / v.length), n: v.length };
}
function garWeekIM(k) { let im = 0, ig = null; for (let d = monday(k); d <= k; d = addDays(d, 1)) { const x = S.gar?.d?.[d]; if (x?.im) im += x.im; if (x?.ig) ig = x.ig; } return { im, ig: ig || 150 }; }
function garPeriod(from, end) {
  if (!garOn()) return null;
  const t = today(), yEnd = end >= t ? addDays(t, -1) : end; // le jour en cours n'est pas fini : pas et dépense comptés à partir d'hier
  const st = garStat(from, yEnd, "st"), sl = garStat(from, end, "sl"), rhr = garStat(from, end, "rhr"), hv = garStat(from, end, "hv"), ka = garStat(from, yEnd, "ka");
  let nAct = 0, im = 0; for (const a of Object.values(S.gar?.a || {})) if (a.k >= from && a.k <= end && a.ty !== "strength_training") nAct++;
  for (let k = from; k <= end; k = addDays(k, 1)) im += S.gar?.d?.[k]?.im || 0;
  if (!st.n && !sl.n && !rhr.n && !nAct) return null;
  return { st, sl, rhr, hv, ka, nAct, im };
}

/* ---------- Cartes ---------- */
const garBtn = () => `<button class="round sm" data-act="garSync" aria-label="Mettre à jour depuis la montre">${garP ? '<span class="spin"></span>' : I.sync}</button>`;
function garActsHTML(acts) {
  return acts.length ? `<div class="list" style="margin:12px 0 0">${acts.map(a => `<div class="item"><span class="grow"><span class="b">${esc(a.n || gTy(a))}</span><span class="sm mut" style="display:block">${esc([hmTxt(a.t), a.n && a.n !== gTy(a) ? gTy(a) : "", a.min ? a.min + " min" : "", a.km ? fmt(a.km, 2) + " km" : "", a.kcal ? int(a.kcal) + " kcal" : "", a.hr ? "FC moy. " + a.hr : "", a.sets ? plural(a.sets, "série") : "", a.te ? "effet " + fmt(a.te) : ""].filter(Boolean).join(" · "))}</span></span><span class="xs mut">montre</span></div>`).join("")}</div>` : "";
}
function garTodayCard(k) {
  const none = `<div id="garToday"></div>`;
  if (Host.kind === "claude" || locked) return none;
  if (!garCfg()) return S.ui.garHide || k !== today() ? none : `<div class="card tight" id="garToday"><div class="row" style="gap:12px"><span class="gico">${I.watch}</span><div class="grow"><div class="b">Branche ta montre Garmin</div><div class="xs mut" style="margin-top:2px">Pas, sommeil, récup, activités et pesées arrivent tout seuls. 2 minutes à régler.</div></div></div>
    <div class="row" style="gap:8px;margin-top:12px"><button class="cta acc sm" data-act="garSetup">Brancher</button><button class="cta soft sm" data-act="garLater">Plus tard</button></div></div>`;
  const g = S.gar || {}, r = gDay(k), acts = gActs(k), p = k !== today();
  const err = g.err && !p && (g.err === "key" || !g.at || Date.now() - g.at > 6 * 3600e3) ? note("warn", garErrTxt(g.err)) : "";
  const head = `<div class="row" style="justify-content:space-between;margin-bottom:8px"><div class="lbl">${p ? "Ta montre ce jour-là" : `Ta montre${r?.lt ? ` · à ${hmTxt(r.lt)}` : ""}`}</div>${p ? "" : garBtn()}</div>`;
  if (!r && !acts.length) return `<div class="card" id="garToday">${head}<div class="sm mut">${!g.at && !g.err ? "Première lecture de ta montre…" : p ? "Rien reçu de la montre ce jour-là." : "Rien reçu pour aujourd'hui. Ouvre l'app Garmin Connect : ta montre se synchronise, puis reviens ici."}</div>${err ? `<div style="height:10px"></div>${err}` : ""}</div>`;
  const rb = garBase(k, "rhr"), sl = r?.sl, hv = r?.hv, rc = garRecovery(k), wi = garWeekIM(k), adv = rc ? garAdvice(rc, k) : "";
  // Les pas sont déjà dans l'anneau du jour : ici une ligne, puis le verdict de récup et les 6 chiffres de la nuit.
  const sub = [r?.st != null ? `<b>${int(r.st)}</b> pas` : "", r?.sg ? `objectif ${int(r.sg)}` : "", r?.dm ? fmt(r.dm / 1000) + " km" : "", r?.fl ? plural(r.fl, "étage") : "", p ? "" : `<b>${wi.im}</b>/${wi.ig} min intensives cette semaine`].filter(Boolean).join(" · ");
  const cells = [
    [sl?.s ? hDur(sl.s) : "—", "Sommeil", sl?.sc ? `score ${sl.sc}` : ""],
    [!p && r?.bnow != null ? r.bnow : r?.bmax ?? "—", "Body Battery", !p && r?.bnow != null ? (r.bmax != null ? `max ${r.bmax}` : "") : "max du jour"],
    [r?.rhr ? `${r.rhr}<small> bpm</small>` : "—", "FC au repos", r?.rhr && rb ? `normale ${Math.round(rb)}` : ""],
    [hv?.n ? `${hv.n}<small> ms</small>` : "—", "VFC de la nuit", HRV_FR[hv?.s] || ""],
    [r?.sa != null ? r.sa : "—", "Stress moyen", STRESS_FR[r?.sq] || ""],
    [r?.kt ? int(r.kt) : "—", "kcal brûlées", r?.ka != null ? `${int(r.ka)} actives` : ""]];
  return `<div class="card" id="garToday">${head}
    ${rc ? `<div class="verd l${rc.lvl}"><i></i><div><b>${RECT[rc.lvl]}</b>${rc.why.length ? `<span class="sm"> · ${esc(rc.why.join(", "))}</span>` : ""}${adv ? `<div class="sm" style="color:var(--ink);opacity:.9;margin-top:3px">${adv}</div>` : ""}</div></div>` : ""}
    ${sub ? `<div class="gsub">${sub}</div>` : ""}
    <div class="kgrid">${cells.map(([v, l, x]) => `<div><div class="num">${v}</div><div class="xs mut" style="font-weight:600">${l}</div>${x ? `<div class="xs mut">${x}</div>` : ""}</div>`).join("")}</div>
    ${err ? `<div style="height:10px"></div>${err}` : ""}${garActsHTML(acts)}</div>`;
}
function garTrackCard() {
  if (!garOn() || !Object.keys(S.gar?.d || {}).length) return `<div id="garTrack"></div>`;
  const t = today(), y = addDays(t, -1), d = S.gar.d, days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13)), lab = days.map(k => String(dOf(k).getDate()));
  const st = garStat(addDays(y, -6), y, "st"), st0 = garStat(addDays(y, -13), addDays(y, -7), "st"), sl = garStat(addDays(t, -6), t, "sl"), sl0 = garStat(addDays(t, -13), addDays(t, -7), "sl");
  const rh = garStat(addDays(t, -6), t, "rhr"), rh0 = garStat(addDays(t, -13), addDays(t, -7), "rhr"), hv = garStat(addDays(t, -6), t, "hv"), hv0 = garStat(addDays(t, -13), addDays(t, -7), "hv");
  const ka = garStat(addDays(y, -6), y, "ka"), wi = garWeekIM(t), bed = garBed(t), sg = days.map(k => d[k]?.sg).filter(Boolean).pop() || 10000;
  const dl = (a, b, f, up) => a.v != null && b.v != null && Math.abs(a.v - b.v) >= (f === "sl" ? 300 : f === "st" ? 100 : 1) ? `<div class="xs" style="color:${(a.v > b.v) === up ? "var(--ok)" : "var(--warn)"}">${a.v > b.v ? "+" : "−"}${f === "sl" ? Math.round(Math.abs(a.v - b.v) / 60) + " min" : int(Math.abs(a.v - b.v))}</div>` : "";
  const cells = [[st.v != null ? int(st.v) : "—", "pas / jour", dl(st, st0, "st", true)], [sl.v != null ? hDur(sl.v) : "—", "sommeil / nuit", dl(sl, sl0, "sl", true)], [rh.v != null ? `${Math.round(rh.v)}<small> bpm</small>` : "—", "FC au repos", dl(rh, rh0, "rhr", false)],
    [hv.v != null ? `${Math.round(hv.v)}<small> ms</small>` : "—", "VFC", dl(hv, hv0, "hv", true)], [ka.v != null ? int(ka.v) : "—", "kcal actives / jour", ""], [`${wi.im}<small>/${wi.ig}</small>`, "min intensives, semaine", ""]];
  const coucher = PLAN.habits.some(h => /coucher/i.test(h.label));
  return `<div class="card" id="garTrack"><div class="row" style="justify-content:space-between;margin-bottom:12px"><div class="b">Montre · 7 derniers jours</div><span class="xs mut">écart vs 7 jours d'avant</span></div>
    <div class="kgrid" style="border-top:0;padding-top:0">${cells.map(([v, l, x]) => `<div><div class="num">${v}</div><div class="xs mut">${l}</div>${x}</div>`).join("")}</div>
    <div class="lbl" style="margin:16px 0 6px">Pas · 14 jours <span style="font-weight:500">· pointillés : objectif ${int(sg)}</span></div>${bars(days.map(k => d[k]?.st || 0), lab, "#6AAE2A", { goal: sg })}
    <div class="lbl" style="margin:14px 0 6px">Sommeil · 14 nuits <span style="font-weight:500">· pointillés : 7 h</span></div>${bars(days.map(k => d[k]?.sl?.s ? round2(d[k].sl.s / 3600) : 0), lab, "#9A84F5", { goal: 7 })}
    ${bed ? `<p class="xs mut" style="margin-top:8px">Coucher moyen ${hmTxt(bed.avg)}, écart moyen ${bed.dev} min sur ${bed.n} nuits. ${bed.dev <= 30 ? "Régulier : continue." : coucher ? "Ton plan veut un coucher fixe : vise moins de 30 min d'écart." : "Un coucher plus régulier aide la récup."}</p>` : ""}</div>`;
}
function garSetCard() {
  if (Host.kind === "claude") return `<div id="garCard"></div>`;
  const c = garCfg(), g = S.gar || {}, keyIn = ph => `<div class="say" style="margin-top:10px"><input id="garKeyIn" type="password" placeholder="${ph}" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="Clé Garmin"><button class="send" data-act="garSave" aria-label="Brancher la montre">${garP ? '<span class="spin"></span>' : I.send}</button></div>`;
  if (!c) return `<div class="card tight" id="garCard"><div class="lbl">Montre Garmin</div><div class="b" style="margin-top:2px">Brancher ta montre</div>
    <div class="sm" style="margin-top:4px">Pas, sommeil, VFC, FC au repos, Body Battery, stress, dépense, activités et pesées de ta balance Garmin arrivent tout seuls. Lecture seule : rien n'est modifié chez Garmin.</div>
    <ol class="steps sm"><li>Ouvre <a href="${GAR_PAGE}" target="_blank" rel="noopener">la page « Clé API personnelle »</a> de Garmin Connect et connecte-toi.</li><li>Touche « Créer une clé », accepte les conditions et choisis <b>1 an</b>. Copie la clé : Garmin ne la montre qu'une fois.</li><li>Colle-la ici.</li></ol>
    ${keyIn("Ta clé Garmin")}<div class="xs mut" style="margin-top:8px">La clé reste sur ce téléphone, hors sauvegarde. Elle passe par ton relais privé, qui ne garde rien.</div></div>`;
  const nd = Object.keys(g.d || {}).length, na = Object.keys(g.a || {}).length, nw = (g.w || []).length;
  return `<div class="card tight" id="garCard"><div class="lbl">Montre Garmin</div><div class="b" style="margin-top:2px">${g.err === "key" ? "Clé refusée" : "Branchée"}</div>
    <div class="sm" style="margin-top:4px">${g.at ? `Dernière lecture ${agoTxt(g.at)} : ${plural(nd, "jour")}, ${plural(na, "activité")}${nw ? `, ${plural(nw, "pesée importée", "pesées importées")}` : ""}.` : garP ? "Première lecture en cours…" : "Pas encore lue."}${g.miss?.length ? ` Pas reçu cette fois : ${g.miss.map(x => GMISS[x]).join(", ")}.` : ""}</div>
    ${g.err ? `<div style="height:10px"></div>${note("warn", garErrTxt(g.err))}` : ""}
    ${g.err === "key" ? `${keyIn("Nouvelle clé Garmin")}<div class="xs mut" style="margin-top:6px"><a href="${GAR_PAGE}" target="_blank" rel="noopener">Créer une nouvelle clé</a>, durée 1 an.</div>` : ""}
    <div class="row" style="gap:8px;margin-top:10px"><button class="cta soft sm" data-act="garSync">${garP ? '<span class="spin"></span>' : "Mettre à jour"}</button><button class="cta soft sm" data-act="garDel">Retirer</button></div>
    <div class="xs mut" style="margin-top:8px">Les chiffres sont ceux de ta dernière synchro montre → Garmin Connect : ouvre l'app Garmin Connect pour la forcer. La clé reste sur ce téléphone, hors sauvegarde ; Garmin te prévient par e-mail avant son expiration.</div></div>`;
}
function garFormNote() {
  const rc = garRecovery(today()); if (!rc) return "";
  return `<div style="height:12px"></div>${note(rc.lvl === 2 ? "ok" : rc.lvl === 1 ? "info" : "warn", `<span>Ta montre : <b>${RECT[rc.lvl].toLowerCase()}</b>${rc.why.length ? ` (${esc(rc.why.join(", "))})` : ""}. ${["Choisis plutôt « Vidé ».", "« Normal », sans forcer de record.", "Tu peux viser « En forme » si tu le sens."][rc.lvl]}</span>`, I.watch)}`;
}

/* ---------- Pour le coach et les bilans ---------- */
function garLine(k) {
  const r = gDay(k), acts = gActs(k); if (!r && !acts.length) return "";
  const P = [], b = garBase(k, "rhr"), rc = garRecovery(k);
  if (r?.st != null) P.push(`${int(r.st)} pas${r.sg ? ` (objectif ${int(r.sg)})` : ""}`);
  if (r?.sl?.s) P.push(`sommeil ${hDur(r.sl.s)}${r.sl.sc ? ` score ${r.sl.sc}` : ""}${r.sl.b && r.sl.w ? ` de ${r.sl.b} à ${r.sl.w}` : ""}${r.sl.d ? `, profond ${hDur(r.sl.d)}` : ""}${r.sl.r ? `, paradoxal ${hDur(r.sl.r)}` : ""}${r.sl.ac ? `, ${plural(r.sl.ac, "réveil")}` : ""}`);
  if (r?.hv?.n) P.push(`VFC ${r.hv.n} ms${HRV_FR[r.hv.s] ? ` (${HRV_FR[r.hv.s]})` : ""}`);
  if (r?.rhr) P.push(`FC au repos ${r.rhr}${b ? ` (sa normale ${Math.round(b)})` : ""}`);
  if (r?.bmax != null) P.push(`Body Battery max ${r.bmax}${k === today() && r.bnow != null ? `, maintenant ${r.bnow}` : ""}`);
  if (r?.sa != null) P.push(`stress moyen ${r.sa}`);
  if (r?.im) P.push(`${r.im} min intensives`);
  if (r?.kt) P.push(`dépense ${int(r.kt)} kcal dont ${int(r.ka || 0)} actives (indicatif)`);
  if (rc) P.push(`récup ${["faible", "moyenne", "bonne"][rc.lvl]}`);
  const L = [`Montre${r?.lt && k === today() ? ` (synchronisée jusqu'à ${r.lt})` : ""} : ${P.join(", ") || "rien de mesuré"}.`];
  if (acts.length) L.push(`Activités enregistrées par la montre (déjà dans l'app) : ${acts.map(a => [a.t, a.n || gTy(a), a.n && a.n !== gTy(a) ? `(${gTy(a)})` : "", a.min ? a.min + " min" : "", a.km ? fmt(a.km, 2) + " km" : "", a.kcal ? int(a.kcal) + " kcal" : "", a.hr ? "FC moy. " + a.hr : "", a.sets ? plural(a.sets, "série") : ""].filter(Boolean).join(" ")).join(" ; ")}.`);
  return L.join("\n");
}
function garProgress() {
  if (!garOn() || !S.gar?.at) return "";
  const t = today(), y = addDays(t, -1), st = garStat(addDays(y, -6), y, "st"), st0 = garStat(addDays(y, -13), addDays(y, -7), "st"), sl = garStat(addDays(t, -6), t, "sl");
  const rh = garStat(addDays(t, -6), t, "rhr"), hv = garStat(addDays(t, -6), t, "hv"), b = garBase(t, "rhr"), bed = garBed(t), wi = garWeekIM(t);
  const P = [st.v != null ? `${int(st.v)} pas/jour${st0.v != null ? ` (7 jours d'avant : ${int(st0.v)})` : ""}` : "", sl.v != null ? `sommeil ${hDur(sl.v)} par nuit` : "", rh.v != null ? `FC au repos ${Math.round(rh.v)}${b ? ` (normale ${Math.round(b)})` : ""}` : "",
    hv.v != null ? `VFC ${Math.round(hv.v)} ms` : "", bed ? `coucher moyen ${bed.avg} ± ${bed.dev} min` : "", `${wi.im}/${wi.ig} min intensives cette semaine`].filter(Boolean);
  return `Montre, 7 derniers jours : ${P.join(", ")}. Dernière lecture ${agoTxt(S.gar.at)}.`;
}
const garWeekTxt = k => { const r = gDay(k); return r ? [r.st != null ? `${int(r.st)} pas` : "", r.sl?.s ? `sommeil ${hDur(r.sl.s)}` : ""].filter(Boolean).map(x => ", " + x).join("") : ""; };

/* ================= Actions ================= */
/* ================= Notifications : le coach te prévient au bon moment ================= */
// L'app calcule elle-même les notifications des 4 prochains jours (matin, repas, séance, soir) et les chiffre pour CE téléphone
// (Web Push, RFC 8291). Le relais « coach-push » ne garde que ce texte chiffré et l'heure d'envoi : il ne peut pas le lire.
// Chaque changement noté refait le planning 4 s après. Le service worker ajuste au dernier moment : ta récup du matin (montre),
// la pesée déjà arrivée, et une séance pas notée qui décale la suite.
const PUSH_URL = "https://otyavxlxfswmchnmtyno.supabase.co/functions/v1/coach-push", PUSHK = "coach.push", PUSH_DAYS = 4;
const NKIND = [["matin", "Le matin", "Ta journée : séance, objectif, pesée. Récup basse : il te le dit."], ["repas", "Les repas", "10 min avant, avec les quantités du jour."],
  ["seance", "La séance", "30 min avant. Récup basse : version prudente."], ["soir", "Le soir", "30 min avant le coucher : ce qu'il reste à noter."]];
const pget = () => { const p = jget(PUSHK, null); return isObj(p) ? p : {}; };
const pset = p => jset(PUSHK, p);
const pushCan = () => Host.kind !== "claude" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const pushPerm = () => { try { return Notification.permission; } catch (e) { return "default"; } };
const nOff = () => { const o = pget().off; return Array.isArray(o) ? o.filter(x => typeof x === "string") : []; };
const pushReady = () => pushCan() && !!pget().on && pushPerm() === "granted";

/* ---------- Chiffrement Web Push (RFC 8291, aes128gcm) : seul ce téléphone peut lire ---------- */
const wpB64 = b => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const wpUn = s => { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); s += "=".repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const wpCat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function wpHkdf(salt, ikm, info, n) { const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]); return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8)); }
async function wpEncrypt(p256dh, auth, text) {
  const C = crypto.subtle, te = new TextEncoder(), ua = wpUn(p256dh), kp = await C.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await C.exportKey("raw", kp.publicKey)), uk = await C.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ikm = await wpHkdf(wpUn(auth), new Uint8Array(await C.deriveBits({ name: "ECDH", public: uk }, kp.privateKey, 256)), wpCat(te.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16)), cek = await wpHkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), iv = await wpHkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const ct = new Uint8Array(await C.encrypt({ name: "AES-GCM", iv }, await C.importKey("raw", cek, "AES-GCM", false, ["encrypt"]), wpCat(te.encode(text), new Uint8Array([2]))));
  return wpB64(wpCat(salt, new Uint8Array([0, 0, 16, 0, 65]), as, ct));
}
const sha256hex = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, "0")).join("");

/* ---------- Ce que lit le service worker (IndexedDB « coach-sw ») ---------- */
const KV = { p: null,
  db() { return this.p ||= new Promise((ok, ko) => { const r = indexedDB.open("coach-sw", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); KV.p = null; }; d.onclose = () => { KV.p = null; }; ok(d); }; r.onerror = () => { KV.p = null; ko(r.error); }; }); },
  async set(k, v) { const d = await this.db(); return new Promise((ok, ko) => { try { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => ok(); t.onerror = t.onabort = () => ko(t.error); } catch (e) { KV.p = null; ko(e); } }); } };
// Séances notées (pour « une séance pas notée décale la suite ») et la clé Garmin (pour la récup du matin), rien d'autre.
async function mirrorSet() {
  const t0 = today(), done = [], c = garCfg(), off = new Set(nOff());
  for (let i = -PUSH_DAYS; i <= PUSH_DAYS; i++) { const j = addDays(t0, i); if (peek(j).workout) done.push(j); }
  const gk = c && garOn() && (!off.has("matin") || !off.has("seance")) ? { key: c.key, token: c.token || "", exp: +c.exp || 0 } : null;
  await KV.set("mirror", { at: Date.now(), done, gk });
}

/* ---------- Le planning : ce qui part, et quand ---------- */
// Instant d'une heure HH:MM du jour k de l'app (après minuit : le lendemain), changement d'heure compris.
const atOf = (k, t) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 0, tOrd(t)).getTime(); };
const relDay = (from, k) => { const n = diffDays(from, k); return n === 0 ? "aujourd'hui" : n === 1 ? "demain" : n === -1 ? "hier" : dOf(k).toLocaleDateString("fr-FR", { weekday: "long" }); };
const low1 = s => s ? s.charAt(0).toLowerCase() + s.slice(1) : "";
const appKey = at => { const d = new Date(at); if (d.getHours() < DAY_START) d.setDate(d.getDate() - 1); return keyOf(d); };
const whenTxt = at => { const d = new Date(at); return `${relDay(today(), appKey(at))} à ${hmTxt(pad(d.getHours()) + ":" + pad(d.getMinutes()))}`; };
// Réveil habituel d'après la montre : médiane des 14 dernières nuits, semaine et week-end à part (3 nuits au moins, sinon toutes).
function wakeOf(k) { return M("wk" + k, () => {
  if (!garOn()) return null; const we = j => dow(j) === 0 || dow(j) === 6, all = [], same = [];
  for (let i = 0; i < 14; i++) { const j = addDays(today(), -i), w = S.gar?.d?.[j]?.sl?.w; if (!w) continue; const m = hm(w); if (m < 180 || m > 840) continue; all.push(m); if (we(j) === we(k)) same.push(m); }
  const v = same.length >= 3 ? same : all.length >= 3 ? all : null; if (!v) return null; v.sort((a, b) => a - b); return v[v.length >> 1];
}); }
// Coucher : ton heure fixe, sinon ta moyenne des 7 dernières nuits (montre).
const bedOf = k => { if (S.prefs.bed) return { t: S.prefs.bed, src: "pref" }; const g = garBed(addDays(k < today() ? k : today(), -1)); return g ? { t: g.avg, src: "gar" } : null; };
const depTxt = (k, dep) => dep.length === 1 ? `Ta séance ${relDay(k, dep[0]) === "hier" ? "d'hier" : "de " + relDay(k, dep[0])} n'est pas notée` : `${dep.length} séances ne sont pas notées`;
const fillWhy = (s, why) => s.replace(" ({why})", why.length ? ` (${why.join(", ")})` : "");
// Récup du jour (montre) : connue maintenant, elle est écrite dans le texte ; sinon le service worker la lit au moment d'envoyer.
function recFields(k, train, pd, kind) {
  const t0 = today(), rc = k === t0 ? garRecovery(k) : null;
  const rt = kind === "seance" ? [`${pd.name} dans 30 min · en prudent`, "", ""] : train ? [`Récup faible : ${pd.name} en prudent`, "", ""] : ["Aujourd'hui : repos, récup faible", "", ""];
  const rb = kind === "seance" ? ["Récup faible ({why}) : choisis « Vidé » au départ, garde ta réserve.", "", ""]
    : train ? ["Récup faible ({why}) : choisis « Vidé » au départ, garde ta réserve. Couche-toi tôt ce soir.", "Récup moyenne ({why}) : séance normale, sans forcer de record.", "Bien récupéré : vise le haut de tes fourchettes."]
    : ["Récup faible ({why}) : priorité au sommeil ce soir, couche-toi tôt.", "", ""];
  if (rc) return { now: { t: rt[rc.lvl], b: fillWhy(rb[rc.lvl], rc.why) } };
  if (!garOn()) return {};
  const base = garBase(k, "rhr");
  return { g: 1, rt, rb, ...(base ? { base: Math.round(base * 10) / 10 } : {}) };
}
function pushPlan(now = Date.now()) {
  if (locked || PLAN.demo || planSrc === "demo") return null;
  const off = new Set(nOff()), t0 = today(), out = [];
  const add = (kind, k, at, p, ttl, urg, url, topic) => { if (off.has(kind) || !Number.isFinite(at) || at < now - 50e3) return;
    out.push({ at, ttl, urg, topic: topic || kind, p: { v: 1, k, kind, url, tag: `${topic || kind}-${k}`, ...p } }); };
  for (let i = 0; i < PUSH_DAYS; i++) {
    const k = addDays(t0, i), ag = agenda(k), d = peek(k), dp = dayPlan(k), st = mealSt(k), meals = k === t0 ? liveMeals(k).meals : dp.meals;
    const pd = ag.pd, train = ag.type === "train" && !!pd && !d.workout && S.active?.k !== k, tt = train ? trainTime(k) : null, mode = train ? sessMode(k) : null;
    const dep = []; for (let j = t0; j < k; j = addDays(j, 1)) if (agenda(j).type === "train" && !peek(j).workout) dep.push(j);
    const alt = (t, b) => dep.length ? { dep, alt: { t, b } } : {}, one = dep.length === 1;
    const depT = one ? `Séance ${relDay(k, dep[0]) === "hier" ? "d'hier" : "de " + relDay(k, dep[0])} pas notée` : `${dep.length} séances pas notées`;
    // Le matin : 30 min après ton réveil habituel, avant le premier repas et avant la séance.
    { const fm = meals.length ? tOrd(meals[0].time) : 720, w = wakeOf(k);
      let m = w != null ? Math.max(360, w + 30) : Math.min(660, Math.max(420, fm - 60)); m = Math.min(m, fm - 20); if (tt) m = Math.min(m, tOrd(tt.t) - 40); m = Math.round(m / 5) * 5;
      if (m >= 300) {
        const L = [], todo = [];
        if (train) L.push(`Séance ${pd.name}${tt ? ` à ${hmTxt(tt.t)}` : ""} · ${durMin(pd)} min${mode.m !== "normal" ? ` · ${MODEW[mode.m]}${mode.why ? ` (${mode.why})` : ""}` : ""}.`);
        else if (ag.type === "off") L.push(`Repos imprévu (${offTxt(ag.why)}).`);
        else if (ag.type === "rest") L.push(ag.makeup ? `Repos. Rattrapage possible : ${ag.makeup.name} (facultatif).` : `Repos.${ag.next ? ` Prochaine séance : ${ag.next.pd.name} ${relDay(k, ag.next.k)}.` : ""}`);
        if (meals.length) L.push(`Objectif ${int(dp.kcal)} kcal · ${fmt(dp.p, 0)} g de protéines. Premier repas à ${hmTxt(meals[0].time)}.`);
        for (const r of PLAN.reminders || []) if (k >= r.from && k <= r.to && (r.from === r.to || k === r.from || dow(k) === 1 || diffDays(k, r.to) < 3)) L.push(String(r.text).match(/^[^.!?]*[.!?]?/)[0]);
        if (dow(k) === 1) L.push("Ton bilan de la semaine t'attend dans l'app.");
        for (const h of habitsFor(k)) if (!habitDone(h, k)) { if (h.auto === "weight") todo.push("pesée"); else if (h.auto === "waist") todo.push("tour de taille"); else if (h.food === "creatine") todo.push("créatine"); }
        const title = train ? `Aujourd'hui : ${pd.name}` : ag.live ? "Aujourd'hui : séance en cours" : ag.type === "off" ? "Aujourd'hui : repos imprévu" : ag.type === "done" ? "Aujourd'hui : séance notée" : ag.makeup ? "Aujourd'hui : repos, rattrapage possible" : "Aujourd'hui : repos";
        const R = !mode || mode.m === "normal" ? recFields(k, train, pd, "matin") : {}, b = (R.now?.b ? R.now.b + "\n" : "") + L.join("\n");
        add("matin", k, atOf(k, hmOfMin(m)), { t: R.now?.t || title, b, ...(todo.length ? { todo } : {}), ...(todo.includes("pesée") && garOn() ? { w: "pesée" } : {}), ...(R.g ? { g: 1, rt: R.rt, rb: R.rb, base: R.base } : {}), ...alt(depT, `Note-${one ? "la" : "les"} dans Coach, ou dis-lui que tu ${one ? "l'as sautée" : "les as sautées"} : la suite du programme en dépend.`) }, 3 * 3600, "normal", "./?v=today");
      } }
    // Les repas : 10 min avant, avec les quantités ajustées du jour.
    for (const m of meals) {
      if (st.done(m.id) || st.skip.has(m.id)) continue;
      const b = [m.items, `${int(m.kcal)} kcal · ${fmt(m.p, 0)} g de protéines`, m.live ? `Ajusté aujourd'hui : ${m.live.map(chgTxt).join(", ")}.` : "", m.byGym ? `Décalé après ta séance (prévu à ${hmTxt(m.moved)}).` : ""].filter(Boolean).join("\n");
      add("repas", k, atOf(k, m.time) - 10 * 60e3, { t: `${m.slot} à ${hmTxt(m.time)}`, b }, 1800, "high", "./?v=today", `repas-${String(m.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20)}`);
    }
    // La séance : 30 min avant ton heure (du jour, habituelle, ou apprise de tes séances).
    if (train && tt) {
      const title = `${pd.name} dans 30 min`, R = mode.m === "normal" ? recFields(k, true, pd, "seance") : {};
      const b = (R.now?.b ? R.now.b + "\n" : "") + `Début ${hmTxt(tt.t)} · ${durMin(pd)} min${mode.m !== "normal" ? ` · séance ${MODEW[mode.m]}${mode.why ? ` (${mode.why})` : ""}` : ""}.`;
      add("seance", k, atOf(k, tt.t) - 30 * 60e3, { t: R.now?.t || title, b, ...(R.g ? { g: 1, rt: R.rt, rb: R.rb, base: R.base } : {}), ...alt("Ta séance dans 30 min", `${depTxt(k, dep)} : ouvre Coach pour voir laquelle faire.`) }, 1800, "high", "./?v=gym");
    }
    // Le soir : 30 min avant le coucher, ce qu'il reste à noter.
    { const bd = bedOf(k), last = meals.length ? tOrd(meals[meals.length - 1].time) : 1260, bm = Math.min(bd ? tOrd(bd.t) : last + 120, 1620), miss = [];
      for (const m of dp.meals) if (!st.done(m.id) && !st.skip.has(m.id)) miss.push(low1(m.slot));
      if (ag.type === "train" && !d.workout) miss.push("ta séance");
      for (const h of habitsFor(k)) if (!habitDone(h, k) && !(h.id === "sleep" || /coucher|dormir|sommeil/i.test(h.label || ""))) miss.push(low1(h.label)); // le coucher ne se coche qu'après
      const t = miss.length ? (bd ? "Coucher dans 30 min" : "Fin de journée") : "Journée validée";
      const b = (miss.length ? `Pas encore noté : ${miss.join(", ")}.` : "Tout est noté.") + (bd ? `\nAu lit à ${hmTxt(bd.t)}${bd.src === "gar" ? " (ta moyenne)" : ""} : écrans coupés, lumière basse.` : "");
      add("soir", k, atOf(k, hmOfMin(bm - 30)), { t, b }, 3600, "normal", "./?v=today"); }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 48);
}

/* ---------- Envoi du planning au relais ---------- */
let pushT = 0, pushBusy = null, pushAgain = false, pushLoop = 0, pushUI = "", swReg = null;
function pushLater(ms = 4000) { if (!pushReady()) return; clearTimeout(pushT); pushT = setTimeout(() => { pushT = 0; pushSync(); }, ms); }
async function pushCall(b, keep) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(PUSH_URL, { method: "POST", cache: "no-store", keepalive: !!keep, signal: ctl.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    let j = null; try { j = await r.json(); } catch (e) {}
    return { st: r.status, j: isObj(j) ? j : {} };
  } catch (e) { return { st: 0, j: {} }; } finally { clearTimeout(tm); }
}
const swReady = async () => swReg || (swReg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, ko) => setTimeout(() => ko(new Error("sw")), 8000))]));
// L'abonnement push de ce téléphone, signé pour la clé du relais (récupérée une fois, gardée ici).
async function pushSub(fresh) {
  const reg = await swReady(); let P = pget(), sub = await reg.pushManager.getSubscription();
  if (!P.vk || fresh) { const r = await pushCall({ a: "key" }); if (r.st !== 200 || typeof r.j.key !== "string") throw new Error("net"); P = pget(); P.vk = r.j.key; pset(P); }
  let same = true; try { const k = sub?.options?.applicationServerKey; if (k) same = wpB64(k) === P.vk; } catch (e) {}
  if (sub && !same) { await sub.unsubscribe().catch(() => {}); sub = null; }
  return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wpUn(P.vk) });
}
async function pushReg(sub, proof) {
  const P = pget(), pr = proof || P.proof, b = { a: "reg", endpoint: sub.endpoint, ...(P.id && P.token ? { id: P.id, token: P.token } : {}), ...(pr ? { proof: pr } : {}) };
  let r = await pushCall(b);
  if (r.st === 403 && !proof && P.proof) { const Q = pget(); delete Q.proof; pset(Q); delete b.proof; r = await pushCall(b); } // ancienne preuve (code changé) : sans
  if (r.st === 200 && typeof r.j.id === "string") { const Q = pget(); Q.id = r.j.id; if (r.j.token) Q.token = r.j.token; Q.ep = sub.endpoint; if (proof) Q.proof = proof; delete Q.need; pset(Q); return { ok: true }; }
  return { ok: false, st: r.st, err: r.j.error || "" };
}
const pushErr = (P, e) => { P = pget(); P.err = e; pset(P); return P; };
async function pushSync(force, keep) {
  if (!pushReady()) return null;
  if (pushBusy) { pushAgain = true; return pushBusy; }
  pushBusy = (async () => {
    try {
      const list = pushPlan(); if (!list) return pget();
      const sub = await pushSub();
      let P = pget();
      if (!P.id || !P.token || sub.endpoint !== P.ep) { const g = await pushReg(sub); if (!g.ok) { if (g.st === 409) { P = pget(); P.need = "code"; pset(P); } return pushErr(P, g.st === 409 ? "taken" : g.st ? "server" : "net"); } }
      try { await mirrorSet(); } catch (e) {}
      P = pget();
      const h = await sha256hex(sub.endpoint + JSON.stringify(list.map(n => [n.at, n.ttl, n.urg, n.topic, n.p])));
      if (!force && h === P.h && !P.err && Date.now() - (+P.at || 0) < 20 * 3600e3) return P;
      const p256 = wpB64(sub.getKey("p256dh")), auth = wpB64(sub.getKey("auth")), jobs = [];
      for (const n of list) jobs.push({ at: n.at, body: await wpEncrypt(p256, auth, JSON.stringify(n.p)), ttl: n.ttl, urg: n.urg, topic: n.topic });
      let r = await pushCall({ a: "set", id: P.id, token: P.token, jobs }, keep && JSON.stringify(jobs).length < 60000);
      if (r.st === 401) { const g = await pushReg(sub); if (!g.ok) { if (g.st === 409) { P = pget(); P.need = "code"; pset(P); } return pushErr(P, g.st === 409 ? "taken" : g.st ? "server" : "net"); } P = pget(); r = await pushCall({ a: "set", id: P.id, token: P.token, jobs }); }
      P = pget();
      if (r.st !== 200) return pushErr(P, r.st === 0 ? "net" : "server");
      // Le relais a changé de clé, ou Apple a fermé cet abonnement : nouvel abonnement, puis nouveau planning (2 essais au plus).
      if ((r.j.key && r.j.key !== P.vk) || r.j.dead) {
        if (r.j.key) P.vk = r.j.key; P.h = ""; P.ep = ""; pset(P); await sub.unsubscribe().catch(() => {});
        if (++pushLoop <= 2) pushAgain = true; else return pushErr(P, "server");
        return P;
      }
      pushLoop = 0;
      Object.assign(P, { h, at: Date.now(), n: jobs.length, next: list[0] ? { at: list[0].at, t: list[0].p.t } : null, last: isObj(r.j.last) ? r.j.last : null, err: "" }); pset(P);
      return P;
    } catch (e) { return pushErr(null, e?.name === "NotAllowedError" ? "perm" : "net"); }
  })().finally(() => { pushBusy = null; notifPaint(); if (pushAgain) { pushAgain = false; pushLater(1500); } else if (document.hidden) swApply(true); }); // mise à jour en attente : appliquée une fois le planning parti
  return pushBusy;
}
// Activer : la demande d'autorisation part pendant ton geste (iOS l'exige), le reste suit.
async function pushStart(perm, proof) {
  pushUI = "on"; notifPaint();
  try {
    const p = await perm;
    if (p !== "granted") { pushErr(null, p === "denied" ? "denied" : "perm"); return; }
    const sub = await pushSub(true), g = await pushReg(sub, proof);
    if (!g.ok) {
      const P = pget(); if (g.st === 409) P.need = "code"; pset(P);
      pushErr(null, g.st === 409 ? "taken" : g.st === 403 ? "proof" : g.st ? "server" : "net");
      if (g.st === 403) toast("Code incorrect. Vérifie les 5 mots."); return;
    }
    const P = pget(); P.on = true; delete P.err; pset(P);
    const r = await pushSync(true); toast(r?.err ? "Notifications activées. Planning envoyé dès que le réseau revient." : `Notifications activées · ${plural(r?.n || 0, "prévue", "prévues")} sur 4 jours.`);
  } catch (e) { pushErr(null, e?.name === "NotAllowedError" ? "perm" : "net"); }
  finally { pushUI = ""; notifPaint(); }
}
// Ton code de 5 mots → preuve pour le relais (PBKDF2, sel propre aux notifications : elle ne déchiffre pas ton programme).
async function pushProof(code) {
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(normCode(code)), "PBKDF2", false, ["deriveBits"]);
  const b = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode("coach-push-owner-v1"), iterations: 600000, hash: "SHA-256" }, km, 256);
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function pushGo(v) { // touché sur une notification avec l'app déjà ouverte
  if (!TABS.some(x => x[0] === v) || S.active || locked || document.getElementById("sheet").classList.contains("show")) return;
  sel = null; go(v); window.scrollTo(0, 0);
}

/* ---------- Réglages : la carte « Notifications » ---------- */
function notifCard() {
  if (Host.kind === "claude") return "";
  const P = pget(), perm = pushPerm(), head = (b, sub) => `<div class="lbl">Notifications</div><div class="b" style="margin-top:2px">${b}</div>${sub ? `<div class="sm" style="margin-top:4px">${sub}</div>` : ""}`;
  if (!pushCan()) return `<div class="card tight" id="notifCard">${head("Pas disponibles ici", installed() ? "Il faut iOS 16.4 ou plus récent : Réglages de l'iPhone › Général › Mise à jour logicielle." : "Elles marchent seulement dans l'app installée : Safari › Partager › « Sur l'écran d'accueil », puis ouvre Coach depuis son icône.")}</div>`;
  if (perm === "denied") return `<div class="card tight" id="notifCard">${head("Refusées sur cet iPhone", "Pour les rouvrir : Réglages de l'iPhone › Notifications › Coach › Autoriser les notifications. Puis reviens ici.")}</div>`;
  const busy = pushUI || pushBusy ? '<span class="spin"></span>' : "";
  if (!P.on || perm !== "granted" || !P.id || P.need === "code") {
    const code = P.need === "code" ? `<div class="sm" style="margin-top:10px">Un autre appareil reçoit déjà les notifications de Coach. Ton code de 5 mots les fait arriver ici à la place.</div>
      <div class="say" style="margin-top:8px"><input id="nCodeIn" placeholder="Ton code en 5 mots" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="Code"><button class="send" data-act="notifCode" aria-label="Valider le code">${busy || I.send}</button></div>` : "";
    const err = P.err && !["taken", "proof"].includes(P.err) ? `<div style="height:10px"></div>${note("warn", notifErr(P.err))}` : "";
    return `<div class="card tight" id="notifCard">${head("Le coach te prévient", "Au bon moment, sans ouvrir l'app : ta journée le matin, chaque repas avec ses quantités, ta séance (prudente si ta récup est basse), et le soir ce qu'il reste à noter.")}
      ${err}${code}${P.need === "code" ? "" : `<button class="cta acc sm" style="margin-top:12px" data-act="notifOn">${busy || I.bell || ""} Activer les notifications</button>`}
      <div class="xs mut" style="margin-top:8px">Le texte est chiffré sur ce téléphone avant de partir : ton relais privé ne fait que l'envoyer à l'heure, sans pouvoir le lire.</div></div>`;
  }
  const off = new Set(nOff()), list = pushPlan() || [], nx = list[0];
  const rows = NKIND.map(([k, l, d]) => `<button class="check ${off.has(k) ? "" : "on"}" data-act="notifKind" data-k="${k}" aria-pressed="${!off.has(k)}"><span class="box">${I.check}</span><span class="grow"><span class="b">${l}</span><span class="xs mut" style="display:block;margin-top:2px">${d}</span></span></button>`).join("");
  const prev = list.slice(0, 5).map(n => { const d = new Date(n.at); return `<div class="tlr"><span class="tm">${hmTxt(pad(d.getHours()) + ":" + pad(d.getMinutes()))}</span><span class="grow">${esc(n.p.t)}</span><span class="xs mut">${esc(relDay(today(), appKey(n.at)))}</span></div>`; }).join("");
  const bad = P.last && !(P.last.status >= 200 && P.last.status < 300) ? `Dernier envoi refusé par Apple (${esc(P.last.status)}${P.last.reason ? " " + esc(P.last.reason) : ""}).` : "";
  return `<div class="card tight" id="notifCard">${head(busy ? `Mise à jour… ${busy}` : "Activées", nx ? `Prochaine : <b>${esc(nx.p.t)}</b>, ${whenTxt(nx.at)}. ${plural(list.length, "prévue", "prévues")} sur 4 jours.` : "Rien de prévu dans les 4 prochains jours.")}
    ${P.err ? `<div style="height:10px"></div>${note("warn", notifErr(P.err))}` : bad ? `<div style="height:10px"></div>${note("warn", bad)}` : ""}
    <div style="margin-top:6px">${rows}</div>
    <div class="list" style="margin:10px 0 0">${tRow("train", S.prefs.train ? "Fixée par toi" : "Auto : " + tAuto("train"))}${tRow("bed", S.prefs.bed ? "Fixé par toi" : "Auto : " + tAuto("bed"), true)}</div>
    <div class="xs mut" style="margin-top:6px">Vide, l'app prend l'heure auto. × retire une heure fixée. Aucun rappel voulu : décoche « La séance » ou « Le soir » ci-dessus. Une heure dite au coach pour un jour précis passe avant.</div>
    ${prev ? `<div class="lbl" style="margin:14px 0 2px">À venir</div><div class="tl2" style="margin-top:4px;border-top:0">${prev}</div>` : ""}
    <div class="row" style="gap:8px;margin-top:12px"><button class="cta soft sm" data-act="notifTest">Envoyer un test</button><button class="cta soft sm" data-act="notifOff">Couper</button></div>
    <div class="xs mut" style="margin-top:8px">Chiffrées sur ce téléphone : ton relais privé les envoie à l'heure sans pouvoir les lire. Si l'app reste fermée, le planning des 4 jours part quand même ; ce que tu notes le met à jour.</div></div>`;
}
// Heures habituelles (séance, coucher). Sur iPhone, toucher un champ d'heure vide y met tout de suite l'heure actuelle,
// et « Réinitialiser » le vide. Le champ est rempli après affichage (notifFill), jamais par l'attribut value ; l'heure est
// retenue à chaque changement et montrée (agenda, carte, message) quand le sélecteur se ferme. × la retire en un geste.
const T_ID = { train: "nTrain", bed: "nBed" }, T_F = { nTrain: "train", nBed: "bed" };
const T_LBL = { train: ["Séance d'habitude", "Heure de séance habituelle", "Retirer l'heure de séance"], bed: ["Coucher", "Heure de coucher", "Retirer l'heure de coucher"] };
// Ce que l'app prend sans heure fixée : le même texte sur la carte et dans le message de retrait.
const tAuto = f => { if (f === "train") { const lt = learnedTrain(); return lt ? `vers ${hmTxt(lt)}, d'après tes séances` : "inconnue, pas de rappel"; }
  const gb = garBed(addDays(today(), -1)); return gb ? `vers ${hmTxt(gb.avg)}, d'après ta montre` : "2 h après ton dernier repas"; };
const tRow = (f, sub, last) => { const [l, al, dl] = T_LBL[f];
  return `<div class="field"${last ? ' style="border-bottom:0"' : ""}><span class="sm">${l}<span class="xs mut" style="display:block;margin-top:2px">${esc(sub)}</span></span><span class="row" style="gap:6px;flex:none"><input type="time" id="${T_ID[f]}" aria-label="${al}" style="width:112px">${S.prefs[f] ? `<button class="round sm" data-act="notifPrefDel" data-f="${f}" aria-label="${dl}">×</button>` : ""}</span></div>`; };
function notifFill() { for (const f in T_ID) { const el = document.getElementById(T_ID[f]); if (el && document.activeElement !== el) el.value = S.prefs[f] || ""; } }
// Écrit l'heure (vide : la retire). Renvoie true si elle a changé.
function prefTime(f, v) { if (!T_ID[f] || typeof v !== "string" || (v && !/^\d{2}:\d{2}$/.test(v)) || v === (S.prefs[f] || "")) return false; if (v) S.prefs[f] = v; else delete S.prefs[f]; save(); return true; }
// Montre le résultat d'un choix terminé, par rapport à l'heure d'avant : agenda, carte, message ; une heure retirée est dite au coach.
function prefShown(f, was) { const v = S.prefs[f] || ""; if (v === was) { notifPaint(); return false; }
  if (!v) { (CH.undone ||= []).push(f === "train" ? "heure de séance habituelle oubliée" : "heure de coucher oubliée"); chatSave(); }
  render(); notifPaint(); toast(v ? `${T_LBL[f][0]} à ${hmTxt(v)} : ta journée et tes rappels suivent.` : `${f === "train" ? "Heure de séance retirée" : "Heure de coucher retirée"}. Auto : ${tAuto(f)}.`);
  return true; }
let tWas = null, tGen = 0; // l'heure quand le sélecteur s'ouvre ; tGen annule une fermeture en attente (× touché pendant le choix)
// iPhone : toucher un champ d'heure vide y met l'heure qu'il est (avec un « change »). Tant que la roue n'a pas tourné, ce n'est pas un choix : rien n'est retenu.
const nearNow = v => { const d = Math.abs(hm(v) - hm(nowHM())); return Math.min(d, 1440 - d) <= 1; };
function tFill(el) { const w = tWas; if (!w || w.f !== T_F[el.id] || w.v) return false;
  if (w.fill == null && !w.moved && el.value && nearNow(el.value)) w.fill = el.value; else if (el.value !== w.fill) w.moved = true;
  return !w.moved && el.value === w.fill; }
const notifErr = e => ({ net: "Pas de réseau, ou le relais ne répond pas : le planning repart tout seul à la prochaine ouverture.", server: "Le relais a refusé le planning. Nouvel essai à la prochaine ouverture.",
  perm: "iOS n'a pas donné l'autorisation. Touche encore « Activer » ; sinon : Réglages de l'iPhone › Notifications › Coach.", denied: "Notifications refusées : Réglages de l'iPhone › Notifications › Coach › Autoriser.",
  taken: "Un autre appareil reçoit les notifications. Entre ton code de 5 mots pour les recevoir ici.", proof: "Code incorrect." }[e] || "Notifications : erreur inconnue, nouvel essai à la prochaine ouverture.");
function notifPaint() {
  const el = document.getElementById("notifCard"); if (!el) return;
  const ae = document.activeElement; if (ae && el.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
  const tp = document.createElement("template"); tp.innerHTML = notifCard().trim(); const n = tp.content.firstElementChild; if (n) el.replaceWith(n); notifFill();
}
pushHook = () => pushLater();

// Le jour d'une fiche ouverte (repas) : celui affiché à son ouverture, même si 4 h est passé entre-temps.
const sheetDay = k => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= today() ? k : cur();
let bigKcal = 0; // plus de 2 500 kcal pour un repas : un 2e appui confirme (faute de frappe ?)
const A = {
  notifOn: () => { if (pushUI) return; if (!pushCan()) { notifPaint(); return; } let perm; try { perm = Notification.requestPermission(); } catch (e) { perm = Promise.resolve(pushPerm()); } pushStart(perm); },
  notifCode: () => { const code = val("nCodeIn"); if (!code.trim() || pushUI) return; const perm = pushPerm() === "granted" ? "granted" : Notification.requestPermission(); pushUI = "code"; notifPaint();
    pushProof(code).then(pr => pushStart(perm, pr), () => { pushUI = ""; notifPaint(); toast("Code incorrect. Vérifie les 5 mots."); }); },
  notifKind: d => { if (!NKIND.some(x => x[0] === d.k)) return; const P = pget(), s = new Set(nOff()); if (s.has(d.k)) s.delete(d.k); else s.add(d.k); P.off = [...s]; pset(P); notifPaint(); pushLater(800); },
  notifTest: async () => {
    const P = pget(); if (pushUI || !P.id) return; pushUI = "test"; notifPaint();
    try {
      const sub = await pushSub(), nx = (pushPlan() || [])[0];
      const body = await wpEncrypt(wpB64(sub.getKey("p256dh")), wpB64(sub.getKey("auth")), JSON.stringify({ v: 1, k: today(), kind: "test", t: "Coach : notifications actives", b: nx ? `Prochaine : ${nx.p.t}, ${whenTxt(nx.at)}.` : "Rien de prévu dans les 4 prochains jours.", url: "./?v=today", tag: "test" }));
      const r = await pushCall({ a: "test", id: P.id, token: P.token, body }), s = +r.j.status || 0;
      if (r.st === 429) toast("Attends 5 secondes entre deux tests.");
      else if (r.st !== 200) toast(r.st === 0 ? "Pas de réseau : test impossible." : r.st === 401 ? "Ce téléphone n'est plus inscrit : coupe puis réactive les notifications." : "Le relais refuse le test.");
      else if (s >= 200 && s < 300) toast("Test envoyé : il arrive dans quelques secondes.");
      else if (s === 404 || s === 410) { toast("Apple a fermé l'abonnement de ce téléphone : je le renouvelle."); const Q = pget(); Q.ep = ""; Q.h = ""; pset(Q); await sub.unsubscribe().catch(() => {}); pushLater(300); }
      else toast(`Apple refuse l'envoi (${s || "réseau"}${r.j.reason ? " " + r.j.reason : ""}).`);
    } catch (e) { toast(e?.name === "NotAllowedError" ? "iOS n'autorise pas les notifications pour Coach." : "Test impossible : pas de réseau."); }
    finally { pushUI = ""; notifPaint(); }
  },
  notifOff: async () => {
    const P = pget(); clearTimeout(pushT); pushT = 0;
    try { const sub = await (await swReady()).pushManager.getSubscription(); await sub?.unsubscribe(); } catch (e) {}
    if (P.id && P.token) pushCall({ a: "del", id: P.id, token: P.token });
    KV.set("mirror", null).catch(() => {});
    pset({ ...(Array.isArray(P.off) ? { off: P.off } : {}), ...(P.vk ? { vk: P.vk } : {}), ...(P.proof ? { proof: P.proof } : {}) }); notifPaint(); toast("Notifications coupées.");
  },
  go: d => go(d.t),
  jump: d => { const el = document.getElementById(d.id); if (el) el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); },
  garSetup: () => { settingsSheet(); setTimeout(() => document.getElementById("garCard")?.scrollIntoView({ block: "start", behavior: "smooth" }), 400); },
  garLater: () => { S.ui.garHide = true; save(); render(); toast("D'accord. Tu la brancheras dans Réglages quand tu veux."); },
  garSave: async () => {
    const v = val("garKeyIn").replace(/\s+/g, "");
    if (/^sk-ant-/i.test(v)) { toast("Ça, c'est ta clé Anthropic. Ici, il faut la clé de Garmin Connect."); return; }
    if (v.length < 16 || v.length > 4000) { toast(v ? "Clé incomplète : copie-la en entier depuis Garmin Connect." : "Colle d'abord ta clé Garmin."); return; }
    if (garP) await garP;
    const old = garCfg(); jset(GARK, { key: v }); if (S.gar) { S.gar.err = ""; save(); }
    const p = garSync(true); garPaint(); const r = await p;
    if (r?.ok) { S.ui.garHide = false; save(); render(); toast(`Montre branchée : ${plural(Object.keys(S.gar?.d || {}).length, "jour reçu", "jours reçus")}.`); }
    else if (r?.err === "key") { if (old) jset(GARK, old); else { try { localStorage.removeItem(GARK); } catch (e) {} if (S.gar && !S.gar.at) S.gar = { w: Array.isArray(S.gar.w) ? S.gar.w : [] }; save(); } garPaint(); toast("Garmin refuse cette clé. Recopie-la en entier, ou crée-en une nouvelle."); }
    else if (r) toast(`Clé gardée. ${garErrTxt(r.err)}`);
  },
  garSync: async () => { if (!garCfg()) return; const p = garSync(true); garPaint(); const r = await p; if (r?.ok) toast(r.nw ? `Montre à jour · ${plural(r.nw, "pesée importée", "pesées importées")}` : "Montre à jour"); else if (r && !r.gone) toast(garErrTxt(r.err)); },
  garDel: () => sheet(`<h3>Retirer la montre ?</h3><p class="mut" style="margin:-4px 2px 14px">La clé est effacée de ce téléphone et les données de la montre quittent l'app. Tes pesées restent. Pour couper aussi côté Garmin, supprime la clé dans Garmin Connect.</p><button class="cta acc sm" data-act="garDelOk">Retirer la montre</button><div style="height:8px"></div><button class="cta soft sm" data-act="settings">Annuler</button>`),
  garDelOk: () => { try { localStorage.removeItem(GARK); } catch (e) {} S.gar = { w: Array.isArray(S.gar?.w) ? S.gar.w : [] }; /* garde la liste des pesées effacées : jamais réimportées */ garNext = 0; undoSnap = null; save(); if (pget().on) mirrorSet().catch(() => {}); render(); settingsSheet(); toast("Montre retirée."); },
  settings: () => settingsSheet(),
  closeSheet: () => closeSheet(),
  start: d => { if (S.active) { go("gym"); return; } const k = cur(); if (peek(k).workout) { toast(past() ? "Séance déjà notée ce jour-là : touche Corriger." : "Séance déjà faite aujourd'hui. Jamais deux le même jour."); return; }
    if (past()) { startWorkout(d.id, "ok"); return; } formSheet(d.id); },
  reopen: () => { if (S.active) { go("gym"); return; } reopenWorkout(cur()); },
  dayNav: d => setDay(addDays(cur(), +d.n)),
  dayToday: () => setDay(today()),
  pickDay: d => setDay(d.k),
  delWorkout: () => { const a = S.active; if (!a) return; sheet(`<h3>Supprimer cette séance ?</h3><p class="mut" style="margin:-4px 2px 14px">${esc(a.name)}, ${longDate(a.k).toLowerCase()} : toutes ses séries partent. Tu peux annuler juste après.</p><button class="cta sm" style="color:#FF6B6B" data-act="doDelWorkout">Supprimer</button><div style="height:8px"></div><button class="cta soft sm" data-act="closeSheet">Garder</button>`); },
  doDelWorkout: () => { closeSheet(); const a = S.active; if (!a) return; const ids = new Set((a.edit?.sets || []).filter(s => s.wid === a.id || !s.wid).map(s => s.id));
    act("Séance supprimée", () => { const d = day(a.k); d.sets = d.sets.filter(s => s.wid !== a.id && !ids.has(s.id)); d.workout = null; d.done = false; S.active = null; S.rest = null; if (S.lastSummary?.k === a.k) S.lastSummary = null; tab = "today"; }); },
  startForm: d => { if (d.f === "vide" && !deloadOn(today()) && drops().length >= 2) { const dr = drops();
      sheet(`<h3>Plusieurs exercices baissent</h3>${note("warn", `${dr.slice(0, 4).map(esc).join(", ")} : en baisse depuis la séance d'avant, et tu te sens vidé.`)}<div style="height:10px"></div>${note("info", "Ton plan : <b>une semaine avec une série de moins partout.</b> Les charges ne bougent pas.")}<div style="height:14px"></div><button class="cta acc sm" data-act="doDeload" data-id="${d.id}">Lancer la semaine allégée</button><div style="height:8px"></div><button class="cta soft sm" data-act="startPlain" data-id="${d.id}">Non, séance normale</button>`); return; }
    closeSheet(); startWorkout(d.id, d.f); },
  doDeload: d => { closeSheet(); archive("deloads", S.deload, addDays(today(), -1)); S.deload = { from: today(), to: addDays(today(), 6) }; save(); startWorkout(d.id, "vide"); },
  startPlain: d => { closeSheet(); startWorkout(d.id, "vide"); },
  startLate: d => { closeSheet(); startWorkout(d.id, "ok", true); },
  sec: d => { S.ui.sec = d.s; save(); render(); scrollTo(0, 0); },
  bilan: d => { S.ui.bil = d.b; S.ui.boff = Math.max(0, +d.off || 0); S.ui.sec = "bil"; save(); if (d.go || tab !== "track") { closeSheet(); go("track"); } else render(); },
  bilNav: d => { S.ui.boff = Math.max(0, (S.ui.boff || 0) + +d.n); save(); render(); },
  refeedAsk: () => { const r = refeedRule(); sheet(`<h3>${esc(r.t)}</h3>${note("info", esc(r.d))}<div style="height:10px"></div>${note("warn", "Vertiges, malaise, soif intense : ce n'est plus une question de calories. Médecin, sans attendre.")}<div style="height:14px"></div><button class="cta acc sm" data-act="doRefeed">Appliquer pendant 7 jours</button>`); },
  doRefeed: () => { closeSheet(); act("Semaine de récupération appliquée", () => { archive("refeeds", S.refeed, addDays(today(), -1)); S.refeed = { from: today(), to: addDays(today(), 6) }; }); },
  stopRefeed: () => act("Retour au plan normal", () => { archive("refeeds", S.refeed, addDays(today(), -1)); S.refeed = null; }),
  photoAdd: () => photoAddSheet(),
  pose: d => { S.ui.pose = d.p; save(); photoAddSheet(); },
  photoPick: () => document.getElementById("photoIn")?.click(),
  photoView: d => photoViewSheet(d.id),
  photoDel: d => { closeSheet(); photoFiles = null; act("Photo supprimée", () => { (S.ui.trash ||= []).push(d.id); S.photos = S.photos.filter(p => p.id !== d.id); }); },
  photoCmp: () => cmpSheet(),
  cpose: d => { S.ui.cpose = d.p; S.ui.ca = S.ui.cb = null; save(); cmpSheet(); },
  openDay: d => { openDay = openDay === d.id || (openDay == null && d.id === sessionFor(cur()).pd?.id) ? "" : d.id; render(); },
  openEx: d => { S.active.cur = +d.i; save(); render(); },
  warm: () => { S.active.warm = !S.active.warm; save(); render(); },
  fin: d => { S.active.fin[d.id] = !S.active.fin[d.id]; save(); render(); },
  set: d => toggleSet(+d.i, +d.s),
  pad: d => { const e = S.active.exs[+d.i], s = e.sets[+d.s]; openPad({ f: d.f, i: +d.i, s: +d.s, v: d.f === "kg" ? s.kg : s.reps, unit: e.t.unit, step: d.f === "kg" ? (e.t.inc || 2.5) : e.t.unit === "sec" ? 5 : 1, title: `${d.f === "kg" ? "Charge" : e.t.unit === "sec" ? "Durée" : "Répétitions"} · série ${+d.s + 1}` }); },
  padKey: d => { const p = pad0; if (!p) return; if (d.k === "del") p.v = p.fresh ? "" : p.v.slice(0, -1); else if (d.k === ",") { if (p.fresh || !p.v) p.v = "0,"; else if (!p.v.includes(",")) p.v += ","; } else p.v = (p.fresh || p.v === "0" ? "" : p.v) + d.k; p.v = p.v.slice(0, 6); p.fresh = false; padShow(); },
  padStep: d => { const p = pad0; if (!p) return; p.v = String(round2(Math.max(0, padNum() + +d.d * (p.step || 1)))).replace(".", ","); p.fresh = false; padShow(); },
  padQuick: d => { const p = pad0; if (!p) return; const q = parseFloat(d.q); p.v = String(round2(p.f === "kg" ? Math.max(0, padNum() + q) : q)).replace(".", ","); p.fresh = false; padShow(); },
  padOk: () => { const p = pad0; if (!p) return; const v = padNum();
    if (p.f === "kg" || p.f === "reps") { const e = S.active.exs[p.i], s = e.sets[p.s];
      if (p.f === "kg" ? v > 400 : v > (e.t?.unit === "sec" ? 600 : 100)) { toast(p.f === "kg" ? "Charge trop grande : vérifie la virgule." : "Nombre trop grand : vérifie."); return; }
      s[p.f] = p.f === "reps" ? Math.round(v) : v;
      if (p.f === "kg") e.sets.forEach((x, j) => { if (j > p.s && !x.done && x.min === s.min) x.kg = v; });
      if (s.done) { const x = day(S.active.k).sets.find(y => y.id === s.id); if (x) { x.reps = s.reps; x.kg = s.kg; }
        // Charge corrigée (faute de frappe) : le record est recalculé, pour cette série et les suivantes.
        e.sets.forEach(y => { if (y.done) y.pr = isPR(exName(e), S.active.id, S.active.k, y, e.sets); }); }
      closeSheet(); save(); render(); return; }
    if (p.f === "weight" || p.f === "waist") { const W = p.f === "weight", k = val("padDate") || p.d;
      if (k > today()) { toast("Ce jour n'est pas encore arrivé."); return; }
      if (W ? !(v > 25 && v < 300) : !(v > 40 && v < 200)) { toast(W ? "Poids invalide" : "Mesure invalide"); return; }
      closeSheet(); act(`${W ? `Pesée : ${fmt(v)} kg` : `Tour de taille : ${fmt(v)} cm`}${k !== today() ? " · " + shortDate(k) : ""}`, () => { const key = W ? "weights" : "waist";
        S[key] = S[key].filter(w => w.d !== k && !(p.edit && w.d === p.edit)); S[key].push(W ? { d: k, kg: v } : { d: k, cm: v }); }); } },
  padDel: () => { const p = pad0; if (!p) return; const key = p.f === "weight" ? "weights" : "waist"; closeSheet(); act("Mesure supprimée", () => { S[key] = S[key].filter(w => w.d !== p.d); }); },
  addSet: d => { const e = S.active.exs[+d.i], l = e.sets[e.sets.length - 1]; act(null, () => e.sets.push({ id: uid(), min: l?.min ?? 8, max: l?.max ?? 12, reps: l?.reps ?? 10, kg: l?.kg ?? 0, done: false })); },
  delSet: d => { const e = S.active.exs[+d.i], i = e.sets.map(s => s.done).lastIndexOf(false); if (i >= 0) act(null, () => e.sets.splice(i, 1)); },
  swapEx: d => { const e = S.active.exs[+d.i]; if (e.sets.some(s => s.done)) { toast("Séries déjà validées : garde cet exercice."); return; } act(e.useAlt ? "Retour à l'exercice prévu" : `Alternative : ${e.alt}`, () => { e.useAlt = !e.useAlt; const prev = lastSession(exName(e), null, S.active.k); e.sets.forEach((s, i) => { const p = prev?.sets[i]; s.kg = p?.kg ?? 0; s.reps = p?.reps ?? s.max; }); }); },
  addRest: d => { if (S.rest) { S.rest.until += +d.n * 1000; S.rest.total = Math.max(15, S.rest.total + +d.n); S.rest.beeped = false; save(); tick(true); } },
  skipRest: () => { S.rest = null; save(); tick(true); },
  finish: () => { const a = S.active, n = sum(a.exs, e => e.sets.filter(s => s.done).length);
    if (!n) { sheet(a.edit ? `<h3>Plus aucune série cochée</h3><p class="mut" style="margin-bottom:14px">Supprimer cette séance, ou annuler tes modifications ?</p><button class="cta sm" style="color:#FF6B6B" data-act="doDelWorkout">Supprimer la séance</button><div style="height:8px"></div><button class="cta soft sm" data-act="cancelWorkout">Annuler les modifications</button>`
      : `<h3>Aucune série validée</h3><p class="mut" style="margin-bottom:14px">${a.late ? "Abandonner la saisie ?" : "Abandonner la séance ?"}</p><button class="cta sm" data-act="cancelWorkout">Abandonner</button><div style="height:8px"></div><button class="cta soft sm" data-act="closeSheet">Continuer</button>`); return; }
    finishWorkout(); },
  cancelWorkout: () => { closeSheet(); const a = S.active; if (!a) return;
    act(a.edit ? "Modifications annulées" : a.late ? "Saisie abandonnée" : "Séance abandonnée", () => { const d = day(a.k);
      if (a.edit) { d.sets = a.edit.sets; d.workout = a.edit.workout; d.done = true; } else d.sets = d.sets.filter(s => s.wid !== a.id);
      S.active = null; S.rest = null; if (a.edit || a.late) tab = "today"; }); },
  lastSummary: () => showSummary(S.lastSummary, false),
  editWeight: d => { const w = S.weights.find(x => x.d === d.d); if (w) openPad({ f: "weight", d: w.d, edit: w.d, v: w.kg, step: .1, title: "Corriger la pesée", ok: "Enregistrer" }); },
  editWaist: d => { const w = S.waist.find(x => x.d === d.d); if (w) openPad({ f: "waist", d: w.d, edit: w.d, v: w.cm, step: .5, title: "Corriger le tour de taille", ok: "Enregistrer" }); },
  addEx: () => sheet(`<h3>Ajouter un exercice</h3><div class="list"><div class="field"><span>Nom</span><input id="nxName" class="wide" placeholder="Ex. Curl marteau"></div>${field("nxSets", "Séries", 3, "numeric")}${field("nxMin", "Reps min", 8, "numeric")}${field("nxMax", "Reps max", 12, "numeric")}${field("nxKg", "Charge (kg)", "", "decimal", "0")}</div><button class="cta sm" data-act="saveEx">Ajouter</button>`),
  saveEx: () => { const name = val("nxName").trim(); if (!name) return; const n = Math.max(1, Math.min(10, num("nxSets") || 3)), mn = num("nxMin") || 8, mx = Math.max(mn, num("nxMax") || 12), kg = num("nxKg") || 0; closeSheet();
    act("Exercice ajouté", () => { S.active.exs.push({ name, alt: "", useAlt: false, t: { rest: 90, inc: 2.5, unit: "", rir: "", cue: "", perHand: false, muscle: "" }, sets: Array.from({ length: n }, () => ({ id: uid(), min: mn, max: mx, reps: mx, kg, done: false })) }); S.active.cur = S.active.exs.length - 1; }); },
  habit: d => { const h = PLAN.habits.find(x => x.id === d.id); if (!h) return; if (h.auto === "weight") return A.weight(); if (h.auto === "waist") return A.waist();
    act(null, () => { const c = day().checks; c[h.id] = !c[h.id]; }); if (day().checks[h.id]) toast(`${h.label} ✓`, true); },
  weight: d => { const k = d?.other ? addDays(today(), -1) : d?.today ? today() : cur(), h = S.weights.find(w => w.d === k), l = h || S.weights.filter(w => w.d <= k).sort(byD).pop(); openPad({ f: "weight", d: k, v: l ? l.kg : "", step: .1, title: d?.other ? "Pesée oubliée" : "Pesée du matin", ok: "Enregistrer" }); },
  waist: d => { const k = d?.today ? today() : cur(), h = S.waist.find(w => w.d === k), l = h || S.waist.filter(w => w.d <= k).sort(byD).pop(); openPad({ f: "waist", d: k, v: l ? l.cm : "", step: .5, title: "Tour de taille", ok: "Enregistrer" }); },
  kcalMode: d => { S.ui.kcal = d.m; save(); render(); },
  mealSubmit: () => submitMeal(),
  quick: d => submitMeal(d.q, true),
  eatPlan: d => { const k = cur(), x = (k === today() ? liveMeals(k) : dayPlan(k)).meals.find(y => y.id === d.id); if (!x) return; // aujourd'hui : les portions ajustées
    act(`${x.slot} noté ✓`, () => { ovSet(k, o => { if (o.skip) o.skip = o.skip.filter(i => i !== x.id); }); day().meals.push({ id: uid(), name: `${x.slot} (plan)`, kcal: x.kcal, prot: x.p, carbs: x.c, fat: x.f, time: mealTime(x.time), planId: x.id, ...(x.live ? { adj: x.live.map(chgTxt).join(", ") } : {}) }); }); },
  skipMeal: d => { const k = cur(), x = dayPlan(k).meals.find(y => y.id === d.id); if (!x || k > today()) return; act(k === today() ? `Sauté : ${x.slot} · la suite s'ajuste` : `Sauté : ${x.slot} (${dayName(k)})`, () => ovSet(k, o => { o.skip = [...new Set([...(o.skip || []), x.id])]; })); },
  unskip: d => { const k = cur(); act("Repas remis dans ta journée", () => ovSet(k, o => { if (o.skip) o.skip = o.skip.filter(i => i !== d.id); })); },
  notClaim: d => { const x = day().meals.find(y => y.id === d.id); if (x) act("Compté en plus du plan", () => { x.extra = true; }); },
  adaptSheet: () => adaptSheet(),
  setTime: () => { const v = val("adT"); if (!v && S.ov[today()]?.time) { A.clearTime(); return; } if (!/^\d{2}:\d{2}$/.test(v)) { toast("Choisis une heure."); return; } closeSheet(); act(`Séance à ${hmTxt(v)} : ta journée est recalée`, () => ovSet(today(), o => { o.time = v; })); },
  clearTime: () => { const back = dayTimeBack(); closeSheet(); act(`Heure du jour retirée : ${back}.`, () => ovSet(today(), o => { o.time = null; })); },
  setMode: d => { if (!MODEW[d.m]) return; closeSheet(); act(`Séance ${MODEW[d.m]}`, () => ovSet(today(), o => { o.mode = d.m; o.modeWhy = null; })); },
  dayOff: d => { const k = today(); if (peek(k).workout || S.active) { toast("Séance déjà faite ou en cours aujourd'hui."); return; } closeSheet();
    act(null, () => ovSet(k, o => { o.off = OFFW[d.r] ? d.r : "repos"; o.session = null; o.time = null; o.mode = null; })); const nx = agenda(k).next; toast(nx ? `Repos noté. ${nx.pd.name} passe à ${dayName(nx.k)}.` : "Repos noté.", true); },
  dayOn: () => { const k = cur(); act(k === today() ? "Séance remise aujourd'hui" : "Repos enlevé", () => ovSet(k, o => { o.off = null; })); },
  offPast: () => { const k = cur(); if (k >= today()) return; sheet(`<h3>Pas de séance ce jour-là</h3><p class="sm mut" style="margin:-6px 2px 14px">${longDate(k)}. Tes bilans le compteront comme un repos, pas comme une séance ratée. La séance reste à faire : la suite reste décalée.</p><div class="btns">${["malade", "blesse", "indispo", "ferme", "repos", "voyage"].map(r => `<button class="btn" data-act="dayOffPast" data-r="${r}">${cap(OFFW[r])}</button>`).join("")}</div>`); },
  dayOffPast: d => { const k = cur(); if (k >= today()) return; closeSheet(); act("Repos noté pour ce jour-là", () => ovSet(k, o => { o.off = OFFW[d.r] ? d.r : "repos"; })); },
  noMakeup: () => act("OK : tu restes au plan", () => ovSet(today(), o => { o.nomake = true; })),
  swapMeal: d => { const x = dayPlan(cur()).meals.find(y => y.id === d.id), sw = PLAN.nutrition.swaps.filter(s => s.meals.includes(d.id));
    sheet(`<h3>Remplacer · ${esc(x.slot)}</h3><p class="sm mut" style="margin:-6px 2px 12px">Les équivalences de ton plan : mêmes calories, mêmes protéines.</p>${sw.map((s, si) => `<div class="card tight"><div class="lbl">${esc(s.from)}</div>${s.to.map((t, ti) => `<button class="check" data-act="doSwap" data-id="${d.id}" data-s="${si}" data-t="${ti}"><span class="box">${I.check}</span><span class="grow b">${esc(t)}</span></button>`).join("")}</div>`).join("")}`); },
  doSwap: d => { const k = cur(), x = (k === today() ? liveMeals(k) : dayPlan(k)).meals.find(y => y.id === d.id), s = PLAN.nutrition.swaps.filter(q => q.meals.includes(d.id))[+d.s], to = s.to[+d.t], mac = s.macros || { kcal: x.kcal, p: x.p, c: x.c, f: x.f };
    closeSheet(); act(`${x.slot} noté ✓`, () => day().meals.push({ id: uid(), name: `${x.slot} : ${to}`, swap: s.macros ? to : x.items.replace(new RegExp(escRe(s.from), "i"), to), kcal: mac.kcal, prot: mac.p, carbs: mac.c, fat: mac.f, time: mealTime(x.time), planId: x.id, ...(x.live && !s.macros ? { adj: x.live.map(chgTxt).join(", ") } : {}) })); },
  cheat: d => { const c = PLAN.nutrition.cheat, n = weekCheats(cur());
    sheet(`<h3>${esc(c.label)} à la place du dîner</h3>${note(n >= c.perWeek ? "warn" : "info", n >= c.perWeek ? `Déjà ${n} cette semaine : c'est la limite (${c.perWeek}).` : `${n}/${c.perWeek} cette semaine. À la place du dîner, jamais en plus, et sans sauter le repas d'avant.`)}<div style="height:12px"></div><button class="cta acc sm" data-act="doCheat" data-id="${d.id}">Noter (~${int(c.kcal)} kcal)</button>`); },
  doCheat: d => { const c = PLAN.nutrition.cheat; closeSheet(); act(`${c.label} noté`, () => day().meals.push({ id: uid(), name: c.label, kcal: c.kcal, prot: c.p, carbs: c.c, fat: c.f, time: mealTime(dayPlan(cur()).meals.find(y => y.id === d.id)?.time), planId: d.id, kind: "cheat", ecart: true })); },
  editMeal: d => { const m = day().meals.find(x => x.id === d.id); if (m) mealSheet(m, false); },
  manualMeal: () => mealSheet({}, true),
  saveMeal: d => { const k = sheetDay(d.k), m = { name: val("eName").trim() || "Repas", kcal: num("eKcal") || 0, prot: num("eProt") || 0, carbs: num("eCarbs") || 0, fat: num("eFat") || 0, time: val("eTime") || (past() ? pastTime() : nowHM()), ecart: !!document.getElementById("eEcart")?.checked };
    if (m.kcal > 2500 && bigKcal !== m.kcal) { bigKcal = m.kcal; toast(`${int(m.kcal)} kcal pour un seul repas ? Touche encore « Enregistrer » pour confirmer.`); return; } bigKcal = 0;
    closeSheet(); act(d.id ? "Modifié" : "Ajouté", () => { const x = day(k).meals.find(y => y.id === d.id); if (x) Object.assign(x, m, x.name !== m.name ? { food: norm(m.name) } : {}); else day(k).meals.push({ id: uid(), ...m, food: norm(m.name) }); }); },
  delMeal: d => { const k = sheetDay(d.k); closeSheet(); act("Supprimé", () => { const x = day(k); x.meals = x.meals.filter(m => m.id !== d.id); }); },
  applyAdj: () => { const D = decide(); if (D.verdict !== "adjust") return; closeSheet(); act(D.action.type === "remove" ? "Retour au plan de base" : "Plan ajusté pour la semaine", () => applyDecision(D)); },
  rmAdj: d => act("Ajustement retiré", () => { const x = S.adjust.find(y => y.id === d.id); if (!x) return; if (!x.d || x.d >= today()) S.adjust = S.adjust.filter(y => y !== x); else x.end = today(); }), // les jours passés gardent leur plan
  unlock: async () => { const code = val("codeIn"); if (!code.trim() || busy) return; busy = true; render(); restore("codeIn", code);
    try { const p = await decryptPlan(code); S.plan = p; PLAN = p; planSrc = "local"; locked = false; busy = false; S.ui.demo = false; save(); lastTab = null; go("today"); toast(`Programme déverrouillé. Salut ${p.owner || ""} 👋`);
      if (pushCan()) setTimeout(() => pushProof(code).then(pr => { const P = pget(); P.proof = pr; pset(P); pushLater(500); }).catch(() => {}), 1500); }
    catch (e) { busy = false; render(); restore("codeIn", code); toast("Code incorrect. Vérifie les 5 mots."); } },
  demo: () => { locked = false; S.ui.demo = true; save(); go("today"); },
  relock: () => { closeSheet(); locked = true; render(); },
  export: async () => { const blob = new Blob([JSON.stringify({ ...S, _at: Date.now(), _coach: { mem: MEM, view: CH.view.slice(-200) } })], { type: "application/json" }), file = new File([blob], "coach-" + today() + ".json", { type: "application/json" });
    const done = () => { S.ui.lastBackup = today(); delete S.ui.backupSnooze; save(); render(); toast("Sauvegarde faite. Garde le fichier dans Fichiers ou iCloud Drive."); };
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Sauvegarde Coach" }); done(); return; } catch (e) { if (e.name === "AbortError") return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); done(); },
  photoExport: async () => {
    if (!S.photos.length) return;
    if (photoFiles?.key !== S.photos.map(p => p.id).join()) await prepPhotos();
    const files = photoFiles || [];
    if (!files.length) { toast("Aucune photo trouvée sur ce téléphone."); return; }
    if (!(navigator.canShare && navigator.canShare({ files }))) { toast("Partage d'images indisponible ici."); return; }
    try { await navigator.share({ files }); S.ui.lastPhotoExport = today(); save(); toast(`Touche « Enregistrer ${files.length} images » pour les mettre dans Photos.`); } catch (e) { if (e?.name !== "AbortError") toast("Ouvre la feuille de partage à nouveau : touche encore « Mes photos »."); }
  },
  backupLater: () => { S.ui.backupSnooze = today(); save(); render(); },
  import: () => document.getElementById("imp")?.click(),
  doRestore: () => { const x = pendingRestore; pendingRestore = null; closeSheet(); if (!x) return; if (chatBusy) { toast("Attends la fin de la réponse du coach."); return; }
    const cc = x._coach, m0 = MEM, c0 = CH, p0 = PLAN, ps0 = planSrc; delete x._coach; delete x._at;
    act(null, () => { S = migrate(x); if (S.plan) { PLAN = S.plan; planSrc = "local"; } });
    if (isObj(cc) && Array.isArray(cc.mem) && Array.isArray(cc.view)) { MEM = cc.mem.filter(isObj); CH = { v: 1, seg: null, view: cc.view.filter(isObj) }; memSave(); chatSave(); render(); }
    undoMore = { snap: undoSnap, fn: () => { MEM = m0; CH = c0; memSave(); chatSave(); PLAN = S.plan || p0; planSrc = S.plan ? "local" : ps0; } };
    toast("Données restaurées", true, 8000); },
  askCoach: () => Host.sample?.api ? go("coach") : coachSheet(),
  askCoachOld: () => coachSheet(),
  chatSend: () => {
    const b = document.getElementById("chatIn"), t = b?.value.trim(); if (!t) { b?.focus(); return; }
    if (chatBusy) { toast("Attends la fin de sa réponse."); return; }
    if (recOn) micStop(false);
    b.value = ""; b.style.height = "auto"; coachSend(t);
  },
  chatQuick: d => coachSend(d.q),
  chatRetry: d => { const m = CH.view.find(x => x.id === d.id); if (m && !chatBusy) coachSend(m.text, m.id, m.data); },
  chatReply: d => { const m = CH.view.find(x => x.id === d.id); if (!m) return; chatReply = { id: m.id, text: m.text || "" }; composerSync(); document.getElementById("chatIn")?.focus(); },
  chatReplyOff: () => { chatReply = null; composerSync(); },
  chatUndo: d => {
    const m = CH.view.find(x => x.id === d.id); if (!m || m.undone || !m.ops?.length) return;
    const dead = new Set(); for (const x of CH.view) if (x.undone) for (const o of x.ops || []) { if (o.t === "meal" || o.t === "act") dead.add(o.id); if (o.t === "workout") (o.added || []).forEach(id => dead.add(id)); }
    const kept = undoOps(m.ops, dead); m.undone = true; (CH.undone ||= []).push((m.acts.map(a => `${a.k} ${a.txt}`).join(", ").slice(0, 380) + (kept ? " (en partie : ce qui a changé depuis est gardé)" : "")));
    save(); memSave(); chatSave(); render(); toast(kept ? "Annulé, sauf ce que tu as changé depuis" : "Annulé : retiré de l'app");
  },
  chatSee: d => { if (d.t === "coach") { memSheet(); return; } sel = d.k === today() ? null : d.k; go(d.t); },
  chatMic: () => micToggle(),
  coachMem: () => memSheet(),
  memDel: d => { const i = MEM.findIndex(m => m.id === d.id); if (i < 0) return; const [m] = MEM.splice(i, 1); memSave(); (CH.undone ||= []).push(`fait effacé de ta mémoire : « ${m.text} »`); chatSave(); memSheet(); render(); },
  prefDel: d => { const was = S.prefs[d.f] || ""; if (prefTime(d.f, "")) { prefShown(d.f, was); memSheet(); } },
  notifPrefDel: d => { const was = S.prefs[d.f] || "", el = document.getElementById(T_ID[d.f]); tGen++; tWas = null; if (el) el.value = ""; prefTime(d.f, ""); prefShown(d.f, was); },
  consDel: d => { const c = S.cons.find(x => x.id === d.id); if (!c) return; S.cons = S.cons.filter(x => x !== c); (CH.undone ||= []).push(`contrainte levée : « ${c.text} »`); save(); chatSave(); memSheet(); render(); toast("Ces exercices reviennent dans tes séances."); },
  stopDeload: () => { closeSheet(); act("Fin de la semaine allégée", () => { archive("deloads", S.deload, addDays(today(), -1)); S.deload = null; }); },
  chatClear: () => sheet(`<h3>Effacer la conversation ?</h3><p class="sm mut" style="margin:-6px 2px 14px">Les messages disparaissent. Tout ce qui est noté dans l'app reste, et ce qu'il retient aussi.</p><button class="cta acc sm" data-act="doChatClear">Effacer</button><div style="height:8px"></div><button class="cta soft sm" data-act="closeSheet">Garder</button>`),
  doChatClear: () => { if (chatBusy) { toast("Attends la fin de sa réponse."); return; } CH = { v: 1, seg: null, view: [] }; chatReply = null; chatSave(); closeSheet(); render(); toast("Conversation effacée"); },
  delAct: d => act("Activité supprimée", () => { const x = day(cur()); x.acts = (x.acts || []).filter(a => a.id !== d.id); }),
  bilanAI: () => { const kind = S.ui.bil || "w", off = S.ui.boff || 0; if (Host.sample?.api) { coachSend("Analyse ce bilan et donne-moi les 3 ajustements concrets pour la suite.", null, `Données du bilan :\n${bilanBrief(kind, off)}`); return; } delete AIOUT.askOut; coachSheet(); ask("Analyse ce bilan et donne-moi les 3 ajustements concrets pour la période suivante (entraînement, nutrition, récupération), sans sortir des règles de mon plan.", bilanBrief(kind, off)); },
  photoAI: async d => { if (!Host.sample?.api) return; const id = `pa-${d.a}-${d.b}`, A = S.photos.find(p => p.id === d.a), B = S.photos.find(p => p.id === d.b); if (!A || !B || AIOUT[id]?.live) return;
    AIOUT[id] = { wait: "Préparation des photos…", live: true, prep: true }; aiPaint(id);
    let im; try { im = await Promise.all([A, B].map(async p => b64of(await shrink(await PDB.get(p.id), 1024)))); } catch (e) { AIOUT[id] = { err: "Photo illisible sur ce téléphone." }; aiPaint(id); return; }
    const wa = avg7(A.d, 1), wb = avg7(B.d, 1), ph = phaseNear(B.d), img = data => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
    aiInto(id, [{ type: "text", text: `Photo 1, avant : ${longDate(A.d)}${wa != null ? `, poids moyen ${fmt(wa)} kg` : ""}.` }, img(im[0]), { type: "text", text: `Photo 2, après : ${longDate(B.d)}${wb != null ? `, poids moyen ${fmt(wb)} kg` : ""}.` }, img(im[1]),
      { type: "text", text: `Tu es son coach. Ce sont deux photos de progression de l'utilisateur, même pose (${poseName(A.pose)}), à ${plural(diffDays(A.d, B.d), "jour")} d'écart. Phase actuelle de son plan : ${ph?.name || "?"}. Français, tutoiement, direct, 120 mots maximum, pas de titre. Dis ce qui a visiblement changé (silhouette, taille, épaules, dos, définition), ce qui n'a pas bougé, et ce que ça dit de sa phase. Reste factuel et prudent : la lumière, l'angle et la distance trompent, signale-le s'ils diffèrent. N'invente pas de pourcentage de gras, ne juge pas le corps, pas de conseil médical.` }], "Claude compare tes photos…"); },
  saveKey: async () => { const k = val("keyIn").trim(); if (!k || busy) return;
    if (!/^sk-ant-/.test(k)) { toast("Ce n'est pas une clé Anthropic : elle commence par sk-ant-."); return; }
    busy = true; settingsSheet(); restore("keyIn", k);
    try { const c = await apiClient(k), st = c.beta.messages.stream(apiReq("Réponds seulement : OK", { max: 2000 })), msg = await st.finalMessage(); aiCost(msg.usage); apiText(msg);
      localStorage.setItem(KEYK, k); Host.sample = apiSample; busy = false; settingsSheet(); render(); toast(`Clé OK · ${AI_NAME} répond`); }
    catch (e) { busy = false; settingsSheet(); restore("keyIn", k); toast(aiWhy(apiErr(e))); } },
  testKey: async () => { if (busy) return; busy = true; settingsSheet();
    try { const r = await apiStream("Réponds seulement : OK", null, { max: 2000 }); busy = false; settingsSheet(); toast(`${AI_NAME} répond : ${r.text.slice(0, 20)}`); }
    catch (e) { busy = false; settingsSheet(); toast(aiWhy(e)); } },
  delKey: () => { try { localStorage.removeItem(KEYK); } catch (e) {} if (Host.kind !== "claude") Host.sample = null; settingsSheet(); render(); toast("Clé retirée de ce téléphone."); },
  copyLink: () => { const u = location.href.split("#")[0]; (navigator.clipboard?.writeText(u) || Promise.reject()).then(() => toast("Lien copié. Colle-le dans la barre de Safari."), () => toast(u)); },
  laterInstall: () => { hideInstall = true; render(); },
  lockAnyway: () => { lockOk = true; render(); },
  ask: d => { const q = d.q || val("askText").trim(); if (q) ask(q); },
  aiWorkout: () => { const s = sumShown || S.lastSummary; if (!s || !Host.sample) return;
    const hist = s.recs.map(x => `${x.name} : ${history(x.name, null, s.k ? addDays(s.k, 1) : null).slice(-4).map(z => z.k.slice(5) + " " + z.sets.map(y => y.reps + "×" + y.kg).join(", ")).join(" | ")}`).join("\n");
    aiInto("aiOut", `Tu es un coach de musculation. Français, tutoiement, direct. Règles du programme : ${PLAN.program.rules.map(x => x.t + " : " + x.d).join(" ")}\nAnalyse la séance et donne 3 conseils courts pour la prochaine (charges, répétitions, technique, récupération). Pas de titre, 90 mots maximum.\nSéance ${s.name}${s.k && s.k !== today() ? " du " + longDate(s.k).toLowerCase() : ""}, ${s.dur ? Math.round(s.dur / 60000) + " min, " : ""}${s.sets} séries, ${int(s.volume)} kg.\nHistorique (date reps×kg) :\n${hist}`, "Analyse de ta séance…"); },
  dictate: () => { const dz = Host.dict; if (!dz) return;
    if (dictating) { dz.stop().catch(() => {}); return; }
    try { dz.start().catch(e => { if (e?.code === "not_granted") { Host.dict = null; render(); } }); } catch (e) {} },
};
function restore(id, v) { const e = document.getElementById(id); if (e) e.value = v; }

/* ================= Rendu, navigation ================= */
function go(t) { tab = t; chatStick = true; render(); if (t === "coach") chatScroll(true); else window.scrollTo(0, 0); }
function render() {
  memo = null;
  const app = document.getElementById("app");
  const keep = ["mealText", "codeIn", "keyIn"].map(id => [id, document.getElementById(id)?.value]);
  if (locked) { app.innerHTML = viewLock(); composerSync(); document.getElementById("tabs").innerHTML = ""; document.getElementById("restbox").innerHTML = ""; lastTab = "lock"; return; }
  app.innerHTML = { today: viewToday, gym: viewGym, food: viewFood, coach: viewCoach, track: viewTrack }[tab]();
  for (const [id, v] of keep) if (v && !busy) restore(id, v);
  if (tab !== lastTab) { app.classList.remove("anim"); void app.offsetWidth; app.classList.add("anim"); clearTimeout(render.t); render.t = setTimeout(() => app.classList.remove("anim"), 1100); lastTab = tab; }
  document.getElementById("tabs").innerHTML = TABS.map(([k, l, icn]) => `<button class="${k === tab ? "on" : ""}" data-act="go" data-t="${k}" aria-label="${l}">${icn}${l}${k === "gym" && S.active ? '<i class="dot"></i>' : ""}</button>`).join("");
  const rb = restHTML(); document.getElementById("restbox").innerHTML = rb; document.body.classList.toggle("resting", !!rb);
  hydratePhotos(app);
  ringsGo(app);
  composerSync();
  if (tab === "coach") chatScroll();
  celebrate();
}
function tick(force) {
  const r = S.rest;
  // Pas de bip en retard : revenu dans l'app 2 min après la fin du repos, on ne sonne plus.
  if (r && !r.beeped && r.until <= Date.now()) { r.beeped = true; save(); if (Date.now() - r.until < 3000) beep(); force = true; }
  wakeSync();
  if (r && r.until + 10000 < Date.now()) { S.rest = null; save(); force = true; }
  if (force) { const rb = restHTML(); document.getElementById("restbox").innerHTML = rb; document.body.classList.toggle("resting", !!rb); }
  else if (S.rest) { const t = document.getElementById("restT"); if (t) { const left = (S.rest.until - Date.now()) / 1000; t.textContent = mmss(left); const pr = document.querySelector(".restbar .pr"); if (pr) { const c = +pr.getAttribute("stroke-dasharray"); pr.setAttribute("stroke-dashoffset", c * Math.max(0, left / S.rest.total)); } } }
  if (S.active) for (const id of ["elapsed", "elapsed2"]) { const el = document.getElementById(id); if (el) el.textContent = mmss((Date.now() - S.active.start) / 1000); }
}
setInterval(tick, 250);
// Écran gardé allumé pendant une séance en direct : le minuteur de repos reste visible et sonne à l'heure.
let wake = null, wakeT = 0;
function wakeSync() {
  const want = !!S.active && !S.active.edit && !S.active.late && !document.hidden && !staleActive();
  if (want && !wake && navigator.wakeLock && Date.now() - wakeT > 10000) { wakeT = Date.now();
    navigator.wakeLock.request("screen").then(l => { if (!S.active) { l.release().catch(() => {}); return; } wake = l; l.addEventListener("release", () => { if (wake === l) wake = null; }); }).catch(() => {}); }
  else if (!want && wake) { const l = wake; wake = null; l.release().catch(() => {}); }
}

// Gestes qui méritent un petit « clic » sous le doigt : valider, cocher, démarrer, finir.
const HAPT = new Set(["set", "habit", "eatPlan", "warm", "fin", "startForm", "startPlain", "startLate", "finish", "doSwap", "doCheat", "quick", "mealSubmit", "chatSend", "saveMeal", "padOk", "garSync", "export"]);
document.addEventListener("click", e => {
  unlockAudio();
  const el = e.target.closest("[data-act]"); if (!el) return;
  const f = A[el.dataset.act]; if (f) { e.preventDefault(); if (HAPT.has(el.dataset.act) && !el.disabled) hapt(); f(el.dataset, el); pop(el.dataset); }
});
// Seul ce que tu viens de cocher rebondit (l'écran est redessiné à chaque geste : sans ça, tout rebondirait).
function pop(d) {
  const sel = d.act === "habit" ? `[data-act="habit"][data-id="${d.id}"]` : d.act === "set" ? `[data-act="set"][data-i="${d.i}"][data-s="${d.s}"]` : null;
  const n = sel && document.querySelector(sel); if (!n) return;
  const box = d.act === "set" ? n.closest(".srow") : n; if (box?.classList.contains(d.act === "set" ? "done" : "on")) box.classList.add("pop");
}
// Restaurer : d'abord ce que contient la sauvegarde face à ce qu'il y a dans l'app. Rien n'est remplacé sans ton oui.
let pendingRestore = null;
function dataOf(x) { const ks = Object.keys(isObj(x.days) ? x.days : {}).filter(k => { const d = x.days[k]; return isObj(d) && ((Array.isArray(d.meals) && d.meals.length) || (Array.isArray(d.sets) && d.sets.length) || d.workout); }).sort();
  return { ks, n: ks.length, first: ks[0], last: ks[ks.length - 1], wo: ks.filter(k => x.days[k].workout).length, w: Array.isArray(x.weights) ? x.weights.length : 0 }; }
const dataLine = (b, empty) => b.n ? `${plural(b.n, "jour noté", "jours notés")}, du ${shortDate(b.first)} au ${shortDate(b.last)} · ${plural(b.wo, "séance")} · ${plural(b.w, "pesée")}` : empty;
function restoreSheet(x) {
  const b = dataOf(x), c = dataOf(S), lost = c.ks.filter(k => !b.last || k > b.last).length, at = +x._at > 0 ? keyOf(new Date(+x._at)) : null; pendingRestore = x;
  sheet(`<h3>Restaurer cette sauvegarde ?</h3><p class="sm mut" style="margin:-6px 2px 12px">Tout ce qui est dans l'app est remplacé par la sauvegarde${isObj(x._coach) ? ", la conversation et la mémoire du coach aussi" : ""}. Tes photos restent.</p>
    <div class="rule"><b>La sauvegarde${at ? ` du ${longDate(at).toLowerCase()}` : ""}</b>${dataLine(b, "Aucun jour noté.")}</div>
    <div class="rule"><b>Ton app maintenant</b>${dataLine(c, "Rien de noté pour l'instant.")}</div>
    ${lost ? note("warn", `<b>Tu perdrais ${plural(lost, "jour noté", "jours notés")}</b> : la sauvegarde s'arrête ${b.last ? `au ${shortDate(b.last)}` : "avant"}. Dans le doute, garde tes données.`) + '<div style="height:12px"></div>' : ""}
    <button class="cta ${lost ? "soft" : "acc"} sm" data-act="doRestore">Remplacer par la sauvegarde</button><div style="height:8px"></div><button class="cta ${lost ? "acc" : "soft"} sm" data-act="closeSheet">Garder mes données</button>`);
}
document.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset?.change === "statEx") { statEx = el.value; render(); }
  if (el.dataset?.change === "cmpA" || el.dataset?.change === "cmpB") { S.ui[el.dataset.change === "cmpA" ? "ca" : "cb"] = el.value; save(); cmpSheet(); }
  if (el.id === "photoIn" && el.files?.[0]) addPhoto(el.files[0]);
  if (el.id === "dayIn" && el.value) setDay(el.value);
  if (T_F[el.id] && !tFill(el)) prefTime(T_F[el.id], el.value); // le sélecteur reste ouvert : le résultat est montré à sa fermeture
  if (el.id === "imp" && el.files?.[0]) { if (chatBusy) { toast("Attends la fin de la réponse du coach."); el.value = ""; return; } const f = el.files[0], r = new FileReader(); el.value = ""; // le même fichier peut être rechoisi
    r.onload = () => { let x; try { x = JSON.parse(r.result); } catch (e) {} if (!isObj(x) || !isObj(x.days)) { toast("Fichier invalide : ce n'est pas une sauvegarde de Coach."); return; } restoreSheet(x); }; r.readAsText(f); }
});
document.addEventListener("focusin", e => { const f = T_F[e.target.id]; if (f) tWas = { f, v: S.prefs[f] || "", fill: null, moved: false }; });
document.addEventListener("focusout", e => { const el = e.target, f = T_F[el.id]; if (!f) return; const w = tWas?.f === f ? tWas : null, was = w ? w.v : S.prefs[f] || "", g = tGen; tWas = null;
  if (w && !w.v && w.fill != null && !w.moved && el.value === w.fill) el.value = ""; // seulement ouvert puis refermé : l'heure mise par l'iPhone n'est pas gardée
  setTimeout(() => { if (g !== tGen) return; prefTime(f, el.value); prefShown(f, was); notifFill(); }, 0); }); // après le focus suivant : un champ en cours n'est jamais repeint
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  if (e.target.id === "mealText") { e.preventDefault(); submitMeal(); }
  if (e.target.id === "codeIn") { e.preventDefault(); A.unlock(); }
  if (e.target.id === "askText") { e.preventDefault(); A.ask({}); }
  if (e.target.id === "chatIn") { e.preventDefault(); A.chatSend(); }
  if (e.target.id === "garKeyIn") { e.preventDefault(); A.garSave(); }
  if (e.target.id === "nCodeIn") { e.preventDefault(); A.notifCode(); }
});
document.addEventListener("input", e => { if (e.target.id === "cmpR") { const v = +e.target.value; document.getElementById("cmpB")?.style.setProperty("clip-path", `inset(0 ${100 - v}% 0 0)`); document.getElementById("cmpL")?.style.setProperty("left", v + "%"); } if (e.target.tagName === "TEXTAREA") { e.target.style.height = "auto"; e.target.style.height = Math.min(120, e.target.scrollHeight) + "px"; } });
document.getElementById("toastUndo").onclick = () => { if (undoSnap) { const sn = undoSnap, full = undoMore?.snap === sn, g = S.gar, gw = S.weights.filter(w => w.src === "garmin"); S = JSON.parse(sn); undoSnap = null;
    // Annuler ton dernier geste ne doit pas effacer ce que la montre a envoyé entre-temps. Une restauration annulée, elle, remet tout comme avant.
    if (full) undoMore.fn(); else if (g) { S.gar = g; for (const w of gw) if (!S.weights.some(x => x.d === w.d)) S.weights.push(w); } undoMore = null; save(); render(); } document.getElementById("toast").classList.remove("show"); };
document.getElementById("sheetBg").onclick = closeSheet;
document.addEventListener("focusin", e => { if (e.target.id === "chatIn") { document.body.classList.add("kb"); setTimeout(() => chatScroll(true), 350); } });
document.addEventListener("focusout", e => { if (e.target.id === "chatIn") setTimeout(() => { if (document.activeElement?.id !== "chatIn") { const st = chatStick; document.body.classList.remove("kb"); if (st) chatScroll(true); } }, 100); });
window.addEventListener("scroll", () => { if (tab === "coach") chatStick = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 140; }, { passive: true });
// Revenu après 30 min : retour sur aujourd'hui, pour ne pas noter sur un vieux jour par erreur.
let hiddenAt = 0;
// Mises à jour : vérifiées à l'ouverture et au retour, appliquées par un rechargement seulement quand rien n'est en cours
// (au départ de l'app, ou à l'ouverture avant le premier toucher). Les données sont déjà enregistrées.
let swNew = false, touched = false;
document.addEventListener("pointerdown", () => { touched = true; }, { capture: true, once: true });
document.addEventListener("touchstart", () => {}, { passive: true }); // sans lui, iPhone ne montre pas l'effet d'appui des boutons (:active)
const swSafe = () => !chatBusy && !busy && !recOn && !dictating && !pushT && !pushBusy && !document.getElementById("sheet").classList.contains("show")
  && ![...document.querySelectorAll("#chatIn, #app textarea, #app input[type=text], #app input:not([type])")].some(x => x.value.trim());
function swApply(force) {
  if (!swNew || !swSafe() || (!force && touched)) return;
  try { if (Date.now() - (+localStorage.getItem("coach.swr") || 0) < 120000) return; localStorage.setItem("coach.swr", String(Date.now())); } catch (e) { return; }
  try { sessionStorage.setItem("coach.view", JSON.stringify({ tab, sel, at: Date.now() })); } catch (e) {} // tu retrouves l'onglet et le jour où tu étais
  location.reload();
}
function swCheck(upd) { try { navigator.serviceWorker?.getRegistration?.().then(r => { if (upd) r?.update().catch(() => {}); (navigator.serviceWorker.controller || r?.active)?.postMessage("check"); }).catch(() => {}); } catch (e) {} }
document.addEventListener("visibilitychange", () => { if (document.hidden) { hiddenAt = Date.now(); if (pushT) { clearTimeout(pushT); pushT = 0; pushSync(false, true); } swApply(true); return; }
  // Revenu après plus de 15 s pendant une réponse de l'IA : sans nouvelles du flux dans les 12 s, il est coupé (iOS l'a souvent tué).
  const away = Date.now() - hiddenAt;
  if (WD.stops.size && away > 15000) { WD.last = Date.now(); WD.limit = 12000; }
  // Une feuille ouverte sur l'ancien jour est fermée aussi : sinon elle enregistrerait au mauvais jour.
  if (sel && !S.active && away > 30 * 60000) { sel = null; closeSheet(); window.scrollTo(0, 0); }
  if (away > 60000) { swApply(true); swCheck(true); } // une mise à jour publiée arrive sans fermer l'app
  if (!document.getElementById("sheet").classList.contains("show")) { render(); checkpointPopup(); } // bilan du lundi / du 1er aussi au retour d'arrière-plan
  garSync(); pushLater(2500); });
setInterval(() => { if (!document.hidden) garSync(); }, 5 * 60000); // montre : toutes les 5 minutes tant que l'app est ouverte
setInterval(() => { if (!document.hidden) pushLater(0); }, 30 * 60000); // notifications : le planning suit l'heure qui avance
try { window.claude?.hot?.snapshot?.(() => ({ tab })); } catch (e) {}

(async () => {
  await loadPlan();
  // Rechargé pour une mise à jour pendant que l'app dormait : même onglet ; même jour s'il y a moins de 30 min (sinon aujourd'hui, comme au retour d'arrière-plan).
  try { const v = JSON.parse(sessionStorage.getItem("coach.view") || "null"), age = Date.now() - (+v?.at || 0); sessionStorage.removeItem("coach.view");
    if (v && age < 12 * 3600e3) { if (TABS.some(x => x[0] === v.tab)) tab = v.tab; if (typeof v.sel === "string" && age < 30 * 60000 && /^\d{4}-\d{2}-\d{2}$/.test(v.sel) && v.sel < today()) sel = v.sel; } } catch (e) {}
  // Ouvert en touchant une notification : son onglet (repas → Aujourd'hui, séance → Séance), puis l'adresse redevient propre.
  try { const v = new URLSearchParams(location.search).get("v"); if (v) { if (TABS.some(x => x[0] === v)) { tab = v; sel = null; } window.history.replaceState(null, "", location.pathname); } } catch (e) {} // « history » de l'app = historique des séries
  if (S.active) tab = "gym";
  try { if (!window.indexedDB) photosOK = false; else await Promise.race([PDB.open(), new Promise((_, rej) => setTimeout(() => rej(0), 3000))]); } catch (e) { photosOK = false; }
  aiBoot();
  // Photos supprimées ou remplacées : l'image part seulement maintenant, « Annuler » a donc toujours pu la retrouver.
  if (photosOK && S.ui.trash?.length) { const keep = new Set(S.photos.map(p => p.id)); for (const id of S.ui.trash) if (!keep.has(id)) PDB.del(id).catch(() => {}); S.ui.trash = []; save(); }
  try { if (installed()) navigator.storage?.persist?.().catch(() => {}); } catch (e) {} // demande à iOS de ne jamais purger les données de l'app
  // Une fois : en v14, toucher un champ d'heure vide sur iPhone y mettait l'heure du moment, sans moyen de l'enlever.
  // Une séance d'habitude en pleine nuit (avant 4 h, l'app ne l'apprendrait jamais) ou à la même minute que le coucher vient de là.
  let fix15 = 0;
  if (!S.ui.fix15) { const p = S.prefs, same = !!p.train && p.train === p.bed, gone = [];
    if (p.train && (same || +p.train.slice(0, 2) < DAY_START)) { delete p.train; gone.push("heure de séance habituelle oubliée"); }
    if (p.bed && same) { delete p.bed; gone.push("heure de coucher oubliée"); }
    if (gone.length) { (CH.undone ||= []).push(...gone); chatSave(); fix15 = gone.length; }
    S.ui.fix15 = 1; save(); }
  render();
  if (fix15) toast(fix15 > 1 ? "Heures de séance et de coucher mises par erreur : retirées, l'app reprend l'auto." : "Heure de séance mise par erreur en pleine nuit : retirée, l'app reprend l'auto.", false, 6000);
  checkpointPopup();
  claudeBoot();
  garSync();
  if ("serviceWorker" in navigator && !window.claude) try {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("message", e => { if (e.data === "updated") { swNew = true; swApply(); } else if (isObj(e.data) && typeof e.data.go === "string") pushGo(e.data.go); });
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) { swNew = true; swApply(); } });
    navigator.serviceWorker.register("sw.js").then(() => swCheck()).catch(() => {});
    if (pushCan()) { swReady().catch(() => {}); if (pget().on) pushLater(3000); }
  } catch (e) {}
})();
