// Funcion de Cloudflare para Zeply. Manda avisos (Web Push con VAPID). Si recibe una vista previa ya cifrada por el emisor, la envia dentro del aviso cifrado
// para el telefono (RFC 8291); la funcion nunca puede leer el mensaje.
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

const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; a.forEach((x) => { o.set(x, i); i += x.length; }); return o; };
/* Web Push aes128gcm (RFC 8291). fixed solo se usa en las pruebas */
async function encryptPayload(sub, data, fixed) {
  const uaPub = unb64u(sub.p256dh), auth = unb64u(sub.auth), te = new TextEncoder();
  const ek = fixed ? fixed.keys : await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", ek.publicKey));
  const ua = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = await crypto.subtle.deriveBits({ name: "ECDH", public: ua }, ek.privateKey, 256);
  const hk = async (ikm, salt, info, len) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), len * 8));
  const ikm = await hk(new Uint8Array(ecdh), auth, cat(te.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = fixed ? fixed.salt : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hk(ikm, salt, te.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await hk(ikm, salt, te.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, cat(data, new Uint8Array([2]))));
  const hdr = new Uint8Array(86); hdr.set(salt, 0); new DataView(hdr.buffer).setUint32(16, 4096); hdr[20] = 65; hdr.set(asPub, 21);
  return cat(hdr, ct);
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
      const base = { Authorization: "vapid t=" + jwt + ", k=" + String(env.VAPID_PUBLIC).trim(), TTL: "86400", Urgency: "high" };
      const k = b.keys, pv = b.pv, wants = k && typeof k.p256dh === "string" && typeof k.auth === "string" && pv && typeof pv.iv === "string" && typeof pv.ct === "string";
      let r, withText = false;
      if (wants) {
        try {
          const body = await encryptPayload(k, new TextEncoder().encode(JSON.stringify({ pv, from: String(b.from || "").slice(0, 60), g: b.g ? String(b.g).slice(0, 60) : "" })));
          r = await fetch(u.href, { method: "POST", headers: { ...base, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream" }, body }); withText = r.status < 300;
        } catch (e) { r = null; }
      }
      if (!r || (r.status >= 400 && r.status !== 404 && r.status !== 410 && wants)) r = await fetch(u.href, { method: "POST", headers: { ...base, "Content-Length": "0" } });
      let detail = ""; if (r.status >= 300) { try { detail = (await r.text()).slice(0, 160); } catch (e) {} }
      return json({ status: r.status, detail, text: withText });
    } catch (e) { return json({ status: 500, error: "vapid", detail: String(e && e.message || e).slice(0, 120) }); }
  },
};
