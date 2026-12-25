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
const MDC = {}; /* cache de archivos publicos ya descargados */
const mdFmt = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const MP = { a: null, url: "", key: "" };
function mdStop() { if (MP.a) { try { MP.a.pause(); } catch (e) {} MP.a = null; } if (MP.url) URL.revokeObjectURL(MP.url); MP.url = ""; MP.key = ""; }
async function mdFull(it) { /* devuelve el item con datos, bajandolo del servidor si es publico */
  if (it.data) return it;
  const k = it.uid + ":" + it.id; if (MDC[k]) return MDC[k];
  const l = await hubReq({ t: "mget", uid: it.uid, id: it.id, to: 30000 }); if (Array.isArray(l) && l[0] && l[0].data) { MDC[k] = Object.assign({}, it, l[0]); return MDC[k]; } return null;
}
function mediaView(kind) {
  const song = kind === "song", tabs = [["c", "Contactos"], ["p", "Público"], ["m", "Mis " + (song ? "canciones" : "videos")]];
  let tab = "c", pub = null, busy = false; const rows = [];
  const list = h("div", { class: "md-list" + (song ? "" : " grid") });
  const tbar = h("div", { class: "md-tabs", role: "tablist" }, tabs.map(([k, t]) => h("button", { type: "button", role: "tab", "data-t": k, "aria-selected": k === tab ? "true" : "false", onclick: () => { tab = k; if (k === "p") pub = null; paint(); } }, t)));
  const fill = h("i"), mname = h("b"), mbtn = h("button", { class: "md-pl", type: "button", "aria-label": "Pausar" }, icon("pause"));
  const mini = h("div", { class: "md-mini", hidden: true }, h("div", { class: "md-mb" }, fill), h("div", { class: "md-mr" }, mname, mbtn));
  const add = h("button", { class: "stc-x md-add", "aria-label": song ? "Añadir canción" : "Añadir video", onclick: () => (song ? mdPickSong : mdPickVideo)() }, icon("plus"));
  const ov = h("div", { class: "sk-ed md-ov" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, song ? "Música" : "Videos"), add), tbar, list, mini);
  const who = (it) => (it.uid === S.me.id ? "Tú" : S.contacts[it.uid] ? fullName(S.contacts[it.uid]) : it.an || "");
  const sub = (it) => [it.text, who(it), it.dur ? mdFmt(it.dur) : ""].filter(Boolean).join(" · ");
  const sync = () => {
    rows.forEach(({ key, b }) => { const on = MP.a && MP.key === key && !MP.a.paused; b.replaceChildren(icon(on ? "pause" : "play")); b.parentNode.classList.toggle("on", !!(MP.a && MP.key === key)); });
    mini.hidden = !MP.key; if (MP.key) { mname.textContent = MP.name || ""; mbtn.replaceChildren(icon(MP.a && !MP.a.paused ? "pause" : "play")); mbtn.setAttribute("aria-label", MP.a && !MP.a.paused ? "Pausar" : "Reproducir"); }
  };
  mbtn.onclick = () => { if (!MP.a) return; if (MP.a.paused) MP.a.play().catch(() => {}); else MP.a.pause(); sync(); };
  const playSong = async (it, b) => {
    const key = it.uid + ":" + it.id;
    if (MP.key === key && MP.a) { if (MP.a.paused) MP.a.play().catch(() => {}); else MP.a.pause(); return sync(); }
    musicStop(); mdStop(); b.classList.add("load");
    const f = await mdFull(it); b.classList.remove("load"); if (!f) return toast("No se pudo cargar la canción.");
    if (!ov.isConnected) return;
    const url = URL.createObjectURL(new Blob([fromB64(f.data)], { type: f.mime })), a = new Audio(url);
    Object.assign(MP, { a, url, key, name: it.name }); a.onplay = a.onpause = sync; a.onended = () => { fill.style.transform = "scaleX(0)"; sync(); }; a.ontimeupdate = () => { if (a.duration) fill.style.transform = "scaleX(" + a.currentTime / a.duration + ")"; };
    a.play().catch(() => {}); sync();
  };
  const del = (it) => sheet([{ label: "Eliminar", danger: true, confirm: true, fn: () => { if (MP.key === it.uid + ":" + it.id) mdStop(); mdDel(it.id); paint(); } }]);
  const rowSong = (it) => {
    const b = h("button", { class: "md-pb", type: "button", "aria-label": "Reproducir " + it.name }, icon("play")), key = it.uid + ":" + it.id;
    rows.push({ key, b }); b.onclick = () => playSong(it, b);
    const mine = it.uid === S.me.id;
    return h("div", { class: "md-row" }, b, h("div", { class: "md-t" }, h("b", null, it.name || "Canción"), h("span", null, sub(it))), mine ? h("button", { class: "md-mo", type: "button", "aria-label": "Más", onclick: () => del(it) }, icon("more")) : null);
  };
  const rowClip = (it) => h("div", { class: "md-tile" },
    h("button", { class: "md-th", type: "button", "aria-label": "Ver " + (it.name || "video"), onclick: () => clipPlayer(it) }, it.poster ? h("img", { alt: "", src: "data:image/jpeg;base64," + it.poster }) : null, h("span", { class: "md-pi" }, icon("play")), it.dur ? h("em", null, mdFmt(it.dur)) : null),
    h("div", { class: "md-tc" }, h("div", { class: "md-t" }, h("b", null, it.name || "Video"), h("span", null, who(it))), it.uid === S.me.id ? h("button", { class: "md-mo", type: "button", "aria-label": "Más", onclick: () => del(it) }, icon("more")) : null));
  const items = () => {
    if (tab === "m") return MD.mine.filter((x) => x.kind === kind).map((x) => Object.assign({ uid: S.me.id }, x));
    if (tab === "p") return pub || [];
    const a = []; Object.keys(MD.from).forEach((u) => { if (S.contacts[u]) MD.from[u].filter((x) => x.kind === kind).forEach((x) => a.push(Object.assign({ uid: u }, x))); }); return a;
  };
  function paint() {
    tbar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === tab ? "true" : "false"));
    rows.length = 0; list.replaceChildren();
    if (tab === "p" && pub === null) { list.append(h("p", { class: "md-empty" }, busy ? "Cargando…" : "")); if (!busy) loadPub(); return; }
    const it = items().sort((a, b) => b.ts - a.ts);
    if (!it.length) list.append(h("p", { class: "md-empty" }, tab === "p" && pubErr ? "No se pudo conectar con el servidor." : "Nada por aquí todavía."));
    else it.forEach((x) => list.append(song ? rowSong(x) : rowClip(x)));
    sync();
  }
  let pubErr = false;
  async function loadPub() { busy = true; paint(); const l = await hubReq({ t: "mfeed", kind }); busy = false; pubErr = !Array.isArray(l); pub = Array.isArray(l) ? l : []; if (tab === "p") paint(); }
  MDV.refresh = () => { if (ov.isConnected && tab !== "p") paint(); };
  openOverlay(ov, () => { MDV.refresh = null; mdStop(); }); paint();
}
function clipPlayer(it) {
  const v = h("video", { controls: true, playsinline: true, autoplay: true, class: "md-vid" }), msg = h("div", { class: "md-vm" }, "Cargando…");
  const ov = h("div", { class: "sk-ed md-vp" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, it.name || "Video")), h("div", { class: "md-vw" }, v, msg));
  let url = ""; openOverlay(ov, () => { try { v.pause(); } catch (e) {} if (url) URL.revokeObjectURL(url); });
  mdFull(it).then((f) => { if (!ov.isConnected) return; if (!f) { msg.textContent = "No se pudo cargar el video."; return; } msg.remove(); url = URL.createObjectURL(new Blob([fromB64(f.data)], { type: f.mime })); v.src = url; v.play().catch(() => {}); });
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
