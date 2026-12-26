/* ===== servidor: relevo + buzón temporal + directorio. Solo ve datos cifrados. ===== */
let cfg = { code: "cuchicheo", ttlH: 48, maxMsgs: 300, maxBytes: 25000000, push: { url: "", token: "", key: "" } };
const lastPing = {};
let users = {};              // id -> { id, name, surname, avatar, number, pubEnc, pubSig, at, banned }
const mail = {};             // id -> [{ env, at, size }]
const online = {};           // id -> conexión
let peer = null, closing = false, retry = 0, wake = null;
const hubId = () => "cuch-h-" + cfg.code;
const saveUsers = () => KV.set("users", users);
const timers = {};
function saveMail(id) { clearTimeout(timers[id]); timers[id] = setTimeout(() => KV.set("mail:" + id, mail[id] || []), 700); }
const saveCfg = () => KV.set("cfg", cfg);
function showErr(m) { const e = $("err"); e.textContent = m; e.hidden = false; setTimeout(() => (e.hidden = true), 7000); }
const card = (u) => ({ id: u.id, name: u.name, surname: u.surname, number: u.number, avatar: u.avatar, pubEnc: u.pubEnc, pubSig: u.pubSig });
const rnd3 = () => String(100 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900));
function newNumber() { for (;;) { const n = "+99 " + rnd3() + " " + rnd3() + " " + rnd3(); if (!Object.values(users).some((u) => u.number === n)) return n; } }
const okNumber = (n) => typeof n === "string" && /^\+99 \d{3} \d{3} \d{3}$/.test(n) && !Object.values(users).some((u) => u.number === n);
const validPub = (s) => { try { return typeof s === "string" && s.length < 200 && fromB64(s).length === 65; } catch (e) { return false; } };

/* ---------- sala ---------- */
let isOpen = false;
function setPill(on, text) { isOpen = on === true; paintRack(); $("pill").className = "pill " + (on ? "on" : "off"); $("pill-t").textContent = text; $("open").hidden = on === true; $("close").hidden = on !== true; }
async function keepAwake() { try { if (navigator.wakeLock) wake = await navigator.wakeLock.request("screen"); } catch (e) {} }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && peer && !closing) keepAwake(); });
function openServer() {
  if (frozenHub) return;
  const code = slug(CONFIG.SALA);
  if (!code) { showErr("Escribe un código para la sala."); return; }
  if (typeof Peer === "undefined") { showErr("No cargó la conexión directa. Revisa tu internet."); return; }
  cfg.code = code; saveCfg(); closing = false; retry = 0; setPill(false, "Abriendo…"); $("open").hidden = true; startPeer(); keepAwake();
}
function startPeer() {
  try { peer && peer.destroy(); } catch (e) {}
  peer = new Peer(hubId());
  peer.on("open", () => { retry = 0; setPill(true, "Abierto"); showShare(); });
  peer.on("connection", onConn);
  peer.on("disconnected", () => { if (!closing) { setPill(false, "Reconectando…"); $("open").hidden = true; setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 2000); } });
  peer.on("error", (e) => {
    if (closing) return;
    if (e.type === "unavailable-id") {
      if (retry++ < 6) { setPill(false, "Esperando que se libere el código…"); $("open").hidden = true; setTimeout(startPeer, 5000); }
      else { setPill(false, "Cerrado"); showErr("Ya hay otro servidor abierto con esta sala. Ciérralo y vuelve a intentar."); }
    } else if (["network", "server-error", "socket-error", "socket-closed"].includes(e.type)) { setPill(false, "Sin conexión, reintentando…"); $("open").hidden = true; setTimeout(startPeer, 4000); }
  });
}
function freezeApp() { frozenHub = true; closeServer(); setTimeout(() => location.reload(), 180000); }
let frozenHub = false;
function closeServer() { closing = true; try { peer && peer.destroy(); } catch (e) {} peer = null; try { wake && wake.release(); } catch (e) {} Object.keys(online).forEach((k) => delete online[k]); setPill(false, "Cerrado"); $("share").hidden = true; render(); }
function showShare() {
  const url = new URL("index.html", location.href).href;
  $("link").textContent = url; $("qr").textContent = ""; $("qr").appendChild(qrCanvas(url, 220)); $("share").hidden = false;
}
/* ---------- bloqueo de pantalla (ignora toques; se desbloquea manteniendo el candado) ---------- */
let lockT = null, lockSt = null;
function lockInfo() { const n = Object.keys(online).length; $("lock-s").textContent = (isOpen ? "Servidor activo" : "Servidor sin conexión") + " · " + n + " conectados"; $("lock").dataset.s = isOpen ? "on" : "off"; }
async function lockOn() {
  $("lock-ico").textContent = ""; $("lock-ico").append(ico("lock")); $("lock").hidden = false; lockInfo();
  clearInterval(lockSt); lockSt = setInterval(lockInfo, 2000);
  keepAwake(); try { if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); } catch (e) {}
}
function lockOff() { clearInterval(lockSt); $("lock").hidden = true; $("lock-btn").classList.remove("hold"); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} }
$("lock-on").onclick = lockOn;
const lb = $("lock-btn");
lb.addEventListener("pointerdown", (e) => { e.preventDefault(); lb.classList.add("hold"); clearTimeout(lockT); lockT = setTimeout(lockOff, 2000); });
["pointerup", "pointerleave", "pointercancel"].forEach((ev) => lb.addEventListener(ev, () => { lb.classList.remove("hold"); clearTimeout(lockT); }));
$("lock").addEventListener("contextmenu", (e) => e.preventDefault());
$("open").onclick = openServer; $("close").onclick = closeServer;
$("copy").onclick = async () => { try { await navigator.clipboard.writeText($("link").textContent); $("copy").textContent = "Copiado"; setTimeout(() => ($("copy").textContent = "Copiar enlace"), 1500); } catch (e) {} };

/* ---------- conexiones ---------- */
function onConn(conn) {
  conn._m = { id: null, authed: false, nonce: null, win: Date.now(), n: 0 };
  conn.on("open", () => { try { conn.send({ t: "info", ttlH: cfg.ttlH, vapid: pushKey() }); } catch (e) {} });
  conn.on("data", (d) => { try { handle(conn, d); } catch (e) { console.error(e); } });
  conn.on("close", () => { if (conn._m.id && online[conn._m.id] === conn) { delete online[conn._m.id]; if (users[conn._m.id]) { users[conn._m.id].seen = Date.now(); saveUsers(); } } render(); });
  conn.on("error", () => {});
}
const pushKey = () => (cfg.push && cfg.push.url && cfg.push.key) || "";
const send = (conn, o) => { try { conn.send(o); } catch (e) {} };
function flushMail(uid, conn) { (mail[uid] || []).forEach((it) => send(conn, { t: "msg", env: it.env })); }
function authed(conn, u) { conn._m.id = u.id; conn._m.authed = true; const old = online[u.id]; if (old && old !== conn) { try { old.close(); } catch (e) {} } online[u.id] = conn; pulse(); send(conn, { t: "authok", number: u.number, ttlH: cfg.ttlH, vapid: pushKey() }); flushMail(u.id, conn); render(); }
async function handle(conn, d) {
  if (!d || typeof d.t !== "string") return;
  const m = conn._m, now = Date.now();
  if (now - m.win > 10000) { m.win = now; m.n = 0; }
  if (++m.n > 80) { send(conn, { t: "err", code: "rate" }); return; }
  if (d.t === "ping") { send(conn, { t: "pong" }); return; }
  if (d.t === "register") {
    const name = clean(d.name, 30), surname = clean(d.surname, 30);
    if (!name || !surname || !validPub(d.pubEnc) || !validPub(d.pubSig)) { send(conn, { t: "err", code: "bad" }); return; }
    const id = await idFromPubSig(d.pubSig);
    if (users[id]) { send(conn, { t: "err", code: "exists" }); return; }
    const avatar = typeof d.avatar === "string" && d.avatar.length < 20000 && d.avatar.startsWith("data:image/") ? d.avatar : "";
    users[id] = { id, name, surname, avatar, number: okNumber(d.number) ? d.number : newNumber(), pubEnc: d.pubEnc, pubSig: d.pubSig, at: now };
    saveUsers(); authed(conn, users[id]); return;
  }
  if (d.t === "login") {
    const u = users[d.id];
    if (!u) { send(conn, { t: "unknown" }); return; }
    if (u.banned) { send(conn, { t: "err", code: "banned" }); return; }
    m.pending = u.id; m.nonce = rid() + rid(); send(conn, { t: "challenge", nonce: m.nonce }); return;
  }
  if (d.t === "auth") {
    const u = users[m.pending];
    if (!u || !m.nonce || !(await verifySig(u.pubSig, "login|" + m.nonce, d.sig))) { send(conn, { t: "err", code: "auth" }); return; }
    m.nonce = null; authed(conn, u); return;
  }
  if (!m.authed) return;
  const me = users[m.id];
  if (!me || me.banned) return;
  if (d.t === "upd") {
    me.name = clean(d.name, 30) || me.name; me.surname = clean(d.surname, 30) || me.surname;
    if (typeof d.avatar === "string" && d.avatar.length < 20000 && (d.avatar === "" || d.avatar.startsWith("data:image/"))) me.avatar = d.avatar;
    saveUsers(); render(); send(conn, { t: "updok" }); return;
  }
  if (d.t === "search") {
    const q = norm(String(d.q || "")), digits = q.replace(/\D/g, "");
    let list = [];
    if (q.length >= 2) {
      const isNum = /^[+\d\s-]+$/.test(q) && digits.length >= 4;
      list = Object.values(users).filter((u) => u.id !== me.id && !u.banned && (isNum ? u.number.replace(/\D/g, "").includes(digits.replace(/^99/, "")) || u.number.replace(/\D/g, "") === digits : q.split(" ").every((w) => norm(u.name + " " + u.surname).includes(w)))).slice(0, 20).map(card);
    }
    send(conn, { t: "results", rid: d.rid, list }); return;
  }
  if (d.t === "users") {
    const ids = Array.isArray(d.ids) ? d.ids.slice(0, 50) : [];
    send(conn, { t: "users", rid: d.rid, list: ids.map((i) => users[i]).filter((u) => u && !u.banned).map(card) }); return;
  }
  if (d.t === "presence") { const ids = Array.isArray(d.ids) ? d.ids.slice(0, 60) : []; send(conn, { t: "presence", rid: d.rid, list: ids.filter((i) => { const c = online[i], u = users[i]; return c && u && !u.hide && !(c._m && c._m.away); }) }); return; }
  if (d.t === "pubput") { const s = d.b ? JSON.stringify(d.b) : ""; if (!s || s.length > 3300000) return; pubs[m.id] = d.b; KV.set("pub:" + m.id, d.b); return; }
  if (d.t === "pubdel") { pubs[m.id] = null; KV.set("pub:" + m.id, null); return; }
  if (d.t === "pubget") { const id = String(d.id || "").slice(0, 40); (async () => { let b = pubs[id]; if (b === undefined) { b = (await KV.get("pub:" + id)) || null; pubs[id] = b; } send(conn, { t: "pubget", rid: d.rid, list: b ? [b] : [] }); })(); return; }
  /* musica y videos publicos: metadatos en un indice, el archivo aparte; el feed no lleva los datos pesados */
  if (d.t === "mlist") { send(conn, { t: "mlist", rid: d.rid, list: medMeta.filter((x) => x.uid === m.id && x.kind !== "song").map((x) => x.id) }); return; }
  /* canciones completas: el archivo llega cifrado (el servidor no puede oirlo), en trozos, y se guarda aparte */
  if (d.t === "blist") { send(conn, { t: "blist", rid: d.rid, list: medMeta.filter((x) => x.uid === m.id && x.kind === "song").map((x) => ({ id: x.id, done: !!x.done, pub: !!x.pub })) }); return; }
  if (d.t === "bput") {
    const id = String(d.id || ""), i = d.i | 0, n = d.n | 0;
    if (!id || id.length > 40 || n < 1 || n > 16 || i < 0 || i >= n || typeof d.d !== "string" || d.d.length > 700000) { send(conn, { t: "bput", rid: d.rid, list: [0] }); return; }
    let x = medMeta.find((y) => y.uid === m.id && y.id === id);
    if (i === 0) {
      const mt = d.meta || {}; if (!["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/aac", "audio/x-m4a"].includes(mt.mime)) { send(conn, { t: "bput", rid: d.rid, list: [0] }); return; }
      if (!x && medMeta.filter((y) => y.uid === m.id && y.kind === "song").length >= 20) { send(conn, { t: "bput", rid: d.rid, list: [0] }); return; }
      const u = users[m.id], meta = { uid: m.id, id, kind: "song", ts: x ? x.ts : Date.now(), name: String(mt.name || "").slice(0, 60), text: String(mt.text || "").slice(0, 60), dur: Math.min(+mt.dur || 0, 1800), mime: mt.mime, n, done: false, pub: false, an: u ? (u.name + " " + (u.surname || "")).trim() : "" };
      if (x) Object.assign(x, meta); else { x = meta; medMeta.push(x); while (medMeta.length > 200) medDrop(medMeta.shift()); }
    }
    if (!x || x.done || x.n !== n) { send(conn, { t: "bput", rid: d.rid, list: [x && x.done ? 1 : 0] }); return; }
    KV.set("blob:" + m.id + ":" + id + ":" + i, d.d);
    if (i === n - 1) { x.done = true; KV.set("medmeta", medMeta); }
    send(conn, { t: "bput", rid: d.rid, list: [1] }); return;
  }
  if (d.t === "bpub") { const x = medMeta.find((y) => y.uid === m.id && y.id === d.id && y.kind === "song"); if (x) { x.pub = !!d.pub; x.mk = x.pub && typeof d.mk === "string" && d.mk.length < 60 ? d.mk : ""; if (!x.pub) delete x.mk; KV.set("medmeta", medMeta); } return; }
  if (d.t === "bget") { (async () => { const uid = String(d.uid || "").slice(0, 40), id = String(d.id || "").slice(0, 40), x = medMeta.find((y) => y.uid === uid && y.id === id && y.kind === "song" && y.done); const c = x ? await KV.get("blob:" + uid + ":" + id + ":" + (d.i | 0)) : null; send(conn, { t: "bget", rid: d.rid, list: c ? [{ d: c, n: x.n }] : [] }); })(); return; }
  if (d.t === "mput") {
    const it = d.it || {}, song = it.kind === "song", clip = it.kind === "clip";
    if ((!song && !clip) || typeof it.id !== "string" || it.id.length > 40 || typeof it.data !== "string" || it.data.length > (song ? 720000 : 1700000) || String(it.poster || "").length > 60000) return;
    if (!(song ? ["audio/webm", "audio/ogg", "audio/mp4"] : ["video/webm", "video/mp4"]).includes(it.mime)) return;
    const mine = medMeta.filter((x) => x.uid === m.id); if (mine.some((x) => x.id === it.id)) return; if (mine.filter((x) => x.kind === it.kind).length >= (song ? 30 : 15)) return;
    const u = users[m.id], meta = { uid: m.id, id: it.id, kind: it.kind, ts: Date.now(), name: String(it.name || "").slice(0, 60), text: String(it.text || "").slice(0, 60), dur: Math.min(+it.dur || 0, 120), poster: String(it.poster || ""), an: u ? (u.name + " " + (u.surname || "")).trim() : "" };
    KV.set("med:" + m.id + ":" + it.id, { id: it.id, kind: it.kind, mime: it.mime, data: it.data, poster: meta.poster, dur: meta.dur, name: meta.name, text: meta.text, ts: meta.ts });
    medMeta.push(meta); while (medMeta.length > 200) medDrop(medMeta.shift());
    KV.set("medmeta", medMeta); return;
  }
  if (d.t === "mdel") { const i = medMeta.findIndex((x) => x.uid === m.id && x.id === d.id); if (i >= 0) { medDrop(medMeta[i]); medMeta.splice(i, 1); KV.set("medmeta", medMeta); } return; }
  if (d.t === "mfeed") { const k = d.kind === "clip" ? "clip" : "song"; send(conn, { t: "mfeed", rid: d.rid, list: medMeta.filter((x) => x.kind === k && (k === "clip" || (x.pub && x.done))).slice(-40).reverse() }); return; }
  if (d.t === "mget") { (async () => { const it = await KV.get("med:" + String(d.uid || "").slice(0, 40) + ":" + String(d.id || "").slice(0, 40)); send(conn, { t: "mget", rid: d.rid, list: it ? [it] : [] }); })(); return; }
  if (d.t === "vis") { me.hide = !!d.hide; saveUsers(); return; }
  if (d.t === "away") { m.away = !!d.v; if (d.v && users[m.id]) { users[m.id].seen = Date.now(); saveUsers(); } return; }
  if (d.t === "mutes") { if (users[m.id]) { users[m.id].mutes = Array.isArray(d.list) ? d.list.slice(0, 300).map((x) => String(x).slice(0, 60)) : []; saveUsers(); } return; }
  if (d.t === "seen") { const ids = Array.isArray(d.ids) ? d.ids.slice(0, 60) : []; send(conn, { t: "seen", rid: d.rid, list: ids.map((i) => users[i]).filter((u) => u && !u.hide && !u.banned && u.seen).map((u) => ({ id: u.id, ts: u.seen })) }); return; }
  if (d.t === "ack") {
    const ids = Array.isArray(d.ids) ? d.ids : [];
    if (mail[me.id]) { mail[me.id] = mail[me.id].filter((it) => !ids.includes(it.env.id)); saveMail(me.id); render(); }
    return;
  }
  if (d.t === "push") {
    const u = users[me.id]; if (!u) return;
    const s = d.sub;
    if (s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1200) u.push = { endpoint: s.endpoint, keys: s.keys && typeof s.keys.p256dh === "string" && typeof s.keys.auth === "string" && s.keys.p256dh.length < 130 && s.keys.auth.length < 40 ? { p256dh: s.keys.p256dh, auth: s.keys.auth } : undefined }; else delete u.push;
    saveUsers(); render(); return;
  }
  if (d.t === "send") {
    pulse();
    const e = d.env;
    if (!e || typeof e.id !== "string" || e.id.length > 40 || e.from !== me.id || !Array.isArray(e.to) || e.to.length > 100 || typeof e.ct !== "string" || e.ct.length > 2300000 || typeof e.iv !== "string" || typeof e.sig !== "string") { send(conn, { t: "err", code: "bad", id: e && e.id }); return; }
    if (e.pv && !(e.pv.iv && e.pv.ct && String(e.pv.iv).length < 40 && String(e.pv.ct).length < 700)) delete e.pv;
    const size = e.ct.length + 300, miss = [];
    for (const uid of e.to) {
      const u = users[uid];
      if (!u || u.banned) { miss.push(uid); continue; }
      const c = online[uid];
      if (e.eph) { if (c) send(c, { t: "msg", env: e }); continue; }
      const box = (mail[uid] = mail[uid] || []);
      if (!box.some((it) => it.env.id === e.id)) {
        box.push({ env: e, at: now, size });
        let total = box.reduce((a, it) => a + it.size, 0);
        while (box.length > cfg.maxMsgs || total > cfg.maxBytes) { total -= box.shift().size; }
        saveMail(uid);
      }
      const quiet = (users[uid].mutes || []).includes(e.g ? "g:" + e.g : e.from);
      if (c) { send(c, { t: "msg", env: e }); if (e.n && !quiet) setTimeout(() => { if ((mail[uid] || []).some((it) => it.env.id === e.id)) ping(uid, false, e); }, 6000); } else if (e.n && !quiet) ping(uid, false, e);
    }
    send(conn, { t: "sent", id: e.id, miss }); render(); return;
  }
}

/* ---------- caducidad del buzón ---------- */
function purge(all) {
  const lim = all ? Infinity : Date.now() - cfg.ttlH * 3600e3, exp = {};
  for (const uid in mail) {
    const keep = [];
    for (const it of mail[uid]) { if (it.at < lim) (exp[it.env.from] = exp[it.env.from] || []).push(it.env.id); else keep.push(it); }
    if (keep.length !== mail[uid].length) { mail[uid] = keep; saveMail(uid); }
  }
  for (const s in exp) if (online[s]) send(online[s], { t: "expired", ids: exp[s] });
  render();
}
setInterval(() => purge(false), 60000);


/* ---------- torres de servidores (visual): cada unidad = 25 usuarios conectados ---------- */
const PER = 25, RACKS = 10, UNITS = 6;
function paintRack() {
  const box = $("rack"); if (!box) return;
  const n = Object.keys(online).length, total = RACKS * UNITS * PER;
  const need = isOpen ? Math.min(RACKS * UNITS, Math.max(1, Math.ceil(n / PER))) : 0;
  const racks = RACKS;
  let out = "";
  for (let r = 0; r < racks; r++) {
    let u = "";
    for (let i = 0; i < UNITS; i++) {
      const k = r * UNITS + i, load = Math.max(0, Math.min(PER, n - k * PER)), y = 14 + i * 34;
      const state = !isOpen ? "off" : k < need ? "on" : "idle";
      u += '<g class="unit ' + state + '" data-k="' + k + '">' +
        '<rect x="12" y="' + y + '" width="116" height="28" rx="3" class="u-body"/>' +
        '<circle cx="26" cy="' + (y + 14) + '" r="5" class="led"/>' +
        '<circle cx="42" cy="' + (y + 14) + '" r="3.5" class="act"/>' +
        '<rect x="56" y="' + (y + 10) + '" width="62" height="8" rx="2" class="u-slot"/>' +
        '<rect x="56" y="' + (y + 10) + '" width="' + (62 * load / PER).toFixed(1) + '" height="8" rx="2" class="u-fill"/>' +
        '<text x="123" y="' + (y + 23) + '" text-anchor="end" class="u-txt">' + (state === "on" ? load : "") + '</text></g>';
    }
    out += '<svg viewBox="0 0 140 ' + (UNITS * 34 + 22) + '" class="rk" role="img" aria-label="Torre ' + (r + 1) + '"><rect x="2" y="2" width="136" height="' + (UNITS * 34 + 18) + '" rx="6" class="rk-frame"/>' + u + '</svg>';
  }
  box.innerHTML = out;
  $("rack-cap").textContent = !isOpen ? "Servidor cerrado: todas las unidades apagadas." :
    n + " conectados · " + need + (need === 1 ? " unidad en servicio" : " unidades en servicio") + (n > total ? " · sobrepasa la referencia de " + total : "");
}
let flashT = null;
function pulse() {
  const b = $("rack"); if (!b) return;
  const on = b.querySelectorAll(".unit.on"); if (!on.length) return;
  const el = on[Math.floor(Math.random() * on.length)]; el.classList.add("flash");
  clearTimeout(flashT); flashT = setTimeout(() => b.querySelectorAll(".flash").forEach((x) => x.classList.remove("flash")), 220);
}

/* ---------- avisos push: solo se manda un ping vacio a la funcion de Cloudflare ---------- */
async function ping(uid, force, env) {
  const u = users[uid], p = cfg.push;
  const lk = uid + "|" + (env ? env.g || env.from : "");
  if (!u || !u.push || !p || !p.url || (!force && Date.now() - (lastPing[lk] || 0) < 8000)) return null;
  lastPing[lk] = Date.now();
  let res = { ok: false, why: "" };
  try {
    const r = await fetch(p.url, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, p.token ? { Authorization: "Bearer " + p.token } : {}), body: JSON.stringify({ endpoint: u.push.endpoint, keys: u.push.keys, pv: env && env.pv, from: env && env.from, g: env && env.g, id: env && env.id }) });
    const j = await r.json().catch(() => ({}));
    if (j.status === 404 || j.status === 410) { delete u.push; saveUsers(); render(); }
    const st = j.status || r.status; res = { ok: r.ok && st < 300, status: st, why: pushWhy(st, j) };
  } catch (e) { res = { ok: false, status: 0, why: "La función no respondió. Casi siempre es porque falló por dentro (claves VAPID mal pegadas) o con código viejo. Pega el worker.js nuevo, revisa las dos claves y vuelve a tocar Conectar." }; }
  if (!res.ok && !force && (!res.status || res.status >= 500 || res.status === 429)) { await new Promise((r) => setTimeout(r, 4000)); delete lastPing[lk]; pushStat.retry = (pushStat.retry || 0) + 1; return ping(uid, true, env); }
  pushStat.sent++; if (!res.ok) { pushStat.fail++; pushStat.last = res; } else pushStat.last = null;
  paintPush(); return res;
}
function pushWhy(st, j) {
  const d = j && j.detail ? " (" + String(j.detail).slice(0, 80) + ")" : "";
  if (st < 300) return "";
  if (j && j.error === "vapid") return "La función no pudo firmar el aviso: VAPID_PRIVATE no corresponde a VAPID_PUBLIC o está mal pegada. Genera claves nuevas aquí y pégalas las dos en la función." + d;
  if (st === 401 && j && j.error === "token") return "El token de la función no coincide.";
  if (st === 401 || st === 403) return "El servicio de avisos rechazó las claves (" + st + "). Las claves VAPID_PUBLIC y VAPID_PRIVATE de la función no son un par, o ese teléfono se suscribió con otra clave. Abre la app en ese teléfono para que se suscriba de nuevo." + d;
  if (st === 400) return "El servicio de avisos rechazó la petición (400)." + d;
  if (st === 404 || st === 410) return "Ese teléfono ya no tiene avisos activos. Debe abrir la app y aceptar las notificaciones.";
  if (st === 413 || st === 429) return "Demasiados avisos seguidos (" + st + "). Se reintenta solo.";
  return "Respuesta " + st + " del servicio de avisos." + d;
}
const pubs = {}; let medMeta = [];
function medDrop(o) { if (o.kind === "song") for (let i = 0; i < (o.n || 0); i++) KV.set("blob:" + o.uid + ":" + o.id + ":" + i, null); else KV.set("med:" + o.uid + ":" + o.id, null); }
const pushStat = { sent: 0, fail: 0, last: null };
function paintPush() {
  const p = cfg.push || {}, n = Object.values(users).filter((u) => u.push).length;
  if (!$("pk-st")) return;
  $("pk-st").textContent = (p.url && p.key ? "Conectado a la función. " : "Sin conectar. ") + n + " dispositivo(s) con avisos · enviados " + pushStat.sent + ", fallidos " + pushStat.fail + (pushStat.last ? ". Último fallo: " + pushStat.last.why : "");
}
async function genVapid() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const pub = b64u(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey))), jwk = await crypto.subtle.exportKey("jwk", k.privateKey);
  $("pk-out").textContent = "VAPID_PUBLIC\n" + pub + "\n\nVAPID_PRIVATE\n" + jwk.d; $("pk-out").hidden = false;
}
$("pk-gen").onclick = genVapid;
$("pk-test").onclick = async () => {
  const ids = Object.keys(users).filter((i) => users[i].push); if (!cfg.push || !cfg.push.url) { $("pk-st").textContent = "Primero conecta la función."; return; }
  if (!ids.length) { $("pk-st").textContent = "Ningún teléfono tiene avisos activos. Abre la app en el teléfono y acepta las notificaciones."; return; }
  $("pk-st").textContent = "Enviando aviso de prueba…"; let ok = 0, last = "";
  for (const i of ids) { const r = await ping(i, true); if (r && r.ok) ok++; else if (r) last = r.why; }
  $("pk-st").textContent = "Prueba: " + ok + " de " + ids.length + " avisos aceptados." + (last ? " " + last : ok ? " Si el teléfono tiene la app cerrada, debe sonar." : "");
};
$("pk-url").value = (cfg.push && cfg.push.url) || ""; $("pk-token").value = (cfg.push && cfg.push.token) || "";
$("pk-save").onclick = async () => {
  const url = $("pk-url").value.trim(), token = $("pk-token").value.trim();
  if (!url) { cfg.push = { url: "", token: "", key: "" }; saveCfg(); paintPush(); return; }
  try {
    const r = await fetch(url); const j = await r.json();
    if (!j.key) throw new Error("sin clave");
    if (j.check && j.check !== "ok") throw new Error("claves");
    const t = await fetch(url, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: "{}" });
    if (t.status === 401) throw new Error("token");
    cfg.push = { url, token, key: j.key }; saveCfg(); $("pk-st").textContent = "Conectado a la función."; paintPush();
  } catch (e) { showErr(String(e.message) === "claves" ? "La función tiene las claves VAPID mal: la privada no corresponde a la pública o está mal pegada. Genera claves nuevas con el botón, pega las dos en la función y publícala." : String(e.message) === "token" ? "La función respondió que el token no coincide." : "No pude conectar con esa dirección. Revisa que la función esté publicada y tenga VAPID_PUBLIC."); }
};

/* ---------- panel ---------- */
function render() {
  paintRack(); paintPush();
  const us = Object.values(users);
  $("st-users").textContent = us.length; $("st-online").textContent = Object.keys(online).length;
  let n = 0, bytes = 0; for (const k in mail) for (const it of mail[k]) { n++; bytes += it.size; }
  $("st-mail").textContent = n; $("st-size").textContent = fmtSize(bytes);
  $("users-empty").hidden = us.length > 0;
  const box = $("users"); box.textContent = "";
  us.sort((a, b) => a.at - b.at).forEach((u) => {
    const pend = (mail[u.id] || []).length;
    box.append(h("div", { class: "kv", style: "align-items:center;padding:6px 0;border-bottom:1px solid var(--line)" },
      h("span", { style: "min-width:0" }, h("b", { style: "text-align:left;display:block" }, h("i", { class: "dot" + (online[u.id] ? " on" : "") }), u.name + " " + u.surname), h("span", { class: "hint" }, u.number + (pend ? " · " + pend + " en espera" : "") + (u.banned ? " · bloqueado" : ""))),
      h("span", { style: "display:flex;gap:6px;flex:0 0 auto" },
        h("button", { class: "btn ghost", style: "width:auto;padding:6px 10px", onclick: () => { u.banned = !u.banned; if (u.banned && online[u.id]) { try { online[u.id].close(); } catch (e) {} } saveUsers(); render(); } }, u.banned ? "Desbloquear" : "Bloquear"),
        h("button", { class: "btn danger", style: "width:auto;padding:6px 10px", onclick: (ev) => confirmTwice(ev.currentTarget, "¿Seguro?", () => { delete users[u.id]; delete mail[u.id]; KV.set("mail:" + u.id, null); saveUsers(); render(); }) }, "Quitar"))));
  });
}
function confirmTwice(btn, text, fn) {
  if (btn.dataset.sure) { fn(); return; }
  const old = btn.textContent; btn.dataset.sure = "1"; btn.textContent = text;
  setTimeout(() => { delete btn.dataset.sure; btn.textContent = old; }, 3000);
}
$("ttl").onchange = () => { cfg.ttlH = +$("ttl").value; saveCfg(); };
$("maxmsgs").onchange = () => { cfg.maxMsgs = +$("maxmsgs").value; saveCfg(); };
$("purge").onclick = (e) => confirmTwice(e.currentTarget, "Toca otra vez para vaciar", () => { purge(true); $("purge").textContent = "Vaciar el buzón ahora"; delete $("purge").dataset.sure; });
$("wipe").onclick = (e) => confirmTwice(e.currentTarget, "Toca otra vez para borrar todo", async () => {
  for (const k of Object.keys(mail)) { KV.set("mail:" + k, null); delete mail[k]; }
  users = {}; saveUsers(); render(); $("wipe").textContent = "Borrar todo (usuarios y mensajes)"; delete $("wipe").dataset.sure;
});
setInterval(render, 5000);

/* ---------- inicio ---------- */
(async function () {
  await KV.open("cuchicheo-servidor");
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  const c = await KV.get("cfg"); if (c) cfg = Object.assign(cfg, c);
  if (!cfg.push) cfg.push = { url: "", token: "", key: "" }; $("pk-url").value = cfg.push.url || ""; $("pk-token").value = cfg.push.token || "";
  if (ZP_OLD && (await KV.get("migrated"))) { movedHub(); return; }
  users = (await KV.get("users")) || {};
  medMeta = (await KV.get("medmeta")) || [];
  for (const id of Object.keys(users)) mail[id] = (await KV.get("mail:" + id)) || [];
  cfg.code = slug(CONFIG.SALA); $("ttl").value = String(cfg.ttlH); $("maxmsgs").value = String(cfg.maxMsgs);
  setPill(false, "Cerrado"); render(); purge(false);
  if (!KV.ok()) showErr("Este navegador no deja guardar datos. No cierres ni recargues la página.");
  if (!ZP_OLD && !Object.keys(users).length) { const p = $("mig-panel"); p.hidden = false; p.append(migrateButton("Traer los datos del servidor anterior", "servidor", () => location.reload(), true)); return; }
  /* se abre solo al cargar la pagina; espera a que cargue PeerJS */
  for (let i = 0; i < 40 && typeof Peer === "undefined"; i++) await new Promise((r) => setTimeout(r, 500));
  if (!peer && !closing) openServer();
})();

/* ---------- QR del enlace de la sala ---------- */
function qrCanvas(text, px) {
  const q = new QRCodeLib.QRCode(-1, QRCodeLib.ECL.M); q.addData(unescape(encodeURIComponent(text))); q.make();
  const n = q.getModuleCount(), quiet = 3, cell = Math.max(2, Math.floor(px / (n + quiet * 2))), size = cell * (n + quiet * 2);
  const c = document.createElement("canvas"); c.width = c.height = size; c.style.cssText = "max-width:100%;height:auto;border-radius:12px";
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.fillStyle = "#0b1f1b";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + quiet) * cell, (r + quiet) * cell, cell, cell);
  return c;
}

function movedHub() {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = true));
  document.body.append(h("div", { class: "view on", style: "display:grid;place-items:center;text-align:center;padding:24px" }, h("div", { style: "display:grid;gap:12px;justify-items:center;max-width:340px" },
    h("h1", { style: "margin:0;font-size:1.3rem" }, "Este servidor se mudó"), h("p", { class: "hint" }, "Ábrelo en la nueva dirección:"), h("div", { class: "panel mono", style: "font-size:.85rem;word-break:break-all" }, ZP.nuevo + "/servidor.html"),
    h("button", { class: "btn", type: "button", onclick: () => { location.href = ZP.nuevo + "/servidor.html"; } }, "Abrir"))));
}
