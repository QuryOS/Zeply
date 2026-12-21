/* Service worker de Cuchicheo: solo muestra un aviso generico. El contenido nunca pasa por aqui. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (wins.some((w) => w.visibilityState === "visible")) return;
    await self.registration.showNotification("Cuchicheo", { body: "Tienes un mensaje nuevo", tag: "cuch", icon: "icons/icon-192.png", badge: "icons/icon-192.png", renotify: true });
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
