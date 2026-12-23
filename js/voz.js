/* Mensajes de voz: grabacion (MediaRecorder) y reproduccion con onda. Todo se queda en el telefono; viaja cifrado como cualquier mensaje. */
const Voice = (() => {
  const MAX = 120, BARS = 40;
  const pickMime = () => (window.MediaRecorder ? ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m)) || "" : "");
  const fmt = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

  /* ---- grabar ---- */
  async function record() {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("sin soporte");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const mime = pickMime(), mr = new MediaRecorder(stream, Object.assign({ audioBitsPerSecond: 24000 }, mime ? { mimeType: mime } : {}));
    const chunks = [], levels = [], t0 = Date.now(); let done = false, tick = null, ac = null;
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const api = { onlevel: null, onmax: null, elapsed: () => (Date.now() - t0) / 1000 };
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)(); const an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      tick = setInterval(() => {
        an.getByteTimeDomainData(buf); let pk = 0; for (let i = 0; i < buf.length; i++) pk = Math.max(pk, Math.abs(buf[i] - 128));
        const lv = Math.min(1, pk / 90); levels.push(lv); if (api.onlevel) api.onlevel(lv, api.elapsed());
        if (api.elapsed() >= MAX && !done) { if (api.onmax) api.onmax(); }
      }, 80);
    } catch (e) {}
    const release = () => { done = true; clearInterval(tick); try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {} try { ac && ac.close(); } catch (e) {} };
    mr.start(250);
    api.cancel = () => { if (done) return; release(); try { mr.stop(); } catch (e) {} };
    api.stop = () => new Promise((res) => {
      if (done) return res(null);
      const dur = api.elapsed();
      mr.onstop = async () => {
        release();
        try {
          const blob = new Blob(chunks, { type: mr.mimeType || mime || "audio/webm" });
          const per = Math.max(1, Math.ceil(levels.length / BARS)), wave = [];
          for (let i = 0; i < levels.length; i += per) wave.push(Math.max(...levels.slice(i, i + per)));
          const mx = Math.max(0.05, ...wave), out = wave.map((x) => Math.max(8, Math.round((x / mx) * 100)));
          res({ mime: (blob.type || "audio/webm").split(";")[0], data: toB64(new Uint8Array(await blob.arrayBuffer())), dur: Math.round(dur * 10) / 10, wave: out });
        } catch (e) { res(null); }
      };
      try { mr.stop(); } catch (e) { release(); res(null); }
    });
    return api;
  }

  /* ---- reproducir ---- */
  const VP = { id: null, audio: null, ui: null, url: {} };
  const urlOf = (m) => VP.url[m.id] || (VP.url[m.id] = URL.createObjectURL(new Blob([fromB64(m.data)], { type: m.mime || "audio/webm" })));
  function paintUI(ui, frac, playing, cur) {
    ui.btn.classList.toggle("playing", playing); ui.btn.replaceChildren(ico(playing ? "pause" : "play"));
    const n = ui.bars.length, k = Math.floor(frac * n + 0.001); ui.bars.forEach((b, i) => b.classList.toggle("on", i < k));
    ui.time.textContent = fmt(playing || frac > 0 ? cur : ui.dur); ui.rate.hidden = !playing;
  }
  function stopAll() { if (VP.audio) { VP.audio.pause(); } if (VP.ui) paintUI(VP.ui, 0, false, 0); VP.id = null; VP.ui = null; }
  function bubble(m, cid) {
    const dur = m.dur || 1, wave = (m.wave && m.wave.length ? m.wave : Array.from({ length: 28 }, (_, i) => 30 + ((i * 37) % 50)));
    const bars = wave.map((v) => { const b = h("i"); b.style.height = Math.max(12, v) + "%"; return b; });
    const btn = h("button", { class: "vplay", "aria-label": "Reproducir" }), time = h("span", { class: "vtime" }), rate = h("button", { class: "vrate", hidden: true }, "1x");
    const wv = h("div", { class: "wv" }, bars), ui = { btn, bars, time, rate, dur };
    const root = h("div", { class: "voice" }, btn, h("div", { class: "vmid" }, wv, h("div", { class: "vrow" }, time, !m.mine && !m.played ? h("span", { class: "vnew", "aria-label": "Sin escuchar" }) : null, rate)));
    const markPlayed = () => { if (!m.mine && !m.played) { m.played = true; const d = root.querySelector(".vnew"); if (d) d.remove(); if (typeof persist !== "undefined") persist.msgs(cid); } };
    const start = (frac) => {
      if (VP.id !== m.id) { stopAll(); VP.audio = VP.audio || new Audio(); const a = VP.audio; a.src = urlOf(m); VP.id = m.id; VP.ui = ui; a.playbackRate = 1; rate.textContent = "1x"; }
      const a = VP.audio; VP.ui = ui;
      a.onended = () => { paintUI(ui, 0, false, 0); VP.id = null; VP.ui = null; };
      a.onloadedmetadata = () => { if (frac) a.currentTime = frac * dur; };
      if (frac && a.readyState >= 1) a.currentTime = frac * dur;
      a.play().catch(() => { toast("No se pudo reproducir el audio."); });
      markPlayed(); loop();
    };
    const loop = () => { cancelAnimationFrame(VP.raf); const step = () => { const a = VP.audio; if (VP.id !== m.id || !VP.ui) return; paintUI(VP.ui, Math.min(1, a.currentTime / dur), !a.paused, a.currentTime); if (!a.paused) VP.raf = requestAnimationFrame(step); }; step(); };
    btn.onclick = () => { if (VP.id === m.id && VP.audio && !VP.audio.paused) { VP.audio.pause(); paintUI(ui, VP.audio.currentTime / dur, false, VP.audio.currentTime); } else start(VP.id === m.id && VP.audio ? 0 : 0); };
    wv.onclick = (e) => { const r = wv.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); if (VP.id === m.id && VP.audio) { VP.audio.currentTime = f * dur; if (VP.audio.paused) VP.audio.play().catch(() => {}); loop(); } else start(f); };
    rate.onclick = () => { if (!VP.audio) return; const next = { "1x": 1.5, "1.5x": 2, "2x": 1 }[rate.textContent] || 1; VP.audio.playbackRate = next; rate.textContent = (next === 1 ? "1" : next) + "x"; };
    if (VP.id === m.id && VP.audio) { VP.ui = ui; loop(); } else paintUI(ui, 0, false, 0);
    return root;
  }
  return { record, bubble, fmt, MAX, stopAll };
})();
