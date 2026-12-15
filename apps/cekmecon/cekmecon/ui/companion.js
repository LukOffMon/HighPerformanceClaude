/* Rollito, floating over the Claude window. desktop/companion.py pushes every drawer event here as
   Companion.event({kind, text, mood, t, paused}); this page turns them into little scenes:
   writing a note, filing it, reading the memory pack, thinking, organising, asking for permission. */
(function () {
  const $ = s => document.querySelector(s);
  const rb = Rollito.mount($("#buddy"), { size: 168, sleepAfter: 0, anyFocus: true }); // his window never takes focus
  const bubble = $("#bubble"), log = [];
  const DAY = new Date().toDateString();
  let muted = localStorage.getItem("cek.companion.mute") === "1";
  let notes = +(localStorage.getItem("cek.companion.notes." + DAY) || 0);
  let lastEvent = Date.now(), hideT = 0, typeT = 0, actionFn = null, busyT = 0;
  $("#cNotes").textContent = notes;
  $("#cMute").textContent = muted ? "hablar" : "silencio";

  const api = () => (window.pywebview && window.pywebview.api) || null;
  const clip = (s, n = 96) => (s = String(s || "").replace(/\s+/g, " ").trim()).length > n ? s.slice(0, n - 1) + "…" : s;
  const hhmm = t => new Date((t || Date.now() / 1000) * 1000).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

  /* ---- speech bubble with a typewriter ---- */
  function say(tag, text, { ms = 5200, force = false, action = null } = {}) {
    if (muted && !force) return;
    clearTimeout(hideT); clearInterval(typeT);
    actionFn = action;
    bubble.classList.toggle("action", !!action);
    bubble.className = "bubble on" + (action ? " action" : "");
    bubble.innerHTML = `<span class="tag"></span><span class="txt"></span>`;
    bubble.querySelector(".tag").textContent = tag;
    const el = bubble.querySelector(".txt"), full = clip(text, 140);
    const calm = document.documentElement.dataset.motion && document.documentElement.dataset.motion !== "full";
    if (calm) { el.textContent = full; bubble.classList.add("done"); }
    else {
      let i = 0;
      typeT = setInterval(() => { i += 2; el.textContent = full.slice(0, i); if (i >= full.length) { clearInterval(typeT); bubble.classList.add("done"); } }, 22);
    }
    hideT = setTimeout(() => bubble.classList.remove("on"), ms);
  }
  function showLog() {
    clearTimeout(hideT); clearInterval(typeT); actionFn = null;
    bubble.className = "bubble on done";
    bubble.innerHTML = `<span class="tag">lo último</span><ol>${log.length ? log.slice(-5).reverse().map(e =>
      `<li><b>${hhmm(e.t)}</b><span></span></li>`).join("") : "<li><span>Aún nada. Te aviso cuando Claude use tu memoria.</span></li>"}</ol>`;
    bubble.querySelectorAll("li span").forEach((s, i) => { const e = log.slice(-5).reverse()[i]; if (e) s.textContent = clip(e.text, 60); });
    hideT = setTimeout(() => bubble.classList.remove("on"), 7000);
  }
  bubble.addEventListener("click", () => { if (actionFn) { actionFn(); bubble.classList.remove("on"); } });

  /* ---- status line ---- */
  function busy(label, ms = 6000) {
    $("#dot").classList.add("live"); $("#cState").textContent = label;
    clearTimeout(busyT); busyT = setTimeout(() => { $("#dot").classList.remove("live"); $("#cState").textContent = "listo"; }, ms);
  }
  function countNote() {
    notes++; localStorage.setItem("cek.companion.notes." + DAY, notes);
    const el = $("#cNotes"); el.textContent = notes;
    el.animate?.([{ transform: "scale(1.6)" }, { transform: "none" }], { duration: 400, easing: "cubic-bezier(.3,1.6,.5,1)" });
  }

  /* ---- a little scene per kind of event ---- */
  const seq = steps => { let at = 0; for (const [m, ms] of steps) { setTimeout(() => rb.mood(m, ms + 400), at); at += ms; } };
  function event(ev) {
    if (!ev) return;
    lastEvent = Date.now();
    log.push(ev); if (log.length > 30) log.shift();
    const text = ev.text || "";
    switch (ev.kind) {
      case "remember": case "save":
        seq([["write", 2600], ["file", 1300]]); countNote(); busy("apuntando");
        say("apunté", text); break;
      case "context": case "project":
        seq([["search", 1400], ["read", 2600]]); busy("leyendo memoria");
        rb.burst(/token/i.test(text) ? (text.match(/[\d.,]+\s*k?\s*tokens?/i) || ["-tokens"])[0] : "pack");
        say("contexto", text); break;
      case "organize": case "dedupe": case "index":
        rb.mood("work", 3600); busy("ordenando"); say("ordenando", text); break;
      case "pair":
        rb.mood("alert", 0); busy("esperando permiso", 20000);
        say("permiso", (text || "Claude quiere abrir tu memoria") + " · clic para responder",
          { ms: 20000, force: true, action: () => api() && api().show_main("") }); break;
      case "claude":
        if (ev.paused) { rb.mood("sleep", 0); say("pausa", text, { force: true }); }
        else { rb.mood("think", 2600); busy("Claude trabajando"); if (text) say("claude", text); }
        break;
      case "setup": case "hello":
        rb.mood("celebrate", 2200); say("hola", text); break;
      default:
        rb.mood(ev.mood || "idle", 2600); if (text) say(ev.kind || "evento", text);
    }
  }

  /* ---- idle life: small acts every few seconds, nap when nothing happens ---- */
  const ACTS = [
    ["read", "repasando apuntes"], ["think", ""], ["write", "ordenando ideas"], ["search", ""],
    ["wave", ""], ["idle", ""], ["read", ""], ["think", "¿qué falta guardar?"],
  ];
  let lookT = 0, gaze = [0, 0], gazeTo = [-.6, -.1];
  function idleTick() {
    const quiet = Date.now() - lastEvent;
    if (rb.current !== "idle" && rb.current !== "sleep") return;
    if (quiet > 4 * 60 * 1000) { if (rb.current !== "sleep") { rb.mood("sleep", 0); $("#cState").textContent = "durmiendo"; } return; }
    const [m, line] = ACTS[(Math.random() * ACTS.length) | 0];
    rb.mood(m, 2400 + Math.random() * 1800);
    if (line && Math.random() < .25) say("rollito", line, { ms: 2600 });
  }
  (function schedule() { setTimeout(() => { idleTick(); schedule(); }, 10000 + Math.random() * 15000); })();
  /* when the pointer is elsewhere he glances around, mostly toward the chat on his left */
  setInterval(() => {
    if (document.documentElement.classList.contains("asleep")) return; // hidden with Claude: nothing to look at
    if (Math.random() < .3) gazeTo = [-.9 + Math.random() * 1.2, -.4 + Math.random() * .7];
    gaze = [gaze[0] + (gazeTo[0] - gaze[0]) * .25, gaze[1] + (gazeTo[1] - gaze[1]) * .25];
    if (Date.now() - lookT > 1500) rb.scene.lookAt(gaze[0], gaze[1]);
  }, 400);
  addEventListener("pointermove", () => { lookT = Date.now(); }, { passive: true });

  /* ---- controls ---- */
  const buddy = $("#buddy");
  let clickT = 0;
  buddy.addEventListener("click", () => { clearTimeout(clickT); clickT = setTimeout(showLog, 230); });
  buddy.addEventListener("dblclick", () => { clearTimeout(clickT); api() && api().show_main(""); });
  $("#cOpen").onclick = () => api() && api().show_main("");
  $("#cMute").onclick = () => {
    muted = !muted; localStorage.setItem("cek.companion.mute", muted ? "1" : "0");
    $("#cMute").textContent = muted ? "hablar" : "silencio";
    if (!muted) say("rollito", "Vuelvo a contarte lo que hago.", { ms: 2200 }); else bubble.classList.remove("on");
  };
  $("#cHide").onclick = () => { if (api()) api().companion(false); };
  addEventListener("storage", e => { if (e.key === "cek.look" && e.newValue && window.GeekThemes) try { GeekThemes.set(JSON.parse(e.newValue)); } catch {} });

  window.Companion = { event, say, rollito: rb };
  setTimeout(() => { rb.mood("wave", 2000); say("rollito", "Estoy aquí tomando apuntes de lo que Claude guarda en tu memoria.", { ms: 5200 }); }, 600);
})();
