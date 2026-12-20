// Notifications de l'app Coach (fonction Supabase « coach-push »).
// L'app calcule elle-même chaque notification et la chiffre pour ton téléphone (Web Push, RFC 8291) : ce serveur ne garde
// qu'un texte chiffré et une heure d'envoi. Il ne peut pas lire ce qu'il envoie. pg_cron le réveille chaque minute.
// Ses clés (signature VAPID, réveil) naissent et restent dans le coffre (Vault) du projet : jamais dans le dépôt, jamais affichées.
// Données : schéma privé coach_push (pas exposé par l'API REST). Déploiement : verify_jwt = false, l'accès se fait par jeton d'appareil.
import postgres from "npm:postgres@3.4.5";

const ORIGINS = [/^https:\/\/zalefaxbranag-lab\.github\.io$/, /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/];
const TEST = Deno.env.get("COACH_PUSH_TEST") === "1"; // tests seulement : accepte un faux service push sur cette machine
const PUSH_HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/];
const SUB = "https://zalefaxbranag-lab.github.io/coach/"; // contact exigé par les services push (VAPID)
const MAX_JOBS = 64, MAX_BODY = 4096, LIVE_DAYS = 45, MAX_DEV = 4;

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 20, connect_timeout: 10 });
const te = new TextEncoder();
const b64u = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s: string): Uint8Array<ArrayBuffer> => { s = s.replace(/-/g, "+").replace(/_/g, "/"); s += "=".repeat((4 - (s.length % 4)) % 4); return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (b: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
function same(a: string, b: string) { // comparaison en temps constant
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function secret(name: string): Promise<string | null> {
  const r = await sql`select decrypted_secret from vault.decrypted_secrets where name = ${name} limit 1`;
  return r[0]?.decrypted_secret ?? null;
}

/* ---------- Clé VAPID : créée ici au premier besoin, gardée dans le coffre ---------- */
let V: { pub: string; key: CryptoKey } | null = null;
async function vapid() {
  if (V) return V;
  let raw = await secret("coach_push_vapid");
  if (!raw) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const j = await crypto.subtle.exportKey("jwk", kp.privateKey);
    try { await sql`select vault.create_secret(${JSON.stringify({ kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d })}, 'coach_push_vapid', 'Clé VAPID de coach-push (notifications de Coach)')`; }
    catch (_) { /* créée au même moment par un autre appel : on relit */ }
    raw = await secret("coach_push_vapid");
    if (!raw) throw new Error("vapid");
  }
  const j = JSON.parse(raw);
  const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: j.x, y: j.y, d: j.d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return (V = { pub: b64u(new Uint8Array([4, ...unb64u(j.x), ...unb64u(j.y)])), key });
}
const jwts = new Map<string, { t: string; exp: number }>();
async function jwt(aud: string) {
  const now = Math.floor(Date.now() / 1000), c = jwts.get(aud);
  if (c && c.exp - now > 900) return c.t;
  const v = await vapid(), exp = now + 3600, enc = (o: unknown) => b64u(te.encode(JSON.stringify(o)));
  const data = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud, exp, sub: SUB });
  const t = data + "." + b64u(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, v.key, te.encode(data))));
  jwts.set(aud, { t, exp });
  return t;
}
function okEndpoint(s: unknown): s is string {
  if (typeof s !== "string" || s.length > 1024) return false;
  let u: URL; try { u = new URL(s); } catch (_) { return false; }
  if (TEST && u.protocol === "http:" && /^(127\.0\.0\.1|localhost)$/.test(u.hostname)) return true;
  return u.protocol === "https:" && !u.port && !u.username && PUSH_HOSTS.some((r) => r.test(u.hostname));
}
// Un envoi : le corps est déjà chiffré par l'app pour ce téléphone, il part tel quel.
async function send(endpoint: string, body: Uint8Array<ArrayBuffer>, ttl: number, urgency: string, topic: string | null) {
  try {
    const h: Record<string, string> = { TTL: String(ttl), Urgency: urgency, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
      Authorization: `vapid t=${await jwt(new URL(endpoint).origin)}, k=${(await vapid()).pub}` };
    if (topic) h.Topic = topic;
    const r = await fetch(endpoint, { method: "POST", headers: h, body, signal: AbortSignal.timeout(10000) });
    let reason = "";
    if (!r.ok) { const t = (await r.text().catch(() => "")).slice(0, 300); try { reason = String(JSON.parse(t).reason || ""); } catch (_) { reason = t.slice(0, 80); } }
    else await r.body?.cancel();
    return { status: r.status, reason: reason.replace(/[^\w .:-]/g, "").slice(0, 80) };
  } catch (_) {
    return { status: 0, reason: "network" };
  }
}
async function dead(id: string, r: { status: number; reason: string }) { // abonnement fini côté téléphone (app supprimée, notifications coupées)
  await sql`update coach_push.devices set dead_at = now(), last_status = ${r.status}, last_reason = ${r.reason} where id = ${id}`;
  await sql`delete from coach_push.jobs where device_id = ${id} and sent_at is null`;
}

/* ---------- Appareils ---------- */
async function device(id: unknown, token: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const d = (await sql`select * from coach_push.devices where id = ${id}`)[0];
  return d && same(b64u(await sha(te.encode(token))), d.token_hash) ? d : null;
}
// Ton code de 5 mots, passé par PBKDF2 sur le téléphone : seule son empreinte est gardée ici (coffre « coach_push_owner »).
async function proofOk(p: unknown) {
  if (typeof p !== "string" || !/^[0-9a-f]{64}$/.test(p)) return false;
  const v = await secret("coach_push_owner");
  return !!v && same(hex(await sha(Uint8Array.from(p.match(/../g)!, (x) => parseInt(x, 16)))), v.trim().toLowerCase());
}
async function newDevice(endpoint: string, owner: boolean) {
  const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const th = b64u(await sha(te.encode(token)));
  const [d] = await sql`insert into coach_push.devices (token_hash, endpoint, owner) values (${th}, ${endpoint}, ${owner}) returning id`;
  await sql`delete from coach_push.devices where id in (select id from coach_push.devices order by owner desc, seen_at desc offset ${MAX_DEV})`;
  return { id: d.id as string, token };
}
// Inscription. 1) jeton valable : nouvelle adresse du même téléphone. 2) même adresse push : c'est lui, nouveau jeton.
// 3) personne d'inscrit : libre. 4) déjà pris : seulement avec ton code (et les inscrits sans code sont retirés).
async function reg(b: Record<string, unknown>) {
  if (!okEndpoint(b.endpoint)) return [{ error: "endpoint" }, 400] as const;
  const ep = b.endpoint, me = b.id ? await device(b.id, b.token) : null;
  if (me) {
    await sql`update coach_push.devices set endpoint = ${ep}, dead_at = null, seen_at = now() where id = ${me.id}`;
    await sql`delete from coach_push.devices where endpoint = ${ep} and id <> ${me.id}`;
    return [{ id: me.id }, 200] as const;
  }
  const twin = (await sql`select id from coach_push.devices where endpoint = ${ep} limit 1`)[0];
  if (twin) {
    const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
    await sql`update coach_push.devices set token_hash = ${b64u(await sha(te.encode(token)))}, dead_at = null, seen_at = now() where id = ${twin.id}`;
    return [{ id: twin.id, token }, 200] as const;
  }
  const proven = b.proof != null ? await proofOk(b.proof) : false;
  if (b.proof != null && !proven) return [{ error: "proof" }, 403] as const;
  await sql`delete from coach_push.devices where dead_at is not null or seen_at < now() - make_interval(days => ${LIVE_DAYS})`;
  if (proven) await sql`delete from coach_push.devices where owner = false`;
  else if ((await sql`select 1 from coach_push.devices limit 1`).length) return [{ error: "taken" }, 409] as const;
  return [await newDevice(ep, proven), 200] as const;
}
function body64(s: unknown) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const n = Math.floor((s.length * 3) / 4);
  return n >= 104 && n <= MAX_BODY ? s : null; // en-tête aes128gcm (86) + étiquette (16) + au moins 2 octets
}
// Le planning des jours qui viennent remplace l'ancien d'un coup (ce qui n'est pas encore parti).
async function set(me: Record<string, unknown>, b: Record<string, unknown>) {
  if (!Array.isArray(b.jobs) || b.jobs.length > MAX_JOBS) return [{ error: "jobs" }, 400] as const;
  const now = Date.now(), rows: Record<string, unknown>[] = [];
  for (const j of b.jobs as Record<string, unknown>[]) {
    const at = Number(j?.at), body = body64(j?.body);
    if (!body) return [{ error: "body" }, 400] as const;
    if (!Number.isFinite(at) || at < now - 60e3 || at > now + 9 * 864e5) continue; // passé ou trop loin : ignoré
    rows.push({ device_id: me.id, due_at: new Date(at), body, ttl: Math.max(60, Math.min(86400, Math.round(Number(j.ttl) || 3600))),
      urgency: ["very-low", "low", "normal", "high"].includes(j.urg as string) ? j.urg : "normal",
      topic: typeof j.topic === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(j.topic) ? j.topic : null });
  }
  await sql.begin(async (tx) => {
    await tx`delete from coach_push.jobs where device_id = ${me.id as string} and sent_at is null and (lock_at is null or lock_at < now() - interval '3 minutes')`;
    // Déjà partie (ou en train de partir) : la même heure et le même sujet renvoyés par l'app ne repartent pas une seconde fois.
    const gone = new Set((await tx`select due_at, coalesce(topic, '') as topic from coach_push.jobs where device_id = ${me.id as string} and (sent_at is null or due_at > now() - interval '1 day')`)
      .map((r) => new Date(r.due_at).getTime() + "|" + r.topic));
    const add = rows.filter((r) => !gone.has((r.due_at as Date).getTime() + "|" + (r.topic ?? "")));
    if (add.length) await tx`insert into coach_push.jobs ${tx(add, "device_id", "due_at", "body", "ttl", "urgency", "topic")}`;
    await tx`update coach_push.devices set seen_at = now() where id = ${me.id as string}`;
  });
  return [{ ok: true, n: rows.length, key: (await vapid()).pub, dead: !!me.dead_at, last: me.last_status ? { status: me.last_status, reason: me.last_reason } : null }, 200] as const;
}
async function test(me: Record<string, unknown>, b: Record<string, unknown>) {
  const body = body64(b.body); if (!body) return [{ error: "body" }, 400] as const;
  if (me.test_at && Date.now() - new Date(me.test_at as string).getTime() < 5000) return [{ error: "rate" }, 429] as const;
  await sql`update coach_push.devices set test_at = now(), seen_at = now() where id = ${me.id as string}`;
  const r = await send(me.endpoint as string, unb64u(body), 300, "high", null);
  if (r.status === 404 || r.status === 410) await dead(me.id as string, r);
  else await sql`update coach_push.devices set last_status = ${r.status}, last_reason = ${r.reason} where id = ${me.id as string}`;
  return [{ status: r.status, reason: r.reason, key: (await vapid()).pub }, 200] as const;
}

/* ---------- Réveil (pg_cron, chaque minute) : envoie ce qui est dû ---------- */
async function tick() {
  const due = await sql`
    with c as (
      select j.id from coach_push.jobs j join coach_push.devices d on d.id = j.device_id
      where j.sent_at is null and d.dead_at is null and j.due_at <= now() + interval '40 seconds'
        and (j.lock_at is null or j.lock_at < now() - interval '3 minutes') and (j.retry_at is null or j.retry_at <= now())
      order by j.due_at limit 40 for update of j skip locked)
    update coach_push.jobs j set lock_at = now(), tries = j.tries + 1 from c, coach_push.devices d
    where j.id = c.id and d.id = j.device_id
    returning j.id, j.device_id, j.body, j.ttl, j.urgency, j.topic, j.due_at, j.tries, d.endpoint`;
  let sent = 0, failed = 0, late = 0;
  for (const j of due) {
    const lag = Math.max(0, Math.round((Date.now() - new Date(j.due_at).getTime()) / 1000));
    if (lag > j.ttl) { late++; await sql`update coach_push.jobs set sent_at = now(), status = 0, lock_at = null where id = ${j.id}`; continue; } // trop tard pour servir
    const r = await send(j.endpoint, unb64u(j.body), Math.max(60, j.ttl - lag), j.urgency, j.topic);
    if (r.status >= 200 && r.status < 300) {
      sent++; await sql`update coach_push.jobs set sent_at = now(), status = ${r.status}, lock_at = null where id = ${j.id}`;
      // Un envoi accepté efface un ancien refus : l'alerte de Réglages ne reste pas après le retour à la normale.
      await sql`update coach_push.devices set last_status = ${r.status}, last_reason = '' where id = ${j.device_id} and last_status is not null and (last_status < 200 or last_status >= 300)`;
      continue;
    }
    failed++;
    if (r.status === 404 || r.status === 410) await dead(j.device_id, r);
    else if ((r.status === 0 || r.status === 429 || r.status >= 500) && j.tries < 3) await sql`update coach_push.jobs set lock_at = null, status = ${r.status}, retry_at = now() + make_interval(secs => ${45 * j.tries}) where id = ${j.id}`;
    else {
      await sql`update coach_push.jobs set sent_at = now(), status = ${r.status}, lock_at = null where id = ${j.id}`;
      await sql`update coach_push.devices set last_status = ${r.status}, last_reason = ${r.reason} where id = ${j.device_id}`;
    }
  }
  await sql`delete from coach_push.jobs where sent_at < now() - interval '3 days'`;
  await sql`delete from coach_push.devices where dead_at < now() - interval '30 days' or seen_at < now() - interval '120 days'`;
  if (sent || failed || late) console.log(`coach-push tick: ${sent} envoyées, ${failed} refusées, ${late} trop tard`);
  return { ok: true, sent, failed, late };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "", ok = ORIGINS.some((r) => r.test(origin));
  const cors: Record<string, string> = ok
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
    : { Vary: "Origin" };
  const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { status: ok ? 204 : 403, headers: cors });
  if (req.method !== "POST") return out({ error: "method" }, 405);
  let b: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 420000) return out({ error: "size" }, 413);
    b = JSON.parse(raw);
    if (!b || typeof b !== "object") throw 0;
  } catch (_) {
    return out({ error: "json" }, 400);
  }
  const a = b.a;
  try {
    if (a === "tick") {
      const s = await secret("coach_push_tick"), t = req.headers.get("x-tick") || "";
      return s && same(t, s) ? out(await tick()) : out({ error: "auth" }, 401);
    }
    if (!ok) return out({ error: "origin" }, 403);
    if (a === "key") return out({ key: (await vapid()).pub });
    if (a === "reg") { const [r, s] = await reg(b); return out(r, s); }
    if (a !== "set" && a !== "test" && a !== "del") return out({ error: "action" }, 400);
    const me = await device(b.id, b.token);
    if (!me) return out({ error: "device" }, 401);
    if (a === "del") { await sql`delete from coach_push.devices where id = ${me.id}`; return out({ ok: true }); }
    const [r, s] = a === "set" ? await set(me, b) : await test(me, b);
    return out(r, s);
  } catch (e) {
    console.error("coach-push", String(a).slice(0, 8), String((e as Error)?.message || e).slice(0, 160));
    return out({ error: "server" }, 500);
  }
});
