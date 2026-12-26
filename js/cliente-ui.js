/* ===== app de chat: pantallas ===== */
const VIEWS = ["auth", "list", "chat", "search", "group", "profile", "settings"];
function show(v, dir) {
  const prev = S.view;
  VIEWS.forEach((x) => {
    const el = $("v-" + x), was = !el.hidden; el.hidden = x !== v;
    if (x === v && !was && prev) { el.classList.remove("in-fwd", "in-back"); void el.offsetWidth; el.classList.add(dir === "back" ? "in-back" : "in-fwd"); }
  });
  S.view = v; if (v !== "profile" && typeof musicStop === "function") musicStop();
}
function render(v, p, dir) {
  S.param = p == null ? null : p; show(v, dir);
  ({ auth: renderAuth, list: renderList, chat: renderChat, search: renderSearch, group: renderGroup, profile: renderProfile, settings: renderSettings })[v](p);
}
function go(v, p) { history.pushState({ v, p: p == null ? null : p }, ""); render(v, p, "fwd"); }
function back() { if (history.state && history.state.v !== "list" && history.state.v !== "auth" && history.length > 1) history.back(); else render("list", null, "back"); }
window.addEventListener("popstate", (e) => { if (S.ov) { if (S.ov.lock) { history.pushState({ v: "ov" }, ""); return; } teardownOverlay(); return; } const st = e.state; if (!S.me) return render("auth"); if (!st) return render("list", null, "back"); render(st.v, st.p, "back"); });
let toastT = null;
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = true; void t.offsetWidth; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3200); }
function fatal(msg) { toast(msg); }
function refreshUI() { updateTitle(); if (S.view === "list") { paintList(); paintStatus(); paintStrip(); } else if (S.view === "chat") { paintMsgs(); refreshHeader(); } }
function sheet(items) {
  const close = () => { ov.classList.add("out"); setTimeout(() => ov.remove(), 180); };
  const ov = h("div", { class: "sheet", onclick: (e) => { if (e.target === ov) close(); } },
    h("div", null, items.map((it) => h("button", { class: "row", style: it.danger ? "color:var(--danger)" : "", onclick: (e) => {
      if (it.confirm && !e.currentTarget.dataset.sure) { e.currentTarget.dataset.sure = "1"; e.currentTarget.querySelector(".t").textContent = "¿Seguro? Toca otra vez"; return; }
      close(); it.fn();
    } }, h("div", { class: "mid" }, h("div", { class: "t" }, it.label))))));
  document.body.append(ov);
}
function lightbox(src) { const l = h("div", { class: "lightbox", onclick: () => closeOverlay() }, h("img", { src, alt: "Foto" })); openOverlay(l); }
function pickImage(cb) {
  const i = h("input", { type: "file", accept: "image/*", style: "display:none" }); document.body.append(i);
  i.onchange = () => { if (i.files[0]) cb(i.files[0]); i.remove(); }; i.click();
}
function avatarEl(e, cls) {
  const el = h("div", { class: cls || "av" }), name = e.name || e.title || "?";
  if (e.avatar) el.style.backgroundImage = 'url("' + e.avatar + '")';
  else { el.style.background = colorOf(e.id || name); if (e.name || e.title) el.textContent = ((name[0] || "?") + (e.surname ? e.surname[0] : "")).toUpperCase(); else el.append(icon("user")); }
  return el;
}
function chatEntity(cid) {
  if (cid[0] === "u") { const c = S.contacts[chatKeyOf(cid)] || { id: chatKeyOf(cid), name: "Desconocido", surname: "" }; return { title: fullName(c), av: c }; }
  const g = S.groups[chatKeyOf(cid)] || { id: chatKeyOf(cid), name: "Grupo" }; return { title: g.name, av: { id: g.id, name: g.name, surname: "", avatar: g.avatar || "" } };
}

/* ---------- registro ---------- */
let probePeer = null;
async function probeRoom(code) {
  try {
    for (let i = 0; i < 60 && typeof Peer === "undefined"; i++) await sleep(100);
    if (typeof Peer === "undefined") return null;
    if (!probePeer || probePeer.destroyed) probePeer = await new Promise((res, rej) => { const p = new Peer(); p.on("open", () => res(p)); p.on("error", (e) => rej(e)); setTimeout(() => rej(new Error("t")), 12000); });
    const p = probePeer;
    return await new Promise((res) => {
      let done = false; const c = p.connect("cuch-h-" + code, { reliable: true });
      const onErr = (e) => { if (e && e.type === "peer-unavailable") end(null); };
      const end = (r) => { if (done) return; done = true; clearTimeout(t); try { p.off("error", onErr); } catch (e) {} try { c.close(); } catch (e) {} res(r); };
      const t = setTimeout(() => end(null), 9000); p.on("error", onErr); c.on("data", (d) => { if (d && d.t === "info") end(d); }); c.on("error", () => end(null));
    });
  } catch (e) { probePeer = null; return null; }
}
function headerCard(P, edit, onChange) {
  const cover = h("div", { class: "cover" }); if (P.cover) cover.style.backgroundImage = 'url("' + P.cover + '")';
  const av = avatarEl(P, "av pavatar");
  if (edit) {
    const chCover = () => pickImage(async (f) => { const d = await cropImage(f, { aspect: 16 / 7, out: [1280, 560], q: 0.86, max: 330000, title: "Encuadre de la portada" }); if (!d) return; onChange("cover", d); cover.style.backgroundImage = 'url("' + d + '")'; });
    cover.append(h("button", { type: "button", class: "pick", onclick: () => (P.cover ? sheet([{ label: "Ver portada", fn: () => lightbox(P.cover) }, { label: "Cambiar portada", fn: chCover }]) : chCover()) }, "Portada"));
    const chAv = () => pickImage(async (f) => { const d = await cropImage(f, { aspect: 1, out: [640, 640], q: 0.88, max: 240000, round: true, title: "Encuadre de la foto" }); if (!d) return; const t = await thumbOf(d, 96, 0.72); onChange("avatar", t); onChange("avatarHd", d); av.style.background = ""; av.textContent = ""; av.style.backgroundImage = 'url("' + d + '")'; });
    av.style.cursor = "pointer"; av.onclick = () => (P.avatarHd || P.avatar ? sheet([{ label: "Ver foto", fn: () => lightbox(P.avatarHd || P.avatar) }, { label: "Cambiar foto", fn: chAv }]) : chAv());
  }
  return h("div", null, cover, av);
}
function renderAuth() {
  const v = $("v-auth"); v.textContent = "";
  const D = S.draft = S.draft || { avatar: "", cover: "", name: "", surname: "", birth: "", city: "", bio: "" };
  const room = { value: CONFIG.SALA };   // la sala es fija (js/config.js) y no se muestra
  const sala = h("span", { class: "sala", "data-s": "wait" }, signal(0, "Buscando el servidor"));
  const sigOf = { wait: [1, "Buscando el servidor"], on: [3, "Servidor disponible"], off: [0, "Servidor no encontrado"] };
  const err = h("p", { class: "err", hidden: true });
  const btn = h("button", { class: "btn", type: "button", disabled: true }, "Crear cuenta");
  const inp = (id, label, key, attrs) => h("label", { class: "field", for: id }, label, h(attrs && attrs.tag === "textarea" ? "textarea" : "input", Object.assign({ id, type: "text", value: D[key], maxlength: 40, oninput: (e) => { D[key] = e.target.value; upd(); } }, attrs || {})));
  const setSala = (s, t) => { sala.dataset.s = s; const [l, lab] = sigOf[s] || sigOf.wait; sala.textContent = ""; sala.append(signal(l, t || lab)); upd(); };
  const upd = () => (btn.disabled = sala.dataset.s !== "on" || !clean(D.name) || !clean(D.surname));
  let seq = 0;
  const check = async () => { const code = slug(room.value); if (!code) return setSala("off"); const s = ++seq; if (sala.dataset.s !== "on") setSala("wait", "Buscando…"); const info = await probeRoom(code); if (s !== seq || S.view !== "auth") return; setSala(info ? "on" : "off", info ? "Servidor abierto" : "Servidor no encontrado"); };
  const poll = setInterval(() => { if (S.view !== "auth") clearInterval(poll); else check(); }, 15000);
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = "Creando cuenta…"; err.hidden = true;
    try {
      const idn = await genIdentity(), code = slug(room.value);
      S.me = { id: idn.id, name: clean(D.name, 30), surname: clean(D.surname, 30), avatar: D.avatar, avatarHd: D.avatarHd || "", cover: D.cover, birth: clean(D.birth, 12), city: clean(D.city, 40), bio: clean(D.bio, 300), room: code, pubEnc: idn.pubEnc, pubSig: idn.pubSig, number: "", created: Date.now() };
      S.keys = idn.keys; S.room = code; await KV.set("keys", idn.keys); await persist.me(); startNet();
      for (let i = 0; i < 80 && !S.me.number; i++) await sleep(250);
      if (!S.me.number) throw new Error("sin servidor");
      history.replaceState({ v: "list" }, ""); S.draft = null; render("list");
    } catch (e) {
      try { S.peer && S.peer.destroy(); } catch (x) {} S.peer = null; S.hub = null; S.hubOk = false; S.hubBusy = false; clearTimeout(S.hubRetry);
      S.me = null; S.keys = null; await KV.set("me", null); await KV.set("keys", null);
      err.textContent = "No se pudo crear la cuenta. Revisa que el servidor esté abierto con ese código."; err.hidden = false; btn.textContent = "Crear cuenta"; upd(); check();
    }
  };
  const mig = () => migrateButton("Traer mi cuenta de la dirección anterior", "cliente", () => location.replace(location.pathname), location.hash === "#migrar");
  v.append(h("div", { class: "scroll" },
    h("div", { class: "form" },
            h("div", { style: "display:flex;justify-content:space-between;align-items:center" }, h("h1", { style: "margin:8px 0 4px;font-size:1.8rem" }, "Zeply"), sala),
      ZP_OLD || location.hash !== "#migrar" ? null : h("div", { style: "margin:6px 0 10px;display:grid;gap:6px" }, mig(), h("p", { class: "hint" }, "O crea una cuenta nueva:")),
      h("p", { class: "hint" }, "Crea tu cuenta. Tus datos y tus claves se quedan en este teléfono."),
      headerCard(D, true, (k, val) => (D[k] = val)),
      inp("a-name", "Nombre", "name", { autocomplete: "given-name", maxlength: 30 }), inp("a-surname", "Apellido", "surname", { autocomplete: "family-name", maxlength: 30 }),
      h("details", null, h("summary", { class: "hint", style: "cursor:pointer;padding:6px 0" }, "Más datos (opcional)"),
        h("div", { style: "display:grid;gap:12px;margin-top:10px" }, inp("a-birth", "Fecha de nacimiento", "birth", { type: "date", maxlength: 12 }), inp("a-city", "Ciudad", "city"), inp("a-bio", "Sobre mí", "bio", { tag: "textarea", maxlength: 300, rows: 3 }))),
      err, btn, h("p", { class: "hint" }, "Se te asignará un número de teléfono falso para que te encuentren, además de tu nombre."),
      ZP_OLD || location.hash === "#migrar" ? null : h("div", { style: "margin-top:6px" }, mig()))));
  upd(); check();
}

/* indicador de senal tipo wifi: nivel 0 a 3 */
const signal = (lvl, label) => { const e = h("span", { class: "sig", "data-l": lvl, role: "img", "aria-label": label, title: label }, h("i"), h("i"), h("i")); return e; };

/* ---------- lista de chats ---------- */
function renderList() {
  const v = $("v-list"); v.textContent = ""; v.style.position = "relative";
  const status = h("div", { class: "status" }), strip = h("div", { class: "stbar" }), list = h("div", { class: "scroll" });
  v.append(h("div", { class: "bar" }, h("h1", null, "Zeply"), h("button", { class: "ib", "aria-label": "Buscar", onclick: () => go("search") }, icon("search")), h("button", { class: "ib", "aria-label": "Mi perfil", onclick: () => go("profile", { t: "me" }) }, avatarEl(S.me, "av sm"))),
    status, strip, list, fabDial());
  S.ui.list = list; S.ui.status = status; S.ui.strip = strip; paintStrip(); paintList(); paintStatus();
  list.classList.add("enter"); setTimeout(() => list.classList.remove("enter"), 900);
}
function paintStatus() {
  const s = S.ui.status; if (!s) return;
  const on = S.hubOk; s.className = "status " + (on ? "on" : "off"); s.textContent = "";
  s.append(on ? signal(3, "Conectado") : S.peerOpen ? signal(2, "Sin servidor: solo chat directo") : signal(0, "Sin conexión"));
  if (on && S.vapid && pushOk() && Notification.permission === "default") s.append(h("button", { class: "ib", style: "margin-left:auto;width:auto;padding:0 10px;gap:6px;font-size:.8rem;display:inline-flex;align-items:center", onclick: () => syncPush(true) }, icon("bell"), "Activar avisos"));
  else if (on && S.pushOn) s.append(h("span", { style: "margin-left:auto;display:inline-flex;gap:4px;align-items:center" }, icon("bell"), "Avisos activos"));
}
function paintList() {
  const l = S.ui.list; if (!l) return; l.textContent = "";
  const all = Object.values(S.chats).filter((c) => c.last), arch = all.filter((c) => c.arch);
  if (S.showArch && !arch.length) S.showArch = false;
  const chats = (S.showArch ? arch : all.filter((c) => !c.arch)).sort((a, b) => (b.pin || 0) - (a.pin || 0) || b.ts - a.ts);
  if (ZP_OLD && S.newOk && !S.showArch) l.append(h("button", { class: "row arch-row moved-row", onclick: () => { location.href = ZP.nuevo + "/#migrar"; } }, icon("share"), h("div", { class: "mid" }, h("div", { class: "t" }, "Zeply tiene nueva dirección")), icon("back")));
  if (S.showArch) l.append(h("button", { class: "row arch-row", onclick: () => { S.showArch = false; paintList(); } }, icon("back"), h("div", { class: "mid" }, h("div", { class: "t" }, "Archivados"))));
  else if (arch.length) l.append(h("button", { class: "row arch-row", onclick: () => { S.showArch = true; paintList(); } }, icon("archive"), h("div", { class: "mid" }, h("div", { class: "t" }, "Archivados")), h("span", { class: "hint" }, arch.length)));
  if (!chats.length && !S.showArch && !arch.length) { l.append(h("div", { class: "empty" }, "Todavía no tienes chats.", h("br"), "Toca el botón + para buscar a alguien por su nombre o su número.")); return; }
  chats.forEach((c) => {
    const e = chatEntity(c.id), ty = S.typing[c.id] && S.typing[c.id].until > Date.now();
    const row = h("button", { class: "row", onclick: () => go("chat", c.id) }, avatarEl(e.av, "av" + (c.id[0] === "u" && isOn(chatKeyOf(c.id)) ? " on" : "")),
      h("div", { class: "mid" }, h("div", { class: "t" }, e.title), h("div", { class: "s", style: ty ? "color:var(--accent)" : "" }, !ty && c.last.ic ? ico(c.last.ic) : null, ty ? h("span", { class: "typing" }, "escribiendo", h("i"), h("i"), h("i")) : c.last.text)),
      h("div", { class: "r" }, h("span", null, fmtHM(c.last.ts)), c.unread ? h("span", { class: "badge" + (c.mute ? " mute" : "") }, c.unread) : null, c.pin || c.mute ? h("span", { class: "flags" }, c.mute ? icon("belloff") : null, c.pin ? icon("pin") : null) : null));
    onHold(row, () => peekChat(c.id)); l.append(row);
  });
}
setInterval(() => { if (S.view === "list") paintList(); }, 30000);

/* ---------- chat ---------- */
function tickOf(m) {
  if (m.st === "fail") return ["alert", "fail"];
  const lv = Object.values(m.rc || {}), need = (m.to || []).length;
  const min = need && lv.length >= need ? Math.min(...lv.map((x) => (x === "r" ? 2 : 1))) : 0;
  if (min === 2) return ["check2", "read"]; if (min === 1) return ["check2", ""];
  return m.st === "sent" ? ["check", ""] : ["clock", ""];
}
function saveFile(m) {
  const url = URL.createObjectURL(new Blob([fromB64(m.data)], { type: m.mime || "application/octet-stream" }));
  const a = h("a", { href: url, download: m.name || "archivo" }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
function bubble(m, cid) {
  if (m.k === "sys") return h("div", { class: "day" }, m.text);
  if (m.k === "call") return h("div", { class: "callmsg" + (m.status === "missed" || m.status === "failed" ? " bad" : "") }, ico(m.video ? "video" : "phone"), h("span", null, m.text), h("small", null, fmtHM(m.ts)));
  if (m.tmp) return tmpBubble(m, cid);
  const b = h("div", { class: "b " + (m.mine ? "me" : "them") });
  if (!m.mine && cid[0] === "g") b.append(h("div", { class: "who", style: "color:" + colorOf(m.from) }, fullName(S.contacts[m.from])));
  if (m.k === "img") {
    const src = "data:" + (m.mime || "image/jpeg") + ";base64," + m.data;
    b.append(h("img", { class: "pic", src, alt: "Foto", onclick: () => lightbox(src) })); if (m.text) b.append(h("div", null, m.text));
  } else if (m.k === "file") {
    b.append(h("div", { class: "file" }, ico("file"), h("div", { style: "min-width:0" }, h("div", { style: "font-weight:600;overflow-wrap:anywhere" }, m.name || "Archivo"), h("div", { class: "hint" }, fmtSize(m.size || 0) + " · ", h("a", { href: "#", onclick: (e) => { e.preventDefault(); saveFile(m); } }, "Guardar")))));
  } else if (m.k === "video") {
    videoBubble(m, b);
  } else if (m.k === "loc") {
    locBubble(m, b);
  } else if (m.k === "share") {
    shareBubble(m, b);
  } else if (m.k === "sticker") {
    stkBubble(m, b);
  } else if (m.k === "voice") {
    b.append(Voice.bubble(m, cid)); b.classList.add("vb");
  } else b.append(linkify(m.text));
  const t = m.mine ? tickOf(m) : null;
  b.append(h("span", { class: "meta" }, fmtHM(m.ts), m.mine ? h("span", { class: "tick " + t[1] }, ico(t[0])) : null)); return b;
}
function paintMsgs(stick) {
  const el = S.ui.msgs; if (!el || S.view !== "chat") return;
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 140; el.textContent = ""; let last = "";
  const list = getMsgs(S.param).slice(-300);
  if (!list.length) el.append(h("div", { class: "day" }, "Escribe el primer mensaje. Todo va cifrado."));
  S.seen = S.seen || {}; const first = !S.seen[S.param], seen = (S.seen[S.param] = S.seen[S.param] || new Set()); let fresh = 0;
  list.forEach((m) => {
    const d = fmtDay(m.ts); if (d !== last) { el.append(h("div", { class: "day" }, d)); last = d; }
    const bb = bubble(m, S.param); if (m.k !== "sys" && m.k !== "call") { onHold(bb, () => msgMenu(m, S.param)); swipeReply(bb, () => setReply(m, S.param)); bb.dataset.id = m.id; if (m.rp) bb.prepend(quoteEl(m.rp)); } if (!first && !seen.has(m.id)) { bb.classList.add("pop"); fresh++; } seen.add(m.id); el.append(bb);
  });
  if (stick) el.scrollTop = el.scrollHeight; else if (near) el.scrollTo({ top: el.scrollHeight, behavior: fresh ? "smooth" : "auto" });
}
function seenText(ts) {
  const d = new Date(ts), n = new Date(), hm = fmtHM(ts), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), diff = Math.round((day(n) - day(d)) / 86400000);
  return "últ. vez " + (diff <= 0 ? "hoy " + hm : diff === 1 ? "ayer " + hm : d.getDate() + "/" + (d.getMonth() + 1) + " " + hm);
}
function refreshHeader() {
  const sub = S.ui.sub; if (!sub || S.view !== "chat") return; const cid = S.param, ty = S.typing[cid], on = cid[0] === "u" && isOn(chatKeyOf(cid));
  sub.textContent = ""; if (S.ui.hav) S.ui.hav.classList.toggle("on", on);
  if (ty && ty.until > Date.now()) sub.append(h("span", { class: "typing" }, (cid[0] === "g" ? fullName(S.contacts[ty.who]) + " está escribiendo" : "escribiendo"), h("i"), h("i"), h("i")));
  else if (on) sub.append(h("span", { class: "onl" }, "en línea"));
  else sub.textContent = cid[0] === "u" ? (S.lastSeen && S.lastSeen[chatKeyOf(cid)] ? seenText(S.lastSeen[chatKeyOf(cid)]) : (S.contacts[chatKeyOf(cid)] || {}).number || "") : ((S.groups[chatKeyOf(cid)] || { members: [] }).members.length + " miembros");
}
async function attach(cid, file, tmp, cap) {
  try {
    if (/^image\/(jpeg|png|webp)$/.test(file.type)) {
      let q = 0.72, max = 1280, r;
      for (let i = 0; i < 4; i++) { r = await resizeImage(file, max, q); if (r.dataUrl.length * 0.75 < 450000) break; q -= 0.1; max -= 220; }
      await sendMessage(cid, { k: "img", mime: "image/jpeg", data: r.dataUrl.split(",")[1], w: r.w, h: r.h, text: cap || "", tmp: tmp ? 1 : undefined });
    } else if (/^video\//.test(file.type)) {
      await sendVideoFile(cid, file, tmp); return;
    } else {
      if (file.size > 500 * 1024) { toast("Los archivos pueden pesar hasta 500 KB."); return; }
      await sendMessage(cid, { k: "file", name: clean(file.name, 80), mime: file.type || "application/octet-stream", size: file.size, data: toB64(new Uint8Array(await file.arrayBuffer())) });
    }
    paintMsgs(true);
  } catch (e) { toast("No se pudo enviar el archivo."); }
}
function renderChat(cid) {
  const v = $("v-chat"); v.textContent = ""; ensureChat(cid); S.reply = null;
  const ent = chatEntity(cid), sub = h("div", { class: "hint", style: "font-size:.8rem;line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" });
  const msgs = h("div", { class: "msgs" }), T = { on: false };
  const ta = h("textarea", { rows: 1, placeholder: "Mensaje", "aria-label": "Mensaje", id: "composer" });
  const file = h("input", { type: "file", style: "display:none", onchange: () => { if (file.files[0]) attachPreview(cid, file.files[0], T.on); file.value = ""; } });
  let lastTyping = 0;
  const sendBtn = h("button", { class: "ib send", "aria-label": "Enviar", onclick: () => doSend(), hidden: true }, icon("send"));
  const micBtn = h("button", { class: "ib micb", "aria-label": "Mantén presionado para grabar un mensaje de voz" }, icon("mic"));
  const recDot = h("i", { class: "recdot" }), recTime = h("span", { class: "rectime" }, "0:00"), recWave = h("div", { class: "recwave" });
  const recHint = h("span", { class: "rechint" }, icon("back"), "Desliza para cancelar");
  const lockHint = h("div", { class: "lockhint" }, ico("lock"), h("i", { class: "chev" }));
  const recTrash = h("button", { class: "ib", "aria-label": "Descartar grabación", type: "button" }, icon("trash")), recSend = h("button", { class: "ib send", "aria-label": "Enviar mensaje de voz", type: "button" }, icon("send"));
  const recbar = h("div", { class: "recbar" }, recTrash, recDot, recTime, recHint, recWave, recSend);
  const tmpBtn = h("button", { class: "ib tmpt", "aria-label": "Mensajes temporales", onclick: () => { T.on = !T.on; tmpBtn.classList.toggle("on", T.on); composer.classList.toggle("istmp", T.on); ta.placeholder = T.on ? "Mensaje temporal" : "Mensaje"; toast(T.on ? "Temporales activados: se ven una sola vez." : "Temporales desactivados."); } }, icon("timer"));
  const composer = h("div", { class: "composer" }, h("button", { class: "ib", "aria-label": "Adjuntar", onclick: () => sheet([{ label: "Foto, video o archivo", fn: () => file.click() }, { label: "Ubicación", fn: () => locSend(cid) }]) }, icon("clip")), h("button", { class: "ib", "aria-label": "Stickers", onclick: () => stkTray(cid) }, icon("sticker")), tmpBtn, ta, file, sendBtn, micBtn, recbar, lockHint);
  /* Voz estilo WhatsApp: mantén presionado y suelta para enviar; desliza a la izquierda para cancelar; desliza arriba para fijar la grabación */
  let vs = null;
  const endRec = () => { composer.classList.remove("recording", "locked", "cancel"); recWave.textContent = ""; micBtn.style.transform = ""; vs = null; };
  const finishRec = async (s) => {
    if (s.over) return; s.over = true;
    try {
      const r = await s.rec.stop(); endRec(); if (!r) { toast("No se pudo grabar el audio."); return; }
      if (r.dur < 1) { toast("Mensaje muy corto."); return; }
      await sendMessage(cid, { k: "voice", mime: r.mime, data: r.data, dur: r.dur, wave: r.wave, tmp: T.on ? 1 : undefined }); paintMsgs(true);
    } catch (e) { endRec(); toast("No se pudo enviar el audio."); }
  };
  const cancelRec = (s) => { if (s.over) return; s.over = true; try { s.rec.cancel(); } catch (e) {} endRec(); };
  micBtn.addEventListener("contextmenu", (e) => e.preventDefault());
  micBtn.addEventListener("pointerdown", async (e) => {
    e.preventDefault(); if (vs) return;
    try { micBtn.setPointerCapture(e.pointerId); } catch (x) {}
    const s = vs = { sx: e.clientX, sy: e.clientY, down: true, locked: false, over: false, rec: null, t0: Date.now() };
    let rec; try { rec = await Voice.record(); } catch (err) { vs = null; toast(err && err.name === "NotAllowedError" ? "Permite el micrófono para grabar." : "Este teléfono no puede grabar audio."); return; }
    s.rec = rec;
    if (!s.down) { rec.cancel(); vs = null; toast("Listo. Mantén presionado el micrófono para grabar."); return; }
    composer.classList.add("recording"); recWave.textContent = ""; recTime.textContent = "0:00"; if (navigator.vibrate) navigator.vibrate(12);
    rec.onlevel = (lv, t) => { recTime.textContent = Voice.fmt(t); const b = h("i"); b.style.height = Math.max(10, Math.round(lv * 100)) + "%"; recWave.append(b); while (recWave.childNodes.length > 36) recWave.firstChild.remove(); };
    rec.onmax = () => { toast("Máximo " + Voice.MAX / 60 + " minutos."); finishRec(s); };
  });
  micBtn.addEventListener("pointermove", (e) => {
    const s = vs; if (!s || !s.down || s.locked || s.over || !s.rec) return;
    const dx = e.clientX - s.sx, dy = e.clientY - s.sy;
    micBtn.style.transform = "translate(" + Math.min(0, Math.max(-140, dx)) + "px," + Math.min(0, Math.max(-90, dy)) + "px) scale(1.35)";
    composer.classList.toggle("cancel", dx < -90);
    if (dy < -80) { s.locked = true; composer.classList.add("locked"); micBtn.style.transform = ""; if (navigator.vibrate) navigator.vibrate(15); }
  });
  const up = (e) => {
    const s = vs; if (!s) return; s.down = false; try { micBtn.releasePointerCapture(e.pointerId); } catch (x) {}
    if (!s.rec) return;
    if (s.locked || s.over) return;
    const dx = e.clientX - s.sx;
    if (dx < -90) cancelRec(s); else if (Date.now() - s.t0 < 400) { cancelRec(s); toast("Mantén presionado para grabar, suelta para enviar."); } else finishRec(s);
  };
  micBtn.addEventListener("pointerup", up); micBtn.addEventListener("pointercancel", up);
  const act = (btn, fn) => { btn.addEventListener("pointerup", (e) => { e.preventDefault(); fn(); }); btn.addEventListener("click", (e) => e.preventDefault()); btn.addEventListener("contextmenu", (e) => e.preventDefault()); };
  act(recSend, () => { if (vs && vs.rec) finishRec(vs); });
  act(recTrash, () => { if (vs && vs.rec) cancelRec(vs); });
  const fit = () => { ta.style.height = "auto"; ta.style.height = Math.min(120, ta.scrollHeight) + "px"; };
  const syncBtn = () => { const t = !!ta.value.trim(); sendBtn.hidden = !t; micBtn.hidden = t; };
  const doSend = async () => { const text = ta.value.trim(); if (!text) return; ta.value = ""; fit(); syncBtn(); await sendMessage(cid, { k: "text", text: text.slice(0, 4000), tmp: T.on ? 1 : undefined }); paintMsgs(true); };
  ta.oninput = () => { fit(); syncBtn(); if (Date.now() - lastTyping > 3000 && ta.value) { lastTyping = Date.now(); sendEph(cid, { k: "typing" }); } };
  ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches) { e.preventDefault(); doSend(); } };
  v.append(h("div", { class: "bar chatbar" }, h("button", { class: "ib", "aria-label": "Volver", onclick: back }, icon("back")),
    h("button", { style: "display:flex;gap:10px;align-items:center;flex:1;min-width:0;text-align:left", onclick: () => go("profile", cid[0] === "u" ? { t: "u", id: chatKeyOf(cid) } : { t: "g", id: chatKeyOf(cid) }) }, S.ui.hav = avatarEl(ent.av, "av sm"), h("div", { style: "min-width:0;flex:1" }, h("div", { class: "mq-box" }, h("span", { class: "mq-t" }, ent.title)), sub)),
    cid[0] === "u" ? h("button", { class: "ib", "aria-label": "Llamar", onclick: () => startCall(chatKeyOf(cid), false) }, icon("phone")) : null, cid[0] === "u" ? h("button", { class: "ib", "aria-label": "Videollamada", onclick: () => startCall(chatKeyOf(cid), true) }, icon("video")) : null,
    h("button", { class: "ib", "aria-label": "Más", onclick: () => sheet([{ label: cid[0] === "u" ? "Ver perfil" : "Info del grupo", fn: () => go("profile", cid[0] === "u" ? { t: "u", id: chatKeyOf(cid) } : { t: "g", id: chatKeyOf(cid) }) }, { label: "Borrar chat", danger: true, confirm: true, fn: () => { delete S.chats[cid]; msgsCache[cid] = []; persist.chats(); persist.msgs(cid); back(); } }]) }, icon("more"))),
    msgs, composer);
  S.ui.msgs = msgs; S.ui.sub = sub; if (S.seen) delete S.seen[cid]; paintMsgs(true); refreshHeader(); markRead(cid); presPoll(); requestAnimationFrame(() => marquee(v.querySelector(".mq-box")));
}

/* ---------- buscar ---------- */
function renderSearch() {
  const v = $("v-search"); v.textContent = "";
  const res = h("div", { class: "scroll" }), q = h("input", { type: "text", placeholder: "Nombre, apellido o número", "aria-label": "Buscar", style: "flex:1;min-width:0;border:0;outline:0;background:var(--panel);border-radius:20px;padding:10px 14px", autocomplete: "off" });
  v.append(h("div", { class: "bar" }, h("button", { class: "ib", "aria-label": "Volver", onclick: back }, icon("back")), q), res);
  let seq = 0;
  const row = (c, sub, fn, pf) => h("button", { class: "row", onclick: fn }, (() => { const a = avatarEl(c, "av"); if (pf) a.onclick = (e) => { e.stopPropagation(); pf(); }; return a; })(), h("div", { class: "mid" }, h("div", { class: "t" }, fullName(c)), h("div", { class: "s" }, sub)));
  const open = async (card) => { const c = await ensureContact(card); if (!c) { toast("No se pudo abrir ese contacto."); return; } ensureChat("u:" + c.id); go("chat", "u:" + c.id); };
  const paint = async () => {
    const term = norm(q.value), s = ++seq; res.textContent = "";
    const mine = Object.values(S.contacts).filter((c) => !c.vis).filter((c) => !term || norm(fullName(c) + " " + (c.number || "")).includes(term));
    if (mine.length) { res.append(h("div", { class: "sec" }, "Contactos")); mine.forEach((c) => res.append(row(c, c.number || "", () => open(c)))); }
    if (term.length >= 2) {
      if (!S.hubOk) { res.append(h("div", { class: "empty" }, "Para buscar personas nuevas necesitas conexión con el servidor.")); return; }
      const list = await hubReq({ t: "search", q: q.value }); if (s !== seq) return;
      const fresh = (list || []).filter((c) => !S.contacts[c.id]);
      if (fresh.length) { res.append(h("div", { class: "sec" }, "Personas")); fresh.forEach((c) => res.append(row(c, c.number, () => open(c), async () => { const k = await ensureContact(c, { stranger: true, vis: true }); if (k) go("profile", { t: "u", id: k.id }); }))); }
      else if (!mine.length) res.append(h("div", { class: "empty" }, "No encontré a nadie con “" + q.value + "”."));
    } else if (!mine.length) res.append(h("div", { class: "empty" }, "Escribe un nombre, un apellido o un número (+99 …) para buscar."));
  };
  let deb = null; q.oninput = () => { clearTimeout(deb); deb = setTimeout(paint, 300); }; paint(); q.focus();
}

/* ---------- grupos ---------- */
function renderGroup(p) {
  const v = $("v-group"); v.textContent = ""; const adding = p && p.add, sel = new Set();
  const name = h("input", { type: "text", id: "g-name", placeholder: "Nombre del grupo", maxlength: 40, "aria-label": "Nombre del grupo", class: "g-name" });
  const existing = adding ? S.groups[p.add].members.map((m) => m.id) : [];
  const cands = Object.values(S.contacts).filter((c) => !c.vis && !existing.includes(c.id)).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const btn = h("button", { class: "btn", style: "margin:12px 16px;width:auto" }, adding ? "Añadir" : "Crear grupo");
  const list = h("div", { class: "scroll" });
  const upd = () => { btn.classList.toggle("dim", !sel.size || (!adding && !clean(name.value))); btn.textContent = (adding ? "Añadir" : "Crear grupo") + (sel.size ? " (" + sel.size + ")" : ""); };
  name.oninput = upd;
  if (!cands.length) list.append(h("div", { class: "empty" }, "Primero busca y habla con alguien para tenerlo como contacto."));
  cands.forEach((c) => { const chk = h("span", { class: "chk" }, ico("check")); list.append(h("button", { class: "row", onclick: () => { if (sel.has(c.id)) sel.delete(c.id); else sel.add(c.id); chk.classList.toggle("on", sel.has(c.id)); upd(); } }, avatarEl(c, "av"), h("div", { class: "mid" }, h("div", { class: "t" }, fullName(c)), h("div", { class: "s" }, c.number || "")), chk)); });
  btn.onclick = async () => { if (!adding && !clean(name.value)) { toast("Ponle un nombre al grupo."); name.focus(); return; } if (!sel.size) { toast("Elige al menos una persona."); return; } btn.disabled = true; if (adding) { await addMembers(p.add, [...sel]); history.back(); } else { const gid = await createGroup(clean(name.value, 40), [...sel]); history.replaceState({ v: "chat", p: "g:" + gid }, ""); render("chat", "g:" + gid); } };
  v.append(h("div", { class: "bar" }, h("button", { class: "ib", "aria-label": "Volver", onclick: back }, icon("back")), h("h1", null, adding ? "Añadir miembros" : "Nuevo grupo")), adding ? null : h("div", { class: "g-namebox" }, name), list, btn);
  if (!adding) name.focus();
}
async function createGroup(name, ids) {
  const gid = rid(), members = [cardOf(S.me), ...ids.map((i) => cardOf(S.contacts[i]))];
  S.groups[gid] = { id: gid, name, creator: S.me.id, key: newGroupKeyB64(), members, ts: Date.now() };
  ensureChat("g:" + gid); sysMsg("g:" + gid, "Creaste el grupo “" + name + "”"); persist.groups();
  await inviteAll(gid, ids); return gid;
}
const groupPayload = (g) => ({ k: "ginv", g: { id: g.id, name: g.name, creator: g.creator, key: g.key, members: g.members, avatar: g.avatar || "" } });
const validGAv = (s) => typeof s === "string" && s.length < 24000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(s);
/* el creador cambia nombre o foto y todos los miembros lo reciben */
async function groupEdit(gid, ch) {
  const g = S.groups[gid]; if (!g || g.creator !== S.me.id) return;
  if (ch.name && clean(ch.name, 40) && clean(ch.name, 40) !== g.name) { g.name = clean(ch.name, 40); sysMsg("g:" + gid, "Cambiaste el nombre del grupo a “" + g.name + "”"); }
  if (ch.avatar !== undefined && (ch.avatar === "" || validGAv(ch.avatar)) && ch.avatar !== (g.avatar || "")) { g.avatar = ch.avatar; sysMsg("g:" + gid, ch.avatar ? "Cambiaste la foto del grupo" : "Quitaste la foto del grupo"); }
  persist.groups(); persist.chats(); refreshUI();
  const pl = { k: "gedit", g: gid, name: g.name, avatar: g.avatar || "" };
  for (const m of g.members) if (m.id !== S.me.id) await sendRaw(m.id, pl);
}
function groupRename(g) {
  const inp = h("input", { id: "g-name", type: "text", maxlength: 40, value: g.name, "aria-label": "Nombre del grupo" });
  const ok = h("button", { class: "stc-save", type: "button", onclick: () => { const n = clean(inp.value, 40); if (!n) return toast("Escribe un nombre."); closeOverlay(); groupEdit(g.id, { name: n }); setTimeout(() => S.view === "profile" && renderProfile(S.param), 50); } }, "Guardar");
  openOverlay(h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, "Nombre del grupo")), h("div", { class: "sk-body pk" }, inp, ok)));
}
function groupPhoto(g) {
  pickImage(async (f) => { const d = await cropImage(f, { aspect: 1, out: [320, 320], q: 0.8, max: 60000, round: true, title: "Foto del grupo" }); if (!d) return; const t = await thumbOf(d, 128, 0.7); if (!validGAv(t)) return toast("La foto es muy pesada."); await groupEdit(g.id, { avatar: t }); S.view === "profile" && renderProfile(S.param); });
}
async function inviteAll(gid, uids) { for (const uid of uids) await sendRaw(uid, groupPayload(S.groups[gid])); }
async function addMembers(gid, ids) {
  const g = S.groups[gid]; ids.forEach((i) => g.members.push(cardOf(S.contacts[i]))); persist.groups();
  sysMsg("g:" + gid, "Añadiste a " + ids.map((i) => fullName(S.contacts[i])).join(", "));
  await inviteAll(gid, g.members.map((m) => m.id).filter((i) => i !== S.me.id));
}
async function leaveGroup(gid) {
  const g = S.groups[gid]; if (!g) return;
  for (const m of g.members) if (m.id !== S.me.id) await sendRaw(m.id, { k: "gleave", g: gid });
  delete S.groups[gid]; delete S.chats["g:" + gid]; msgsCache["g:" + gid] = []; persist.groups(); persist.chats(); persist.msgs("g:" + gid);
}

/* ---------- perfil ---------- */
function infoRow(label, val) { return val ? h("div", { class: "kv" }, h("span", { class: "hint" }, label), h("b", null, val)) : null; }
function renderProfile(p) {
  const v = $("v-profile"); v.textContent = ""; p = p || { t: "me" };
  const bar = (t) => h("div", { class: "bar" }, h("button", { class: "ib", "aria-label": "Volver", onclick: back }, icon("back")), h("h1", null, t));
  if (p.t === "u") {
    const c = S.contacts[p.id]; if (!c) return back();
    preqSend(c.id); pubFetch(c.id);
    return profileFB(c, false);
    v.append(bar("Perfil"), h("div", { class: "scroll" }, headerCard(c, false), h("div", { class: "form" }, h("div", null, h("h2", { style: "margin:0" }, fullName(c)), h("div", { class: "hint" }, c.number || "")),
      h("div", { class: "panel" }, infoRow("Ciudad", c.city), infoRow("Nacimiento", c.birth), c.bio ? h("div", null, c.bio) : null, !c.city && !c.birth && !c.bio ? h("span", { class: "hint" }, "No ha compartido más datos.") : null),
      h("button", { class: "btn", onclick: () => { ensureChat("u:" + c.id); go("chat", "u:" + c.id); } }, "Enviar mensaje"))));
    return;
  }
  if (p.t === "g") {
    const g = S.groups[p.id]; if (!g) return back();
    const me = g.creator === S.me.id;
    v.append(bar("Grupo"), h("div", { class: "scroll" }, h("div", { class: "form" }, h("div", { style: "display:flex;gap:14px;align-items:center" }, avatarEl({ id: g.id, name: g.name, avatar: g.avatar }, "av"), h("div", null, h("h2", { style: "margin:0" }, g.name), h("div", { class: "hint" }, g.members.length + " miembros"))),
      h("div", { class: "panel", style: "padding:4px 0" }, g.members.map((m) => h("div", { class: "row", style: "cursor:default" }, avatarEl(m, "av sm"), h("div", { class: "mid" }, h("div", { class: "t" }, m.id === S.me.id ? "Tú" : fullName(S.contacts[m.id] || m)), h("div", { class: "s" }, m.id === g.creator ? "Creador" : m.number || ""))))),
      me ? h("button", { class: "btn ghost", onclick: () => go("group", { add: g.id }) }, "Añadir miembros") : null,
      me ? h("button", { class: "btn ghost", onclick: () => groupRename(g) }, "Cambiar nombre") : null,
      me ? h("button", { class: "btn ghost", onclick: () => groupPhoto(g) }, "Cambiar foto") : null,
      me && g.avatar ? h("button", { class: "btn ghost", onclick: () => groupEdit(g.id, { avatar: "" }).then(() => renderProfile(S.param)) }, "Quitar foto") : null,
      h("button", { class: "btn danger", onclick: (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Toca otra vez para salir"; setTimeout(() => { delete b.dataset.sure; b.textContent = "Salir del grupo"; }, 3000); return; } leaveGroup(g.id).then(() => render("list")); } }, "Salir del grupo"))));
    return;
  }
  if (p.t === "me") return profileFB(S.me, true);
  /* editar mi perfil */
  const D = Object.assign({}, S.me), m = S.me;
  const f = (id, label, key, attrs) => h("label", { class: "field", for: id }, label, h(attrs && attrs.tag === "textarea" ? "textarea" : "input", Object.assign({ id, type: "text", value: D[key] || "", maxlength: 40, oninput: (e) => (D[key] = e.target.value) }, attrs || {})));
  const save = h("button", { class: "btn" }, "Guardar cambios");
  save.onclick = () => {
    if (!clean(D.name) || !clean(D.surname)) { toast("Nombre y apellido no pueden quedar vacíos."); return; }
    Object.assign(S.me, { name: clean(D.name, 30), surname: clean(D.surname, 30), avatar: D.avatar || "", avatarHd: D.avatarHd || "", cover: D.cover || "", birth: clean(D.birth, 12), city: clean(D.city, 40), work: clean(D.work, 60), school: clean(D.school, 60), bio: clean(D.bio, 300) });
    persist.me(); hubSend({ t: "upd", name: S.me.name, surname: S.me.surname, avatar: S.me.avatar });
    pushProfile(); toast("Perfil guardado");
  };
  v.append(bar("Editar perfil"), h("div", { class: "scroll" }, headerCard(D, true, (k, val) => (D[k] = val)), h("div", { class: "form" },
    h("div", { class: "panel" }, h("div", { class: "kv" }, h("span", { class: "hint" }, "Tu número"), h("b", { class: "mono" }, m.number || "—")), h("div", { class: "kv" }, h("span", { class: "hint" }, "Servidor"), S.hubOk ? signal(3, "Conectado") : signal(0, "Sin conexión")), h("p", { class: "hint", style: "margin:0" }, "Con tu número o tu nombre te encuentran en el buscador.")),
    f("p-name", "Nombre", "name", { maxlength: 30 }), f("p-surname", "Apellido", "surname", { maxlength: 30 }), f("p-birth", "Fecha de nacimiento", "birth", { type: "date", maxlength: 12 }), f("p-city", "Ciudad", "city"), f("p-work", "Trabajo", "work", { maxlength: 60 }), f("p-school", "Estudios", "school", { maxlength: 60 }), f("p-bio", "Sobre mí", "bio", { tag: "textarea", rows: 3, maxlength: 300 }), save,
    h("button", { class: "btn danger", onclick: (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Toca otra vez: se borra todo de este teléfono"; setTimeout(() => { delete b.dataset.sure; b.textContent = "Cerrar sesión y borrar datos"; }, 3500); return; } resetAll(); } }, "Cerrar sesión y borrar datos"),
    h("p", { class: "hint" }, "Tus claves viven solo en este teléfono. Si las borras, pierdes tu cuenta y tus mensajes."))));
}
async function resetAll() {
  for (const cid of Object.keys(S.chats)) await KV.set("m:" + cid, null);
  for (const k of ["me", "keys", "contacts", "chats", "groups", "outbox", "stories", "pf", "md", "stk", "tomb"]) await KV.set(k, null);
  location.href = location.pathname;
}

/* ---------- inicio ---------- */
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.me) { if (S.view === "chat") markRead(S.param); connectHub(); flush(); } });
window.addEventListener("online", () => { if (S.me) { startNet(); connectHub(); flush(); } });
(async function boot() {
  await KV.open("cuchicheo");
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  S.me = await KV.get("me"); S.keys = await KV.get("keys");
  if (ZP_OLD && S.me) { const mv = !!(await KV.get("migrated")); if (mv || (Date.now() > ZP.moveAt && (await newLive()))) { movedScreen(mv); return; } newLive().then((ok) => { if (ok) { S.newOk = true; if (S.view === "list") paintList(); } }); }
  if (S.me && !S.keys) { await resetAll(); return; }
  if (S.me) {
    S.contacts = (await KV.get("contacts")) || {}; await stLoad(); await pfLoad(); await mdLoad(); await stkLoad(); await tombLoad(); S.chats = (await KV.get("chats")) || {}; S.groups = (await KV.get("groups")) || {}; S.outbox = (await KV.get("outbox")) || {};
    if (!Array.isArray(S.outbox)) S.outbox = [];
    for (const cid of Object.keys(S.chats)) msgsCache[cid] = (await KV.get("m:" + cid)) || [];
    S.room = CONFIG.SALA; history.replaceState({ v: "list" }, ""); render("list"); startNet(); updateTitle();
  } else { history.replaceState({ v: "auth" }, ""); render("auth"); }
})();
