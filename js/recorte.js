/* Recorte de fotos de perfil y portada: eliges el encuadre (arrastrar y zoom) y se guarda en buena calidad */
function cropImage(file, o) {
  return new Promise(async (resolve) => {
    const url = URL.createObjectURL(file), im = new Image(); im.src = url; let done = false;
    try { await im.decode(); } catch (e) { URL.revokeObjectURL(url); toast("No se pudo abrir la foto."); return resolve(null); }
    const fw = Math.min(innerWidth - 32, 440), fh = Math.round(fw / o.aspect), P = { z: 1, ox: 0, oy: 0 };
    const cv = h("canvas", { width: fw * 2, height: fh * 2, class: "crop-cv" }), g = cv.getContext("2d");
    const base = () => Math.max(fw / im.naturalWidth, fh / im.naturalHeight);
    const clamp = () => { const s = base() * P.z, mx = Math.max(0, (im.naturalWidth * s - fw) / 2), my = Math.max(0, (im.naturalHeight * s - fh) / 2); P.ox = Math.max(-mx, Math.min(mx, P.ox)); P.oy = Math.max(-my, Math.min(my, P.oy)); };
    const draw = (ctx, W, H, k) => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); const s = base() * P.z * k, w = im.naturalWidth * s, hh = im.naturalHeight * s; ctx.imageSmoothingQuality = "high"; ctx.drawImage(im, W / 2 - w / 2 + P.ox * k, H / 2 - hh / 2 + P.oy * k, w, hh); };
    const redraw = () => draw(g, cv.width, cv.height, 2);
    const frame = h("div", { class: "crop-frame" + (o.round ? " round" : ""), style: "width:" + fw + "px;height:" + fh + "px" }, cv);
    let d = null;
    frame.addEventListener("pointerdown", (e) => { d = { x: e.clientX, y: e.clientY }; try { frame.setPointerCapture(e.pointerId); } catch (x) {} });
    frame.addEventListener("pointermove", (e) => { if (!d) return; P.ox += e.clientX - d.x; P.oy += e.clientY - d.y; d = { x: e.clientX, y: e.clientY }; clamp(); redraw(); });
    ["pointerup", "pointercancel"].forEach((n) => frame.addEventListener(n, () => (d = null)));
    const zoom = h("input", { type: "range", min: 1, max: 4, step: 0.01, value: 1, id: "crop-zoom", "aria-label": "Zoom", oninput: (e) => { P.z = +e.target.value; clamp(); redraw(); } });
    const ok = h("button", { class: "stc-save", type: "button", onclick: () => {
      const out = document.createElement("canvas"); out.width = o.out[0]; out.height = o.out[1]; const k = o.out[0] / fw; draw(out.getContext("2d"), out.width, out.height, k);
      let q = o.q || 0.86, data = out.toDataURL("image/jpeg", q); while (data.length > (o.max || 300000) && q > 0.45) { q -= 0.07; data = out.toDataURL("image/jpeg", q); }
      done = true; closeOverlay(); setTimeout(() => resolve(data), 0);
    } }, "Listo");
    const ov = h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, o.title || "Encuadre")),
      h("div", { class: "sk-body" }, frame, h("label", { class: "sk-row", for: "crop-zoom" }, h("span", null, "Zoom"), zoom), ok));
    openOverlay(ov, () => { URL.revokeObjectURL(url); if (!done) resolve(null); }); redraw();
  });
}
/* miniatura chica (para listas y buscador) a partir de la foto grande */
function thumbOf(dataUrl, size, q) {
  return new Promise((res) => { const im = new Image(); im.onload = () => { const c = document.createElement("canvas"); c.width = c.height = size; c.getContext("2d").drawImage(im, 0, 0, size, size); res(c.toDataURL("image/jpeg", q)); }; im.onerror = () => res(""); im.src = dataUrl; });
}
