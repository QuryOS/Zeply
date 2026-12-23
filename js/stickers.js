/* Stickers propios: se crean con una foto, un GIF o un video (con o sin sonido). Todo se guarda en tu telefono; al enviarlo viaja cifrado como cualquier mensaje. */
const STK = { list: [] };
const STK_MAX = 40, STK_VMAX = 6;
const stkSave = () => KV.set("stk", STK.list);
async function stkLoad() { STK.list = (await KV.get("stk")) || []; }
const stkKey = (s) => s.mime + ":" + s.data.length + ":" + s.data.slice(0, 48) + s.data.slice(-48);
function stkAdd(s) {
  if (STK.list.some((x) => stkKey(x) === stkKey(s))) { toast("Ya tienes ese sticker."); return false; }
  if (STK.list.length >= STK_MAX) { toast("Máximo " + STK_MAX + " stickers. Borra alguno."); return false; }
  STK.list.unshift(Object.assign({ id: rid(), ts: Date.now() }, s)); stkSave(); return true;
}
const stkPayload = (s) => ({ k: "sticker", mime: s.mime, data: s.data, snd: !!s.snd, aud: s.aud || null, shape: s.shape || "round", border: !!s.border, poster: s.poster || "" });
async function stkSend(cid, s) { await sendMessage(cid, stkPayload(s)); if (S.view === "chat" && S.param === cid) paintMsgs(true); }
/* validar lo recibido */
function stkClean(p) {
  const okM = ["image/webp", "image/png", "image/jpeg", "image/gif", "video/webm"];
  if (!okM.includes(p.mime) || typeof p.data !== "string" || p.data.length > (p.mime === "video/webm" ? 1100000 : 800000)) return null;
  const a = p.aud && typeof p.aud.data === "string" && p.aud.data.length < 160000 && /^audio\/(webm|mp4|ogg)$/.test(p.aud.mime || "") ? { mime: p.aud.mime, data: p.aud.data, dur: Math.min(+p.aud.dur || 0, 8) } : null;
  return { mime: p.mime, data: p.data, snd: !!p.snd, aud: a, shape: ["round", "circle", "square"].includes(p.shape) ? p.shape : "round", border: !!p.border, poster: String(p.poster || "").length < 40000 ? String(p.poster || "") : "" };
}
const stkBlob = {};
const stkUrl = (s, mime, data) => stkBlob[data.length + data.slice(0, 32) + data.slice(-32)] || (stkBlob[data.length + data.slice(0, 32) + data.slice(-32)] = URL.createObjectURL(new Blob([fromB64(data)], { type: mime })));
/* dibuja el sticker en el chat o en la bandeja */
function stkEl(s, small) {
  const cls = "stk stk-" + (s.shape || "round") + (s.border ? " bd" : "") + (small ? " sm" : "");
  if (s.mime === "video/webm") {
    if (small && s.poster) return h("img", { class: cls, src: "data:image/jpeg;base64," + s.poster, alt: "Sticker", draggable: false });
    const v = h("video", { class: cls, src: stkUrl(s, s.mime, s.data), autoplay: true, loop: true, muted: true, playsinline: true });
    v.muted = true; v.setAttribute("playsinline", ""); v.play && v.play().catch(() => {});
    if (s.snd) { const wrap = h("div", { class: "stk-w" }, v, h("span", { class: "stk-snd" }, ico("speaker")));
      v.onclick = () => { if (v.muted) { v.muted = false; v.currentTime = 0; v.play().catch(() => {}); wrap.classList.add("on"); } else { v.muted = true; wrap.classList.remove("on"); } }; return wrap; }
    return v;
  }
  const im = h("img", { class: cls, src: "data:" + s.mime + ";base64," + (small && s.poster ? "" : "") + (small && s.poster ? "" : s.data), alt: "Sticker", draggable: false });
  if (small && s.poster) im.src = "data:image/jpeg;base64," + s.poster;
  if (s.aud && !small) {
    const wrap = h("div", { class: "stk-w" }, im, h("span", { class: "stk-snd" }, ico("speaker"))); let au = null;
    im.onclick = () => { if (au && !au.paused) { au.pause(); wrap.classList.remove("on"); return; } au = new Audio(stkUrl(s, s.aud.mime, s.aud.data)); wrap.classList.add("on"); au.onended = () => wrap.classList.remove("on"); au.play().catch(() => wrap.classList.remove("on")); };
    return wrap;
  }
  return im;
}
function stkBubble(m, b) {
  b.classList.add("stkb"); b.append(stkEl(m));
  if (!m.mine) b.append(h("button", { class: "stk-save", "aria-label": "Guardar sticker", onclick: () => { if (stkAdd({ mime: m.mime, data: m.data, snd: m.snd, aud: m.aud, shape: m.shape, border: m.border, poster: m.poster })) toast("Sticker guardado."); } }, ico("plus")));
}

/* ---------- bandeja en el chat ---------- */
function stkTray(cid) {
  if (document.querySelector(".stk-tray")) return;
  const close = () => { tray.classList.add("out"); back.remove(); setTimeout(() => tray.remove(), 180); };
  const grid = h("div", { class: "stk-grid" });
  const paint = () => {
    grid.textContent = ""; grid.append(h("button", { class: "stk-new", "aria-label": "Crear sticker", onclick: () => { close(); stkNew(); } }, ico("plus"), h("span", null, "Crear")));
    STK.list.forEach((s) => {
      const t = h("button", { class: "stk-t", "aria-label": "Sticker" }, stkEl(s, true)); let hold = 0, long = false;
      t.addEventListener("pointerdown", () => { long = false; hold = setTimeout(() => { long = true; sheet([{ label: "Borrar sticker", danger: true, confirm: true, fn: () => { STK.list = STK.list.filter((x) => x.id !== s.id); stkSave(); paint(); } }]); }, 550); });
      ["pointerup", "pointerleave", "pointercancel"].forEach((e) => t.addEventListener(e, () => clearTimeout(hold)));
      t.addEventListener("contextmenu", (e) => e.preventDefault());
      t.addEventListener("click", () => { if (long) return; close(); stkSend(cid, s); });
      grid.append(t);
    });
    if (!STK.list.length) grid.append(h("p", { class: "hint stk-empty" }, "Crea tu primer sticker con una foto, un GIF o un video. Mantén presionado uno para borrarlo."));
  };
  const back = h("div", { class: "stk-back", onclick: close });
  const tray = h("div", { class: "stk-tray" }, h("div", { class: "stk-h" }, h("b", null, "Mis stickers"), h("span", { class: "hint" }, STK.list.length + "/" + STK_MAX)), grid);
  paint(); document.body.append(back, tray);
}

/* ---------- crear ---------- */
function stkNew() {
  sheet([{ label: "Con una foto", fn: () => stkPick("image/*") }, { label: "Con un video o GIF", fn: () => stkPick("video/*,image/gif") }]);
}
function stkPick(accept) {
  const inp = h("input", { type: "file", accept, style: "display:none" });
  inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) stkEditor(f); };
  document.body.append(inp); inp.click();
}
function stkDraw(g, el, size, zoom, ox, oy) {
  const w = el.videoWidth || el.naturalWidth || 1, hh = el.videoHeight || el.naturalHeight || 1, s = (size / Math.min(w, hh)) * zoom, dw = w * s, dh = hh * s;
  const mx = Math.max(0, (dw - size) / 2), my = Math.max(0, (dh - size) / 2); ox = Math.max(-mx, Math.min(mx, ox)); oy = Math.max(-my, Math.min(my, oy));
  g.clearRect(0, 0, size, size); g.drawImage(el, size / 2 - dw / 2 + ox, size / 2 - dh / 2 + oy, dw, dh);
}
async function stkEditor(file) {
  const isVid = file.type.startsWith("video/"), isGif = file.type === "image/gif", url = URL.createObjectURL(file);
  let el;
  try {
    el = isVid ? h("video", { src: url, muted: true, playsinline: true, preload: "auto" }) : h("img", { src: url, style: "position:fixed;left:-9999px;width:1px" });
    if (isVid) { el.muted = true; el.setAttribute("playsinline", ""); await new Promise((r, j) => { el.onloadeddata = r; el.onerror = () => j(new Error("v")); }); el.currentTime = Math.min(0.1, (el.duration || 1) / 2); await new Promise((r) => { el.onseeked = r; setTimeout(r, 600); }); }
    else { document.body.append(el); await new Promise((r, j) => { el.onload = r; el.onerror = () => j(new Error("i")); }); }
  } catch (e) { URL.revokeObjectURL(url); toast("No se pudo abrir ese archivo."); return; }
  const P = { zoom: 1, ox: 0, oy: 0, prev: 280, shape: "round", border: true, aud: null, keepAudio: true }, EL = { w: el.videoWidth || el.naturalWidth, h: el.videoHeight || el.naturalHeight };
  const cv = h("canvas", { width: 560, height: 560, class: "sk-cv" }), g = cv.getContext("2d");
  const prev = h("div", { class: "sk-prev stk-round bd" }, cv);
  const redraw = () => { stkDraw(g, el, 560, P.zoom, P.ox * 2, P.oy * 2); };
  const clampOff = () => { const w = EL.w, hh = EL.h, s = (P.prev / Math.min(w, hh)) * P.zoom, mx = Math.max(0, (w * s - P.prev) / 2), my = Math.max(0, (hh * s - P.prev) / 2); P.ox = Math.max(-mx, Math.min(mx, P.ox)); P.oy = Math.max(-my, Math.min(my, P.oy)); };
  const shapeBtns = [["round", "Redondeado"], ["circle", "Círculo"], ["square", "Cuadrado"]].map(([k, l]) => h("button", { class: "seg" + (k === P.shape ? " on" : ""), type: "button", onclick: () => { P.shape = k; prev.className = "sk-prev stk-" + k + (P.border ? " bd" : ""); shapeBtns.forEach((b, i) => b.classList.toggle("on", ["round", "circle", "square"][i] === k)); } }, l));
  const bd = h("input", { type: "checkbox", id: "sk-bd", checked: true, onchange: (e) => { P.border = e.target.checked; prev.classList.toggle("bd", P.border); } });
  const zoom = h("input", { type: "range", min: 1, max: 3, step: 0.01, value: 1, id: "sk-zoom", "aria-label": "Zoom", oninput: (e) => { P.zoom = +e.target.value; clampOff(); redraw(); } });
  let drag = null;
  prev.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; try { prev.setPointerCapture(e.pointerId); } catch (x) {} });
  prev.addEventListener("pointermove", (e) => { if (!drag) return; P.ox += e.clientX - drag.x; P.oy += e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY }; clampOff(); redraw(); });
  ["pointerup", "pointercancel"].forEach((ev) => prev.addEventListener(ev, () => (drag = null)));
  /* sonido */
  const audBox = h("div", { class: "sk-aud" });
  let recAud = null, recT = 0;
  const paintAud = () => {
    audBox.textContent = "";
    if (isVid) { audBox.append(h("label", { class: "sk-chk", for: "sk-keep" }, h("input", { type: "checkbox", id: "sk-keep", checked: P.keepAudio, onchange: (e) => (P.keepAudio = e.target.checked) }), "Conservar el sonido del video")); return; }
    if (isGif) return;
    if (P.aud) audBox.append(h("span", { class: "hint" }, "Sonido de " + Voice.fmt(P.aud.dur) + " añadido"), h("button", { class: "btn ghost sm", type: "button", onclick: () => new Audio("data:" + P.aud.mime + ";base64," + P.aud.data).play().catch(() => {}) }, "Escuchar"), h("button", { class: "btn ghost sm", type: "button", onclick: () => { P.aud = null; paintAud(); } }, "Quitar"));
    else if (recAud) audBox.append(h("span", { class: "hint rec" }, "Grabando…"), h("button", { class: "btn sm", type: "button", onclick: stopAud }, "Listo"));
    else audBox.append(h("button", { class: "btn ghost", type: "button", onclick: startAud }, ico("mic"), "Añadir sonido (hasta 5 s)"));
  };
  async function startAud() { try { recAud = await Voice.record(); } catch (e) { toast("Permite el micrófono para grabar."); return; } paintAud(); recT = setTimeout(stopAud, 5000); }
  async function stopAud() { clearTimeout(recT); const r = recAud; recAud = null; if (!r) return; const o = await r.stop(); if (o && o.dur >= 0.5) P.aud = { mime: o.mime, data: o.data, dur: Math.min(5, o.dur) }; paintAud(); }
  const save = h("button", { class: "stc-save", type: "button" }, "Guardar sticker");
  const prog = h("div", { class: "sk-prog", hidden: true }, h("div", { class: "pf-prog-b" }, h("i")), h("span", null, "Preparando sticker…"));
  const ov = h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, "Nuevo sticker")),
    h("div", { class: "sk-body" }, prev, h("p", { class: "hint", style: "margin:6px 0 0;text-align:center" }, isGif ? "Se recorta al centro." : "Arrastra para encuadrar"),
      isGif ? null : h("label", { class: "sk-row", for: "sk-zoom" }, h("span", null, "Zoom"), zoom), h("div", { class: "sk-row" }, h("span", null, "Forma"), h("div", { class: "segs" }, shapeBtns)),
      h("label", { class: "sk-row", for: "sk-bd" }, h("span", null, "Borde blanco"), bd), audBox, prog, save));
  openOverlay(ov, () => { try { clearTimeout(recT); recAud && recAud.cancel(); } catch (e) {} URL.revokeObjectURL(url); if (!isVid) el.remove(); });
  paintAud(); redraw();
  save.onclick = async () => {
    save.disabled = true;
    try {
      let s;
      const poster = (() => { const pc = document.createElement("canvas"); pc.width = pc.height = 120; stkDraw(pc.getContext("2d"), el, 120, P.zoom, P.ox * 120 / P.prev, P.oy * 120 / P.prev); return pc.toDataURL("image/jpeg", 0.7).split(",")[1]; })();
      if (!isVid && !isGif) {
        const oc = document.createElement("canvas"); oc.width = oc.height = 512; stkDraw(oc.getContext("2d"), el, 512, P.zoom, P.ox * 512 / P.prev, P.oy * 512 / P.prev);
        let url2 = oc.toDataURL("image/webp", 0.85); if (!url2.startsWith("data:image/webp")) url2 = oc.toDataURL("image/png");
        s = { mime: url2.slice(5, url2.indexOf(";")), data: url2.split(",")[1], aud: P.aud, shape: P.shape, border: P.border, poster };
      } else if (isGif && file.size <= 600000) {
        s = { mime: "image/gif", data: toB64(new Uint8Array(await file.arrayBuffer())), shape: P.shape, border: P.border, poster };
      } else {
        prog.hidden = false; const bar = prog.querySelector("i"), lb = prog.querySelector("span");
        const r = await stkRecord(el, isVid, P, isVid && P.keepAudio, (x) => { bar.style.transform = "scaleX(" + x + ")"; lb.textContent = "Preparando sticker… " + Math.round(x * 100) + "%"; });
        s = { mime: r.mime, data: r.data, snd: r.snd, shape: P.shape, border: P.border, poster };
      }
      if (stkAdd(s)) { toast("Sticker guardado."); closeOverlay(); }
    } catch (e) { toast(e && e.message === "largo" ? "Quedó muy pesado. Prueba con un video más corto." : "No se pudo crear el sticker."); }
    save.disabled = false; prog.hidden = true;
  };
}
/* graba el video o GIF ya encuadrado, de hasta 6 s, a 320 px */
function stkRecord(el, isVid, P, keepAudio, onp) {
  return new Promise(async (resolve, reject) => {
    try {
      if (!window.MediaRecorder) throw new Error("sin soporte");
      const SZ = 320, dur = Math.min(isVid && isFinite(el.duration) ? el.duration : 5, STK_VMAX);
      const cv = document.createElement("canvas"); cv.width = cv.height = SZ; const g = cv.getContext("2d"), k = SZ / P.prev;
      const draw = () => stkDraw(g, el, SZ, P.zoom, P.ox * k, P.oy * k); draw();
      const stream = cv.captureStream(24); let snd = false, ac = null;
      if (isVid && keepAudio) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); const src = ac.createMediaElementSource(el), dest = ac.createMediaStreamDestination(); src.connect(dest); const at = dest.stream.getAudioTracks()[0]; if (at) { stream.addTrack(at); snd = true; } } catch (e) {} }
      const mime = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)); if (!mime) throw new Error("sin soporte");
      const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 380000, audioBitsPerSecond: 32000 }), chunks = []; mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      let stop = false; const fin = () => { if (stop) return; stop = true; try { el.pause && el.pause(); } catch (e) {} try { mr.stop(); } catch (e) {} };
      mr.onstop = async () => { try { ac && ac.close(); } catch (e) {} const blob = new Blob(chunks, { type: "video/webm" }); if (blob.size > 800000) return reject(new Error("largo")); resolve({ mime: "video/webm", data: toB64(new Uint8Array(await blob.arrayBuffer())), snd }); };
      const t0 = performance.now();
      if (isVid) { el.currentTime = 0; el.muted = false; try { await el.play(); } catch (e) { el.muted = true; snd = false; await el.play(); } }
      mr.start(250);
      const loop = () => { if (stop) return; draw(); const x = Math.min(1, (performance.now() - t0) / (dur * 1000)); onp && onp(x); if (x >= 1 || (isVid && el.ended)) return fin(); requestAnimationFrame(loop); };
      loop(); setTimeout(fin, (dur + 2) * 1000);
    } catch (e) { reject(e); }
  });
}
