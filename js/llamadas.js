/* Llamadas y videollamadas 1 a 1. El aviso de llamada va firmado y cifrado como un mensaje; el audio y el video van directo entre telefonos (WebRTC). */
let CALL = null;
const CALL_RING = 40000;
let callAC = null, callTone = null;

const callText = (o) => {
  const base = o.video ? "Videollamada" : "Llamada de voz";
  if (o.status === "ok") return base + " · " + Voice.fmt(o.dur);
  if (o.status === "missed") return (o.video ? "Videollamada" : "Llamada") + " perdida";
  if (o.status === "declined") return o.mine ? "Llamada rechazada" : "Rechazaste la llamada";
  if (o.status === "busy") return "Ocupado";
  if (o.status === "failed") return "No se pudo conectar";
  return "Sin respuesta";
};
function callLog(uid, o) {
  const cid = "u:" + uid; if (!S.contacts[uid]) return;
  const text = callText(o), m = { id: "c" + o.id + (o.mine ? "o" : "i"), k: "call", ts: Date.now(), mine: !!o.mine, from: o.mine ? S.me.id : uid, video: !!o.video, status: o.status, dur: o.dur || 0, text };
  if (!pushMsg(cid, m)) return;
  if (!o.mine && o.status === "missed" && !(S.view === "chat" && S.param === cid)) { const ch = ensureChat(cid); ch.unread = (ch.unread || 0) + 1; persist.chats(); notifyNew(cid, S.contacts[uid]); }
  refreshUI();
}

/* ---------- tonos ---------- */
function toneStart(kind) {
  toneStop();
  try {
    callAC = callAC || new (window.AudioContext || window.webkitAudioContext)(); if (callAC.resume) callAC.resume();
    const beep = () => {
      const t = callAC.currentTime, g = callAC.createGain(); g.connect(callAC.destination); g.gain.setValueAtTime(0, t);
      const fr = kind === "in" ? [[660, 0], [880, 0.28]] : [[440, 0], [480, 0]];
      fr.forEach(([f, d]) => { const o = callAC.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t + d); o.stop(t + d + (kind === "in" ? 0.24 : 1.0)); });
      g.gain.linearRampToValueAtTime(0.18, t + 0.03); g.gain.setValueAtTime(0.18, t + (kind === "in" ? 0.5 : 0.95)); g.gain.linearRampToValueAtTime(0, t + (kind === "in" ? 0.55 : 1.0));
    };
    beep(); callTone = setInterval(() => { beep(); if (kind === "in" && navigator.vibrate) navigator.vibrate([350, 200, 350]); }, kind === "in" ? 1800 : 3000);
    if (kind === "in" && navigator.vibrate) navigator.vibrate([350, 200, 350]);
  } catch (e) {}
}
function toneStop() { clearInterval(callTone); callTone = null; try { navigator.vibrate && navigator.vibrate(0); } catch (e) {} }

/* ---------- medios ---------- */
const callMedia = (video, face) => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: video ? { facingMode: face || "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } : false });
const callErr = (e) => toast(e && e.name === "NotAllowedError" ? "Permite el micrófono" + "/cámara para llamar." : "No se pudo abrir el micrófono o la cámara.");

/* ---------- iniciar ---------- */
async function startCall(uid, video) {
  if (CALL) { toast("Ya estás en una llamada."); return; }
  if (!S.peer || !S.peerOpen) { toast("Sin conexión directa. Espera un momento e inténtalo de nuevo."); return; }
  if (!S.contacts[uid]) return;
  let stream; try { stream = await callMedia(video); } catch (e) { callErr(e); return; }
  const c = CALL = { id: rid(), uid, video, dir: "out", state: "ringing", local: stream, mc: null, t0: 0 };
  callUI(); toneStart("out");
  sendRaw(uid, { k: "ring", id: c.id, video, ts: Date.now() });
  try { c.mc = S.peer.call("cuch-u-" + uid, stream, { metadata: { id: c.id } }); callBind(c.mc); } catch (e) { endCall("failed"); return; }
  c.timeout = setTimeout(() => { if (CALL === c && !c.t0) endCall("cancel"); }, CALL_RING);
}
function callPeerGone(msg) { const c = CALL; if (c && c.dir === "out" && !c.t0 && String(msg).includes("cuch-u-" + c.uid)) { c.noreach = true; setTimeout(() => { if (CALL === c && !c.t0) endCall("cancel"); }, 4000); callSetStatus("No disponible…"); } }

/* ---------- recibir ---------- */
function callHandle(env, p) {
  const uid = env.from; if (!S.contacts[uid]) return;
  if (p.k === "ring") {
    if (typeof p.id !== "string" || p.id.length > 40) return;
    const age = Date.now() - Math.min(+p.ts || env.ts, Date.now());
    if (age > CALL_RING) { callLog(uid, { id: p.id, video: !!p.video, mine: false, status: "missed" }); return; }
    if (CALL) { if (CALL.id === p.id) return; sendRaw(uid, { k: "callend", id: p.id, why: "busy" }); callLog(uid, { id: p.id, video: !!p.video, mine: false, status: "missed" }); return; }
    const c = CALL = { id: p.id, uid, video: !!p.video, dir: "in", state: "ringing", local: null, mc: null, t0: 0 };
    callUI(); toneStart("in");
    const early = earlyCalls[p.id]; if (early && early.peer === "cuch-u-" + uid) { delete earlyCalls[p.id]; c.mc = early; callBind(early); }
    try { if (document.hidden && navigator.serviceWorker) navigator.serviceWorker.ready.then((r) => r.showNotification("Llamada entrante", { body: fullName(S.contacts[uid]), tag: "call", requireInteraction: true, icon: "icons/icon-192.png" })); } catch (e) {}
    c.timeout = setTimeout(() => { if (CALL === c && !c.t0) endCall("missed", false); }, CALL_RING);
  } else if (p.k === "callend") {
    if (CALL && CALL.id === p.id && CALL.uid === uid) endCall(p.why === "decline" ? "decline" : p.why === "busy" ? "busy" : p.why === "end" ? "end" : "cancel", false, true);
  }
}
const earlyCalls = {};
function onMediaCall(mc) {
  const md = mc.metadata || {}, c = CALL;
  if (!c) {   // la llamada de medios puede llegar antes que el aviso cifrado: se guarda unos segundos
    if (typeof md.id !== "string" || md.id.length > 40 || Object.keys(earlyCalls).length > 3) { try { mc.close(); } catch (e) {} return; }
    earlyCalls[md.id] = mc; setTimeout(() => { if (earlyCalls[md.id] === mc) { delete earlyCalls[md.id]; try { mc.close(); } catch (e) {} } }, 12000); return;
  }
  if (c.dir !== "in" || md.id !== c.id || mc.peer !== "cuch-u-" + c.uid) { try { mc.close(); } catch (e) {} return; }
  c.mc = mc; callBind(mc); if (c.local) mc.answer(c.local);
}
async function callAccept() {
  const c = CALL; if (!c || c.dir !== "in" || c.state !== "ringing") return;
  toneStop(); c.state = "connecting"; callSetStatus("Conectando…"); callRender();
  try { c.local = await callMedia(c.video); } catch (e) { callErr(e); endCall("decline"); return; }
  if (CALL !== c) { c.local.getTracks().forEach((t) => t.stop()); return; }
  if (c.mc) c.mc.answer(c.local);
  c.timeout = setTimeout(() => { if (CALL === c && !c.t0) endCall("failed"); }, 25000);
}
function callBind(mc) {
  const c = CALL;
  mc.on("stream", (rs) => { if (CALL !== c) return; c.remote = rs; callConnected(); });
  mc.on("close", () => { if (CALL !== c) return; if (c.t0) endCall("end", false, true); else setTimeout(() => { if (CALL === c) endCall("cancel", false, true); }, 2500); });   // antes de contestar se espera el aviso cifrado con el motivo
  mc.on("error", () => { if (CALL === c && !c.t0) endCall("failed", true); });
}
function callConnected() {
  const c = CALL; if (!c || c.t0) { callAttach(); return; }
  toneStop(); clearTimeout(c.timeout); c.t0 = Date.now(); c.state = "live";
  c.tick = setInterval(() => callSetStatus(Voice.fmt((Date.now() - c.t0) / 1000)), 500);
  try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => (c.wl = l)).catch(() => {}); } catch (e) {}
  callAttach(); callRender();
}

/* ---------- terminar ---------- */
function endCall(why, silentRemote, fromRemote) {
  const c = CALL; if (!c || c.ended) return; c.ended = true;
  toneStop(); clearTimeout(c.timeout); clearInterval(c.tick);
  if (!fromRemote && !silentRemote) sendRaw(c.uid, { k: "callend", id: c.id, why: why === "end" ? "end" : why === "decline" ? "decline" : why === "busy" ? "busy" : "cancel" });
  try { c.mc && c.mc.close(); } catch (e) {} try { c.local && c.local.getTracks().forEach((t) => t.stop()); } catch (e) {} try { c.wl && c.wl.release(); } catch (e) {}
  const dur = c.t0 ? Math.max(1, Math.round((Date.now() - c.t0) / 1000)) : 0;
  let status;
  if (dur) status = "ok";
  else if (c.dir === "in") status = why === "decline" ? "declined" : why === "failed" ? "failed" : "missed";
  else status = why === "decline" ? "declined" : why === "busy" ? "busy" : why === "failed" ? "failed" : "noanswer";
  callLog(c.uid, { id: c.id, video: c.video, mine: c.dir === "out", status, dur });
  callSetStatus(status === "ok" ? "Llamada finalizada" : callText({ status, mine: c.dir === "out", video: c.video }));
  const wasMin = c.min; callBarOff(); try { c.aud && c.aud.remove(); } catch (e) {} try { c.acx && c.acx.close(); } catch (e) {}
  CALL = null;
  if (wasMin) toast(status === "ok" ? "Llamada finalizada" : callText({ status, mine: c.dir === "out", video: c.video }));
  setTimeout(() => { if (S.ov && S.ov.el === c.el) closeOverlay(); }, status === "ok" ? 500 : 1200);
}

/* ---------- minimizar: barra flotante para volver a la llamada ---------- */
function callBar() {
  const c = CALL; if (!c || !c.min) return; callBarOff();
  const incoming = c.dir === "in" && c.state === "ringing";
  const bar = c.bar = h("button", { class: "call-bar" + (incoming ? " ring" : ""), type: "button" }, ico(c.video ? "video" : "phone"), h("span", { class: "cb-t" }, incoming ? "Llamada entrante de " + fullName(S.contacts[c.uid]) : "Llamada con " + fullName(S.contacts[c.uid])), h("span", { class: "cb-s" }, ""), h("span", { class: "cb-r" }, incoming ? "Contestar" : "Volver"));
  bar.onclick = callRestore; document.body.append(bar); callSetStatus(c.t0 ? Voice.fmt((Date.now() - c.t0) / 1000) : incoming ? "" : "Llamando…");
}
function callBarOff() { const c = CALL; document.querySelectorAll(".call-bar").forEach((b) => b.remove()); if (c) c.bar = null; }
function callRestore() { const c = CALL; if (!c || !c.min) return; c.min = false; callBarOff(); openOverlay(c.el, c.onClose); callRender(); }

/* ---------- pantalla ---------- */
function callSetStatus(t) { const el = document.querySelector(".call .c-st"); if (el) el.textContent = t; const b = document.querySelector(".call-bar .cb-s"); if (b) b.textContent = t ? "· " + t : ""; }
function callAttach() {
  const c = CALL; if (!c || !c.el) return;
  const rv = c.el.querySelector(".c-rv"), lv = c.el.querySelector(".c-lv");
  if (rv) rv.muted = true;
  if (c.remote && rv && rv.srcObject !== c.remote) { rv.srcObject = c.remote; rv.play().catch(() => {}); }
  if (c.remote && !c.aud) { c.aud = h("audio", { autoplay: true, playsinline: true, style: "display:none" }); c.aud.srcObject = c.remote; document.body.append(c.aud); c.aud.play().catch(() => {}); if (c.spk === undefined) callRoute(!!c.video); }
  if (lv && c.local && lv.srcObject !== c.local) { lv.srcObject = c.local; lv.play().catch(() => {}); }
}
/* altavoz: encendido reproduce por Web Audio (salida multimedia, normalmente el altavoz); apagado usa la salida normal de llamada */
function callRoute(on) {
  const c = CALL; if (!c) return; c.spk = on;
  try {
    if (c.aud) c.aud.muted = on;
    if (on && c.remote) {
      if (!c.acx) { c.acx = new (window.AudioContext || window.webkitAudioContext)(); c.asrc = c.acx.createMediaStreamSource(c.remote); c.asrc.connect(c.acx.destination); }
      c.acx.resume && c.acx.resume();
    } else if (c.acx) { try { c.asrc.disconnect(); } catch (e) {} c.asrc = null; c.acx.close(); c.acx = null; }
  } catch (e) {}
  const b = c.el && c.el.querySelector(".c-spk"); if (b) b.classList.toggle("on", !!on);
}
function callUI() {
  const c = CALL, ct = S.contacts[c.uid];
  const el = c.el = h("div", { class: "call" + (c.video ? " vid" : ""), "data-s": c.state });
  c.onClose = () => { if (CALL && CALL.el === el && !CALL.ended) { CALL.min = true; callBar(); } };
  openOverlay(el, c.onClose);
  callRender();
}
async function callFlip(lv) {
  const c = CALL; if (!c || !c.local || c.flipping) return; c.flipping = true;
  const cur = c.face || "user", next = cur === "environment" ? "user" : "environment", old = c.local.getVideoTracks()[0];
  const vc = (f) => ({ video: { facingMode: f, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } });
  try {
    if (old) old.stop();   // en Android la camara tiene que liberarse antes de abrir la otra
    let ns = null;
    for (const f of [{ exact: next }, { ideal: next }]) { try { ns = await navigator.mediaDevices.getUserMedia(vc(f)); break; } catch (e) {} }
    if (!ns) {  // por si el telefono no deja elegir: se prueba la otra camara por lista
      try { const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); const curId = old && old.getSettings && old.getSettings().deviceId; const other = devs.find((d) => d.deviceId && d.deviceId !== curId); if (other) ns = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: other.deviceId } } }); } catch (e) {}
    }
    if (!ns) { try { ns = await navigator.mediaDevices.getUserMedia(vc(cur)); } catch (e) {} toast("Este teléfono no permite cambiar de cámara."); if (!ns) { c.flipping = false; return; } } else c.face = next;
    const nt = ns.getVideoTracks()[0], snd = c.mc && c.mc.peerConnection && c.mc.peerConnection.getSenders().find((x) => x.track && x.track.kind === "video" || (x.track === null && x.dtmf === undefined));
    if (snd) await snd.replaceTrack(nt);
    if (old) c.local.removeTrack(old); c.local.addTrack(nt); nt.enabled = !(lv && lv.style.opacity === "0.2");
    if (lv) { lv.srcObject = c.local; lv.play().catch(() => {}); lv.style.transform = c.face === "user" ? "scaleX(-1)" : "none"; }
  } catch (e) { toast("No se pudo girar la cámara."); }
  c.flipping = false;
}
function callRender() {
  const c = CALL; if (!c || !c.el) return; const ct = S.contacts[c.uid], el = c.el;
  el.dataset.s = c.state; const keepR = el.querySelector(".c-rv"), keepL = el.querySelector(".c-lv"); el.textContent = "";
  const rv = keepR || h("video", { class: "c-rv", autoplay: true, playsinline: true }), lv = keepL || h("video", { class: "c-lv", autoplay: true, playsinline: true, muted: true });
  lv.muted = true; rv.setAttribute("playsinline", ""); lv.setAttribute("playsinline", "");
  const incoming = c.dir === "in" && c.state === "ringing";
  const btn = (cls, label, ic, fn) => { const b = h("button", { class: "c-b " + cls, "aria-label": label, type: "button" }, ico(ic)); b.addEventListener("pointerup", (e) => { e.preventDefault(); fn(b); }); b.addEventListener("click", (e) => e.preventDefault()); return b; };
  el.append(rv, h("div", { class: "c-bg" }), h("div", { class: "c-center" }, h("div", { class: "c-ring" }, avatarEl(ct, "av c-av")), h("div", { class: "c-name" }, fullName(ct)), h("div", { class: "c-st" }, incoming ? (c.video ? "Videollamada entrante" : "Llamada entrante") : c.state === "live" ? Voice.fmt((Date.now() - c.t0) / 1000) : c.state === "connecting" ? "Conectando…" : "Llamando…")));
  if (c.video) el.append(lv);
  el.append(h("button", { class: "c-min", type: "button", "aria-label": "Minimizar", onclick: () => closeOverlay() }, ico("down")));
  const row = h("div", { class: "c-row" });
  if (incoming) row.append(btn("hang", "Rechazar", "phone", () => endCall("decline")), btn("ok", "Contestar", c.video ? "video" : "phone", () => callAccept()));
  else {
    row.append(btn("tg", "Silenciar", "mic", (b) => { const on = c.local && c.local.getAudioTracks().some((t) => t.enabled); c.local && c.local.getAudioTracks().forEach((t) => (t.enabled = !on)); b.classList.toggle("off", on); b.replaceChildren(ico(on ? "micoff" : "mic")); }));
    const spk = btn("tg c-spk" + (c.spk ? " on" : ""), "Altavoz", "speaker", (b) => callRoute(!c.spk)); row.append(spk);
    if (c.video) row.append(btn("tg", "Apagar cámara", "video", (b) => { const on = c.local && c.local.getVideoTracks().some((t) => t.enabled); c.local && c.local.getVideoTracks().forEach((t) => (t.enabled = !on)); b.classList.toggle("off", on); b.replaceChildren(ico(on ? "videooff" : "video")); lv.style.opacity = on ? 0.2 : 1; }),
      btn("tg", "Girar cámara", "flip", () => callFlip(lv)));
    row.append(btn("hang", "Colgar", "phone", () => endCall(c.state === "live" ? "end" : "cancel")));
  }
  el.append(row); callAttach();
}
