/* Ajustes: como usar la aplicacion y privacidad (quien ve tus destacadas, publicaciones y estados) */
const PRIV_AREAS = [["feat", "Fotos y videos destacados"], ["posts", "Publicaciones"], ["stories", "Estados"], ["shop", "Tienda"], ["media", "Música y videos"]];
const pfArea = (kind) => (kind === "post" ? "posts" : kind === "prod" ? "shop" : kind === "song" || kind === "clip" ? "media" : "feat");
const privGet = (a) => { const p = S.me.priv || {}; const x = p[a]; return x && ["all", "some", "none", "public"].includes(x.m) ? { m: x.m, ids: Array.isArray(x.ids) ? x.ids : [] } : { m: "all", ids: [] }; };
function privTargets(a) { const x = privGet(a), every = Object.keys(S.contacts), all = x.m === "public" ? every : every.filter((u) => !S.contacts[u].vis); return x.m === "all" || x.m === "public" ? all : x.m === "none" ? [] : all.filter((u) => x.ids.includes(u)); }
const privAllows = (a, uid) => privGet(a).m === "public" || privTargets(a).includes(uid);
const privPublic = (a) => privGet(a).m === "public";
function privSendAll(a, u) {
  if (a === "stories") ST.mine.forEach((s) => sendSlow(u, () => stPayload(s)));
  else if (a === "media") MD.mine.filter((x) => !x.hub || x.up).forEach((x) => sendSlow(u, () => mdPayload(x)));
  else PF.mine.filter((x) => pfArea(x.kind) === a).forEach((x) => sendSlow(u, () => pfPayload(x)));
}
function privRetract(a, u) {
  if (a === "stories") ST.mine.forEach((s) => sendSlow(u, { k: "storydel", id: s.id }));
  else if (a === "media") MD.mine.forEach((x) => sendSlow(u, { k: "pitemdel", id: x.id }));
  else PF.mine.filter((x) => pfArea(x.kind) === a).forEach((x) => sendSlow(u, { k: "pitemdel", id: x.id }));
}
/* al cambiar la audiencia, quien deja de verlo pierde la copia y quien empieza a verlo la recibe */
function privSet(a, nx) {
  const before = privTargets(a); S.me.priv = S.me.priv || {}; S.me.priv[a] = nx; persist.me(); const after = privTargets(a);
  after.filter((u) => !before.includes(u)).forEach((u) => privSendAll(a, u));
  before.filter((u) => !after.includes(u)).forEach((u) => privRetract(a, u));
  pubSyncSoon();
}
function dropsView() {
  const d = S.drops || [], nm = (u) => (S.contacts[u] ? fullName(S.contacts[u]) : "Desconocido");
  const rows = d.map((x) => h("div", { class: "kv" }, h("b", null, nm(x.from) + (x.g && S.groups[x.g] ? " · " + S.groups[x.g].name : "")), h("span", { class: "hint" }, fmtHM(x.ts) + " · " + x.why)));
  openOverlay(h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, "Mensajes que no pude abrir")), h("div", { class: "sk-body pk" }, rows.length ? rows : h("p", { class: "md-empty" }, "Ninguno."))));
}
function privLabel(a) { const x = privGet(a); return x.m === "public" ? "Público" : x.m === "all" ? "Todos mis contactos" : x.m === "none" ? "Nadie" : "Solo " + privTargets(a).length + (privTargets(a).length === 1 ? " contacto" : " contactos"); }
function privPick(a, title) {
  const cur = new Set(privGet(a).ids), boxes = [];
  const rows = Object.values(S.contacts).filter((c) => !c.vis).sort((x, y) => fullName(x).localeCompare(fullName(y))).map((c) => { const cb = h("input", { type: "checkbox", checked: cur.has(c.id) }); boxes.push([c.id, cb]); return h("label", { class: "pick-row" }, avatarEl(c, "av sm"), h("span", null, fullName(c)), cb); });
  const save = h("button", { class: "stc-save", type: "button", onclick: () => { privSet(a, { m: "some", ids: boxes.filter(([, cb]) => cb.checked).map(([id]) => id) }); closeOverlay(); } }, "Guardar");
  const ov = h("div", { class: "sk-ed" }, h("div", { class: "stc-top" }, h("button", { class: "stc-x", "aria-label": "Cerrar", onclick: closeOverlay }, icon("close")), h("span", { class: "stc-n" }, title)),
    h("div", { class: "sk-body pk" }, rows.length ? rows : h("p", { class: "hint" }, "Aún no tienes contactos."), rows.length ? save : null));
  openOverlay(ov, () => { if (S.view === "settings") renderSettings(); });
}
function privMenu(a, title) {
  sheet([
    { label: "Público (cualquier persona)", fn: () => { privSet(a, { m: "public", ids: [] }); renderSettings(); } },
    { label: "Todos mis contactos", fn: () => { privSet(a, { m: "all", ids: [] }); renderSettings(); } },
    { label: "Solo algunos contactos", fn: () => privPick(a, title) },
    { label: "Nadie", fn: () => { privSet(a, { m: "none", ids: [] }); renderSettings(); } }
  ]);
}
const HOWTO = [
  ["Chats", "Mantén presionado un chat de la lista para ver sus últimos mensajes sin marcarlos como leídos. Toca esa ventana para abrir el chat."],
  ["Mensajes", "Mantén presionado un mensaje para copiarlo o borrarlo. Si lo borras para todos desaparece en ambos teléfonos, sin dejar ningún aviso."],
  ["Mensajes temporales", "Toca el reloj junto al clip y lo que envíes (texto, foto, audio o video) se verá una sola vez. Al salir se desintegra."],
  ["En línea", "Debajo del nombre aparece en línea cuando la otra persona tiene la app abierta. Puedes ocultar tu estado en Actividad."],
  ["Tienda", "En tu perfil, el botón de la tienda te deja vender: pones nombre, y agregas productos con foto, nombre, precio y descripción. Quien entra a tu perfil ve el botón de tienda y puede preguntarte por un producto. En Privacidad eliges quién ve tu tienda."],
  ["Música y videos", "En el botón + abres Música o Videos. Ahí ves lo que comparten tus contactos y lo público, y en Mis canciones o Mis videos subes lo tuyo (canciones completas de hasta unos 7 MB; videos de hasta 12 segundos). En Privacidad eliges quién lo ve."],
  ["Última conexión", "Debajo del nombre de un chat aparece cuándo se conectó esa persona por última vez. Si ocultas tu estado en Actividad, tampoco se verá tu última conexión."],
  ["Silenciar, fijar y archivar", "Mantén presionado un chat: se abre su vista previa y debajo aparecen Silenciar, Fijar, Archivar y Eliminar. Un chat silenciado no suena ni envía avisos. Los archivados están en la fila Archivados, arriba de la lista."],
  ["Editar un grupo", "Si creaste el grupo, entra a su información y ahí puedes cambiar el nombre y la foto. Todos los miembros ven el cambio."],
  ["Girasol", "Además del corazón, en fotos, videos, publicaciones y estados puedes dar un girasol. Es un halago, algo más que un me gusta. Solo el autor ve quién se lo dio."],
  ["Responder", "Desliza un mensaje hacia la derecha, o mantenlo presionado y elige Responder. Toca la cita dentro de un mensaje para ir al original."],
  ["Mensajes de voz", "Mantén presionado el micrófono para grabar y suelta para enviar. Desliza a la izquierda para cancelar o hacia arriba para fijar la grabación."],
  ["Stickers", "Crea stickers con una foto, un GIF o un video. En los videos eliges de dónde a dónde se corta (hasta 6 segundos), el marco y la esquina de la bocina. El sonido solo suena al tocar la bocina. Mantén presionado un sticker recibido para guardarlo."],
  ["Estados", "Duran 24 horas. Quien los ve puede darles corazón y solo tú lo sabes."],
  ["Tu perfil", "Puedes tener hasta 9 fotos destacadas, 3 videos y todas las publicaciones de texto que quieras. Los videos se reducen a 480p y 12 segundos. En Privacidad eliges quién lo ve: todos tus contactos, algunos, nadie o público. En público, cualquier persona que busque tu nombre y abra tu perfil lo ve."],
  ["Pétalos y música", "En tu perfil puedes poner una canción de hasta 1 minuto y pétalos de cerezo. Quien entra a tu perfil la escucha sola y puede silenciarla con el botón de la nota. Todo se activa o desactiva en Efectos y música."],
  ["Compartir publicaciones", "Las publicaciones de texto de otros se pueden compartir a un chat o a tu perfil. Si no quieres que compartan las tuyas, apágalo en Efectos y música. No impide que alguien copie el texto."],
  ["Llamadas", "Toca el teléfono o la cámara en el chat. Con Atrás o con el botón de minimizar sigues en la llamada y una barra verde te permite volver."]
];
function renderSettings() {
  const v = $("v-settings"), keep = v.querySelector(".scroll") ? v.querySelector(".scroll").scrollTop : 0; v.textContent = "";
  const row = (label, val, fn) => h("button", { class: "set-row", onclick: fn }, h("span", null, label), h("small", null, val), ico("next"));
  const priv = PRIV_AREAS.map(([a, t]) => row(t, privLabel(a), () => privMenu(a, t)));
  const tog = (label, key, dflt, after) => { const sw = h("span", { class: "sw" + ((S.me[key] === undefined ? dflt : S.me[key]) ? " on" : "") }, h("i")); return h("button", { class: "set-row", type: "button", role: "switch", onclick: () => { S.me[key] = !(S.me[key] === undefined ? dflt : S.me[key]); persist.me(); sw.classList.toggle("on", S.me[key]); after && after(); } }, h("span", null, label), sw); };
  const fx = [tog("Pétalos en mi perfil", "fxOn", true, pushSet), row("Estilo del efecto", FX_STYLES[fxStyleOf(S.me.fxStyle)].n, () => sheet(Object.keys(FX_STYLES).map((k) => ({ label: FX_STYLES[k].n, fn: () => { S.me.fxStyle = k; persist.me(); pushSet(); renderSettings(); } })))), tog("Ver pétalos en otros perfiles", "fxSee", true), tog("Escuchar la música de los perfiles", "musicSee", true, () => { if (S.me.musicSee === false) musicStop(); }), tog("Permitir que compartan mis publicaciones", "shareOk", true, pushSet)];
  const how = HOWTO.map(([t, d]) => h("details", { class: "howto" }, h("summary", null, t), h("p", null, d)));
  v.append(h("div", { class: "bar" }, h("button", { class: "ib", "aria-label": "Volver", onclick: back }, icon("back")), h("h1", null, "Ajustes")),
    h("div", { class: "scroll set" }, h("section", { class: "pf-card" }, h("div", { class: "pf-h" }, h("h3", null, "Privacidad")), h("div", { class: "set-list" }, priv)),
      h("section", { class: "pf-card" }, h("div", { class: "pf-h" }, h("h3", null, "Efectos y música")), h("div", { class: "set-list" }, fx)),
      h("section", { class: "pf-card" }, h("div", { class: "pf-h" }, h("h3", null, "Actividad")), h("div", { class: "set-list" }, tog("Mostrar cuando estoy en línea", "showOnline", true, () => hubSend({ t: "vis", hide: S.me.showOnline === false })), row("Mensajes que no pude abrir", (S.drops || []).length ? String((S.drops || []).length) : "Ninguno", dropsView))),
      h("section", { class: "pf-card" }, h("div", { class: "pf-h" }, h("h3", null, "Cómo usar la aplicación")), how)));
  v.querySelector(".scroll").scrollTop = keep;
}
