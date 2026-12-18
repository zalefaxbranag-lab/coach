import { DEMO_PLAN, FOODS } from "./data.js";

/* ================= Outils ================= */
const pad = n => String(n).padStart(2, "0");
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => keyOf(new Date());
const dOf = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (k, n) => { const d = dOf(k); d.setDate(d.getDate() + n); return keyOf(d); };
const diffDays = (a, b) => Math.round((dOf(b) - dOf(a)) / 864e5);
const dow = k => dOf(k).getDay();
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const hm = s => { const [h, m] = String(s || "0:0").split(":"); return (+h || 0) * 60 + (+m || 0); };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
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
const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

/* ================= État ================= */
const KEY = "coach.v1";
const blankDay = () => ({ meals: [], sets: [], checks: {}, workout: null, done: false });
const fresh = () => ({ v: 3, plan: null, days: {}, weights: [], waist: [], next: {}, active: null, rest: null, adjust: [], lastSummary: null, ui: { kcal: "left" } });
function migrate(s) {
  const b = fresh(); if (!s || typeof s !== "object") return b;
  const m = { ...b, ...s, v: 3, ui: { ...b.ui, ...(s.ui || {}) } };
  m.days = m.days && typeof m.days === "object" ? m.days : {};
  for (const k in m.days) m.days[k] = { ...blankDay(), ...m.days[k], checks: m.days[k].checks || {}, meals: m.days[k].meals || [], sets: m.days[k].sets || [] };
  for (const f of ["weights", "waist", "adjust"]) if (!Array.isArray(m[f])) m[f] = [];
  if (!m.next || typeof m.next !== "object") m.next = {};
  if (m.active && !m.active.v3) { m.active = null; m.rest = null; }
  for (const f of ["ai", "program", "goals", "exercises", "advice", "planText"]) delete m[f];
  return m;
}
let S = (() => { try { return migrate(JSON.parse(LS.get(KEY))); } catch (e) { return fresh(); } })();
let PLAN = S.plan || DEMO_PLAN;
let planSrc = S.plan ? "local" : "demo";
let locked = false, hasEnc = false;
const day = (k = today()) => (S.days[k] ||= blankDay());
const peek = k => S.days[k] || blankDay();

/* ================= Hôte : téléphone seul ou dans Claude ================= */
const Host = { kind: "local", col: null, ready: false, sample: null, dict: null, written: {}, busy: {}, again: false, note: "" };
function coreDoc() { const { v, weights, waist, next, active, rest, adjust, lastSummary, ui } = S; return { v, weights, waist, next, active, rest, adjust, lastSummary, ui }; }
let flushT;
function save() { LS.set(KEY, JSON.stringify(S)); if (Host.ready && Host.col) { clearTimeout(flushT); flushT = setTimeout(flush, 600); } }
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
  use("dictation").then(d => { if (d) { Host.dict = d; render(); } });
  const [db, user] = await Promise.all([use("db"), use("user")]);
  if (!db || !user) return;
  const id = await Promise.resolve().then(() => user.id()).catch(() => null);
  if (!id) return;
  Host.col = db.collection("data/users/" + id);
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
      S = migrate(n); Host.ready = true; LS.set(KEY, JSON.stringify(S)); Host.note = ""; render();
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
  try { const r = await fetch("plan.enc", { cache: "no-store" }); hasEnc = r.ok; } catch (e) {}
  if (!S.plan && hasEnc && !S.ui.demo) locked = true;
}

/* ================= Plan : phases, journées, séances ================= */
const phaseOf = k => PLAN.phases.find(p => k >= p.from && k <= p.to) || null;
const phaseNear = k => phaseOf(k) || (k < PLAN.phases[0].from ? PLAN.phases[0] : PLAN.phases[PLAN.phases.length - 1]);
function dayPlan(k) {
  const ph = phaseNear(k), N = PLAN.nutrition.days, base = N[ph.day] || Object.values(N)[0];
  const adj = S.adjust.filter(a => a.phase === ph.id);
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
const totalSets = (pd, k) => sum(pd.exercises, e => exSets(e, k).length);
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
function history(name, wid) { return Object.keys(S.days).sort().map(k => ({ k, sets: S.days[k].sets.filter(s => s.ex === name && (!wid || s.wid !== wid)) })).filter(x => x.sets.length); }
const lastSession = (name, wid) => { const h = history(name, wid); return h[h.length - 1] || null; };
function best(name, wid) { let b = null; for (const { k, sets } of history(name, wid)) for (const s of sets) if (!b || s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps)) b = { ...s, k }; return b; }
const score = s => s.kg > 0 ? s.kg * (1 + s.reps / 30) : s.reps;
function stalled(name) { const h = history(name).slice(-4).map(x => Math.max(...x.sets.map(score))); return h.length === 4 && Math.max(h[1], h[2], h[3]) <= h[0]; }

/* ================= Toast, annuler, son, confettis ================= */
let undoSnap = null, toastT;
function toast(msg, undo = false) {
  document.getElementById("toastText").textContent = msg;
  document.getElementById("toastUndo").classList.toggle("hidden", !undo);
  const t = document.getElementById("toast"); t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600);
}
function act(msg, fn) { undoSnap = JSON.stringify(S); fn(); save(); render(); if (msg) toast(msg, true); }
let audio;
function unlockAudio() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch (e) {} }
function beep() {
  try { navigator.vibrate?.([180, 90, 180]); } catch (e) {}
  if (!audio) return;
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
  book: ic('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5"/>'),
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
const GRAD = "linear-gradient(90deg,#FF7A3D,#E8247A)";
const bar = (pct, color) => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, pct * 100))}%;background:${color}"></i></div>`;
const macroRow = (l, v, g, c) => `<div class="macro"><span class="lbl">${l}</span><span class="v">${int(v)}<small> / ${int(g)} g</small></span>${bar(v / (g || 1), c)}</div>`;
const note = (k, t, icon) => `<div class="note ${k}">${icon || { warn: I.warn, ok: I.check, info: I.info, ai: I.spark, next: I.clock }[k] || I.info}<div>${t}</div></div>`;
function lineChart(points, { color = "#FF5A36", target = null, avg = null, unit = "kg", h = 150 } = {}) {
  if (points.length < 2) return `<div class="empty">Il faut au moins 2 mesures pour tracer la courbe.</div>`;
  const W = 340, H = h, gid = "lg" + color.slice(1), vals = points.map(p => p.v).concat(target ? [target] : []).concat(avg ? avg.map(a => a.v) : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1.5) { const m = (hi + lo) / 2; lo = m - .75; hi = m + .75; }
  const t0 = dOf(points[0].d).getTime(), t1 = dOf(points[points.length - 1].d).getTime();
  const X = d => 6 + (dOf(d).getTime() - t0) / Math.max(1, t1 - t0) * (W - 12), Y = v => 12 + (hi - v) / (hi - lo) * (H - 30);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
  for (let i = 0; i < 3; i++) { const y = 12 + i * (H - 30) / 2; s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#ffffff0d"/>`; }
  if (target) s += `<line x1="0" x2="${W}" y1="${Y(target)}" y2="${Y(target)}" stroke="#2FD08A" stroke-dasharray="4 5" opacity=".8"/><text x="${W}" y="${Y(target) - 6}" text-anchor="end" style="fill:#2FD08A">cible ${fmt(target)} ${unit}</text>`;
  const line = arr => arr.map((p, i) => (i ? "L" : "M") + X(p.d).toFixed(1) + " " + Y(p.v).toFixed(1)).join(" ");
  const src = avg && avg.length > 1 ? avg : points;
  s += `<path d="${line(src)} L${X(src[src.length - 1].d)} ${H - 18} L${X(src[0].d)} ${H - 18}Z" fill="url(#${gid})"/>`;
  if (src === avg) for (const p of points) s += `<circle cx="${X(p.d)}" cy="${Y(p.v)}" r="2.6" fill="#ffffff55"/>`;
  s += `<path d="${line(src)}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  const L = src[src.length - 1]; s += `<circle cx="${X(L.d)}" cy="${Y(L.v)}" r="6" fill="${color}" stroke="#15171C" stroke-width="3"/>`;
  s += `<text x="0" y="${H - 2}">${shortDate(points[0].d)}</text><text x="${W}" y="${H - 2}" text-anchor="end">${shortDate(points[points.length - 1].d)}</text>`;
  return s + "</svg>";
}
function bars(vals, labels, color) {
  const W = 340, H = 110, n = vals.length, max = Math.max(...vals, 1), bw = W / n;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + 18}">`;
  vals.forEach((v, i) => { const h = Math.max(4, v / max * H), x = i * bw + bw * .18, w = bw * .64; s += `<rect x="${x}" y="${H - h}" width="${w}" height="${h}" rx="${Math.min(6, w / 2)}" fill="${v > 0 ? color : "#272B34"}" opacity="${i === n - 1 || v === 0 ? 1 : .55}"/>`; if (labels[i]) s += `<text x="${x + w / 2}" y="${H + 15}" text-anchor="middle">${labels[i]}</text>`; });
  return s + "</svg>";
}

/* ================= Nutrition : analyse locale ================= */
const FOOD_IDX = FOODS.flatMap(f => f.a.map(a => ({ a, f, re: new RegExp("(^|\\s)" + escRe(a).replace(/ /g, "s? ") + "s?(?=\\s|$)") }))).sort((x, y) => y.a.length - x.a.length);
const WORDN = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, demi: .5, demie: .5 };
const UNITW = { poignee: 30, bol: 250, assiette: 300, verre: 200, canette: 330, carre: 10, scoop: 30, dose: 25, cuillere: 15, cas: 15, cac: 5, pot: 125, tranche: 35, part: 120 };
function parseTime(t) { const m = t.match(/(?:\b(?:a|vers)\s+)?\b(\d{1,2})\s*h\s*(\d{2})?(?=\s|$)/); if (!m || +m[1] > 23) return { time: null, rest: t }; return { time: pad(+m[1]) + ":" + pad(+(m[2] || 0)), rest: t.replace(m[0], " ") }; }
function parseLocal(text) {
  let t = norm(text); const tm = parseTime(t); t = tm.rest;
  const ecart = /\b(ecart|craque|triche|cheat)/.test(t);
  const chunks = t.split(/,|;|\+|\bet\b|\bavec\b|\bpuis\b/).map(s => s.trim()).filter(s => s.length > 1);
  const items = [], unknown = [];
  for (const ch of chunks) {
    const hit = FOOD_IDX.find(x => x.re.test(ch));
    if (!hit) { const rest = ch.replace(/\b(j ai|jai|mange|manger|bu|pris|ce midi|ce soir|ce matin|un peu|du|de la|des|de|le|la|les|un|une|fait|ecart|craque)\b/g, "").trim(); if (rest.length > 1) unknown.push(ch); continue; }
    const f = hit.f; let g;
    const mq = ch.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|gr|grammes?|ml|cl|l)\b/);
    if (mq) { const n = parseFloat(mq[1].replace(",", ".")), u = mq[2]; g = u === "kg" || u === "l" ? n * 1000 : u === "cl" ? n * 10 : n; }
    else {
      const mn = ch.match(/(\d+(?:[.,]\d+)?)/), mw = ch.match(/\b(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|demie?)\b/);
      const n = mn ? parseFloat(mn[1].replace(",", ".")) : mw ? WORDN[mw[1]] : null;
      const uw = Object.keys(UNITW).find(w => new RegExp("\\b" + w + "s?\\b").test(ch));
      const per = uw ? UNITW[uw] : (f.u || f.d || 100);
      g = n != null ? n * per : (uw ? per : (f.d || f.u || 100));
    }
    g = Math.round(g);
    const liquid = /lait|jus|soda|biere|vin|boisson|cafe|alcool/.test(norm(f.n));
    items.push({ name: `${f.n} · ${g} ${liquid ? "ml" : "g"}`, kcal: Math.round(f.k * g / 100), prot: round2(f.p * g / 100), carbs: round2(f.c * g / 100), fat: round2(f.f * g / 100), ecart: !!f.x, food: norm(f.n) });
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
  const post = dp.meals.find(x => x.post);
  if (isToday && post && !eaten(post.id) && trained) tips.push({ k: "warn", t: `<b>Repas après la salle : obligatoire.</b> ${esc(post.items)}.` });
  const ban = PLAN.habits.find(h => h.id === "noenergy");
  if (ban && (!ban.until || k <= ban.until) && d.meals.some(x => /boisson energisante/.test(x.food || norm(x.name)))) tips.push({ k: "warn", t: "Monster ou Celsius noté : c'est la première piste pour ta fatigue. Un café avant 15 h à la place." });
  if (d.meals.some(x => /^cafe/.test(x.food || norm(x.name)) && hm(x.time) >= 15 * 60)) tips.push({ k: "warn", t: "Café après 15 h : il coûte environ 45 min de sommeil. Demain, avant 15 h." });
  if (d.meals.some(x => x.ecart && x.kind !== "cheat")) tips.push({ k: "info", t: "Écart noté. Pas de panique : reprends le plan au prochain repas, sans compenser." });
  const cheat = PLAN.nutrition.cheat;
  if (cheat && weekCheats(k) > cheat.perWeek) tips.push({ k: "warn", t: `Déjà ${weekCheats(k)} tacos ou burgers cette semaine : la limite, c'est ${cheat.perWeek}.` });
  const left = dp.kcal - m.kcal, leftP = dp.p - m.protein;
  if (left < -150) tips.push({ k: "warn", t: `Tu dépasses de ${int(-left)} kcal. Pour la suite : protéines maigres et légumes, pas de féculents ni de sucre.` });
  if (isToday) {
    const next = dp.meals.find(x => !eaten(x.id) && hm(x.time) + 90 >= now);
    const missed = dp.meals.filter(x => !eaten(x.id) && hm(x.time) + 90 < now);
    if (next && left > 0) tips.push({ k: "next", t: `<b>Prochain repas à ${hmTxt(next.time)} · ${esc(next.slot)}</b><br><span class="mut">${esc(next.items)}</span>` });
    if (missed.length && left > 300) tips.push({ k: "info", t: `${missed.map(x => esc(x.slot)).join(", ")} : pas encore coché${missed.length > 1 ? "s" : ""}. Mangé ? Touche « Mangé » dans Repas.` });
    if (leftP > 30 && now > 18 * 60 && left > -150) tips.push({ k: "info", t: `Il te manque ${int(leftP)} g de protéines : ne saute ni la collation ni le dîner.` });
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
function startWorkout(dayId) {
  const k = today(), pd = progDays().find(d => d.id === dayId); if (!pd) return;
  if (peek(k).workout) { toast("Séance déjà faite aujourd'hui. Jamais deux le même jour."); return; }
  unlockAudio();
  const wid = uid();
  const exs = pd.exercises.map(e => {
    const rec = S.next[e.name], prev = lastSession(e.name);
    const sets = exSets(e, k).map((s, i) => {
      const r = rec?.sets?.[i], p = prev?.sets[i] || prev?.sets[prev.sets.length - 1];
      return { id: uid(), min: s.min, max: s.max, kg: r?.kg ?? p?.kg ?? s.kg ?? 0, reps: r?.reps ?? p?.reps ?? s.max, done: false };
    });
    return { name: e.name, alt: e.alt || "", useAlt: false, t: { rest: e.rest || 90, inc: e.inc ?? 2.5, unit: e.unit || "", rir: e.rir || "", cue: e.cue || "", perHand: !!e.perHand, muscle: e.muscle || "" }, sets };
  });
  act(null, () => { S.active = { v3: 1, id: wid, k, dayId, name: pd.name, start: Date.now(), cur: 0, warm: false, fin: {}, exs }; S.rest = null; tab = "gym"; });
  window.scrollTo(0, 0);
  toast("C'est parti. Bonne séance 💪");
}
const exName = e => e.useAlt && e.alt ? e.alt : e.name;
function curIndex() { const a = S.active; if (a.exs[a.cur]?.sets.some(s => !s.done)) return a.cur; const i = a.exs.findIndex(e => e.sets.some(s => !s.done)); return i < 0 ? a.cur : i; }
function toggleSet(ei, si) {
  const a = S.active, ex = a.exs[ei], st = ex.sets[si], name = exName(ex);
  unlockAudio();
  if (st.done) { act("Série annulée", () => { st.done = false; st.pr = false; const d = day(a.k); d.sets = d.sets.filter(x => x.id !== st.id); S.rest = null; }); return; }
  undoSnap = JSON.stringify(S);
  const b = best(name, a.id), pr = !!b && (st.kg > b.kg || (st.kg === b.kg && st.reps > b.reps));
  st.done = true; st.t = Date.now(); st.pr = pr;
  day(a.k).sets.push({ id: st.id, ex: name, reps: st.reps, kg: st.kg, t: st.t, wid: a.id, i: si });
  if (ex.sets.every(s => s.done)) { const ni = a.exs.findIndex(e => e.sets.some(s => !s.done)); if (ni >= 0) a.cur = ni; } else a.cur = ei;
  const finished = a.exs.every(e => e.sets.every(s => s.done));
  S.rest = finished ? null : { until: Date.now() + ex.t.rest * 1000, total: ex.t.rest, beeped: false };
  save(); render();
  if (pr) { confetti(); toast(`🏆 Record sur ${name} : ${fmt(st.kg)} kg × ${st.reps}`); }
  else toast(finished ? "Dernière série ! Termine ta séance." : `Série validée · repos ${restTxt(ex.t.rest)}`, true);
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
  const summary = { name: a.name, k: a.k, dur: Date.now() - a.start, sets: sets.length, volume: sum(sets, s => s.reps * s.kg), prs, recs };
  act(null, () => {
    recs.forEach(x => { S.next[x.name] = { sets: x.r.sets, tip: x.r.tip }; });
    const d = day(a.k); d.done = true;
    d.workout = { dayId: a.dayId, name: a.name, start: a.start, end: Date.now(), volume: summary.volume, sets: summary.sets, fin: a.fin, warm: a.warm };
    S.active = null; S.rest = null; S.lastSummary = summary; tab = "today";
  });
  summary.stalled = recs.map(x => x.name).filter(stalled);
  showSummary(summary, true);
}
function showSummary(s, party) {
  const post = dayPlan(s.k || today()).meals.find(m => m.post);
  sheet(`<h3>Séance terminée</h3>
  <div class="kpis"><div class="card"><div class="num">${Math.max(1, Math.round(s.dur / 60000))}<span class="sm mut"> min</span></div><div class="lbl">durée</div></div>
  <div class="card"><div class="num">${s.sets}</div><div class="lbl">séries</div></div><div class="card"><div class="num">${int(s.volume)}</div><div class="lbl">kg soulevés</div></div></div>
  ${s.prs.length ? note("ok", `<b>${plural(s.prs.length, "record")}</b> : ${s.prs.map(esc).join(", ")}`, I.trophy) : ""}
  ${(s.stalled || []).length ? note("warn", `<b>Rien ne bouge depuis 3 séances</b> sur ${s.stalled.map(esc).join(", ")}. Vérifie sommeil, repas et repos avant de changer l'exercice.`) : ""}
  <h2>La prochaine fois</h2>
  <div class="list">${s.recs.map(x => `<div class="item"><div class="grow"><div class="t">${esc(x.name)}</div><div class="sm mut">${esc(x.r.tip)}</div></div></div>`).join("") || `<div class="empty">Aucune série validée.</div>`}</div>
  ${post && s.k === today() ? note("next", `<b>Maintenant : ${esc(post.slot).toLowerCase()}, obligatoire.</b> ${esc(post.items)}.`) : ""}
  ${Host.sample ? `<div style="height:10px"></div><button class="cta soft sm" data-act="aiWorkout">${I.spark} Analyse du coach (Claude)</button><div id="aiOut" style="margin-top:10px"></div>` : ""}
  <div style="height:10px"></div><button class="cta sm" data-act="closeSheet">Fermer</button>`);
  if (party) confetti();
}

/* ================= Vues ================= */
let tab = "today", statEx = null, busy = false, pad0 = null, lastTab = null, openDay = null, dictating = false;
const TABS = [["today", "Aujourd'hui", I.home], ["gym", "Séance", I.gym], ["food", "Repas", I.food], ["track", "Suivi", I.chart]];
function phaseChip(k) {
  const ph = phaseOf(k); if (!ph) return k < PLAN.phases[0].from ? `<span class="chip">Départ le ${shortDate(PLAN.phases[0].from)}</span>` : "";
  if (PLAN.demo) return `<span class="chip">Démo</span>`;
  const d = diffDays(ph.from, k) + 1, tot = diffDays(ph.from, ph.to) + 1;
  return `<span class="chip acc">${esc(ph.name)} · ${tot > 21 ? `sem. ${Math.ceil(d / 7)}/${Math.ceil(tot / 7)}` : `j ${d}/${tot}`}</span>`;
}
const header = (kicker, title, under = "") => `<div class="top"><div><div class="kicker">${kicker}</div><h1>${title}</h1>${under ? `<div style="margin-top:10px">${under}</div>` : ""}</div><div class="row" style="gap:8px"><button class="avatar" data-act="settings" aria-label="Réglages">${I.user}</button></div></div>`;
function weekStrip(k) {
  const mon = addDays(k, -((dOf(k).getDay() + 6) % 7)), L = ["L", "M", "M", "J", "V", "S", "D"];
  return `<div class="week">${L.map((l, i) => { const dk = addDays(mon, i), planned = progDays().some(x => x.dow === dow(dk)); return `<div class="wd ${dk === k ? "today" : ""} ${peek(dk).workout ? "done" : planned ? "plan" : ""}">${l}<b>${dOf(dk).getDate()}</b><i></i></div>`; }).join("")}</div>`;
}
function sessionHero(k) {
  const a = S.active;
  if (a) { const n = sum(a.exs, e => e.sets.filter(s => s.done).length), t = sum(a.exs, e => e.sets.length);
    return `<div class="card hero live"><div class="lbl">Séance en cours · <span id="elapsed2">${mmss((Date.now() - a.start) / 1000)}</span></div><h3>${esc(a.name)}</h3><div class="chips"><span class="chip ghost">${n}/${t} séries</span></div><button class="cta" data-act="go" data-t="gym">${I.play} Reprendre</button></div>`; }
  const s = sessionFor(k); if (!s.pd) return "";
  if (s.done) { const w = peek(k).workout;
    return `<div class="card hero done"><div class="lbl">Séance faite ✓</div><h3>${esc(s.pd.name)}</h3><div class="chips"><span class="chip ok">${small(I.check, 14)} ${w.sets} séries</span><span class="chip">${int(w.volume)} kg</span><span class="chip">${Math.max(1, Math.round((w.end - w.start) / 60000))} min</span></div>${S.lastSummary ? `<button class="cta soft sm" data-act="lastSummary">Voir le bilan</button>` : ""}</div>`; }
  const meta = `<div class="chips"><span class="chip ghost">${plural(s.pd.exercises.length, "exercice")}</span><span class="chip ghost">${totalSets(s.pd, k)} séries</span>${s.pd.duration ? `<span class="chip ghost">${esc(s.pd.duration)}</span>` : ""}</div>`;
  if (s.rest) return `<div class="card hero rest"><div class="lbl">Jour de repos</div><h3>Récupère.</h3><p class="mut sm" style="margin:-4px 0 14px">Prochaine séance : <b style="color:var(--ink)">${esc(s.pd.name)}</b>. Les muscles grandissent maintenant.</p><button class="cta soft sm" data-act="start" data-id="${s.pd.id}">La faire quand même</button></div>`;
  return `<div class="card hero"><div class="lbl">Séance du jour</div><h3>${esc(s.pd.name)}</h3>${meta}<button class="cta" data-act="start" data-id="${s.pd.id}">${I.play} Commencer</button></div>`;
}
function mealInput(big) {
  const ai = !!Host.sample;
  return `<div class="say"><textarea id="mealText" rows="1" placeholder="${big ? "Ex. 200 g de poulet et du riz" : "J'ai mangé…"}" enterkeyhint="send" aria-label="Ce que tu as mangé"></textarea>
  ${Host.dict ? `<button class="send mic ${dictating ? "on" : ""}" data-act="dictate" aria-label="Dicter">${I.mic}</button>` : ""}
  <button class="send" data-act="mealSubmit" aria-label="Ajouter">${busy ? '<span class="spin"></span>' : I.send}</button></div>
  ${big ? `<div class="hint">${ai ? I.spark : I.mic}${ai ? "Claude analyse ce que tu écris, avec ton abonnement." : "Touche le micro du clavier pour dicter. Analyse sur le téléphone."}</div>` : ""}`;
}
function viewToday() {
  const k = today(), d = peek(k), dp = dayPlan(k), m = macros(d.meals), left = dp.kcal - m.kcal;
  const tips = foodTips(k), rem = PLAN.reminders.filter(r => k >= r.from && k <= r.to), hs = habitsFor(k);
  const adv = S.ui.advice?.k === k ? S.ui.advice.t : "";
  return header(longDate(k), PLAN.owner ? `Salut ${esc(PLAN.owner)}` : "Salut", phaseChip(k)) + weekStrip(k) + sessionHero(k) + `
  ${Host.note ? note("warn", esc(Host.note)) + '<div style="height:12px"></div>' : ""}
  <button class="card tap" data-act="go" data-t="food" style="text-align:left">
    <div class="row" style="gap:18px;align-items:center">${kcalRing(m.kcal / dp.kcal, 112, 12, `<span class="num" style="font-size:30px">${int(Math.abs(left))}</span><span class="xs mut b" style="margin-top:3px">${left >= 0 ? "kcal restantes" : "kcal en trop"}</span>`)}
    <div class="grow">${macroRow("Protéines", m.protein, dp.p, "var(--p)")}${macroRow("Glucides", m.carbs, dp.c, "var(--c)")}${macroRow("Lipides", m.fat, dp.f, "var(--f)")}</div></div>
  </button>
  ${adv ? note("ai", esc(adv)) : ""}${tips.slice(0, 2).map(t => note(t.k, t.t)).join("")}
  <div style="height:12px"></div>${mealInput(false)}
  <h2>Tes habitudes <small>${hs.filter(h => habitDone(h, k)).length}/${hs.length}</small></h2>
  <div class="tiles">${hs.map(h => `<button class="tile ${habitDone(h, k) ? "on" : ""}" data-act="habit" data-id="${h.id}"><span class="ic">${habitDone(h, k) ? I.check : I[h.icon] || I.check}</span>${nb(h.label)}</button>`).join("")}</div>
  ${rem.length ? `<h2>Rappels</h2>${rem.map(r => note("info", esc(r.text), /photo/i.test(r.text) ? I.camera : I.bell)).join("")}` : ""}
  ${Host.sample ? `<div style="height:16px"></div><button class="cta soft" data-act="askCoach">${I.spark} Demander au coach</button>` : ""}`;
}
function viewGym() {
  if (S.active) return viewLive();
  const k = today(), s = sessionFor(k), nextId = !s.done ? s.pd?.id : null;
  return header(esc(PLAN.program.name), "Séances") + progDays().map(pd => {
    const isNext = pd.id === nextId, open = openDay === pd.id || (openDay == null && isNext);
    return `<div class="card day ${isNext ? "next" : ""}"><button class="head" style="width:100%" data-act="openDay" data-id="${pd.id}"><span class="dnum"><b>${["D", "L", "M", "M", "J", "V", "S"][pd.dow] ?? "•"}</b><span>${["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][pd.dow] || ""}</span></span>
      <span class="grow" style="text-align:left"><span class="t" style="display:block">${esc(pd.name)}</span><span class="sm mut">${plural(pd.exercises.length, "exercice")} · ${totalSets(pd, k)} séries${pd.duration ? " · " + esc(pd.duration) : ""}</span></span>${isNext ? '<span class="chip acc">À faire</span>' : ""}</button>
      ${open ? `<div class="exl">${pd.exercises.map(e => { const nx = S.next[e.name], kg = nx?.sets?.[0]?.kg ?? exSets(e, k)[0].kg; return `<div class="exr"><span>${esc(e.name)}</span><span>${schemeOf(exSets(e, k), e.unit)}${kg ? ` · ${fmt(kg)} kg` : ""}</span></div>`; }).join("")}</div>
      <div style="height:12px"></div><button class="cta ${isNext ? "acc" : "soft"} sm" data-act="start" data-id="${pd.id}">${I.play} Démarrer ${esc(pd.short || pd.name).toLowerCase()}</button>` : ""}</div>`;
  }).join("") + `<details class="card"><summary class="row"><span class="grow b">${I.book.replace("<svg", '<svg style="width:18px;height:18px;vertical-align:-3px;margin-right:8px"')}Les règles de ton coach</span><span class="mut">+</span></summary><div style="margin-top:10px">${PLAN.program.rules.map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}</div></details>
  ${S.lastSummary ? `<button class="cta soft sm" data-act="lastSummary">Revoir la dernière séance</button>` : ""}`;
}
function viewLive() {
  const a = S.active, ci = curIndex(), done = sum(a.exs, e => e.sets.filter(s => s.done).length), tot = sum(a.exs, e => e.sets.length);
  const vol = sum(a.exs, e => sum(e.sets.filter(s => s.done), s => s.reps * s.kg));
  const pd = progDays().find(d => d.id === a.dayId) || { finish: [], warmup: "" };
  const fins = (pd.finish || []).map(id => ({ id, ...PLAN.program.finishers[id] })).filter(f => f.label);
  return `<div class="live-head"><div class="row"><div class="grow"><div class="t">${esc(a.name)}</div><div class="row" style="gap:10px;margin-top:4px"><span class="timer" id="elapsed">${mmss((Date.now() - a.start) / 1000)}</span><span class="sm mut">${done}/${tot} séries · ${int(vol)} kg</span></div></div>
    <button class="cta acc sm" style="width:auto;padding:0 18px" data-act="finish">Terminer</button></div>${bar(done / tot, GRAD)}</div>
  ${pd.warmup ? `<div class="card tight"><button class="check ${a.warm ? "on" : ""}" data-act="warm"><span class="box">${I.check}</span><span class="grow"><span class="b ct">Échauffement</span><span class="sm mut" style="display:block">${esc(pd.warmup)}</span></span></button></div>` : ""}
  ${a.exs.map((e, ei) => exCard(e, ei, ei === ci)).join("")}
  <button class="cta soft sm" data-act="addEx" style="margin-bottom:12px">${I.plus} Ajouter un exercice</button>
  ${fins.length ? `<div class="card"><div class="b" style="margin-bottom:4px">Après les poids</div>${fins.map(f => `<button class="check ${a.fin[f.id] ? "on" : ""}" data-act="fin" data-id="${f.id}"><span class="box">${I.check}</span><span class="grow"><span class="b ct">${esc(f.label)}</span><span class="sm mut" style="display:block">${esc(f.detail)}${f.short?.[dow(a.k)] ? " " + esc(f.short[dow(a.k)]) : ""}</span></span></button>`).join("")}</div>` : ""}
  <button class="cta sm" style="background:none;color:var(--mut)" data-act="cancelWorkout">Abandonner la séance</button>`;
}
function exCard(e, ei, open) {
  const t = e.t, nd = e.sets.filter(s => s.done).length, name = exName(e), u = t.unit === "sec" ? "s" : "reps";
  const prev = lastSession(name, S.active.id), b = best(name, S.active.id), nx = S.next[name];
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
  const k = today(), d = peek(k), dp = dayPlan(k), m = macros(d.meals), left = dp.kcal - m.kcal, now = nowMin();
  const mode = S.ui.kcal || "left", tips = foodTips(k);
  const eatenBy = id => d.meals.find(x => x.planId === id);
  const nextId = dp.meals.find(x => !eatenBy(x.id) && hm(x.time) + 90 >= now)?.id;
  const cheat = PLAN.nutrition.cheat;
  return header(esc(dp.name), "Repas", phaseChip(k)) + `
  <div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><div class="bignum" style="${left < 0 && mode === "left" ? "color:var(--warn)" : ""}">${int(mode === "left" ? Math.abs(left) : m.kcal)}</div><div class="lbl" style="margin-top:6px">${mode === "left" ? (left >= 0 ? `kcal restantes sur ${int(dp.kcal)}` : "kcal au-dessus du plan") : `kcal mangées sur ${int(dp.kcal)}`}</div></div>
    <div class="seg"><button class="${mode === "left" ? "on" : ""}" data-act="kcalMode" data-m="left">Reste</button><button class="${mode === "eaten" ? "on" : ""}" data-act="kcalMode" data-m="eaten">Mangé</button></div></div>
    <div style="margin-top:16px">${bar(m.kcal / dp.kcal, GRAD)}</div>
    <div class="mac3">${[["Protéines", m.protein, dp.p, "var(--p)"], ["Glucides", m.carbs, dp.c, "var(--c)"], ["Lipides", m.fat, dp.f, "var(--f)"]].map(([l, v, g, c]) => `<div><span class="lbl">${l}</span><span class="v">${int(mode === "left" ? Math.max(0, g - v) : v)}<small> ${mode === "left" ? "g" : `/ ${int(g)} g`}</small></span>${bar(v / g, c)}</div>`).join("")}</div></div>
  ${mealInput(true)}
  <div class="quick">${["Café", "Créatine 5 g", "Pomme", "Banane", "Skyr 200 g", "Amandes 15 g", "Monster"].map(q => `<button class="pill" data-act="quick" data-q="${q}">${I.plus}${q}</button>`).join("")}</div>
  <h2>Ton coach</h2>${tips.slice(0, 4).map(t => note(t.k, t.t)).join("")}
  <h2>Plan du jour <small>${int(dp.kcal)} kcal · ${dp.p} g P</small></h2>
  <div class="timeline">${dp.meals.map(x => { const e = eatenBy(x.id), late = !e && hm(x.time) + 90 < now;
    return `<div class="card meal ${e ? "eaten" : ""} ${x.id === nextId ? "nextm" : ""} ${late ? "late" : ""}"><div class="row"><span class="time">${hmTxt(x.time)}</span><span class="grow b">${esc(x.slot)}</span>${x.post && !e ? '<span class="chip warn">obligatoire</span>' : ""}${e ? `<span class="chip ok">${small(I.check, 14)} ${hmTxt(e.time)}</span>` : ""}</div>
    <div class="items">${esc(e?.kind === "cheat" ? "À la place : " + cheat.label.toLowerCase() : e?.swap ? e.swap : x.items)}${x.adj ? `<br><b style="color:var(--info)">${x.adj.map(esc).join(" · ")}</b>` : ""}<br><span class="num" style="color:var(--ink);font-size:16px">${int(e ? e.kcal : x.kcal)} kcal · ${fmt(e ? e.prot : x.p, 0)} g P</span></div>
    ${e ? "" : `<div class="btns"><button class="btn main" data-act="eatPlan" data-id="${x.id}">${I.check} Mangé</button>${PLAN.nutrition.swaps.some(s => s.meals.includes(x.id)) ? `<button class="btn" data-act="swapMeal" data-id="${x.id}">${I.swap} Remplacer</button>` : ""}${cheat && cheat.meal === x.id ? `<button class="btn" data-act="cheat" data-id="${x.id}">${esc(cheat.label)}</button>` : ""}</div>`}</div>`; }).join("")}</div>
  ${dp.note ? `<p class="sm mut" style="margin:-2px 4px 6px">${esc(dp.note)}</p>` : ""}
  <h2>Journal <small>${plural(d.meals.length, "entrée")}</small></h2>
  <div class="list">${d.meals.length ? d.meals.slice().sort((a, b) => hm(a.time) - hm(b.time)).map(x => `<button class="log" data-act="editMeal" data-id="${x.id}"><span class="tm">${hmTxt(x.time)}</span><span class="grow"><span class="b" style="display:block">${esc(x.name)}${x.ecart ? ' <span class="chip warn" style="height:22px;padding:0 8px">écart</span>' : ""}</span><span class="sm mut">${int(x.kcal)} kcal · ${fmt(x.prot)} P · ${fmt(x.carbs)} G · ${fmt(x.fat)} L</span></span></button>`).join("") : `<div class="empty">Rien de noté. Coche un repas du plan ou écris ce que tu manges.</div>`}</div>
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
  return header(esc(PLAN.title || "Suivi"), "Suivi") + `
  ${phs.length > 1 ? `<div class="card"><div class="row"><div class="grow"><div class="lbl">Phase en cours</div><div class="b" style="font-size:19px">${esc(A.ph.name)}</div></div>${phaseChip(k)}</div>
    <div class="phases">${phs.map(p => { const len = diffDays(p.from, p.to) + 1, done = Math.min(1, Math.max(0, (diffDays(p.from, k) + 1) / len)); return `<div style="flex:${len}"><i style="transform:scaleX(${done})"></i></div>`; }).join("")}</div>
    <div class="phl">${phs.map(p => `<span>${esc(p.name)}<br><span class="mut2">${shortDate(p.from)}</span></span>`).join("")}</div>
    <p class="sm mut" style="margin-top:12px">${esc(A.ph.desc)}</p></div>` : ""}
  <div class="card"><div class="row" style="align-items:flex-start"><div class="grow"><div class="lbl">Poids · moyenne 7 jours</div><div class="bignum" style="font-size:52px">${A.a0 != null ? fmt(A.a0) : last ? fmt(last.kg) : "—"}<span class="sm mut b"> kg</span></div>
    <div class="sm" style="margin-top:6px">${A.loss1 != null ? `<span style="color:${A.loss1 >= 0 ? "var(--ok)" : "var(--warn)"}" class="b">${A.loss1 >= 0 ? "−" : "+"}${fmt(Math.abs(A.loss1), 2)} kg</span> <span class="mut">vs la semaine d'avant</span>` : `<span class="mut">${last ? `Dernière pesée : ${fmt(last.kg)} kg le ${shortDate(last.d)}` : "Aucune pesée pour l'instant"}</span>`}</div></div>
    <button class="btn main" data-act="weight">${I.plus} Pesée</button></div>
    <div style="margin-top:14px">${lineChart(pts, { avg: avgPts, target: tgt })}</div>
    <p class="xs mut" style="margin-top:8px">${esc(PLAN.tracking.weigh)}</p></div>
  ${rule ? `<div class="card"><div class="lbl" style="margin-bottom:8px">Ce que tu fais cette semaine</div>${note(rule.kcal ? "warn" : rule.wait ? "info" : "ok", esc(rule.do))}${canApply ? `<div style="height:10px"></div><button class="cta acc sm" data-act="applyAdj">Appliquer au plan</button>` : ""}
    ${S.adjust.filter(x => x.phase === A.ph.id).map(x => `<div class="row" style="margin-top:10px"><span class="sm grow">Actif depuis le ${shortDate(x.d)} : ${esc(x.text)}</span><button class="btn" data-act="rmAdj" data-id="${x.id}">Retirer</button></div>`).join("")}
    ${(PLAN.tracking.manual || []).length ? `<details style="margin-top:12px"><summary class="sm b mut">Autres signaux à surveiller +</summary>${PLAN.tracking.manual.map(r => `<div class="rule"><b>${esc(r.t)}</b>${esc(r.d)}</div>`).join("")}</details>` : ""}</div>` : ""}
  ${PLAN.tracking.waist ? `<div class="card"><div class="row"><div class="grow"><div class="lbl">Tour de taille</div><div class="num" style="font-size:34px">${lw ? fmt(lw.cm) : "—"}<span class="sm mut b"> cm</span></div><div class="sm mut">${lw && pw ? `${lw.cm <= pw.cm ? "−" : "+"}${fmt(Math.abs(lw.cm - pw.cm))} cm depuis le ${shortDate(pw.d)}` : esc(PLAN.tracking.waist)}</div></div><button class="btn" data-act="waist">${I.plus} Mesure</button></div></div>` : ""}
  ${(PLAN.tracking.goals || []).map(g => `<div class="card"><div class="row" style="margin-bottom:6px"><span class="grow" style="font:800 22px var(--fd)">${esc(g.title)}</span><span class="chip">${diffDays(k, g.date) >= 0 ? `J-${diffDays(k, g.date)}` : "passé"}</span></div>${g.items.map(it => { const st = goalStatus(it); return `<div class="goal ${st.ok ? "ok" : ""}"><span class="gi">${I.check}</span><div class="grow"><div class="b sm">${esc(it.label)}</div><div class="xs mut">${esc(st.txt)}</div></div></div>`; }).join("")}</div>`).join("")}
  <div class="kpis"><div class="card"><div class="num">${tw.n}</div><div class="lbl">séances cette semaine</div></div><div class="card"><div class="num">${fmt(tw.v / 1000)}<span class="sm mut"> t</span></div><div class="lbl">soulevées</div></div><div class="card"><div class="num">${names.length}</div><div class="lbl">exercices suivis</div></div></div>
  <div class="card"><div class="b" style="margin-bottom:12px">Charge par exercice</div>${names.length ? `<select class="sel" data-change="statEx" aria-label="Exercice">${names.map(x => `<option ${x === statEx ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>${lineChart(exPts, { color: "#9AA8FF" })}` : `<div class="empty">Ta première séance remplira ce graphique.</div>`}</div>
  <div class="card"><div class="b" style="margin-bottom:12px">Volume par semaine</div>${bars(weeks.map(w => w.v), weeks.map(w => String(dOf(w.mon).getDate())), "#FF5A36")}</div>
  <h2>Records <small>${names.length || ""}</small></h2>${recordsHTML(names)}`;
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
    if (it.dir === "down") { const from = it.ref || PLAN.phases[1]?.from || wl[0].d, ref = wl.find(w => w.d >= from) || wl[0]; return { ok: l.cm < ref.cm, txt: `${fmt(ref.cm)} → ${fmt(l.cm)} cm` }; }
    const ref = wl.filter(w => w.d <= it.ref).pop(); return ref ? { ok: l.cm <= ref.cm + 1, txt: `${fmt(ref.cm)} → ${fmt(l.cm)} cm` } : { ok: false, txt: `Référence le ${shortDate(it.ref)}` }; }
  return { ok: false, txt: "" };
}
function viewLock() {
  return `<div class="lock"><div class="logo">${I.flame}</div><div><h1>Ton coach est prêt.</h1><p class="mut" style="margin-top:8px">Ton programme est chiffré : sans ton code, personne ne peut le lire, même sur Internet. Entre-le une seule fois sur ce téléphone.</p></div>
  <div class="say"><input id="codeIn" placeholder="Ton code en 5 mots" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="Code"><button class="send" data-act="unlock" aria-label="Déverrouiller">${busy ? '<span class="spin"></span>' : I.send}</button></div>
  <button class="link" data-act="demo">Voir la démo sans code</button></div>`;
}

/* ================= Feuilles ================= */
function sheet(html) { document.getElementById("sheetBody").innerHTML = html; document.getElementById("sheet").classList.add("show"); document.getElementById("sheetBg").classList.add("show"); }
function closeSheet() { document.getElementById("sheet").classList.remove("show"); document.getElementById("sheetBg").classList.remove("show"); pad0 = null; }
const field = (id, label, v = "", mode = "decimal", ph = "") => `<div class="field"><span>${label}</span><input id="${id}" inputmode="${mode}" value="${esc(v ?? "")}" placeholder="${esc(ph)}"></div>`;
const val = id => document.getElementById(id)?.value ?? "";
const num = id => parseFloat(String(val(id)).replace(",", "."));
function mealSheet(m, isNew) {
  sheet(`<h3>${isNew ? "Ajouter un aliment" : "Modifier"}</h3><div class="list">
  <div class="field"><span>Nom</span><input id="eName" class="wide" value="${esc(m.name || "")}" placeholder="Ex. Poke bowl"></div>
  ${field("eKcal", "Calories", m.kcal || "", "numeric", "0")}${field("eProt", "Protéines (g)", m.prot || "", "decimal", "0")}${field("eCarbs", "Glucides (g)", m.carbs || "", "decimal", "0")}${field("eFat", "Lipides (g)", m.fat || "", "decimal", "0")}
  <div class="field"><span>Heure</span><input id="eTime" type="time" value="${esc(m.time || nowHM())}"></div>
  <label class="field"><span>C'était un écart</span><input id="eEcart" type="checkbox" ${m.ecart ? "checked" : ""}></label></div>
  <button class="cta sm" data-act="saveMeal" data-id="${m.id || ""}">Enregistrer</button>${isNew ? "" : `<div style="height:8px"></div><button class="cta soft sm" style="color:#FF6B6B" data-act="delMeal" data-id="${m.id}">Supprimer</button>`}`);
}
function padSheet() {
  const p = pad0; if (!p) return;
  const isDec = p.f !== "reps";
  const unit = p.f === "kg" || p.f === "weight" ? "kg" : p.f === "waist" ? "cm" : p.unit === "sec" ? "s" : "reps";
  const quick = p.f === "kg" ? [-5, -2.5, 2.5, 5] : p.f === "reps" ? (p.unit === "sec" ? [20, 30, 40, 45, 60] : [6, 8, 10, 12, 15]) : [];
  sheet(`<h3>${esc(p.title)}</h3>
  <div class="padv"><button class="stepb" data-act="padStep" data-d="-1" aria-label="Moins">${I.minus}</button><div class="bignum" id="padV">${esc(p.v || "0")}<small>${unit}</small></div><button class="stepb" data-act="padStep" data-d="1" aria-label="Plus">${I.plus}</button></div>
  ${quick.length ? `<div class="quick" style="margin:0 0 4px;padding:0;justify-content:center;flex-wrap:wrap">${quick.map(q => `<button class="pill" data-act="padQuick" data-q="${q}">${p.f === "kg" && q > 0 ? "+" : ""}${String(q).replace(".", ",")}</button>`).join("")}</div>` : ""}
  <div class="keys">${["1", "2", "3", "4", "5", "6", "7", "8", "9", isDec ? "," : "", "0", "del"].map(x => x === "" ? "<span></span>" : `<button class="key" data-act="padKey" data-k="${x}" aria-label="${x === "del" ? "Effacer" : x}">${x === "del" ? I.del : x}</button>`).join("")}</div>
  <div style="height:12px"></div><button class="cta acc" data-act="padOk">${p.ok || "OK"}</button>`);
}
function openPad(o) { pad0 = { fresh: true, ...o, v: String(o.v ?? "").replace(".", ",") }; padSheet(); }
const padNum = () => parseFloat(String(pad0.v).replace(",", ".")) || 0;
const padShow = () => { const el = document.getElementById("padV"); if (el) el.firstChild.textContent = pad0.v || "0"; };
function settingsSheet() {
  sheet(`<h3>Réglages</h3>
  <div class="card tight"><div class="lbl">Programme</div><div class="b" style="margin-top:2px">${esc(PLAN.title || PLAN.program.name)}</div><div class="sm mut">${planSrc === "demo" ? "Démo. Déverrouille ton programme avec ton code." : planSrc === "file" ? "Servi en privé dans Claude." : "Déchiffré et gardé sur ce téléphone."}</div></div>
  <div class="card tight"><div class="lbl">Tes données</div><div class="sm" style="margin-top:4px">${Host.kind === "claude" ? (Host.ready ? "Sauvegardées en privé sur ton compte Claude et synchronisées entre tes appareils. Toi seul peux les lire." : "Gardées sur cet appareil. Synchronisation Claude en attente.") : "Gardées uniquement sur ce téléphone. Rien n'est envoyé sur GitHub ni ailleurs."}</div></div>
  <div class="card tight"><div class="lbl">Coach IA</div><div class="sm" style="margin-top:4px">${Host.sample ? "Actif : Claude analyse tes repas et répond avec ton abonnement. Aucune clé, aucun coût en plus." : Host.kind === "claude" ? "En attente de ton accord : il sera demandé à la première analyse." : "Disponible quand tu ouvres Coach dans l'app Claude, avec ton abonnement. Ici, l'analyse se fait sur le téléphone, hors ligne."}</div></div>
  ${hasEnc ? `<button class="cta ${planSrc === "demo" ? "acc" : "soft"} sm" data-act="relock">${I.lock} ${planSrc === "demo" ? "Entrer mon code" : "Recharger mon programme"}</button><div style="height:8px"></div>` : ""}
  ${Host.kind !== "claude" ? `<div class="row" style="gap:8px"><button class="cta soft sm" data-act="export">Sauvegarder</button><button class="cta soft sm" data-act="import">Restaurer</button></div><input type="file" id="imp" accept="application/json,.json" class="hidden"><div style="height:8px"></div>` : ""}
  <button class="cta soft sm" data-act="closeSheet">Fermer</button>`);
}

/* ================= IA (dans Claude, avec l'abonnement) ================= */
function planContext(k) {
  const dp = dayPlan(k), d = peek(k), m = macros(d.meals), s = sessionFor(k);
  return `Phase : ${dp.phase.name} (${dp.phase.desc})
Objectifs du jour : ${dp.kcal} kcal, ${dp.p} g protéines, ${dp.c} g glucides, ${dp.f} g lipides.
Repas prévus : ${dp.meals.map(x => `${x.time} ${x.slot}${x.post ? " (obligatoire)" : ""} : ${x.items} (${x.kcal} kcal, ${x.p} g P)${d.meals.some(y => y.planId === x.id) ? " [mangé]" : ""}`).join(" | ")}
Règles : ${PLAN.nutrition.rules.map(r => r.t).join(" ; ")}
Mangé aujourd'hui (il est ${nowHM()}) : ${d.meals.map(x => `${x.time} ${x.name} ${int(x.kcal)} kcal ${fmt(x.prot)} g P${x.ecart ? " (écart)" : ""}`).join(" ; ") || "rien"}
Total : ${int(m.kcal)} kcal, ${int(m.protein)} g P, ${int(m.carbs)} g G, ${int(m.fat)} g L.
Séance : ${s.done ? "faite (" + s.pd.name + ")" : s.rest ? "jour de repos" : "prévue : " + (s.pd?.name || "")}.`;
}
async function aiMeal(text) {
  const prompt = `Tu es le coach nutrition de l'utilisateur. Réponds en français, tutoiement, ton direct.
Transforme ce qu'il dit avoir mangé en aliments avec quantités réalistes et valeurs estimées. Viande, riz et patate douce : poids crus sauf mention « cuit ». Un élément par aliment. Quantité absente : portion standard, indiquée dans le nom (ex. « Riz cuit · 200 g »).
ecart = true si l'aliment sort du plan (sucré, alcool, fast-food, boisson énergisante).
time = heure dite au format HH:MM, sinon "".
advice = 1 à 2 phrases concrètes : ce qu'il doit encore manger ou éviter aujourd'hui pour coller au plan. Pas de conseil médical.
Réponds UNIQUEMENT avec ce JSON : {"items":[{"name":"","kcal":0,"protein":0,"carbs":0,"fat":0,"ecart":false}],"time":"","advice":""}
Contexte :
${planContext(today())}
Message : """${text.slice(0, 600)}"""`;
  const r = await Host.sample.json(prompt);
  if (!r || !Array.isArray(r.items)) throw new Error("format");
  return r;
}
async function submitMeal(textArg, localOnly = false) {
  const el = document.getElementById("mealText"), text = (textArg ?? el?.value ?? "").trim(); if (!text || busy) return;
  let res = null, why = "";
  if (Host.sample && !localOnly) {
    busy = true; render(); restore("mealText", text);
    try { const r = await aiMeal(text); res = { items: r.items.filter(i => i && i.name).map(i => ({ name: String(i.name).slice(0, 80), kcal: Math.round(+i.kcal || 0), prot: round2(+i.protein || 0), carbs: round2(+i.carbs || 0), fat: round2(+i.fat || 0), ecart: !!i.ecart, food: norm(i.name) })), unknown: [], time: /^\d{1,2}:\d{2}$/.test(r.time || "") ? r.time.padStart(5, "0") : null, advice: String(r.advice || "").slice(0, 400), ai: true }; }
    catch (e) { why = e?.code === "rate_limited" ? "Claude est très demandé : analyse sur l'appareil." : e?.code === "not_granted" ? "Pas d'accord pour Claude : analyse sur l'appareil." : "Claude n'a pas répondu : analyse sur l'appareil."; if (e?.code === "not_granted") Host.sample = null; }
    busy = false;
  }
  if (!res) res = parseLocal(text);
  if (!res.items.length) { render(); restore("mealText", text); toast(why || "Aliment non reconnu : saisis-le à la main."); if (res.unknown?.length) mealSheet({ name: res.unknown[0] }, true); return; }
  if (!textArg) { const box = document.getElementById("mealText"); if (box) box.value = ""; }
  const time = res.time || nowHM();
  act(`${plural(res.items.length, "aliment ajouté", "aliments ajoutés")} · ${int(sum(res.items, i => i.kcal))} kcal`, () => {
    res.items.forEach(i => day().meals.push({ id: uid(), ...i, ecart: i.ecart || res.ecart || false, time, src: res.ai ? "claude" : "local" }));
    if (res.items.some(i => /creatine/.test(i.food || ""))) day().checks.creatine = true;
    if (res.advice) S.ui.advice = { k: today(), t: res.advice };
  });
  if (res.advice) setTimeout(() => sheet(`<h3>Noté</h3>${note("ai", esc(res.advice))}<div style="height:12px"></div><button class="cta sm" data-act="closeSheet">OK</button>`), 250);
  else if (res.unknown?.length) setTimeout(() => toast("Pas reconnu : " + res.unknown.join(", ")), 2700);
  else if (why) setTimeout(() => toast(why), 2700);
}
function coachSheet() {
  sheet(`<h3>Demander au coach</h3><p class="sm mut" style="margin:-6px 2px 12px">Claude connaît ton plan et ta journée. Réponse avec ton abonnement.</p>
  <div class="quick" style="margin:0 0 12px;padding:0;flex-wrap:wrap">${["Que manger ce soir ?", "Je suis fatigué, j'adapte quoi ?", "Bilan de ma semaine", "J'ai faim, quoi prendre ?"].map(q => `<button class="pill" data-act="ask" data-q="${q}">${q}</button>`).join("")}</div>
  <div class="say"><textarea id="askText" rows="1" placeholder="Ta question" aria-label="Question"></textarea><button class="send" data-act="ask" aria-label="Envoyer">${I.send}</button></div>
  <div id="askOut" style="margin-top:12px"></div>`);
}
async function ask(q) {
  const out = document.getElementById("askOut"); if (!q || !out || !Host.sample) return;
  out.innerHTML = note("ai", '<span class="spin"></span> Le coach réfléchit…');
  const k = today(), A = analysis();
  const recent = Object.keys(S.days).sort().slice(-7).map(x => { const d = S.days[x], m = macros(d.meals); return `${x} : ${int(m.kcal)} kcal, ${int(m.protein)} g P${d.workout ? ", séance " + d.workout.name : ""}`; }).join(" | ");
  try {
    const r = await Host.sample(`Tu es le coach sport et nutrition de l'utilisateur. Français, tutoiement, direct, concret, 120 mots maximum, pas de titre. Tu t'appuies sur son plan ci-dessous et tu ne contredis pas ses règles. Pas de conseil médical : en cas de symptôme, renvoie vers un médecin.
${planContext(k)}
Poids moyen 7 j : ${A.a0 != null ? fmt(A.a0) + " kg" : "inconnu"}${A.loss1 != null ? `, variation ${fmt(-A.loss1, 2)} kg/sem` : ""}.
7 derniers jours : ${recent}
Question : """${q.slice(0, 500)}"""`);
    out.innerHTML = note("ai", `<div style="white-space:pre-wrap">${esc(r.text)}</div>`);
  } catch (e) { out.innerHTML = note("warn", e?.code === "rate_limited" ? "Trop de questions d'un coup : réessaie dans une minute." : "Le coach n'a pas pu répondre."); }
}

/* ================= Actions ================= */
const A = {
  go: d => go(d.t),
  settings: () => settingsSheet(),
  closeSheet: () => closeSheet(),
  start: d => { if (S.active) { go("gym"); return; } startWorkout(d.id); },
  openDay: d => { openDay = openDay === d.id || (openDay == null && d.id === sessionFor(today()).pd?.id) ? "" : d.id; render(); },
  openEx: d => { S.active.cur = +d.i; save(); render(); },
  warm: () => { S.active.warm = !S.active.warm; save(); render(); },
  fin: d => { S.active.fin[d.id] = !S.active.fin[d.id]; save(); render(); },
  set: d => toggleSet(+d.i, +d.s),
  pad: d => { const e = S.active.exs[+d.i], s = e.sets[+d.s]; openPad({ f: d.f, i: +d.i, s: +d.s, v: d.f === "kg" ? s.kg : s.reps, unit: e.t.unit, step: d.f === "kg" ? (e.t.inc || 2.5) : e.t.unit === "sec" ? 5 : 1, title: `${d.f === "kg" ? "Charge" : e.t.unit === "sec" ? "Durée" : "Répétitions"} · série ${+d.s + 1}` }); },
  padKey: d => { const p = pad0; if (!p) return; if (d.k === "del") p.v = p.fresh ? "" : p.v.slice(0, -1); else if (d.k === ",") { if (p.fresh || !p.v) p.v = "0,"; else if (!p.v.includes(",")) p.v += ","; } else p.v = (p.fresh || p.v === "0" ? "" : p.v) + d.k; p.v = p.v.slice(0, 6); p.fresh = false; padShow(); },
  padStep: d => { const p = pad0; if (!p) return; p.v = String(round2(Math.max(0, padNum() + +d.d * (p.step || 1)))).replace(".", ","); p.fresh = false; padShow(); },
  padQuick: d => { const p = pad0; if (!p) return; const q = parseFloat(d.q); p.v = String(round2(p.f === "kg" ? Math.max(0, padNum() + q) : q)).replace(".", ","); p.fresh = false; padShow(); },
  padOk: () => { const p = pad0; if (!p) return; const v = padNum();
    if (p.f === "kg" || p.f === "reps") { const e = S.active.exs[p.i], s = e.sets[p.s]; s[p.f] = p.f === "reps" ? Math.round(v) : v;
      if (p.f === "kg") e.sets.forEach((x, j) => { if (j > p.s && !x.done && x.min === s.min) x.kg = v; });
      if (s.done) { const x = day(S.active.k).sets.find(y => y.id === s.id); if (x) { x.reps = s.reps; x.kg = s.kg; } }
      closeSheet(); save(); render(); return; }
    if (p.f === "weight") { if (!(v > 25 && v < 300)) { toast("Poids invalide"); return; } closeSheet(); act(`Pesée : ${fmt(v)} kg`, () => { const k = today(); S.weights = S.weights.filter(w => w.d !== k); S.weights.push({ d: k, kg: v }); }); return; }
    if (p.f === "waist") { if (!(v > 40 && v < 200)) { toast("Mesure invalide"); return; } closeSheet(); act(`Tour de taille : ${fmt(v)} cm`, () => { const k = today(); S.waist = S.waist.filter(w => w.d !== k); S.waist.push({ d: k, cm: v }); }); } },
  addSet: d => { const e = S.active.exs[+d.i], l = e.sets[e.sets.length - 1]; act(null, () => e.sets.push({ id: uid(), min: l?.min ?? 8, max: l?.max ?? 12, reps: l?.reps ?? 10, kg: l?.kg ?? 0, done: false })); },
  delSet: d => { const e = S.active.exs[+d.i], i = e.sets.map(s => s.done).lastIndexOf(false); if (i >= 0) act(null, () => e.sets.splice(i, 1)); },
  swapEx: d => { const e = S.active.exs[+d.i]; if (e.sets.some(s => s.done)) { toast("Séries déjà validées : garde cet exercice."); return; } act(e.useAlt ? "Retour à l'exercice prévu" : `Alternative : ${e.alt}`, () => { e.useAlt = !e.useAlt; const prev = lastSession(exName(e)); e.sets.forEach((s, i) => { const p = prev?.sets[i]; s.kg = p?.kg ?? 0; s.reps = p?.reps ?? s.max; }); }); },
  addRest: d => { if (S.rest) { S.rest.until += +d.n * 1000; S.rest.total = Math.max(15, S.rest.total + +d.n); S.rest.beeped = false; save(); tick(true); } },
  skipRest: () => { S.rest = null; save(); tick(true); },
  finish: () => { const n = sum(S.active.exs, e => e.sets.filter(s => s.done).length); if (!n) { sheet(`<h3>Aucune série validée</h3><p class="mut" style="margin-bottom:14px">Abandonner la séance ?</p><button class="cta sm" data-act="cancelWorkout">Abandonner</button><div style="height:8px"></div><button class="cta soft sm" data-act="closeSheet">Continuer</button>`); return; } finishWorkout(); },
  cancelWorkout: () => { closeSheet(); act("Séance abandonnée", () => { const a = S.active; if (a) { const d = day(a.k); d.sets = d.sets.filter(s => s.wid !== a.id); } S.active = null; S.rest = null; }); },
  lastSummary: () => showSummary(S.lastSummary, false),
  addEx: () => sheet(`<h3>Ajouter un exercice</h3><div class="list"><div class="field"><span>Nom</span><input id="nxName" class="wide" placeholder="Ex. Curl marteau"></div>${field("nxSets", "Séries", 3, "numeric")}${field("nxMin", "Reps min", 8, "numeric")}${field("nxMax", "Reps max", 12, "numeric")}${field("nxKg", "Charge (kg)", "", "decimal", "0")}</div><button class="cta sm" data-act="saveEx">Ajouter</button>`),
  saveEx: () => { const name = val("nxName").trim(); if (!name) return; const n = Math.max(1, Math.min(10, num("nxSets") || 3)), mn = num("nxMin") || 8, mx = Math.max(mn, num("nxMax") || 12), kg = num("nxKg") || 0; closeSheet();
    act("Exercice ajouté", () => { S.active.exs.push({ name, alt: "", useAlt: false, t: { rest: 90, inc: 2.5, unit: "", rir: "", cue: "", perHand: false, muscle: "" }, sets: Array.from({ length: n }, () => ({ id: uid(), min: mn, max: mx, reps: mx, kg, done: false })) }); S.active.cur = S.active.exs.length - 1; }); },
  habit: d => { const h = PLAN.habits.find(x => x.id === d.id); if (!h) return; if (h.auto === "weight") return A.weight(); if (h.auto === "waist") return A.waist();
    act(null, () => { const c = day().checks; c[h.id] = !c[h.id]; }); if (day().checks[h.id]) toast(`${h.label} ✓`, true); },
  weight: () => { const l = S.weights.slice().sort((a, b) => a.d < b.d ? -1 : 1).pop(); openPad({ f: "weight", v: l ? l.kg : "", step: .1, title: "Pesée du matin", ok: "Enregistrer" }); },
  waist: () => { const l = S.waist.slice().sort((a, b) => a.d < b.d ? -1 : 1).pop(); openPad({ f: "waist", v: l ? l.cm : "", step: .5, title: "Tour de taille", ok: "Enregistrer" }); },
  kcalMode: d => { S.ui.kcal = d.m; save(); render(); },
  mealSubmit: () => submitMeal(),
  quick: d => submitMeal(d.q, true),
  eatPlan: d => { const x = dayPlan(today()).meals.find(y => y.id === d.id); if (!x) return; act(`${x.slot} noté ✓`, () => day().meals.push({ id: uid(), name: `${x.slot} (plan)`, kcal: x.kcal, prot: x.p, carbs: x.c, fat: x.f, time: hm(x.time) <= nowMin() ? x.time : nowHM(), planId: x.id })); },
  swapMeal: d => { const x = dayPlan(today()).meals.find(y => y.id === d.id), sw = PLAN.nutrition.swaps.filter(s => s.meals.includes(d.id));
    sheet(`<h3>Remplacer · ${esc(x.slot)}</h3><p class="sm mut" style="margin:-6px 2px 12px">Les équivalences de ton plan : mêmes calories, mêmes protéines.</p>${sw.map((s, si) => `<div class="card tight"><div class="lbl">${esc(s.from)}</div>${s.to.map((t, ti) => `<button class="check" data-act="doSwap" data-id="${d.id}" data-s="${si}" data-t="${ti}"><span class="box">${I.check}</span><span class="grow b">${esc(t)}</span></button>`).join("")}</div>`).join("")}`); },
  doSwap: d => { const x = dayPlan(today()).meals.find(y => y.id === d.id), s = PLAN.nutrition.swaps.filter(q => q.meals.includes(d.id))[+d.s], to = s.to[+d.t], mac = s.macros || { kcal: x.kcal, p: x.p, c: x.c, f: x.f };
    closeSheet(); act(`${x.slot} noté ✓`, () => day().meals.push({ id: uid(), name: `${x.slot} : ${to}`, swap: s.macros ? to : x.items.replace(new RegExp(escRe(s.from), "i"), to), kcal: mac.kcal, prot: mac.p, carbs: mac.c, fat: mac.f, time: hm(x.time) <= nowMin() ? x.time : nowHM(), planId: x.id })); },
  cheat: d => { const c = PLAN.nutrition.cheat, n = weekCheats(today());
    sheet(`<h3>${esc(c.label)} à la place du dîner</h3>${note(n >= c.perWeek ? "warn" : "info", n >= c.perWeek ? `Déjà ${n} cette semaine : c'est la limite (${c.perWeek}).` : `${n}/${c.perWeek} cette semaine. À la place du dîner, jamais en plus, et sans sauter le repas d'avant.`)}<div style="height:12px"></div><button class="cta acc sm" data-act="doCheat" data-id="${d.id}">Noter (~${int(c.kcal)} kcal)</button>`); },
  doCheat: d => { const c = PLAN.nutrition.cheat; closeSheet(); act(`${c.label} noté`, () => day().meals.push({ id: uid(), name: c.label, kcal: c.kcal, prot: c.p, carbs: c.c, fat: c.f, time: nowHM(), planId: d.id, kind: "cheat", ecart: true })); },
  editMeal: d => { const m = day().meals.find(x => x.id === d.id); if (m) mealSheet(m, false); },
  manualMeal: () => mealSheet({}, true),
  saveMeal: d => { const m = { name: val("eName").trim() || "Repas", kcal: num("eKcal") || 0, prot: num("eProt") || 0, carbs: num("eCarbs") || 0, fat: num("eFat") || 0, time: val("eTime") || nowHM(), ecart: !!document.getElementById("eEcart")?.checked };
    closeSheet(); act(d.id ? "Modifié" : "Ajouté", () => { const x = day().meals.find(y => y.id === d.id); if (x) Object.assign(x, m); else day().meals.push({ id: uid(), ...m, food: norm(m.name) }); }); },
  delMeal: d => { closeSheet(); act("Supprimé", () => { const x = day(); x.meals = x.meals.filter(m => m.id !== d.id); }); },
  applyAdj: () => { const A0 = analysis(), r = A0.rule; if (!r?.kcal) return; act("Plan ajusté", () => S.adjust.push({ id: uid(), phase: A0.ph.id, meal: r.meal || (/collation/i.test(r.do) ? "m3" : "m4"), kcal: r.kcal, c: r.c || 0, text: r.do, d: today() })); },
  rmAdj: d => act("Ajustement retiré", () => { S.adjust = S.adjust.filter(x => x.id !== d.id); }),
  unlock: async () => { const code = val("codeIn"); if (!code.trim() || busy) return; busy = true; render(); restore("codeIn", code);
    try { const p = await decryptPlan(code); S.plan = p; PLAN = p; planSrc = "local"; locked = false; busy = false; S.ui.demo = false; save(); lastTab = null; go("today"); toast(`Programme déverrouillé. Salut ${p.owner || ""} 👋`); }
    catch (e) { busy = false; render(); restore("codeIn", code); toast("Code incorrect. Vérifie les 5 mots."); } },
  demo: () => { locked = false; S.ui.demo = true; save(); go("today"); },
  relock: () => { closeSheet(); locked = true; render(); },
  export: async () => { const blob = new Blob([JSON.stringify(S)], { type: "application/json" }), file = new File([blob], "coach-" + today() + ".json", { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Sauvegarde Coach" }); return; } catch (e) { if (e.name === "AbortError") return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); },
  import: () => document.getElementById("imp")?.click(),
  askCoach: () => coachSheet(),
  ask: d => { const q = d.q || val("askText").trim(); if (q) ask(q); },
  aiWorkout: async () => { const out = document.getElementById("aiOut"), s = S.lastSummary; if (!out || !s || !Host.sample) return; out.innerHTML = note("ai", '<span class="spin"></span> Analyse…');
    try { const hist = s.recs.map(x => `${x.name} : ${history(x.name).slice(-4).map(z => z.k.slice(5) + " " + z.sets.map(y => y.reps + "×" + y.kg).join(", ")).join(" | ")}`).join("\n");
      const r = await Host.sample(`Tu es un coach de musculation. Français, tutoiement, direct. Règles du programme : ${PLAN.program.rules.map(x => x.t + " : " + x.d).join(" ")}\nAnalyse la séance et donne 3 conseils courts pour la prochaine (charges, répétitions, technique, récupération). Pas de titre, 90 mots maximum.\nSéance ${s.name}, ${Math.round(s.dur / 60000)} min, ${s.sets} séries, ${int(s.volume)} kg.\nHistorique (date reps×kg) :\n${hist}`);
      out.innerHTML = note("ai", `<div style="white-space:pre-wrap">${esc(r.text)}</div>`); } catch (e) { out.innerHTML = note("warn", "Le coach n'a pas pu répondre."); } },
  dictate: () => { const dz = Host.dict; if (!dz) return;
    if (dictating) { Promise.resolve().then(() => dz.stop()).catch(() => {}); return; }
    try {
      dz.onFinal?.(e => { const el = document.getElementById("mealText"), t = typeof e === "string" ? e : e?.text || ""; if (el && t) el.value = (el.value ? el.value + " " : "") + t; });
      dz.onState?.(e => { const st = typeof e === "string" ? e : e?.state; dictating = st === "listening" || st === "recording" || st === "active"; document.querySelector('[data-act="dictate"]')?.classList.toggle("on", dictating); });
      Promise.resolve().then(() => dz.start()).catch(e => { if (e?.code === "not_granted") { Host.dict = null; render(); } });
    } catch (e) {} },
};
function restore(id, v) { const e = document.getElementById(id); if (e) e.value = v; }

/* ================= Rendu, navigation ================= */
function go(t) { tab = t; render(); window.scrollTo(0, 0); }
function render() {
  const app = document.getElementById("app");
  const keep = ["mealText", "codeIn"].map(id => [id, document.getElementById(id)?.value]);
  if (locked) { app.innerHTML = viewLock(); document.getElementById("tabs").innerHTML = ""; document.getElementById("restbox").innerHTML = ""; lastTab = "lock"; return; }
  app.innerHTML = { today: viewToday, gym: viewGym, food: viewFood, track: viewTrack }[tab]();
  for (const [id, v] of keep) if (v && !busy) restore(id, v);
  if (tab !== lastTab) { app.classList.remove("anim"); void app.offsetWidth; app.classList.add("anim"); clearTimeout(render.t); render.t = setTimeout(() => app.classList.remove("anim"), 1100); lastTab = tab; }
  document.getElementById("tabs").innerHTML = TABS.map(([k, l, icn]) => `<button class="${k === tab ? "on" : ""}" data-act="go" data-t="${k}" aria-label="${l}">${icn}${l}${k === "gym" && S.active ? '<i class="dot"></i>' : ""}</button>`).join("");
  document.getElementById("restbox").innerHTML = restHTML();
}
function tick(force) {
  const r = S.rest;
  if (r && !r.beeped && r.until <= Date.now()) { r.beeped = true; save(); beep(); force = true; }
  if (r && r.until + 10000 < Date.now()) { S.rest = null; save(); force = true; }
  if (force) document.getElementById("restbox").innerHTML = restHTML();
  else if (S.rest) { const t = document.getElementById("restT"); if (t) { const left = (S.rest.until - Date.now()) / 1000; t.textContent = mmss(left); const pr = document.querySelector(".restbar .pr"); if (pr) { const c = +pr.getAttribute("stroke-dasharray"); pr.setAttribute("stroke-dashoffset", c * Math.max(0, left / S.rest.total)); } } }
  if (S.active) for (const id of ["elapsed", "elapsed2"]) { const el = document.getElementById(id); if (el) el.textContent = mmss((Date.now() - S.active.start) / 1000); }
}
setInterval(tick, 250);

document.addEventListener("click", e => {
  unlockAudio();
  const el = e.target.closest("[data-act]"); if (!el) return;
  const f = A[el.dataset.act]; if (f) { e.preventDefault(); f(el.dataset, el); }
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset?.change === "statEx") { statEx = el.value; render(); }
  if (el.id === "imp" && el.files?.[0]) { const r = new FileReader(); r.onload = () => { try { const s = JSON.parse(r.result); if (!s.days) throw 0; closeSheet(); act("Données restaurées", () => { S = migrate(s); if (S.plan) { PLAN = S.plan; planSrc = "local"; } }); } catch (x) { toast("Fichier invalide."); } }; r.readAsText(el.files[0]); }
});
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  if (e.target.id === "mealText") { e.preventDefault(); submitMeal(); }
  if (e.target.id === "codeIn") { e.preventDefault(); A.unlock(); }
  if (e.target.id === "askText") { e.preventDefault(); A.ask({}); }
});
document.addEventListener("input", e => { if (e.target.tagName === "TEXTAREA") { e.target.style.height = "auto"; e.target.style.height = Math.min(120, e.target.scrollHeight) + "px"; } });
document.getElementById("toastUndo").onclick = () => { if (undoSnap) { S = JSON.parse(undoSnap); undoSnap = null; save(); render(); } document.getElementById("toast").classList.remove("show"); };
document.getElementById("sheetBg").onclick = closeSheet;
document.addEventListener("visibilitychange", () => { if (!document.hidden && !document.getElementById("sheet").classList.contains("show")) render(); });
try { window.claude?.hot?.snapshot?.(() => ({ tab })); } catch (e) {}

(async () => {
  await loadPlan();
  if (S.active) tab = "gym";
  render();
  claudeBoot();
  if ("serviceWorker" in navigator && !window.claude) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
