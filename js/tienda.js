/* Perfil de vendedor: tienda con productos (foto, nombre, precio, descripcion) */
Object.assign(ICON, { store: '<svg viewBox="0 0 24 24"><path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg>' });
const SHOP_MAX = 30;
const validShop = (s) => (s && typeof s.n === "string" && clean(s.n, 40) ? { n: clean(s.n, 40), d: clean(s.d, 200) } : null);
const shopInfo = (c, mine) => (mine ? (S.me.shop && S.me.shop.on !== false && S.me.shop.n ? S.me.shop : null) : c.shop || null);
const prodsOf = (c, mine) => (mine ? PF.mine : PF.from[c.id] || []).filter((x) => x.kind === "prod").sort((a, b) => b.ts - a.ts);
const prodSrc = (x) => "data:" + x.mime + ";base64," + x.data;
const shopSync = () => pushSet();

function shopSetup(after) {
  const cur = S.me.shop || {}, nm = h("input", { type: "text", id: "sh-n", maxlength: 40, value: cur.n || "", placeholder: "Nombre de la tienda", autocomplete: "off" }), ds = h("textarea", { id: "sh-d", maxlength: 200, rows: 3, placeholder: "Qué vendes (opcional)" }, cur.d || "");
  const ok = h("button", { class: "stc-save", type: "button", onclick: () => {
    const n = clean(nm.value, 40); if (!n) { toast("Ponle un nombre a tu tienda."); nm.focus(); return; }
    S.me.shop = { on: true, n, d: clean(ds.value, 200) }; persist.me(); shopSync(); closeOverlay(); toast("Tienda guardada."); after && after();
  } }, "Guardar");
  const items = [h("label", { class: "field", for: "sh-n" }, "Nombre", nm), h("label", { class: "field", for: "sh-d" }, "Descripción", ds), ok];
  if (cur.n) items.push(h("button", { class: "btn ghost danger", type: "button", onclick: () => sheet([{ label: "Cerrar mi tienda", danger: true, confirm: true, fn: () => { S.me.shop = Object.assign({}, S.me.shop, { on: false }); persist.me(); shopSync(); closeOverlay(); toast("Tienda cerrada."); after && after(true); } }]) }, "Cerrar mi tienda"));
  openOverlay(h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, "Mi tienda")), h("div", { class: "sk-body pk" }, items)));
}

function prodEditor(x, after) {
  let img = x ? { data: x.data, mime: x.mime, w: x.w, h: x.h } : null;
  const box = h("button", { class: "pe-img", type: "button", "aria-label": "Elegir foto del producto" }), paint = () => { box.textContent = ""; if (img) box.append(h("img", { src: prodSrc(img), alt: "Producto" })); else box.append(ico("image"), h("span", null, "Foto del producto")); }; paint();
  box.onclick = () => pickImage(async (f) => { try { let q = 0.78, max = 900, r; for (let i = 0; i < 4; i++) { r = await resizeImage(f, max, q); if (r.dataUrl.length < 150000) break; q -= 0.1; max -= 150; } img = { data: r.dataUrl.split(",")[1], mime: "image/jpeg", w: r.w, h: r.h }; paint(); } catch (e) { toast("No pude leer esa imagen."); } });
  const nm = h("input", { type: "text", id: "pe-n", maxlength: 60, value: x ? x.name : "", placeholder: "Nombre del producto", autocomplete: "off" }), pr = h("input", { type: "text", id: "pe-p", maxlength: 20, value: x ? x.price : "", placeholder: "Ej. $5, $12.50 o Consultar", autocomplete: "off" }), ds = h("textarea", { id: "pe-d", maxlength: 400, rows: 4, placeholder: "Describe tu producto" }, x ? x.text : "");
  const ok = h("button", { class: "stc-save", type: "button", onclick: () => {
    const name = clean(nm.value, 60); if (!img) { toast("Agrega una foto."); return; } if (!name) { toast("Ponle nombre al producto."); nm.focus(); return; }
    const fields = { name, price: clean(pr.value, 20), text: clean(ds.value, 400), mime: img.mime, data: img.data, w: img.w, h: img.h };
    if (x) { Object.assign(x, fields); pfSave(); pfTargets("prod").forEach((u) => sendSlow(u, () => pfPayload(x))); }
    else if (!pfAdd(Object.assign({ kind: "prod" }, fields))) return;
    closeOverlay(); after && after();
  } }, "Guardar");
  const items = [box, h("label", { class: "field", for: "pe-n" }, "Nombre", nm), h("label", { class: "field", for: "pe-p" }, "Precio", pr), h("label", { class: "field", for: "pe-d" }, "Descripción", ds), ok];
  if (x) items.push(h("button", { class: "btn ghost danger", type: "button", onclick: () => sheet([{ label: "Eliminar producto", danger: true, confirm: true, fn: () => { pfDel(x.id); closeOverlay(); after && after(); } }]) }, "Eliminar producto"));
  openOverlay(h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, x ? "Editar producto" : "Nuevo producto")), h("div", { class: "sk-body pk" }, items)));
}

function prodView(x, c) {
  const ask = async () => {
    const blob = await (await fetch(prodSrc(x))).blob(), f = new File([blob], "producto.jpg", { type: x.mime });
    closeOverlay(); closeOverlay(); ensureChat("u:" + c.id); go("chat", "u:" + c.id);
    setTimeout(() => attachPreview("u:" + c.id, f, false, "Hola, me interesa: " + x.name + (x.price ? " (" + x.price + ")" : "")), 350);
  };
  openOverlay(h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, clean(x.name, 40))),
    h("div", { class: "sk-body pk" }, h("img", { class: "pv-big", src: prodSrc(x), alt: x.name, onclick: () => lightbox(prodSrc(x)) }), h("div", { class: "pd-h" }, h("b", null, x.name), x.price ? h("span", { class: "pd-pr" }, x.price) : null), x.text ? h("p", { class: "pd-t" }, linkify(x.text)) : null,
      h("button", { class: "stc-save", type: "button", onclick: ask }, "Preguntar por este producto"))));
}

function openShop(c, mine) {
  const body = h("div", { class: "sk-body pk shop" }), title = h("span", { class: "stc-n" });
  const paint = () => {
    const info = shopInfo(c, mine); body.textContent = "";
    if (!info) { if (mine) { closeOverlay(); } return; }
    title.textContent = info.n;
    if (info.d) body.append(h("p", { class: "shop-d" }, linkify(info.d)));
    if (mine) body.append(h("div", { class: "shop-acts" }, h("button", { class: "btn", type: "button", onclick: () => prodEditor(null, paint) }, ico("plus"), "Agregar producto"), h("button", { class: "btn ghost", type: "button", onclick: () => shopSetup(paint) }, ico("pen"), "Editar")));
    const ps = prodsOf(c, mine);
    body.append(ps.length ? h("div", { class: "shop-grid" }, ps.map((x) => h("button", { class: "prod", type: "button", onclick: () => (mine ? prodEditor(x, paint) : prodView(x, c)) }, h("img", { src: prodSrc(x), alt: x.name, loading: "lazy" }), h("b", null, x.name), x.price ? h("span", null, x.price) : null))) : h("div", { class: "shop-empty" }, ico("store"), h("span", null, mine ? "Agrega tu primer producto." : "Todavía no hay productos para mostrar.")));
  };
  paint();
  openOverlay(h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), title), body));
}
const shopOpenOwn = () => { if (shopInfo(S.me, true)) openShop(S.me, true); else shopSetup(() => { if (shopInfo(S.me, true)) setTimeout(() => openShop(S.me, true), 200); }); };
