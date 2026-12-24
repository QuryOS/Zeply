// Funcion de Cloudflare para Cuchicheo. Solo manda avisos vacios (Web Push con VAPID).
// Variables: VAPID_PUBLIC (texto), VAPID_PRIVATE (secreto), TOKEN (secreto, opcional)
const HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", "notify.windows.com"];
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Max-Age": "86400" };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const okHost = (h) => HOSTS.some((x) => h === x || h.endsWith("." + x));

async function vapidJwt(aud, env) {
  const pub = unb64u(String(env.VAPID_PUBLIC || "").trim());
  const jwk = { kty: "EC", crv: "P-256", x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: String(env.VAPID_PRIVATE || "").trim() };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ typ: "JWT", alg: "ES256" }), body = enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:cuchicheo@example.com" });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head + "." + body));
  return head + "." + body + "." + b64u(sig);
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method === "GET") { let check = "ok"; try { await vapidJwt("https://fcm.googleapis.com", env); } catch (e) { check = "claves: " + String(e && e.message || e).slice(0, 100); } return json({ key: String(env.VAPID_PUBLIC || "").trim(), check }); }
    if (req.method !== "POST") return json({ error: "metodo" }, 405);
    if (env.TOKEN && req.headers.get("Authorization") !== "Bearer " + env.TOKEN) return json({ error: "token" }, 401);
    let b; try { b = await req.json(); } catch (e) { return json({ error: "json" }, 400); }
    let u; try { u = new URL(b.endpoint); } catch (e) { return json({ error: "endpoint" }, 400); }
    if (u.protocol !== "https:" || !okHost(u.hostname)) return json({ error: "endpoint" }, 400);
    try {
      const jwt = await vapidJwt(u.origin, env);
      const r = await fetch(u.href, { method: "POST", headers: { Authorization: "vapid t=" + jwt + ", k=" + String(env.VAPID_PUBLIC).trim(), TTL: "86400", Urgency: "high", "Content-Length": "0" } });
      let detail = ""; if (r.status >= 300) { try { detail = (await r.text()).slice(0, 160); } catch (e) {} }
      return json({ status: r.status, detail });
    } catch (e) { return json({ status: 500, error: "vapid", detail: String(e && e.message || e).slice(0, 120) }); }
  },
};
