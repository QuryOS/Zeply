/* Mudanza de la cuenta (o del servidor) desde la direccion vieja a esta. El navegador no deja leer el almacenamiento de otra direccion,
   asi que se abre la pagina vieja en una ventana y ella entrega los datos por postMessage. */
function migrateFrom(db, onp) {
  return new Promise((res, rej) => {
    const w = window.open(ZP.old + ZP.oldPath + "migrar.html", "zeply-migrar"); if (!w) return rej(new Error("popup"));
    let done = false, got = 0; const hold = {};
    const end = (fn, a) => { clearInterval(timer); removeEventListener("message", on); fn(a); };
    const timer = setInterval(() => { if (w.closed && !done) end(rej, new Error("cerrada")); }, 800);
    const on = async (e) => {
      if (e.origin !== ZP.old || e.source !== w) return; const d = e.data || {};
      if (d.t === "ready") w.postMessage({ t: "want", db }, e.origin);
      else if (d.t === "empty") end(rej, new Error("vacio"));
      else if (d.t === "batch") {
        for (const [k, v] of d.entries) { if (k === "migrated") continue; if (k === "me" || k === "keys") hold[k] = v; else await KV.set(k, v); got++; }
        onp && onp(d.pct); w.postMessage({ t: "ack", i: d.i }, e.origin);
      } else if (d.t === "done") {
        done = true; if (hold.keys) await KV.set("keys", hold.keys); if (hold.me) await KV.set("me", hold.me); end(res, got);
      }
    };
    addEventListener("message", on);
  });
}
/* la direccion nueva responde? (solo si responde se ofrece o se exige la mudanza; asi nadie queda sin app si aun no esta lista) */
let newLiveP = null;
function newLive() {
  return newLiveP || (newLiveP = new Promise((res) => { const t = setTimeout(() => res(false), 5000); fetch(ZP.nuevo + "/icons/favicon-48.png?_=" + Date.now(), { mode: "no-cors", cache: "no-store" }).then(() => { clearTimeout(t); res(true); }, () => { clearTimeout(t); res(false); }); }));
}
Object.assign(ICON, { download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>' });
/* en la direccion vieja: bloquea la app hasta que la cuenta se pase (o ya se paso) */
const isStandalone = () => { try { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch (e) { return false; } };
function movedScreen(already) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("on"));
  const go = () => { location.href = ZP.nuevo + (already ? "/" : "/#migrar"); };
  const how = () => { const el = h("div", { class: "sheet" }, h("div", { style: "padding:14px 18px;display:grid;gap:10px" }, h("h3", { style: "margin:0" }, "Desinstalar esta versión"),
    h("p", null, "1. Mantén presionado el icono de Zeply en tu pantalla de inicio."), h("p", null, "2. Toca Desinstalar (o Información de la app y luego Desinstalar)."), h("p", null, "3. Confirma. Tu cuenta ya está en la dirección nueva."),
    h("button", { class: "btn", type: "button", onclick: () => el.remove() }, "Entendido"))); document.body.append(el); };
  document.body.append(h("div", { class: "view on moved", style: "display:grid;place-items:center;text-align:center;padding:24px;z-index:90" },
    h("div", { style: "display:grid;gap:14px;justify-items:center;max-width:340px;width:100%" },
      h("img", { src: "icons/icon-192.png", width: 84, height: 84, alt: "Zeply", style: "border-radius:20px" }),
      h("h1", { style: "margin:0;font-size:1.4rem" }, already ? "Tu cuenta ya está en la nueva dirección" : "Zeply tiene nueva dirección"),
      h("p", { class: "hint" }, ZP.nuevo.replace("https://", "")),
      h("button", { class: "btn", type: "button", onclick: go }, already ? "Abrir Zeply" : "Pasar mi cuenta"),
      already && isStandalone() ? h("button", { class: "btn danger", type: "button", style: "margin-top:4px", onclick: how }, "Desinstalar esta versión") : null)));
}
/* en la direccion nueva: cuadro flotante para quien abre sin cuenta */
function welcomeBack(onNew) {
  const el = h("div", { class: "sheet", style: "align-items:center;z-index:80" }, h("div", { style: "border-radius:18px;padding:20px 18px;display:grid;gap:12px;width:min(92%,380px)" },
    h("img", { src: "icons/icon-192.png", width: 64, height: 64, alt: "Zeply", style: "border-radius:16px;justify-self:center" }),
    h("h3", { style: "margin:0;text-align:center" }, "Bienvenido a Zeply"),
    migrateButton("Traer mi cuenta", "cliente", () => location.replace(location.pathname), true),
    h("button", { class: "btn ghost", type: "button", onclick: () => { el.remove(); onNew && onNew(); } }, "Crear cuenta nueva")));
  document.body.append(el);
}
/* instalar la app nueva (Chrome avisa cuando se puede) */
let installEv = null;
if (!ZP_OLD) {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEv = e; try { if (typeof paintList === "function" && S.view === "list") paintList(); } catch (x) {} });
  addEventListener("appinstalled", () => { installEv = null; try { if (typeof paintList === "function" && S.view === "list") paintList(); } catch (x) {} });
}
/* ventana para instalar: sale en la direccion nueva mientras la app no este instalada */
async function installPopup() {
  if (ZP_OLD || isStandalone() || S.instAsked) return; S.instAsked = true;
  const no = await KV.get("installNo"); if (no && Date.now() - no < 86400000) return;
  const note = h("p", { class: "hint", style: "text-align:center", hidden: true });
  const close = (snooze) => { if (snooze) KV.set("installNo", Date.now()); el.remove(); };
  const go = h("button", { class: "btn", type: "button" }, "Instalar Zeply");
  go.onclick = async () => {
    if (!installEv) await new Promise((r) => setTimeout(r, 1500));
    if (installEv) { await doInstall(); close(false); return; }
    if (location.hash !== "#instalar" && /Android/i.test(navigator.userAgent)) {
      const u = ZP.nuevo.replace("https://", "") + "/#instalar"; location.href = "intent://" + u + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + encodeURIComponent(ZP.nuevo + "/#instalar") + ";end"; return;
    }
    note.textContent = "Abre el menú del navegador (tres puntos) y toca Instalar aplicación."; note.hidden = false;
  };
  const el = h("div", { class: "sheet", style: "align-items:center;z-index:80" }, h("div", { style: "border-radius:18px;padding:20px 18px;display:grid;gap:12px;width:min(92%,380px)" },
    h("img", { src: "icons/icon-192.png", width: 64, height: 64, alt: "Zeply", style: "border-radius:16px;justify-self:center" }),
    h("h3", { style: "margin:0;text-align:center" }, "Instala la actualización"), go, note,
    h("button", { class: "btn ghost", type: "button", onclick: () => close(true) }, "Ahora no")));
  document.body.append(el);
}
async function doInstall() { if (!installEv) return; const e = installEv; installEv = null; try { e.prompt(); await e.userChoice; } catch (x) {} try { paintList(); } catch (x) {} }
/* pantalla de la nueva direccion: boton para traer lo de la vieja */
function migrateButton(label, which, onok, primary) {
  const err = h("p", { class: "err", hidden: true }), btn = h("button", { class: "btn" + (primary ? "" : " ghost"), type: "button" }, label);
  btn.onclick = async () => {
    if (btn.disabled) return; btn.disabled = true; err.hidden = true; const old = btn.textContent; btn.textContent = "Trayendo… 0%";
    try { await migrateFrom(which, (p) => { btn.textContent = "Trayendo… " + Math.round((p || 0) * 100) + "%"; }); btn.textContent = "Listo"; onok(); }
    catch (e) {
      btn.disabled = false; btn.textContent = old; const m = String(e && e.message);
      err.textContent = m === "popup" ? "El navegador bloqueó la ventana. Permite las ventanas emergentes y vuelve a tocar." : m === "vacio" ? "En la dirección anterior no hay una cuenta para traer. Ábrela en este mismo teléfono." : "No se pudo traer. Vuelve a intentarlo."; err.hidden = false;
    }
  };
  return h("div", { style: "display:grid;gap:8px" }, btn, err);
}

/* la pestana vieja se congela mientras se copia (para no perder mensajes) y se cierra al terminar */
if (ZP_OLD) { try { new BroadcastChannel("zeply-mudanza").onmessage = (e) => { if (e.data === "freeze" && typeof freezeApp === "function") freezeApp(); else if (e.data === "migrated" || e.data === "migrated-no") location.reload(); }; } catch (e) {} }
