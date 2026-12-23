/* ===== utilidades comunes ===== */
const $ = (id) => document.getElementById(id);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat(2)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n || 40);
const norm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const slug = (s) => norm(s).replace(/[^a-z0-9]/g, "").slice(0, 40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = () => { const b = new Uint8Array(9); crypto.getRandomValues(b); return Array.from(b).map((x) => ("0" + x.toString(16)).slice(-2)).join(""); };

/* Guardado en IndexedDB; si falla, queda en memoria mientras la página esté abierta */
const KV = (function () {
  let db = null; const mem = {};
  return {
    open(name) {
      return new Promise((res) => {
        try {
          const r = indexedDB.open(name, 1);
          r.onupgradeneeded = () => r.result.createObjectStore("kv");
          r.onsuccess = () => { db = r.result; res(true); };
          r.onerror = r.onblocked = () => res(false);
        } catch (e) { res(false); }
      });
    },
    get(k) {
      return new Promise((res) => {
        if (!db) { res(mem[k] == null ? null : mem[k]); return; }
        try { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result == null ? null : q.result); q.onerror = () => res(null); }
        catch (e) { res(null); }
      });
    },
    set(k, v) {
      mem[k] = v;
      if (!db) return Promise.resolve();
      return new Promise((res) => {
        try {
          const t = db.transaction("kv", "readwrite"), s = t.objectStore("kv");
          if (v == null) s.delete(k); else s.put(v, k);
          t.oncomplete = t.onerror = t.onabort = () => res();
        } catch (e) { res(); }
      });
    },
    ok() { return !!db; }
  };
})();

/* ===== cifrado (WebCrypto) ===== */
const TE = new TextEncoder(), TD = new TextDecoder();
function toB64(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s) { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => ("0" + b.toString(16)).slice(-2)).join("");
const idFromPubSig = async (pubSigB64) => hex(await crypto.subtle.digest("SHA-256", fromB64(pubSigB64))).slice(0, 16);
async function genIdentity() {
  const enc = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const sig = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const pubEnc = toB64(await crypto.subtle.exportKey("raw", enc.publicKey)), pubSig = toB64(await crypto.subtle.exportKey("raw", sig.publicKey));
  return { keys: { encPriv: enc.privateKey, sigPriv: sig.privateKey }, pubEnc, pubSig, id: await idFromPubSig(pubSig) };
}
const ECDSA = { name: "ECDSA", hash: "SHA-256" };
const sigPubCache = {}, pairCache = {}, groupCache = {};
async function verifySig(pubSigB64, text, sigB64) {
  try {
    const k = sigPubCache[pubSigB64] || (sigPubCache[pubSigB64] = await crypto.subtle.importKey("raw", fromB64(pubSigB64), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]));
    return await crypto.subtle.verify(ECDSA, k, fromB64(sigB64), TE.encode(text));
  } catch (e) { return false; }
}
const signText = async (sigPriv, text) => toB64(await crypto.subtle.sign(ECDSA, sigPriv, TE.encode(text)));
async function pairKey(encPriv, otherPubEncB64) {
  if (pairCache[otherPubEncB64]) return pairCache[otherPubEncB64];
  const pub = await crypto.subtle.importKey("raw", fromB64(otherPubEncB64), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, encPriv, 256);
  const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: TE.encode("cuchicheo1"), info: TE.encode("pair") }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return (pairCache[otherPubEncB64] = key);
}
async function groupKeyFrom(b64) {
  return groupCache[b64] || (groupCache[b64] = await crypto.subtle.importKey("raw", fromB64(b64), "AES-GCM", false, ["encrypt", "decrypt"]));
}
const newGroupKeyB64 = () => toB64(crypto.getRandomValues(new Uint8Array(32)));
async function aesEnc(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, TE.encode(JSON.stringify(obj)));
  return { iv: toB64(iv), ct: toB64(ct) };
}
async function aesDec(key, iv, ct) { return JSON.parse(TD.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) }, key, fromB64(ct)))); }
const sigText = (e) => [e.id, e.from, e.ts, e.g || "", e.iv, e.ct].join("|");

/* ===== imágenes ===== */
function resizeImage(file, max, q, crop) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      let w = img.width, hh = img.height, sx = 0, sy = 0, sw = w, sh = hh, cw, ch;
      if (crop) {
        cw = crop.w; ch = crop.h; const r = cw / ch;
        if (w / hh > r) { sw = hh * r; sx = (w - sw) / 2; } else { sh = w / r; sy = (hh - sh) / 2; }
      } else { const s = Math.min(1, max / Math.max(w, hh)); cw = Math.round(w * s); ch = Math.round(hh * s); }
      const c = document.createElement("canvas"); c.width = cw; c.height = ch;
      c.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch); URL.revokeObjectURL(url);
      res({ dataUrl: c.toDataURL("image/jpeg", q), w: cw, h: ch });
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("imagen")); };
    img.src = url;
  });
}
const fmtSize = (n) => (n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB");
const pad2 = (n) => String(n).padStart(2, "0");
const fmtHM = (ts) => { const d = new Date(ts); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); };
function fmtDay(ts) {
  const d = new Date(ts), t = new Date(), y = new Date(Date.now() - 86400000);
  if (d.toDateString() === t.toDateString()) return "Hoy"; if (d.toDateString() === y.toDateString()) return "Ayer";
  return d.toLocaleDateString("es", { day: "numeric", month: "long", year: d.getFullYear() === t.getFullYear() ? undefined : "numeric" });
}
const COLORS = ["#e17076", "#eda86c", "#a695e7", "#7bc862", "#6ec9cb", "#65aadd", "#ee7aae"];
const colorOf = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return COLORS[x % COLORS.length]; };
const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 17-3-7z"/></svg>', clip: '<svg viewBox="0 0 24 24"><path d="M20 11l-8 8a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/></svg>', pen: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1 11-11-3-3L5 16z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>', check2: '<svg viewBox="0 0 28 24"><path d="M2 12.5l4.5 4.5L16 7.5M11.5 15.5l1.5 1.5L23 7.5"/></svg>', clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>', alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.5"/></svg>', image: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>', file: '<svg viewBox="0 0 24 24"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-8-4.9-8-11a4.5 4.5 0 0 1 8-2.8 4.5 4.5 0 0 1 8 2.8c0 6.1-8 11-8 11z"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5"/></svg>',
  sticker: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9l-6 7H6a2 2 0 0 1-2-2zM20 14h-4a2 2 0 0 0-2 2v5M9 9v1M15 9v1M9 14c1.5 1.5 4 1.5 5.5 0"/></svg>', down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>', speaker: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>', pin: '<svg viewBox="0 0 24 24"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>', work: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M3 13h18"/></svg>', school: '<svg viewBox="0 0 24 24"><path d="M2 9l10-5 10 5-10 5zM6 11.5V17c3 2.5 9 2.5 12 0v-5.5"/></svg>', cake: '<svg viewBox="0 0 24 24"><path d="M4 21v-8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8zM4 16c2 1.5 4 1.5 8 0s6-1.5 8 0M12 11V7M12 4v1"/></svg>', phone: '<svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>', video: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10l7-4v12l-7-4z"/></svg>', micoff: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M3 3l18 18"/></svg>', videooff: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10l7-4v12l-7-4zM3 3l18 18"/></svg>', flip: '<svg viewBox="0 0 24 24"><path d="M4 4v5h5M20 20v-5h-5M5.6 15a8 8 0 0 0 13.5 2M18.4 9A8 8 0 0 0 4.9 7"/></svg>', plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>', mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>', trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>', play: '<svg viewBox="0 0 24 24" class="fillic"><path d="M8 5l11 7-11 7z"/></svg>', pause: '<svg viewBox="0 0 24 24" class="fillic"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>', lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>', bell: '<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg>', user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/></svg>', group: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c1-5 11-5 12 0M15 15c3-1 6 1 6 5"/></svg>'
};
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const icon = (n) => { const s = document.createElement("span"); s.innerHTML = ICON[n]; return s.firstChild; };
const ico = (n) => { const s = document.createElement("span"); s.className = "ico"; s.innerHTML = ICON[n]; return s; };
