/* ===== app de chat: estado, red y mensajes ===== */
const S = {
  me: null, keys: null, contacts: {}, chats: {}, groups: {}, outbox: [],
  peer: null, peerOpen: false, hub: null, hubOk: false, hubBusy: false, lastPong: 0,
  directs: {}, directFail: {}, typing: {}, reqs: {}, parked: [], room: "", ttlH: 48,
  view: "", param: null, ui: {}, draft: null
};
const msgsCache = {};
const TTL = () => S.ttlH * 3600e3;
const persist = {
  me: () => KV.set("me", S.me), contacts: () => KV.set("contacts", S.contacts), chats: () => KV.set("chats", S.chats),
  groups: () => KV.set("groups", S.groups), outbox: () => KV.set("outbox", S.outbox), msgs: (cid) => KV.set("m:" + cid, msgsCache[cid] || [])
};
const getMsgs = (cid) => (msgsCache[cid] = msgsCache[cid] || []);
const fullName = (c) => (c ? (c.name + " " + c.surname).trim() : "Desconocido");
const cardOf = (c) => ({ id: c.id, name: c.name, surname: c.surname, number: c.number || "", avatar: c.avatar || "", pubEnc: c.pubEnc, pubSig: c.pubSig });

/* ---------- contactos y chats ---------- */
async function ensureContact(cd, extra) {
  if (!cd || !cd.id || !validB64(cd.pubEnc) || !validB64(cd.pubSig)) return null;
  const ex = S.contacts[cd.id];
  if (ex) {
    if (ex.pubSig !== cd.pubSig || ex.pubEnc !== cd.pubEnc) return ex;          // se conserva la primera clave
    ex.name = clean(cd.name, 30) || ex.name; ex.surname = clean(cd.surname, 30) || ex.surname; if (cd.number) ex.number = cd.number; if (cd.avatar !== undefined && String(cd.avatar).length < 20000) ex.avatar = cd.avatar;
    return ex;
  }
  if ((await idFromPubSig(cd.pubSig)) !== cd.id) return null;                    // la clave debe corresponder al id
  const c = Object.assign(cardOf(cd), { name: clean(cd.name, 30), surname: clean(cd.surname, 30), avatar: String(cd.avatar || "").length < 20000 ? cd.avatar || "" : "" }, extra || {});
  S.contacts[c.id] = c; persist.contacts(); return c;
}
function validB64(s) { try { return typeof s === "string" && s.length < 200 && fromB64(s).length === 65; } catch (e) { return false; } }
function ensureChat(cid) {
  if (cid[0] === "u" && S.contacts[cid.slice(2)] && S.contacts[cid.slice(2)].vis) { delete S.contacts[cid.slice(2)].vis; persist.contacts(); }
  if (!S.chats[cid]) { S.chats[cid] = { id: cid, type: cid[0], ts: Date.now(), unread: 0, last: null }; persist.chats(); }
  return S.chats[cid];
}
const chatKeyOf = (cid) => cid.slice(2);
const recipientsOf = (cid) => cid[0] === "u" ? [chatKeyOf(cid)] : (S.groups[chatKeyOf(cid)] ? S.groups[chatKeyOf(cid)].members.map((m) => m.id).filter((i) => i !== S.me.id) : []);
function previewOf(m) {
  const who = m.mine ? "Tú: " : "";
  if (m.tmp) return who + (m.k === "img" ? "Foto temporal" : m.k === "voice" ? "Audio temporal" : m.k === "video" ? "Video temporal" : "Mensaje temporal");
  if (m.k === "video") return who + "Video";
  if (m.k === "loc") return who + "Ubicación";
  if (m.k === "share") return who + "Publicación compartida";
  if (m.k === "img") return who + "Foto" + (m.text ? " " + m.text : ""); if (m.k === "file") return who + (m.name || "Archivo"); if (m.k === "call") return m.text; if (m.k === "sticker") return who + "Sticker"; if (m.k === "voice") return who + "Mensaje de voz (" + Voice.fmt(m.dur || 0) + ")"; if (m.k === "sys") return m.text; return who + m.text;
}
function pushMsg(cid, m) {
  if (S.tomb && S.tomb.has(m.id)) return false;
  const list = getMsgs(cid); if (list.some((x) => x.id === m.id)) return false;
  list.push(m); const ch = ensureChat(cid); ch.ts = m.ts; ch.last = { text: previewOf(m), ts: m.ts, mine: !!m.mine, ic: m.tmp ? "timer" : icOf(m) };
  persist.msgs(cid); persist.chats(); return true;
}
function sysMsg(cid, text) { pushMsg(cid, { id: "s" + rid(), k: "sys", text, ts: Date.now(), mine: false, from: "" }); }

/* ---------- sobres cifrados ---------- */
/* texto corto del aviso; viaja cifrado con la misma clave del chat, solo el telefono del destinatario puede leerlo */
function pvText(p) {
  if (p.k === "ring") return "Llamada entrante"; if (p.k === "ginv") return "Te añadieron a un grupo";
  const t = previewOf(Object.assign({}, p, { mine: false })); return t ? String(t).slice(0, 110) : "";
}
async function buildEnv(cid, payload, eph) {
  const to = recipientsOf(cid), id = rid(), ts = Date.now();
  let key;
  if (cid[0] === "u") { const c = S.contacts[chatKeyOf(cid)]; if (!c) throw new Error("sin contacto"); key = await pairKey(S.keys.encPriv, c.pubEnc); }
  else { const g = S.groups[chatKeyOf(cid)]; if (!g) throw new Error("sin grupo"); key = await groupKeyFrom(g.key); }
  const { iv, ct } = await aesEnc(key, payload);
  const env = { id, from: S.me.id, to, ts, iv, ct }; if (cid[0] === "g") env.g = chatKeyOf(cid); if (eph) env.eph = 1; else if (payload && ["text", "img", "file", "voice", "video", "loc", "share", "sticker", "ginv", "ring"].includes(payload.k)) env.n = 1;
  if (env.n) { const t = pvText(payload); if (t) env.pv = await aesEnc(key, { t }); }
  env.sig = await signText(S.keys.sigPriv, sigText(env)); return env;
}
function queue(env, cid, isMsg) {
  S.outbox.push({ env, mid: env.id, cid, at: Date.now(), pending: env.to.slice(), isMsg: !!isMsg }); persist.outbox(); flush();
}
async function sendRaw(uid, payload) { if (!S.contacts[uid]) return; try { queue(await buildEnv("u:" + uid, payload, false), "u:" + uid, false); } catch (e) {} }
async function sendEph(cid, payload) {
  try {
    const env = await buildEnv(cid, payload, true);
    if (S.hubOk) hubSend({ t: "send", env }); else for (const uid of env.to) { const c = S.directs[uid]; if (c && c.open) c.send({ t: "direct", env }); }
  } catch (e) {}
}
async function sendMessage(cid, payload) {
  if (S.reply && S.reply.cid === cid && ["text", "img", "file", "voice", "video", "loc", "sticker", "share"].includes(payload.k)) { payload = Object.assign({}, payload, { rp: { id: S.reply.id, u: S.reply.u, who: S.reply.who, t: S.reply.t } }); replyClear(); }
  const ch = ensureChat(cid), env = await buildEnv(cid, payload, false);
  const rec = Object.assign({ id: env.id, mine: true, from: S.me.id, ts: env.ts, to: env.to, rc: {}, st: "wait" }, payload);
  if (rec.tmp) { rec.text = ""; rec.data = ""; rec.poster = ""; rec.wave = undefined; }
  pushMsg(cid, rec); queue(env, cid, true);
  if (cid[0] === "u") { const c = S.contacts[chatKeyOf(cid)]; if (c && !c.sharedProf) { c.sharedProf = true; persist.contacts(); sendRaw(c.id, profilePayload()); stSendActiveTo(c.id); pfSendAllTo(c.id); mdSendAllTo(c.id); } }
  refreshUI(); return rec;
}
const profilePayload = () => ({ k: "prof", name: S.me.name, surname: S.me.surname, avatar: S.me.avatar || "", avatarHd: S.me.avatarHd || "", cover: S.me.cover || "", birth: S.me.birth || "", city: S.me.city || "", bio: S.me.bio || "", work: S.me.work || "", school: S.me.school || "", fx: S.me.fxOn !== false, fxs: S.me.fxStyle || "rosa", shop: S.me.shop && S.me.shop.on !== false && S.me.shop.n ? { n: S.me.shop.n, d: S.me.shop.d || "" } : null, share: S.me.shareOk !== false, song: S.me.song || null });

/* ---------- avisos con la app cerrada (Web Push vacio, el contenido viaja por el servidor) ---------- */
const pushOk = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
async function syncPush(ask) {
  try {
    if (!pushOk() || !S.vapid || !S.hubOk) return;
    if (Notification.permission === "default" && ask) await Notification.requestPermission();
    if (Notification.permission !== "granted") { paintStatus(); return; }
    const reg = await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && S.me.pushKey !== S.vapid) { try { await sub.unsubscribe(); } catch (e) {} sub = null; }
    if (!sub) { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(S.vapid) }); S.me.pushKey = S.vapid; persist.me(); }
    hubSend({ t: "push", sub: { endpoint: sub.endpoint, keys: (sub.toJSON() || {}).keys } }); S.pushOn = true; paintStatus();
  } catch (e) { S.pushErr = String(e && e.message || e); paintStatus(); }
}

/* ---------- entrega: servidor o directo ---------- */
let flushing = false, flushAgain = false;
async function flush() {
  if (flushing) { flushAgain = true; return; } flushing = true;
  try { do { flushAgain = false; await flushOnce(); } while (flushAgain); } finally { flushing = false; }
}
function failOut(it) { const m = getMsgs(it.cid).find((x) => x.id === it.mid); if (m && m.st !== "sent") { m.st = "fail"; persist.msgs(it.cid); } }
async function flushOnce() {
  const now = Date.now();
  for (const it of S.outbox.slice()) if (now - it.at > TTL()) { if (it.isMsg) failOut(it); S.outbox = S.outbox.filter((x) => x !== it); }
  if (!S.outbox.length) { persist.outbox(); return; }
  if (S.hubOk) {
    for (const it of S.outbox) if (!it.sentAt || now - it.sentAt > 12000) { it.sentAt = now; hubSend({ t: "send", env: it.env }); }
    return;
  }
  if (!S.peerOpen) return;
  const uids = [...new Set(S.outbox.flatMap((it) => it.pending))];
  for (const uid of uids) {
    const c = await getDirect(uid); if (!c) continue;
    for (const it of S.outbox.slice()) {
      if (!it.pending.includes(uid)) continue;
      if (!(await directSend(c, it.env))) break;
      it.pending = it.pending.filter((x) => x !== uid);
      if (!it.pending.length) { onSent(it.mid); S.outbox = S.outbox.filter((x) => x !== it); }
    }
  }
  persist.outbox(); refreshUI();
}
function onSent(mid) {
  const it = S.outbox.find((x) => x.mid === mid); if (!it) return;
  const m = getMsgs(it.cid).find((x) => x.id === mid); if (m && m.st === "wait") { m.st = "sent"; persist.msgs(it.cid); }
  S.outbox = S.outbox.filter((x) => x !== it); persist.outbox(); refreshUI();
}

/* conexiones directas entre teléfonos (cuando no hay servidor) */
const dpend = {}, dwait = {}, acks = {};
function directFailed(msg) { const m = String(msg || "").match(/cuch-u-([0-9a-f]{16})/); if (m && dwait[m[1]]) dwait[m[1]](); }
function getDirect(uid) {
  const ex = S.directs[uid]; if (ex && ex.open) return Promise.resolve(ex);
  if (S.directFail[uid] && Date.now() - S.directFail[uid] < 30000) return Promise.resolve(null);
  if (dpend[uid]) return dpend[uid];
  return (dpend[uid] = new Promise((res) => {
    if (!S.peer || !S.peerOpen) { delete dpend[uid]; res(null); return; }
    const c = S.peer.connect("cuch-u-" + uid, { reliable: true });
    const done = (r) => { clearTimeout(t); delete dpend[uid]; delete dwait[uid]; if (!r) S.directFail[uid] = Date.now(); res(r); };
    const t = setTimeout(() => { try { c.close(); } catch (e) {} done(null); }, 6000);
    dwait[uid] = () => done(null);
    c.on("open", () => { S.directs[uid] = c; wireDirect(c, uid); done(c); });
    c.on("error", () => done(null));
  }));
}
function wireDirect(c, uid) {
  c.on("data", (d) => onDirectData(c, d));
  c.on("close", () => { if (S.directs[uid] === c) delete S.directs[uid]; });
}
function directSend(c, env) {
  return new Promise((res) => {
    const t = setTimeout(() => { delete acks[env.id]; res(false); }, 5000);
    acks[env.id] = () => { clearTimeout(t); delete acks[env.id]; res(true); };
    try { c.send({ t: "direct", env }); } catch (e) { clearTimeout(t); res(false); }
  });
}
async function onDirectData(c, d) {
  if (!d) return;
  if (d.t === "dack") { acks[d.id] && acks[d.id](); return; }
  if (d.t === "direct" && d.env) {
    const ok = await enqueueEnv(d.env, "direct");
    if (ok) { try { c.send({ t: "dack", id: d.env.id }); } catch (e) {} const uid = d.env.from; if (S.contacts[uid] && (!S.directs[uid] || !S.directs[uid].open)) { S.directs[uid] = c; } }
  }
}

/* ---------- servidor (relevo, buzón y buscador) ---------- */
function hubSend(o) { try { S.hub && S.hub.open && S.hub.send(o); } catch (e) {} }
function hubReq(o) {
  return new Promise((res) => {
    if (!S.hubOk) { res(null); return; }
    const r = rid(), to = o.to || 8000; S.reqs[r] = res; hubSend(Object.assign({ rid: r }, o, { to: undefined }));
    setTimeout(() => { if (S.reqs[r]) { delete S.reqs[r]; res(null); } }, to);
  });
}
function freezeApp() { S.frozen = true; try { S.peer && S.peer.destroy(); } catch (e) {} S.peer = null; S.hub = null; S.hubOk = false; clearTimeout(S.hubRetry); setTimeout(() => location.reload(), 120000); }
function connectHub() {
  if (S.frozen) return;
  if (S.hubBusy || S.hubOk || !S.peer || !S.peerOpen || !S.room) return;
  S.hubBusy = true;
  const c = S.hub = S.peer.connect("cuch-h-" + S.room, { reliable: true });
  const timer = setTimeout(() => { if (!S.hubOk) hubDown(c); }, 12000);
  c._timer = timer;
  c.on("open", () => c.send({ t: "login", id: S.me.id }));
  c.on("data", (d) => hubData(c, d));
  c.on("close", () => hubDown(c)); c.on("error", () => hubDown(c));
}
function hubDown(c) {
  if (c && S.hub !== c) return;
  if (c) { clearTimeout(c._timer); try { c.close(); } catch (e) {} }
  S.hub = null; S.hubOk = false; S.hubBusy = false; refreshUI();
  clearTimeout(S.hubRetry); S.hubRetry = setTimeout(connectHub, 3000);
}
async function hubData(c, d) {
  if (!d || c !== S.hub) return;
  switch (d.t) {
    case "challenge": hubSend({ t: "auth", sig: await signText(S.keys.sigPriv, "login|" + d.nonce) }); break;
    case "unknown": hubSend({ t: "register", name: S.me.name, surname: S.me.surname, avatar: S.me.avatar || "", pubEnc: S.me.pubEnc, pubSig: S.me.pubSig, number: S.me.number || "" }); break;
    case "authok":
      clearTimeout(c._timer); S.hubOk = true; S.hubBusy = false; S.lastPong = Date.now(); if (d.ttlH) S.ttlH = d.ttlH;
      if (d.number && S.me.number !== d.number) { S.me.number = d.number; persist.me(); }
      if (d.vapid) S.vapid = d.vapid; else S.vapid = "";
      hubSend({ t: "vis", hide: S.me.showOnline === false }); hubSend({ t: "away", v: document.hidden ? 1 : 0 }); pushMutes(); identityRepair().then(() => { presPoll(); pubInit(); });
      syncPush(false); refreshUI(); flush(); break;
    case "msg": { const ok = await enqueueEnv(d.env, "hub"); if (ok) hubSend({ t: "ack", ids: [d.env.id] }); break; }
    case "sent": onSent(d.id); break;
    case "results": case "users": case "presence": case "pubget": case "mlist": case "mfeed": case "mget": case "seen": case "blist": case "bput": case "bget": if (S.reqs[d.rid]) { S.reqs[d.rid](d.list); delete S.reqs[d.rid]; } break;
    case "expired": for (const cid of Object.keys(S.chats)) { let ch = false; getMsgs(cid).forEach((m) => { if (m.mine && d.ids.includes(m.id) && !Object.keys(m.rc || {}).length) { m.st = "fail"; ch = true; } }); if (ch) persist.msgs(cid); } refreshUI(); break;
    case "pong": S.lastPong = Date.now(); break;
    case "err": if (d.code === "banned") { fatal("El administrador bloqueó esta cuenta."); } else if (d.code === "exists") { fatal("Esta cuenta ya existe en el servidor con otras claves."); } break;
  }
}
setInterval(() => {
  if (S.hubOk) { hubSend({ t: "ping" }); if (Date.now() - S.lastPong > 70000) hubDown(S.hub); }
  else if (S.me) connectHub();
  if (S.me) flush();
}, 10000);
/* al volver a la app o recuperar internet se reconecta al instante */
function wake() { if (!S.me) return; if (S.peer && !S.peerOpen) { try { S.peer.reconnect(); } catch (e) {} } if (!S.hubOk) { S.hubBusy = false; connectHub(); } else hubSend({ t: "ping" }); flush(); }
window.addEventListener("online", wake);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") wake(); });

function startNet() {
  if (S.frozen) return;
  if (S.peer || !S.me) return;
  const p = S.peer = new Peer("cuch-u-" + S.me.id); let tries = 0;
  p.on("open", () => { S.peerOpen = true; connectHub(); flush(); refreshUI(); });
  p.on("call", onMediaCall);
  p.on("connection", (conn) => {
    conn.on("data", (d) => onDirectData(conn, d));
    conn.on("close", () => { for (const k in S.directs) if (S.directs[k] === conn) delete S.directs[k]; });
  });
  p.on("disconnected", () => { S.peerOpen = false; refreshUI(); setTimeout(() => { try { p.reconnect(); } catch (e) {} }, 2500); });
  p.on("error", (e) => {
    const msg = String(e.message || "");
    if (e.type === "unavailable-id") {
      try { p.destroy(); } catch (x) {} S.peer = null;
      if (tries++ < 8) setTimeout(startNet, 5000); else toast("Tu cuenta parece abierta en otra pestaña. Ciérrala allí.");
    } else if (e.type === "peer-unavailable") { if (msg.includes("cuch-h-")) hubDown(S.hub); else { callPeerGone(msg); directFailed(msg); } }
    else if (["network", "server-error", "socket-error", "socket-closed"].includes(e.type)) { S.peerOpen = false; refreshUI(); }
  });
}

/* ---------- recepción ---------- */
let envQ = Promise.resolve();
function enqueueEnv(env, via) { const p = envQ.then(() => processEnv(env, via)).catch(() => true); envQ = p.then(() => {}); return p; }
async function processEnv(env, via) {
  if (!env || typeof env.id !== "string" || !env.from || !env.iv || !env.ct || !env.sig) return true;
  if (env.from === S.me.id) return true;
  let c = S.contacts[env.from];
  if (!c) { const list = await hubReq({ t: "users", ids: [env.from] }); if (list && list[0]) c = await ensureContact(list[0], { stranger: true }); if (!c) return false; }
  const drop = (why) => { S.drops = S.drops || []; S.drops.unshift({ ts: Date.now(), from: env.from, g: env.g || "", why }); S.drops.length = Math.min(S.drops.length, 30); return true; };
  if (!(await verifySig(c.pubSig, sigText(env), env.sig))) return drop("firma no coincide");
  let key;
  try { key = env.g ? (S.groups[env.g] ? await groupKeyFrom(S.groups[env.g].key) : null) : await pairKey(S.keys.encPriv, c.pubEnc); } catch (e) { return drop("clave inválida"); }
  if (!key) { if (env.g && !S.parked.some((x) => x.id === env.id)) { S.parked.push(env); drop("grupo desconocido, en espera"); } return false; }
  let p; try { p = await aesDec(key, env.iv, env.ct); } catch (e) { return drop("no se pudo descifrar"); }
  await applyPayload(env, c, p); return true;
}
async function applyPayload(env, c, p) {
  if (p.k === "pset") { const k = S.contacts[env.from]; if (k) { k.fx = p.fx !== false; k.fxs = fxStyleOf(p.fxs); k.shareOk = p.share !== false; k.shop = validShop(p.shop); persist.contacts(); if (S.view === "profile" && S.param && S.param.id === env.from) renderProfile(S.param); } return; }
  if (p.k === "preq") { preqHandle(env, c); return; }
  if (p.k === "pitem" && (p.kind === "song" || p.kind === "clip")) { mdHandle(env, p); return; }
  if (p.k === "pitem" || p.k === "pitemdel") { if (p.k === "pitemdel") mdHandle(env, p); pfHandle(env, p); return; }
  if (p.k === "ring" || p.k === "callend") { callHandle(env, p); return; }
  if (p.k === "story" || p.k === "storydel" || p.k === "storyview") { stHandle(env, p); return; }
  if (p.k === "heart") { heartHandle(env, p); return; }
  const cid = env.g ? "g:" + env.g : "u:" + env.from;
  if (p.k === "del") { if (env.g && !S.groups[env.g]) return; delRemote(cid, env.from, (Array.isArray(p.ids) ? p.ids : []).filter((x) => typeof x === "string" && x.length < 64).slice(0, 50)); return; }
  if (p.k === "tmpopen") {
    const rc = p.g ? "g:" + p.g : "u:" + env.from; let ch = false;
    for (const m of getMsgs(rc)) if (m.mine && m.tmp && m.id === p.id && !m.opened) { m.opened = 1; ch = true; }
    if (ch) { persist.msgs(rc); refreshUI(); } return;
  }
  if (p.k === "text" || p.k === "img" || p.k === "file" || p.k === "voice" || p.k === "video" || p.k === "loc" || p.k === "share" || p.k === "sticker") {
    if (p.k === "share" && !clean(p.text, 1000)) return;
    if (p.k === "loc" && !locOk(+p.lat, +p.lon)) return;
    let stk = null; if (p.k === "sticker") { stk = stkClean(p); if (!stk) return; }
    if (p.k === "video" && (typeof p.data !== "string" || p.data.length > 1700000 || !/^video\/(webm|mp4)$/.test(p.mime) || (p.poster && (typeof p.poster !== "string" || p.poster.length > 60000)))) return;
    if (p.k === "voice" && (typeof p.data !== "string" || p.data.length > 1500000)) return;
    if (env.g && !S.groups[env.g]) return;
    const ch = ensureChat(cid); if (ch.arch && !ch.mute) { ch.arch = false; persist.chats(); }
    const isNew = pushMsg(cid, { id: env.id, mine: false, from: env.from, ts: env.ts, k: p.k, text: String(p.text || "").slice(0, 4000), name: p.name, mime: p.mime, size: p.size, data: p.data, w: p.w, h: p.h, dur: p.k === "voice" || p.k === "video" ? Math.min(+p.dur || 0, 600) : undefined, wave: p.k === "voice" && Array.isArray(p.wave) ? p.wave.slice(0, 60).map((x) => Math.max(0, Math.min(100, +x || 0))) : undefined, via: p.k === "share" ? clean(p.via, 60) : undefined, rp: validRp(p.rp), lat: p.k === "loc" ? +p.lat : undefined, lon: p.k === "loc" ? +p.lon : undefined, rs: 0, snd: stk ? stk.snd : undefined, aud: stk ? stk.aud : undefined, shape: stk ? stk.shape : undefined, border: stk ? stk.border : undefined, spk: stk ? stk.spk : undefined, poster: stk ? stk.poster : p.k === "video" ? p.poster || "" : undefined, tmp: ["text", "img", "voice", "video"].includes(p.k) && p.tmp ? 1 : 0 });
    if (!isNew) return;
    if (S.view === "chat" && S.param === cid && document.visibilityState === "visible") markRead(cid);
    else { ch.unread = (ch.unread || 0) + 1; persist.chats(); sendReceipts(cid, [env.id], "d"); notifyNew(cid, c); }
    S.typing[cid] = null; refreshUI(); return;
  }
  if (p.k === "rcpt") {
    const rc = p.g ? "g:" + p.g : "u:" + env.from, lvl = p.s === "r" ? "r" : "d";
    let ch = false;
    for (const m of getMsgs(rc)) if (m.mine && (p.ids || []).includes(m.id)) { if (m.rc[env.from] !== "r") { m.rc[env.from] = lvl; ch = true; } }
    if (ch) { persist.msgs(rc); refreshUI(); } return;
  }
  if (p.k === "typing") { S.typing[cid] = { who: env.from, until: Date.now() + 5000 }; refreshHeader(); setTimeout(refreshHeader, 5200); return; }
  if (p.k === "prof") { applyProf(env.from, p); return; }
  if (p.k === "ginv") {
    const g = p.g; if (!g || typeof g.id !== "string" || !g.key || !Array.isArray(g.members) || g.members.length > 100) return;
    if (!g.members.some((m) => m.id === S.me.id)) return;
    const members = [];
    for (const mc of g.members) { const cc = mc.id === S.me.id ? { id: S.me.id } : await ensureContact(mc, { stranger: true }); if (cc) members.push(cardOf(mc.id === S.me.id ? S.me : cc)); }
    const isNew = !S.groups[g.id];
    S.groups[g.id] = { id: g.id, name: clean(g.name, 40) || "Grupo", creator: g.creator, key: isNew ? g.key : S.groups[g.id].key, members, ts: Date.now(), avatar: validGAv(g.avatar) ? g.avatar : (isNew ? "" : S.groups[g.id].avatar || "") };
    ensureChat("g:" + g.id); if (isNew) sysMsg("g:" + g.id, fullName(c) + " te añadió al grupo");
    persist.groups(); persist.chats(); retryParked(); refreshUI(); return;
  }
  if (p.k === "gedit") {
    const g = S.groups[p.g]; if (!g || env.from !== g.creator) return;
    const nm = clean(p.name, 40), av = validGAv(p.avatar) ? p.avatar : "";
    if (nm && nm !== g.name) { g.name = nm; sysMsg("g:" + g.id, fullName(c) + " cambió el nombre del grupo a “" + nm + "”"); }
    if (av !== (g.avatar || "")) { g.avatar = av; sysMsg("g:" + g.id, fullName(c) + (av ? " cambió la foto del grupo" : " quitó la foto del grupo")); }
    persist.groups(); persist.chats(); refreshUI(); if (S.view === "profile" && S.param && S.param.id === g.id) renderProfile(S.param); return;
  }
  if (p.k === "gleave") {
    const g = S.groups[p.g]; if (!g) return;
    g.members = g.members.filter((m) => m.id !== env.from); persist.groups(); sysMsg("g:" + p.g, fullName(c) + " salió del grupo"); refreshUI();
  }
}
function applyProf(uid, p) {
  const c = S.contacts[uid]; if (!c) return;
  Object.assign(c, { name: clean(p.name, 30) || c.name, surname: clean(p.surname, 30) || c.surname, cover: String(p.cover || "").length < 400000 ? p.cover || "" : "", avatarHd: String(p.avatarHd || "").length < 300000 ? p.avatarHd || "" : "", birth: clean(p.birth, 12), city: clean(p.city, 40), work: clean(p.work, 60), school: clean(p.school, 60), bio: clean(p.bio, 300), fx: p.fx !== false, fxs: fxStyleOf(p.fxs), shop: validShop(p.shop), shareOk: p.share !== false, song: validSong(p.song) });
  if (String(p.avatar || "").length < 20000) c.avatar = p.avatar || "";
  persist.contacts(); refreshUI(); if (S.view === "profile" && S.param && S.param.id === uid) renderProfile(S.param);
}
function retryParked() { const list = S.parked.splice(0); list.forEach((e) => enqueueEnv(e, "hub").then((ok) => { if (ok) hubSend({ t: "ack", ids: [e.id] }); })); }

/* ---------- recibos de lectura ---------- */
function sendReceipts(cid, ids, lvl) {
  const bySender = {};
  for (const id of ids) { const m = getMsgs(cid).find((x) => x.id === id); if (m && !m.mine) { (bySender[m.from] = bySender[m.from] || []).push(id); m.rs = Math.max(m.rs || 0, lvl === "r" ? 2 : 1); } }
  persist.msgs(cid);
  for (const uid in bySender) sendRaw(uid, { k: "rcpt", s: lvl, ids: bySender[uid], g: cid[0] === "g" ? chatKeyOf(cid) : undefined });
}
function markRead(cid) {
  const ch = S.chats[cid]; if (ch && ch.unread) { ch.unread = 0; persist.chats(); }
  const ids = getMsgs(cid).filter((m) => !m.mine && m.k !== "sys" && m.k !== "call" && (m.rs || 0) < 2).map((m) => m.id);
  if (ids.length) sendReceipts(cid, ids, "r"); updateTitle();
}
function notifyNew(cid, c) {
  updateTitle(); if (isMuted(cid)) return;
  try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
  if (!(S.view === "chat" && S.param === cid)) toast("Mensaje de " + fullName(c));
}
function updateTitle() { const n = Object.values(S.chats).reduce((a, c) => a + (c.unread || 0), 0); document.title = (n ? "(" + n + ") " : "") + "Zeply"; }
