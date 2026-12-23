/* Ubicacion: mapa propio con teselas de OpenStreetMap. Es gratis, pero las imagenes del mapa necesitan internet.
   Las coordenadas viajan cifradas como cualquier mensaje y no se guardan en ningun otro lado. */
const MAP_TILE = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const mapWorld = (z) => 256 * Math.pow(2, z);
const lon2x = (lon, z) => ((lon + 180) / 360) * mapWorld(z);
const lat2y = (lat, z) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * mapWorld(z); };
const x2lon = (x, z) => (x / mapWorld(z)) * 360 - 180;
const y2lat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / mapWorld(z); return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
const locOk = (la, lo) => Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
const locUrl = (la, lo) => "https://www.google.com/maps?q=" + la + "," + lo;
const locTxt = (la, lo) => Math.abs(la).toFixed(5) + (la < 0 ? " S, " : " N, ") + Math.abs(lo).toFixed(5) + (lo < 0 ? " O" : " E");

/* opts: lat, lon, z, interactive, marker {lat,lon} (si no hay, el punto es el centro), onMove(lat,lon) */
function mapView(opts) {
  const root = h("div", { class: "map" + (opts.interactive ? " live" : "") }), layer = h("div", { class: "map-l" }), pin = h("span", { class: "map-pin" + (opts.marker ? "" : " mid") }, ico("pin"));
  root.append(layer, pin);
  const st = { lat: opts.lat, lon: opts.lon, z: opts.z || 15, tiles: new Map() };
  const paint = () => {
    const W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
    const cx = lon2x(st.lon, st.z), cy = lat2y(st.lat, st.z), n = Math.pow(2, st.z), keep = new Set();
    for (let ty = Math.floor((cy - H / 2) / 256); ty <= Math.floor((cy + H / 2) / 256); ty++) for (let tx = Math.floor((cx - W / 2) / 256); tx <= Math.floor((cx + W / 2) / 256); tx++) {
      if (ty < 0 || ty >= n) continue; const key = st.z + "/" + tx + "/" + ty; keep.add(key); let im = st.tiles.get(key);
      if (!im) { im = h("img", { class: "map-t", alt: "", draggable: false, src: MAP_TILE.replace("{z}", st.z).replace("{x}", ((tx % n) + n) % n).replace("{y}", ty) }); im.onerror = () => { im.style.visibility = "hidden"; }; layer.append(im); st.tiles.set(key, im); }
      im.style.transform = "translate(" + Math.round(tx * 256 - (cx - W / 2)) + "px," + Math.round(ty * 256 - (cy - H / 2)) + "px)";
    }
    for (const [k, im] of st.tiles) if (!keep.has(k)) { im.remove(); st.tiles.delete(k); }
    if (opts.marker) { pin.style.left = Math.round(lon2x(opts.marker.lon, st.z) - (cx - W / 2)) + "px"; pin.style.top = Math.round(lat2y(opts.marker.lat, st.z) - (cy - H / 2)) + "px"; }
  };
  if (window.ResizeObserver) new ResizeObserver(paint).observe(root);
  if (opts.interactive) {
    let d = null;
    root.addEventListener("pointerdown", (e) => { d = { x: e.clientX, y: e.clientY }; try { root.setPointerCapture(e.pointerId); } catch (x) {} });
    root.addEventListener("pointermove", (e) => {
      if (!d) return; const cx = lon2x(st.lon, st.z) - (e.clientX - d.x), cy = lat2y(st.lat, st.z) - (e.clientY - d.y); d = { x: e.clientX, y: e.clientY };
      st.lon = Math.max(-180, Math.min(180, x2lon(cx, st.z))); st.lat = Math.max(-85, Math.min(85, y2lat(cy, st.z))); paint(); opts.onMove && opts.onMove(st.lat, st.lon);
    });
    ["pointerup", "pointercancel"].forEach((n) => root.addEventListener(n, () => (d = null)));
    const zb = (t, l, dz) => h("button", { class: "map-z", type: "button", "aria-label": l, onclick: () => { st.z = Math.max(2, Math.min(18, st.z + dz)); paint(); } }, t);
    root.append(h("div", { class: "map-zs" }, zb("+", "Acercar", 1), zb("−", "Alejar", -1)));
  }
  return { root, paint, get: () => ({ lat: st.lat, lon: st.lon, z: st.z }), set: (la, lo, z) => { st.lat = la; st.lon = lo; if (z) st.z = z; paint(); opts.onMove && opts.onMove(st.lat, st.lon); } };
}

/* ---------- enviar mi ubicacion ---------- */
function locSend(cid) {
  if (!navigator.geolocation) { toast("Este teléfono no puede dar su ubicación."); return; }
  toast("Buscando tu ubicación…");
  navigator.geolocation.getCurrentPosition((pos) => {
    const me = { lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy };
    const lb = h("span", { class: "map-co" }, locTxt(me.lat, me.lon));
    const mv = mapView({ lat: me.lat, lon: me.lon, z: 16, interactive: true, onMove: (la, lo) => { lb.textContent = locTxt(la, lo); } });
    const send = h("button", { class: "stc-save", type: "button", onclick: async () => { const p = mv.get(); send.disabled = true; await sendMessage(cid, { k: "loc", lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6) }); if (S.view === "chat" && S.param === cid) paintMsgs(true); closeOverlay(); } }, "Enviar esta ubicación");
    const mine = h("button", { class: "btn ghost sm", type: "button", onclick: () => mv.set(me.lat, me.lon, 16) }, ico("pin"), "Mi ubicación");
    const ov = h("div", { class: "sk-ed locov" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, "Enviar ubicación")),
      h("div", { class: "loc-map" }, mv.root), h("div", { class: "loc-foot" }, h("div", { class: "loc-row" }, lb, mine), send));
    openOverlay(ov); requestAnimationFrame(mv.paint);
  }, (err) => { toast(err && err.code === 1 ? "Permite la ubicación para enviarla." : "No se pudo obtener tu ubicación."); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
}

/* ---------- ver una ubicacion recibida ---------- */
function locBubble(m, b) {
  b.classList.add("locb");
  const mv = mapView({ lat: m.lat, lon: m.lon, z: 15, interactive: false, marker: { lat: m.lat, lon: m.lon } });
  const box = h("button", { class: "loc-prev", type: "button", "aria-label": "Ver ubicación", onclick: () => locViewer(m) }, mv.root);
  b.append(box, h("div", { class: "loc-cap" }, ico("pin"), h("span", null, "Ubicación"), h("small", null, locTxt(m.lat, m.lon))));
}
function locViewer(m) {
  const mv = mapView({ lat: m.lat, lon: m.lon, z: 16, interactive: true, marker: { lat: m.lat, lon: m.lon } });
  const ov = h("div", { class: "sk-ed locov" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, "Ubicación")),
    h("div", { class: "loc-map" }, mv.root),
    h("div", { class: "loc-foot" }, h("div", { class: "loc-row" }, h("span", { class: "map-co" }, locTxt(m.lat, m.lon)), h("button", { class: "btn ghost sm", type: "button", onclick: () => copyText(m.lat + ", " + m.lon) }, "Copiar")),
      h("a", { class: "stc-save loc-open", href: locUrl(m.lat, m.lon), target: "_blank", rel: "noopener noreferrer" }, "Abrir en la app de mapas")));
  openOverlay(ov); requestAnimationFrame(mv.paint);
}
