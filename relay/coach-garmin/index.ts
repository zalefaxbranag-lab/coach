// Relais Garmin de l'app Coach (fonction Supabase « coach-garmin »).
// L'API personnelle de Garmin n'accepte pas les appels venant d'un navigateur (pas de CORS) : ce relais fait
// l'aller-retour à la place de l'iPhone. Il ne garde rien : la clé et le jeton arrivent dans la requête,
// repartent dans la réponse, et ne sont jamais écrits ni journalisés. Il ne parle qu'à Garmin, et seulement
// aux 5 lectures ci-dessous (schéma officiel : developer.garmin.com, Personal API Swagger Docs).
// Déploiement : vérification JWT désactivée (verify_jwt = false), l'app n'a pas de compte Supabase.
const G = Deno.env.get("COACH_GARMIN_BASE") || "https://personal.connectapi.garmin.com"; // variable : tests seulement
const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
const ORIGINS = [/^https:\/\/zalefaxbranag-lab\.github\.io$/, /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const reads = (f: string, t: string): Record<string, string> => ({
  days: `/usersummary-service/v2/dailysummaries?startDate=${f}&endDate=${t}`,
  sleep: `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${f}&endDate=${t}`,
  hrv: `/hrv-service/hrv/daily/${f}/${t}`,
  acts: `/activitylist-service/activities/search/activities?start=0&limit=100&startDate=${f}&endDate=${t}`,
  weight: `/weight-service/weight/range/${f}/${t}?includeAll=true`,
});

// Les séries minute par minute (fréquence cardiaque, mouvements du sommeil…) pèsent lourd et ne servent pas :
// sous le 2e niveau, une liste longue ne garde que ses 2 derniers points (la valeur la plus récente).
function prune(v: unknown, d = 0): unknown {
  if (Array.isArray(v)) {
    const a = d <= 1 ? v.slice(0, 120) : v.length > 12 ? v.slice(-2) : v;
    return a.map((x) => prune(x, d + 1));
  }
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (x != null) o[k] = prune(x, d + 1);
    return o;
  }
  return v;
}
function expOf(tok: string): number {
  try {
    let p = tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    p += "=".repeat((4 - (p.length % 4)) % 4);
    const exp = JSON.parse(atob(p)).exp;
    return typeof exp === "number" ? exp * 1000 : 0;
  } catch (_) {
    return 0;
  }
}
const days = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const ok = ORIGINS.some((r) => r.test(origin));
  const cors: Record<string, string> = ok
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
    : { Vary: "Origin" };
  const out = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { status: ok ? 204 : 403, headers: cors });
  if (!ok) return out({ error: "origin" }, 403);
  if (req.method !== "POST") return out({ error: "method" }, 405);

  let b: { key?: unknown; token?: unknown; from?: unknown; to?: unknown; ping?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 16000) return out({ error: "size" }, 413);
    b = JSON.parse(raw);
  } catch (_) {
    return out({ error: "json" }, 400);
  }
  if (b.ping) return out({ ok: true, relay: "coach-garmin", v: 1 });
  const key = typeof b.key === "string" ? b.key.trim() : "";
  let token = typeof b.token === "string" ? b.token.trim() : "";
  const from = String(b.from || ""), to = String(b.to || "");
  if (!DAY.test(from) || !DAY.test(to) || days(from, to) < 0 || days(from, to) > 27) return out({ error: "range" }, 400);
  if (!key && !token) return out({ error: "key" }, 401);

  const exchange = async () => {
    const r = await fetch(G + TOKEN_PATH, { method: "POST", headers: { Accept: "*/*", Authorization: `ApiKey ${key}` }, signal: AbortSignal.timeout(15000) });
    if (r.status === 400 || r.status === 401 || r.status === 403) throw { code: "key", status: r.status };
    if (!r.ok) throw { code: "garmin", status: r.status };
    const t = (await r.text()).trim();
    if (!t || t.length > 8000) throw { code: "garmin", status: 502 };
    return t;
  };
  const getAll = async (tok: string) => {
    const R = reads(from, to), res: Record<string, unknown> = {}, errs: Record<string, number> = {};
    await Promise.all(Object.entries(R).map(async ([name, path]) => {
      try {
        const r = await fetch(G + path, { headers: { Accept: "application/json", Authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) { errs[name] = r.status; return; }
        const txt = await r.text();
        res[name] = txt ? prune(JSON.parse(txt)) : null;
      } catch (_) {
        errs[name] = 0;
      }
    }));
    // Jeton refusé seulement si rien n'est passé : une seule lecture en 401 (un service fermé) n'est pas une clé expirée.
    const unauth = Object.keys(res).length === 0 && Object.values(errs).includes(401);
    return { res, errs, unauth };
  };

  try {
    let fresh = false;
    if (!token || expOf(token) - Date.now() < 3600e3) {
      if (!key) return out({ error: "key" }, 401);
      token = await exchange();
      fresh = true;
    }
    let r = await getAll(token);
    if (r.unauth && !fresh && key) { token = await exchange(); r = await getAll(token); }
    if (r.unauth) return out({ error: key ? "key" : "token" }, 401);
    const allFailed = Object.keys(r.res).length === 0;
    if (allFailed && Object.values(r.errs).some((s) => s === 429)) return out({ error: "rate" }, 429);
    if (allFailed) return out({ error: "garmin", errs: r.errs }, 502);
    return out({ ok: true, token, exp: expOf(token), from, to, at: Date.now(), ...r.res, errs: r.errs });
  } catch (e) {
    const c = (e as { code?: string; status?: number }) || {};
    if (c.code === "key") return out({ error: "key" }, 401);
    if (c.status === 429) return out({ error: "rate" }, 429);
    return out({ error: "garmin", status: c.status ?? 0 }, 502);
  }
});
