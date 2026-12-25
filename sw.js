/* Service worker de Zeply: muestra avisos. El mensaje solo se lee aqui, en el telefono del destinatario. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
/* Si el aviso trae una vista previa, viene cifrada con la clave del chat: aqui se abre con las claves guardadas en este telefono.
   Si algo falla se muestra el aviso generico. */
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const kvOpen = () => new Promise((res) => { try { const r = indexedDB.open("cuchicheo", 1); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
const kvGet = (db, k) => new Promise((res) => { try { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result == null ? null : q.result); q.onerror = () => res(null); } catch (e) { res(null); } });
async function preview(d) {
  const db = await kvOpen(); if (!db || !d || !d.pv || !d.from) return null;
  const [keys, contacts, groups] = await Promise.all([kvGet(db, "keys"), kvGet(db, "contacts"), kvGet(db, "groups")]); db.close();
  const c = contacts && contacts[d.from]; if (!keys || !c) return null;
  const who = (c.name + " " + (c.surname || "")).trim(); let key, title, pre = "";
  if (d.g) { const g = groups && groups[d.g]; if (!g) return null; key = await crypto.subtle.importKey("raw", b64(g.key), "AES-GCM", false, ["decrypt"]); title = g.name; pre = (c.name || who) + ": "; }
  else {
    const pub = await crypto.subtle.importKey("raw", b64(c.pubEnc), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, keys.encPriv, 256);
    const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("cuchicheo1"), info: new TextEncoder().encode("pair") }, hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"]); title = who;
  }
  const t = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(d.pv.iv) }, key, b64(d.pv.ct)))).t;
  return t ? { title, body: pre + t, tag: d.g ? "g:" + d.g : d.from } : null;
}
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (wins.some((w) => w.visibilityState === "visible")) return;
    let p = null; try { p = await preview(e.data ? e.data.json() : null); } catch (x) {}
    await self.registration.showNotification(p ? p.title : "Zeply", { body: p ? p.body : "Tienes un mensaje nuevo", tag: p ? p.tag : "cuch", icon: "icons/icon-192.png", badge: "icons/icon-192.png", renotify: true });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (wins.length) { try { await wins[0].focus(); } catch (x) {} return; }
    await self.clients.openWindow("./");
  })());
});
