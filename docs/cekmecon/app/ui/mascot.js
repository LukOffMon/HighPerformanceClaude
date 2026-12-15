/* Rollito: GeekMcON's assistant, a roll of bamboo paper with a sprout, rendered live as lit 3D ASCII (ascii.js).
   Usage: const r = Rollito.mount(element, {size: 120}); r.mood("write"); r.say("Hello", "wave");
   Moods: idle, wave, work, think, read, write, search, file, celebrate, alert, sleep.
   His eyes follow the pointer; drag him to spin him. Same API as the old pixel version. */
(function () {
  const CSS = `
.rb{position:relative;display:inline-grid;place-items:center;user-select:none;-webkit-user-select:none;cursor:grab}
.rb:active{cursor:grabbing}
.rb .ascii{margin:0;contain:layout paint;font:var(--rb-fs,6px)/1 "Cascadia Mono","Cascadia Code",ui-monospace,Menlo,Consolas,monospace;letter-spacing:0;white-space:pre;color:var(--rb-ink,var(--accent,#3fd27a));
  text-shadow:0 0 .6em color-mix(in srgb,var(--rb-ink,var(--accent,#3fd27a)) 45%,transparent)}`;
  const COLS = 64, ROWS = 36;
  const views = new Set();
  function injectCss() {
    if (document.getElementById("rb-css")) return;
    const s = document.createElement("style");
    s.id = "rb-css"; s.textContent = CSS; document.head.appendChild(s);
  }
  /* every Rollito on the page looks at the pointer */
  let lastMove = 0;
  addEventListener("pointermove", e => {
    if (e.timeStamp - lastMove < 40) return; lastMove = e.timeStamp;
    for (const v of views) {
      const r = v.wrap.getBoundingClientRect(); if (!r.width) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height * .4;
      v.scene.lookAt((e.clientX - cx) / (innerWidth * .35), -(e.clientY - cy) / (innerHeight * .35));
    }
  }, { passive: true });

  function mount(el, opts = {}) {
    injectCss();
    const size = opts.size || 96;
    const wrap = document.createElement("div");
    wrap.className = "rb";
    wrap.style.width = Math.round(size * 1.12) + "px"; wrap.style.height = size + "px";
    el.appendChild(wrap);
    const scene = Ascii.rollito();
    const big = size >= 170, cols = opts.cols || (big ? COLS : 46), rows = opts.rows || (big ? ROWS : 26);
    wrap.style.setProperty("--rb-fs", (size / rows).toFixed(2) + "px");
    const view = Ascii.mount(wrap, { cols, rows, scene, drag: true, anyFocus: !!opts.anyFocus });
    const v = { wrap, scene }; views.add(v);
    let timer = null, sleepTimer = null, cur = "idle";
    function mood(m, ms) {
      cur = m || "idle";
      scene.mood(cur);
      clearTimeout(timer); clearTimeout(sleepTimer);
      if (cur !== "idle" && cur !== "sleep" && ms !== 0) timer = setTimeout(() => mood("idle"), ms || 3600);
      if (cur === "idle" && opts.sleepAfter !== 0) sleepTimer = setTimeout(() => mood("sleep", 0), opts.sleepAfter || 90000);
    }
    mood("idle");
    wrap.addEventListener("dblclick", () => { scene.drag(40); mood("celebrate", 1600); });
    return {
      el: wrap, mood, scene, get current() { return cur; },
      burst: text => scene.burst(text),
      say(text, m, ms) { mood(m || "idle", ms); if (opts.onSay) opts.onSay(text, m); },
      destroy() { clearTimeout(timer); clearTimeout(sleepTimer); views.delete(v); view.destroy(); wrap.remove(); },
    };
  }
  window.Rollito = { mount };
})();
