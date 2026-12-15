/* GeekMcON live ASCII engine. Same idea as 3D-to-ASCII tools: render a lit scene, then turn the brightness of each
   character cell into a glyph from a ramp. Scenes are drawn every frame, so motion is continuous, not a GIF.
   Ascii.mount(el, {cols, rows, scene, fps, color, drag}) -> {setScene, frame, destroy}
   Looks (html[data-ascii]): classic, dense, blocks, dots, binary. Pauses when off screen or when motion is off. */
(() => {
  const RAMPS = {
    fine: " .'`:-~=+*ox#%@",
    classic: " .:-=+*#%@",
    dense: " .'`^\",:;Il!i~+_-?]}1)|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@",
    blocks: " ·░▒▓█",
    dots: " ·∙•●",
    binary: " .01",
  };
  const root = document.documentElement;
  const ramp = () => RAMPS[root.dataset.ascii] || RAMPS.fine;
  const live = new Set();
  let raf = 0, asleep = false;
  /* The loop only runs while something visible can move: it stops when the page is hidden, the native window is in
     the tray (Ascii.sleep), motion is off or every view is off screen, and wakes on the matching event. */
  const motion = () => root.dataset.motion || "full";
  function wanted() {
    if (asleep || document.hidden || motion() === "off") return false;
    for (const v of live) if (v.visible) return true;
    return false;
  }
  function wake() { if (!raf && wanted()) raf = requestAnimationFrame(loop); }
  /* "is someone looking?" In WebView2 document.hasFocus() is false whenever keyboard focus is outside the page
     (just shown, title bar clicked…) even while you look at the window, so recent pointer or key input counts too. */
  let lastInput = performance.now();
  const seen = () => { lastInput = performance.now(); };
  for (const ev of ["pointermove", "pointerdown", "keydown", "wheel", "focus"]) addEventListener(ev, seen, { passive: true, capture: true });
  const attentive = () => document.hasFocus() || performance.now() - lastInput < 30000;
  function loop(now) {
    raf = 0;
    if (!wanted()) return;
    const calm = motion() === "calm" ? 2 : 1, focused = attentive();
    for (const v of live) {
      if (!v.visible) continue;
      let fps = Math.max(1, (v.scene.fps ? v.scene.fps() : v.fps) || 30);
      if (!focused && !v.anyFocus) fps = Math.min(fps, 10); // you are in another app: keep it alive, not smooth
      if (now - v.last < (1000 / fps) * calm * v.slow - 4) continue; // -4 ms: rAF ticks are not exact
      v.last = now;
      const a = performance.now(); v.draw(now / 1000);
      v.cost = v.cost * .85 + (performance.now() - a) * .15;
      v.slow = v.cost > 14 ? 3 : v.cost > 8 ? 2 : 1; // keep the page smooth on slow machines
    }
    raf = requestAnimationFrame(loop);
  }
  document.addEventListener("visibilitychange", wake);
  if ("MutationObserver" in window) new MutationObserver(wake).observe(root, { attributes: true, attributeFilter: ["data-motion"] });
  const io = "IntersectionObserver" in window ? new IntersectionObserver(es => { es.forEach(e => { const v = e.target._ascii; if (v) v.visible = e.isIntersecting; }); wake(); }) : null;
  /* the native app calls this when its window is hidden or minimised; CSS animations pause too (html.asleep) */
  function sleep(on) { asleep = !!on; root.classList.toggle("asleep", asleep); if (!asleep) wake(); }

  function mount(el, o = {}) {
    const pre = document.createElement("pre");
    pre.className = "ascii " + (o.className || "");
    pre.setAttribute("aria-hidden", "true");
    el.appendChild(pre);
    const v = { pre, cols: o.cols || 40, rows: o.rows || 20, scene: o.scene, visible: true, t0: performance.now() / 1000, fps: o.fps || 30, anyFocus: !!o.anyFocus, last: 0, slow: 1, cost: 0, text: "" };
    v.buf = new Float32Array(v.cols * v.rows);
    v.gly = new Array(v.cols * v.rows); // per-cell glyph overrides (contours drawn by the scene)
    v.draw = t => {
      const { cols, rows, buf, gly } = v, R = ramp(), n = R.length - 1;
      buf.fill(0); gly.fill(undefined);
      const over = v.scene.render(buf, cols, rows, t - v.t0, gly) || [];
      const out = new Array(rows);
      for (let r = 0; r < rows; r++) {
        let s = "";
        for (let c = 0; c < cols; c++) { const k = r * cols + c, g = gly[k], l = buf[k]; s += g !== undefined ? g : l <= 0.02 ? " " : R[Math.min(n, 1 + (l * n) | 0)]; }
        out[r] = s;
      }
      for (const [c, rr, text] of over) {
        const r = Math.round(rr);
        if (!text || r < 0 || r >= rows) continue;
        const line = out[r], cc = Math.round(c);
        if (cc < 0 || cc >= cols) continue;
        out[r] = line.slice(0, cc) + text.slice(0, cols - cc) + line.slice(cc + text.length);
      }
      const s = out.join("\n");
      if (s !== v.text) { v.text = s; pre.textContent = s; } // an unchanged frame costs no layout or paint
    };
    if (o.drag && v.scene.drag) {
      let px = null;
      pre.addEventListener("pointerdown", e => { px = e.clientX; pre.setPointerCapture(e.pointerId); });
      pre.addEventListener("pointermove", e => { if (px !== null) { v.scene.drag(e.clientX - px); px = e.clientX; } });
      pre.addEventListener("pointerup", () => { px = null; });
    }
    pre._ascii = v;
    io && io.observe(pre);
    live.add(v);
    v.draw(performance.now() / 1000);
    wake();
    return {
      el: pre, t0: v.t0, frame: () => v.draw(performance.now() / 1000),
      setScene(s) { v.scene = s; },
      destroy() { live.delete(v); io && io.unobserve(pre); pre.remove(); },
    };
  }

  /* ---------- tiny SDF toolkit (scalars only: no allocations in the hot path) ---------- */
  const len2 = (x, y) => Math.sqrt(x * x + y * y), len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, k) => a + (b - a) * k;
  function smin(a, b, k) { const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); }
  function cyl(x, y, z, r, h, round) { const dx = len2(x, z) - r + round, dy = Math.abs(y) - h + round; return Math.min(Math.max(dx, dy), 0) + len2(Math.max(dx, 0), Math.max(dy, 0)) - round; }
  function ell(x, y, z, a, b, c) { const k0 = len3(x / a, y / b, z / c), k1 = len3(x / (a * a), y / (b * b), z / (c * c)); return k0 * (k0 - 1) / k1; }
  function cap(x, y, z, ax, ay, az, bx, by, bz, r) {
    const px = x - ax, py = y - ay, pz = z - az, bax = bx - ax, bay = by - ay, baz = bz - az;
    const h = clamp((px * bax + py * bay + pz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
    return len3(px - bax * h, py - bay * h, pz - baz * h) - r;
  }
  function box(x, y, z, a, b, c) { const qx = Math.abs(x) - a, qy = Math.abs(y) - b, qz = Math.abs(z) - c; return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, Math.max(qy, qz)), 0); }
  function torusZ(x, y, z, R, r) { return len2(len2(x, y) - R, z) - r; } // ring facing the camera

  /* ---------- Rollito, a roll of bamboo paper with a sprout, in 3D ---------- */
  function rollito(opts = {}) {
    const S = {
      mood: "idle", since: 0, yaw: 0, yawV: 0, look: [0, 0], lookT: [0, 0], blink: 0, nextBlink: 2, spin: 0, drag: 0,
      progress: 0, fx: [], pad: opts.pad !== false,
    };
    let MAT = 0, A = {};
    // pose for this frame (all angles in radians)
    function pose(t) {
      const m = S.mood, k = t - S.since;
      const p = { bob: Math.sin(t * 2.1) * .025, armL: -1.1, armR: -1.1, tilt: 0, squash: 1, eyesY: 1, look: S.look, jump: 0, prop: null, shake: 0, mouth: .5, leaf: Math.sin(t * 1.7) * .25 };
      if (m === "wave") { p.armR = 1.1 + Math.sin(t * 9) * .45; p.mouth = 1; p.tilt = Math.sin(t * 3) * .05; }
      if (m === "write" || m === "note") { p.prop = "pad"; p.armL = -.35; p.armR = -.25 + Math.sin(t * 14) * .08; p.look = [.25, -.5]; p.mouth = .6; }
      if (m === "read") { p.prop = "book"; p.armL = -.3; p.armR = -.3; p.look = [Math.sin(t * 1.3) * .5, -.45]; }
      if (m === "think") { p.armR = .2; p.look = [.4, .6]; p.mouth = .2; p.tilt = .08; }
      if (m === "search") { p.prop = "lens"; p.armR = .05; p.look = [.6, 0]; p.tilt = Math.sin(t * 1.5) * .05; }
      if (m === "work") { p.prop = "gear"; p.armL = -.6 + Math.sin(t * 10) * .25; p.armR = -.6 - Math.sin(t * 10) * .25; p.bob += Math.abs(Math.sin(t * 10)) * .03; }
      if (m === "celebrate") { p.jump = Math.abs(Math.sin(t * 6)) * .22; p.armL = 1.3; p.armR = 1.3; p.mouth = 1; p.squash = 1 + Math.sin(t * 12) * .05; }
      if (m === "alert") { p.shake = Math.sin(t * 40) * .03; p.armL = .9; p.armR = .9; p.eyesY = 1.25; p.mouth = 0; }
      if (m === "sleep") { p.eyesY = .12; p.tilt = .16; p.bob = Math.sin(t * .9) * .03; p.armL = -1.35; p.armR = -1.35; p.leaf = .35 + Math.sin(t * .8) * .1; p.mouth = .3; }
      if (m === "file") { p.prop = "pad"; p.armR = .3 + Math.min(1, k * 2) * .9; p.armL = -.35; p.mouth = 1; }
      if (S.blink > 0 && m !== "sleep") p.eyesY *= .12;
      return p;
    }
    function sdf(x, y, z) {
      // whole-body transform
      y -= A.bob + A.jump; x -= A.shake;
      const cy = Math.cos(A.yaw), sy = Math.sin(A.yaw);
      let rx = cy * x - sy * z, rz = sy * x + cy * z, ry = y;
      const ct = Math.cos(A.tilt), st = Math.sin(A.tilt);
      const tx = ct * rx + st * ry; ry = -st * rx + ct * ry; rx = tx;
      ry /= A.squash;
      x = rx; y = ry; z = rz;
      // body: rounded cylinder, hollow core on top, paper layers on the rim
      let d = cyl(x, y, z, .5 + .035 * Math.cos(y * 2.4), .6, .07);
      d = Math.max(d, -cyl(x, y - .62, z, .16, .14, .01));
      MAT = 1;
      // a loose sheet on the front
      const sheet = box(x - .2, y + .18, z - .49 - Math.sin(y * 6 + A.t * 2) * .012, .13, .4, .008);
      if (sheet < d) { d = sheet; MAT = 2; }
      // eyes and mouth (dark)
      const ex = .18, eyY = .17 + A.look[1] * .03, exo = A.look[0] * .045;
      const e1 = ell(x - ex - exo, y - eyY, z - .48, .085, .11 * A.eyesY + .006, .06), e2 = ell(x + ex - exo, y - eyY, z - .48, .085, .11 * A.eyesY + .006, .06);
      const eye = Math.min(e1, e2);
      if (eye < d + .01) { d = Math.min(d, eye); MAT = 3; }
      const mc = A.mouth, mw = .07;
      const mouth = Math.min(cap(x, y, z, -mw, .02 + mc * .02, .5, 0, -.005 - mc * .015, .505, .018), cap(x, y, z, mw, .02 + mc * .02, .5, 0, -.005 - mc * .015, .505, .018));
      if (mouth < d + .005) { d = Math.min(d, mouth); MAT = 3; }
      // sprout: stem and two leaves that sway
      const stem = cap(x, y, z, 0, .6, 0, Math.sin(A.leaf) * .05, .86, 0, .028);
      if (stem < d) { d = stem; MAT = 4; }
      const lc = Math.cos(.7 + A.leaf), ls = Math.sin(.7 + A.leaf);
      let lx = x - .13, ly = y - .9; let qx = lc * lx + ls * ly, qy = -ls * lx + lc * ly;
      const l1 = ell(qx, qy, z, .15, .045, .075);
      const lc2 = Math.cos(-.7 + A.leaf), ls2 = Math.sin(-.7 + A.leaf);
      lx = x + .13; ly = y - .92; qx = lc2 * lx + ls2 * ly; qy = -ls2 * lx + lc2 * ly;
      const l2 = ell(qx, qy, z, .15, .045, .075);
      const leaf = Math.min(l1, l2);
      if (leaf < d) { d = leaf; MAT = 4; }
      // arms and legs
      const hl = [-.5 - Math.cos(A.armL) * .3, .02 + Math.sin(A.armL) * .3, .05], hr = [.5 + Math.cos(A.armR) * .3, .02 + Math.sin(A.armR) * .3, .05];
      if (A.prop === "pad" || A.prop === "book") { hl[2] = hr[2] = .42; hl[0] = -.28; hr[0] = .3 + Math.sin(A.t * 14) * .06; hl[1] = hr[1] = -.12; }
      if (A.prop === "lens") { hr[0] = .55; hr[1] = .12; hr[2] = .35; }
      const limbs = Math.min(
        cap(x, y, z, -.46, .02, 0, hl[0], hl[1], hl[2], .05), cap(x, y, z, .46, .02, 0, hr[0], hr[1], hr[2], .05),
        cap(x, y, z, -.2, -.6, 0, -.22, -.86, .02, .065), cap(x, y, z, .2, -.6, 0, .22, -.86, .02, .065),
        ell(x + .22, y + .9, z - .06, .11, .05, .13), ell(x - .22, y + .9, z - .06, .11, .05, .13));
      if (limbs < d) { d = smin(d, limbs, .03); MAT = limbs < d + .02 ? 5 : MAT; }
      // props
      if (A.prop === "pad") {
        const pad = box(x - .02, y + .22, z - .62, .26, .2, .012);
        if (pad < d) { d = pad; MAT = 6; }
        const pen = cap(x, y, z, hr[0], hr[1] + .02, .64, hr[0] + .12, hr[1] + .2, .66, .018);
        if (pen < d) { d = pen; MAT = 5; }
      } else if (A.prop === "book") {
        const c = Math.cos(.45), s = Math.sin(.45);
        let bx = x + .13, bz = z - .6, px1 = c * bx - s * bz, pz1 = s * bx + c * bz;
        const p1 = box(px1, y + .2, pz1, .15, .2, .012);
        bx = x - .13; px1 = c * bx + s * bz; pz1 = -s * bx + c * bz;
        const p2 = box(px1, y + .2, pz1, .15, .2, .012);
        const b = Math.min(p1, p2);
        if (b < d) { d = b; MAT = 6; }
      } else if (A.prop === "lens") {
        const ring = torusZ(x - .66, y - .3, z - .45, .15, .028), handle = cap(x, y, z, .58, .17, .45, .5, .05, .42, .03);
        const l = Math.min(ring, handle);
        if (l < d) { d = l; MAT = 5; }
      } else if (A.prop === "gear") {
        const gx = x - .62, gy = y - .78, gz = z, a = A.t * 2.2, c = Math.cos(a), s = Math.sin(a);
        const ux = c * gx - s * gy, uy = s * gx + c * gy;
        let g = torusZ(ux, uy, gz, .16, .045);
        const ang = Math.atan2(uy, ux), seg = Math.PI / 4, aa = Math.round(ang / seg) * seg;
        const tcx = Math.cos(aa), tsy = Math.sin(aa), vx = tcx * ux + tsy * uy - .22, vy = -tsy * ux + tcx * uy;
        g = Math.min(g, box(vx, vy, gz, .045, .035, .035));
        if (g < d) { d = g; MAT = 5; }
      }
      return d;
    }
    function shade(nx, ny, nz, mat, hx, hy, hz) {
      // key light from the upper left, cool fill from the right, rim light from behind
      const diff = Math.max(0, nx * -.45 + ny * .45 + nz * .77), fill = Math.max(0, nx * .7 + ny * .1 + nz * .7) * .22;
      const spec = Math.pow(Math.max(0, nx * -.33 + ny * .31 + nz * .89), 36);
      const rim = Math.pow(1 - Math.max(0, nz), 2.4);
      let alb = .9;
      if (mat === 1) {
        const r = len2(hx, hz), a = Math.atan2(hz, hx);
        if (hy > .52 && r < .47) alb = .45 + .4 * (Math.sin(r * 110 + a * .5) * .5 + .5); // the rolled layers on top
        else {
          // quilted bamboo paper: diamond emboss, plus a perforation line every sheet
          const u = a * 3.2, w = hy * 7;
          alb = .8 + .16 * Math.abs(Math.sin(u + w) * Math.sin(u - w));
          if (Math.abs(((hy + .6) % .4) - .2) < .012 && (Math.sin(a * 40) > 0)) alb = .35;
        }
      }
      if (mat === 2) alb = .96 - .25 * (Math.abs(((hy + .5) % .2) - .1) < .008 ? 1 : 0);
      if (mat === 3) return .03 + spec * .95;                   // eyes and mouth: dark, glossy
      if (mat === 4) alb = .62 + .2 * Math.sin(hx * 40) * Math.sin(hy * 30); // leaf veins
      if (mat === 5) alb = .58;
      if (mat === 6) { alb = 1; if (A.prop === "pad" && Math.abs(Math.sin((hy + .22) * 60)) > .9 && hx < -.2 + S.progress * .44) alb = .22; }
      const ao = clamp(.55 + hy * .5, .45, 1); // darker toward the feet
      return clamp(alb * (.12 + diff * .8 + fill) * ao + rim * .3 * alb + spec * .5, 0, 1);
    }
    // per-size scratch buffers: hit material, screen normal, depth
    let MATS = null, NX = null, NY = null, DEP = null, size = 0;
    const EDGE = (nx, ny) => {
      const a = Math.atan2(ny, nx) * 180 / Math.PI; // screen-space normal angle
      if (a > 67.5 && a <= 112.5) return "_";
      if (a < -67.5 && a >= -112.5) return "-";
      if (a > 22.5 && a <= 67.5) return "/";
      if (a > 112.5 && a <= 157.5) return "\\";
      if (a < -22.5 && a >= -67.5) return "\\";
      if (a < -112.5 && a >= -157.5) return "/";
      return "|";
    };
    const scene = {
      state: S,
      /* asleep he only breathes and drifts Zs, idle he bobs and blinks: 10 and 20 fps (a spin, a drag or a mood gets 30) */
      fps() { return S.drag || Math.abs(S.yawV) > .002 ? 30 : S.mood === "sleep" ? 10 : S.mood === "idle" ? 20 : 30; },
      mood(m, t) { S.mood = m; S.since = t ?? S.now ?? 0; if (m === "write" || m === "note" || m === "file") S.progress = m === "file" ? 1 : 0; },
      lookAt(x, y) { S.lookT = [clamp(x, -1, 1), clamp(y, -1, 1)]; },
      drag(dx) { S.yawV += dx * .004; S.drag = 2; },
      burst(text) { S.burst = { text, t: S.now || 0 }; },
      render(buf, cols, rows, t, gly) {
        S.now = t;
        A.t = t;
        if (size !== cols * rows) { size = cols * rows; MATS = new Uint8Array(size); NX = new Float32Array(size); NY = new Float32Array(size); DEP = new Float32Array(size); }
        MATS.fill(0);
        // idle life: blink, look around, gentle turn; drag spins with inertia
        if (t > S.nextBlink) { S.blink = .12; S.nextBlink = t + 2.2 + Math.random() * 3.4; }
        S.blink = Math.max(0, S.blink - .033);
        S.look[0] += (S.lookT[0] - S.look[0]) * .12; S.look[1] += (S.lookT[1] - S.look[1]) * .12;
        S.yawV *= .94; S.spin += S.yawV;
        S.drag = Math.max(0, S.drag - .033);
        if (!S.drag) S.spin *= .985;
        if (S.mood === "write" || S.mood === "note") S.progress = Math.min(1, S.progress + .012);
        Object.assign(A, pose(t));
        A.yaw = S.spin + Math.sin(t * .45) * .32 + S.look[0] * .35;
        // camera: orthographic, pitched down so the rolled top shows; cells are about twice as tall as wide
        const aspect = .55, W = 2.35, Hh = W * rows / (cols * aspect), pitch = .3;
        const cp = Math.cos(pitch), sp = Math.sin(pitch), dy = -sp, dz = -cp;
        const yTop = 1.3 + A.jump + A.bob, ext = A.prop === "lens" || A.prop === "gear" ? 1.02 : .92;
        for (let r = 0; r < rows; r++) {
          const vy = (.5 - (r + .5) / rows) * Hh + .05;
          for (let c = 0; c < cols; c++) {
            const vx = ((c + .5) / cols - .5) * W, k = r * cols + c;
            const ox = vx, oy = vy * cp + 3 * sp, oz = -vy * sp + 3 * cp;
            let hit = false, tt = 1.7;
            // only march rays that can reach the character's bounding box
            if (Math.abs(vx) < ext && vy > -1.25 && vy < yTop) {
              for (let i = 0; i < 44; i++) {
                const d = sdf(ox, oy + dy * tt, oz + dz * tt);
                if (d < .004) { hit = true; break; }
                tt += d;
                if (tt > 4.4) break;
              }
            }
            if (hit) {
              const py = oy + dy * tt, pz = oz + dz * tt, e = .005;
              sdf(ox, py, pz); const mat = MAT;
              const n1 = sdf(ox + e, py - e, pz - e), n2 = sdf(ox - e, py - e, pz + e), n3 = sdf(ox - e, py + e, pz - e), n4 = sdf(ox + e, py + e, pz + e);
              let nx = n1 - n2 - n3 + n4, ny = -n1 - n2 + n3 + n4, nz = -n1 + n2 - n3 + n4;
              const nl = len3(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
              buf[k] = shade(nx, ny, nz, mat, ox, py - A.bob - A.jump, pz);
              MATS[k] = mat; NX[k] = nx; NY[k] = ny * cp - nz * sp; DEP[k] = tt;
            } else {
              // ground: soft contact shadow and a faint dotted floor that fades out
              const ty = (-.97 - oy) / dy;
              if (ty > 0) {
                const fx = ox, fz = oz + dz * ty, rr = len2(fx / .62, (fz - .05) / .62);
                if (rr < 1) buf[k] = (.1 + .16 * (1 - rr)) * (1 - A.jump * 1.8);
                else if (rr < 1.55 && (c * 7 + r * 3) % 6 === 0) gly[k] = ".";
              }
            }
          }
        }
        // contours: silhouette and material borders drawn with / \ | _ - like hand-made ASCII art
        for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
          const k = r * cols + c, m = MATS[k]; if (!m || m === 3) continue;
          const up = MATS[k - cols], dn = MATS[k + cols], lf = MATS[k - 1], rt = MATS[k + 1];
          const sil = !up || !dn || !lf || !rt;
          const cut = !sil && (Math.abs(DEP[k] - DEP[k - 1]) > .35 || Math.abs(DEP[k] - DEP[k + 1]) > .35);
          const border = !sil && ((up && up !== m && up !== 3) || (lf && lf !== m && lf !== 3));
          if (sil || cut || border) gly[k] = EDGE(NX[k], NY[k]);
        }
        // eyes: a highlight that follows the gaze
        for (let k = 0; k < size; k++) if (MATS[k] === 3) gly[k] = buf[k] > .45 ? "'" : " ";
        // 2D effects drawn as text over the render
        const over = [], toCol = x => (x / W + .5) * cols, toRow = y => (.5 - (y - .05) / Hh) * rows;
        const kk = t - S.since;
        if (S.mood === "sleep") { const z = (t * .5) % 1; over.push([toCol(.5 + z * .35), toRow(.95 + z * .55), z > .5 ? "Z" : "z"], [toCol(.72 + z * .2), toRow(1.25 + z * .3), z > .3 ? "z" : ""]); }
        if (S.mood === "alert") over.push([toCol(.6), toRow(1.15 + Math.abs(Math.sin(t * 8)) * .08), "(!)"]);
        if (S.mood === "think") over.push([toCol(.5), toRow(1.08), ".".repeat(1 + ((t * 2.5) | 0) % 3)], [toCol(.72), toRow(1.3), "( ? )"]);
        if (S.mood === "celebrate") for (let i = 0; i < 22; i++) { const a = i * 2.39996, f = ((t * .7 + i * .11) % 1); over.push([toCol(Math.cos(a) * (.3 + f * 1)), toRow(.7 + Math.sin(a) * .25 + f * 1.3 - f * f * 1.8), "*+.o'`~^"[i % 8]]); }
        if (S.mood === "file" && kk < 1.6) { const f = Math.min(1, kk / 1.2); over.push([toCol(.4 + f * .75), toRow(.15 + Math.sin(f * Math.PI) * .7), f < 1 ? "[=]" : ""]); }
        if (S.mood === "work") over.push([toCol(-.95), toRow(.95), ["[|]", "[/]", "[-]", "[\\]"][((t * 8) | 0) % 4]]);
        if (S.burst && t - S.burst.t < 2) { const f = (t - S.burst.t) / 2; over.push([toCol(.3), toRow(1.05 + f * .45), f < .85 ? S.burst.text : ""]); }
        return over;
      },
    };
    return scene;
  }

  /* ---------- a field of drifting memory nodes and their links (2D), for backgrounds ---------- */
  function field(o = {}) {
    const N = o.nodes || 11, seed = [...Array(N)].map((_, i) => [Math.sin(i * 12.9898) * .5 + .5, Math.sin(i * 78.233) * .5 + .5, .3 + (i % 5) * .13, i * 1.7]);
    let SC = null, CR = null;
    return {
      render(buf, cols, rows, t) {
        const pts = seed.map(([x, y, s, ph]) => [(x + Math.sin(t * s * .3 + ph) * .08) * cols, (y + Math.cos(t * s * .25 + ph) * .12) * rows]);
        const asp = .5;
        // faint wave: sin(col) * cos(row) is separable, so one sin per column and one cos per row instead of per cell
        if (!SC || SC.length !== cols) SC = new Float32Array(cols);
        if (!CR || CR.length !== rows) CR = new Float32Array(rows);
        for (let c = 0; c < cols; c++) SC[c] = Math.sin(c * .35 + t * 1.3);
        for (let r = 0; r < rows; r++) CR[r] = Math.cos(r * .6 - t);
        for (let r = 0; r < rows; r++) { const cr = CR[r], o = r * cols; for (let c = 0; c < cols; c++) buf[o + c] = .03 * (SC[c] * cr + 1); }
        // node glows: exp(-d²/9) is below 0.0005 past 8.3 cells, so only the box around each node is touched
        for (let i = 0; i < N; i++) {
          const px = pts[i][0], py = pts[i][1];
          for (let r = Math.max(0, Math.floor(py - 4.2)); r <= Math.min(rows - 1, Math.ceil(py + 4.2)); r++) {
            const dy = (r - py) / asp, dy2 = dy * dy, o = r * cols;
            for (let c = Math.max(0, Math.floor(px - 8.3)); c <= Math.min(cols - 1, Math.ceil(px + 8.3)); c++) {
              const dx = c - px; buf[o + c] += Math.exp(-(dx * dx + dy2) / 9) * .9;
            }
          }
        }
        for (let k = 0; k < buf.length; k++) if (buf[k] > 1) buf[k] = 1;
        // links between close nodes, pulsing
        for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
          const [ax, ay] = pts[i], [bx, by] = pts[j], dist = len2(ax - bx, (ay - by) / asp);
          if (dist > cols * .32) continue;
          const steps = dist | 0, pulse = (t * .5 + i * .17) % 1;
          for (let s = 0; s <= steps; s++) {
            const f = s / (steps || 1), c = Math.round(ax + (bx - ax) * f), r = Math.round(ay + (by - ay) * f);
            if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
            const k = r * cols + c, glow = Math.abs(f - pulse) < .06 ? .75 : .22;
            buf[k] = Math.max(buf[k], glow * (1 - dist / (cols * .32)) + .08);
          }
        }
      },
    };
  }

  /* ---------- any text as an ASCII logotype: rendered on a canvas, sampled per cell, with a reveal and a moving shine ---------- */
  function text(str, o = {}) {
    let mask = null, mc = 0, mr = 0;
    function build(cols, rows) {
      const S = 6, cv = document.createElement("canvas"), W = cols * S, H = rows * S * 1.9;
      cv.width = W; cv.height = H;
      const g = cv.getContext("2d", { willReadFrequently: true });
      let fs = H * .92;
      g.font = `${o.weight || 900} ${fs}px ${o.font || '"Arial Black","Segoe UI Black","Segoe UI",Impact,system-ui,sans-serif'}`;
      const w = g.measureText(str).width; if (w > W * .98) { fs *= W * .98 / w; g.font = g.font.replace(/[\d.]+px/, fs + "px"); }
      g.fillStyle = "#fff"; g.textBaseline = "middle"; g.textAlign = o.align === "left" ? "left" : "center";
      g.fillText(str, o.align === "left" ? 2 : W / 2, H * .54);
      const px = g.getImageData(0, 0, W, H).data;
      mask = new Float32Array(cols * rows); mc = cols; mr = rows;
      const ch = H / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        let a = 0, n = 0;
        for (let y = r * ch + 1; y < (r + 1) * ch; y += 2) for (let x = c * S + 1; x < (c + 1) * S; x += 2) { a += px[((y | 0) * W + (x | 0)) * 4 + 3]; n++; }
        mask[r * cols + c] = a / (n * 255);
      }
    }
    const seed = [];
    let tNow = 0;
    return {
      fps() { return tNow < 2 ? 30 : 20; }, // the reveal needs 30 fps; afterwards only the shine moves
      render(buf, cols, rows, t, gly) {
        tNow = t;
        if (!mask || mc !== cols || mr !== rows) build(cols, rows);
        const reveal = o.reveal === false ? 9 : t / 1.1;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const k = r * cols + c, m = mask[k]; if (m < .32) continue;
          const delay = ((seed[k] ??= Math.random()) * .6) + c / cols * .4;
          if (reveal < delay) continue;
          if (reveal < delay + .12) { gly[k] = "!#$%&*+=?@"[(Math.random() * 10) | 0]; continue; }
          const shine = Math.max(0, 1 - Math.abs(((c - r * 1.6) / cols) - ((t * .18) % 1.6 - .3)) * 9);
          const up = (mask[k - cols] || 0) < .32, dn = (mask[k + cols] || 0) < .32;
          buf[k] = .8 + shine * .2;
          gly[k] = shine > .35 ? "@" : up ? "_" : dn ? "=" : m > .7 ? "#" : "+";
        }
      },
    };
  }

  /* ---------- the living background: memory nodes drift, the pointer glows, clicks send ripples ---------- */
  function ambient() {
    const base = field({ nodes: 9 }), P = { x: -99, y: -99, rings: [], moved: 0 };
    return {
      /* a background drifts slowly: 12 fps while the pointer or a ripple is live, 6 when idle, 3 when the window is not focused */
      fps() { if (!attentive()) return 3; return P.rings.length || performance.now() - P.moved < 1500 ? 20 : 8; },
      pointer(cx, cy) { P.x = cx; P.y = cy; P.moved = performance.now(); },
      ripple(cx, cy, t) { P.rings.push([cx, cy, t]); if (P.rings.length > 6) P.rings.shift(); },
      render(buf, cols, rows, t, gly) {
        base.render(buf, cols, rows, t, gly);
        for (let k = 0; k < buf.length; k++) buf[k] *= .55;
        const R = 7;
        for (let r = Math.max(0, (P.y - R) | 0); r < Math.min(rows, P.y + R); r++)
          for (let c = Math.max(0, (P.x - R * 2) | 0); c < Math.min(cols, P.x + R * 2); c++) {
            const dx = (c - P.x) / 2, dy = r - P.y, d = dx * dx + dy * dy;
            buf[r * cols + c] = Math.min(1, buf[r * cols + c] + Math.exp(-d / 10) * .75);
          }
        P.rings = P.rings.filter(([, , t0]) => t - t0 < 1.6);
        for (const [cx, cy, t0] of P.rings) {
          const age = t - t0, rad = age * 26, w = 1.3, fade = 1 - age / 1.6;
          for (let r = Math.max(0, (cy - rad - 2) | 0); r < Math.min(rows, cy + rad + 2); r++)
            for (let c = Math.max(0, (cx - rad * 2 - 3) | 0); c < Math.min(cols, cx + rad * 2 + 3); c++) {
              const d = Math.sqrt(((c - cx) / 2) ** 2 + (r - cy) ** 2);
              if (Math.abs(d - rad) < w) buf[r * cols + c] = Math.max(buf[r * cols + c], .85 * fade);
            }
        }
      },
    };
  }

  /* ---------- decode effect: text resolves out of random glyphs ---------- */
  const GL = "!<>-_\\/[]{}=+*^?#%&@01";
  function scramble(el, finalText, ms = 650) {
    if (!el) return;
    finalText = finalText ?? el.textContent;
    if ((root.dataset.motion || "full") !== "full") { el.textContent = finalText; return; }
    const t0 = performance.now(), n = finalText.length, at = [...finalText].map((_, i) => (i / n) * .6 + Math.random() * .4);
    clearInterval(el._scr);
    el._scr = setInterval(() => {
      const k = (performance.now() - t0) / ms;
      if (k >= 1) { clearInterval(el._scr); el.textContent = finalText; return; }
      el.textContent = [...finalText].map((ch, i) => ch === " " || k > at[i] ? ch : GL[(Math.random() * GL.length) | 0]).join("");
    }, 30);
  }

  /* ---------- dissolve: a wave of glyphs sweeps over an element, the content changes underneath ---------- */
  function wipe(target, swap, ms = 420) {
    if ((root.dataset.motion || "full") !== "full" || !target) { swap && swap(); return; }
    const rc = target.getBoundingClientRect(), pre = document.createElement("pre");
    pre.className = "ascii-wipe"; pre.setAttribute("aria-hidden", "true");
    Object.assign(pre.style, { left: rc.left + "px", top: rc.top + "px", width: rc.width + "px", height: rc.height + "px" });
    document.body.appendChild(pre);
    const cols = Math.ceil(rc.width / 8), rows = Math.ceil(rc.height / 15), R = ramp(), t0 = performance.now();
    let swapped = false;
    (function frame() {
      const k = (performance.now() - t0) / ms;
      if (k >= .5 && !swapped) { swapped = true; swap && swap(); }
      if (k >= 1) { pre.remove(); return; }
      const out = [];
      for (let r = 0; r < rows; r++) {
        let s = "";
        for (let c = 0; c < cols; c++) {
          const front = (c / cols) * .55 + (r / rows) * .25, a = k < .5 ? k * 2 - front : 1 - ((k - .5) * 2 - front);
          s += a <= 0 ? " " : R[Math.min(R.length - 1, 1 + ((a * 2 + Math.random() * .4) * (R.length - 1)) | 0)];
        }
        out.push(s);
      }
      pre.textContent = out.join("\n");
      requestAnimationFrame(frame);
    })();
  }

  window.Ascii = { mount, rollito, field, text, ambient, scramble, wipe, sleep, attentive, RAMPS };
})();
