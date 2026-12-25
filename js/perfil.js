/* Perfil estilo Facebook: portada, biografia, datos, fotos destacadas y videos. Todo se queda en cada telefono; se envia cifrado a tus contactos. */
const PF = { mine: [], from: {} };
const PF_MAX = { img: 9, vid: 3, post: 50, prod: 30 };
const pfSave = () => { if (PF.batch) return; KV.set("pf", { mine: PF.mine, from: PF.from }); if (typeof pubSyncSoon === "function") pubSyncSoon(); };
async function pfLoad() { const d = (await KV.get("pf")) || {}; PF.mine = d.mine || []; PF.from = d.from || {}; }
const pfPayload = (it) => ({ k: "pitem", id: it.id, kind: it.kind, ts: it.ts, mime: it.mime, data: it.data, poster: it.poster || "", dur: it.dur || 0, text: it.text || "", via: it.via || "", name: it.name || "", price: it.price || "", w: it.w || 0, h: it.h || 0 });
const pfTargets = (kind) => privTargets(pfArea(kind));
function pfAdd(it) {
  const n = PF.mine.filter((x) => x.kind === it.kind).length;
  if (n >= PF_MAX[it.kind]) { toast(it.kind === "img" ? "Máximo " + PF_MAX.img + " fotos destacadas." : it.kind === "post" ? "Máximo " + PF_MAX.post + " publicaciones. Borra alguna." : "Máximo " + PF_MAX.vid + " videos."); return false; }
  const x = Object.assign({ id: rid(), ts: Date.now() }, it); PF.mine.push(x); pfSave();
  const pl = pfPayload(x); pfTargets(x.kind).forEach((u) => sendRaw(u, pl)); return true;
}
function pfDel(id) { const it = PF.mine.find((x) => x.id === id); PF.mine = PF.mine.filter((x) => x.id !== id); pfSave(); if (it) pfTargets(it.kind).forEach((u) => sendRaw(u, { k: "pitemdel", id })); }
function pfSendAllTo(uid) { PF.mine.filter((x) => privAllows(pfArea(x.kind), uid)).forEach((x) => sendSlow(uid, () => pfPayload(x))); }
function pfHandle(env, p) {
  const u = env.from; if (!S.contacts[u]) return;
  if (p.k === "pitemdel") { if (PF.from[u]) { PF.from[u] = PF.from[u].filter((x) => x.id !== p.id); pfSave(); if (S.view === "profile") renderProfile(S.param); } return; }
  if (p.kind === "post") {
    if (typeof p.id !== "string" || p.id.length > 40) return;
    const a = (PF.from[u] = PF.from[u] || []); if (a.some((x) => x.id === p.id)) return;
    a.push({ id: p.id, ts: Math.min(+p.ts || Date.now(), Date.now()), kind: "post", text: String(p.text || "").slice(0, 1000), via: clean(p.via, 60) });
    const ps = a.filter((x) => x.kind === "post"); if (ps.length > PF_MAX.post) { const old = ps.sort((x, y) => x.ts - y.ts)[0]; PF.from[u] = a.filter((x) => x !== old); }
    pfSave(); if (S.view === "profile") renderProfile(S.param); return;
  }
  if (p.kind === "prod") {
    if (typeof p.id !== "string" || p.id.length > 40 || !["image/jpeg", "image/png"].includes(p.mime) || typeof p.data !== "string" || p.data.length > 220000) return;
    const a = (PF.from[u] = PF.from[u] || []), x = { id: p.id, ts: Math.min(+p.ts || Date.now(), Date.now()), kind: "prod", mime: p.mime, data: p.data, name: clean(p.name, 60), price: clean(p.price, 20), text: String(p.text || "").slice(0, 400), w: +p.w || 0, h: +p.h || 0 };
    const i = a.findIndex((y) => y.id === p.id); if (i >= 0) a[i] = Object.assign(a[i], x); else a.push(x);
    const ps = a.filter((y) => y.kind === "prod"); if (ps.length > PF_MAX.prod) { const old = ps.sort((m, n) => m.ts - n.ts)[0]; PF.from[u] = a.filter((y) => y !== old); }
    pfSave(); if (S.view === "profile") renderProfile(S.param); return;
  }
  const okMime = { img: ["image/jpeg", "image/png"], vid: ["video/webm", "video/mp4"] }[p.kind];
  if (!okMime || !okMime.includes(p.mime) || typeof p.id !== "string" || p.id.length > 40) return;
  if (typeof p.data !== "string" || p.data.length > (p.kind === "img" ? 400000 : 1700000) || String(p.poster || "").length > 60000) return;
  const a = (PF.from[u] = PF.from[u] || []); if (a.some((x) => x.id === p.id)) return;
  a.push({ id: p.id, ts: +p.ts || Date.now(), kind: p.kind, mime: p.mime, data: p.data, poster: String(p.poster || ""), dur: Math.min(+p.dur || 0, 60) });
  const same = a.filter((x) => x.kind === p.kind); if (same.length > PF_MAX[p.kind]) { const old = same.sort((x, y) => x.ts - y.ts)[0]; PF.from[u] = a.filter((x) => x !== old); }
  pfSave(); if (S.view === "profile") renderProfile(S.param);
}

/* corazones: quien mira manda el corazon a quien publico; solo el autor ve quien lo dio */
function heartHandle(env, p) {
  const u = env.from; if (!S.contacts[u] || typeof p.id !== "string") return;
  const it = p.t === "story" ? ST.mine.find((x) => x.id === p.id) : PF.mine.find((x) => x.id === p.id); if (!it) return;
  const f = p.s ? "suns" : "likes"; it[f] = it[f] || {}; if (p.on) { if (!it[f][u]) it[f][u] = Date.now(); } else delete it[f][u];
  if (p.t === "story") { stSave(); if (S.stv) S.stv.refreshFoot(); } else { pfSave(); if (S.view === "profile") renderProfile(S.param); }
}
function heartBtn(x, owner, mine) {
  if (mine) {
    const n = Object.keys(x.likes || {}).length; if (!n) return null;
    return h("button", { class: "hrt cnt on", "aria-label": "Quién le dio corazón", onclick: (e) => { e.stopPropagation(); sheet(Object.keys(x.likes).map((u) => ({ label: fullName(S.contacts[u]), fn: () => {} }))); } }, ico("heart"), h("span", null, n));
  }
  const b = h("button", { class: "hrt" + (x.liked ? " on" : ""), "aria-label": "Me gusta", onclick: (e) => { e.stopPropagation(); x.liked = !x.liked; pfSave(); sendRaw(owner, { k: "heart", t: "pitem", id: x.id, on: !!x.liked }); b.classList.toggle("on", !!x.liked); } }, ico("heart"));
  return b;
}

/* ---------- preparar fotos y videos ---------- */
async function pfPickPhoto() {
  const inp = h("input", { type: "file", accept: "image/*", style: "display:none" });
  inp.onchange = async () => {
    const f = inp.files[0]; inp.remove(); if (!f) return;
    try { let q = 0.76, max = 1080, r; for (let i = 0; i < 4; i++) { r = await resizeImage(f, max, q); if (r.dataUrl.length < 260000) break; q -= 0.1; max -= 200; } if (pfAdd({ kind: "img", mime: "image/jpeg", data: r.dataUrl.split(",")[1] })) { toast("Foto añadida."); renderProfile(S.param); } }
    catch (e) { toast("No se pudo abrir la foto."); }
  };
  document.body.append(inp); inp.click();
}
function pfPickVideo() {
  const inp = h("input", { type: "file", accept: "video/*", style: "display:none" });
  inp.onchange = async () => {
    const f = inp.files[0]; inp.remove(); if (!f) return;
    const msg = h("div", { class: "pf-prog" }, h("div", { class: "pf-prog-b" }, h("i")), h("span", null, "Preparando video…"));
    document.body.append(msg); const bar = msg.querySelector("i"), lb = msg.querySelector("span");
    try { const r = await compressVideo(f, (x) => { bar.style.transform = "scaleX(" + x + ")"; lb.textContent = "Preparando video… " + Math.round(x * 100) + "%"; }); msg.remove(); if (pfAdd({ kind: "vid", mime: r.mime, data: r.data, poster: r.poster, dur: r.dur })) { toast("Video añadido."); renderProfile(S.param); } }
    catch (e) { msg.remove(); toast(e && e.message === "largo" ? "El video es muy pesado. Elige uno más corto." : "No se pudo preparar el video."); }
  };
  document.body.append(inp); inp.click();
}
/* reduce el video a 480p, 12 s como maximo (se vuelve a grabar mientras se reproduce en silencio) */
function compressVideo(file, onp) {
  return new Promise((resolve, reject) => {
    if (!window.MediaRecorder) return reject(new Error("sin soporte"));
    const url = URL.createObjectURL(file), v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    const fail = (e) => { URL.revokeObjectURL(url); reject(e); };
    v.onerror = () => fail(new Error("video"));
    v.onloadedmetadata = async () => {
      try {
        const MAXD = 12, dur = Math.min(isFinite(v.duration) ? v.duration : MAXD, MAXD), sc = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight) || 1);
        const W = Math.max(2, Math.round(v.videoWidth * sc) & ~1), H = Math.max(2, Math.round(v.videoHeight * sc) & ~1);
        const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
        g.drawImage(v, 0, 0, W, H);
        const stream = cv.captureStream(24); let withAudio = false;
        try { const vs = v.captureStream ? v.captureStream() : null; if (vs) vs.getAudioTracks().forEach((t) => { stream.addTrack(t); withAudio = true; }); } catch (e) {}
        const mime = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)); if (!mime) throw new Error("sin soporte");
        const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 420000, audioBitsPerSecond: 32000 }), chunks = []; mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        let poster = ""; { const pc = document.createElement("canvas"), pw = 240; pc.width = pw; pc.height = Math.round(pw * H / W); pc.getContext("2d").drawImage(v, 0, 0, pc.width, pc.height); poster = pc.toDataURL("image/jpeg", 0.6).split(",")[1]; }
        let stop = false; const finish = () => { if (stop) return; stop = true; v.pause(); try { mr.stop(); } catch (e) {} };
        mr.onstop = async () => {
          URL.revokeObjectURL(url); const blob = new Blob(chunks, { type: "video/webm" });
          if (blob.size > 1250000) return reject(new Error("largo"));
          resolve({ mime: "video/webm", data: toB64(new Uint8Array(await blob.arrayBuffer())), poster, dur: Math.round(dur) });
        };
        const draw = () => { if (stop) return; g.drawImage(v, 0, 0, W, H); onp && onp(Math.min(1, v.currentTime / dur)); if (v.ended || v.currentTime >= dur) return finish(); (v.requestVideoFrameCallback ? v.requestVideoFrameCallback.bind(v) : requestAnimationFrame)(draw); };
        v.currentTime = 0; mr.start(250); await v.play(); draw(); setTimeout(finish, (dur + 3) * 1000);
      } catch (e) { fail(e); }
    };
  });
}

/* ---------- pagina de perfil ---------- */
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fmtBirth = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? (+m[3]) + " de " + MESES[+m[2] - 1] + " de " + m[1] : s || ""; };
function profileFB(c, mine) {
  const v = $("v-profile"); v.textContent = "";
  const items = (mine ? PF.mine : PF.from[c.id] || []).slice().sort((a, b) => a.ts - b.ts);
  const photos = items.filter((x) => x.kind === "img"), vids = items.filter((x) => x.kind === "vid"), posts = items.filter((x) => x.kind === "post").reverse();
  const cover = h("div", { class: "pf-cover" }); if (c.cover) { cover.style.backgroundImage = 'url("' + c.cover + '")'; cover.style.cursor = "pointer"; cover.onclick = () => lightbox(c.cover); } else cover.style.background = "linear-gradient(135deg," + colorOf(c.id || c.name) + ", #2b7de9)";
  const back = h("button", { class: "pf-back", "aria-label": "Volver", onclick: back_ }, ico("back"));
  const bigAv = c.avatarHd || c.avatar, av = avatarEl(Object.assign({}, c, { avatar: bigAv }), "av pf-av"); if (bigAv) { av.style.cursor = "pointer"; av.onclick = () => lightbox(bigAv); }
  const acts = h("div", { class: "pf-acts" });
  if (mine) acts.append(h("button", { class: "btn", onclick: () => go("profile", { t: "edit" }) }, ico("pen"), "Editar perfil"), h("button", { class: "btn ghost sq", "aria-label": "Mi tienda", onclick: shopOpenOwn }, ico("store")), h("button", { class: "btn ghost sq", "aria-label": "Música del perfil", onclick: songMenu }, ico("music")));
  else acts.append(...[h("button", { class: "btn", onclick: () => { ensureChat("u:" + c.id); go("chat", "u:" + c.id); } }, ico("send"), "Mensaje"), h("button", { class: "btn ghost sq", "aria-label": "Llamar", onclick: () => startCall(c.id, false) }, ico("phone")), h("button", { class: "btn ghost sq", "aria-label": "Videollamada", onclick: () => startCall(c.id, true) }, ico("video")), c.shop ? h("button", { class: "btn ghost sq", "aria-label": "Tienda de " + clean(c.shop.n, 40), onclick: () => openShop(c, false) }, ico("store")) : null].filter(Boolean));
  const row = (ic, t, b) => h("div", { class: "pf-row" }, ico(ic), h("span", null, t, b ? h("b", null, " " + b) : null));
  const info = [c.city ? row("pin", "Vive en", c.city) : null, c.work ? row("work", "Trabaja en", c.work) : null, c.school ? row("school", "Estudió en", c.school) : null, c.birth ? row("cake", "Cumpleaños", fmtBirth(c.birth)) : null, c.number ? row("phone", "Número", c.number) : null].filter(Boolean);
  const sec = (title, count, body) => h("section", { class: "pf-card" }, h("div", { class: "pf-h" }, h("h3", null, title), count ? h("span", null, count) : null), body);
  const tilePhoto = (x) => { const src = "data:" + x.mime + ";base64," + x.data; return h("div", { class: "pf-ph" }, h("img", { src, alt: "Foto", loading: "lazy", onclick: () => lightbox(src) }), reacts(x, c.id, mine), mine ? h("button", { class: "pf-x", "aria-label": "Quitar foto", onclick: () => sheet([{ label: "Quitar esta foto", danger: true, confirm: true, fn: () => { pfDel(x.id); renderProfile(S.param); } }]) }, ico("trash")) : null); };
  const tileVid = (x) => h("div", { class: "pf-vd" }, h("img", { src: "data:image/jpeg;base64," + x.poster, alt: "Video", onclick: () => pfPlay(x) }), h("span", { class: "pf-play" }, ico("play")), h("small", null, Voice.fmt(x.dur)), reacts(x, c.id, mine), mine ? h("button", { class: "pf-x", "aria-label": "Quitar video", onclick: () => sheet([{ label: "Quitar este video", danger: true, confirm: true, fn: () => { pfDel(x.id); renderProfile(S.param); } }]) }, ico("trash")) : null);
  const postCard = (x) => h("div", { class: "pf-post" }, x.via ? h("div", { class: "pf-via" }, icon("share"), "Compartido de " + x.via) : null, h("div", { class: "pf-post-t" }, linkify(x.text)),
    h("div", { class: "pf-post-f" }, h("span", { class: "hint" }, fmtDay(x.ts) + " · " + fmtHM(x.ts)), h("span", { class: "sp" }), reacts(x, c.id, mine), !mine && c.shareOk !== false ? h("button", { class: "ib sm", "aria-label": "Compartir publicación", onclick: () => sharePost(x, c) }, icon("share")) : null,
      mine ? h("button", { class: "ib sm", "aria-label": "Borrar publicación", onclick: () => sheet([{ label: "Borrar esta publicación", danger: true, confirm: true, fn: () => { pfDel(x.id); renderProfile(S.param); } }]) }, icon("trash")) : null));
  const composeBox = () => { const ta = h("textarea", { class: "pf-ta", rows: 2, maxlength: 1000, placeholder: "¿Qué estás pensando?", "aria-label": "Nueva publicación" });
    return h("div", { class: "pf-compose" }, ta, h("button", { class: "btn sm", onclick: () => { const t = ta.value.trim(); if (t && pfAdd({ kind: "post", text: t.slice(0, 1000) })) renderProfile(S.param); } }, "Publicar")); };
  const add = (label, fn) => h("button", { class: "pf-add", onclick: fn, "aria-label": label }, ico("plus"), h("span", null, label));
  const photoGrid = h("div", { class: "pf-grid" }, photos.map(tilePhoto), mine && photos.length < PF_MAX.img ? add("Añadir", pfPickPhoto) : null);
  const vidRow = h("div", { class: "pf-vrow" }, vids.map(tileVid), mine && vids.length < PF_MAX.vid ? add("Añadir", pfPickVideo) : null);
  v.append(back, h("div", { class: "scroll pf" }, cover, h("div", { class: "pf-head" }, av, h("h2", null, fullName(c)), c.bio ? h("p", { class: "pf-bio" }, linkify(c.bio)) : null, acts),
    info.length ? sec("Información", "", h("div", null, info)) : null,
    posts.length || mine ? sec("Publicaciones", posts.length ? String(posts.length) : "", h("div", { class: "pf-posts" }, mine ? composeBox() : null, posts.map(postCard))) : null,
    photos.length || mine ? sec("Fotos destacadas", photos.length ? String(photos.length) : "", photoGrid) : null,
    vids.length || mine ? sec("Videos", vids.length ? String(vids.length) : "", vidRow) : null,
    null));
  profMusic(c, mine, cover);
  if ((mine ? S.me.fxOn !== false : c.fx !== false) && S.me.fxSee !== false) petals(v.querySelector(".scroll.pf"), cover, mine ? S.me.fxStyle : c.fxs);
}
const back_ = () => back();
function pfPlay(x) {
  const bl = new Blob([fromB64(x.data)], { type: x.mime }), url = URL.createObjectURL(bl);
  const vd = h("video", { class: "pf-video", src: url, controls: true, autoplay: true, playsinline: true });
  const ov = h("div", { class: "pf-vov" }, h("button", { class: "stc-x pf-vx", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), vd);
  openOverlay(ov, () => { try { vd.pause(); } catch (e) {} URL.revokeObjectURL(url); });
}
