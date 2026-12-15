/* GeekMcON window. Vanilla JS, no build step.
   Served by the desktop app (127.0.0.1, real UI key) it talks to the local API; opened anywhere else
   (GitHub Pages, a file) it runs on CekmeconWeb, the in-browser store in webstore.js.
   Look and feel (colours, type, motion) lives in themes.js. */
(() => {
  const KEY = (document.querySelector('meta[name="cekmecon-ui"]') || {}).content || "";
  const WEB = !KEY || KEY === "__UI_" + "KEY__" || !window.EventSource;
  const root = document.documentElement;
  root.classList.add(WEB ? "is-web" : "is-local");
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const S = { tree: [], folders: [], stats: {}, current: null, text: "", dirty: false, mode: localGet("mode") || "read", pending: [], shownPair: null };

  function localGet(k) { try { return localStorage.getItem("cek." + k); } catch { return null; } }
  function localSet(k, v) { try { localStorage.setItem("cek." + k, v); } catch { } }
  /* thin progress line while any request is in flight longer than 150 ms */
  let inflight = 0, busyT;
  const SPIN = ["[    ]", "[=   ]", "[==  ]", "[ == ]", "[  ==]", "[   =]"]; let spinI = 0, spinT = 0;
  function spinner(on) { /* ASCII spinner: its timer only runs while a slow request is in flight */
    clearInterval(spinT); spinT = 0; const el = $("#spin"); if (!el) return;
    if (on) spinT = setInterval(() => { el.textContent = SPIN[spinI++ % SPIN.length]; }, 90); else el.textContent = "";
  }
  const busy = d => {
    inflight = Math.max(0, inflight + d); clearTimeout(busyT);
    if (inflight) busyT = setTimeout(() => { $("#busy").classList.add("on"); spinner(true); }, 150);
    else { $("#busy").classList.remove("on"); spinner(false); }
  };
  async function api(path, body) {
    busy(1);
    try {
      if (WEB) return await CekmeconWeb.api(path, body);
      const r = await fetch(path, body === undefined ? { headers: { "X-Cekmecon-UI": KEY } }
        : { method: "POST", headers: { "X-Cekmecon-UI": KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      return j;
    } finally { busy(-1); }
  }

  /* ---------- quick-capture window (desktop app, global hotkey): only the capture box ---------- */
  const QS = new URLSearchParams(location.search);
  if (QS.get("view") === "quick" && !WEB) {
    root.classList.add("quick");
    const inp = $("#captureInput"), form = $("#captureForm"), HINT = "<b>Captura rápida</b> · Enter la guarda en la nota de hoy · Esc cierra";
    const hint = document.createElement("div");
    hint.className = "quick-hint pywebview-drag-region"; hint.innerHTML = HINT;
    form.before(hint);
    const close = () => { inp.value = ""; hint.innerHTML = HINT; if (window.pywebview) pywebview.api.quick_done(); };
    window.GeekMcON = { quickFocus(t) { if (t) inp.value = t; setTimeout(() => inp.focus(), 30); }, handleUrl() { } };
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const text = inp.value.trim(); if (!text) return inp.focus();
      try { await api("/api/capture", { text }); hint.innerHTML = "<b>[ok] Guardado</b> en la nota de hoy"; setTimeout(close, 500); }
      catch (err) { hint.textContent = "No se pudo guardar: " + err.message; }
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
    GeekMcON.quickFocus(QS.get("text") || "");
    return;
  }

  /* ---------- theme ---------- */
  GeekThemes.toast(t => toast(t));
  const MODE_NAMES = { auto: "automático", light: "claro", dark: "oscuro" };
  $("#themeBtn").onclick = () => GeekThemes.isOpen() ? GeekThemes.close() : GeekThemes.open();
  $("#themeBtn").addEventListener("contextmenu", e => { e.preventDefault(); toast("Modo " + MODE_NAMES[GeekThemes.cycleMode({ x: e.clientX, y: e.clientY })]); });
  $("#setTheme").onclick = () => { $("#settings").classList.add("hidden"); GeekThemes.open(); };

  /* ---------- layout: collapsible, resizable panels and zen mode ---------- */
  const L = Object.assign({ left: true, right: true, lw: 264, rw: 280 }, JSON.parse(localGet("layout") || "{}"));
  function applyLayout() {
    root.classList.toggle("no-left", !L.left); root.classList.toggle("no-right", !L.right);
    root.style.setProperty("--left-user", L.lw + "px"); root.style.setProperty("--right-user", L.rw + "px");
    $("#leftBtn").classList.toggle("on", L.left); $("#rightBtn").classList.toggle("on", L.right);
    localSet("layout", JSON.stringify(L));
  }
  applyLayout();
  const togglePanel = side => { L[side] = !L[side]; applyLayout(); };
  $("#leftBtn").onclick = () => togglePanel("left");
  $("#rightBtn").onclick = () => togglePanel("right");
  function zen(on = !root.classList.contains("zen")) {
    root.classList.toggle("zen", on); $("#zenBtn").classList.toggle("on", on);
    let x = $(".zen-exit");
    if (on && !x) { x = document.createElement("button"); x.className = "zen-exit ghost"; x.innerHTML = '<svg class="ic"><use href="#i-zen"/></svg><span>Salir del modo zen</span>'; x.onclick = () => zen(false); document.body.appendChild(x); }
    if (!on && x) x.remove();
    if (on) toast("Modo zen · Ctrl+. o Esc para salir");
  }
  $("#zenBtn").onclick = () => zen();
  document.querySelectorAll(".grip").forEach(g => {
    const side = g.dataset.grip, key = side === "left" ? "lw" : "rw";
    g.addEventListener("pointerdown", e => {
      e.preventDefault(); g.setPointerCapture(e.pointerId); $("#layout").classList.add("resizing");
      const x0 = e.clientX, w0 = L[key];
      const move = ev => { const d = ev.clientX - x0; L[key] = Math.round(Math.min(480, Math.max(190, w0 + (side === "left" ? d : -d)))); root.style.setProperty(side === "left" ? "--left-user" : "--right-user", L[key] + "px"); };
      const up = () => { g.removeEventListener("pointermove", move); $("#layout").classList.remove("resizing"); applyLayout(); };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up, { once: true });
    });
    g.addEventListener("dblclick", () => { L[key] = side === "left" ? 264 : 280; applyLayout(); });
  });
  /* ---------- the living ASCII background (Fondo: ASCII in the theme studio) ---------- */
  let amb = null, ambScene = null, cell = null;
  function cellSize() {
    const m = document.createElement("pre"); m.className = "ascii amb-probe"; m.textContent = "M".repeat(100) + "\nM";
    document.body.appendChild(m); const r = m.getBoundingClientRect(); m.remove();
    return { w: r.width / 100, h: r.height / 2 };
  }
  function syncAmbient(force) {
    const on = root.dataset.ambient === "ascii" && !root.classList.contains("quick");
    if (amb && (!on || force)) { amb.destroy(); amb = null; }
    if (on && !amb) {
      cell = cellSize(); ambScene = Ascii.ambient();
      amb = Ascii.mount($(".ambient"), { cols: Math.ceil(innerWidth / cell.w) + 1, rows: Math.ceil(innerHeight / cell.h) + 1, scene: ambScene, className: "amb" });
    }
  }
  syncAmbient(); GeekThemes.onChange(() => syncAmbient());
  let rsz; addEventListener("resize", () => { clearTimeout(rsz); rsz = setTimeout(() => syncAmbient(true), 250); });
  addEventListener("pointermove", e => { if (amb) ambScene.pointer(e.clientX / cell.w, e.clientY / cell.h); }, { passive: true });
  addEventListener("pointerdown", e => { if (amb) ambScene.ripple(e.clientX / cell.w, e.clientY / cell.h, performance.now() / 1000 - amb.t0); }, { passive: true });

  $("#sideBtn").onclick = () => { const o = $("#side").classList.toggle("open"); $("#sideBtn").setAttribute("aria-expanded", String(o)); };
  $("#homeBtn").onclick = () => goHome();

  /* in another app: decorative CSS loops (connection halo, aurora) pause; html.blurred in style.css */
  const blurState = () => root.classList.toggle("blurred", !Ascii.attentive());
  let blurT = 0; const blurSoon = () => { clearTimeout(blurT); blurT = setTimeout(blurState, 31000); };
  addEventListener("focus", blurState); addEventListener("blur", () => { blurState(); blurSoon(); });
  addEventListener("pointermove", () => { if (root.classList.contains("blurred")) blurState(); blurSoon(); }, { passive: true });
  blurState();
  function netStatus() {
    const on = navigator.onLine !== false;
    $("#netDot").className = "net " + (on ? "on" : "off");
    $("#netDot").title = WEB ? (on ? "En línea · versión web (tus notas viven en este navegador)" : "Sin conexión · sigue funcionando offline")
      : (on ? "App local · con internet" : "App local · sin internet (todo sigue funcionando)");
  }
  addEventListener("online", () => { netStatus(); say("Volvió la conexión a internet.", "celebrate"); });
  addEventListener("offline", () => { netStatus(); say(WEB ? "Sin internet: sigo funcionando, todo se guarda aquí." : "Sin internet: no pasa nada, todo vive en tu PC.", "think"); });

  function toast(t) { const el = $("#toast"); el.classList.add("hidden"); void el.offsetWidth; el.classList.remove("hidden"); Ascii.scramble(el, "> " + t, 380); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add("hidden"), 2400); }

  /* in-app dialog instead of prompt()/confirm(): keeps focus, theme and motion */
  function ask({ title, text = "", value, placeholder = "", ok = "Aceptar", danger = false }) {
    return new Promise(res => {
      const d = $("#dlg"), inp = $("#dlgInput"), input = value !== undefined;
      $("#dlgTitle").textContent = title; $("#dlgText").textContent = text; $("#dlgText").classList.toggle("hidden", !text);
      $("#dlgOk").textContent = ok; $("#dlgForm").classList.toggle("danger", danger);
      inp.classList.toggle("hidden", !input); inp.value = value || ""; inp.placeholder = placeholder;
      d.classList.remove("hidden"); setTimeout(() => (input ? inp : $("#dlgOk")).focus(), 30);
      const done = v => { d.classList.add("hidden"); $("#dlgForm").onsubmit = null; $("#dlgCancel").onclick = null; d.onkeydown = null; res(v); };
      $("#dlgForm").onsubmit = e => { e.preventDefault(); done(input ? inp.value.trim() || null : true); };
      $("#dlgCancel").onclick = () => done(null);
      d.onclick = e => { if (e.target === d) done(null); };
      d.onkeydown = e => { if (e.key === "Escape") { e.stopPropagation(); done(null); } };
    });
  }

  /* pointer spotlight on cards */
  document.addEventListener("pointermove", e => {
    const c = e.target.closest && e.target.closest(".spot"); if (!c) return;
    const r = c.getBoundingClientRect(); c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px");
  }, { passive: true });

  /* ---------- assistant ---------- */
  const bubble = $("#bubble"), bubbleText = $("#bubbleText");
  const buddy = Rollito.mount($("#buddyMount"), { size: 84 });
  let quietTimer;
  function say(text, mood, ms) {
    bubbleText.textContent = text;
    bubble.classList.remove("quiet");
    buddy.mood(mood || "idle", ms);
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => bubble.classList.add("quiet"), 7000);
  }
  $("#buddy").addEventListener("click", () => {
    const tips = ["Ctrl+K busca en todo tu cajón. Empieza con # para etiquetas.", "Escribe [[ y te sugiero notas para enlazar.", "«Organizar» manda el Inbox al cajón correcto.",
      "Claude guarda decisiones y lecciones aquí, así no relee todo.", "Tus notas son Markdown normal: también se abren en Obsidian.",
      "Alt+T abre el estudio de temas: 12 temas y todo personalizable.", "Ctrl+. activa el modo zen: solo tú y tu nota.", "Arrastra el borde de los paneles para cambiar su ancho."];
    say(tips[Math.floor(Math.random() * tips.length)], "wave");
  });

  /* ---------- state ---------- */
  async function load() {
    const st = await api("/api/state");
    Object.assign(S, { tree: st.tree, folders: st.folders, stats: st.stats, pending: st.pending });
    $("#clientCount").textContent = st.clients.length;
    $("#clientCount").classList.toggle("hidden", !st.clients.length);
    S.clients = st.clients;
    renderTree(); renderStats();
    if (!S.current) renderHome(); else renderTasks();
    $("#activity").innerHTML = "";
    st.events.forEach(addEvent);
    if (st.pending.length) showPair(st.pending[0]);
    return st;
  }
  function renderStats() {
    const s = S.stats;
    $("#stats").innerHTML = `${s.notes} notas · ${s.links} enlaces · ${s.projects.length} proyectos<br><span class="mono" title="${esc(s.vault)}">${WEB ? "web:" : "dir:"} ${esc(s.vault)}</span>`;
  }

  /* ---------- tree ---------- */
  function renderTree() {
    const q = fold($("#treeFilter").value.trim());
    if (q) {
      const hits = S.tree.filter(n => fold(n.title + " " + n.path + " " + (n.tags || "")).includes(q)).sort((a, b) => b.mtime - a.mtime).slice(0, 200);
      const mark = t => { const i = fold(t).indexOf(q); return i < 0 ? esc(t) : esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length)); };
      $("#tree").innerHTML = hits.map(n => `<button class="note ${S.current === n.path ? "on" : ""}" data-path="${esc(n.path)}" title="${esc(n.path)}">${mark(n.title)}</button>`).join("") || '<div class="tree-sep">Sin coincidencias</div>';
      return;
    }
    const tree = { dirs: {}, notes: [] };
    for (const f of S.folders) { let n = tree; for (const part of f.split("/")) n = n.dirs[part] ||= { dirs: {}, notes: [] }; }
    for (const note of S.tree) {
      const parts = note.path.split("/"); parts.pop();
      let n = tree; for (const p of parts) n = n.dirs[p] ||= { dirs: {}, notes: [] };
      n.notes.push(note);
    }
    const open = new Set(JSON.parse(localGet("open") || '["Inbox","Projects"]'));
    const icon = { Inbox: "in", Projects: "pr", Knowledge: "kn", Archive: "ar" };
    const count = n => n.notes.length + Object.values(n.dirs).reduce((a, d) => a + count(d), 0);
    const html = (n, prefix) => {
      let out = "";
      const order = ["Inbox", "Projects", "Knowledge", "Archive"];
      const names = Object.keys(n.dirs).sort((a, b) => ((order.indexOf(a) + 1) || 99) - ((order.indexOf(b) + 1) || 99) || a.localeCompare(b));
      for (const name of names) {
        const path = prefix ? prefix + "/" + name : name;
        out += `<details class="folder" data-path="${esc(path)}" ${open.has(path) ? "open" : ""}><summary><i class="glyph">${icon[name] || (prefix === "Projects" ? "~/" : "./")}</i>${esc(name)}<span class="count">${count(n.dirs[name])}</span></summary>${html(n.dirs[name], path)}</details>`;
      }
      if (!prefix && n.notes.length) out += '<div class="tree-sep">Raíz</div>';
      for (const note of n.notes.sort((a, b) => a.title.localeCompare(b.title)))
        out += `<button class="note ${note.kind === "map" ? "auto" : ""} ${S.current === note.path ? "on" : ""}" data-path="${esc(note.path)}" title="${esc(note.path)}">${esc(note.title)}</button>`;
      return out;
    };
    $("#tree").innerHTML = html(tree, "");
    $("#tree").querySelectorAll("details").forEach(d => d.addEventListener("toggle", () => {
      d.open ? open.add(d.dataset.path) : open.delete(d.dataset.path); localSet("open", JSON.stringify([...open]));
    }));
  }
  $("#tree").addEventListener("click", e => { const b = e.target.closest(".note"); if (b) { openNote(b.dataset.path); $("#side").classList.remove("open"); } });
  $("#treeFilter").addEventListener("input", renderTree);
  $("#treeFilter").addEventListener("keydown", e => {
    if (e.key === "Escape") { e.target.value = ""; renderTree(); e.target.blur(); }
    if (e.key === "Enter") { const b = $("#tree .note"); if (b) openNote(b.dataset.path); }
  });

  /* ---------- review: what you wrote a week / month / year ago, and a random note ---------- */
  function reviewHTML() {
    const now = Date.now() / 1000, D = 86400, out = [];
    for (const [label, days] of [["Hace una semana", 7], ["Hace un mes", 30], ["Hace un año", 365]]) {
      const t = now - days * D, n = S.tree.filter(x => Math.abs(x.mtime - t) < 3 * D).sort((a, b) => Math.abs(a.mtime - t) - Math.abs(b.mtime - t))[0];
      if (n) out.push(`<button data-path="${esc(n.path)}"><small>${label}</small>${esc(n.title)}</button>`);
    }
    return out.join("") || '<span class="muted">Cuando tengas notas de hace una semana, un mes o un año, aparecen aquí para repasarlas.</span>';
  }
  function randomNote() {
    const pool = S.tree.filter(n => !n.path.startsWith("Archive/")); if (!pool.length) return;
    const n = pool[Math.floor(Math.random() * pool.length)];
    openNote(n.path); say(`Al azar: «${n.title}». A veces lo olvidado es lo que más sirve.`, "think");
  }
  function tagCounts() {
    const m = new Map();
    for (const n of S.tree) for (const t of String(n.tags || "").split(/[\s,]+/).filter(Boolean)) m.set(t, (m.get(t) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  /* ---------- open tasks across the whole vault ---------- */
  async function renderTasks() {
    let list = [];
    try { list = (await api("/api/tasks")).tasks; } catch { return; }
    const row = t => `<label class="task-row ${t.done ? "done" : ""}"><input type="checkbox" ${t.done ? "checked" : ""} data-path="${esc(t.path)}" data-line="${t.line}" data-text="${esc(t.text)}"><span><a data-open="${esc(t.path)}">${esc(t.text)}</a><small>${esc(t.title)}${t.project ? " · " + esc(t.project) : ""}</small></span></label>`;
    const empty = '<span class="muted">Nada pendiente. Escribe <code>- [ ] algo</code> en cualquier nota y aparece aquí.</span>';
    $("#taskCount").textContent = list.length;
    $("#sideTasks").innerHTML = list.slice(0, 40).map(row).join("") || empty;
    const ht = $("#homeTasks"); if (ht) { ht.innerHTML = list.slice(0, 8).map(row).join("") || empty; $("#homeTaskCount").textContent = list.length; }
  }
  document.addEventListener("change", async e => {
    const c = e.target.closest(".task-row input"); if (!c) return;
    try { const r = await api("/api/task/toggle", { path: c.dataset.path, line: +c.dataset.line, text: c.dataset.text }); if (r.done) say("¡Tarea hecha! Una menos.", "celebrate"); }
    catch (err) { toast(err.message); }
    setTimeout(renderTasks, 250);
    if (S.current === c.dataset.path && !S.dirty) { const n = await api("/api/note?path=" + encodeURIComponent(S.current)).catch(() => null); if (n) { S.text = n.text; $("#src").value = n.text; renderPreview(); } }
  });
  document.addEventListener("click", e => { const a = e.target.closest(".task-row a[data-open]"); if (a) { e.preventDefault(); openNote(a.dataset.open); } });

  /* ---------- home ---------- */
  let homeNv = null, heroRb = null, heroBanner = null;
  function goHome() { S.current = null; renderHome(); renderTree(); $("#backlinks").innerHTML = $("#outlinks").innerHTML = $("#outline").innerHTML = '<span class="muted">—</span>'; }
  function countUp(el) {
    const n = +el.dataset.n; if (!n || root.dataset.motion !== "full") { el.textContent = n; return; }
    const t0 = performance.now(), D = 700;
    const step = t => { const k = Math.min(1, (t - t0) / D); el.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function renderHome() {
    $("#editor").classList.add("hidden"); $("#home").classList.remove("hidden");
    const s = S.stats, proj = s.projects;
    if (homeNv) { homeNv.destroy(); homeNv = null; }
    const recent = [...S.tree].sort((a, b) => b.mtime - a.mtime).slice(0, 6);
    const ago = t => { const d = (Date.now() / 1000 - t) / 60; return d < 1 ? "ahora" : d < 60 ? `hace ${d | 0} min` : d < 1440 ? `hace ${d / 60 | 0} h` : `hace ${d / 1440 | 0} d`; };
    const h = new Date().getHours(), greet = h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
    const tags = tagCounts().slice(0, 24);
    let i = 0;
    $("#home").innerHTML = `
      <div class="hero tick"><div class="hero-art" id="heroBuddy"></div><div class="hero-copy"><div class="greet mono" id="greet">${greet}</div><div class="banner" id="banner"></div>
      <p>${WEB ? "Sin instalar nada. Tus notas viven en este navegador y funcionan sin conexión. Exporta un .zip cuando quieras llevarlas a la app de escritorio u Obsidian."
        : "La memoria viva de Claude. Guarda lo que aprende de tus proyectos y le devuelve solo lo necesario: menos tokens, cero releer."}</p>
      <div class="hero-meta mono"><span>${s.notes} notas</span><span>${s.links} enlaces</span><span>${proj.length} proyectos</span>${WEB ? "<span>modo web</span>" : `<span>${S.clients ? S.clients.length : 0} conexiones</span>`}</div></div></div>
      <div class="cards stagger">
        <div class="card spot lift" style="--i:${i++}"><b data-n="${s.notes}">0</b><span>notas</span></div><div class="card spot lift" style="--i:${i++}"><b data-n="${proj.length}">0</b><span>cajones de proyecto</span></div>
        <div class="card spot lift" style="--i:${i++}"><b data-n="${s.links}">0</b><span>enlaces</span></div><div class="card spot lift local-only" style="--i:${i++}"><b data-n="${S.clients ? S.clients.length : 0}">0</b><span>conexiones de Claude</span></div></div>
      ${recent.length ? `<h3>Recientes</h3><div class="recent stagger">${recent.map((n, k) => `<button class="rec spot lift" style="--i:${k}" data-path="${esc(n.path)}"><b>${esc(n.title)}</b><small>${esc(n.path.split("/").slice(0, -1).join(" / ") || "raíz")} · ${ago(n.mtime)}</small></button>`).join("")}</div>` : ""}
      <div class="home-grid">
        <div class="panel-card spot"><h3>Pendientes <span class="pill" id="homeTaskCount">…</span></h3><div class="tasks" id="homeTasks"><span class="muted">Cargando…</span></div></div>
        <div class="panel-card spot"><h3>Repasar <button class="ghost" id="randomBtn" title="Nota al azar (Alt+R)"><svg class="ic"><use href="#i-dice"/></svg>Al azar</button></h3><div class="review">${reviewHTML()}</div></div>
      </div>
      ${tags.length ? `<h3>Etiquetas</h3><div class="tags stagger">${tags.map(([t, c], k) => `<button class="tagbtn" style="--i:${k}" data-tag="${esc(t)}">#${esc(t)}<em>${c}</em></button>`).join("")}</div>` : ""}
      <div class="neuro-card"><div class="neuro-mini" id="homeNeuro"></div>
        <div class="neuro-cta"><small>Neuronas</small><b>Tu memoria, viva</b><span class="muted">Cada nota es un racimo de partículas; cada enlace, una sinapsis que se enciende. Nueve formas: cerebro, neurona, red, galaxia, clústeres, matriz, rueda, calendario y corriente.</span>
        <button class="primary" id="homeNeuroBtn"><svg class="ic"><use href="#i-brain"/></svg>Abrir Neuronas</button></div></div>
      <h3>Proyectos</h3>
      <div class="projects stagger">${proj.map((p, k) => `<button class="proj spot lift" style="--i:${k}" data-path="Projects/${esc(p)}/README.md"><b><i class="glyph">~/</i>${esc(p)}</b><small>brief · mapa · decisiones · lecciones</small></button>`).join("") || '<p class="muted">Aún no hay proyectos. Se crean solos la primera vez que Claude trabaja en uno.</p>'}</div>
      ${WEB ? `<h3>Llévalo a tu PC</h3>
      <ol class="steps"><li><b>Exportar</b> baja todas tus notas en un .zip de Markdown.</li>
      <li>Instala la <a href="https://lukoffmon.github.io/HighPerformanceClaude/cekmecon/#instalar" target="_blank" rel="noopener">app de escritorio</a> (Windows, macOS o Linux) y descomprime el .zip en tu carpeta <code>Cekmecon</code>.</li>
      <li>La app de escritorio es la que se conecta con Claude Code. Esta versión web es para leer, escribir y explorar desde cualquier lado.</li></ol>
      <p class="muted small-print">Guardado: ${CekmeconWeb.persistent() ? "en este navegador (IndexedDB)" : "solo en memoria: este navegador bloquea el almacenamiento, exporta antes de cerrar"} · <button class="linkish" id="resetWeb">Restablecer el cajón de ejemplo</button></p>`
      : `<h3>Conectar con Claude</h3>
      <ol class="steps"><li>En una terminal: <code>cekmecon connect</code> (solo una vez).</li>
      <li>Abre Claude Code en tu proyecto, en esta computadora, y pídele cualquier cosa.</li>
      <li>Aparecerá un aviso aquí: pulsa <b>Permitir siempre</b>. Desde entonces Claude entra solo.</li></ol>
      <p class="muted small-print">¿Lejos de tu PC? Abre la <a href="https://lukoffmon.github.io/HighPerformanceClaude/cekmecon/app/" target="_blank" rel="noopener">versión web</a> (necesita internet la primera vez; luego funciona offline).</p>`}`;
    if (heroRb) heroRb.destroy();
    heroRb = Rollito.mount($("#heroBuddy"), { size: 230, sleepAfter: 0 }); heroRb.mood("wave", 2600);
    if (heroBanner) heroBanner.destroy();
    heroBanner = Ascii.mount($("#banner"), { cols: 72, rows: 11, scene: Ascii.text("GEEKMCON", { align: "left" }), className: "banner-pre" });
    Ascii.scramble($("#greet"), greet + " · " + new Date().toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" }));
    $("#home").querySelectorAll(".card b[data-n]").forEach(countUp);
    $("#home").querySelectorAll(".proj, .rec, .review [data-path]").forEach(b => b.onclick = () => openNote(b.dataset.path));
    $("#home").querySelectorAll("[data-tag]").forEach(b => b.onclick = () => openPalette("#" + b.dataset.tag));
    $("#randomBtn").onclick = randomNote;
    renderTasks();
    $("#homeNeuroBtn").onclick = () => openNeuronas();
    const rs = $("#resetWeb");
    if (rs) rs.onclick = async () => { if (await ask({ title: "¿Restablecer el cajón de ejemplo?", text: "Se borran las notas de este navegador. Exporta antes si quieres guardarlas.", ok: "Restablecer", danger: true })) { await CekmeconWeb.reset(); S.current = null; await load(); } };
    api("/api/graph").then(g => { if (!$("#homeNeuro")) return; homeNv = Neuronas.mount($("#homeNeuro"), { data: g, compact: true, form: "cerebro", onOpen: openNote }); }).catch(() => { });
  }

  /* ---------- editor ---------- */
  async function openNote(path) {
    if (S.dirty) await save();
    try {
      const n = await api("/api/note?path=" + encodeURIComponent(path));
      await new Promise(res => Ascii.wipe($("#centerMain"), res, 380));
      S.current = path; S.text = n.text; S.dirty = false;
      const open = new Set(JSON.parse(localGet("open") || '["Inbox","Projects"]'));
      path.split("/").slice(0, -1).forEach((_, i, a) => open.add(a.slice(0, i + 1).join("/")));
      localSet("open", JSON.stringify([...open]));
      if (homeNv) { homeNv.destroy(); homeNv = null; }
      $("#home").classList.add("hidden"); $("#editor").classList.remove("hidden");
      $("#src").value = n.text;
      const parts = path.split("/");
      $("#crumbs").innerHTML = parts.slice(0, -1).map((p, i) => `<button data-folder="${esc(parts.slice(0, i + 1).join("/"))}">${esc(p)}</button>`).join(" / ") + (parts.length > 1 ? " / " : "") + `<b>${esc(parts.at(-1).replace(/\.md$/, ""))}</b>`;
      setSave("");
      setMode(S.mode); renderPreview();
      const pv = $("#preview"); pv.classList.remove("enter"); void pv.offsetWidth; pv.classList.add("enter"); pv.scrollTop = 0;
      const h1 = pv.querySelector("h1"); if (h1) Ascii.scramble(h1, h1.textContent, 520);
      $("#backlinks").innerHTML = n.backlinks.length ? n.backlinks.map(b => `<a data-path="${esc(b)}">← ${esc(b.split("/").pop().replace(/\.md$/, ""))}</a>`).join("") : '<span class="muted">Nadie enlaza aquí todavía.</span>';
      renderTree();
      $("#tree .note.on")?.scrollIntoView({ block: "nearest" });
    } catch (e) { toast("No se pudo abrir: " + e.message); }
  }
  $("#crumbs").addEventListener("click", e => {
    const b = e.target.closest("[data-folder]"); if (!b) return;
    if (!L.left) togglePanel("left");
    $("#treeFilter").value = ""; renderTree();
    const d = [...document.querySelectorAll("#tree details")].find(x => x.dataset.path === b.dataset.folder);
    if (d) { d.open = true; d.scrollIntoView({ block: "center", behavior: "smooth" }); d.querySelector("summary").animate([{ background: "var(--soft)" }, { background: "transparent" }], 900); }
  });
  function setMode(m) {
    S.mode = m; localSet("mode", m);
    $("#edBody").className = "ed-body mode-" + m;
    document.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    if (m !== "read") $("#src").focus();
  }
  document.querySelectorAll(".seg button").forEach(b => b.onclick = () => setMode(b.dataset.mode));
  function setSave(s) { const el = $("#saveState"); el.className = "save-state " + s; el.title = { dirty: "Sin guardar…", ok: "Guardado", err: "Error al guardar" }[s] || ""; }
  let saveTimer;
  function edited() { S.text = $("#src").value; S.dirty = true; setSave("dirty"); renderPreview(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 900); }
  $("#src").addEventListener("input", () => { edited(); autocomplete(); });
  async function save() {
    if (!S.dirty || !S.current) return;
    S.dirty = false;
    try { await api("/api/note", { path: S.current, content: S.text }); setSave("ok"); }
    catch (e) { S.dirty = true; setSave("err"); toast(e.message); }
  }
  $("#archiveBtn").onclick = async () => {
    if (!S.current || !await ask({ title: "¿Archivar esta nota?", text: "Se mueve a Archive/. Nunca se borra.", ok: "Archivar" })) return;
    await api("/api/note/archive", { path: S.current }); toast("Archivada"); S.current = null; await load();
  };

  /* editing helpers: keep the native undo stack by inserting through execCommand */
  const ta = $("#src");
  function insert(text, s = ta.selectionStart, e = ta.selectionEnd, selFrom, selTo) {
    ta.focus(); ta.setSelectionRange(s, e);
    if (!document.execCommand("insertText", false, text)) { ta.setRangeText(text, s, e, "end"); edited(); }
    if (selFrom !== undefined) ta.setSelectionRange(selFrom, selTo);
  }
  function wrap(mark) {
    const s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e);
    if (sel.startsWith(mark) && sel.endsWith(mark) && sel.length >= mark.length * 2) insert(sel.slice(mark.length, -mark.length), s, e, s, e - mark.length * 2);
    else insert(mark + sel + mark, s, e, s + mark.length, e + mark.length);
  }
  ta.addEventListener("keydown", e => {
    if (acOpen() && acKey(e)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); return wrap("**"); }
    if (mod && e.key.toLowerCase() === "i") { e.preventDefault(); return wrap("*"); }
    if (e.key === "Tab") {
      e.preventDefault();
      const ls = ta.value.lastIndexOf("\n", ta.selectionStart - 1) + 1;
      if (e.shiftKey) { const m = ta.value.slice(ls).match(/^ {1,2}/); if (m) { const p = ta.selectionStart; insert("", ls, ls + m[0].length, Math.max(ls, p - m[0].length), Math.max(ls, p - m[0].length)); } }
      else if (ta.selectionStart !== ta.selectionEnd || /^\s*([-*]|\d+\.) /.test(ta.value.slice(ls))) { const p = ta.selectionStart; insert("  ", ls, ls, p + 2, ta.selectionEnd + 2); }
      else insert("  ");
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !mod) {
      const p = ta.selectionStart, ls = ta.value.lastIndexOf("\n", p - 1) + 1, line = ta.value.slice(ls, p);
      const m = line.match(/^(\s*)([-*] \[[ xX]\] |[-*] |(\d+)\. )(.*)$/);
      if (!m) return;
      e.preventDefault();
      if (!m[4].trim()) return insert("", ls, p);
      const marker = m[3] ? (+m[3] + 1) + ". " : m[2].includes("[") ? m[2][0] + " [ ] " : m[2];
      insert("\n" + m[1] + marker);
    }
  });

  /* [[ autocomplete with fuzzy matching, positioned at the caret */
  let acList = [], acSel = 0, acStart = -1;
  const acOpen = () => !$("#ac").classList.contains("hidden");
  const acClose = () => { $("#ac").classList.add("hidden"); acStart = -1; };
  function caretXY() {
    const m = document.createElement("div"), cs = getComputedStyle(ta);
    for (const p of ["font", "lineHeight", "padding", "border", "letterSpacing", "tabSize", "whiteSpace", "wordWrap", "boxSizing", "width"]) m.style[p] = cs[p];
    Object.assign(m.style, { position: "fixed", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word", top: 0, left: 0 });
    m.textContent = ta.value.slice(0, ta.selectionStart);
    const s = document.createElement("span"); s.textContent = "​"; m.appendChild(s);
    document.body.appendChild(m);
    const r = ta.getBoundingClientRect(), x = r.left + s.offsetLeft - ta.scrollLeft, y = r.top + s.offsetTop - ta.scrollTop + parseFloat(cs.lineHeight || 20);
    m.remove(); return { x, y };
  }
  function score(t, q) {
    t = fold(t); if (!q) return 1; const i = t.indexOf(q); if (i >= 0) return 100 - i;
    let k = 0; for (const c of t) if (c === q[k]) k++; return k === q.length ? 10 : 0;
  }
  function autocomplete() {
    const p = ta.selectionStart, before = ta.value.slice(Math.max(0, p - 80), p), m = before.match(/\[\[([^\]\n|#]{0,60})$/);
    if (!m) return acClose();
    acStart = p - m[1].length;
    const q = fold(m[1].trim());
    acList = S.tree.map(n => [n, score(n.title, q)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || b[0].mtime - a[0].mtime).slice(0, 8).map(x => x[0]);
    if (q && !acList.some(n => fold(n.title) === q)) acList.push({ title: m[1].trim(), path: "", create: true });
    if (!acList.length) return acClose();
    acSel = 0; renderAc();
    const { x, y } = caretXY(), el = $("#ac");
    el.style.left = Math.min(x, innerWidth - 312) + "px"; el.style.top = Math.min(y + 4, innerHeight - 270) + "px";
    el.classList.remove("hidden");
  }
  function renderAc() {
    $("#ac").innerHTML = acList.map((n, i) => `<button type="button" data-i="${i}" class="${i === acSel ? "on" : ""}" role="option"><b>${n.create ? "+ " : ""}${esc(n.title)}</b><small>${n.create ? "Enlace a una nota nueva" : esc(n.path)}</small></button>`).join("");
  }
  function acPick(n) {
    const p = ta.selectionStart, after = ta.value.slice(p, p + 2) === "]]" ? 2 : 0;
    insert(n.title + "]]", acStart, p + after); acClose();
  }
  function acKey(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); acSel = (acSel + (e.key === "ArrowDown" ? 1 : -1) + acList.length) % acList.length; renderAc(); return true; }
    if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); acPick(acList[acSel]); return true; }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); acClose(); return true; }
    return false;
  }
  $("#ac").addEventListener("mousedown", e => { const b = e.target.closest("[data-i]"); if (b) { e.preventDefault(); acPick(acList[+b.dataset.i]); } });
  ta.addEventListener("blur", () => setTimeout(acClose, 120));
  ta.addEventListener("click", acClose);

  /* ---------- markdown ---------- */
  const titles = () => new Map(S.tree.flatMap(n => [[n.title.toLowerCase(), n.path], [n.path.split("/").pop().replace(/\.md$/, "").toLowerCase(), n.path]]));
  function inline(s, map) {
    const codes = [];
    s = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
    s = s.replace(/!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, t, alias) => {
      const p = map.get(t.trim().toLowerCase());
      return `<a class="wiki embed ${p ? "" : "missing"}" data-path="${esc(p || "")}" data-title="${esc(t.trim())}">» ${esc(alias || t)}</a>`;
    })
      .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, t, alias) => {
        const p = map.get(t.trim().toLowerCase());
        return `<a class="wiki ${p ? "" : "missing"}" data-path="${esc(p || "")}" data-title="${esc(t.trim())}">${esc(alias || t)}</a>`;
      })
      .replace(/!\[([^\]]*)\]\(((?:https?:|data:image\/)[^)\s]+)\)/g, '<img alt="$1" src="$2" loading="lazy">')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>").replace(/==([^=]+)==/g, "<mark>$1</mark>")
      .replace(/(^|\s)#([A-Za-zÀ-ɏ][\wÀ-ɏ/-]{1,40})/g, '$1<span class="tag" data-tag="$2">#$2</span>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
  }
  const CALLOUT = { note: "note", info: "info", tip: "tip", success: "ok", question: "?", warning: "warn", caution: "warn", danger: "danger", bug: "bug", example: "ex", quote: "quote", abstract: "tl;dr", todo: "todo" };
  function md(text) {
    const map = titles();
    let out = "", list = null, code = null, lang = "", para = [];
    const flush = () => { if (para.length) { out += `<p>${inline(para.join(" "), map)}</p>`; para = []; } };
    const close = () => { if (list) { out += `</${list}>`; list = null; } };
    let lines = text.split("\n"), base = 0;
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (fm) {
      out += `<div class="front">${fm[1].split(/\r?\n/).filter(l => l.trim()).map(l => { const i = l.indexOf(":"); return i > 0 ? `<span>${esc(l.slice(0, i))}: <b>${esc(l.slice(i + 1).trim())}</b></span>` : `<span>${esc(l)}</span>`; }).join("")}</div>`;
      base = fm[0].split("\n").length - 1; lines = text.slice(fm[0].length).split("\n");
    }
    const heads = [];
    const cells = l => l.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/\r$/, "");
      if (code !== null) { if (line.startsWith("```")) { out += `<pre>${lang ? `<span class="lang">${esc(lang)}</span>` : ""}<button class="ghost icon copy" title="Copiar" aria-label="Copiar código"><svg class="ic"><use href="#i-copy"/></svg></button><code>${esc(code.replace(/\n$/, ""))}</code></pre>`; code = null; } else code += line + "\n"; continue; }
      if (line.startsWith("```")) { flush(); close(); code = ""; lang = line.slice(3).trim().split(/\s/)[0]; continue; }
      let m;
      if ((m = line.match(/^(#{1,6}) (.+)/))) { flush(); close(); const id = "h" + heads.length, lv = m[1].length; heads.push([lv, m[2].replace(/[*_`=~]/g, ""), id]); out += `<h${lv} id="${id}">${inline(m[2], map)}</h${lv}>`; continue; }
      if (/^\s*(\*\s*){3,}$|^\s*(-\s*){3,}$|^\s*(_\s*){3,}$/.test(line)) { flush(); close(); out += "<hr>"; continue; }
      if (line.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        flush(); close();
        const al = cells(lines[i + 1]).map(c => c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : "");
        let t = `<table><thead><tr>${cells(line).map((c, k) => `<th style="text-align:${al[k] || "left"}">${inline(c, map)}</th>`).join("")}</tr></thead><tbody>`;
        i += 2;
        for (; i < lines.length && lines[i].includes("|") && lines[i].trim(); i++) t += `<tr>${cells(lines[i]).map((c, k) => `<td style="text-align:${al[k] || "left"}">${inline(c, map)}</td>`).join("")}</tr>`;
        i--; out += t + "</tbody></table>"; continue;
      }
      if ((m = line.match(/^(\s*)[-*+] \[( |x|X)\] (.*)/))) { flush(); if (list !== "ul") { close(); out += "<ul>"; list = "ul"; } const done = m[2] !== " "; out += `<li class="task ${done ? "done" : ""}" style="margin-left:${m[1].length * .6}em"><input type="checkbox" data-line="${base + i}" ${done ? "checked" : ""} aria-label="Hecha"><span>${inline(m[3], map)}</span></li>`; continue; }
      if ((m = line.match(/^(\s*)[-*+] (.*)/))) { flush(); if (list !== "ul") { close(); out += "<ul>"; list = "ul"; } out += `<li style="margin-left:${m[1].length * .6}em">${inline(m[2], map)}</li>`; continue; }
      if ((m = line.match(/^(\s*)\d+[.)] (.*)/))) { flush(); if (list !== "ol") { close(); out += "<ol>"; list = "ol"; } out += `<li style="margin-left:${m[1].length * .6}em">${inline(m[2], map)}</li>`; continue; }
      if (/^>/.test(line)) {
        flush(); close();
        const q = []; for (; i < lines.length && /^>/.test(lines[i]); i++) q.push(lines[i].replace(/^> ?/, "").replace(/\r$/, "")); i--;
        const c = q[0].match(/^\[!(\w+)\][+-]?\s*(.*)$/);
        if (c) { const k = c[1].toLowerCase(); out += `<div class="callout ${esc(k)}"><b><i class="glyph">[${CALLOUT[k] || k}]</i> ${inline(c[2] || k[0].toUpperCase() + k.slice(1), map)}</b>${q.slice(1).filter(Boolean).map(l => `<div>${inline(l, map)}</div>`).join("")}</div>`; }
        else out += `<blockquote>${q.map(l => inline(l, map)).join("<br>")}</blockquote>`;
        continue;
      }
      if (!line.trim()) { flush(); close(); continue; }
      para.push(line);
    }
    flush(); close();
    if (code !== null) out += `<pre><code>${esc(code)}</code></pre>`;
    return { html: out, heads };
  }
  function renderPreview() {
    const r = md(S.text);
    $("#preview").innerHTML = r.html;
    $("#outline").innerHTML = r.heads.length ? r.heads.map(([l, t, id]) => `<a class="h${l}" data-anchor="${id}">${esc(t)}</a>`).join("") : '<span class="muted">—</span>';
    const body = S.text.replace(/^---[\s\S]*?\n---\n?/, ""), words = (body.match(/[\p{L}\p{N}]+/gu) || []).length;
    $("#wordCount").textContent = `${words.toLocaleString()} palabras · ${Math.max(1, Math.round(words / 220))} min`;
    const map = titles(), seen = new Set(), outs = [];
    for (const m of body.matchAll(/\[\[([^\]|#]+)/g)) { const t = m[1].trim(), p = map.get(t.toLowerCase()); if (!seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); outs.push([t, p]); } }
    $("#outlinks").innerHTML = outs.length ? outs.map(([t, p]) => p ? `<a data-path="${esc(p)}">→ ${esc(t)}</a>` : `<a class="muted" data-title="${esc(t)}" title="Aún no existe">→ ${esc(t)}</a>`).join("") : '<span class="muted">Sin enlaces salientes.</span>';
    trackHeading();
  }
  /* highlight the heading you are reading in the outline */
  function trackHeading() {
    const pv = $("#preview"), hs = [...pv.querySelectorAll("h1,h2,h3,h4,h5,h6")]; if (!hs.length) return;
    const top = pv.getBoundingClientRect().top + 70; let cur = hs[0];
    for (const h of hs) { if (h.getBoundingClientRect().top <= top) cur = h; else break; }
    $("#outline").querySelectorAll("a").forEach(a => a.classList.toggle("cur", a.dataset.anchor === cur.id));
  }
  $("#preview").addEventListener("scroll", trackHeading, { passive: true });
  /* interactive task checkboxes in the preview: edit the line, save */
  $("#preview").addEventListener("change", e => {
    const c = e.target.closest("li.task input[data-line]"); if (!c) return;
    const lines = S.text.split("\n"), i = +c.dataset.line;
    if (!lines[i]) return;
    lines[i] = lines[i].replace(/\[( |x|X)\]/, c.checked ? "[x]" : "[ ]");
    S.text = lines.join("\n"); $("#src").value = S.text; S.dirty = true; setSave("dirty");
    c.closest("li").classList.toggle("done", c.checked);
    clearTimeout(saveTimer); saveTimer = setTimeout(() => { save(); renderTasks(); }, 300);
    if (c.checked) say("¡Tarea hecha! Una menos.", "celebrate");
  });
  $("#preview").addEventListener("click", e => {
    const b = e.target.closest("pre .copy"); if (b) { navigator.clipboard?.writeText(b.parentElement.querySelector("code").innerText).then(() => toast("Código copiado")); return; }
    const t = e.target.closest(".tag[data-tag]"); if (t) openPalette("#" + t.dataset.tag);
  });
  document.addEventListener("click", async e => {
    const a = e.target.closest("a.wiki, .list a[data-path], .list a[data-title]");
    if (a) {
      e.preventDefault();
      if (a.dataset.path) return openNote(a.dataset.path);
      if (a.dataset.title && await ask({ title: `¿Crear «${a.dataset.title}»?`, text: "La nota todavía no existe. Se crea en la misma carpeta.", ok: "Crear nota" })) {
        const folder = S.current ? S.current.split("/").slice(0, -1).join("/") || "Inbox" : "Inbox";
        const r = await api("/api/note/new", { title: a.dataset.title, folder }); await load(); openNote(r.path);
      }
    }
    const o = e.target.closest("[data-anchor]");
    if (o) document.getElementById(o.dataset.anchor)?.scrollIntoView({ behavior: root.dataset.motion === "off" ? "auto" : "smooth" });
    if (e.target.closest("[data-close]")) e.target.closest(".overlay").classList.add("hidden");
  });

  /* ---------- actions ---------- */
  $("#newBtn").onclick = async () => {
    const title = await ask({ title: "Nota nueva", value: "", placeholder: "Título de la nota", ok: "Crear" }); if (!title) return;
    const r = await api("/api/note/new", { title, folder: "Inbox" }); await load(); await openNote(r.path); setMode("edit");
  };
  $("#dailyBtn").onclick = async () => {
    try { const r = await api("/api/daily", {}); await load(); await openNote(r.path); setMode("split"); say("Tu nota de hoy está lista. Escribe lo que quieras recordar.", "write"); }
    catch (e) { toast(e.message); }
  };
  $("#importBtn").onclick = () => $("#importInput").click();
  $("#importInput").onchange = async e => {
    const n = await CekmeconWeb.importFiles(e.target.files); e.target.value = "";
    await load(); toast(`Importé ${n} nota${n === 1 ? "" : "s"}`);
  };
  $("#exportBtn").onclick = () => { const n = CekmeconWeb.exportZip(); toast(`Exportando ${n} notas…`); };
  /* quick capture into today's note */
  $("#captureForm").addEventListener("submit", async e => {
    e.preventDefault();
    const text = $("#captureInput").value.trim(); if (!text) return $("#captureInput").focus();
    try {
      const r = await api("/api/capture", { text }); $("#captureInput").value = "";
      const f = $("#captureForm"); f.classList.remove("saved"); void f.offsetWidth; f.classList.add("saved");
      say("Guardado en la nota de hoy.", "write");
      if (S.current === r.path) { const n = await api("/api/note?path=" + encodeURIComponent(r.path)); S.text = n.text; $("#src").value = n.text; renderPreview(); }
      load();
    } catch (err) { toast(err.message); }
  });
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  if (SR) {
    $("#micBtn").classList.remove("hidden");
    $("#micBtn").onclick = () => {
      if (rec) { rec.stop(); return; }
      if (navigator.onLine === false) return toast("Dictar necesita internet en la mayoría de navegadores");
      rec = new SR(); rec.lang = root.lang === "es" ? "es-ES" : navigator.language; rec.interimResults = true; rec.continuous = false;
      const base = $("#captureInput").value ? $("#captureInput").value.trim() + " " : "";
      rec.onresult = ev => { $("#captureInput").value = base + [...ev.results].map(r => r[0].transcript).join(""); };
      rec.onend = () => { rec = null; $("#micBtn").setAttribute("aria-pressed", "false"); $("#captureInput").focus(); say("Listo. Revisa el texto y pulsa Enter para guardarlo.", "idle"); };
      rec.onerror = ev => toast("Dictado: " + (ev.error === "not-allowed" ? "permite el micrófono" : ev.error));
      $("#micBtn").setAttribute("aria-pressed", "true"); say("Te escucho… habla y luego pulsa Enter.", "read", 0);
      try { rec.start(); } catch { rec = null; }
    };
  }
  /* read the open note aloud */
  if (!("speechSynthesis" in window)) $("#speakBtn").classList.add("hidden");
  $("#speakBtn").onclick = () => {
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); $("#speakBtn").setAttribute("aria-pressed", "false"); return; }
    const u = new SpeechSynthesisUtterance($("#preview").innerText.slice(0, 20000)); u.lang = "es-ES"; u.rate = 1.02;
    u.onend = u.onerror = () => $("#speakBtn").setAttribute("aria-pressed", "false");
    $("#speakBtn").setAttribute("aria-pressed", "true"); speechSynthesis.speak(u); say("Leyendo en voz alta. Pulsa el altavoz otra vez para parar.", "read");
  };

  $("#organizeBtn").onclick = async () => {
    say("Ordenando cajones…", "work", 0);
    try { const r = await api("/api/organize", {}); await load(); say(`Listo: ${r.moved.length} movidas, ${r.linked} enlazadas, ${r.deduped} duplicados fuera.`, "celebrate"); }
    catch (e) { say("Uy: " + e.message, "alert"); }
  };
  $("#reloadBtn").onclick = async () => { $("#reloadBtn").animate([{ transform: "rotate(0)" }, { transform: "rotate(360deg)" }], 500); await load(); };
  $("#clientsBtn").onclick = () => {
    $("#clientList").innerHTML = (S.clients || []).map(c => `<div class="client"><div><b>${esc(c.name)}</b><br><small class="muted">${esc(c.host)} · desde ${esc(c.created)}${c.last_seen ? " · visto " + esc(c.last_seen) : ""}</small></div><button data-revoke="${esc(c.id)}">Revocar</button></div>`).join("") || '<p class="muted">Ninguna conexión todavía.</p>';
    $("#clients").classList.remove("hidden");
  };
  $("#clientList").addEventListener("click", async e => {
    const b = e.target.closest("[data-revoke]"); if (!b) return;
    await api("/api/clients/revoke", { id: b.dataset.revoke }); await load(); $("#clientsBtn").onclick();
  });

  /* ---------- palette: search, #tags, or ">" for commands ---------- */
  let hits = [], sel = 0, searchTimer;
  const closePal = () => $("#palette").classList.add("hidden");
  function commands() {
    const c = [
      ["Nota nueva", "Ctrl+N", () => $("#newBtn").onclick()], ["Nota de hoy", "Alt+D", () => $("#dailyBtn").onclick()],
      ["Captura rápida", "Alt+C", () => $("#captureInput").focus()], ["Nota al azar", "Alt+R", randomNote],
      ["Ir al inicio", "", goHome],
      ["Neuronas", "Alt+G", () => openNeuronas()], ...Neuronas.FORMS.map(([k, l]) => [`Neuronas: ${l}`, "", () => openNeuronas(k)]),
      ["Organizar el Inbox", "", () => $("#organizeBtn").onclick()],
      ["Estudio de temas", "Alt+T", () => GeekThemes.open()], ["Tema sorpresa", "", () => { GeekThemes.set(GeekThemes.surprise(), { reveal: {} }); toast("¿Qué tal este?"); }],
      ["Modo claro", "", () => GeekThemes.set({ mode: "light" }, { reveal: {} })], ["Modo oscuro", "", () => GeekThemes.set({ mode: "dark" }, { reveal: {} })], ["Modo automático", "", () => GeekThemes.set({ mode: "auto" }, { reveal: {} })],
      ...GeekThemes.PRESETS.map(p => [`Tema: ${p.name}`, "", () => GeekThemes.set({ preset: p.id, accent: "" }, { reveal: {} })]),
      ["Modo zen", "Ctrl+.", () => zen()], ["Mostrar/ocultar cajones", "Ctrl+\\", () => togglePanel("left")], ["Mostrar/ocultar contexto", "Ctrl+Shift+\\", () => togglePanel("right")],
      ["Leer la nota en voz alta", "", () => $("#speakBtn").onclick()],
      ["Atajos de teclado", "?", () => $("#help").classList.remove("hidden")],
    ];
    if (WEB) c.push(["Exportar todo (.zip)", "", () => $("#exportBtn").onclick()], ["Importar carpeta de notas", "", () => $("#importBtn").onclick()]);
    else c.push(["Conexiones con Claude", "", () => $("#clientsBtn").onclick()]);
    return c.map(([title, key, run]) => ({ title, snippet: key ? "atajo " + key : "comando", run, cmd: true }));
  }
  function openPalette(prefix) {
    $("#palette").classList.remove("hidden"); $("#palInput").value = prefix || ""; $("#palInput").focus();
    if (prefix) return $("#palInput").dispatchEvent(new Event("input"));
    renderHits([...S.tree].sort((a, b) => b.mtime - a.mtime).slice(0, 8).map(n => ({ ...n, snippet: n.path })), "Recientes");
  }
  function showCommands(q) { const f = fold(q); renderHits(commands().filter(c => fold(c.title).includes(f)), "Comandos"); }
  function renderHits(list, head) {
    hits = list; sel = 0;
    $("#palResults").innerHTML = (head ? `<div class="hit head">${esc(head)}</div>` : "") + (list.map((h, i) => `<button class="hit ${h.cmd ? "cmd" : ""} ${i ? "" : "on"}" data-i="${i}"><b>${esc(h.title)}</b><small>${esc(h.snippet || "").replace(/«/g, "<em>").replace(/»/g, "</em>")}</small></button>`).join("") || '<div class="hit muted">Sin resultados</div>');
  }
  function pick(h) { closePal(); if (h.cmd) h.run(); else openNote(h.path); }
  $("#searchBtn").onclick = () => openPalette();
  $("#palInput").addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = $("#palInput").value.trim();
    if (q.startsWith(">")) return showCommands(q.slice(1).trim());
    if (q.startsWith("#")) {
      const t = fold(q.slice(1));
      return renderHits(S.tree.filter(n => String(n.tags || "").split(/[\s,]+/).some(x => fold(x).startsWith(t))).sort((a, b) => b.mtime - a.mtime).slice(0, 40)
        .map(n => ({ ...n, snippet: n.path + " · " + n.tags })), "Notas con " + q);
    }
    if (!q) return openPalette();
    searchTimer = setTimeout(async () => { renderHits((await api("/api/search?q=" + encodeURIComponent(q))).results, "Resultados"); }, 120);
  });
  $("#palInput").addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(hits.length, 1);
      document.querySelectorAll(".hit[data-i]").forEach((h, i) => { h.classList.toggle("on", i === sel); if (i === sel) h.scrollIntoView({ block: "nearest" }); });
    }
    if (e.key === "Enter" && hits[sel]) pick(hits[sel]);
  });
  $("#palResults").addEventListener("click", e => { const b = e.target.closest(".hit[data-i]"); if (b) pick(hits[+b.dataset.i]); });
  $("#palette").addEventListener("click", e => { if (e.target.id === "palette") closePal(); });
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  document.addEventListener("keydown", e => {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === "k") { e.preventDefault(); openPalette(); }
    if (mod && e.shiftKey && k === "p") { e.preventDefault(); openPalette(">"); }
    if (mod && k === "s") { e.preventDefault(); save(); }
    if (mod && k === "n") { e.preventDefault(); $("#newBtn").onclick(); }
    if (mod && k === "e" && S.current) { e.preventDefault(); setMode(S.mode === "read" ? "edit" : "read"); }
    if (mod && (e.code === "Backslash" || e.key === "\\" || e.key === "|")) { e.preventDefault(); togglePanel(e.shiftKey ? "right" : "left"); }
    if (mod && e.key === ".") { e.preventDefault(); zen(); }
    if (e.altKey && e.code === "KeyD") { e.preventDefault(); $("#dailyBtn").onclick(); }
    if (e.altKey && e.code === "KeyG") { e.preventDefault(); openNeuronas(); }
    if (e.altKey && e.code === "KeyC") { e.preventDefault(); $("#captureInput").focus(); }
    if (e.altKey && e.code === "KeyR") { e.preventDefault(); randomNote(); }
    if (e.altKey && e.code === "KeyT") { e.preventDefault(); GeekThemes.isOpen() ? GeekThemes.close() : GeekThemes.open(); }
    if (e.key === "?" && !typing(e) && !mod) { e.preventDefault(); $("#help").classList.remove("hidden"); }
    if (e.key === "Escape") {
      const open = [...document.querySelectorAll(".overlay:not(#pair):not(.hidden)")];
      if (open.length) open.forEach(o => o.classList.add("hidden"));
      else if (GeekThemes.isOpen()) GeekThemes.close();
      else if (root.classList.contains("zen")) zen(false);
    }
  });

  /* ---------- neuronas ---------- */
  let nv = null;
  async function openNeuronas(form) {
    $("#graph").classList.remove("hidden");
    const g = await api("/api/graph");
    const close = () => $("#graph").classList.add("hidden");
    if (!nv) nv = Neuronas.mount($("#neuroMount"), { data: g, form: localGet("nvform") || "cerebro", color: localGet("nvcolor") || "project", title: WEB ? "web" : "local",
      onOpen: id => { close(); openNote(id); }, onClose: close, onChange: st => { localSet("nvform", st.form); localSet("nvcolor", st.color); } });
    else nv.setData(g);
    if (typeof form === "string") nv.setForm(form);
    say(`Tu memoria: ${g.nodes.length} notas y ${g.edges.length} enlaces. Arrastra para girar, clic en una neurona para abrirla.`, "think");
  }
  $("#graphBtn").onclick = () => openNeuronas();
  $("#graph").addEventListener("click", e => { if (e.target.id === "graph") $("#graph").classList.add("hidden"); });

  /* ---------- pairing ---------- */
  let pairBuddy;
  function showPair(req) {
    if (S.shownPair === req.id) return;
    S.shownPair = req.id;
    $("#pairClient").textContent = req.client;
    $("#pairWhere").textContent = `${req.host ? "En " + req.host : ""}${req.cwd ? " · carpeta " + req.cwd : ""}`;
    if (!pairBuddy) pairBuddy = Rollito.mount($("#pairMascot"), { size: 88, sleepAfter: 0 });
    pairBuddy.mood("alert", 0);
    $("#pair").classList.remove("hidden");
    say(`${req.client} pide permiso para entrar. ¿Lo dejas?`, "alert", 0);
    const answer = async (allow, always) => {
      $("#pair").classList.add("hidden");
      try { await api(`/api/pair/${req.id}/answer`, { allow, always }); } catch (e) { toast(e.message); }
      S.shownPair = null; load();
    };
    $("#pairAlways").onclick = () => answer(true, true);
    $("#pairOnce").onclick = () => answer(true, false);
    $("#pairDeny").onclick = () => answer(false, false);
  }

  /* ---------- live activity ---------- */
  function addEvent(ev) {
    const el = document.createElement("div");
    el.className = "ev " + ev.kind;
    el.innerHTML = `<time>${new Date(ev.t * 1000).toLocaleTimeString()}</time>${esc(ev.text)}`;
    $("#activity").prepend(el);
    while ($("#activity").children.length > 80) $("#activity").lastChild.remove();
  }
  let refreshTimer, staleWhileAsleep = false;
  /* reload the tree (and the open note if Claude changed it) once events settle; while the window sleeps in the tray, only remember to do it */
  function refreshSoon(ev) {
    clearTimeout(refreshTimer);
    if (root.classList.contains("asleep")) { staleWhileAsleep = true; return; }
    refreshTimer = setTimeout(async () => {
      const cur = S.current; await load();
      if (cur && !S.dirty && ev.kind !== "pair") {
        const n = await api("/api/note?path=" + encodeURIComponent(cur)).catch(() => null);
        if (n && n.text !== S.text && !S.dirty) { S.text = n.text; $("#src").value = n.text; renderPreview(); }
      }
    }, 500);
  }
  function connectEvents() {
    if (WEB) {
      CekmeconWeb.onEvent(ev => { addEvent(ev); say(ev.text, ev.mood); });
      if ("serviceWorker" in navigator && window.isSecureContext && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => { });
      return;
    }
    const es = new EventSource("/api/events?k=" + encodeURIComponent(KEY));
    es.onmessage = m => {
      const ev = JSON.parse(m.data);
      addEvent(ev);
      say(ev.text, ev.mood);
      if (ev.kind === "pair" && ev.request) showPair(ev.request);
      refreshSoon(ev);
    };
    let lost = false;
    es.onerror = () => { if (lost) return; lost = true; buddy.mood("sleep", 0); bubbleText.textContent = "Perdí la conexión con la app. Reintentando…"; bubble.classList.remove("quiet"); };
    es.onopen = () => { if (!lost) return; lost = false; say("Conexión recuperada.", "wave"); refreshSoon({ kind: "reconnect" }); };
  }
  window.addEventListener("beforeunload", () => { if (S.dirty) save(); });

  /* desktop app + internet: tell the user once a day when a newer version exists (fails silently offline) */
  function checkUpdate(version) {
    if (WEB || navigator.onLine === false || !/^\d+\.\d+\.\d+$/.test(version || "")) return;
    const last = +localGet("updcheck") || 0; if (Date.now() - last < 864e5) return;
    localSet("updcheck", String(Date.now()));
    fetch("https://api.github.com/repos/LukOffMon/HighPerformanceClaude/releases/latest", { headers: { Accept: "application/vnd.github+json" } })
      .then(r => r.ok ? r.json() : null).then(j => {
        const m = j && String(j.tag_name || "").match(/(\d+)\.(\d+)\.(\d+)/); if (!m) return;
        const a = m.slice(1).map(Number), b = version.split(".").map(Number);
        if (a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2]))))
          say(`Hay una versión nueva de GeekMcON (${m.slice(1).join(".")}). Para actualizar, en PowerShell: irm https://raw.githubusercontent.com/LukOffMon/HighPerformanceClaude/main/apps/cekmecon/update.ps1 | iex  (o en la terminal: cekmecon update)`, "celebrate");
      }).catch(() => { });
  }

  /* ---------- desktop app: settings, geekmcon:// links, drag and drop ---------- */
  async function refreshSettings() {
    const i = await pywebview.api.info();
    $("#setAutostart").checked = i.autostart; $("#setTray").checked = i.close_to_tray; $("#setTray").disabled = !i.tray;
    $("#setPaused").checked = i.paused; $("#setHotkey").value = i.hotkey;
    $("#setCompanion").checked = !!i.companion; $("#companionRow").classList.toggle("hidden", !i.companion_supported);
    $("#hkRow").classList.toggle("hidden", !i.hotkey_supported);
    $("#hkState").textContent = i.hotkey_ok ? "[ok] activo" : "[x] no registrado (otra app lo usa)";
    $("#setInfo").textContent = `GeekMcON ${i.version} · ventana nativa${i.webview ? " (WebView2 " + i.webview + ")" : ""}`;
    return i;
  }
  async function setSetting(name, value) {
    try { await pywebview.api.set_setting(name, value); toast("Guardado"); }
    catch (e) { toast(String(e.message || e)); }
    refreshSettings();
  }
  function initNative() {
    if (WEB || root.classList.contains("is-native")) return;
    root.classList.add("is-native");
    $("#settingsBtn").onclick = async () => { await refreshSettings(); $("#settings").classList.remove("hidden"); };
    $("#setAutostart").onchange = e => setSetting("autostart", e.target.checked);
    $("#setTray").onchange = e => setSetting("close_to_tray", e.target.checked);
    $("#setPaused").onchange = e => setSetting("paused", e.target.checked);
    $("#setCompanion").onchange = e => setSetting("companion", e.target.checked);
    $("#setHotkeySave").onclick = () => setSetting("hotkey", $("#setHotkey").value.trim());
  }
  if (window.pywebview) initNative(); else addEventListener("pywebviewready", initNative);

  window.GeekMcON = {
    /* geekmcon://open?path=…|title=…  ·  search?q=…  ·  capture?text=… (fills the box; never saves by itself)  ·  daily */
    async handleUrl(url) {
      let u; try { u = new URL(url); } catch { return; }
      const action = (u.host || u.pathname).replace(/^\/+|\/+$/g, "").toLowerCase(), p = u.searchParams;
      if (action === "open") {
        const path = p.get("path") || (p.get("title") ? (await api("/api/resolve?title=" + encodeURIComponent(p.get("title")))).path : "");
        if (path) openNote(path); else toast("No encontré esa nota");
      } else if (action === "search") {
        openPalette(); $("#palInput").value = p.get("q") || ""; $("#palInput").dispatchEvent(new Event("input"));
      } else if (action === "capture") {
        $("#captureInput").value = p.get("text") || ""; $("#captureInput").focus();
      } else if (action === "daily") $("#dailyBtn").onclick();
    },
    quickFocus() { $("#captureInput").focus(); },
    openNote,
    /* the native shell says whether its window is the one in front: full quality in front, slower behind */
    active(on) { if (window.Ascii) Ascii.setActive(on); root.classList.toggle("blurred", !on); },
    /* the native shell calls this when the window goes to the tray / is minimised (true) and when it comes back */
    sleep(on) {
      if (window.Ascii) Ascii.sleep(on);
      if (!on && staleWhileAsleep) { staleWhileAsleep = false; refreshSoon({ kind: "wake" }); }
    },
  };

  /* drop .md / .txt files on the window: they become notes in the Inbox */
  addEventListener("dragover", e => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); document.body.classList.add("dropping"); } });
  addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
  addEventListener("drop", async e => {
    document.body.classList.remove("dropping");
    const files = [...(e.dataTransfer ? e.dataTransfer.files : [])];
    if (!files.length) return;
    e.preventDefault();
    const ok = files.filter(f => /\.(md|markdown|txt)$/i.test(f.name) && f.size < 5e6);
    if (!ok.length) return toast("Suelta archivos .md o .txt");
    let last = "";
    for (const f of ok) last = (await api("/api/note/new", { title: f.name.replace(/\.[^.]+$/, ""), body: await f.text(), folder: "Inbox" })).path;
    await load(); if (ok.length === 1) openNote(last);
    say(`Importé ${ok.length} nota${ok.length > 1 ? "s" : ""} al Inbox.${files.length > ok.length ? " Ignoré los archivos que no son .md o .txt." : ""}`, "celebrate");
  });

  netStatus();
  load().then(st => { connectEvents(); say(WEB ? "¡Hola! Soy Rollito. Esta es la versión web: todo se guarda en este navegador." : "¡Hola! Soy Rollito. Te aviso de todo lo que Claude haga en tu cajón.", "wave"); checkUpdate(st && st.version); })
    .catch(e => say("No pude cargar el cajón: " + e.message, "alert", 0));
})();
