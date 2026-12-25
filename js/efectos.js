/* Efectos de perfil: petales, musica de perfil y compartir publicaciones */
Object.assign(ICON, {
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.3 10.8l6.4-3.6M8.3 13.2l6.4 3.6"/></svg>'
});
let slowP = Promise.resolve();
const sendSlow = (uid, payload) => { slowP = slowP.then(async () => { try { await sendRaw(uid, typeof payload === "function" ? payload() : payload); } catch (e) {} await new Promise((r) => setTimeout(r, 120)); }); };
let ppT = 0, psT = 0;
const pushProfile = () => { clearTimeout(ppT); ppT = setTimeout(() => { Object.values(S.contacts).forEach((c) => { if (c.sharedProf) sendSlow(c.id, () => profilePayload()); }); pubSyncSoon(); }, 1200); };
const shopPub = () => (S.me.shop && S.me.shop.on !== false && S.me.shop.n ? { n: S.me.shop.n, d: S.me.shop.d || "" } : null);
const pushSet = () => { clearTimeout(psT); psT = setTimeout(() => { const p = { k: "pset", fx: S.me.fxOn !== false, fxs: S.me.fxStyle || "rosa", share: S.me.shareOk !== false, shop: shopPub() }; Object.values(S.contacts).forEach((c) => { if (c.sharedProf) sendSlow(c.id, p); }); pubSyncSoon(); }, 500); };
const validSong = (s) => s && typeof s.d === "string" && s.d.length > 0 && s.d.length < 600000 && /^audio\/(webm|ogg|mp4)$/.test(s.m) ? { n: clean(s.n, 40), m: s.m, d: s.d } : null;

/* ---------- petales de cerezo ---------- */
const FXI = {};
const fxImg = (n) => { if (!FXI[n]) { const i = new Image(); i.src = "icons/fx/" + n + ".png"; FXI[n] = i; } return FXI[n]; };
const FX_STYLES = { rosa: { n: "Flores rosadas", img: "flor-rosa" }, roja: { n: "Flores rojas", img: "flor-roja" }, hoja: { n: "Hojas de otoño", img: "hoja" }, petalo: { n: "Pétalos suaves" } };
const fxStyleOf = (v) => (FX_STYLES[v] ? v : "rosa");
function petals(host, coverEl, style) {
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  style = fxStyleOf(style); const st = FX_STYLES[style], sp = st.img ? fxImg(st.img) : null;
  if (st.rama) ["l", "r"].forEach((s) => coverEl.append(h("img", { class: "pf-br " + s, src: "icons/fx/rama.png", alt: "", "aria-hidden": "true", draggable: "false" })));
  const cv = h("canvas", { class: "pf-fx", "aria-hidden": "true" }); host.append(cv); const g = cv.getContext("2d");
  let W = 0, H = 0;
  const size = () => { const d = Math.min(2, devicePixelRatio || 1); W = host.clientWidth; H = coverEl.offsetHeight + 48; cv.style.height = H + "px"; cv.width = Math.round(W * d); cv.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0); };
  size(); requestAnimationFrame(size); window.addEventListener("resize", size);
  const cols = ["#ffd6e0", "#ffc2d1", "#ffaec4", "#ffe3ea"], leaf = style === "hoja";
  const mkp = (init) => ({ x: Math.random() * (W || 360), y: init ? Math.random() * (H || 220) : -16, r: sp ? (leaf ? 9 : 7) + Math.random() * 6 : 4 + Math.random() * 4, vy: (leaf ? 30 : 22) + Math.random() * 26, sw: 10 + Math.random() * 22, ph: Math.random() * 6.28, sp: 0.8 + Math.random() * 1.2, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * (leaf ? 3.2 : 2.4), c: cols[(Math.random() * cols.length) | 0], a: 0.75 + Math.random() * 0.25 });
  const ps = Array.from({ length: sp ? 16 : 22 }, () => mkp(true)); let last = performance.now();
  const tick = (t) => {
    if (!cv.isConnected || S.view !== "profile") { window.removeEventListener("resize", size); return; }
    const dt = Math.min(0.05, (t - last) / 1000); last = t; g.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.y += p.vy * dt; p.ph += p.sp * dt; p.rot += p.vr * dt; const x = p.x + Math.sin(p.ph) * p.sw;
      if (p.y > H + 14) Object.assign(p, mkp(false), { x: Math.random() * W });
      g.save(); g.translate(x, p.y); g.rotate(p.rot); g.globalAlpha = p.a;
      if (sp) { if (sp.complete && sp.naturalWidth) g.drawImage(sp, -p.r, -p.r, p.r * 2, p.r * 2); }
      else { g.fillStyle = p.c; g.beginPath(); g.moveTo(0, -p.r); g.bezierCurveTo(p.r, -p.r * 0.9, p.r * 0.9, p.r * 0.7, 0, p.r); g.bezierCurveTo(-p.r * 0.9, p.r * 0.7, -p.r, -p.r * 0.9, 0, -p.r); g.fill(); }
      g.restore();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- musica de perfil ---------- */
const PM = { uid: null, sig: "", a: null, url: "", on: false };
function musicStop() { if (PM.a) { try { PM.a.pause(); } catch (e) {} URL.revokeObjectURL(PM.url); } PM.uid = null; PM.sig = ""; PM.a = null; PM.url = ""; PM.on = false; }
function profMusic(c, mine, coverEl) {
  const song = mine ? S.me.song : c.song, uid = mine ? S.me.id : c.id;
  if (!song || S.me.musicSee === false) { musicStop(); return; }
  const sig = uid + ":" + song.d.length + ":" + song.n;
  const btn = h("button", { class: "pf-music", type: "button", "aria-label": "Música del perfil: " + (song.n || "") }, ico("music"));
  const sync = () => btn.classList.toggle("off", !PM.on);
  btn.onclick = (e) => { e.stopPropagation(); if (PM.a.paused) { PM.on = true; PM.a.play().catch(() => { PM.on = false; sync(); }); } else { PM.on = false; PM.a.pause(); } sync(); };
  if (PM.sig !== sig) {
    musicStop(); const url = URL.createObjectURL(new Blob([fromB64(song.d)], { type: song.m })), a = new Audio(url); a.loop = true; a.volume = 0.85;
    Object.assign(PM, { uid, sig, a, url, on: true }); a.play().catch(() => { PM.on = false; sync(); });
  }
  sync(); coverEl.append(btn);
}
function songMenu() {
  const it = [{ label: "Elegir canción", fn: songPick }];
  if (S.me.song) it.push({ label: "Quitar canción", danger: true, confirm: true, fn: () => { S.me.song = null; persist.me(); pushProfile(); musicStop(); renderProfile(S.param); } });
  sheet(it);
}
function songPick() {
  const inp = h("input", { type: "file", accept: "audio/*", style: "display:none" }); document.body.append(inp);
  inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) songEditor(f); }; inp.click();
}
async function songEditor(file, cb, opt) {
  opt = opt || {}; const CLIP = opt.len || 60, CAP = opt.cap || 560000;
  const AC = window.AudioContext || window.webkitAudioContext; let ctx, buf, src = null, dead = false, busy = true;
  const fill = h("i"), btxt = h("b", null, "Leyendo el audio…"), bsub = h("span", { class: "hint" }, "Espera un momento, no cierres esta pantalla.");
  const busyL = h("div", { class: "song-busy" }, h("div", { class: "song-bx" }, ico("music"), btxt, h("div", { class: "song-bar on" }, fill), bsub));
  const body = h("div", { class: "sk-body pk" });
  const closeX = h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: () => { if (!busy) closeOverlay(); } }, icon("close"));
  const ov = h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, closeX, h("span", { class: "stc-n" }, opt.title || "Música del perfil")), body, busyL);
  const stopP = () => { if (src) { try { src.stop(); } catch (e) {} src = null; } if (prev) prev.textContent = "Escuchar"; };
  const killCtx = () => { try { ctx && ctx.state !== "closed" && ctx.close().catch(() => {}); } catch (e) {} };
  let prev = null;
  openOverlay(ov, () => { dead = true; stopP(); killCtx(); }); S.ov.lock = true; fill.classList.add("ind");
  try { ctx = new AC(); buf = await ctx.decodeAudioData(await file.arrayBuffer()); } catch (e) { S.ov && S.ov.el === ov && (S.ov.lock = false, closeOverlay()); toast("No pude leer ese audio."); return; }
  if (dead) return;
  fill.classList.remove("ind"); busy = false; if (S.ov) S.ov.lock = false; busyL.hidden = true;
  const dur = buf.duration, len = Math.min(CLIP, dur), maxStart = Math.max(0, dur - len);
  const fmt = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const rng = h("input", { type: "range", id: "song-start", min: 0, max: Math.floor(maxStart), step: 1, value: 0, "aria-label": "Inicio del fragmento" });
  const lab = h("div", { class: "hint", id: "song-lab" }); const upd = () => { lab.textContent = "Desde " + fmt(+rng.value) + " hasta " + fmt(+rng.value + len); }; rng.oninput = () => { stopP(); upd(); }; upd();
  prev = h("button", { class: "btn ghost", type: "button", onclick: () => { if (src) return stopP(); src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.onended = () => { src = null; prev.textContent = "Escuchar"; }; src.start(0, +rng.value, len); prev.textContent = "Detener"; } }, "Escuchar");
  const ok = h("button", { class: "stc-save", type: "button", onclick: async () => {
    if (busy) return; busy = true; stopP(); S.ov.lock = true; busyL.hidden = false; btxt.textContent = "Preparando la música… 0%"; bsub.textContent = "Dura unos " + Math.ceil(len) + " segundos. No cierres esta pantalla.";
    try {
      const dest = ctx.createMediaStreamDestination(), s = ctx.createBufferSource(); s.buffer = buf; s.connect(dest);
      const mt = window.MediaRecorder && MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
      const mr = new MediaRecorder(dest.stream, mt ? { mimeType: mt, audioBitsPerSecond: 40000 } : { audioBitsPerSecond: 40000 }), ch = [];
      mr.ondataavailable = (e) => e.data.size && ch.push(e.data);
      const t0 = Date.now(), iv = setInterval(() => { const p = Math.min(1, (Date.now() - t0) / (len * 1000)); fill.style.transform = "scaleX(" + p + ")"; btxt.textContent = "Preparando la música… " + Math.round(p * 100) + "%"; }, 120);
      const done = new Promise((r) => (mr.onstop = r)); mr.start(500); s.start(0, +rng.value, len); s.onended = () => setTimeout(() => mr.state !== "inactive" && mr.stop(), 150); await done; clearInterval(iv);
      if (dead) return;
      btxt.textContent = "Guardando…"; fill.style.transform = "scaleX(1)";
      const blob = new Blob(ch, { type: mr.mimeType || "audio/webm" }), d = toB64(new Uint8Array(await blob.arrayBuffer()));
      if (d.length >= CAP) { toast("El fragmento es demasiado pesado."); busy = false; S.ov.lock = false; busyL.hidden = true; return; }
      const r = { n: clean(opt.meta ? tIn.value : file.name.replace(/\.[^.]+$/, ""), 60) || "Canción", a: opt.meta ? clean(aIn.value, 60) : "", m: blob.type.split(";")[0] || "audio/webm", d, l: Math.round(len) };
      busy = false; S.ov.lock = false; closeOverlay();
      if (cb) cb(r); else { S.me.song = { n: r.n.slice(0, 40), m: r.m, d: r.d }; persist.me(); pushProfile(); musicStop(); toast("Música del perfil lista."); if (S.view === "profile") renderProfile(S.param); }
    } catch (e) { toast("No pude preparar el audio."); busy = false; if (S.ov) S.ov.lock = false; busyL.hidden = true; }
  } }, "Listo");
  const tIn = h("input", { id: "song-title", type: "text", maxlength: 60, placeholder: "Título", value: clean(file.name.replace(/\.[^.]+$/, ""), 60), "aria-label": "Título" }), aIn = h("input", { id: "song-artist", type: "text", maxlength: 60, placeholder: "Artista (opcional)", "aria-label": "Artista" });
  if (opt.meta) body.append(tIn, aIn);
  body.append(h("div", { class: "song-n" }, ico("music"), h("b", null, clean(file.name, 60))), h("div", { class: "hint" }, "Duración " + fmt(dur) + (dur > CLIP ? ". Se usa " + (CLIP === 60 ? "1 minuto" : CLIP + " segundos") + "." : "")), rng, lab, prev, ok);
}

/* ---------- compartir publicaciones ---------- */
function sharePost(x, c) {
  const via = x.via || fullName(c);
  sheet([
    { label: "Enviar a un chat", fn: () => sharePick(x.text, via) },
    { label: "Publicar en mi perfil", fn: () => { if (pfAdd({ kind: "post", text: x.text, via })) { toast("Publicado en tu perfil."); } } }
  ]);
}
function sharePick(text, via) {
  const rows = [];
  Object.values(S.contacts).filter((c) => !c.vis).sort((a, b) => fullName(a).localeCompare(fullName(b))).forEach((c) => rows.push(["u:" + c.id, avatarEl(c, "av sm"), fullName(c)]));
  Object.values(S.groups).forEach((g) => rows.push(["g:" + g.id, avatarEl({ id: g.id, name: g.name, avatar: g.avatar }, "av sm"), g.name]));
  const send = async (cid) => { closeOverlay(); await sendMessage(cid, { k: "share", text: String(text).slice(0, 1000), via: clean(via, 60) }); toast("Publicación enviada."); };
  const ov = h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, "Enviar a")),
    h("div", { class: "sk-body pk" }, rows.length ? rows.map(([cid, av, nm]) => h("button", { class: "pick-row", type: "button", onclick: () => send(cid) }, av, h("span", null, nm))) : h("p", { class: "hint" }, "Aún no tienes chats.")));
  openOverlay(ov);
}
function shareBubble(m, b) { b.append(h("div", { class: "shr" }, h("div", { class: "shr-h" }, icon("share"), "Publicación de " + (m.via || "alguien")), h("div", { class: "shr-t" }, linkify(m.text)))); b.classList.add("shb"); }

/* ---------- perfil publico: cualquiera que abra tu perfil recibe lo marcado como Publico ---------- */
const PQ = {};
function preqSend(uid) { if (Date.now() - (PQ[uid] || 0) < 60000) return; PQ[uid] = Date.now(); sendRaw(uid, { k: "preq" }); }
const PQR = {};
function preqHandle(env, c) {
  const u = env.from; if (Date.now() - (PQR[u] || 0) < 30000) return; PQR[u] = Date.now();
  if (c.stranger && !S.chats["u:" + u] && !c.sharedProf && !c.vis) { c.vis = true; persist.contacts(); }
  const areas = PRIV_AREAS.map((x) => x[0]).filter((a) => privAllows(a, u)); if (!areas.length) return;
  sendRaw(u, profilePayload());
  areas.forEach((a) => privSendAll(a, u));
}

/* ---------- responder mensajes (deslizar o menu) ---------- */
const validRp = (r) => r && typeof r.id === "string" && r.id.length < 64 && typeof r.u === "string" && r.u.length < 64 ? { id: r.id, u: r.u, who: clean(r.who, 40), t: clean(r.t, 90) } : undefined;
function replyClear() { S.reply = null; const b = document.getElementById("replybar"); if (b) b.remove(); }
function setReply(m, cid) {
  if (S.view !== "chat" || S.param !== cid) return;
  const mine = m.mine, uid = mine ? S.me.id : m.from, who = mine ? fullName(S.me) : fullName(S.contacts[m.from] || { name: "Contacto" });
  const t = m.tmp ? "Mensaje temporal" : previewOf(Object.assign({}, m, { mine: false })).replace(/^Tú: /, "");
  S.reply = { cid, id: m.id, u: uid, who, t: clean(t, 90) || "Mensaje" };
  let bar = document.getElementById("replybar"); if (bar) bar.remove();
  bar = h("div", { class: "replybar", id: "replybar" }, h("div", { class: "rq-in" }, h("b", null, mine ? "Tú" : who), h("span", null, S.reply.t)), h("button", { class: "ib sm", type: "button", "aria-label": "Cancelar respuesta", onclick: replyClear }, icon("close")));
  const comp = document.querySelector("#v-chat .composer"); if (comp) comp.parentNode.insertBefore(bar, comp);
  const ta = document.getElementById("composer"); if (ta) ta.focus();
}
function quoteEl(rp) {
  const nm = rp.u === S.me.id ? "Tú" : fullName(S.contacts[rp.u] || { name: rp.who || "Contacto" });
  return h("div", { class: "rq", onclick: (e) => { e.stopPropagation(); const t = S.ui.msgs && S.ui.msgs.querySelector('[data-id="' + CSS.escape(rp.id) + '"]'); if (!t) { toast("Ese mensaje ya no está."); return; } t.scrollIntoView({ block: "center", behavior: "smooth" }); t.classList.remove("hl"); void t.offsetWidth; t.classList.add("hl"); } }, h("b", null, nm), h("span", null, rp.t || ""));
}
function swipeReply(el, fn) {
  let sx = 0, sy = 0, dx = 0, on = false, lock = false, swiped = false; el.style.touchAction = "pan-y";
  el.addEventListener("pointerdown", (e) => { if (e.button > 0) return; sx = e.clientX; sy = e.clientY; dx = 0; on = true; lock = false; swiped = false; });
  el.addEventListener("pointermove", (e) => {
    if (!on) return; const x = e.clientX - sx, y = e.clientY - sy;
    if (!lock) { if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { on = false; return; } if (x > 14 && x > Math.abs(y) * 1.4) { lock = true; swiped = true; el.classList.add("swp"); try { el.setPointerCapture(e.pointerId); } catch (_) {} } else return; }
    dx = Math.max(0, Math.min(80, x)); el.style.transition = "none"; el.style.transform = "translateX(" + dx + "px)"; el.style.setProperty("--dx", dx); el.style.setProperty("--p", Math.min(1, dx / 56));
  });
  const end = () => { if (!on) return; on = false; el.style.transition = "transform .18s ease"; el.style.transform = ""; el.classList.remove("swp"); const go_ = lock && dx >= 56; lock = false; dx = 0; if (go_) { try { navigator.vibrate && navigator.vibrate(14); } catch (_) {} fn(); } };
  ["pointerup", "pointercancel"].forEach((n) => el.addEventListener(n, end));
  el.addEventListener("click", (e) => { if (swiped) { swiped = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

/* ---------- en linea ---------- */
const isOn = (uid) => !!(S.on && S.on.has(uid));
let presT = 0;
async function presPoll() {
  if (!S.hubOk || document.hidden || Date.now() - presT < 2000) return; presT = Date.now();
  const ids = Object.keys(S.contacts).filter((i) => !S.contacts[i].vis).slice(0, 60); if (!ids.length) return;
  const list = await hubReq({ t: "presence", ids }); if (!Array.isArray(list)) return;
  const old = S.on ? [...S.on].sort().join() : "", now = list.slice().sort().join(); S.on = new Set(list);
  const off = ids.filter((i) => !S.on.has(i)); S.lastSeen = S.lastSeen || {};
  if (off.length && S.view === "chat") { const sl = await hubReq({ t: "seen", ids: off }); if (Array.isArray(sl)) { sl.forEach((x) => { S.lastSeen[x.id] = x.ts; }); refreshHeader(); } }
  if (old !== now && (S.view === "list" || S.view === "chat")) { if (S.view === "list") paintList(); else refreshHeader(); }
}
setInterval(presPoll, 20000);
document.addEventListener("visibilitychange", () => { if (S.hubOk) { hubSend({ t: "away", v: document.hidden ? 1 : 0 }); if (!document.hidden) presPoll(); } });
function marquee(box) {
  if (!box) return; const t = box.firstChild; if (!t) return; const d = t.scrollWidth - box.clientWidth;
  if (d > 2 && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) { box.style.setProperty("--d", -d + "px"); box.classList.add("mq"); } else box.classList.remove("mq");
}

/* ---------- vista previa antes de enviar una foto, video o archivo ---------- */
function attachPreview(cid, file, tmp, presetCap) {
  const isImg = /^image\/(jpeg|png|webp)$/.test(file.type), isVid = /^video\//.test(file.type);
  if (!isImg && !isVid && file.size > 500 * 1024) { toast("Los archivos pueden pesar hasta 500 KB."); return; }
  const url = isImg || isVid ? URL.createObjectURL(file) : "";
  const cap = h("input", { type: "text", id: "pv-cap", placeholder: "Añade un comentario", maxlength: 300, value: presetCap || "", autocomplete: "off", "aria-label": "Comentario" });
  let sent = false;
  const go_ = () => { if (sent) return; sent = true; const c = cap.value.trim(); closeOverlay(); attach(cid, file, tmp, c); };
  const media = isImg ? h("img", { class: "pv-m", src: url, alt: "Vista previa" }) : isVid ? h("video", { class: "pv-m", src: url, controls: true, playsinline: true, muted: true }) : h("div", { class: "pv-f" }, ico("file"), h("b", null, clean(file.name, 80)), h("span", { class: "hint" }, fmtSize(file.size)));
  cap.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go_(); } };
  const ov = h("div", { class: "sk-ed pv" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cancelar", onclick: closeOverlay }, icon("close")), tmp ? h("span", { class: "pv-tmp" }, ico("timer")) : null),
    h("div", { class: "pv-body" }, media), h("div", { class: "pv-bar" }, isImg ? cap : h("div", { class: "pv-sp" }), h("button", { class: "ib send", type: "button", "aria-label": "Enviar", onclick: go_ }, icon("send"))));
  openOverlay(ov, () => { if (url) URL.revokeObjectURL(url); });
}

/* ---------- girasol: un halago, distinto al corazon ---------- */
const sunImg = (cls) => h("img", { class: "sun-i" + (cls ? " " + cls : ""), src: "icons/fx/girasol.png", alt: "", "aria-hidden": "true", draggable: "false" });
function sunBtn(x, owner, mine) {
  if (mine) {
    const n = Object.keys(x.suns || {}).length; if (!n) return null;
    return h("button", { class: "hrt cnt sun on", "aria-label": "Quién le dio girasol", onclick: (e) => { e.stopPropagation(); sheet(Object.keys(x.suns).map((u) => ({ label: fullName(S.contacts[u]), fn: () => {} }))); } }, sunImg(), h("span", null, n));
  }
  const b = h("button", { class: "hrt sun" + (x.sunned ? " on" : ""), "aria-label": "Dar girasol", onclick: (e) => { e.stopPropagation(); x.sunned = !x.sunned; (x.kindStory ? stSave : pfSave)(); sendRaw(owner, { k: "heart", t: x.kindStory ? "story" : "pitem", id: x.id, on: !!x.sunned, s: 1 }); b.classList.toggle("on", !!x.sunned); } }, sunImg());
  return b;
}
function reacts(x, owner, mine) { const a = heartBtn(x, owner, mine), b = sunBtn(x, owner, mine); return a || b ? h("div", { class: "rx" }, a, b) : null; }

/* ---------- perfil publico alojado en el servidor: se ve aunque yo no este conectado ---------- */
/* reparacion: una version anterior guardo un resumen en S.me.pubSig (la clave publica de firma). Se recupera del servidor y se avisa a los grupos */
let idRep = false;
async function identityRepair() {
  if (!S.me || idRep || validB64(S.me.pubSig)) return; idRep = true;
  try {
    const l = await hubReq({ t: "users", ids: [S.me.id] }), cd = l && l[0];
    if (!cd || !validB64(cd.pubSig) || (await idFromPubSig(cd.pubSig)) !== S.me.id) return;
    S.me.pubSig = cd.pubSig; if (!validB64(S.me.pubEnc)) S.me.pubEnc = cd.pubEnc; S.me.pubHash = ""; persist.me();
    for (const g of Object.values(S.groups)) { const i = g.members.findIndex((m) => m.id === S.me.id); if (i >= 0) g.members[i] = cardOf(S.me); }
    persist.groups();
    for (const g of Object.values(S.groups)) if (g.creator === S.me.id) await inviteAll(g.id, g.members.map((m) => m.id).filter((i) => i !== S.me.id));
  } finally { idRep = false; }
}
const hashS = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0; return s.length + ":" + x; };
function pubBundle() {
  const areas = PRIV_AREAS.map((x) => x[0]).filter(privPublic); if (!areas.length) return null;
  const items = PF.mine.filter((x) => privPublic(pfArea(x.kind))).map(pfPayload), prof = profilePayload();
  const size = () => items.reduce((n, x) => n + (x.data || "").length + (x.poster || "").length + (x.text || "").length + 300, 0) + (prof.cover || "").length + (prof.avatarHd || "").length + (prof.song ? prof.song.d.length : 0);
  if (size() > 3200000) prof.song = null; for (let i = items.length - 1; i >= 0 && size() > 3200000; i--) if (items[i].kind === "vid") items.splice(i, 1);
  return { ts: Date.now(), prof, items };
}
const pubSig = (b) => { const p = b.prof, t = (s) => (s ? s.length + ":" + s.slice(-24) : "0"); return [p.name, p.surname, p.bio, p.city, p.work, p.school, p.birth, p.fx, p.fxs, p.share, JSON.stringify(p.shop), t(p.cover), t(p.avatarHd), t(p.avatar), p.song ? t(p.song.d) : "0"].join("|") + "#" + b.items.map((x) => [x.id, x.kind, x.ts, x.name, x.price, (x.text || "").length, (x.data || "").length, (x.data || "").slice(-16)].join(",")).join(";"); };
let pubT = 0;
function pubSyncSoon(force) { clearTimeout(pubT); pubT = setTimeout(() => pubSync(force), 4000); if (typeof mdReconcileSoon === "function") mdReconcileSoon(); }
function pubSync(force) {
  if (!S.me || !S.hubOk) return; const b = pubBundle(), sig = b ? hashS(pubSig(b)) : "none";
  if (!force && S.me.pubHash === sig) return;
  if (b) hubSend({ t: "pubput", b }); else hubSend({ t: "pubdel" });
  S.me.pubHash = sig; persist.me();
}
async function pubInit() { if (typeof mdReconcileSoon === "function") mdReconcileSoon(); const l = await hubReq({ t: "pubget", id: S.me.id }); const has = Array.isArray(l) && l[0]; const b = pubBundle(); if (b && !has) pubSync(true); else if (!b && has) pubSync(true); else pubSync(false); }
const PUBF = {};
async function pubFetch(uid) {
  if (Date.now() - (PUBF[uid] || 0) < 45000 || !S.hubOk) return; PUBF[uid] = Date.now();
  const l = await hubReq({ t: "pubget", id: uid }), b = Array.isArray(l) ? l[0] : null; if (!S.contacts[uid]) return;
  const old = PF.from[uid] || [];
  if (!b || !b.prof || !Array.isArray(b.items)) { if (old.some((x) => x.pub)) { PF.from[uid] = old.filter((x) => !x.pub); pfSave(); if (S.view === "profile" && S.param && S.param.id === uid) renderProfile(S.param); } return; }
  const ids = new Set(b.items.slice(0, 70).map((x) => x && x.id)), rv = S.view; PF.batch = true; S.view = "_";
  try { applyProf(uid, b.prof); PF.from[uid] = (PF.from[uid] || []).filter((x) => !x.pub || ids.has(x.id)); b.items.slice(0, 70).forEach((p) => { if (p && p.k === "pitem") pfHandle({ from: uid }, p); }); (PF.from[uid] || []).forEach((x) => { if (ids.has(x.id)) x.pub = 1; }); }
  finally { PF.batch = false; S.view = rv; }
  pfSave(); if (S.view === "profile" && S.param && S.param.id === uid) renderProfile(S.param);
}

/* ---------- boton de acciones con burbujas ---------- */
const FAB_ITEMS = [["Nuevo chat", "pen", () => go("search")], ["Nuevo grupo", "group", () => go("group", {})], ["Música", "music", () => mediaView("song")], ["Videos", "video", () => mediaView("clip")], ["Ajustes", "gear", () => go("settings")]];
function fabDial() {
  let open = false; const f = document.createDocumentFragment();
  const set = (v) => { open = v; wrap.classList.toggle("open", v); scrim.classList.toggle("open", v); main.setAttribute("aria-expanded", v ? "true" : "false"); };
  const scrim = h("div", { class: "fab-scrim", onclick: () => set(false) });
  const main = h("button", { class: "fab", type: "button", "aria-label": "Acciones", "aria-expanded": "false", onclick: () => set(!open) }, icon("plus"));
  const items = FAB_ITEMS.map(([l, ic, fn], i) => h("button", { class: "fab-it", type: "button", style: "--i:" + i, tabindex: "-1", onclick: () => { set(false); setTimeout(fn, 140); } }, h("span", { class: "fab-l" }, l), h("span", { class: "fab-c" }, icon(ic))));
  const wrap = h("div", { class: "fabwrap" }, h("div", { class: "fab-menu" }, items), main);
  f.append(scrim, wrap); return f;
}
