/* Acciones sobre un chat: silenciar, fijar, archivar y eliminar (desde la ventana flotante al mantener presionado) */
Object.assign(ICON, {
  pin: '<svg viewBox="0 0 24 24"><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/></svg>',
  archive: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/></svg>',
  belloff: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 9.5-4.8M18 10.5c0 4 1.5 5.5 2 6.5H5.5M10 20a2 2 0 0 0 4 0"/><path d="M3 3l18 18"/></svg>'
});
const muteKey = (cid) => (cid[0] === "u" ? cid.slice(2) : cid);
const isMuted = (cid) => !!(S.chats[cid] && S.chats[cid].mute);
function pushMutes() { if (S.hubOk) hubSend({ t: "mutes", list: Object.values(S.chats).filter((c) => c.mute).map((c) => muteKey(c.id)).slice(0, 300) }); }
function chatFlag(cid, k, v) {
  const c = S.chats[cid]; if (!c) return; if (k === "pin") c.pin = v ? Date.now() : 0; else c[k] = v; persist.chats();
  if (k === "mute") pushMutes(); refreshUI();
}
function deleteChat(cid) {
  if (cid[0] === "g") { leaveGroup(chatKeyOf(cid)).then(() => refreshUI()); return; }
  delete S.chats[cid]; msgsCache[cid] = []; persist.chats(); persist.msgs(cid); refreshUI();
}
function peekActions(cid, close) {
  const c = S.chats[cid] || {}, grp = cid[0] === "g";
  const btn = (ic, label, fn, danger) => {
    const b = h("button", { class: "pk-a" + (danger ? " danger" : ""), type: "button", "aria-label": label }, h("span", { class: "pk-ai" }, icon(ic)), h("span", { class: "pk-al" }, label));
    b.onclick = (e) => { e.stopPropagation(); if (danger && !b.dataset.sure) { b.dataset.sure = "1"; b.querySelector(".pk-al").textContent = "¿Seguro?"; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.querySelector(".pk-al").textContent = label; } }, 3000); return; } fn(); };
    return b;
  };
  return h("div", { class: "pk-acts" },
    btn(c.mute ? "bell" : "belloff", c.mute ? "Activar" : "Silenciar", () => { chatFlag(cid, "mute", !c.mute); close(); toast(c.mute ? "Chat silenciado." : "Avisos activados."); }),
    btn("pin", c.pin ? "Desfijar" : "Fijar", () => { chatFlag(cid, "pin", !c.pin); close(); }),
    btn("archive", c.arch ? "Desarchivar" : "Archivar", () => { chatFlag(cid, "arch", !c.arch); close(); }),
    btn("trash", grp ? "Salir" : "Eliminar", () => { close(); deleteChat(cid); }, true));
}
