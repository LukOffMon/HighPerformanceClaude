/* GeekMcON themes: curated minimal presets, every colour derived from a hue, plus the Theme Studio drawer.
   Loaded in <head> so the saved look is painted before the first frame (no flash). No dependencies. */
(() => {
  const STORE = "cek.look", SAVED = "cek.looks";
  /* Each preset: surface hue + tint (0-60) and an accent for light and dark. Everything else is derived. */
  const PRESETS = [
    { id: "bambu", name: "Bambú", hue: 140, tint: 30, light: "#1f9a52", dark: "#3fd27a" },
    { id: "tinta", name: "Tinta", hue: 220, tint: 0, light: "#141414", dark: "#f2f2f2" },
    { id: "papel", name: "Papel", hue: 38, tint: 38, light: "#b5532b", dark: "#e58a5c" },
    { id: "niebla", name: "Niebla", hue: 215, tint: 16, light: "#4560a8", dark: "#8ea7ec" },
    { id: "noche", name: "Medianoche", hue: 245, tint: 34, light: "#5b46d6", dark: "#a593ff" },
    { id: "oceano", name: "Océano", hue: 192, tint: 40, light: "#0b7f96", dark: "#3fd0e6" },
    { id: "duna", name: "Duna", hue: 32, tint: 44, light: "#9a6100", dark: "#f0b54a" },
    { id: "sakura", name: "Sakura", hue: 345, tint: 30, light: "#c43f6c", dark: "#ff8fb3" },
    { id: "lavanda", name: "Lavanda", hue: 275, tint: 26, light: "#7b4bc4", dark: "#c6a2ff" },
    { id: "brasa", name: "Brasa", hue: 12, tint: 22, light: "#d1401f", dark: "#ff7a52" },
    { id: "glaciar", name: "Glaciar", hue: 200, tint: 30, light: "#2f78c4", dark: "#7cc4ff" },
    { id: "neon", name: "Neón", hue: 160, tint: 12, light: "#00a37a", dark: "#00ffa3" },
  ];
  const ACCENTS = ["#1f9a52", "#0b7f96", "#2f78c4", "#5b46d6", "#7b4bc4", "#c43f6c", "#d1401f", "#a86a00", "#141414", "#00ffa3", "#ff3d81", "#ffd23f"];
  const FONTS = {
    sans: '"Inter","Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,Roboto,sans-serif',
    serif: '"Iowan Old Style","Palatino Linotype","Source Serif Pro",Georgia,serif',
    rounded: '"Nunito","Segoe UI Variable Display",ui-rounded,"SF Pro Rounded",system-ui,sans-serif',
    mono: '"Cascadia Code","JetBrains Mono",ui-monospace,Menlo,Consolas,monospace',
  };
  const DEFAULT = { preset: "bambu", mode: "auto", accent: "", radius: 12, density: "cozy", font: "sans", size: 14,
    motion: "auto", glass: false, ambient: "ascii", width: 860, ascii: "fine" };
  const root = document.documentElement;
  const mq = matchMedia("(prefers-color-scheme: dark)"), rq = matchMedia("(prefers-reduced-motion: reduce)");

  function load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch { }
    if (!s.mode) { try { const old = localStorage.getItem("cek.theme"); if (old) s.mode = old; } catch { } }
    return sanitize({ ...DEFAULT, ...s });
  }
  function sanitize(s) {
    const o = { ...DEFAULT };
    if (PRESETS.some(p => p.id === s.preset)) o.preset = s.preset;
    if (["auto", "light", "dark"].includes(s.mode)) o.mode = s.mode;
    if (/^#[0-9a-f]{6}$/i.test(s.accent || "")) o.accent = s.accent.toLowerCase();
    o.radius = clamp(+s.radius, 0, 22, DEFAULT.radius);
    o.size = clamp(+s.size, 12, 18, DEFAULT.size);
    o.width = clamp(+s.width, 620, 1200, DEFAULT.width);
    if (["compact", "cozy", "airy"].includes(s.density)) o.density = s.density;
    if (FONTS[s.font]) o.font = s.font;
    if (["auto", "full", "calm", "off"].includes(s.motion)) o.motion = s.motion;
    if (["ascii", "none", "grain", "dots", "grid", "aurora"].includes(s.ambient)) o.ambient = s.ambient;
    if (["fine", "classic", "dense", "blocks", "dots", "binary"].includes(s.ascii)) o.ascii = s.ascii;
    o.glass = !!s.glass;
    return o;
  }
  const clamp = (v, a, b, d) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d;
  const hsl = (h, s, l) => `hsl(${h} ${Math.round(s)}% ${l}%)`;
  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function lum(hex) { const c = rgb(hex).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
  function mix(a, b, t) { const x = rgb(a), y = rgb(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); }
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  function hex(h, s, l) { // hsl -> #rrggbb, so derived colours can be contrast-checked
    s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    return "#" + [0, 8, 4].map(n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, "0")).join("");
  }

  let state = load();
  const isDark = s => s.mode === "dark" || (s.mode === "auto" && mq.matches);

  function tokens(s) {
    const p = PRESETS.find(x => x.id === s.preset) || PRESETS[0], dark = isDark(s), h = p.hue, t = p.tint;
    let accent = s.accent || (dark ? p.dark : p.light);
    if (s.accent && dark && lum(accent) < .06) accent = mix(accent, "#ffffff", .55);
    if (s.accent && !dark && lum(accent) > .7) accent = mix(accent, "#000000", .45);
    /* text on an accent button: whichever of near-black / white reads better (a fixed luminance cut-off left
       white on light pinks, oranges and lilacs at 2:1) */
    const ink = contrast(accent, "#0b0d0c") >= contrast(accent, "#ffffff") ? "#0b0d0c" : "#ffffff";
    const P = dark ? { panel: [t * .32, 9.5], ink: [Math.min(t * .4, 22), 91] } : { panel: [t * .4, 99.4], ink: [Math.min(t * .6, 30), 11] };
    const v = dark ? {
      bg: hsl(h, t * .35, 6.5), panel2: hsl(h, t * .3, 13.5), paper: hsl(h, t * .32, 8),
      muted: hsl(h, Math.min(t * .3, 14), 62), line: hsl(h, t * .28, 18),
      shadow: "0 18px 50px rgba(0,0,0,.5)", scheme: "dark",
    } : {
      bg: hsl(h, t * .5, 97), panel2: hsl(h, t * .45, 94.5), paper: hsl(h, t * .5, 98.7),
      muted: hsl(h, Math.min(t * .35, 18), 39), line: hsl(h, t * .35, 88),
      shadow: `0 14px 40px hsl(${h} 40% 20% / .12)`, scheme: "light",
    };
    v.panel = hsl(h, P.panel[0], P.panel[1]); v.ink = hsl(h, P.ink[0], P.ink[1]);
    /* soft = the selected-item background; accent2 = accent-coloured text, pulled toward the ink until it reads
       (4.5:1) on that soft background, whatever accent the theme or the user picked */
    const panelHex = hex(h, P.panel[0], P.panel[1]), inkHex = hex(h, P.ink[0], P.ink[1]);
    const soft = mix(panelHex, accent, dark ? .2 : .13);
    let m = dark ? .15 : .2, accent2 = mix(accent, inkHex, m);
    while (m < .9 && Math.min(contrast(accent2, soft), contrast(accent2, panelHex)) < 4.5) accent2 = mix(accent, inkHex, m += .05);
    return { ...v, accent, accentInk: ink, accent2, soft, hue: h, dark };
  }

  function apply(s = state) {
    const v = tokens(s), st = root.style;
    st.setProperty("--bg", v.bg); st.setProperty("--panel", v.panel); st.setProperty("--panel2", v.panel2);
    st.setProperty("--paper", v.paper); st.setProperty("--ink", v.ink); st.setProperty("--muted", v.muted);
    st.setProperty("--line", v.line); st.setProperty("--accent", v.accent); st.setProperty("--accent-ink", v.accentInk);
    st.setProperty("--soft", v.soft); st.setProperty("--accent2", v.accent2);
    st.setProperty("--hl", `color-mix(in srgb, ${v.accent} 32%, transparent)`);
    st.setProperty("--shadow", v.shadow); st.setProperty("--hue", v.hue);
    st.setProperty("--r", s.radius + "px"); st.setProperty("--fs", s.size + "px"); st.setProperty("--read-w", s.width + "px");
    st.setProperty("--dens", { compact: .72, cozy: 1, airy: 1.32 }[s.density]);
    st.setProperty("--sans", FONTS[s.font]); st.colorScheme = v.scheme;
    root.dataset.scheme = v.scheme; root.dataset.ambient = s.ambient; root.dataset.glass = s.glass ? "on" : "off";
    root.dataset.motion = s.motion === "auto" ? (rq.matches ? "calm" : "full") : s.motion;
    root.dataset.preset = s.preset; root.dataset.ascii = s.ascii;
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = v.bg;
    listeners.forEach(f => f(s, v));
  }
  const listeners = [];
  /* The state changes at once (so the studio and anything reading GeekThemes.get() see it immediately); only the
     painting may be animated. A change while a reveal is still running finishes that one and paints directly:
     starting a second view transition used to drop clicks and leave the studio showing the previous choice. */
  let vt = null;
  function set(patch, opts = {}) {
    state = sanitize({ ...state, ...patch });
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { }
    if (vt) { vt.skipTransition(); apply(); }
    else if (opts.reveal && document.startViewTransition && root.dataset.motion === "full" && !document.hidden) reveal(opts.reveal);
    else apply();
    return state;
  }
  /* circular reveal from the pointer, like ink spreading on paper */
  function reveal(at) {
    const x = at.x ?? innerWidth / 2, y = at.y ?? 0, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add("vt");
    const t = vt = document.startViewTransition(() => apply());
    t.ready.then(() => root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 620, easing: "cubic-bezier(.2,.8,.2,1)", pseudoElement: "::view-transition-new(root)" })).catch(() => { });
    t.finished.catch(() => { }).finally(() => { if (vt === t) { vt = null; root.classList.remove("vt"); } });
  }
  mq.addEventListener?.("change", () => state.mode === "auto" && apply());
  rq.addEventListener?.("change", () => state.motion === "auto" && apply());
  apply();

  function saved() { try { return JSON.parse(localStorage.getItem(SAVED) || "[]").filter(x => x && x.name && x.look); } catch { return []; } }
  function setSaved(list) { try { localStorage.setItem(SAVED, JSON.stringify(list.slice(0, 12))); } catch { } }
  const encode = s => "gk1:" + btoa(unescape(encodeURIComponent(JSON.stringify(s))));
  function decode(code) {
    code = String(code || "").trim();
    try { return sanitize({ ...DEFAULT, ...JSON.parse(code.startsWith("gk1:") ? decodeURIComponent(escape(atob(code.slice(4)))) : code) }); }
    catch { return null; }
  }
  function surprise() {
    const p = PRESETS[Math.random() * PRESETS.length | 0];
    const useAccent = Math.random() < .4;
    return { preset: p.id, accent: useAccent ? ACCENTS[Math.random() * ACCENTS.length | 0] : "",
      radius: [4, 8, 12, 16, 20][Math.random() * 5 | 0], ambient: ["ascii", "ascii", "none", "grain", "dots", "grid", "aurora"][Math.random() * 7 | 0], ascii: ["fine", "classic", "dense", "blocks", "dots"][Math.random() * 5 | 0],
      glass: Math.random() < .45, font: ["sans", "sans", "serif", "rounded"][Math.random() * 4 | 0] };
  }

  /* ---------- Theme Studio: a drawer, so the whole app is the live preview ---------- */
  let drawer = null, onToast = () => { };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function swatch(p) {
    const l = tokens({ ...state, preset: p.id, accent: "", mode: "light" }), d = tokens({ ...state, preset: p.id, accent: "", mode: "dark" });
    return `<button class="sw" data-preset="${p.id}" aria-pressed="${state.preset === p.id}" title="${esc(p.name)}">
      <span class="sw-art"><i style="background:${l.bg}"><b style="background:${l.panel};border-color:${l.line}"></b><u style="background:${l.accent}"></u></i><i style="background:${d.bg}"><b style="background:${d.panel};border-color:${d.line}"></b><u style="background:${d.accent}"></u></i></span>
      <span class="sw-name">${esc(p.name)}</span></button>`;
  }
  const seg = (key, opts) => `<div class="st-seg" data-key="${key}">${opts.map(([v, l]) => `<button data-v="${v}" aria-pressed="${String(state[key]) === String(v)}">${l}</button>`).join("")}</div>`;
  /* re-rendering replaces the buttons: remember which one had keyboard focus and give it back */
  const KEYS = ["preset", "accent", "v", "act", "load", "del", "key"];
  function render() {
    if (!drawer) return;
    const body = drawer.querySelector(".st-body"), a = document.activeElement;
    let again = null;
    if (a && body.contains(a) && a.tagName === "BUTTON") {
      const k = KEYS.find(k => a.dataset[k] !== undefined), seg = a.closest(".st-seg")?.dataset.key;
      if (k) again = (seg ? `.st-seg[data-key="${seg}"] ` : "") + `button[data-${k}="${CSS.escape(a.dataset[k])}"]`;
    }
    paint(body);
    if (again) body.querySelector(again)?.focus({ preventScroll: true });
  }
  function paint(body) {
    const mine = saved();
    body.innerHTML = `
      <section><h5>Tema</h5><div class="sw-grid">${PRESETS.map(swatch).join("")}</div></section>
      <section><h5>Modo</h5>${seg("mode", [["auto", "Auto"], ["light", "Claro"], ["dark", "Oscuro"]])}</section>
      <section><h5>Acento</h5><div class="ac-row"><button class="ac ac-auto" data-accent="" aria-pressed="${!state.accent}" title="El del tema">A</button>${ACCENTS.map(c => `<button class="ac" data-accent="${c}" style="--c:${c}" aria-pressed="${state.accent === c}" title="${c}"></button>`).join("")}
        <label class="ac ac-pick" title="Cualquier color"><input type="color" id="stColor" value="${state.accent || tokens(state).accent.slice(0, 7)}"></label></div></section>
      <section class="st-sliders">
        <label><span>Redondez <em>${state.radius}px</em></span><input type="range" min="0" max="22" step="1" data-key="radius" value="${state.radius}"></label>
        <label><span>Tamaño de letra <em>${state.size}px</em></span><input type="range" min="12" max="18" step="1" data-key="size" value="${state.size}"></label>
        <label><span>Ancho de lectura <em>${state.width}px</em></span><input type="range" min="620" max="1200" step="20" data-key="width" value="${state.width}"></label>
      </section>
      <section><h5>Letra</h5>${seg("font", [["sans", "Sans"], ["serif", "Serif"], ["rounded", "Redonda"], ["mono", "Mono"]])}</section>
      <section><h5>Densidad</h5>${seg("density", [["compact", "Compacta"], ["cozy", "Cómoda"], ["airy", "Aireada"]])}</section>
      <section><h5>Fondo</h5>${seg("ambient", [["ascii", "ASCII vivo"], ["none", "Liso"], ["grain", "Grano"], ["dots", "Puntos"], ["grid", "Cuadrícula"], ["aurora", "Aurora"]])}</section>
      <section><h5>Arte ASCII</h5>${seg("ascii", [["fine", "Fino"], ["classic", "Clásico"], ["dense", "Denso"], ["blocks", "Bloques"], ["dots", "Puntos"], ["binary", "Binario"]])}</section>
      <section><h5>Movimiento</h5>${seg("motion", [["auto", "Sistema"], ["full", "Vivo"], ["calm", "Calmado"], ["off", "Quieto"]])}</section>
      <section><label class="st-toggle"><input type="checkbox" data-key="glass" ${state.glass ? "checked" : ""}><span></span>Paneles de vidrio</label></section>
      <section><h5>Mis temas</h5><div class="mine">${mine.map((m, i) => `<span class="chip"><button data-load="${i}" style="--c:${tokens(m.look).accent}">${esc(m.name)}</button><button class="x" data-del="${i}" aria-label="Borrar ${esc(m.name)}"><svg class="ic"><use href="#i-x"/></svg></button></span>`).join("") || '<small class="muted">Guarda combinaciones para volver a ellas con un clic.</small>'}</div>
        <div class="st-row"><input id="stName" placeholder="Nombre del tema" maxlength="24"><button data-act="save">Guardar</button></div></section>
      <section><h5>Compartir</h5><div class="st-row"><button data-act="copy">Copiar código</button><input id="stCode" placeholder="Pega un código gk1:… y Enter"></div></section>`;
  }
  function open(at) {
    if (!drawer) build();
    render(); drawer.classList.remove("hidden");
    requestAnimationFrame(() => drawer.classList.add("in"));
    drawer.querySelector(".st-body").scrollTop = 0;
    drawer.querySelector("[data-preset][aria-pressed=true]")?.focus({ preventScroll: true });
  }
  function close() { if (!drawer) return; drawer.classList.remove("in"); setTimeout(() => drawer.classList.add("hidden"), 260); }
  const isOpen = () => !!drawer && !drawer.classList.contains("hidden");
  function build() {
    drawer = document.createElement("aside");
    drawer.className = "studio hidden"; drawer.setAttribute("role", "dialog"); drawer.setAttribute("aria-label", "Estudio de temas");
    drawer.innerHTML = `<header><b>Estudio de temas</b><span class="muted">Todo cambia en vivo</span>
      <button class="ghost icon" data-act="surprise" title="Combinación al azar" aria-label="Combinación al azar"><svg class="ic"><use href="#i-dice"/></svg></button><button class="ghost icon" data-act="reset" title="Volver al original" aria-label="Volver al original"><svg class="ic"><use href="#i-refresh"/></svg></button><button class="ghost icon" data-act="close" aria-label="Cerrar"><svg class="ic"><use href="#i-x"/></svg></button></header><div class="st-body"></div>`;
    document.body.appendChild(drawer);
    const pos = e => ({ x: e.clientX || innerWidth - 180, y: e.clientY || 80 });
    drawer.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.preset) { set({ preset: b.dataset.preset, accent: "" }, { reveal: pos(e) }); return render(); }
      if (b.dataset.accent !== undefined) { set({ accent: b.dataset.accent }); return render(); }
      const sg = b.closest(".st-seg");
      if (sg) { set({ [sg.dataset.key]: b.dataset.v }, sg.dataset.key === "mode" ? { reveal: pos(e) } : {}); return render(); }
      if (b.dataset.load) { const m = saved()[+b.dataset.load]; if (m) { set(m.look, { reveal: pos(e) }); render(); onToast("Tema «" + m.name + "»"); } return; }
      if (b.dataset.del) { const l = saved(); l.splice(+b.dataset.del, 1); setSaved(l); return render(); }
      const act = b.dataset.act;
      if (act === "close") close();
      if (act === "surprise") { set(surprise(), { reveal: pos(e) }); render(); }
      if (act === "reset") { set({ ...DEFAULT, mode: state.mode }, { reveal: pos(e) }); render(); }
      if (act === "save") {
        const name = drawer.querySelector("#stName").value.trim() || "Tema " + (saved().length + 1);
        const l = saved().filter(x => x.name !== name); l.unshift({ name, look: { ...state } }); setSaved(l); render(); onToast("Guardado «" + name + "»");
      }
      if (act === "copy") { const c = encode(state); (navigator.clipboard ? navigator.clipboard.writeText(c) : Promise.reject()).then(() => onToast("Código copiado"), () => { drawer.querySelector("#stCode").value = c; drawer.querySelector("#stCode").select(); }); }
    });
    drawer.addEventListener("input", e => {
      const t = e.target;
      if (t.type === "range") { set({ [t.dataset.key]: +t.value }); t.previousElementSibling.querySelector("em").textContent = t.value + "px"; }
      if (t.id === "stColor") { set({ accent: t.value }); drawer.querySelectorAll(".ac").forEach(a => a.setAttribute("aria-pressed", "false")); }
    });
    drawer.addEventListener("change", e => {
      const t = e.target;
      if (t.dataset.key === "glass") set({ glass: t.checked });
      if (t.id === "stColor") render();
    });
    drawer.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      if (e.key === "Enter" && e.target.id === "stCode") { const s = decode(e.target.value); if (s) { set(s, { reveal: { x: innerWidth - 180, y: 80 } }); render(); onToast("Tema aplicado"); } else onToast("Ese código no es válido"); }
      if (e.key === "Enter" && e.target.id === "stName") drawer.querySelector('[data-act="save"]').click();
    });
  }

  window.GeekThemes = {
    PRESETS, get: () => ({ ...state }), set, apply, open, close, isOpen, surprise, encode, decode, tokens: () => tokens(state),
    onChange: f => listeners.push(f), toast: f => { onToast = f; },
    cycleMode(at) { const m = { auto: "light", light: "dark", dark: "auto" }[state.mode]; set({ mode: m }, { reveal: at || {} }); return m; },
  };
})();
