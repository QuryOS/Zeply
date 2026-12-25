/* Musica y videos para compartir: se guardan aparte del perfil (KV "md") para no cargar el resto de la app.
   Item: {id, ts, kind: "song"|"clip", mime, data(b64), poster, dur, name, text(artista)} */
const MD = { mine: [], from: {} };
const MD_MAX = { song: 30, clip: 15 }, MD_RECV = { song: 12, clip: 6 };
const MDV = { refresh: null };
async function mdLoad() { const d = (await KV.get("md")) || {}; MD.mine = d.mine || []; MD.from = d.from || {}; }
const mdSave = () => KV.set("md", { mine: MD.mine, from: MD.from });

function mdAdd(it) {
  if (MD.mine.filter((x) => x.kind === it.kind).length >= MD_MAX[it.kind]) { toast("Máximo " + MD_MAX[it.kind] + (it.kind === "song" ? " canciones." : " videos.") + " Borra alguno."); return false; }
  const x = Object.assign({ id: rid(), ts: Date.now() }, it); MD.mine.push(x); mdSave();
  privTargets("media").forEach((u) => sendSlow(u, () => pfPayload(x))); mdReconcileSoon(); return true;
}
function mdDel(id) {
  const it = MD.mine.find((x) => x.id === id); if (!it) return; MD.mine = MD.mine.filter((x) => x.id !== id); mdSave();
  privTargets("media").forEach((u) => sendSlow(u, { k: "pitemdel", id })); mdReconcileSoon();
}
function mdSendAllTo(uid) { if (privAllows("media", uid)) MD.mine.forEach((x) => sendSlow(uid, () => pfPayload(x))); }
function mdHandle(env, p) {
  const u = env.from; if (!S.contacts[u]) return;
  if (p.k === "pitemdel") { if (MD.from[u] && MD.from[u].some((x) => x.id === p.id)) { MD.from[u] = MD.from[u].filter((x) => x.id !== p.id); mdSave(); MDV.refresh && MDV.refresh(); } return; }
  const song = p.kind === "song";
  if (typeof p.id !== "string" || p.id.length > 40 || typeof p.data !== "string" || p.data.length > (song ? 720000 : 1700000) || String(p.poster || "").length > 60000) return;
  if (!(song ? ["audio/webm", "audio/ogg", "audio/mp4"] : ["video/webm", "video/mp4"]).includes(p.mime)) return;
  const a = (MD.from[u] = MD.from[u] || []); if (a.some((x) => x.id === p.id)) return;
  a.push({ id: p.id, ts: Math.min(+p.ts || Date.now(), Date.now()), kind: p.kind, mime: p.mime, data: p.data, poster: String(p.poster || ""), dur: Math.min(+p.dur || 0, 120), name: clean(p.name, 60), text: clean(p.text, 60) });
  const same = a.filter((x) => x.kind === p.kind); if (same.length > MD_RECV[p.kind]) { const old = same.sort((x, y) => x.ts - y.ts)[0]; MD.from[u] = a.filter((x) => x !== old); }
  mdSave(); MDV.refresh && MDV.refresh();
}

/* copia publica en el servidor: solo lo marcado como Publico; si deja de serlo se retira */
let mdRT = 0, mdRB = false;
function mdReconcileSoon() { clearTimeout(mdRT); mdRT = setTimeout(mdReconcile, 2500); }
async function mdReconcile() {
  if (!S.me || !S.hubOk || mdRB) return; mdRB = true;
  try {
    const ids = await hubReq({ t: "mlist" }); if (!Array.isArray(ids)) return;
    const want = privPublic("media") ? MD.mine : [];
    ids.filter((id) => !want.some((x) => x.id === id)).forEach((id) => hubSend({ t: "mdel", id }));
    for (const x of want) if (!ids.includes(x.id)) { hubSend({ t: "mput", it: pfPayload(x) }); await new Promise((r) => setTimeout(r, 500)); }
  } finally { mdRB = false; }
}

/* ---------- vistas ---------- */
Object.assign(ICON, {
  skipb: '<svg viewBox="0 0 24 24"><path d="M19 5v14L9 12z"/><path d="M6 5v14"/></svg>',
  skipf: '<svg viewBox="0 0 24 24"><path d="M5 5v14l10-7z"/><path d="M18 5v14"/></svg>'
});
const MDC = {}; /* cache de archivos publicos ya descargados */
const mdFmt = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const mdAgo = (ts) => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 1 ? "ahora" : m < 60 ? "hace " + m + " min" : m < 1440 ? "hace " + Math.round(m / 60) + " h" : "hace " + Math.round(m / 1440) + " d"; };
const mdWho = (it) => (it.uid === S.me.id ? "Tú" : S.contacts[it.uid] ? fullName(S.contacts[it.uid]) : it.an || "");
const mdAv = (it) => avatarEl(it.uid === S.me.id ? S.me : S.contacts[it.uid] || { id: it.uid, name: it.an || "?", surname: "" }, "av sm");
const mdCover = (it, cls) => { const c = colorOf(it.id || it.name || "x"); return h("div", { class: cls || "md-cv", style: "background:linear-gradient(145deg," + c + ",#0b0f1a 120%)" }, ico("music")); };
const MP = { a: null, url: "", key: "", list: [], i: 0, it: null, loading: false }, MPS = new Set();
const mpEmit = () => MPS.forEach((f) => { try { f(); } catch (e) {} });
function mdStop(quiet) { if (MP.a) { try { MP.a.onended = MP.a.onplay = MP.a.onpause = MP.a.ontimeupdate = null; MP.a.pause(); } catch (e) {} MP.a = null; } if (MP.url) URL.revokeObjectURL(MP.url); Object.assign(MP, { url: "", key: "", it: null, loading: false, list: [], i: 0 }); if (!quiet) mpEmit(); }
async function mdFull(it) { /* devuelve el item con datos, bajandolo del servidor si es publico */
  if (it.data) return it;
  const k = it.uid + ":" + it.id; if (MDC[k]) return MDC[k];
  const l = await hubReq({ t: "mget", uid: it.uid, id: it.id, to: 30000 }); if (Array.isArray(l) && l[0] && l[0].data) { MDC[k] = Object.assign({}, it, l[0]); return MDC[k]; } return null;
}
async function mpPlay(list, i) {
  const it = list[i]; if (!it) return; const key = it.uid + ":" + it.id;
  if (MP.key === key && MP.a) { if (MP.a.paused) MP.a.play().catch(() => {}); else MP.a.pause(); return mpEmit(); }
  musicStop(); const keep = list; mdStop(true); Object.assign(MP, { list: keep, i, key, it, loading: true }); mpEmit();
  const f = await mdFull(it); if (MP.key !== key) return; MP.loading = false;
  if (!f) { mdStop(); return toast("No se pudo cargar la canción."); }
  const url = URL.createObjectURL(new Blob([fromB64(f.data)], { type: f.mime })), a = new Audio(url); MP.a = a; MP.url = url;
  a.onplay = a.onpause = a.ontimeupdate = a.onloadedmetadata = mpEmit; a.onended = () => mpStep(1, true);
  a.play().catch(() => {}); mpEmit();
}
function mpStep(d, auto) {
  if (!MP.list.length) return; const n = MP.i + d;
  if (auto && n >= MP.list.length) { if (MP.a) { MP.a.currentTime = 0; MP.a.pause(); } return mpEmit(); }
  if (!auto && MP.a && d < 0 && MP.a.currentTime > 3) { MP.a.currentTime = 0; return; }
  const list = MP.list, i = (n + list.length) % list.length; MP.key = ""; mpPlay(list, i);
}
const mpOn = () => !!(MP.a && !MP.a.paused);

function nowPlaying() {
  const cv = h("div", { class: "np-cv" }), t = h("b", { class: "np-t" }), s = h("span", { class: "np-s" });
  const rng = h("input", { type: "range", min: 0, max: 1000, value: 0, class: "np-r", "aria-label": "Posición" }), cur = h("span", null, "0:00"), tot = h("span", null, "0:00");
  const pp = h("button", { class: "np-pp", type: "button", "aria-label": "Reproducir" }), pv = h("button", { class: "np-b", type: "button", "aria-label": "Anterior", onclick: () => mpStep(-1) }, icon("skipb")), nx = h("button", { class: "np-b", type: "button", "aria-label": "Siguiente", onclick: () => mpStep(1) }, icon("skipf"));
  let drag = false; rng.oninput = () => { drag = true; if (MP.a && MP.a.duration) cur.textContent = mdFmt(rng.value / 1000 * MP.a.duration); }; rng.onchange = () => { if (MP.a && MP.a.duration) MP.a.currentTime = rng.value / 1000 * MP.a.duration; drag = false; };
  pp.onclick = () => { if (MP.a) { if (MP.a.paused) MP.a.play().catch(() => {}); else MP.a.pause(); mpEmit(); } };
  let lastKey = "";
  const sync = () => {
    if (!MP.it) return closeOverlay();
    if (lastKey !== MP.key) { lastKey = MP.key; cv.replaceChildren(mdCover(MP.it, "md-cv big")); t.textContent = MP.it.name || "Canción"; s.textContent = [MP.it.text, mdWho(MP.it)].filter(Boolean).join(" · "); }
    pp.replaceChildren(icon(mpOn() ? "pause" : "play")); pp.setAttribute("aria-label", mpOn() ? "Pausar" : "Reproducir"); pp.classList.toggle("load", MP.loading);
    const d = MP.a && isFinite(MP.a.duration) ? MP.a.duration : MP.it.dur || 0; tot.textContent = mdFmt(d); if (!drag) { cur.textContent = mdFmt(MP.a ? MP.a.currentTime : 0); rng.value = d && MP.a ? MP.a.currentTime / d * 1000 : 0; }
  };
  const ov = h("div", { class: "sk-ed md-np" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("down")), h("span", { class: "stc-n" }, "Reproduciendo")),
    h("div", { class: "np-body" }, cv, h("div", { class: "np-info" }, t, s), h("div", { class: "np-seek" }, rng, h("div", { class: "np-tm" }, cur, tot)), h("div", { class: "np-ctl" }, pv, pp, nx)));
  MPS.add(sync); openOverlay(ov, () => MPS.delete(sync)); sync();
}

function mediaView(kind) {
  const song = kind === "song", tabs = [["c", "Contactos"], ["p", "Público"], ["m", song ? "Mi música" : "Mis videos"]];
  let tab = "c", pub = null, busy = false, pubErr = false;
  const list = h("div", { class: "md-list" + (song ? "" : " yt") });
  const tbar = h("div", { class: "md-tabs", role: "tablist" }, tabs.map(([k, t]) => h("button", { type: "button", role: "tab", "data-t": k, "aria-selected": k === tab ? "true" : "false", onclick: () => { tab = k; if (k === "p") pub = null; paint(); } }, t)));
  const mcv = h("div", { class: "md-mcv" }), fill = h("i"), mname = h("b"), msub = h("span"), mbtn = h("button", { class: "md-pl", type: "button", "aria-label": "Pausar" });
  const mini = h("div", { class: "md-mini", hidden: true }, h("div", { class: "md-mb" }, fill), h("div", { class: "md-mr" }, h("button", { class: "md-mo2", type: "button", "aria-label": "Abrir reproductor", onclick: nowPlaying }, mcv, h("div", { class: "md-t" }, mname, msub)), mbtn));
  const add = h("button", { class: "stc-x md-add", "aria-label": song ? "Añadir canción" : "Añadir video", onclick: () => (song ? mdPickSong : mdPickVideo)() }, icon("plus"));
  const ov = h("div", { class: "sk-ed md-ov" + (song ? " music" : "") }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, song ? "Música" : "Videos"), add), tbar, list, mini);
  let shown = [], rows = [], lastK = "";
  const sync = () => {
    rows.forEach(({ key, el, b }) => { const cur = MP.key === key; el.classList.toggle("on", cur); if (b) b.replaceChildren(icon(cur && mpOn() ? "pause" : "play")); b && b.classList.toggle("load", cur && MP.loading); });
    mini.hidden = !MP.key; if (MP.it) {
      if (lastK !== MP.key) { lastK = MP.key; mcv.replaceChildren(mdCover(MP.it, "md-cv sm")); mname.textContent = MP.it.name || "Canción"; msub.textContent = [MP.it.text, mdWho(MP.it)].filter(Boolean).join(" · "); }
      mbtn.replaceChildren(icon(mpOn() ? "pause" : "play")); mbtn.setAttribute("aria-label", mpOn() ? "Pausar" : "Reproducir"); fill.style.transform = "scaleX(" + (MP.a && MP.a.duration ? MP.a.currentTime / MP.a.duration : 0) + ")";
    }
  };
  mbtn.onclick = () => { if (MP.a) { if (MP.a.paused) MP.a.play().catch(() => {}); else MP.a.pause(); mpEmit(); } };
  const del = (it) => sheet([{ label: "Eliminar", danger: true, confirm: true, fn: () => { if (MP.key === it.uid + ":" + it.id) mdStop(); mdDel(it.id); paint(); } }]);
  const moreBtn = (it) => (it.uid === S.me.id ? h("button", { class: "md-mo", type: "button", "aria-label": "Más", onclick: (e) => { e.stopPropagation(); del(it); } }, icon("more")) : null);
  const rowSong = (it, i) => {
    const key = it.uid + ":" + it.id, b = h("button", { class: "md-pb", type: "button", "aria-label": "Reproducir " + it.name }, icon("play"));
    const el = h("div", { class: "md-row", onclick: () => mpPlay(shown, i) }, h("div", { class: "md-cw" }, mdCover(it), h("span", { class: "md-ov2" }, b)), h("div", { class: "md-t" }, h("b", null, it.name || "Canción"), h("span", null, [it.text, mdWho(it)].filter(Boolean).join(" · "))), h("em", { class: "md-d" }, it.dur ? mdFmt(it.dur) : ""), moreBtn(it));
    b.onclick = (e) => { e.stopPropagation(); mpPlay(shown, i); }; rows.push({ key, el, b }); return el;
  };
  const rowClip = (it) => h("article", { class: "yt-card" },
    h("button", { class: "yt-th", type: "button", "aria-label": "Ver " + (it.name || "video"), onclick: () => clipPlayer(it, shown) }, it.poster ? h("img", { alt: "", src: "data:image/jpeg;base64," + it.poster }) : null, it.dur ? h("em", null, mdFmt(it.dur)) : null),
    h("div", { class: "yt-info" }, mdAv(it), h("button", { class: "yt-t", type: "button", onclick: () => clipPlayer(it, shown) }, h("b", null, it.name || "Video"), h("span", null, mdWho(it) + " · " + mdAgo(it.ts))), moreBtn(it)));
  const items = () => {
    if (tab === "m") return MD.mine.filter((x) => x.kind === kind).map((x) => Object.assign({ uid: S.me.id }, x));
    if (tab === "p") return pub || [];
    const a = []; Object.keys(MD.from).forEach((u) => { if (S.contacts[u]) MD.from[u].filter((x) => x.kind === kind).forEach((x) => a.push(Object.assign({ uid: u }, x))); }); return a;
  };
  function paint() {
    tbar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === tab ? "true" : "false"));
    rows = []; list.replaceChildren();
    if (tab === "p" && pub === null) { list.append(h("p", { class: "md-empty" }, busy ? "Cargando…" : "")); if (!busy) loadPub(); return; }
    shown = items().sort((a, b) => b.ts - a.ts);
    if (!shown.length) list.append(h("p", { class: "md-empty" }, tab === "p" && pubErr ? "No se pudo conectar con el servidor." : "Nada por aquí todavía."));
    else shown.forEach((x, i) => list.append(song ? rowSong(x, i) : rowClip(x)));
    sync();
  }
  async function loadPub() { busy = true; paint(); const l = await hubReq({ t: "mfeed", kind }); busy = false; pubErr = !Array.isArray(l); pub = Array.isArray(l) ? l : []; if (tab === "p") paint(); }
  MDV.refresh = () => { if (ov.isConnected && tab !== "p") paint(); };
  MPS.add(sync); openOverlay(ov, () => { MDV.refresh = null; MPS.delete(sync); mdStop(); }); paint();
}

/* pagina de reproduccion de video estilo YouTube: video arriba, datos y lista de siguientes debajo */
function clipPlayer(first, all) {
  let cur = null, url = ""; const v = h("video", { controls: true, playsinline: true, class: "md-vid" }), msg = h("div", { class: "md-vm" }, "Cargando…");
  const mh = h("h3", { class: "wp-h" }, "Más videos"), title = h("h2", { class: "wp-t" }), who = h("div", { class: "wp-who" }), more = h("div", { class: "wp-more" });
  const stopUrl = () => { try { v.pause(); } catch (e) {} if (url) URL.revokeObjectURL(url); url = ""; };
  const ov = h("div", { class: "sk-ed md-wp" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("down")), h("span", { class: "stc-n" }, "Video")),
    h("div", { class: "md-vw" }, v, msg), h("div", { class: "wp-body" }, title, who, mh, more));
  async function load(it) {
    cur = it; stopUrl(); msg.hidden = false; msg.textContent = "Cargando…"; v.removeAttribute("src"); v.poster = it.poster ? "data:image/jpeg;base64," + it.poster : "";
    title.textContent = it.name || "Video"; who.replaceChildren(mdAv(it), h("div", { class: "md-t" }, h("b", null, mdWho(it)), h("span", null, mdAgo(it.ts) + (it.dur ? " · " + mdFmt(it.dur) : ""))));
    const others = (all || []).filter((x) => x.id !== it.id || x.uid !== it.uid); mh.hidden = !others.length;
    more.replaceChildren(...others.map((x) => h("button", { class: "wp-r", type: "button", onclick: () => load(x) }, h("div", { class: "wp-rt" }, x.poster ? h("img", { alt: "", src: "data:image/jpeg;base64," + x.poster }) : null, x.dur ? h("em", null, mdFmt(x.dur)) : null), h("div", { class: "md-t" }, h("b", null, x.name || "Video"), h("span", null, mdWho(x) + " · " + mdAgo(x.ts))))));
    const f = await mdFull(it); if (!ov.isConnected || cur !== it) return;
    if (!f) { msg.textContent = "No se pudo cargar el video."; return; }
    msg.hidden = true; url = URL.createObjectURL(new Blob([fromB64(f.data)], { type: f.mime })); v.src = url; v.play().catch(() => {});
  }
  musicStop(); mdStop(); openOverlay(ov, stopUrl); load(first);
}

/* ---------- agregar ---------- */
function mdPickSong() {
  const inp = h("input", { type: "file", accept: "audio/*", style: "display:none" }); document.body.append(inp);
  inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (!f) return;
    songEditor(f, (r) => { if (mdAdd({ kind: "song", mime: r.m, data: r.d, name: r.n, text: r.a, dur: r.l })) { toast("Canción añadida."); MDV.refresh && MDV.refresh(); } }, { len: 90, cap: 700000, meta: true, title: "Nueva canción" }); };
  inp.click();
}
function mdPickVideo() {
  const inp = h("input", { type: "file", accept: "video/*", style: "display:none" }); document.body.append(inp);
  inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) mdVideoForm(f); };
  inp.click();
}
function mdVideoForm(file) {
  let busy = false;
  const tIn = h("input", { id: "clip-title", type: "text", maxlength: 60, placeholder: "Título (opcional)", "aria-label": "Título", value: clean(file.name.replace(/\.[^.]+$/, ""), 60) });
  const fill = h("i"), txt = h("b", null, "Preparando video… 0%");
  const busyL = h("div", { class: "song-busy", hidden: true }, h("div", { class: "song-bx" }, ico("music"), txt, h("div", { class: "song-bar on" }, fill), h("span", { class: "hint" }, "Dura unos segundos. No cierres esta pantalla.")));
  const ok = h("button", { class: "stc-save", type: "button", onclick: async () => {
    if (busy) return; busy = true; S.ov.lock = true; busyL.hidden = false;
    try {
      const r = await compressVideo(file, (x) => { fill.style.transform = "scaleX(" + x + ")"; txt.textContent = "Preparando video… " + Math.round(x * 100) + "%"; });
      S.ov.lock = false; closeOverlay();
      if (mdAdd({ kind: "clip", mime: r.mime, data: r.data, poster: r.poster, dur: r.dur, name: clean(tIn.value, 60) })) { toast("Video añadido."); MDV.refresh && MDV.refresh(); }
    } catch (e) { busy = false; if (S.ov) S.ov.lock = false; busyL.hidden = true; toast(e && e.message === "largo" ? "El video es muy pesado. Elige uno más corto." : "No se pudo preparar el video."); }
  } }, "Subir");
  const ov = h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: () => { if (!busy) closeOverlay(); } }, icon("close")), h("span", { class: "stc-n" }, "Nuevo video")), h("div", { class: "sk-body pk" }, h("div", { class: "song-n" }, ico("video"), h("b", null, clean(file.name, 60))), tIn, ok), busyL);
  openOverlay(ov);
}
