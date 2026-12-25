/* Zeply: enlaces, vista previa de chats, video, mensajes temporales con desintegracion y borrado discreto.
   Todo viaja cifrado como el resto de los mensajes. */

/* ---------- enlaces ---------- */
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;
function safeUrl(s) {
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u : null; } catch (e) { return null; }
}
function linkify(text) {
  text = String(text == null ? "" : text); const f = document.createDocumentFragment(); let i = 0;
  for (const m of text.matchAll(URL_RE)) {
    const u = safeUrl(m[0]); if (!u) continue;
    if (m.index > i) f.append(text.slice(i, m.index));
    f.append(h("a", { class: "lnk", href: u.href, onclick: (e) => { e.preventDefault(); e.stopPropagation(); openLink(u); } }, m[0]));
    i = m.index + m[0].length;
  }
  if (i < text.length) f.append(text.slice(i));
  return f;
}
/* Se muestra el dominio real antes de abrir, para que nadie te lleve a un sitio distinto al que parece */
function openLink(u) {
  sheet([
    { label: "Abrir " + u.hostname, fn: () => { window.open(u.href, "_blank", "noopener,noreferrer"); } },
    { label: "Copiar enlace", fn: () => copyText(u.href) }
  ]);
}
function copyText(t) {
  const fb = () => { const ta = h("textarea", { style: "position:fixed;opacity:0;left:-999px" }); ta.value = t; document.body.append(ta); ta.select(); try { document.execCommand("copy"); toast("Copiado."); } catch (e) { toast("No se pudo copiar."); } ta.remove(); };
  try { navigator.clipboard.writeText(t).then(() => toast("Copiado."), fb); } catch (e) { fb(); }
}

/* ---------- mantener presionado ---------- */
function onHold(el, fn, ms) {
  let t = 0, sx = 0, sy = 0, fired = false; ms = ms || 480;
  const clr = () => { clearTimeout(t); t = 0; };
  el.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return; fired = false; sx = e.clientX; sy = e.clientY; clr();
    t = setTimeout(() => { t = 0; fired = true; try { navigator.vibrate && navigator.vibrate(18); } catch (x) {} fn(e); }, ms);
  });
  el.addEventListener("pointermove", (e) => { if (t && Math.hypot(e.clientX - sx, e.clientY - sy) > 9) clr(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((n) => el.addEventListener(n, clr));
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("click", (e) => { if (fired) { fired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

/* ---------- vista previa de un chat sin marcarlo como leido ---------- */
function peekChat(cid) {
  if (document.querySelector(".peek")) return;
  const ent = chatEntity(cid), list = getMsgs(cid).filter((m) => m.k !== "sys").slice(-12);
  const body = h("div", { class: "peek-body" });
  list.forEach((m) => body.append(bubble(m, cid)));
  let openIt = false;
  const card = h("div", { class: "peek-card" },
    h("div", { class: "peek-h" }, avatarEl(ent.av, "av sm"), h("div", { style: "min-width:0" }, h("b", null, ent.title))),
    body);
  card.onclick = () => { openIt = true; closeOverlay(); };
  const ov = h("div", { class: "peek", onclick: (e) => { if (e.target === ov) closeOverlay(); } }, card, peekActions(cid, () => closeOverlay()));
  openOverlay(ov, () => { if (openIt) setTimeout(() => go("chat", cid), 0); });
  body.scrollTop = body.scrollHeight;
}

/* ---------- video en el chat ---------- */
function videoBubble(m, b) {
  b.classList.add("vidbb");
  const w = h("button", { class: "vidb", "aria-label": "Reproducir video", type: "button", onclick: () => videoViewer(m) },
    m.poster ? h("img", { src: "data:image/jpeg;base64," + m.poster, alt: "Video", draggable: false }) : null,
    h("span", { class: "vpl" }, ico("play")), m.dur ? h("span", { class: "vdur" }, Voice.fmt(m.dur)) : null);
  b.append(w);
}
function videoViewer(m) {
  const url = URL.createObjectURL(new Blob([fromB64(m.data)], { type: m.mime || "video/webm" }));
  const vd = h("video", { class: "pf-video", src: url, controls: true, autoplay: true, playsinline: true });
  const ov = h("div", { class: "pf-vov" }, h("button", { class: "stc-x pf-vx", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), vd);
  openOverlay(ov, () => { try { vd.pause(); } catch (e) {} URL.revokeObjectURL(url); });
}
function vprep() {
  const bar = h("i"), lb = h("span", null, "Preparando video… 0%");
  const el = h("div", { class: "vprep" }, h("div", { class: "pf-prog-b" }, bar), lb); document.body.append(el);
  return { set: (x) => { bar.style.transform = "scaleX(" + x + ")"; lb.textContent = "Preparando video… " + Math.round(x * 100) + "%"; }, done: () => el.remove() };
}
async function sendVideoFile(cid, file, tmp) {
  const p = vprep();
  try {
    const out = await compressVideo(file, p.set); p.done();
    if (out.data.length > 1500000) { toast("El video quedó muy pesado. Prueba con uno más corto."); return; }
    await sendMessage(cid, { k: "video", mime: out.mime, data: out.data, poster: out.poster, dur: out.dur, tmp: tmp ? 1 : undefined }); paintMsgs(true);
  } catch (e) { p.done(); toast(e && e.message === "largo" ? "El video quedó muy pesado. Prueba con uno más corto." : "No se pudo preparar el video."); }
}

/* ---------- ultimo mensaje de un chat ---------- */
function icOf(m) { return m.k === "img" ? "image" : m.k === "file" ? "file" : m.k === "voice" ? "mic" : m.k === "loc" ? "pin" : m.k === "share" ? "share" : m.k === "video" ? "video" : m.k === "call" ? (m.video ? "video" : "phone") : m.k === "sticker" ? "sticker" : ""; }
function fixChat(cid) {
  const ch = S.chats[cid]; if (!ch) return;
  const list = getMsgs(cid), lm = list.slice().reverse().find((x) => x.k !== "sys");
  ch.last = lm ? { text: previewOf(lm), ts: lm.ts, mine: !!lm.mine, ic: lm.tmp ? "timer" : icOf(lm) } : null;
  const un = list.filter((x) => !x.mine && x.k !== "sys" && x.k !== "call" && (x.rs || 0) < 2).length;
  ch.unread = Math.min(ch.unread || 0, un);
  persist.msgs(cid); persist.chats(); updateTitle();
}

/* ---------- borrar (discreto: no deja ningun aviso) ---------- */
S.tomb = S.tomb || new Set();
async function tombLoad() { S.tomb = new Set((await KV.get("tomb")) || []); }
function tombAdd(ids) { ids.forEach((i) => S.tomb.add(i)); const a = [...S.tomb].slice(-500); S.tomb = new Set(a); KV.set("tomb", a); }
function removeMsgs(cid, pred) {
  const list = getMsgs(cid), n = list.length; msgsCache[cid] = list.filter((m) => !pred(m));
  if (msgsCache[cid].length !== n) { fixChat(cid); return true; } return false;
}
function delLocal(cid, ids) { removeMsgs(cid, (m) => ids.includes(m.id)); S.outbox = S.outbox.filter((x) => !(x.cid === cid && ids.includes(x.mid))); persist.outbox(); refreshUI(); }
async function delAll(cid, id) {
  delLocal(cid, [id]);
  try { queue(await buildEnv(cid, { k: "del", ids: [id] }, false), cid, false); } catch (e) {}
}
function delRemote(cid, sender, ids) {
  if (!ids.length) return; tombAdd(ids);
  if (removeMsgs(cid, (m) => !m.mine && m.from === sender && ids.includes(m.id))) refreshUI();
}
function msgMenu(m, cid) {
  if (m.k === "sys" || m.k === "call") return;
  const it = [{ label: "Responder", fn: () => setReply(m, cid) }];
  if (m.k === "text" && !m.tmp && m.text) it.push({ label: "Copiar", fn: () => copyText(m.text) });
  if (m.k === "loc") it.push({ label: "Copiar coordenadas", fn: () => copyText(m.lat + ", " + m.lon) });
  if (m.k === "sticker" && !m.tmp) it.push({ label: "Guardar sticker", fn: () => stkSaveFrom(m) });
  it.push({ label: "Borrar para mí", danger: true, confirm: true, fn: () => delLocal(cid, [m.id]) });
  if (m.mine) it.push({ label: "Borrar para todos", danger: true, confirm: true, fn: () => delAll(cid, m.id) });
  sheet(it);
}

/* ---------- mensajes temporales ---------- */
const TMP_KIND = { img: "Foto", voice: "Audio", video: "Video", text: "Mensaje" };
function tmpBubble(m, cid) {
  const b = h("div", { class: "b tmpb " + (m.mine ? "me" : "them") + (m.opened ? " opened" : "") });
  if (!m.mine && cid[0] === "g") b.append(h("div", { class: "who", style: "color:" + colorOf(m.from) }, fullName(S.contacts[m.from])));
  b.append(h("div", { class: "tmpl" }, ico("timer"), h("div", null, h("b", null, (TMP_KIND[m.k] || "Mensaje") + " temporal"), h("small", null, m.mine ? (m.opened ? "Abierto" : "Enviado") : "Toca para ver"))));
  if (!m.mine) { b.classList.add("tap"); b.addEventListener("click", () => tmpOpen(m, cid)); }
  const t = m.mine ? tickOf(m) : null;
  b.append(h("span", { class: "meta" }, fmtHM(m.ts), m.mine ? h("span", { class: "tick " + t[1] }, ico(t[0])) : null)); return b;
}
function tmpConsume(cid, m) {
  removeMsgs(cid, (x) => x.id === m.id);
  if (!m.mine) sendRaw(m.from, { k: "tmpopen", id: m.id, g: cid[0] === "g" ? chatKeyOf(cid) : undefined });
  refreshUI();
}
function tmpOpen(m, cid) {
  if (document.querySelector(".tmpv")) return;
  const st = { done: false, rect: null, media: null }, vw = innerWidth, vh = innerHeight, maxW = Math.min(vw * 0.9, 440), maxH = vh * 0.66;
  let card;
  const fit = (w, hh) => { const r = Math.min(maxW / w, maxH / hh, 1.6); card.style.width = Math.round(w * r) + "px"; card.style.height = Math.round(hh * r) + "px"; };
  const measure = () => {
    const r = card.getBoundingClientRect(); if (r.width) st.rect = { left: r.left, top: r.top, width: r.width, height: r.height };
    const cs = getComputedStyle(card); st.bg = cs.backgroundColor; st.fg = cs.color; st.fs = parseFloat(cs.fontSize) || 20; st.lh = parseFloat(cs.lineHeight) || st.fs * 1.35; st.pad = parseFloat(cs.paddingLeft) || 16; st.fam = cs.fontFamily;
  };
  if (m.k === "text") card = h("div", { class: "tmpv-card txt" }, m.text);
  else if (m.k === "img") {
    const im = h("img", { alt: "Foto", draggable: false }); card = h("div", { class: "tmpv-card media" }, im); st.media = im;
    fit(m.w || 4, m.h || 3); im.onload = () => { fit(im.naturalWidth, im.naturalHeight); measure(); }; im.src = "data:" + (m.mime || "image/jpeg") + ";base64," + m.data;
  } else if (m.k === "video") {
    const url = URL.createObjectURL(new Blob([fromB64(m.data)], { type: m.mime || "video/webm" }));
    const vd = h("video", { src: url, autoplay: true, controls: true, playsinline: true, controlsList: "nodownload noplaybackrate", disablePictureInPicture: true });
    card = h("div", { class: "tmpv-card media" }, vd); st.media = vd; st.url = url; fit(16, 9);
    vd.onloadedmetadata = () => { fit(vd.videoWidth || 16, vd.videoHeight || 9); measure(); };
  } else card = h("div", { class: "tmpv-card voice" }, Voice.bubble(m, cid));
  card.addEventListener("contextmenu", (e) => e.preventDefault());

  const snap = () => {
    const r = st.rect || { left: vw / 2 - 150, top: vh / 2 - 60, width: 300, height: 120 }, w = Math.round(r.width), hh = Math.round(r.height);
    const c = document.createElement("canvas"); c.width = w; c.height = hh; const g = c.getContext("2d");
    const rr = (rad) => { g.beginPath(); if (g.roundRect) g.roundRect(0, 0, w, hh, rad); else g.rect(0, 0, w, hh); g.closePath(); };
    if (m.k === "img" || m.k === "video") {
      rr(14); g.save(); g.clip(); try { g.drawImage(st.media, 0, 0, w, hh); } catch (e) { g.fillStyle = "#333"; g.fillRect(0, 0, w, hh); } g.restore();
    } else {
      rr(16); g.fillStyle = st.bg || "#fff"; g.fill();
      if (m.k === "text") {
        g.fillStyle = st.fg || "#000"; g.font = st.fs + "px " + st.fam; g.textBaseline = "top"; const mw = w - st.pad * 2; let y = st.pad;
        for (const para of String(m.text).split("\n")) {
          let line = ""; const words = para.split(" ");
          for (let wd of words) {
            while (g.measureText(wd).width > mw) { let k = wd.length; while (k > 1 && g.measureText(wd.slice(0, k)).width > mw) k--; if (line) { g.fillText(line, st.pad, y); y += st.lh; line = ""; } g.fillText(wd.slice(0, k), st.pad, y); y += st.lh; wd = wd.slice(k); }
            const t = line ? line + " " + wd : wd; if (g.measureText(t).width > mw && line) { g.fillText(line, st.pad, y); y += st.lh; line = wd; } else line = t;
          }
          g.fillText(line, st.pad, y); y += st.lh; if (y > hh) break;
        }
      } else {
        const wave = m.wave && m.wave.length ? m.wave : Array.from({ length: 28 }, (_, i) => 30 + ((i * 37) % 50)); g.fillStyle = "#4a9bff";
        g.beginPath(); g.arc(34, hh / 2, 20, 0, 7); g.fill(); const bw = (w - 90) / wave.length;
        wave.forEach((v, i) => { const bh = Math.max(6, (v / 100) * (hh - 36)); g.fillRect(70 + i * bw, (hh - bh) / 2, Math.max(2, bw - 2), bh); });
      }
    }
    return { c, rect: r };
  };
  const leave = (viaX) => {
    if (st.done) return; st.done = true;
    const s = snap();
    try { Voice.stopAll(); } catch (e) {} try { st.media && st.media.pause && st.media.pause(); } catch (e) {}
    tmpConsume(cid, m);
    const fin = () => { if (st.url) URL.revokeObjectURL(st.url); };
    if (viaX) { card.style.visibility = "hidden"; disintegrate(s.rect, s.c, () => { fin(); closeOverlay(); }); } else disintegrate(s.rect, s.c, fin);
  };
  const ov = h("div", { class: "tmpv", onclick: (e) => { if (e.target === ov) leave(true); } },
    h("button", { class: "stc-x pf-vx", "aria-label": "Cerrar", onclick: () => leave(true) }, icon("close")),
    card);
  openOverlay(ov, () => { if (!st.done) leave(false); });
  requestAnimationFrame(() => requestAnimationFrame(measure)); addEventListener("resize", measure, { once: true });
}

/* Animacion ligera: bloques de color que se sueltan de izquierda a derecha y se desvanecen (menos de 1.5 s, un solo canvas) */
function disintegrate(rect, src, done) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { done && done(); return; }
  const w = src.width, hh = src.height, pad = 90, c = Math.max(5, Math.ceil(Math.sqrt((w * hh) / 1300)));
  const data = src.getContext("2d").getImageData(0, 0, w, hh).data, ps = [];
  for (let y = 0; y < hh; y += c) for (let x = 0; x < w; x += c) {
    const i = (Math.min(hh - 1, y + (c >> 1)) * w + Math.min(w - 1, x + (c >> 1))) * 4; if (data[i + 3] < 24) continue;
    ps.push({ x, y, col: "rgb(" + data[i] + "," + data[i + 1] + "," + data[i + 2] + ")", d: (x / w) * 520 + Math.random() * 180, vx: 0.6 + Math.random() * 1.6, vy: -(0.4 + Math.random() * 1.5), s: c * (0.7 + Math.random() * 0.5) });
  }
  const cv = h("canvas", { class: "dis" }); cv.width = w + pad * 2; cv.height = hh + pad * 2; cv.style.left = rect.left - pad + "px"; cv.style.top = rect.top - pad + "px";
  document.body.append(cv); const g = cv.getContext("2d"), t0 = performance.now(), LIFE = 760;
  const step = (now) => {
    const t = now - t0; g.clearRect(0, 0, cv.width, cv.height); let alive = 0;
    for (const p of ps) {
      const k = (t - p.d) / LIFE; if (k >= 1) continue; alive++; g.fillStyle = p.col;
      if (k <= 0) { g.globalAlpha = 1; g.fillRect(pad + p.x, pad + p.y, c, c); continue; }
      g.globalAlpha = 1 - k; const sz = p.s * (1 - k * 0.6); g.fillRect(pad + p.x + p.vx * k * 70, pad + p.y + p.vy * k * 70 + k * k * 30, sz, sz);
    }
    g.globalAlpha = 1;
    if (alive) requestAnimationFrame(step); else { cv.remove(); done && done(); }
  };
  requestAnimationFrame(step);
}
