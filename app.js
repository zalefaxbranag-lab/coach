import { DEFAULT_PROGRAM, DEFAULT_PLAN, FOODS } from "./data.js";

// ================= Données =================
const KEY = "coach.v1";
const blankDay = () => ({ pushups: 0, water: 0, meals: [], sets: [], done: false });
function fresh() {
  return {
    goals: { pushups: 100, water: 8, weight: null },
    program: structuredClone(DEFAULT_PROGRAM), plan: structuredClone(DEFAULT_PLAN),
    exercises: [], days: {}, weights: [], next: {}, lastDayId: null, active: null, rest: null,
    ai: { key: "", model: "claude-opus-5-5" }, advice: {},
  };
}
function load() {
  const base = fresh();
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.days) {
      const m = { ...base, ...s, goals: { ...base.goals, ...s.goals }, ai: { ...base.ai, ...s.ai } };
      if (!s.plan) { m.plan.kcal = s.goals?.kcal ?? m.plan.kcal; m.plan.protein = s.goals?.protein ?? m.plan.protein; }
      return m;
    }
  } catch (e) {}
  return base;
}
let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

const pad = n => String(n).padStart(2, "0");
const keyOf = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const todayKey = () => keyOf(new Date());
const dateAgo = i => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); return d; };
const day = (k = todayKey()) => (S.days[k] ||= blankDay());
const peek = k => S.days[k] || blankDay();
const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => (Math.round((+n || 0) * 10) / 10).toLocaleString("fr-FR");
const int = n => Math.round(+n || 0).toLocaleString("fr-FR");
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const hmMin = hm => { const [h, m] = String(hm || "0:0").split(":"); return (+h || 0) * 60 + (+m || 0); };
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'`]/g, " ").replace(/œ/g, "oe").replace(/\s+/g, " ").trim();
const plural = (n, w, ws = w + "s") => n + " " + (n > 1 ? ws : w);
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + pad(s % 60); };
const active = k => { const d = peek(k); return d.done || d.sets.length > 0 || d.pushups >= S.goals.pushups; };
function streak() { let n = 0, i = active(todayKey()) ? 0 : 1; while (n < 3650 && active(keyOf(dateAgo(i)))) { n++; i++; } return n; }
const macros = meals => ({ kcal: sum(meals, m => m.kcal), protein: sum(meals, m => m.prot), carbs: sum(meals, m => m.carbs), fat: sum(meals, m => m.fat) });

// ================= Annuler / toast =================
let undoSnap = null, toastTimer;
function toast(msg, undo = true) {
  const t = document.getElementById("toast");
  document.getElementById("toastText").textContent = msg;
  document.getElementById("toastUndo").classList.toggle("hidden", !undo);
  t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
}
function act(msg, fn) { undoSnap = JSON.stringify(S); fn(); save(); render(); if (msg) toast(msg); }

// ================= Son =================
let audio;
function unlockAudio() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch (e) {} }
function beep() {
  if (!audio) return;
  [0, 0.25, 0.5].forEach((d, i) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = i === 2 ? 1175 : 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.0001, audio.currentTime + d); g.gain.exponentialRampToValueAtTime(0.3, audio.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + d + 0.18);
    o.start(audio.currentTime + d); o.stop(audio.currentTime + d + 0.2); });
  if (navigator.vibrate) navigator.vibrate([150, 80, 150]);
}

// ================= Icônes =================
const svg = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  today: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/>'),
  gym: svg('<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>'),
  food: svg('<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8a2 2 0 0 1-2 2M17 21V3c-2 1-3 4-3 7s1 4 3 4"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 2.5),
  minus: svg('<path d="M5 12h14"/>', 2.5),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>', 3),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  send: svg('<path d="M5 12h13M13 6l6 6-6 6"/>', 2.5),
  spark: svg('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>'),
  play: svg('<path d="M7 4l13 8-13 8z"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  trophy: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>'),
  fire: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#FF9500"><path d="M12 2s5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 1-3.5S9 11 11 11c0-4 1-9 1-9z"/></svg>',
};

// ================= Composants =================
function ring(pct, color, size = 64, w = 9, inner = "") {
  const r = (size - w) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, Math.max(0, pct)));
  return `<div class="ringwrap" style="width:${size}px;height:${size}px"><svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${w}"/><circle class="pr" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${w}" stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${pct > 0 ? off : c}"/></svg>${inner ? `<div class="ringin">${inner}</div>` : ""}</div>`;
}
const bar = (pct, color) => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, pct * 100))}%;background:${color}"></i></div>`;
function bars(vals, labels, color, goal) {
  const W = 320, H = 120, n = vals.length, max = Math.max(goal || 0, ...vals, 1), bw = W / n;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + 18}">`;
  if (goal) { const y = H - goal / max * H; s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--gray)" stroke-dasharray="3 4" opacity=".6"/>`; }
  vals.forEach((v, i) => { const h = Math.max(4, v / max * H), x = i * bw + bw * .2, w = bw * .6;
    s += `<rect x="${x}" y="${H - h}" width="${w}" height="${h}" rx="${Math.min(4, w / 2)}" fill="${v > 0 ? color : "var(--fill)"}"/>`;
    if (labels[i]) s += `<text x="${x + w / 2}" y="${H + 14}" text-anchor="middle">${labels[i]}</text>`; });
  return s + "</svg>";
}
function line(points, color, target, unit = "kg") {
  if (points.length < 2) return `<div class="empty">Il faut au moins 2 points pour tracer la courbe.</div>`;
  const W = 320, H = 130, vals = points.map(p => p.v).concat(target ? [target] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 2) { lo -= 1; hi += 1; }
  const X = i => 8 + i * (W - 16) / (points.length - 1), Y = v => 10 + (hi - v) / (hi - lo) * (H - 20);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + 16}">`;
  if (target) s += `<line x1="0" x2="${W}" y1="${Y(target)}" y2="${Y(target)}" stroke="var(--green)" stroke-dasharray="3 4" opacity=".8"/>`;
  const d = points.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.v).toFixed(1)).join(" "), L = points.length - 1;
  s += `<path d="${d} L${X(L)} ${H} L${X(0)} ${H}Z" fill="${color}" opacity=".12"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(L)}" cy="${Y(points[L].v)}" r="4.5" fill="${color}"/>`;
  const dd = p => p.d.slice(8, 10) + "/" + p.d.slice(5, 7);
  s += `<text x="0" y="${H + 14}">${dd(points[0])} · ${fmt(points[0].v)} ${unit}</text><text x="${W}" y="${H + 14}" text-anchor="end">${dd(points[L])} · ${fmt(points[L].v)} ${unit}</text>`;
  return s + "</svg>";
}

// ================= Séance : logique =================
const exInfo = name => { for (const d of S.program.days) { const e = d.exercises.find(x => x.name === name); if (e) return e; } return null; };
const isSec = t => t.unit === "sec";
function history(name) { // [{d, sets}] du plus ancien au plus récent, hors séance en cours
  return Object.keys(S.days).sort().map(k => ({ d: k, sets: S.days[k].sets.filter(s => s.ex === name && !(S.active && s.wid === S.active.id)) })).filter(x => x.sets.length);
}
function best(name) { let b = null; for (const { d, sets } of history(name)) for (const s of sets) if (!b || s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps)) b = { ...s, d }; return b; }
function lastSession(name) { const h = history(name); return h[h.length - 1] || null; }
function startWorkout(dayId) {
  const pd = S.program.days.find(d => d.id === dayId); if (!pd) return;
  unlockAudio();
  const exs = pd.exercises.map(e => {
    const nx = S.next[e.name], last = lastSession(e.name);
    const kg = nx?.kg ?? (last ? Math.max(...last.sets.map(s => s.kg)) : e.kg || 0);
    const reps = nx?.reps ?? e.repMax;
    return { name: e.name, t: { ...e }, sets: Array.from({ length: e.sets }, () => ({ id: uid(), reps, kg, done: false })) };
  });
  act("C'est parti 💪", () => { S.active = { id: uid(), dayId, name: pd.name, start: Date.now(), cur: 0, exs }; S.rest = null; tab = "gym"; });
}
function curIndex() { const a = S.active; const i = a.exs.findIndex(e => e.sets.some(s => !s.done)); return i < 0 ? a.cur : i; }
function toggleSet(ei, si) {
  const a = S.active, ex = a.exs[ei], st = ex.sets[si];
  unlockAudio();
  if (st.done) { act("Série annulée", () => { st.done = false; const d = day(); d.sets = d.sets.filter(x => x.id !== st.id); if (/^pompes?$/i.test(ex.name)) d.pushups = Math.max(0, d.pushups - st.reps); }); return; }
  const b = best(ex.name), pr = st.kg > 0 || isSec(ex.t) ? (!b || st.kg > b.kg || (st.kg === b.kg && st.reps > b.reps)) : false;
  undoSnap = JSON.stringify(S);
  st.done = true; st.t = Date.now();
  day().sets.push({ id: st.id, ex: ex.name, reps: st.reps, kg: st.kg, t: st.t, wid: a.id });
  if (/^pompes?$/i.test(ex.name)) day().pushups += st.reps;
  // Pré-remplir la série suivante avec ce qui vient d'être fait
  const nxt = ex.sets[si + 1]; if (nxt && !nxt.done) { nxt.kg = st.kg; }
  const allDone = ex.sets.every(s => s.done);
  if (allDone) { const ni = a.exs.findIndex(e => e.sets.some(s => !s.done)); if (ni >= 0) a.cur = ni; }
  const finished = a.exs.every(e => e.sets.every(s => s.done));
  S.rest = finished ? null : { until: Date.now() + (ex.t.rest || 90) * 1000, total: ex.t.rest || 90, beeped: false };
  save(); render();
  toast(pr && history(ex.name).length ? `🏆 Record sur ${ex.name} !` : finished ? "Dernière série ! Termine ta séance." : `Série validée · repos ${mmss(ex.t.rest || 90)}`);
}
function recommend(ex) {
  const done = ex.sets.filter(s => s.done); if (!done.length) return null;
  const t = ex.t, kg = Math.max(...done.map(s => s.kg)), top = done.filter(s => s.kg === kg);
  const allTop = done.length >= t.sets && top.length === done.length && done.every(s => s.reps >= t.repMax);
  const low = done.some(s => s.reps < t.repMin), u = isSec(t) ? "s" : "reps";
  if (allTop) {
    if (kg > 0 && t.inc) return { kg: kg + t.inc, reps: t.repMin, tip: `Tout au max à ${fmt(kg)} kg → passe à ${fmt(kg + t.inc)} kg (vise ${t.repMin} ${u}).` };
    return { kg, reps: t.repMax + (isSec(t) ? 10 : 2), tip: `Tout au max → vise ${t.repMax + (isSec(t) ? 10 : 2)} ${u}${kg === 0 && !isSec(t) ? " ou ajoute du lest" : ""}.` };
  }
  if (low) return { kg, reps: t.repMin, tip: `Sous ${t.repMin} ${u} → garde ${kg ? fmt(kg) + " kg" : "la même difficulté"} et vise ${t.repMin} ${u} partout.` };
  const mx = Math.min(t.repMax, Math.max(...done.map(s => s.reps)) + 1);
  return { kg, reps: mx, tip: `Garde ${kg ? fmt(kg) + " kg" : "la même difficulté"} et vise ${mx} ${u} sur chaque série.` };
}
function finishWorkout() {
  const a = S.active; if (!a) return;
  const sets = a.exs.flatMap(e => e.sets.filter(s => s.done).map(s => ({ ...s, ex: e.name })));
  const prs = a.exs.filter(e => { const b = best(e.name), d = e.sets.filter(s => s.done); return d.length && b && d.some(s => s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps)); }).map(e => e.name);
  const recs = a.exs.map(e => ({ name: e.name, r: recommend(e) })).filter(x => x.r);
  const sum0 = { name: a.name, dur: Date.now() - a.start, sets: sets.length, volume: sum(sets, s => s.reps * s.kg), prs, recs };
  act(null, () => {
    recs.forEach(x => { S.next[x.name] = x.r; });
    const d = day(); if (sets.length) d.done = true;
    d.workout = { dayId: a.dayId, name: a.name, start: a.start, end: Date.now(), volume: sum0.volume, sets: sum0.sets };
    S.lastDayId = a.dayId; S.active = null; S.rest = null; S.lastSummary = sum0;
  });
  showSummary(sum0);
}
function showSummary(s) {
  sheet(`<h3>Séance ${esc(s.name)} terminée 🎉</h3>
  <div class="tri" style="margin-bottom:12px"><div class="card"><div class="mid">${Math.round(s.dur / 60000)} min</div><div class="small">durée</div></div>
  <div class="card"><div class="mid">${s.sets}</div><div class="small">séries</div></div><div class="card"><div class="mid">${int(s.volume)}</div><div class="small">kg soulevés</div></div></div>
  ${s.prs.length ? `<div class="card coach">${I.trophy}<div><b>Records</b><div class="small">${s.prs.map(esc).join(", ")}</div></div></div>` : ""}
  <div class="list">${s.recs.map(x => `<div class="item"><div class="grow"><div class="t">${esc(x.name)}</div><div class="small">${esc(x.r.tip)}</div></div></div>`).join("") || `<div class="empty">Aucune série validée.</div>`}</div>
  ${S.ai.key ? `<button class="btn soft" data-act="aiWorkout">${I.spark} Analyse du coach IA</button><div id="aiOut"></div>` : ""}
  <button class="btn" style="margin-top:10px" data-act="closeSheet">Fermer</button>`);
}
function parseSetSpeech(text) {
  const t = norm(text).replace(/,/g, ".");
  let kg = null, reps = null;
  const k1 = t.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo)/) || t.match(/(?:a|@|avec|sous)\s+(\d+(?:\.\d+)?)/);
  if (k1) kg = parseFloat(k1[1]);
  const r1 = t.match(/(\d+)\s*(?:reps?|repetitions?|fois|x\b|sec|secondes?)/);
  if (r1) reps = +r1[1]; else { const nums = [...t.matchAll(/\d+(?:\.\d+)?/g)].map(m => parseFloat(m[0])).filter(n => n !== kg); if (nums.length) reps = Math.round(nums[0]); }
  let ex = null; const a = S.active;
  if (a) for (let i = 0; i < a.exs.length; i++) { const n = norm(a.exs[i].name); if (t.includes(n) || n.split(" ").filter(w => w.length > 4).some(w => t.includes(w))) { ex = i; break; } }
  return { kg, reps, ex };
}

// ================= Nutrition : logique =================
const FOOD_IDX = FOODS.flatMap(f => f.a.map(a => ({ a, f, re: new RegExp("(^|\\s)" + a.replace(/ /g, "s? ") + "s?(?=\\s|$)") }))).sort((x, y) => y.a.length - x.a.length);
const WORDN = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, demi: 0.5, demie: 0.5 };
const UNITW = { poignee: 30, bol: 250, assiette: 300, verre: 200, canette: 330, carre: 10, scoop: 30, dose: 30, cuillere: 15, cas: 15, cac: 5, pot: 125, tranche: 30, part: 120, portion: 0, barquette: 0, boite: 0 };
function parseTime(t) {
  const m = t.match(/(?:a|vers|ce)?\s*\b(\d{1,2})\s*h\s*(\d{2})?\b/); if (!m || +m[1] > 23) return { time: null, rest: t };
  return { time: pad(+m[1]) + ":" + pad(+(m[2] || 0)), rest: t.replace(m[0], " ") };
}
function parseLocal(text) {
  let t = norm(text); const tm = parseTime(t); t = tm.rest;
  const ecart = /\b(ecart|craque|triche|cheat)/.test(t);
  const chunks = t.split(/,|;|\+|\bet\b|\bavec\b|\bpuis\b/).map(s => s.trim()).filter(s => s.length > 1);
  const items = [], unknown = [];
  for (const ch of chunks) {
    const hit = FOOD_IDX.find(x => x.re.test(ch));
    if (!hit) { if (!/^(j ai|jai|mange|bu|pris|ce midi|ce soir|ce matin|un peu|du|de la|des|le|la|les)$/.test(ch.replace(/\d+/g, "").trim())) unknown.push(ch); continue; }
    const f = hit.f; let g = null;
    const mq = ch.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|gr|grammes?|ml|cl|l)\b/);
    if (mq) { const n = parseFloat(mq[1].replace(",", ".")), u = mq[2]; g = u === "kg" || u === "l" ? n * 1000 : u === "cl" ? n * 10 : n; }
    else {
      const mn = ch.match(/(\d+(?:[.,]\d+)?)/), mw = ch.match(/\b(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|demie?)\b/);
      const n = mn ? parseFloat(mn[1].replace(",", ".")) : mw ? WORDN[mw[1]] : null;
      const uw = Object.keys(UNITW).find(w => new RegExp("\\b" + w + "s?\\b").test(ch));
      const unitG = uw ? (UNITW[uw] || f.u || f.d || 100) : (f.u || f.d || 100);
      const perUnit = uw === "cuillere" || uw === "cas" ? (f.u && f.u <= 20 ? f.u : 15) : unitG;
      g = (n ?? (f.u ? 1 : null)) != null ? (n ?? 1) * perUnit : (f.d || f.u || 100);
      if (n == null && !uw && f.d) g = f.d;
    }
    g = Math.round(g);
    items.push({ name: `${f.n} · ${g} ${/lait|jus|soda|biere|vin/i.test(norm(f.n)) ? "ml" : "g"}`, kcal: Math.round(f.k * g / 100), prot: Math.round(f.p * g / 10) / 10, carbs: Math.round(f.c * g / 10) / 10, fat: Math.round(f.f * g / 10) / 10 });
  }
  return { items, unknown, time: tm.time, ecart };
}
const planEaten = id => day().meals.some(m => m.planId === id);
function coachTips() {
  const P = S.plan, m = macros(day().meals), now = hmMin(nowHM()), tips = [], d = day();
  const left = { kcal: P.kcal - m.kcal, protein: P.protein - m.protein };
  const upcoming = P.meals.filter(x => !planEaten(x.id)).sort((a, b) => hmMin(a.time) - hmMin(b.time));
  const late = upcoming.filter(x => hmMin(x.time) + 60 < now), next = upcoming.find(x => hmMin(x.time) + 60 >= now);
  if (d.meals.some(x => x.ecart)) tips.push({ k: "warn", t: "Écart noté. Pas de panique : reprends le plan dès le prochain repas et bois 2 verres d'eau." });
  if (left.kcal < -150) tips.push({ k: "warn", t: `Tu dépasses de ${int(-left.kcal)} kcal. Pour la suite : protéine maigre + légumes, pas de féculents ni de sucre.` });
  else if (next) tips.push({ k: "next", t: `Prochain repas · ${next.time} · ${next.slot} : ${next.items}` });
  if (late.length && left.kcal > 300) tips.push({ k: "info", t: `${late.map(x => x.slot).join(", ")} pas encore noté${late.length > 1 ? "s" : ""}. Si tu l'as mangé, touche « Mangé ».` });
  if (left.protein > 25 && left.kcal > -150) {
    const g = Math.round(left.protein / 0.31 / 10) * 10;
    tips.push({ k: "info", t: `Il te manque ${int(left.protein)} g de protéines${now > 17 * 60 ? ` : vise environ ${g} g de poulet ou équivalent ce soir` : ""}.` });
  }
  if (now > 21 * 60 && left.kcal > 500) tips.push({ k: "info", t: `Il te reste ${int(left.kcal)} kcal : ajoute une collation protéinée (fromage blanc, skyr, whey).` });
  if (!tips.length) tips.push({ k: "ok", t: left.kcal <= 150 && left.kcal >= -150 ? "Journée pile dans le plan. Parfait." : "Tout est dans le plan. Continue comme ça." });
  return tips.slice(0, 3);
}

// ================= IA (Claude) =================
let SDK = null;
async function client() {
  if (!S.ai.key) throw new Error("NOKEY");
  if (!SDK) SDK = (await import("./vendor/anthropic.js")).default;
  return new SDK({ apiKey: S.ai.key, dangerouslyAllowBrowser: true });
}
function aiError(e) {
  if (e?.message === "NOKEY") return "Ajoute ta clé API dans Réglages pour activer le coach IA.";
  if (SDK && e instanceof SDK.AuthenticationError) return "Clé API refusée. Vérifie-la dans Réglages.";
  if (SDK && e instanceof SDK.RateLimitError) return "Trop de requêtes. Réessaie dans une minute.";
  if (SDK && e instanceof SDK.APIConnectionError) return "Pas de connexion. J'ai utilisé l'analyse hors ligne.";
  if (SDK && e instanceof SDK.APIError) return "Erreur du service IA (" + e.status + ").";
  return "L'IA n'a pas pu répondre.";
}
async function askClaude({ system, content, schema, effort = "low", maxTokens = 4000 }) {
  const c = await client();
  const isHaiku = S.ai.model.startsWith("claude-haiku");
  const req = { model: S.ai.model, max_tokens: maxTokens, system, messages: [{ role: "user", content }],
    output_config: { effort, ...(schema ? { format: { type: "json_schema", schema } } : {}) } };
  const r = isHaiku ? await c.messages.create(req) : await c.beta.messages.create({ ...req, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  if (r.stop_reason === "refusal") throw new Error("REFUSAL");
  const text = r.content.filter(b => b.type === "text").map(b => b.text).join("");
  return schema ? JSON.parse(text) : text;
}
const obj = (props, req = Object.keys(props)) => ({ type: "object", properties: props, required: req, additionalProperties: false });
const MEAL_SCHEMA = obj({
  items: { type: "array", items: obj({ name: { type: "string" }, kcal: { type: "number" }, protein: { type: "number" }, carbs: { type: "number" }, fat: { type: "number" }, ecart: { type: "boolean" } }) },
  time: { type: "string" }, advice: { type: "string" },
});
function nutritionContext() {
  const P = S.plan, m = macros(day().meals);
  return `Plan nutritionnel de l'utilisateur (« ${P.name} ») : ${P.kcal} kcal, ${P.protein} g protéines, ${P.carbs} g glucides, ${P.fat} g lipides par jour.
Repas prévus :\n${P.meals.map(x => `- ${x.time} ${x.slot} : ${x.items} (${x.kcal} kcal, ${x.protein} g P)${planEaten(x.id) ? " [déjà mangé]" : ""}`).join("\n")}
Règles du plan :\n${(P.rules || []).map(r => "- " + r).join("\n") || "- aucune"}
Déjà mangé aujourd'hui (${nowHM()} maintenant) :\n${day().meals.map(x => `- ${x.time} ${x.name} : ${int(x.kcal)} kcal, ${fmt(x.prot)} g P${x.ecart ? " (écart)" : ""}`).join("\n") || "- rien"}
Total actuel : ${int(m.kcal)} kcal, ${int(m.protein)} g P, ${int(m.carbs)} g G, ${int(m.fat)} g L.`;
}
async function aiMeal(text) {
  return askClaude({
    system: `Tu es le coach nutrition personnel de l'utilisateur. Tu réponds en français, tutoiement, ton direct et bienveillant.
1) Transforme ce que l'utilisateur dit avoir mangé en aliments avec des quantités réalistes et des valeurs nutritionnelles estimées (kcal, protéines, glucides, lipides en grammes). Un élément par aliment. Si une quantité manque, prends une portion standard et indique-la dans le nom (ex. « Riz cuit · 200 g »).
2) ecart = true si l'aliment sort du plan (sucré, alcool, fast-food, hors plan).
3) time = l'heure dite au format HH:MM, sinon "".
4) advice : 1 à 3 phrases courtes et concrètes sur ce qu'il doit encore manger aujourd'hui pour coller au plan, ou ce qu'il doit éviter vu ce qu'il a mangé. Pas de conseil médical.
${nutritionContext()}`,
    content: text, schema: MEAL_SCHEMA,
  });
}
const PROGRAM_SCHEMA = obj({
  program: obj({ name: { type: "string" }, days: { type: "array", items: obj({ name: { type: "string" }, focus: { type: "string" }, exercises: { type: "array", items: obj({ name: { type: "string" }, sets: { type: "integer" }, repMin: { type: "integer" }, repMax: { type: "integer" }, rest: { type: "integer" }, kg: { type: "number" }, unit: { type: "string", enum: ["reps", "sec"] } }) } }) } }),
  plan: obj({ name: { type: "string" }, kcal: { type: "number" }, protein: { type: "number" }, carbs: { type: "number" }, fat: { type: "number" }, meals: { type: "array", items: obj({ slot: { type: "string" }, time: { type: "string" }, items: { type: "string" }, kcal: { type: "number" }, protein: { type: "number" }, carbs: { type: "number" }, fat: { type: "number" } }) }, rules: { type: "array", items: { type: "string" } } }),
  hasProgram: { type: "boolean" }, hasPlan: { type: "boolean" },
});
async function aiImportPdf(file) {
  const b64 = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = ko; r.readAsDataURL(file); });
  return askClaude({
    system: `Tu extrais d'un document un programme de musculation et/ou un plan nutritionnel, en français. Programme : une entrée par séance, chaque exercice avec séries, fourchette de répétitions (repMin, repMax ; mêmes valeurs si fixe), repos en secondes (90 si non précisé), charge de départ en kg (0 si non précisée ou poids du corps), unit "sec" pour un exercice en durée. Plan : objectifs journaliers et repas avec heure (HH:MM, estime-la si absente), aliments et quantités, macros estimées si absentes. rules : les consignes importantes du plan, courtes. hasProgram / hasPlan indiquent ce que le document contient. Mets des valeurs vides ou 0 pour ce qui n'existe pas.`,
    content: [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } }, { type: "text", text: "Extrais le programme et le plan de ce document." }],
    schema: PROGRAM_SCHEMA, effort: "medium", maxTokens: 16000,
  });
}
function applyImport(x) {
  if (x.program && (x.hasProgram ?? x.program.days?.length)) S.program = { name: x.program.name || "Mon programme", days: x.program.days.map((d, i) => ({ id: d.id || "j" + (i + 1), name: d.name, focus: d.focus || "", exercises: d.exercises.map(e => ({ name: e.name, sets: e.sets || 3, repMin: e.repMin || e.repMax || 8, repMax: e.repMax || e.repMin || 10, rest: e.rest || 90, kg: e.kg || 0, inc: e.inc ?? (/squat|souleve|presse|terre|leg/i.test(e.name) ? 5 : 2.5), unit: e.unit === "sec" ? "sec" : undefined })) })) };
  if (x.plan && (x.hasPlan ?? x.plan.meals?.length)) S.plan = { name: x.plan.name || "Mon plan", kcal: x.plan.kcal, protein: x.plan.protein, carbs: x.plan.carbs, fat: x.plan.fat, meals: x.plan.meals.map((m, i) => ({ id: m.id || "m" + (i + 1), ...m })), rules: x.plan.rules || [] };
  if (x.goals) S.goals = { ...S.goals, ...x.goals };
  S.next = {}; S.active = null;
}

// ================= Écrans =================
let tab = "today", range = 7, statEx = null, busy = false;
const TABS = [["today", "Aujourd'hui", I.today], ["gym", "Séance", I.gym], ["food", "Nutrition", I.food], ["stats", "Progrès", I.chart]];
function header(title) {
  const d = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }), st = streak();
  return `<div class="top"><div><div class="date">${d}</div><h1>${title}</h1></div><div class="row" style="gap:8px">${st ? `<div class="streak">${I.fire}${st} j</div>` : ""}<button class="icon card-bg" data-act="settings" aria-label="Réglages">${I.gear}</button></div></div>`;
}
const nextDay = () => { const ds = S.program.days; if (!ds.length) return null; const i = ds.findIndex(d => d.id === S.lastDayId); return ds[(i + 1) % ds.length]; };
function mealInput(compact) {
  return `<div class="say ${compact ? "" : "big"}"><textarea id="mealText" rows="1" placeholder="Qu'as-tu mangé ?" enterkeyhint="send"></textarea>
  <button class="sendbtn" data-act="mealSubmit" aria-label="Ajouter">${busy ? '<span class="spin"></span>' : I.send}</button></div>
  ${compact ? "" : `<div class="hint">${I.mic} Touche le micro du clavier pour dicter. ${S.ai.key ? "Coach IA actif." : "Analyse hors ligne · active le coach IA dans Réglages pour tout comprendre."}</div>`}`;
}

function viewToday() {
  const d = day(), P = S.plan, m = macros(d.meals), nd = nextDay(), w = d.workout;
  const tips = coachTips();
  return header("Aujourd'hui") + `
  ${S.active ? `<button class="card hero live" data-act="go" data-t="gym"><div class="row"><div class="pulse"></div><div class="grow"><div class="label">Séance en cours</div><div class="mid">${esc(S.active.name)}</div></div><span class="pill">Reprendre</span></div></button>`
    : w ? `<div class="card hero"><div class="row"><div class="badge ok">${I.check}</div><div class="grow"><div class="label">Séance faite</div><div class="mid">${esc(w.name)}</div><div class="small">${w.sets} séries · ${int(w.volume)} kg · ${Math.round((w.end - w.start) / 60000)} min</div></div></div></div>`
    : nd ? `<div class="card hero"><div class="label">Séance du jour</div><div class="row" style="margin-top:4px"><div class="grow"><div class="big" style="font-size:28px">${esc(nd.name)}</div><div class="small">${esc(nd.focus)} · ${plural(nd.exercises.length, "exercice")}</div></div>
      <button class="chip main" style="flex:none;padding:0 18px" data-act="start" data-id="${nd.id}">${I.play} Go</button></div></div>` : ""}
  <div class="card"><div class="row">${ring(m.kcal / P.kcal, m.kcal > P.kcal * 1.07 ? "var(--red)" : "var(--orange)", 84, 11, `<b>${int(Math.max(0, P.kcal - m.kcal))}</b><span>reste</span>`)}
    <div class="grow">${macroBar("Protéines", m.protein, P.protein, "var(--purple)")}${macroBar("Glucides", m.carbs, P.carbs, "var(--blue)")}${macroBar("Lipides", m.fat, P.fat, "var(--yellow)")}</div></div>
    <div class="coachline ${tips[0].k}">${esc(tips[0].t)}</div>
    ${mealInput(true)}</div>
  <div class="row" style="gap:10px;margin-bottom:12px">
    <div class="card grow" style="margin:0"><div class="row"><div class="grow"><div class="label">Eau</div><div class="mid">${d.water}<span class="label"> / ${S.goals.water}</span></div></div><button class="icon" data-act="water" data-n="-1" aria-label="Retirer un verre">${I.minus}</button><button class="icon blue" data-act="water" data-n="1" aria-label="Ajouter un verre">${I.plus}</button></div></div>
  </div>
  <div class="card"><div class="row"><div class="grow"><div class="label">Défi pompes</div><div class="mid">${d.pushups}<span class="label"> / ${S.goals.pushups}</span></div></div>${ring(d.pushups / S.goals.pushups, "var(--red)", 44, 7)}</div>
    <div class="chips" style="margin-top:12px">${[5, 10, 25].map(n => `<button class="chip ${n === 10 ? "main" : ""}" data-act="push" data-n="${n}">+${n}</button>`).join("")}</div></div>
  <button class="btn soft" data-act="weight">+ Pesée</button>`;
}
const macroBar = (l, v, g, c) => `<div class="mb"><div class="row" style="gap:6px"><span class="grow small">${l}</span><span class="small"><b class="ink">${int(v)}</b> / ${int(g)} g</span></div>${bar(v / (g || 1), c)}</div>`;

function viewGym() {
  if (S.active) return viewLive();
  const nd = nextDay(), last = S.lastSummary;
  return header("Séance") + `
  <div class="small" style="margin:-4px 4px 12px">${esc(S.program.name)}</div>
  ${S.program.days.map(d => `<div class="card dayc ${nd && d.id === nd.id ? "sel" : ""}"><div class="row"><div class="grow"><div class="row" style="gap:8px"><span class="mid">${esc(d.name)}</span>${nd && d.id === nd.id ? '<span class="pill">À faire</span>' : ""}</div><div class="small">${esc(d.focus)}</div></div>
    <button class="chip ${nd && d.id === nd.id ? "main" : ""}" style="flex:none;padding:0 16px" data-act="start" data-id="${d.id}">${I.play} Démarrer</button></div>
    <div class="exl">${d.exercises.map(e => { const nx = S.next[e.name]; return `<div class="row exrow"><span class="grow">${esc(e.name)}</span><span class="small">${e.sets} × ${e.repMin === e.repMax ? e.repMin : e.repMin + "–" + e.repMax}${isSec(e) ? " s" : ""}${(nx?.kg ?? e.kg) ? " · " + fmt(nx?.kg ?? e.kg) + " kg" : ""}</span></div>`; }).join("")}</div></div>`).join("")}
  ${last ? `<button class="btn soft" data-act="lastSummary">Revoir la dernière séance</button>` : ""}`;
}
function viewLive() {
  const a = S.active, ci = curIndex(), doneSets = sum(a.exs, e => e.sets.filter(s => s.done).length), totSets = sum(a.exs, e => e.sets.length);
  const vol = sum(a.exs, e => sum(e.sets.filter(s => s.done), s => s.reps * s.kg));
  return `<div class="livehead"><div class="row"><div class="grow"><div class="label">${esc(a.name)} · <span id="elapsed">${mmss((Date.now() - a.start) / 1000)}</span></div><div class="mid">${doneSets}/${totSets} séries · ${int(vol)} kg</div></div>
    <button class="chip main" style="flex:none;padding:0 16px" data-act="finish">Terminer</button></div>${bar(doneSets / totSets, "var(--green)")}</div>
  <div id="restbox">${restHTML()}</div>
  <div class="say"><input id="setText" placeholder="Dicte : « 10 reps à 62,5 kg »" enterkeyhint="done"><button class="sendbtn" data-act="setSubmit" aria-label="Valider">${I.send}</button></div>
  ${a.exs.map((e, ei) => exCard(e, ei, ei === ci)).join("")}
  <button class="btn soft" data-act="addEx">+ Ajouter un exercice</button>
  <button class="btn ghost" data-act="cancelWorkout">Abandonner la séance</button>`;
}
function exCard(e, ei, open) {
  const t = e.t, nd = e.sets.filter(s => s.done).length, nx = S.next[e.name], last = lastSession(e.name), b = best(e.name), u = isSec(t) ? "s" : "reps";
  const target = `${t.sets} × ${t.repMin === t.repMax ? t.repMin : t.repMin + "–" + t.repMax} ${u} · repos ${mmss(t.rest || 90)}`;
  if (!open) return `<button class="card exc closed ${nd === e.sets.length ? "fin" : ""}" data-act="openEx" data-i="${ei}"><div class="row"><div class="grow"><div class="t">${esc(e.name)}</div><div class="small">${target}</div></div><span class="pill ${nd === e.sets.length ? "okp" : ""}">${nd === e.sets.length ? "✓ " : ""}${nd}/${e.sets.length}</span></div></button>`;
  const lastTxt = last ? `Dernière fois : ${last.sets.map(s => s.reps).join(" · ")} ${u}${Math.max(...last.sets.map(s => s.kg)) ? " à " + fmt(Math.max(...last.sets.map(s => s.kg))) + " kg" : ""}` : "Première fois : choisis une charge où tu fais " + t.repMin + " " + u + " propres.";
  return `<div class="card exc open"><div class="row"><div class="grow"><div class="mid">${esc(e.name)}</div><div class="small">${target}</div></div>${b ? `<span class="pill">${I.trophy}${fmt(b.kg)}×${b.reps}</span>` : ""}</div>
    <div class="coachline next">${esc(nx?.tip || lastTxt)}</div>
    <div class="sets">${e.sets.map((s, si) => `<div class="setrow ${s.done ? "done" : ""}"><span class="sn">${si + 1}</span>
      <div class="stp"><button data-act="adj" data-i="${ei}" data-s="${si}" data-f="reps" data-d="-1" aria-label="Moins">${I.minus}</button><b>${s.reps}<small>${u}</small></b><button data-act="adj" data-i="${ei}" data-s="${si}" data-f="reps" data-d="1" aria-label="Plus">${I.plus}</button></div>
      <div class="stp"><button data-act="adj" data-i="${ei}" data-s="${si}" data-f="kg" data-d="-1" aria-label="Moins lourd">${I.minus}</button><b>${fmt(s.kg)}<small>kg</small></b><button data-act="adj" data-i="${ei}" data-s="${si}" data-f="kg" data-d="1" aria-label="Plus lourd">${I.plus}</button></div>
      <button class="ok" data-act="set" data-i="${ei}" data-s="${si}" aria-label="${s.done ? "Annuler la série" : "Valider la série"}">${I.check}</button></div>`).join("")}</div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="chip" data-act="addSet" data-i="${ei}">+ Série</button>${e.sets.some(s => !s.done) && e.sets.length > 1 ? `<button class="chip" data-act="delSet" data-i="${ei}">− Série</button>` : ""}</div></div>`;
}
function restHTML() {
  const r = S.rest; if (!r) return "";
  const left = (r.until - Date.now()) / 1000;
  if (left <= 0) return `<div class="rest go"><div class="grow"><b>Repos terminé</b><div class="small">Série suivante 💪</div></div><button class="chip" data-act="skipRest">OK</button></div>`;
  return `<div class="rest"><div class="grow"><div class="small">Repos</div><b class="restt">${mmss(left)}</b>${bar(1 - left / r.total, "var(--blue)")}</div><button class="chip" data-act="addRest">+30 s</button><button class="chip" data-act="skipRest">Passer</button></div>`;
}

function viewFood() {
  const d = day(), P = S.plan, m = macros(d.meals), tips = coachTips(), adv = S.advice[todayKey()];
  return header("Nutrition") + `
  <div class="card"><div class="row">${ring(m.kcal / P.kcal, m.kcal > P.kcal * 1.07 ? "var(--red)" : "var(--orange)", 96, 12, `<b>${int(m.kcal)}</b><span>/ ${int(P.kcal)}</span>`)}
    <div class="grow">${macroBar("Protéines", m.protein, P.protein, "var(--purple)")}${macroBar("Glucides", m.carbs, P.carbs, "var(--blue)")}${macroBar("Lipides", m.fat, P.fat, "var(--yellow)")}</div></div></div>
  ${mealInput(false)}
  <div class="card coachbox"><div class="row" style="gap:8px;margin-bottom:6px">${I.spark}<b>Coach</b></div>
    ${adv ? `<div class="coachline ai">${esc(adv)}</div>` : ""}${tips.map(t => `<div class="coachline ${t.k}">${esc(t.t)}</div>`).join("")}</div>
  <h2>Plan du jour <span class="small" style="font-weight:500">${esc(P.name)}</span></h2>
  <div class="list">${P.meals.map(x => { const eaten = planEaten(x.id), late = !eaten && hmMin(x.time) + 60 < hmMin(nowHM());
    return `<div class="item ${eaten ? "eaten" : ""}"><div class="time ${late ? "late" : ""}">${esc(x.time)}</div><div class="grow"><div class="t">${esc(x.slot)}</div><div class="small">${esc(x.items)}</div><div class="small">${int(x.kcal)} kcal · ${int(x.protein)} g P</div></div>
      ${eaten ? `<span class="badge ok sm">${I.check}</span>` : `<button class="chip" style="flex:none;padding:0 12px" data-act="eatPlan" data-id="${x.id}">Mangé</button>`}</div>`; }).join("")}</div>
  ${(P.rules || []).length ? `<div class="card"><b>Règles du plan</b>${P.rules.map(r => `<div class="small rule">• ${esc(r)}</div>`).join("")}</div>` : ""}
  <h2>Journal</h2>
  <div class="list">${d.meals.length ? d.meals.slice().sort((a, b) => hmMin(a.time) - hmMin(b.time)).map(x => `<button class="item" data-act="editMeal" data-id="${x.id}"><div class="time">${esc(x.time || "")}</div><div class="grow"><div class="t">${esc(x.name)} ${x.ecart ? '<span class="pill warnp">écart</span>' : ""}</div><div class="small">${int(x.kcal)} kcal · ${fmt(x.prot)} P · ${fmt(x.carbs)} G · ${fmt(x.fat)} L</div></div></button>`).join("") : `<div class="empty">Rien de noté aujourd'hui. Dis-moi ce que tu manges.</div>`}</div>
  <button class="btn soft" data-act="manualMeal">+ Saisie manuelle</button>`;
}

function viewStats() {
  const n = range, days = Array.from({ length: n }, (_, i) => dateAgo(n - 1 - i));
  const lbl = days.map((d, i) => n === 7 ? d.toLocaleDateString("fr-FR", { weekday: "narrow" }).toUpperCase() : (i % 5 === 0 || i === n - 1 ? String(d.getDate()) : ""));
  const K = days.map(d => macros(peek(keyOf(d)).meals).kcal), V = days.map(d => sum(peek(keyOf(d)).sets, s => s.reps * s.kg));
  const sess = days.filter(d => peek(keyOf(d)).workout || peek(keyOf(d)).sets.length).length;
  const logged = K.filter(k => k > 0), inPlan = logged.filter(k => Math.abs(k - S.plan.kcal) <= S.plan.kcal * 0.1).length;
  const w = S.weights.slice().sort((a, b) => a.d < b.d ? -1 : 1).slice(-60).map(x => ({ d: x.d, v: x.kg })), lastW = w[w.length - 1];
  const names = [...new Set(Object.values(S.days).flatMap(d => d.sets.map(s => s.ex)))];
  statEx = names.includes(statEx) ? statEx : names[0] || null;
  const exPts = statEx ? history(statEx).map(h => ({ d: h.d, v: Math.max(...h.sets.map(s => s.kg)) })) : [];
  const prs = names.map(nm => ({ nm, b: best(nm) })).filter(x => x.b);
  return header("Progrès") + `
  <div class="seg"><button class="${n === 7 ? "on" : ""}" data-act="range" data-n="7">7 jours</button><button class="${n === 30 ? "on" : ""}" data-act="range" data-n="30">30 jours</button></div>
  <div class="tri"><div class="card"><div class="mid">${sess}</div><div class="small">${sess > 1 ? "séances" : "séance"}</div></div>
    <div class="card"><div class="mid">${logged.length ? Math.round(inPlan / logged.length * 100) + " %" : "—"}</div><div class="small">jours dans le plan</div></div>
    <div class="card"><div class="mid">${streak()}</div><div class="small">${streak() > 1 ? "jours de suite" : "jour de suite"}</div></div></div>
  <div class="card"><div class="row"><div class="grow" style="font-weight:600">Poids</div>${lastW ? `<span class="mid">${fmt(lastW.v)} kg</span>` : ""}</div>
    ${line(w, "var(--green)", S.goals.weight)}<button class="chip" style="width:100%;margin-top:12px" data-act="weight">+ Pesée</button></div>
  <div class="card"><div class="row" style="margin-bottom:10px"><div class="grow" style="font-weight:600">Charge par exercice</div></div>
    ${names.length ? `<select class="sel" data-change="statEx">${names.map(x => `<option ${x === statEx ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>${line(exPts, "var(--red)")}` : `<div class="empty">Fais ta première séance pour voir ta progression.</div>`}</div>
  <div class="card"><div style="font-weight:600;margin-bottom:10px">Volume soulevé (kg)</div>${bars(V, lbl, "var(--red)")}</div>
  <div class="card"><div style="font-weight:600;margin-bottom:10px">Calories par jour</div>${bars(K, lbl, "var(--orange)", S.plan.kcal)}</div>
  <h2>Records</h2><div class="list">${prs.length ? prs.map(x => `<div class="item"><span class="t grow">${esc(x.nm)}</span><span>${x.b.reps}${x.b.kg ? " × " + fmt(x.b.kg) + " kg" : ""}</span></div>`).join("") : `<div class="empty">Tes records apparaîtront après ta première séance.</div>`}</div>`;
}

// ================= Feuilles =================
function sheet(html) { document.getElementById("sheetBody").innerHTML = html; document.getElementById("sheet").classList.add("show"); document.getElementById("sheetBg").classList.add("show"); }
function closeSheet() { document.getElementById("sheet").classList.remove("show"); document.getElementById("sheetBg").classList.remove("show"); }
const field = (id, label, v = "", mode = "decimal", ph = "") => `<div class="field"><span>${label}</span><input id="${id}" inputmode="${mode}" value="${esc(v ?? "")}" placeholder="${esc(ph)}"></div>`;
const val = id => document.getElementById(id)?.value ?? "";
const num = id => parseFloat(String(val(id)).replace(",", "."));
function mealSheet(m, isNew) {
  sheet(`<h3>${isNew ? "Ajouter un aliment" : "Modifier"}</h3><div class="list">
    <div class="field"><span>Nom</span><input id="eName" value="${esc(m.name || "")}" style="width:62%;text-align:left" placeholder="Ex. Poke bowl"></div>
    ${field("eKcal", "Calories", m.kcal || "", "numeric", "0")}${field("eProt", "Protéines (g)", m.prot || "", "decimal", "0")}${field("eCarbs", "Glucides (g)", m.carbs || "", "decimal", "0")}${field("eFat", "Lipides (g)", m.fat || "", "decimal", "0")}
    <div class="field"><span>Heure</span><input id="eTime" type="time" value="${esc(m.time || nowHM())}"></div>
    <label class="field"><span>C'était un écart</span><input id="eEcart" type="checkbox" class="tgl" ${m.ecart ? "checked" : ""}></label></div>
    <button class="btn" data-act="saveMeal" data-id="${m.id || ""}">Enregistrer</button>${isNew ? "" : `<button class="btn ghost red" data-act="delMeal" data-id="${m.id}">Supprimer</button>`}`);
}
function settingsSheet() {
  const g = S.goals, P = S.plan;
  sheet(`<h3>Réglages</h3>
  <div class="label" style="margin:0 4px 6px">Objectifs nutrition</div><div class="list">${field("gK", "Calories / jour", P.kcal, "numeric")}${field("gP", "Protéines (g)", P.protein, "numeric")}${field("gC", "Glucides (g)", P.carbs, "numeric")}${field("gF", "Lipides (g)", P.fat, "numeric")}</div>
  <div class="label" style="margin:0 4px 6px">Autres objectifs</div><div class="list">${field("gPu", "Pompes / jour", g.pushups, "numeric")}${field("gW", "Verres d'eau", g.water, "numeric")}${field("gWt", "Poids cible (kg)", g.weight)}</div>
  <div class="label" style="margin:0 4px 6px">Coach IA (Claude)</div><div class="list">
    <div class="field"><span>Clé API</span><input id="aiKey" type="password" autocomplete="off" value="${esc(S.ai.key)}" placeholder="sk-ant-…" style="width:62%"></div>
    <div class="field"><span>Modèle</span><select id="aiModel"><option value="claude-opus-5-5" ${S.ai.model === "claude-opus-5-5" ? "selected" : ""}>Opus 5.5 · le plus fin</option><option value="claude-haiku-5-5" ${S.ai.model === "claude-haiku-5-5" ? "selected" : ""}>Haiku 5.5 · économique</option></select></div></div>
  <div class="small" style="margin:-4px 4px 12px">La clé reste sur ce téléphone et n'est envoyée qu'à Anthropic. Crée-la sur console.anthropic.com.</div>
  <button class="btn" data-act="saveSettings">Enregistrer</button>
  <div class="label" style="margin:18px 4px 6px">Programme et plan</div>
  <button class="btn soft" data-act="pdf">${I.spark} Importer mon PDF (IA)</button><input type="file" id="pdfIn" accept="application/pdf" class="hidden">
  <div class="row" style="gap:10px;margin-top:10px"><button class="btn soft" data-act="export">Sauvegarder</button><button class="btn soft" data-act="import">Restaurer</button></div>
  <input type="file" id="imp" accept="application/json,.json" class="hidden">
  <div class="small" style="margin:12px 4px 0">Programme : ${esc(S.program.name)} · Plan : ${esc(P.name)}. Tes données restent sur ce téléphone.</div>`);
}

// ================= Actions =================
const A = {
  go: d => go(d.t),
  settings: () => settingsSheet(),
  closeSheet: () => closeSheet(),
  push: d => act("+" + d.n + " pompes", () => { day().pushups += +d.n; }),
  water: d => { const x = day(); if (+d.n < 0 && !x.water) return; act(+d.n > 0 ? "+1 verre d'eau" : "−1 verre", () => { x.water = Math.max(0, x.water + +d.n); }); },
  range: d => { range = +d.n; render(); },
  start: d => { if (S.active) { go("gym"); return; } startWorkout(d.id); },
  openEx: d => { S.active.cur = +d.i; save(); render(); },
  adj: d => { const s = S.active.exs[+d.i].sets[+d.s], t = S.active.exs[+d.i].t; if (d.f === "reps") s.reps = Math.max(0, s.reps + +d.d * (isSec(t) ? 5 : 1)); else s.kg = Math.max(0, Math.round((s.kg + +d.d * (t.inc || 2.5)) * 100) / 100);
    if (s.done) { const x = day().sets.find(y => y.id === s.id); if (x) { x.reps = s.reps; x.kg = s.kg; } } save(); render(); },
  set: d => toggleSet(+d.i, +d.s),
  addSet: d => { const e = S.active.exs[+d.i], l = e.sets[e.sets.length - 1]; act(null, () => e.sets.push({ id: uid(), reps: l?.reps ?? e.t.repMax, kg: l?.kg ?? 0, done: false })); },
  delSet: d => { const e = S.active.exs[+d.i]; const i = e.sets.map(s => s.done).lastIndexOf(false); if (i >= 0) act(null, () => e.sets.splice(i, 1)); },
  addRest: () => { if (S.rest) { S.rest.until += 30000; S.rest.total += 30; save(); tick(true); } },
  skipRest: () => { S.rest = null; save(); tick(true); },
  finish: () => { const a = S.active, n = sum(a.exs, e => e.sets.filter(s => s.done).length);
    if (!n) { sheet(`<h3>Aucune série validée</h3><div class="small" style="margin:0 4px 14px">Abandonner la séance ?</div><button class="btn" data-act="cancelWorkout">Abandonner</button><button class="btn ghost" data-act="closeSheet">Continuer</button>`); return; }
    finishWorkout(); },
  cancelWorkout: () => { closeSheet(); act("Séance abandonnée", () => { const id = S.active?.id; const d = day(); d.sets = d.sets.filter(s => s.wid !== id); S.active = null; S.rest = null; }); },
  lastSummary: () => showSummary(S.lastSummary),
  addEx: () => sheet(`<h3>Ajouter un exercice</h3><div class="list"><div class="field"><span>Nom</span><input id="nxName" placeholder="Ex. Curl marteau" style="width:62%;text-align:left"></div>${field("nxSets", "Séries", 3, "numeric")}${field("nxReps", "Répétitions", 10, "numeric")}${field("nxKg", "Charge (kg)", "", "decimal", "0")}</div><button class="btn" data-act="saveEx">Ajouter</button>`),
  saveEx: () => { const name = val("nxName").trim(); if (!name) return; const sets = Math.max(1, num("nxSets") || 3), reps = num("nxReps") || 10, kg = num("nxKg") || 0; closeSheet();
    act("Exercice ajouté", () => { S.active.exs.push({ name, t: { name, sets, repMin: reps, repMax: reps, rest: 90, kg, inc: 2.5 }, sets: Array.from({ length: sets }, () => ({ id: uid(), reps, kg, done: false })) }); S.active.cur = S.active.exs.length - 1; }); },
  setSubmit: () => { const el = document.getElementById("setText"), p = parseSetSpeech(el.value); if (p.reps == null && p.kg == null) { toast("Je n'ai pas compris. Ex. « 10 reps à 60 kg »", false); return; }
    const a = S.active, ei = p.ex ?? curIndex(), ex = a.exs[ei], si = ex.sets.findIndex(s => !s.done);
    if (si < 0) { ex.sets.push({ id: uid(), reps: p.reps ?? ex.t.repMax, kg: p.kg ?? 0, done: false }); }
    const s = ex.sets[si < 0 ? ex.sets.length - 1 : si]; if (p.reps != null) s.reps = p.reps; if (p.kg != null) s.kg = p.kg; el.value = ""; toggleSet(ei, si < 0 ? ex.sets.length - 1 : si); },
  mealSubmit: () => submitMeal(),
  eatPlan: d => { const x = S.plan.meals.find(y => y.id === d.id); if (!x) return; act(x.slot + " noté ✓", () => day().meals.push({ id: uid(), name: x.slot + " (plan)", kcal: x.kcal, prot: x.protein, carbs: x.carbs, fat: x.fat, time: hmMin(x.time) <= hmMin(nowHM()) ? x.time : nowHM(), planId: x.id })); },
  editMeal: d => { const m = day().meals.find(x => x.id === d.id); if (m) mealSheet(m, false); },
  manualMeal: () => mealSheet({}, true),
  saveMeal: d => { const name = val("eName").trim() || "Repas", m = { name, kcal: num("eKcal") || 0, prot: num("eProt") || 0, carbs: num("eCarbs") || 0, fat: num("eFat") || 0, time: val("eTime") || nowHM(), ecart: document.getElementById("eEcart").checked };
    closeSheet(); act(d.id ? "Modifié" : "Ajouté", () => { const x = day().meals.find(y => y.id === d.id); if (x) Object.assign(x, m); else day().meals.push({ id: uid(), ...m }); }); },
  delMeal: d => { closeSheet(); act("Supprimé", () => { const x = day(); x.meals = x.meals.filter(m => m.id !== d.id); }); },
  weight: () => { const last = S.weights.slice().sort((a, b) => a.d < b.d ? -1 : 1).pop(); sheet(`<h3>Pesée du jour</h3><div class="list">${field("wKg", "Poids (kg)", "", "decimal", last ? fmt(last.kg) : "75")}</div><button class="btn" data-act="saveWeight">Enregistrer</button>`); setTimeout(() => document.getElementById("wKg")?.focus(), 300); },
  saveWeight: () => { const v = num("wKg"); if (!(v > 20 && v < 400)) return; closeSheet(); act("Pesée enregistrée", () => { const k = todayKey(); S.weights = S.weights.filter(w => w.d !== k); S.weights.push({ d: k, kg: v }); }); },
  saveSettings: () => { const p = id => { const v = num(id); return v > 0 ? v : null; };
    closeSheet(); act("Réglages enregistrés", () => { const P = S.plan; P.kcal = p("gK") ?? P.kcal; P.protein = p("gP") ?? P.protein; P.carbs = p("gC") ?? P.carbs; P.fat = p("gF") ?? P.fat;
      S.goals.pushups = Math.round(p("gPu") ?? S.goals.pushups); S.goals.water = Math.round(p("gW") ?? S.goals.water); S.goals.weight = p("gWt");
      S.ai.key = val("aiKey").trim(); S.ai.model = val("aiModel") || S.ai.model; }); },
  pdf: () => { if (!S.ai.key) { toast("Ajoute d'abord ta clé API ci-dessus.", false); return; } document.getElementById("pdfIn").click(); },
  export: async () => { const blob = new Blob([JSON.stringify({ ...S, ai: { ...S.ai, key: "" } })], { type: "application/json" }), file = new File([blob], "coach-" + todayKey() + ".json", { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Sauvegarde Coach" }); return; } catch (e) { if (e.name === "AbortError") return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); },
  import: () => document.getElementById("imp").click(),
  aiWorkout: async () => { const out = document.getElementById("aiOut"), s = S.lastSummary; if (!out || !s) return; out.innerHTML = '<div class="coachline ai"><span class="spin"></span> Analyse…</div>';
    try { const hist = s.recs.map(x => { const h = history(x.name).slice(-4); return `${x.name} : ${h.map(z => z.d.slice(5) + " " + z.sets.map(y => y.reps + "×" + y.kg).join(", ")).join(" | ")}`; }).join("\n");
      const txt = await askClaude({ system: "Tu es un coach de musculation. Français, tutoiement, direct. Analyse la séance et l'historique, puis donne 3 conseils concrets et courts pour la prochaine séance (charges, répétitions, technique, récupération). Pas de conseil médical. Pas de titre.", content: `Séance ${s.name}, ${Math.round(s.dur / 60000)} min, ${s.sets} séries, ${int(s.volume)} kg.\nHistorique récent par exercice (date reps×kg) :\n${hist}`, effort: "low", maxTokens: 1500 });
      out.innerHTML = `<div class="coachline ai" style="white-space:pre-wrap">${esc(txt)}</div>`; } catch (e) { out.innerHTML = `<div class="coachline warn">${esc(aiError(e))}</div>`; } },
};
async function submitMeal() {
  const el = document.getElementById("mealText"), text = el?.value.trim(); if (!text || busy) return;
  let res = null, note = "";
  if (S.ai.key && navigator.onLine !== false) {
    busy = true; render(); restoreMealText(text);
    try { const r = await aiMeal(text); res = { items: r.items.map(i => ({ name: i.name, kcal: Math.round(i.kcal), prot: Math.round(i.protein * 10) / 10, carbs: Math.round(i.carbs * 10) / 10, fat: Math.round(i.fat * 10) / 10, ecart: i.ecart })), unknown: [], time: /^\d{1,2}:\d{2}$/.test(r.time) ? r.time.padStart(5, "0") : null, advice: r.advice }; }
    catch (e) { note = aiError(e); }
    busy = false;
  }
  if (!res) res = parseLocal(text);
  if (!res.items.length) { render(); restoreMealText(text); toast(note || "Aliment non reconnu. Utilise « Saisie manuelle » ou active le coach IA.", false); if (res.unknown?.length) mealSheet({ name: res.unknown[0] }, true); return; }
  const time = res.time || nowHM();
  const box = document.getElementById("mealText"); if (box) { box.value = ""; box.style.height = "auto"; }
  act(`${plural(res.items.length, "aliment ajouté", "aliments ajoutés")} · ${int(sum(res.items, i => i.kcal))} kcal`, () => {
    res.items.forEach(i => day().meals.push({ id: uid(), ...i, ecart: i.ecart || res.ecart || false, time }));
    if (res.advice) S.advice[todayKey()] = res.advice;
  });
  if (note) setTimeout(() => toast(note, false), 2900);
  if (res.unknown?.length) setTimeout(() => toast("Pas reconnu : " + res.unknown.join(", "), false), note ? 5800 : 2900);
}
function restoreMealText(t) { const el = document.getElementById("mealText"); if (el) el.value = t; }

// ================= Navigation, rendu =================
function go(t) { tab = t; render(); window.scrollTo(0, 0); }
function render() {
  const keepMeal = document.getElementById("mealText")?.value, keepSet = document.getElementById("setText")?.value;
  document.getElementById("app").innerHTML = { today: viewToday, gym: viewGym, food: viewFood, stats: viewStats }[tab]();
  if (keepMeal && !busy) restoreMealText(keepMeal);
  if (keepSet) { const e = document.getElementById("setText"); if (e) e.value = keepSet; }
  document.getElementById("tabs").innerHTML = TABS.map(([k, l, ic]) => `<button class="${k === tab ? "on" : ""}" data-act="go" data-t="${k}">${ic}${l}${k === "gym" && S.active ? '<i class="dot"></i>' : ""}</button>`).join("");
}
function tick(force) {
  const r = S.rest, box = document.getElementById("restbox");
  if (r && !r.beeped && r.until <= Date.now()) { r.beeped = true; save(); beep(); force = true; }
  if (box && (r || force)) box.innerHTML = restHTML();
  const el = document.getElementById("elapsed"); if (el && S.active) el.textContent = mmss((Date.now() - S.active.start) / 1000);
}
setInterval(tick, 250);

document.addEventListener("click", e => {
  unlockAudio();
  const el = e.target.closest("[data-act]"); if (!el) return;
  const f = A[el.dataset.act]; if (f) { e.preventDefault(); f(el.dataset, el); }
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset.change === "statEx") { statEx = el.value; render(); }
  if (el.id === "imp" && el.files[0]) { const r = new FileReader(); r.onload = () => { try { const s = JSON.parse(r.result); if (!s.days) throw 0; closeSheet(); act("Données restaurées", () => { const key = S.ai.key; S = { ...fresh(), ...s, ai: { ...fresh().ai, ...s.ai, key: s.ai?.key || key } }; }); } catch (x) { toast("Fichier invalide.", false); } }; r.readAsText(el.files[0]); }
  if (el.id === "pdfIn" && el.files[0]) {
    const f = el.files[0]; S.ai.key = val("aiKey").trim() || S.ai.key; closeSheet(); toast("Lecture du PDF par le coach IA… (30 s à 1 min)", false);
    aiImportPdf(f).then(x => { act(null, () => applyImport(x)); toast(`Importé ✓ ${x.hasProgram ? "Programme" : ""}${x.hasProgram && x.hasPlan ? " + " : ""}${x.hasPlan ? "plan nutrition" : ""}`, false); }).catch(err => toast(aiError(err), false));
  }
});
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey && e.target.id === "mealText") { e.preventDefault(); submitMeal(); }
  if (e.key === "Enter" && e.target.id === "setText") { e.preventDefault(); A.setSubmit(); }
});
document.addEventListener("input", e => { if (e.target.id === "mealText") { e.target.style.height = "auto"; e.target.style.height = Math.min(120, e.target.scrollHeight) + "px"; } });
document.getElementById("toastUndo").onclick = () => { if (undoSnap) { S = JSON.parse(undoSnap); undoSnap = null; save(); render(); } document.getElementById("toast").classList.remove("show"); };
document.getElementById("sheetBg").onclick = closeSheet;
let shownDay = todayKey();
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (shownDay !== todayKey()) shownDay = todayKey(); render(); } });

// Import par lien : #import=<base64 JSON>
if (location.hash.startsWith("#import=")) {
  try { const x = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(8).replace(/-/g, "+").replace(/_/g, "/"))))); applyImport(x); save(); setTimeout(() => toast("Programme et plan importés ✓", false), 400); } catch (e) { setTimeout(() => toast("Lien d'import invalide.", false), 400); }
  history.replaceState(null, "", location.pathname);
}
if (S.active) tab = "gym";
render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
