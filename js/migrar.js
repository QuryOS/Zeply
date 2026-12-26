/* Pagina que entrega los datos de esta direccion a la nueva (solo si la abre la nueva y con su permiso).
   Las claves de las cuentas no se pueden exportar a un archivo; si se pueden pasar de una pestana a otra con postMessage. */
(function () {
  const st = document.getElementById("st"), fill = document.getElementById("fill"), target = ZP.nuevo;
  const say = (t, p) => { st.textContent = t; if (p != null) fill.style.transform = "scaleX(" + p + ")"; };
  if (!window.opener) { say("Abre esta página desde Zeply."); return; }
  const openDb = (name) => new Promise((res) => {
    try { const r = indexedDB.open(name); r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) {} }; r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => { res(null); try { indexedDB.deleteDatabase(name); } catch (e) {} }; } catch (e) { res(null); }
  });
  const sz = (v, d) => { d = d || 0; if (v == null) return 8; const t = typeof v; if (t === "string") return v.length; if (t !== "object") return 8; if (v instanceof Blob) return v.size; if (v.byteLength != null) return v.byteLength; if (d > 6) return 200; if (v instanceof CryptoKey) return 200; let n = 50; for (const k in v) { n += sz(v[k], d + 1); if (n > 3e7) break; } return n; };
  const get = (db, k) => new Promise((res) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
  const keys = (db) => new Promise((res) => { const q = db.transaction("kv").objectStore("kv").getAllKeys(); q.onsuccess = () => res(q.result); q.onerror = () => res([]); });
  let waitAck = null, db = null, name = ""; const bc = (() => { try { return new BroadcastChannel("zeply-mudanza"); } catch (e) { return null; } })();
  async function run(which) {
    say("Preparando…"); if (bc) { bc.postMessage("freeze"); await new Promise((r) => setTimeout(r, 2000)); }
    name = which === "servidor" ? "cuchicheo-servidor" : "cuchicheo"; db = await openDb(name);
    const ks = db ? (await keys(db)).filter((k) => k !== "migrated") : [];
    const must = which === "servidor" ? "users" : "me";
    if (!db || !ks.includes(must)) { if (bc) bc.postMessage("migrated-no"); say("No hay datos para pasar."); window.opener.postMessage({ t: "empty" }, target); return; }
    let batch = [], size = 0, i = 0;
    const flush = async (last) => {
      say("Enviando…", (i + (last ? 1 : 0.5)) / (i + 1)); const ack = new Promise((r) => { waitAck = r; });
      window.opener.postMessage({ t: "batch", i, entries: batch, last: !!last, pct: Math.min(0.97, (ks.indexOf(batch[batch.length - 1][0]) + 1) / ks.length) }, target);
      await Promise.race([ack, new Promise((_, rej) => setTimeout(() => rej(new Error("sin respuesta")), 60000))]); batch = []; size = 0; i++;
    };
    for (let n = 0; n < ks.length; n++) {
      const v = await get(db, ks[n]); batch.push([ks[n], v]); size += sz(v);
      if (size > 8e6 || batch.length >= 400) await flush(false);
    }
    if (batch.length) await flush(true); else window.opener.postMessage({ t: "batch", i, entries: [], last: true, pct: 1 }, target);
    /* marca de mudada: esta direccion ya no debe usarse con esta cuenta */
    await new Promise((r) => { try { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(Date.now(), "migrated"); t.oncomplete = t.onerror = t.onabort = r; } catch (e) { r(); } });
    if (bc) bc.postMessage("migrated");
    say("Listo. Ya puedes cerrar esta ventana.", 1); window.opener.postMessage({ t: "done" }, target); setTimeout(() => { try { window.close(); } catch (e) {} }, 900);
  }
  window.addEventListener("message", (e) => {
    if (e.origin !== target || e.source !== window.opener) return; const d = e.data || {};
    if (d.t === "want") run(d.db === "servidor" ? "servidor" : "cliente").catch(() => say("Algo falló. Cierra esta ventana e inténtalo de nuevo."));
    else if (d.t === "ack" && waitAck) { const f = waitAck; waitAck = null; f(); }
  });
  window.opener.postMessage({ t: "ready" }, target);
})();
