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
const longDate = k => cap(dOf(k).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
const shortDate = k => dOf(k).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(".", "");
const hmTxt = t => t ? t.replace(":", " h ") : "";
const restTxt = s => s >= 60 ? (s % 60 ? `${Math.floor(s / 60)} min ${s % 60}` : `${s / 60} min`) : `${s} s`;
const round2 = n => Math.round(n * 100) / 100;
const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  warn() { if (!LS.warned) { LS.warned = true; setTimeout(() => toast("Mémoire de Coach pleine : sauvegarde tes données (Réglages) avant tout."), 0); } } };

/* ================= État ================= */
const KEY = "coach.v1";
const blankDay = () => ({ meals: [], sets: [], checks: {}, workout: null, done: false });
const fresh = () => ({ v: 3, plan: null, days: {}, weights: [], waist: [], next: {}, active: null, rest: null, adjust: [], lastSummary: null, photos: [], badges: {}, seen: {}, deload: null, refeed: null, refeeds: [], deloads: [], lvlSeen: null, ui: { kcal: "left" } });
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
function migrate(s) {
  const b = fresh(); if (!s || typeof s !== "object") return b;
  const m = { ...b, ...s, v: 3, ui: { ...b.ui, ...(isObj(s.ui) ? s.ui : {}) } };
  m.days = isObj(m.days) ? m.days : {};
  // Une entrée abîmée est ignorée, jamais l'ensemble : une seule donnée cassée ne doit pas effacer des mois de suivi.
  for (const k in m.days) { const d = m.days[k]; if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isObj(d)) { delete m.days[k]; continue; }
    m.days[k] = { ...blankDay(), ...d, checks: isObj(d.checks) ? d.checks : {}, meals: Array.isArray(d.meals) ? d.meals.filter(isObj) : [], sets: Array.isArray(d.sets) ? d.sets.filter(isObj) : [], ...(d.acts ? { acts: Array.isArray(d.acts) ? d.acts.filter(isObj) : [] } : {}) }; }
  for (const f of ["weights", "waist", "adjust", "photos", "refeeds", "deloads"]) m[f] = Array.isArray(m[f]) ? m[f].filter(x => isObj(x) && (f === "adjust" || typeof x.d === "string" || x.from)) : [];
  for (const f of ["badges", "seen"]) if (!m[f] || typeof m[f] !== "object" || Array.isArray(m[f])) m[f] = {};
  if (!m.next || typeof m.next !== "object") m.next = {};
  if (m.active && !m.active.v3) { m.active = null; m.rest = null; }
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
const mealTime = planT => past() ? planT || pastTime() : planT && hm(planT) <= nowMin() ? planT : nowHM();
function setDay(k) { const t = today(); if (!k || k > t) k = t; sel = k === t ? null : k; openDay = null; render(); window.scrollTo(0, 0); }
const cur = () => sel && sel < today() ? sel : today();
const past = () => cur() !== today();
const day = (k = cur()) => (S.days[k] ||= blankDay());
const peek = k => S.days[k] || blankDay();

/* ================= Hôte : téléphone seul ou dans Claude ================= */
const Host = { kind: "local", col: null, ready: false, sample: null, dict: null, written: {}, busy: {}, again: false, note: "" };
function coreDoc() { const { v, weights, waist, next, active, rest, adjust, lastSummary, ui, photos, badges, seen, deload, refeed, lvlSeen } = S; return { v, weights, waist, next, active, rest, adjust, lastSummary, ui, photos, badges, seen, deload, refeed, lvlSeen }; }
let flushT;
// Mémoire du téléphone pleine : on libère d'abord la place prise par la conversation du coach (tes données passent avant).
function save() { memo = null; const j = JSON.stringify(S); if (!LS.set(KEY, j)) { try { CH.seg = null; CH.view = CH.view.slice(-40); jset(CHATK, CH); } catch (e) {} if (!LS.set(KEY, j)) { LS.full = true; LS.warn(); } } if (LS.full && LS.get(KEY) === j) LS.full = false; if (Host.ready && Host.col) { clearTimeout(flushT); flushT = setTimeout(flush, 600); } }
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
function dayPlan(k) {
  const ph = phaseNear(k), N = PLAN.nutrition.days, rf = refeedOn(k) && N[PLAN.phases[0].day], base = rf || N[ph.day] || Object.values(N)[0];
  const adj = rf ? [] : S.adjust.filter(a => a.phase === ph.id && (!a.d || a.d <= k) && (!a.end || k < a.end));
  const meals = base.meals.map(m => { const a = adj.filter(x => x.meal === m.id); return a.length ? { ...m, kcal: m.kcal + sum(a, x => x.kcal), c: m.c + sum(a, x => x.c || 0), adj: a.map(x => x.text) } : m; });
  return { ...base, kcal: base.kcal + sum(adj, a => a.kcal), c: base.c + sum(adj, a => a.c || 0), meals, phase: ph };
}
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
const totalSets = (pd, k) => sum(pd.exercises, e => { const n = exSets(e, k).length; return deloadOn(k) ? Math.max(1, n - 1) : n; }); // semaine allégée : une série de moins
function lastWorkout(before) { let b = null; for (const k in S.days) { const w = S.days[k].workout; if (w && (!before || k < before) && (!b || k > b.k)) b = { k, id: w.dayId }; } return b; }
function sessionFor(k) {
  const days = progDays(), d = peek(k), wd = dow(k);
  if (d.workout) return { pd: days.find(x => x.id === d.workout.dayId) || days[0], done: true };
  const last = lastWorkout(k);
  let pd;
  if (last) { const i = days.findIndex(x => x.id === last.id); pd = days[(i + 1) % days.length]; }
  else pd = days.find(x => x.dow === wd) || days.find(x => x.dow > wd) || days[0];
  return { pd, done: false, rest: !days.some(x => x.dow === wd) };
}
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
let undoSnap = null, toastT;
function toast(msg, undo = false) {
  if (LS.full && undo) { msg = "Pas enregistré : mémoire du téléphone pleine."; undo = false; } // jamais « noté ✓ » sur un ajout perdu
  document.getElementById("toastText").textContent = msg;
  document.getElementById("toastUndo").classList.toggle("hidden", !undo);
  const t = document.getElementById("toast"); t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600);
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
      const liquid = /lait|jus|soda|biere|vin|boisson|cafe|alcool/.test(norm(f.n));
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
  const dp = dayPlan(k), d = peek(k), m = macros(d.meals), now = nowMin(), isToday = k === today(), tips = [];
  const eaten = id => d.meals.some(x => x.planId === id);
  const trained = !!d.workout || (S.active && S.active.k === k);
  const post = dp.meals.find(x => x.post), wEnd = d.workout?.end ? new Date(d.workout.end) : null;
  // Repas d'après séance : coché dans le plan, ou au moins 20 g de protéines notés après la fin de la séance.
  const after = wEnd ? tOrd(pad(wEnd.getHours()) + ":" + pad(wEnd.getMinutes())) - 15 : post ? hm(post.time) - 60 : 0;
  const postOk = post && (eaten(post.id) || sum(d.meals.filter(x => tOrd(x.time) >= after), x => x.prot) >= 20);
  if (isToday && post && !postOk && trained) tips.push({ k: "warn", t: `<b>Repas après la salle : obligatoire.</b> ${esc(post.items)}.` });
  const ban = PLAN.habits.find(h => h.id === "noenergy");
  if (ban && (!ban.until || k <= ban.until) && d.meals.some(x => /boisson energisante/.test(x.food || norm(x.name)))) tips.push({ k: "warn", t: "Monster ou Celsius noté : c'est la première piste pour ta fatigue. Un café avant 15 h à la place." });
  if (d.meals.some(x => /^cafe/.test(x.food || norm(x.name)) && tOrd(x.time) >= 15 * 60)) tips.push({ k: "warn", t: "Café après 15 h : il coûte environ 45 min de sommeil. Demain, avant 15 h." });
  if (d.meals.some(x => x.ecart && x.kind !== "cheat")) tips.push({ k: "info", t: "Écart noté. Pas de panique : reprends le plan au prochain repas, sans compenser." });
  const cheat = PLAN.nutrition.cheat;
  if (cheat && weekCheats(k) > cheat.perWeek) tips.push({ k: "warn", t: `Déjà ${weekCheats(k)} écarts (${esc(cheat.label.toLowerCase())}) cette semaine : la limite, c'est ${cheat.perWeek}.` });
  const left = dp.kcal - m.kcal, leftP = dp.p - m.protein;
  if (left < -150) tips.push({ k: "warn", t: `Tu dépasses de ${int(-left)} kcal. Pour la suite : protéines maigres et légumes, pas de féculents ni de sucre.` });
  if (isToday) {
    const next = dp.meals.find(x => !eaten(x.id) && hm(x.time) + 90 >= now);
    const missed = dp.meals.filter(x => !eaten(x.id) && hm(x.time) + 90 < now);
    if (next && left > 0) tips.push({ k: "next", id: "next", t: `<b>Prochain repas à ${hmTxt(next.time)} · ${esc(next.slot)}</b><br><span class="mut">${esc(next.items)}</span>` });
    if (missed.length && left > 300) tips.push({ k: "info", id: "missed", t: `${missed.map(x => esc(x.slot)).join(", ")} : pas encore coché${missed.length > 1 ? "s" : ""}. Mangé ? Touche « Mangé » dans le plan, plus bas.` });
    if (leftP > 30 && now > 18 * 60 && left > -150) tips.push({ k: "info", id: "prot", t: `Il te manque ${int(leftP)} g de protéines : ne saute ni la collation ni le dîner.` });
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
function analysis() {
  const k = today(), ph = phaseNear(k);
  const avg = end => { const from = addDays(end, -6); const ws = S.weights.filter(w => w.d >= from && w.d <= end); return ws.length >= 3 ? sum(ws, w => w.kg) / ws.length : null; };
  const a0 = avg(k), a1 = avg(addDays(k, -7)), a2 = avg(addDays(k, -14));
  const loss1 = a0 != null && a1 != null ? a1 - a0 : null, loss2 = a1 != null && a2 != null ? a2 - a1 : null;
  const rules = PLAN.tracking.rules?.[ph.id] || [], hasMetric = rules.some(r => r.metric);
  let rule = null;
  for (const r of rules) {
    if (r.skipWeeks) { const dd = diffDays(ph.from, k); if (dd >= 0 && dd < 7 * r.skipWeeks) { rule = r; break; } continue; }
    if (r.else) { rule = loss1 == null && hasMetric ? { wait: true, do: "Pas encore assez de pesées : il en faut 3 par semaine pour comparer les moyennes d'une semaine à l'autre." } : r; break; }
    const vals = (r.weeks === 2 ? [loss1, loss2] : [loss1]).map(v => v == null ? null : (r.metric === "gain" ? -v : v));
    if (vals.some(v => v == null)) continue;
    if (vals.every(v => r.op === ">" ? v > r.v : v < r.v)) { rule = r; break; }
  }
  return { a0, a1, loss1, loss2, rule, ph };
}

/* ================= Séance : logique ================= */
const exT = e => ({ rest: e.rest || 90, inc: e.inc ?? 2.5, unit: e.unit || "", rir: e.rir || "", cue: e.cue || "", perHand: !!e.perHand, muscle: e.muscle || "" });
function startWorkout(dayId, form = "ok", after = false) {
  const k = cur(), back = k < today(), late = back || after, pd = progDays().find(d => d.id === dayId); if (!pd) return;
  if (peek(k).workout) { toast(late ? "Séance déjà notée ce jour-là : touche Corriger." : "Séance déjà faite aujourd'hui. Jamais deux le même jour."); return; }
  unlockAudio();
  const wid = uid();
  const exs = pd.exercises.map(e => {
    const rec = back ? null : S.next[e.name], prev = lastSession(e.name, null, k);
    const sets = exSets(e, k).slice(0, deloadOn(k) ? Math.max(1, exSets(e, k).length - 1) : undefined).map((s, i) => {
      const r = rec?.sets?.[i], p = prev?.sets[i] || prev?.sets[prev.sets.length - 1];
      // Première fois : reps au bas de la fourchette. Cocher sans modifier ne doit pas faire monter la charge la fois suivante.
      return { id: uid(), min: s.min, max: s.max, kg: r?.kg ?? p?.kg ?? s.kg ?? 0, reps: r?.reps ?? p?.reps ?? s.min, done: false };
    });
    return { name: e.name, alt: e.alt || "", useAlt: false, t: exT(e), sets };
  });
  act(null, () => { S.active = { v3: 1, id: wid, k, dayId, name: pd.name, start: Date.now(), cur: 0, warm: false, fin: {}, exs, form, deload: deloadOn(k), ...(late ? { late: true } : {}) }; S.rest = null; tab = "gym"; });
  window.scrollTo(0, 0);
  toast(back ? `Séance du ${longDate(k).toLowerCase()} : touche ✓ sur chaque série faite.` : late ? "Touche ✓ sur chaque série faite, puis Enregistrer." : deloadOn(k) ? "Semaine allégée : une série de moins partout." : form === "top" ? "En forme : vise le haut de la fourchette, sans toucher à la réserve. 🔥" : form === "vide" ? "Séance normale, en gardant ta réserve. Je surveille." : "C'est parti. Bonne séance 💪");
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
const planned = k => progDays().some(x => x.dow === dow(k));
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
function perfectWeeks() { return M("pw", () => { let n = 0; for (let mon = monday(startKey()); addDays(mon, 6) < today(); mon = addDays(mon, 7)) { const ks = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).filter(k => k >= startKey()); if (ks.length === 7 && ks.every(k => !planned(k) || peek(k).workout) && ks.filter(valid).length >= 5) n++; } return n; }); }
const avg7 = (k, min = 3) => { const a = S.weights.filter(w => w.d >= addDays(k, -6) && w.d <= k); return a.length >= min ? sum(a, w => w.kg) / a.length : null; };
function periodStats(from, to) {
  const t = today(), end = to > t ? t : to, ks = []; for (let k = from; k <= end; k = addDays(k, 1)) ks.push(k);
  // Le jour en cours ne pèse sur la note et les moyennes qu'une fois validé : un mardi à 19 h ne doit pas plomber la semaine.
  const live = ks[ks.length - 1] === t && dayScore(t).total < 70, f0 = scoreFrom(), kd = (live ? ks.slice(0, -1) : ks).filter(k => k >= f0);
  const sc = kd.map(dayScore), sets = ks.flatMap(k => peek(k).sets), logged = kd.filter(k => peek(k).meals.length >= 2);
  const plannedN = ks.filter(k => planned(k) && k >= f0 && (k < t || peek(k).workout)).length, done = ks.filter(k => peek(k).workout).length;
  const mk = k => macros(peek(k).meals), prs = [...new Set(ks.flatMap(k => prEvents()[k] || []))];
  const ups = [];
  for (const name of new Set(sets.map(s => s.ex))) {
    const before = Object.keys(S.days).filter(k => k < from).flatMap(k => S.days[k].sets.filter(s => s.ex === name)), inW = sets.filter(s => s.ex === name);
    if (!before.length) continue; const b0 = before.reduce((a, s) => score(s) > score(a) ? s : a), b1 = inW.reduce((a, s) => score(s) > score(a) ? s : a);
    if (score(b1) > score(b0)) ups.push({ name, a: b0, b: b1, gain: score(b1) / score(b0) - 1 });
  }
  const span = ks.length, prevFrom = addDays(from, -span), prevVol = sum(Object.keys(S.days).filter(k => k >= prevFrom && k < from), k => volOf(S.days[k].sets));
  const waistIn = S.waist.filter(w => w.d >= from && w.d <= end).sort(byD), waistPrev = S.waist.filter(w => w.d < from).sort(byD).pop();
  return {
    from, start: ks.find(k => k >= f0) || from, end, days: kd.length, live, sc, avg: sc.length ? sum(sc, s => s.total) / sc.length : 0, valid: sc.filter(s => s.total >= 70).length,
    plannedN, done, sets: sets.length, vol: volOf(sets), prevVol, prs, ups: ups.sort((a, b) => b.gain - a.gain),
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
function adaptive() { return M("adapt", () => {
  const t = today(), from = addDays(t, -20), ks = []; for (let k = from; k < t; k = addDays(k, 1)) ks.push(k);
  const logged = ks.filter(k => peek(k).meals.length >= 2 && macros(peek(k).meals).kcal >= dayPlan(k).kcal * .5);
  const wA = avg7(addDays(from, 6)), wB = avg7(addDays(t, -1)), span = diffDays(addDays(from, 6), addDays(t, -1));
  const floor = (PLAN.tracking.goals || []).flatMap(g => g.items).find(i => i.floor)?.floor || null;
  const cur = avg7(t) ?? avg7(t, 1), ph = phaseNear(t), band = paceBand(ph);
  const base = { logged: logged.length, need: Math.max(0, 10 - logged.length), floor, cur, band, ph };
  if (logged.length < 10 || wA == null || wB == null) return { ok: false, ...base };
  const intake = sum(logged, k => macros(peek(k).meals).kcal) / logged.length, plan = sum(logged, k => dayPlan(k).kcal) / logged.length;
  const change = wB - wA, perWeek = change / span * 7;
  return { ok: true, ...base, intake, plan, over: intake - plan, perWeek, tdee: Math.round((intake - change * 7700 / span) / 10) * 10 };
}); }
function coachCalls() {
  const ad = adaptive(), out = [];
  if (ad.floor && ad.cur != null && ad.cur <= ad.floor + .5) out.push({ k: "warn", t: `<b>Plancher en vue.</b> Ta moyenne est à ${fmt(ad.cur)} kg, ton plan dit jamais sous ${fmt(ad.floor)} kg : on arrête de descendre.` });
  if (ad.ok) {
    const pace = ad.band?.metric === "loss" ? -ad.perWeek : ad.perWeek;
    if (ad.band && ad.over > 150 && (ad.band.metric === "loss" ? pace < ad.band.lo : pace > ad.band.hi)) out.push({ k: "warn", t: `<b>Le plan n'est pas en cause.</b> Tu manges en moyenne ${int(ad.over)} kcal de plus que prévu. Colle au plan une semaine avant de toucher aux calories.` });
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
    const d = dayScore(P.from), rows = [["Séance", d.train, 40, d.pl ? (peek(P.from).workout ? "faite" : P.from === t ? "à faire" : "manquée") : "repos prévu"], ["Calories", d.kcal, 25, d.logged ? `${int(d.m.kcal)} / ${int(d.dp.kcal)} kcal` : "rien noté"], ["Protéines", d.prot, 20, `${int(d.m.protein)} / ${d.dp.p} g`], ["Habitudes", d.hab, 15, `${d.hd}/${d.hn}`]];
    return `<div class="bhead"><div><div class="lbl">${esc(P.label)}</div><div class="num big">${d.total}<small>/100</small></div></div><div class="grade" style="--g:${gradeCol(d.total)}">${grade(d.total)}</div></div>
    ${rows.map(([l, v, mx, tx]) => `<div class="brow"><span class="b sm">${l}</span><span class="xs mut grow">${tx}</span><span class="num">${v}<small>/${mx}</small></span></div>${bar(v / mx, v >= mx ? "var(--ok)" : v ? "var(--warn)" : "var(--s3)")}`).join("")}
    <div class="xs mut" style="margin-top:10px">${d.total >= 70 ? "Journée validée : elle compte pour ta série." : `Il faut 70 pour valider la journée. ${P.from === t ? "Encore " + (70 - d.total) + " points." : ""}`} · +${dayXP(P.from)} XP</div>${(() => { const r = gDay(P.from); const x = r ? [r.st != null ? `${int(r.st)} pas` : "", r.sl?.s ? `sommeil ${hDur(r.sl.s)}` : "", r.rhr ? `FC repos ${r.rhr}` : "", r.hv?.n ? `VFC ${r.hv.n} ms` : ""].filter(Boolean) : []; return x.length ? `<div class="xs mut" style="margin-top:6px">Montre : ${x.join(" · ")}</div>` : ""; })()}`;
  }
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  if (s.plannedN) (s.done >= s.plannedN ? good : bad).push(s.done >= s.plannedN ? `Toutes les séances faites (${s.done}/${s.plannedN}).` : `${plural(s.plannedN - s.done, "séance manquée", "séances manquées")}. Règle du plan : tu la fais à la place de la suivante.`);
  if (s.prs.length) good.push(`${plural(s.prs.length, "record")} : ${s.prs.slice(0, 3).map(esc).join(" · ")}${s.prs.length > 3 ? "…" : "."}`);
  if (s.prevVol && s.vol) (s.vol >= s.prevVol ? good : bad).push(`Volume ${s.vol >= s.prevVol ? "+" : "−"}${Math.abs(Math.round((s.vol / s.prevVol - 1) * 100))} % par rapport à la période d'avant.`);
  if (s.logged < s.days * .7 && s.days >= 3) bad.push(`Repas notés ${s.logged}/${s.days} jours. Sans ça, je ne peux pas ajuster ton plan.`);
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
  return `Bilan ${P.label} (${s.start} → ${s.end}) : note ${Math.round(s.avg)}/100, ${s.valid}/${s.days} jours validés, séances ${s.done}/${s.plannedN}, volume ${int(s.vol)} kg (période d'avant ${int(s.prevVol)} kg), ${s.prs.length} records, ${s.ups.slice(0, 3).map(u => u.name + " " + u.a.kg + "×" + u.a.reps + " → " + u.b.kg + "×" + u.b.reps).join(", ") || "pas de progrès notable"}. Calories moyennes ${n(s.kcal)} pour ${n(s.planKcal)} prévues, protéines ${n(s.prot)} g pour ${n(s.planProt)} g, repas notés ${s.logged}/${s.days} jours, habitudes ${Math.round(s.hab * 100)} %, ${s.cheats} écarts. Poids moyen ${s.w0 != null ? fmt(s.w0) : "?"} → ${s.w1 != null ? fmt(s.w1) : "?"} kg. Métabolisme mesuré : ${ad.ok ? `${ad.tdee} kcal/j, ${fmt(ad.perWeek, 2)} kg/sem` : "pas encore assez de données"}. Exercices en baisse : ${drops().join(", ") || "aucun"}.${s.gar ? ` Montre : ${s.gar.st.v != null ? int(s.gar.st.v) : "?"} pas/jour, sommeil ${s.gar.sl.v != null ? hDur(s.gar.sl.v) : "?"} par nuit, FC au repos ${s.gar.rhr.v != null ? Math.round(s.gar.rhr.v) : "?"}, VFC ${s.gar.hv.v != null ? Math.round(s.gar.hv.v) + " ms" : "?"}, ${plural(s.gar.nAct, "activité cardio", "activités cardio")}, ${s.gar.im} min intensives.` : ""}`;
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
  return `<div class="card"><div class="lbl" style="margin-bottom:10px">Ton métabolisme, mesuré</div>${body}${calls.length ? `<div style="height:12px"></div><button class="btn" data-act="bilan" data-b="w">${calls.length > 1 ? `Voir les ${calls.length} décisions du coach` : "Voir la décision du coach"}</button>` : ""}
  ${refeedRule() && phaseNear(today()).day !== PLAN.phases[0].day ? (refeedOn(today()) ? `<div style="height:10px"></div>${note("info", `Semaine à ${int(dayPlan(today()).kcal)} kcal jusqu'au ${shortDate(rangeAt(S.refeed, S.refeeds, today()).to)}.`)}<div style="height:8px"></div><button class="btn" data-act="stopRefeed">Arrêter maintenant</button>` : `<div style="height:10px"></div><button class="btn" data-act="refeedAsk">Fatigue ou faim permanente ?</button>`) : ""}</div>`;
}

/* ---------- Photos : sur le téléphone, jamais envoyées ---------- */
const POSES = [["face", "Corps de face"], ["dos", "Corps de dos"], ["profil", "Corps de profil"], ["vface", "Visage de face"], ["vprofil", "Visage de profil"]];
const poseName = p => (POSES.find(x => x[0] === p) || POSES[0])[1];
const PDB = {
  p: null,
  open() { return this.p ||= new Promise((res, rej) => { try { const r = indexedDB.open("coach-photos", 1); r.onupgradeneeded = () => r.result.createObjectStore("p"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); },
  async run(mode, f) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction("p", mode), r = f(tx.objectStore("p")); tx.oncomplete = () => res(r.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); },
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
  sheet(`<h3>Comment tu te sens ?</h3><p class="sm mut" style="margin:-6px 2px 14px">Je cale ta séance là-dessus.</p>
  <div class="forms">${[["vide", "Vidé", "😮‍💨"], ["ok", "Normal", "🙂"], ["top", "En forme", "🔥"]].map(([f, l, e]) => `<button class="formb" data-act="startForm" data-id="${id}" data-f="${f}"><span class="emo">${e}</span>${l}</button>`).join("")}</div>
  ${garFormNote()}${deloadOn(today()) ? `<div style="height:12px"></div>${note("info", `Semaine allégée jusqu'au ${shortDate(rangeAt(S.deload, S.deloads, today()).to)} : une série de moins partout.`)}` : ""}
  <div style="height:14px"></div><button class="cta soft sm" data-act="startLate" data-id="${id}">${I.check} Déjà faite : la noter sans chrono</button>`);
}
function checkpointPopup() {
  if (locked || PLAN.demo) return;
  const t = today(), mon = monday(t), mo = t.slice(0, 7), seen = S.seen || (S.seen = {});
  if (!seen.w) { seen.w = mon; seen.m = mo; save(); return; }
  let show = null;
  if (seen.m < mo) { const P = periodOf("m", 1); if (allKeys().some(k => k >= P.from && k <= P.to)) show = ["m", 1]; seen.m = mo; }
  if (seen.w < mon) { const P = periodOf("w", 1); if (!show && allKeys().some(k => k >= P.from && k <= P.to)) show = ["w", 1]; seen.w = mon; }
  save();
  if (show) { S.ui.bil = show[0]; S.ui.boff = show[1];
    sheet(`<h3>${show[0] === "m" ? "Bilan du mois" : "Bilan de la semaine"}</h3>${bilanHTML(show[0], show[1])}<div style="height:12px"></div><button class="cta acc sm" data-act="bilan" data-b="${show[0]}" data-go="1">Voir dans Suivi</button>`);
    confetti(); }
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
  const t = today(), mon = addDays(k, -((dOf(k).getDay() + 6) % 7)), L = ["L", "M", "M", "J", "V", "S", "D"];
  return `<div class="week">${L.map((l, i) => { const dk = addDays(mon, i), planned = progDays().some(x => x.dow === dow(dk));
    return `<button class="wd ${dk === k ? "today" : ""} ${dk === t && dk !== k ? "now" : ""} ${peek(dk).workout ? "done" : planned ? "plan" : ""}" data-act="pickDay" data-k="${dk}" ${dk > t ? "disabled" : ""} aria-label="${longDate(dk)}">${l}<b>${dOf(dk).getDate()}</b><i></i></button>`; }).join("")}</div>`;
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
    return `<div class="card hero live"><div class="lbl">${a.deload ? "Semaine allégée · " : ""}${after ? `${a.edit ? "Correction" : "Saisie"} en cours · ${shortDate(a.k)}` : `Séance en cours · <span id="elapsed2">${mmss((Date.now() - a.start) / 1000)}</span>`}</div><h3>${esc(a.name)}</h3><div class="chips"><span class="chip ghost">${n}/${t} séries</span></div><button class="cta" data-act="go" data-t="gym">${I.play} Reprendre</button></div>`; }
  const s = sessionFor(k); if (!s.pd) return "";
  if (s.done) { const w = peek(k).workout;
    return `<div class="card hero done"><div class="lbl">${p ? "Séance faite ce jour-là ✓" : "Séance faite ✓"}</div><h3>${esc(s.pd.name)}</h3><div class="chips"><span class="chip ok">${small(I.check, 14)} ${w.sets} séries</span><span class="chip">${int(w.volume)} kg</span>${w.start && w.end ? `<span class="chip">${Math.max(1, Math.round((w.end - w.start) / 60000))} min</span>` : ""}</div>
      <div class="row" style="gap:8px">${!p && S.lastSummary?.k === k ? `<button class="cta soft sm" data-act="lastSummary">Voir le bilan</button>` : ""}<button class="cta soft sm" data-act="reopen">Corriger la séance</button></div></div>`; }
  const meta = `<div class="chips"><span class="chip ghost">${plural(s.pd.exercises.length, "exercice")}</span><span class="chip ghost">${totalSets(s.pd, k)} séries</span>${s.pd.duration ? `<span class="chip ghost">${esc(s.pd.duration)}</span>` : ""}</div>`;
  if (p) return `<div class="card hero ${s.rest ? "rest" : ""}"><div class="lbl">${s.rest ? "Jour de repos ce jour-là" : "Séance prévue ce jour-là"}</div><h3>${s.rest ? "Rien de noté." : esc(s.pd.name)}</h3><p class="sm ${s.rest ? "mut" : ""}" style="margin:-4px 0 14px;${s.rest ? "" : "color:#fff;opacity:.92"}">Tu l'as faite et pas notée ? Note tes séries maintenant, sans chrono.</p><button class="cta ${s.rest ? "soft sm" : ""}" data-act="go" data-t="gym">${I.plus} Noter une séance</button></div>`;
  if (s.rest) return `<div class="card hero rest"><div class="lbl">Jour de repos</div><h3>Récupère.</h3><p class="mut sm" style="margin:-4px 0 14px">Prochaine séance : <b style="color:var(--ink)">${esc(s.pd.name)}</b>. Les muscles grandissent maintenant.</p><button class="cta soft sm" data-act="start" data-id="${s.pd.id}">La faire quand même</button></div>`;
  return `<div class="card hero"><div class="lbl">${deloadOn(k) ? "Semaine allégée · une série de moins" : "Séance du jour"}</div><h3>${esc(s.pd.name)}</h3>${meta}<button class="cta" data-act="start" data-id="${s.pd.id}">${I.play} Commencer</button></div>`;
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
// Le prochain repas du plan, et ceux déjà passés pas encore cochés : un toucher sur « Mangé », sans changer d'onglet.
function nextMealCard(k) {
  if (k !== today()) return "";
  const dp = dayPlan(k), d = peek(k), now = nowMin(), left = dp.kcal - macros(d.meals).kcal, eaten = id => d.meals.some(z => z.planId === id);
  const x = left > 0 ? dp.meals.find(y => !eaten(y.id) && hm(y.time) + 90 >= now) : null, missed = left > 300 ? dp.meals.filter(y => !eaten(y.id) && hm(y.time) + 90 < now) : [];
  if (!x && !missed.length) return "";
  return `<div class="card tight nextm">${x ? `<div class="row" style="gap:12px"><span class="ic2">${I.clock}</span><div class="grow"><div class="lbl">Prochain repas · ${hmTxt(x.time)}</div><div class="b">${esc(x.slot)} <span class="num mut" style="font-size:15px;font-weight:600">· ${int(x.kcal)} kcal · ${fmt(x.p, 0)} g P</span></div></div><button class="btn main" data-act="eatPlan" data-id="${x.id}">${I.check} Mangé</button></div>
    <div class="items">${esc(x.items)}${x.adj ? `<br><b style="color:var(--info)">${x.adj.map(esc).join(" · ")}</b>` : ""}</div>` : ""}
    ${missed.length ? `<div class="${x ? "todo" : "row"}" style="${x ? "" : "flex-wrap:wrap;gap:6px"}"><span class="tl" style="width:100%;font-size:12.5px;font-weight:700;color:var(--mut)">Déjà mangé ? Coche :</span>${missed.map(y => `<button class="pill" data-act="eatPlan" data-id="${y.id}">${small(I.check, 14)}${esc(y.slot)} · ${hmTxt(y.time)}</button>`).join("")}</div>` : ""}</div>`;
}
function viewToday() {
  const k = cur(), p = past(), d = peek(k), tips = foodTips(k).filter(t => p || !["next", "missed", "prot"].includes(t.id)), rem = p ? [] : PLAN.reminders.filter(r => k >= r.from && k <= r.to), hs = habitsFor(k);
  const adv = S.ui.advice?.k === k ? S.ui.advice.t : "";
  return header(p ? "Correction" : greet(), p ? "Jour passé" : PLAN.owner ? esc(PLAN.owner) : "Aujourd'hui", phaseChip(k) + (p ? "" : levelChip()), p ? "" : streakPill()) + fullCard() + (p ? "" : installCard()) + dayBar(k, true) + sessionHero(k) + dayHero(k) + (p ? "" : backupCard()) + `
  ${Host.note ? note("warn", esc(Host.note)) + '<div style="height:12px"></div>' : ""}
  ${nextMealCard(k)}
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
  if (s.done) return header(esc(PLAN.program.name), "Séances") + dayBar(k) + sessionHero(k) + (p ? "" : `<p class="sm mut" style="margin:0 4px 14px">Séance du jour faite. La suivante apparaît demain.</p>`) + (S.lastSummary && !p ? `<button class="cta soft sm" data-act="lastSummary">Revoir la dernière séance</button>` : "");
  return header(esc(PLAN.program.name), "Séances") + dayBar(k) + (p ? note("info", `Choisis la séance faite ce ${wd}, puis touche ✓ sur chaque série. Pas de chrono, pas de repos : juste la saisie.`) + '<div style="height:12px"></div>' : "") + progDays().map(pd => {
    const isNext = pd.id === nextId, open = openDay === pd.id || (openDay == null && isNext);
    return `<div class="card day ${isNext ? "next" : ""}"><button class="head" style="width:100%" data-act="openDay" data-id="${pd.id}"><span class="dnum"><b>${["D", "L", "M", "M", "J", "V", "S"][pd.dow] ?? "•"}</b><span>${["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][pd.dow] || ""}</span></span>
      <span class="grow" style="text-align:left"><span class="t" style="display:block">${esc(pd.name)}</span><span class="sm mut">${plural(pd.exercises.length, "exercice")} · ${totalSets(pd, k)} séries${pd.duration ? " · " + esc(pd.duration) : ""}</span></span>${isNext ? `<span class="chip acc">${p ? "Prévue" : "À faire"}</span>` : ""}</button>
      ${open ? `<div class="exl">${pd.exercises.map(e => { const nx = S.next[e.name], kg = nx?.sets?.[0]?.kg ?? exSets(e, k)[0].kg; return `<div class="exr"><span>${esc(e.name)}</span><span>${schemeOf(exSets(e, k), e.unit)}${kg ? ` · ${fmt(kg)} kg` : ""}</span></div>`; }).join("")}</div>
      <div style="height:12px"></div><button class="cta ${isNext ? "acc" : "soft"} sm" data-act="start" data-id="${pd.id}">${p ? `${I.plus} Noter ${esc(pd.short || pd.name).toLowerCase()} du ${wd}` : `${I.play} Démarrer ${esc(pd.short || pd.name).toLowerCase()}`}</button>` : ""}</div>`;
  }).join("") + `<details class="card"><summary class="row"><span class="grow b">${I.book.replace("<svg", '<svg style="width:18px;height:18px;vertical-align:-3px;margin-right:8px"')}Les règles de ton coach</span><span class="mut">+</span></summary><div style="margin-top:10px">${PLAN.program.rules.map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}</div></details>
  ${S.lastSummary ? `<button class="cta soft sm" data-act="lastSummary">Revoir la dernière séance</button>` : ""}`;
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
  const k = cur(), p = past(), d = peek(k), dp = dayPlan(k), m = macros(d.meals), left = dp.kcal - m.kcal, now = p ? -1e4 : nowMin();
  const mode = S.ui.kcal || "left", tips = foodTips(k).filter(t => t.id !== "next"); // le plan du jour, juste en dessous, montre déjà le prochain repas
  const eatenBy = id => d.meals.find(x => x.planId === id);
  const nextId = p ? null : dp.meals.find(x => !eatenBy(x.id) && hm(x.time) + 90 >= now)?.id;
  const cheat = PLAN.nutrition.cheat;
  return header(esc(dp.name), "Repas", phaseChip(k)) + dayBar(k) + (refeedOn(k) ? note("info", `Semaine de récupération : journée à ${int(dp.kcal)} kcal jusqu'au ${shortDate(rangeAt(S.refeed, S.refeeds, k).to)}.`) + '<div style="height:12px"></div>' : "") + `
  <div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><div class="bignum" style="${left < 0 && mode === "left" ? "color:var(--warn)" : ""}">${int(mode === "left" ? Math.abs(left) : m.kcal)}</div><div class="lbl" style="margin-top:6px">${mode === "left" ? (left >= 0 ? `kcal restantes sur ${int(dp.kcal)}` : "kcal au-dessus du plan") : `kcal mangées sur ${int(dp.kcal)}`}</div></div>
    <div class="seg"><button class="${mode === "left" ? "on" : ""}" data-act="kcalMode" data-m="left">Reste</button><button class="${mode === "eaten" ? "on" : ""}" data-act="kcalMode" data-m="eaten">Mangé</button></div></div>
    <div style="margin-top:16px">${bar(m.kcal / dp.kcal, GRAD)}</div>
    <div class="mac3">${[["Protéines", m.protein, dp.p, "var(--p)"], ["Glucides", m.carbs, dp.c, "var(--c)"], ["Lipides", m.fat, dp.f, "var(--f)"]].map(([l, v, g, c]) => `<div><span class="lbl">${l}</span><span class="v">${int(mode === "left" ? Math.max(0, g - v) : v)}<small> ${mode === "left" ? "g" : `/ ${int(g)} g`}</small></span>${bar(v / g, c)}</div>`).join("")}</div></div>
  ${mealInput(true)}
  <div class="quick">${["Café", "Créatine 5 g", "Pomme", "Banane", "Skyr 200 g", "Amandes 15 g", "Monster"].map(q => `<button class="pill" data-act="quick" data-q="${q}">${I.plus}${q}</button>`).join("")}</div>
  <h2>Ton coach</h2>${tips.slice(0, 4).map(t => note(t.k, t.t)).join("")}
  <h2>${p ? "Plan de ce jour-là" : "Plan du jour"} <small>${int(dp.kcal)} kcal · ${dp.p} g P</small></h2>
  <div class="timeline">${dp.meals.map(x => { const e = eatenBy(x.id), late = !e && hm(x.time) + 90 < now;
    return `<div class="card meal ${e ? "eaten" : ""} ${x.id === nextId ? "nextm" : ""} ${late ? "late" : ""}"><div class="row"><span class="time">${hmTxt(x.time)}</span><span class="grow b">${esc(x.slot)}</span>${x.post && !e ? '<span class="chip warn">obligatoire</span>' : ""}${e ? `<span class="chip ok">${small(I.check, 14)} ${hmTxt(e.time)}</span>` : ""}</div>
    <div class="items">${esc(e?.kind === "cheat" ? "À la place : " + cheat.label.toLowerCase() : e?.swap ? e.swap : x.items)}${x.adj ? `<br><b style="color:var(--info)">${x.adj.map(esc).join(" · ")}</b>` : ""}<br><span class="num" style="color:var(--ink);font-size:16px">${int(e ? e.kcal : x.kcal)} kcal · ${fmt(e ? e.prot : x.p, 0)} g P</span></div>
    ${e ? "" : `<div class="btns"><button class="btn main" data-act="eatPlan" data-id="${x.id}">${I.check} Mangé</button>${PLAN.nutrition.swaps.some(s => s.meals.includes(x.id)) ? `<button class="btn" data-act="swapMeal" data-id="${x.id}">${I.swap} Remplacer</button>` : ""}${cheat && cheat.meal === x.id ? `<button class="btn" data-act="cheat" data-id="${x.id}">${esc(cheat.label)}</button>` : ""}</div>`}</div>`; }).join("")}</div>
  ${dp.note ? `<p class="sm mut" style="margin:-2px 4px 6px">${esc(dp.note)}</p>` : ""}
  <h2>Journal <small>${plural(d.meals.length, "entrée")}</small></h2>
  <div class="list">${d.meals.length ? d.meals.slice().sort((a, b) => tOrd(a.time) - tOrd(b.time)).map(x => `<button class="log" data-act="editMeal" data-id="${x.id}"><span class="tm">${hmTxt(x.time) || "—"}</span><span class="grow"><span class="b" style="display:block">${esc(x.name)}${x.ecart ? ' <span class="chip warn" style="height:22px;padding:0 8px">écart</span>' : ""}</span><span class="sm mut">${int(x.kcal)} kcal · ${fmt(x.prot)} P · ${fmt(x.carbs)} G · ${fmt(x.fat)} L</span></span></button>`).join("") : `<div class="empty">Rien de noté. Coche un repas du plan ou écris ce que tu manges.</div>`}</div>
  <button class="cta soft sm" data-act="manualMeal">${I.plus} Saisie manuelle</button>
  <details class="card" style="margin-top:12px"><summary class="row"><span class="grow b">Les règles du plan</span><span class="mut">+</span></summary><div style="margin-top:10px">${PLAN.nutrition.rules.concat(PLAN.nutrition.supps || []).map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}${PLAN.nutrition.intro ? `<div class="rule mut">${esc(PLAN.nutrition.intro)}</div>` : ""}</div></details>`;
}
function viewTrack() {
  const k = today(), A = analysis(), ws = S.weights.slice().sort((a, b) => a.d < b.d ? -1 : 1), last = ws[ws.length - 1];
  const pts = ws.slice(-90).map(w => ({ d: w.d, v: w.kg }));
  const avgPts = pts.map(p => { const from = addDays(p.d, -6), arr = ws.filter(w => w.d >= from && w.d <= p.d); return { d: p.d, v: sum(arr, w => w.kg) / arr.length }; });
  const phs = PLAN.phases;
  const wl = S.waist.slice().sort((a, b) => a.d < b.d ? -1 : 1), lw = wl[wl.length - 1], pw = wl[wl.length - 2];
  const names = [...new Set(Object.values(S.days).flatMap(d => d.sets.map(s => s.ex)))];
  statEx = names.includes(statEx) ? statEx : names[0] || null;
  const exPts = statEx ? history(statEx).map(h => ({ d: h.k, v: Math.max(...h.sets.map(s => s.kg)) })) : [];
  const weeks = Array.from({ length: 8 }, (_, i) => { const mon = addDays(k, -((dOf(k).getDay() + 6) % 7) - 7 * (7 - i)); let v = 0, n = 0; for (let j = 0; j < 7; j++) { const dd = peek(addDays(mon, j)); v += sum(dd.sets, s => s.reps * s.kg); if (dd.workout) n++; } return { mon, v, n }; });
  const tw = weeks[7], rule = A.rule, canApply = rule && rule.kcal && !S.adjust.some(x => x.text === rule.do && diffDays(x.d, k) < 7);
  const tgt = weightTarget();
  const secs = [["bil", "Bilans"], ["corps", "Corps"], ["force", "Force"]].concat(garOn() && Object.keys(S.gar?.d || {}).length ? [["montre", "Montre"]] : []);
  const sec = secs.some(x => x[0] === S.ui.sec) ? S.ui.sec : "bil";
  const nav = `<div class="sec"><div class="seg" role="tablist">${secs.map(([id, l]) => `<button class="${id === sec ? "on" : ""}" data-act="sec" data-s="${id}" role="tab" aria-selected="${id === sec}">${l}</button>`).join("")}</div></div>`;
  let out;
  if (sec === "bil") out = bilansCard() + `
  ${(PLAN.tracking.goals || []).map(g => `<div class="card"><div class="row" style="margin-bottom:6px"><span class="grow" style="font:800 22px var(--fd)">${esc(g.title)}</span><span class="chip">${diffDays(k, g.date) >= 0 ? `J-${diffDays(k, g.date)}` : "passé"}</span></div>${g.items.map(it => { const st = goalStatus(it); return `<div class="goal ${st.ok ? "ok" : ""}"><span class="gi">${I.check}</span><div class="grow"><div class="b sm">${esc(it.label)}</div><div class="xs mut">${esc(st.txt)}</div></div></div>`; }).join("")}</div>`).join("")}
  ${badgesCard()}`;
  else if (sec === "corps") out = `
  ${phs.length > 1 ? `<div class="card"><div class="row"><div class="grow"><div class="lbl">Phase en cours</div><div class="b" style="font-size:19px">${esc(A.ph.name)}</div></div>${phaseChip(k)}</div>
    <div class="phases">${phs.map(p => { const len = diffDays(p.from, p.to) + 1, done = Math.min(1, Math.max(0, (diffDays(p.from, k) + 1) / len)); return `<div style="flex:${len}"><i style="transform:scaleX(${done})"></i></div>`; }).join("")}</div>
    <div class="phl">${phs.map(p => `<span>${esc(p.name)}<br><span class="mut2">${shortDate(p.from)}</span></span>`).join("")}</div>
    <p class="sm mut" style="margin-top:12px">${esc(A.ph.desc)}</p></div>` : ""}
  <div class="card"><div class="row" style="align-items:flex-start"><div class="grow"><div class="lbl">Poids · moyenne 7 jours</div><div class="bignum" style="font-size:52px">${A.a0 != null ? fmt(A.a0) : last ? fmt(last.kg) : "—"}<span class="sm mut b"> kg</span></div>
    <div class="sm" style="margin-top:6px">${A.loss1 != null ? `<span style="color:${A.loss1 >= 0 ? "var(--ok)" : "var(--warn)"}" class="b">${A.loss1 >= 0 ? "−" : "+"}${fmt(Math.abs(A.loss1), 2)} kg</span> <span class="mut">vs la semaine d'avant</span>` : `<span class="mut">${last ? `Dernière pesée : ${fmt(last.kg)} kg le ${shortDate(last.d)}` : "Aucune pesée pour l'instant"}</span>`}</div></div>
    <button class="btn main" data-act="weight" data-today="1">${I.plus} Pesée</button></div>
    <div style="margin-top:14px">${lineChart(pts, { avg: avgPts, target: tgt })}</div>
    <p class="xs mut" style="margin-top:8px">${esc(PLAN.tracking.weigh)}</p>
    ${ws.length ? `<details style="margin-top:10px"><summary class="sm b mut">Corriger une pesée, en ajouter une oubliée +</summary><div class="list" style="margin-top:8px">${ws.slice(-14).reverse().map(w => `<button class="log" data-act="editWeight" data-d="${w.d}"><span class="grow b">${longDate(w.d)}</span>${w.src === "garmin" ? '<span class="xs mut">balance Garmin</span>' : ""}<span class="num" style="font-size:17px">${fmt(w.kg)} kg</span></button>`).join("")}</div><button class="btn" style="margin-top:8px" data-act="weight" data-today="1" data-other="1">${I.plus} Pesée d'un autre jour</button></details>` : ""}</div>
  ${adaptCard()}
  ${rule ? `<div class="card"><div class="lbl" style="margin-bottom:8px">Ce que tu fais cette semaine</div>${note(rule.kcal ? "warn" : rule.wait ? "info" : "ok", esc(rule.do))}${canApply ? `<div style="height:10px"></div><button class="cta acc sm" data-act="applyAdj">Appliquer au plan</button>` : ""}
    ${S.adjust.filter(x => x.phase === A.ph.id && !x.end).map(x => `<div class="row" style="margin-top:10px"><span class="sm grow">Actif depuis le ${shortDate(x.d)} : ${esc(x.text)}</span><button class="btn" data-act="rmAdj" data-id="${x.id}">Retirer</button></div>`).join("")}
    ${(PLAN.tracking.manual || []).length ? `<details style="margin-top:12px"><summary class="sm b mut">Autres signaux à surveiller +</summary>${PLAN.tracking.manual.map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}</details>` : ""}</div>` : ""}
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
  if (it.type === "weight") { const t = weightTarget(), a0 = analysis().a0; return t ? { ok: a0 != null && a0 <= t + .2, txt: `Cible ${fmt(t)} kg · moyenne actuelle ${a0 != null ? fmt(a0) + " kg" : "—"}` } : { ok: false, txt: `Référence : tes pesées autour du ${shortDate(it.ref)}` }; }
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
  <div class="say"><input id="codeIn" placeholder="Ton code en 5 mots" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="Code"><button class="send" data-act="unlock" aria-label="Déverrouiller">${busy ? '<span class="spin"></span>' : I.send}</button></div>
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
  <button class="cta sm" data-act="saveMeal" data-id="${m.id || ""}">Enregistrer</button>${isNew ? "" : `<div style="height:8px"></div><button class="cta soft sm" style="color:#FF6B6B" data-act="delMeal" data-id="${m.id}">Supprimer</button>`}`);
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
  ${Host.kind === "claude" ? `<div class="card tight"><div class="lbl">Coach IA</div><div class="sm" style="margin-top:4px">${Host.sample ? "Actif : Claude analyse tes repas et répond avec ton abonnement. Aucune clé, aucun coût en plus." : "En attente de ton accord : il sera demandé à la première analyse."}</div></div>` : aiCard() + garSetCard()}
  ${hasEnc ? `<button class="cta ${planSrc === "demo" ? "acc" : "soft"} sm" data-act="relock">${I.lock} ${planSrc === "demo" ? "Entrer mon code" : "Recharger mon programme"}</button><div style="height:8px"></div>` : ""}
  ${Host.kind !== "claude" ? `<div class="row" style="gap:8px"><button class="cta soft sm" data-act="export">Sauvegarder</button><button class="cta soft sm" data-act="import">Restaurer</button>${S.photos.length ? `<button class="cta soft sm" data-act="photoExport">Mes photos</button>` : ""}</div><input type="file" id="imp" accept="application/json,.json" class="hidden"><div style="height:8px"></div>` : ""}
  <button class="cta soft sm" data-act="closeSheet">Fermer</button>`);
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
  const k = today(), A = analysis();
  const recent = Object.keys(S.days).sort().slice(-7).map(x => { const d = S.days[x], m = macros(d.meals); return `${x} : ${int(m.kcal)} kcal, ${int(m.protein)} g P${d.workout ? ", séance " + d.workout.name : ""}`; }).join(" | ");
  await aiInto("askOut", `Tu es le coach sport et nutrition de l'utilisateur. Français, tutoiement, direct, concret, ${extra ? 180 : 120} mots maximum, pas de titre. Tu t'appuies sur son plan ci-dessous et tu ne contredis pas ses règles. Pas de conseil médical : en cas de symptôme, renvoie vers un médecin.
${planContext(k)}
Poids moyen 7 j : ${A.a0 != null ? fmt(A.a0) + " kg" : "inconnu"}${A.loss1 != null ? `, variation ${fmt(-A.loss1, 2)} kg/sem` : ""}.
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
  const food = Object.entries(P.nutrition.days).map(([id, n]) => `- ${n.name} (${id}) : ${n.kcal} kcal, ${n.p} g P, ${n.c} g G, ${n.f} g L\n${n.meals.map(m => `  [${m.id}] ${m.time} ${m.slot}${m.post ? " (après la salle, obligatoire)" : ""} : ${m.items} — ${m.kcal} kcal, ${m.p} g P`).join("\n")}`).join("\n");
  return `Tu es le coach sport et nutrition de ${P.owner || "l'utilisateur"}, dans son app Coach sur iPhone. Vous parlez dans une conversation qui continue : tu te souviens de ce qui a été dit plus haut et tu enchaînes logiquement, sans repartir de zéro.

Comment tu réponds
- Français, tutoiement, direct et concret. Court : 2 à 5 phrases ; une liste seulement si elle aide. Pas de titre.
- Tu t'appuies sur son plan ci-dessous et tu ne contredis pas ses règles. Pas de conseil médical : symptôme inquiétant, médecin.
- Chacun de ses messages commence par un bloc <etat> écrit par l'app, pas par lui : date, heure, ce qui est déjà noté, ce que tu sais de lui. C'est la vérité de l'app, fie-toi à lui plutôt qu'à tes souvenirs. S'il répond à un de tes messages précis, l'app l'indique en tête de son texte.

Remplir l'app à sa place (le plus important)
- Dès qu'il raconte ce qu'il a mangé, bu ou pris (créatine, café), sa séance, sa marche, ses pas, son poids, son tour de taille ou ses habitudes : tu le notes toi-même avec les outils, sans demander la permission. Il dicte souvent à la voix : devine le sens malgré les fautes de transcription.
- La journée de l'app va de 4 h à 4 h : à 1 h du matin, « aujourd'hui » est encore la veille du calendrier. Convertis « ce matin », « hier », « vendredi » en date AAAA-MM-JJ avec <etat>. Jamais de date future.
- Heures en HH:MM. Heure inconnue : celle du repas prévu qui correspond, sinon une heure plausible.
- Repas du plan mangé tel quel (« comme prévu », « mon repas de midi ») : log_meals avec plan_meal_id et as_planned: true, sans rien estimer. S'il a changé quelque chose, note les aliments un par un.
- Écart prévu par son plan (burger, tacos…) : cheat: true ; l'app le compte dans sa limite par semaine. Au-delà de la limite, dis-le franchement.
- Autres repas : un élément par aliment, quantité dans le nom (« Avoine · 60 g »). Valeurs réalistes ; viande, riz et patate douce en poids cru sauf s'il dit « cuit ». S'il a mangé un repas du plan, mets son plan_meal_id. ecart = hors plan (sucré, alcool, fast-food, boisson énergisante).
- Séance de muscu : log_workout avec les noms d'exercices du programme et seulement les séries faites. Charge inconnue : reprends celle de sa dernière séance (get_exercise) et dis-le.
- Marche, pas, cardio hors séance : log_activity${garOn() ? ", seulement si sa montre ne l'a pas déjà enregistré" : ""}. Le tapis de fin de séance : finishers de log_workout.
- Pas de doublon : regarde « Déjà noté » dans <etat> (un repas du plan marqué « noté » l'est déjà), ou get_day pour un autre jour. Pour corriger : update_meal, delete_entry, ou log_workout qui remplace les exercices du même nom.
- S'il manque une info qui change beaucoup le résultat (quantité d'un plat calorique, charge d'un exercice), note ce qui est sûr puis pose UNE question courte. Quand il répond, complète sans renoter le reste.
- Après avoir noté : une ligne qui résume, puis ton conseil ou ta question. L'app affiche aussi la liste exacte de ce que tu as noté, avec un bouton pour annuler.

Juger sa progression
- « Où il en est » dans <etat> vient des calculs de l'app (les mêmes que l'onglet Suivi) : moyenne de poids, rythme, maintenance mesurée, objectifs datés de son plan. Appuie-toi dessus, chiffres à l'appui.
- Tu ne changes jamais ses calories ni son programme toi-même : c'est la règle de son plan qui décide, et seulement sur des moyennes de semaine. Une pesée isolée ne veut rien dire.

${garOn() ? `Sa montre Garmin
- L'app lit sa montre toute seule : pas, sommeil, VFC, FC au repos, Body Battery, stress, dépense, activités enregistrées, pesées de sa balance Garmin. Tu les vois dans les lignes « Montre » de <etat> et de get_day. C'est déjà dans l'app : ne les renote jamais avec log_activity ou log_body.
- Sers-t'en pour juger sa récup et ajuster tes conseils du jour : sommeil court, VFC basse ou FC au repos au-dessus de sa normale = séance faite en gardant sa réserve, pas de record forcé, coucher plus tôt. Tu ne changes pas son programme pour autant.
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
function dayLine(k, full) {
  const d = peek(k), dp = dayPlan(k), m = macros(d.meals), w = S.weights.find(x => x.d === k), wa = S.waist.find(x => x.d === k);
  const eaten = id => d.meals.some(x => x.planId === id);
  const L = [`Objectifs : ${dp.kcal} kcal, ${dp.p} g P (${dp.name}). Repas prévus : ${dp.meals.map(x => `[${x.id}] ${x.time} ${x.slot}${eaten(x.id) ? " (noté)" : ""}`).join(", ")}.`,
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
  const t = today(), A = analysis(), ad = adaptive(), ph = phaseNear(t), L = [], strip = h => String(h).replace(/<[^>]+>/g, "");
  const wk = Math.floor(diffDays(ph.from, t) / 7) + 1, nW = Math.ceil((diffDays(ph.from, ph.to) + 1) / 7);
  L.push(`Phase ${ph.name}, semaine ${Math.max(1, Math.min(wk, nW))}/${nW}.${deloadOn(t) ? " Semaine allégée en cours." : ""}${refeedOn(t) ? " Semaine de recharge en cours." : ""}`);
  L.push(A.a0 != null ? `Poids moyen sur 7 jours : ${fmt(A.a0, 2)} kg${A.loss1 != null ? ` (${A.loss1 >= 0 ? "−" : "+"}${fmt(Math.abs(A.loss1), 2)} kg en une semaine)` : ""}.` : "Poids moyen : pas assez de pesées cette semaine (3 minimum).");
  if (ad.band) L.push(`Rythme visé par son plan : ${ad.band.metric === "loss" ? "perte" : "prise"} de ${fmt(ad.band.lo, 1)} à ${fmt(ad.band.hi, 1)} kg par semaine.`);
  L.push(ad.ok ? `Mesuré sur 3 semaines : maintenance ≈ ${int(ad.tdee)} kcal ; il mange ${int(ad.intake)} kcal/j en moyenne pour ${int(ad.plan)} prévues ; ${ad.perWeek <= 0 ? "−" : "+"}${fmt(Math.abs(ad.perWeek), 2)} kg/sem.` : `Maintenance pas encore mesurable : encore ${plural(ad.need, "jour")} de repas notés en entier.`);
  if (A.rule?.do) L.push(`Règle de son plan qui s'applique maintenant : ${A.rule.do}`);
  for (const g of (PLAN.tracking.goals || []).filter(g => g.date >= t)) L.push(`Objectifs au ${longDate(g.date).toLowerCase()} : ${g.items.map(i => { if (i.ref && i.ref > t) return `${i.label} → à suivre (référence le ${longDate(i.ref).toLowerCase()})`; const st = goalStatus(i); return `${i.label} → ${st.ok ? "atteint" : st.txt || "à suivre"}`; }).join(" ; ")}.`);
  const calls = coachCalls().map(c => strip(c.t)); if (calls.length) L.push(`Alertes de l'app : ${calls.join(" ")}`);
  const stal = [...new Set(progDays().flatMap(p => p.exercises.map(e => e.name)))].filter(stalled); if (stal.length) L.push(`Stagnation sur 4 séances : ${stal.join(", ")}.`);
  if (PLAN.nutrition.cheat) L.push(`Écarts cette semaine : ${weekCheats(t)}/${PLAN.nutrition.cheat.perWeek}.`);
  const st = streak(); L.push(`Série : ${plural(st.n, "jour validé")} d'affilée (record ${st.best}). Score du jour : ${dayScore(t).total}/100.`);
  const gp = garProgress(); if (gp) L.push(gp);
  return L.join("\n");
}
function coachState(first, me) {
  const t = today(), y = addDays(t, -1), h = new Date().getHours(), nx = sessionFor(t), und = CH.undone || [];
  const shown = sel && cur() !== t ? `\nJour affiché dans l'app : ${longDate(cur())} (${cur()}) : il corrige peut-être ce jour-là.` : "";
  if (!first) return `<etat>
Maintenant : ${longDate(t)} (${t}), ${nowHM()}.${h < DAY_START ? ` Il est après minuit : pour l'app c'est encore le ${t}.` : ""}${shown}${und.length ? `\nIl a annulé ou effacé : ${und.join(" ; ")}. Ne le renote pas sans lui demander.` : ""}
Aujourd'hui (${t}) :
${dayLine(t, true)}${shown ? `\nJour affiché (${cur()}) :\n${dayLine(cur(), true)}` : ""}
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
Prochaine séance prévue : ${nx.done ? "faite aujourd'hui" : `[${nx.pd?.id}] ${nx.pd?.name}`}.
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
const COACH_RUN = {
  log_meals(x, R) {
    if (!Array.isArray(x.items) || !x.items.length) throw tErr("items vide.");
    if (x.items.length > 40) throw tErr("40 éléments maximum par appel.");
    const seen = new Set();
    const rows = x.items.map(i => {
      const k = vDay(i.day), pm = i.plan_meal_id ? dayPlan(k).meals.find(m => m.id === i.plan_meal_id) : null;
      if (i.plan_meal_id && !pm) throw tErr(`plan_meal_id inconnu : ${i.plan_meal_id}`);
      // Repas du plan mangé tel quel : mêmes valeurs que le bouton « Mangé », au gramme près (c'est sur elles que l'app mesure ta maintenance).
      if (i.as_planned) { if (!pm) throw tErr("as_planned demande un plan_meal_id.");
        const dup = peek(k).meals.find(m => m.planId === pm.id); if (dup || seen.has(k + pm.id)) throw tErr(`[${pm.id}] ${pm.slot} est déjà noté le ${k}${dup ? ` ([${dup.id}] ${dup.name})` : ""} : rien n'a été noté dans cet appel. Ne le renote pas ; s'il l'a vraiment mangé deux fois, note les aliments un par un sans as_planned.`);
        seen.add(k + pm.id); return { k, m: { id: uid(), name: `${pm.slot} (plan)`, kcal: pm.kcal, prot: pm.p, carbs: pm.c, fat: pm.f, time: vHM(i.time, pm.time), planId: pm.id, src: "coach" } }; }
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
};
// dead : ce qu'ont créé des messages déjà annulés. Annuler dans le désordre ne doit jamais faire revenir ces éléments.
function undoOps(ops, dead = new Set()) {
  for (const o of ops.slice().reverse()) {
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
    else if (o.t === "checks") for (const id in o.prev) { if (o.val && d.checks[id] !== o.val[id]) continue; if (o.prev[id] == null) delete d.checks[id]; else d.checks[id] = o.prev[id]; }
    else if (o.t === "weight") { if (o.val != null && S.weights.find(w => w.d === o.k)?.kg !== o.val) continue; S.weights = S.weights.filter(w => w.d !== o.k); if (o.prev != null) S.weights.push({ d: o.k, kg: o.prev, ...(o.prevSrc ? { src: o.prevSrc } : {}) }); }
    else if (o.t === "waist") { if (o.val != null && S.waist.find(w => w.d === o.k)?.cm !== o.val) continue; S.waist = S.waist.filter(w => w.d !== o.k); if (o.prev != null) S.waist.push({ d: o.k, cm: o.prev }); }
    else if (o.t === "mem") MEM = MEM.filter(m => m.id !== o.id);
    else if (o.t === "memDel") MEM.splice(Math.min(o.i, MEM.length), 0, o.item);
  }
}
function runTool(u, R) {
  try {
    const f = COACH_RUN[u.name]; if (!f) throw tErr(`Outil inconnu : ${u.name}`);
    if (!u.input || typeof u.input !== "object" || Array.isArray(u.input)) throw tErr("Entrée illisible : renvoie l'appel complet.");
    return { type: "tool_result", tool_use_id: u.id, content: String(f(u.input, R) ?? "OK").slice(0, 8000) };
  } catch (e) { return { type: "tool_result", tool_use_id: u.id, is_error: true, content: e.tool ? e.message : "Erreur dans l'app : " + String(e?.message || e).slice(0, 200) }; }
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
let rec = null, recOn = false, srOff = (() => { try { return localStorage.getItem("coach.sroff") === "1"; } catch (e) { return false; } })();
function viewCoach() {
  if (!Host.sample?.api) return header("Coach", "Ton coach") + (Host.kind === "claude" ? `<button class="cta soft" data-act="askCoachOld">${I.spark} Demander au coach</button>` : aiCard() + `<div style="height:12px"></div>` + note("info", "Avec ta clé, le coach garde toute la conversation, se souvient de toi et remplit l'app quand tu lui racontes ta journée."));
  const c = aiCost(), V = CH.view; let lastDay = "";
  const thread = V.map(m => { const dk = keyOf(new Date(m.t - DAY_START * 36e5)), sep = dk !== lastDay ? `<div class="dsep">${dk === today() ? "Aujourd'hui" : longDate(dk)}</div>` : ""; lastDay = dk; return sep + chatBubble(m); }).join("");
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
  <button class="cta soft sm" data-act="chatClear">Effacer la conversation</button><p class="xs mut" style="margin:8px 2px 0">Efface les messages. Tes données et ce qu'il retient restent.</p>`);
}
// keep = false (message envoyé) : on coupe sans laisser la fin de la dictée réécrire la zone de saisie.
function micStop(keep) { if (!rec) return; if (!keep) { rec.onresult = null; rec.onend = () => { recOn = false; composerSync(); }; }
  try { !keep && rec.abort ? rec.abort() : rec.stop(); } catch (e) { recOn = false; composerSync(); } }
function micToggle() {
  if (recOn) { micStop(true); return; }
  const off = msg => { srOff = true; recOn = false; try { localStorage.setItem("coach.sroff", "1"); } catch (e) {} composerSync(); toast(msg); };
  try {
    rec = new SR(); rec.lang = "fr-FR"; rec.continuous = true; rec.interimResults = true;
    const box = document.getElementById("chatIn"), base = box && box.value.trim() ? box.value.trim() + " " : ""; let fin = "";
    rec.onresult = e => { const f = []; let mid = ""; for (let i = 0; i < e.results.length; i++) { const r = e.results[i], s = r[0].transcript.trim(); if (!s) continue; if (r.isFinal) f.push(s); else mid += (mid ? " " : "") + s; }
      fin = f.join(" "); const b = document.getElementById("chatIn"); if (b) { b.value = base + fin + (mid ? (fin ? " " : "") + mid : ""); b.style.height = "auto"; b.style.height = Math.min(160, b.scrollHeight) + "px"; } };
    // Refus du micro : on cache le bouton pour de bon. Coupure passagère (appel, réseau) : un simple message.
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
  // jamais réimportée si tu l'as effacée ou corrigée.
  for (const s of arr(j.weight?.dailyWeightSummaries)) {
    const k = s?.summaryDate; if (!ok(k) || k > today() || k < startKey() || g.w.includes(k) || S.weights.some(w => w.d === k)) continue;
    const ms = arr(s.allWeightMetrics).filter(isObj), list = ms.length ? ms : isObj(s.latestWeight) ? [s.latestWeight] : [];
    const tOf = x => { const t = gTs(x.timestampGMT ?? x.date); return Number.isFinite(t) ? t : Infinity; };
    const first = list.filter(x => gP(x.weight)).sort((a, b) => tOf(a) - tOf(b))[0];
    let kg = gP(first?.weight); if (!kg) continue; if (kg > 1000) kg /= 1000; kg = Math.round(kg * 10) / 10; // en grammes chez certains comptes
    if (kg < 30 || kg > 300) continue;
    S.weights.push({ d: k, kg, src: "garmin" }); g.w.push(k); nw++;
  }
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
      if (from > addDays(to, -6)) from = addDays(to, -6); if (from < min) from = min;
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
const A = {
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
  garDelOk: () => { try { localStorage.removeItem(GARK); } catch (e) {} S.gar = { w: Array.isArray(S.gar?.w) ? S.gar.w : [] }; /* garde la liste des pesées effacées : jamais réimportées */ garNext = 0; undoSnap = null; save(); render(); settingsSheet(); toast("Montre retirée."); },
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
  bilan: d => { S.ui.bil = d.b; S.ui.boff = 0; S.ui.sec = "bil"; save(); if (d.go || tab !== "track") { closeSheet(); go("track"); } else render(); },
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
  eatPlan: d => { const x = dayPlan(cur()).meals.find(y => y.id === d.id); if (!x) return; act(`${x.slot} noté ✓`, () => day().meals.push({ id: uid(), name: `${x.slot} (plan)`, kcal: x.kcal, prot: x.p, carbs: x.c, fat: x.f, time: mealTime(x.time), planId: x.id })); },
  swapMeal: d => { const x = dayPlan(cur()).meals.find(y => y.id === d.id), sw = PLAN.nutrition.swaps.filter(s => s.meals.includes(d.id));
    sheet(`<h3>Remplacer · ${esc(x.slot)}</h3><p class="sm mut" style="margin:-6px 2px 12px">Les équivalences de ton plan : mêmes calories, mêmes protéines.</p>${sw.map((s, si) => `<div class="card tight"><div class="lbl">${esc(s.from)}</div>${s.to.map((t, ti) => `<button class="check" data-act="doSwap" data-id="${d.id}" data-s="${si}" data-t="${ti}"><span class="box">${I.check}</span><span class="grow b">${esc(t)}</span></button>`).join("")}</div>`).join("")}`); },
  doSwap: d => { const x = dayPlan(cur()).meals.find(y => y.id === d.id), s = PLAN.nutrition.swaps.filter(q => q.meals.includes(d.id))[+d.s], to = s.to[+d.t], mac = s.macros || { kcal: x.kcal, p: x.p, c: x.c, f: x.f };
    closeSheet(); act(`${x.slot} noté ✓`, () => day().meals.push({ id: uid(), name: `${x.slot} : ${to}`, swap: s.macros ? to : x.items.replace(new RegExp(escRe(s.from), "i"), to), kcal: mac.kcal, prot: mac.p, carbs: mac.c, fat: mac.f, time: mealTime(x.time), planId: x.id })); },
  cheat: d => { const c = PLAN.nutrition.cheat, n = weekCheats(cur());
    sheet(`<h3>${esc(c.label)} à la place du dîner</h3>${note(n >= c.perWeek ? "warn" : "info", n >= c.perWeek ? `Déjà ${n} cette semaine : c'est la limite (${c.perWeek}).` : `${n}/${c.perWeek} cette semaine. À la place du dîner, jamais en plus, et sans sauter le repas d'avant.`)}<div style="height:12px"></div><button class="cta acc sm" data-act="doCheat" data-id="${d.id}">Noter (~${int(c.kcal)} kcal)</button>`); },
  doCheat: d => { const c = PLAN.nutrition.cheat; closeSheet(); act(`${c.label} noté`, () => day().meals.push({ id: uid(), name: c.label, kcal: c.kcal, prot: c.p, carbs: c.c, fat: c.f, time: mealTime(dayPlan(cur()).meals.find(y => y.id === d.id)?.time), planId: d.id, kind: "cheat", ecart: true })); },
  editMeal: d => { const m = day().meals.find(x => x.id === d.id); if (m) mealSheet(m, false); },
  manualMeal: () => mealSheet({}, true),
  saveMeal: d => { const m = { name: val("eName").trim() || "Repas", kcal: num("eKcal") || 0, prot: num("eProt") || 0, carbs: num("eCarbs") || 0, fat: num("eFat") || 0, time: val("eTime") || (past() ? pastTime() : nowHM()), ecart: !!document.getElementById("eEcart")?.checked };
    closeSheet(); act(d.id ? "Modifié" : "Ajouté", () => { const x = day().meals.find(y => y.id === d.id); if (x) Object.assign(x, m, x.name !== m.name ? { food: norm(m.name) } : {}); else day().meals.push({ id: uid(), ...m, food: norm(m.name) }); }); },
  delMeal: d => { closeSheet(); act("Supprimé", () => { const x = day(); x.meals = x.meals.filter(m => m.id !== d.id); }); },
  applyAdj: () => { const A0 = analysis(), r = A0.rule; if (!r?.kcal) return; act("Plan ajusté", () => S.adjust.push({ id: uid(), phase: A0.ph.id, meal: r.meal || (/collation/i.test(r.do) ? "m3" : "m4"), kcal: r.kcal, c: r.c || 0, text: r.do, d: today() })); },
  rmAdj: d => act("Ajustement retiré", () => { const x = S.adjust.find(y => y.id === d.id); if (!x) return; if (!x.d || x.d >= today()) S.adjust = S.adjust.filter(y => y !== x); else x.end = today(); }), // les jours passés gardent leur plan
  unlock: async () => { const code = val("codeIn"); if (!code.trim() || busy) return; busy = true; render(); restore("codeIn", code);
    try { const p = await decryptPlan(code); S.plan = p; PLAN = p; planSrc = "local"; locked = false; busy = false; S.ui.demo = false; save(); lastTab = null; go("today"); toast(`Programme déverrouillé. Salut ${p.owner || ""} 👋`); }
    catch (e) { busy = false; render(); restore("codeIn", code); toast("Code incorrect. Vérifie les 5 mots."); } },
  demo: () => { locked = false; S.ui.demo = true; save(); go("today"); },
  relock: () => { closeSheet(); locked = true; render(); },
  export: async () => { const blob = new Blob([JSON.stringify({ ...S, _coach: { mem: MEM, view: CH.view.slice(-200) } })], { type: "application/json" }), file = new File([blob], "coach-" + today() + ".json", { type: "application/json" });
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
    undoOps(m.ops, dead); m.undone = true; (CH.undone ||= []).push(m.acts.map(a => `${a.k} ${a.txt}`).join(", ").slice(0, 400));
    save(); memSave(); chatSave(); render(); toast("Annulé : retiré de l'app");
  },
  chatSee: d => { if (d.t === "coach") { memSheet(); return; } sel = d.k === today() ? null : d.k; go(d.t); },
  chatMic: () => micToggle(),
  coachMem: () => memSheet(),
  memDel: d => { const i = MEM.findIndex(m => m.id === d.id); if (i < 0) return; const [m] = MEM.splice(i, 1); memSave(); (CH.undone ||= []).push(`fait effacé de ta mémoire : « ${m.text} »`); chatSave(); memSheet(); render(); },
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
document.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset?.change === "statEx") { statEx = el.value; render(); }
  if (el.dataset?.change === "cmpA" || el.dataset?.change === "cmpB") { S.ui[el.dataset.change === "cmpA" ? "ca" : "cb"] = el.value; save(); cmpSheet(); }
  if (el.id === "photoIn" && el.files?.[0]) addPhoto(el.files[0]);
  if (el.id === "dayIn" && el.value) setDay(el.value);
  if (el.id === "imp" && el.files?.[0]) { if (chatBusy) { toast("Attends la fin de la réponse du coach."); el.value = ""; return; } const r = new FileReader(); r.onload = () => { try { const s = JSON.parse(r.result); if (!s.days) throw 0; closeSheet(); const cc = s._coach; delete s._coach;
    if (cc && Array.isArray(cc.mem) && Array.isArray(cc.view)) { MEM = cc.mem; CH = { v: 1, seg: null, view: cc.view }; memSave(); chatSave(); }
    act("Données restaurées", () => { S = migrate(s); if (S.plan) { PLAN = S.plan; planSrc = "local"; } }); } catch (x) { toast("Fichier invalide."); } }; r.readAsText(el.files[0]); }
});
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  if (e.target.id === "mealText") { e.preventDefault(); submitMeal(); }
  if (e.target.id === "codeIn") { e.preventDefault(); A.unlock(); }
  if (e.target.id === "askText") { e.preventDefault(); A.ask({}); }
  if (e.target.id === "chatIn") { e.preventDefault(); A.chatSend(); }
  if (e.target.id === "garKeyIn") { e.preventDefault(); A.garSave(); }
});
document.addEventListener("input", e => { if (e.target.id === "cmpR") { const v = +e.target.value; document.getElementById("cmpB")?.style.setProperty("clip-path", `inset(0 ${100 - v}% 0 0)`); document.getElementById("cmpL")?.style.setProperty("left", v + "%"); } if (e.target.tagName === "TEXTAREA") { e.target.style.height = "auto"; e.target.style.height = Math.min(120, e.target.scrollHeight) + "px"; } });
document.getElementById("toastUndo").onclick = () => { if (undoSnap) { const g = S.gar, gw = S.weights.filter(w => w.src === "garmin"); S = JSON.parse(undoSnap); undoSnap = null;
    // Annuler ton dernier geste ne doit pas effacer ce que la montre a envoyé entre-temps.
    if (g) { S.gar = g; for (const w of gw) if (!S.weights.some(x => x.d === w.d)) S.weights.push(w); } save(); render(); } document.getElementById("toast").classList.remove("show"); };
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
const swSafe = () => !chatBusy && !busy && !recOn && !dictating && !document.getElementById("sheet").classList.contains("show")
  && ![...document.querySelectorAll("#chatIn, #app textarea, #app input[type=text], #app input:not([type])")].some(x => x.value.trim());
function swApply(force) {
  if (!swNew || !swSafe() || (!force && touched)) return;
  try { if (Date.now() - (+localStorage.getItem("coach.swr") || 0) < 120000) return; localStorage.setItem("coach.swr", String(Date.now())); } catch (e) { return; }
  location.reload();
}
function swCheck(upd) { try { navigator.serviceWorker?.getRegistration?.().then(r => { if (upd) r?.update().catch(() => {}); (navigator.serviceWorker.controller || r?.active)?.postMessage("check"); }).catch(() => {}); } catch (e) {} }
document.addEventListener("visibilitychange", () => { if (document.hidden) { hiddenAt = Date.now(); swApply(true); return; }
  // Revenu après plus de 15 s pendant une réponse de l'IA : sans nouvelles du flux dans les 12 s, il est coupé (iOS l'a souvent tué).
  const away = Date.now() - hiddenAt;
  if (WD.stops.size && away > 15000) { WD.last = Date.now(); WD.limit = 12000; }
  // Une feuille ouverte sur l'ancien jour est fermée aussi : sinon elle enregistrerait au mauvais jour.
  if (sel && !S.active && away > 30 * 60000) { sel = null; closeSheet(); window.scrollTo(0, 0); }
  if (away > 60000) { swApply(true); swCheck(true); } // une mise à jour publiée arrive sans fermer l'app
  if (!document.getElementById("sheet").classList.contains("show")) { render(); checkpointPopup(); } // bilan du lundi / du 1er aussi au retour d'arrière-plan
  garSync(); });
setInterval(() => { if (!document.hidden) garSync(); }, 5 * 60000); // montre : toutes les 5 minutes tant que l'app est ouverte
try { window.claude?.hot?.snapshot?.(() => ({ tab })); } catch (e) {}

(async () => {
  await loadPlan();
  if (S.active) tab = "gym";
  try { if (!window.indexedDB) photosOK = false; else await Promise.race([PDB.open(), new Promise((_, rej) => setTimeout(() => rej(0), 3000))]); } catch (e) { photosOK = false; }
  aiBoot();
  // Photos supprimées ou remplacées : l'image part seulement maintenant, « Annuler » a donc toujours pu la retrouver.
  if (photosOK && S.ui.trash?.length) { const keep = new Set(S.photos.map(p => p.id)); for (const id of S.ui.trash) if (!keep.has(id)) PDB.del(id).catch(() => {}); S.ui.trash = []; save(); }
  try { if (installed()) navigator.storage?.persist?.().catch(() => {}); } catch (e) {} // demande à iOS de ne jamais purger les données de l'app
  render();
  checkpointPopup();
  claudeBoot();
  garSync();
  if ("serviceWorker" in navigator && !window.claude) try {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("message", e => { if (e.data === "updated") { swNew = true; swApply(); } });
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) { swNew = true; swApply(); } });
    navigator.serviceWorker.register("sw.js").then(() => swCheck()).catch(() => {});
  } catch (e) {}
})();
