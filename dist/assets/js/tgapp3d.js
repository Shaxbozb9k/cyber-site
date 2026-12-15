// 3D-сцена мини-приложения владельца (/app): вращающийся щит. Чистый WebGL, без библиотек (файл маленький, внешних скриптов нет).
// Подключается из tgapp.js: window.CZ3D.mount(canvas, { accent: [r, g, b], onFail }) возвращает { destroy } или null (WebGL недоступен).
// Бережём батарею: не больше 30 кадров в секунду, пауза когда сцена не видна или вкладка в фоне, DPR не выше 2.
(() => {
  "use strict";

  // ---------- геометрия: выпуклый контур щита, выдавленный на глубину ----------
  const SHIELD = [[-0.85, 1.0], [0.85, 1.0], [0.9, 0.55], [0.82, 0], [0.6, -0.5], [0.3, -0.9], [0, -1.2], [-0.3, -0.9], [-0.6, -0.5], [-0.82, 0], [-0.9, 0.55]];
  const circle = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => { const a = -(i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const scale = (pts, k, dx, dy) => pts.map(([x, y]) => [x * k + dx, y * k + dy]);

  // Призма из выпуклого контура (обход по часовой стрелке): передняя и задняя грани веером, боковые стенки со сглаженными нормалями.
  function prism(out, pts, z0, z1, rgb) {
    const n = pts.length;
    let cx = 0, cy = 0;
    pts.forEach(([x, y]) => { cx += x / n; cy += y / n; });
    const push = (x, y, z, nx, ny, nz) => out.push(x, y, z, nx, ny, nz, rgb[0], rgb[1], rgb[2]);
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      push(cx, cy, z1, 0, 0, 1); push(a[0], a[1], z1, 0, 0, 1); push(b[0], b[1], z1, 0, 0, 1);
      push(cx, cy, z0, 0, 0, -1); push(b[0], b[1], z0, 0, 0, -1); push(a[0], a[1], z0, 0, 0, -1);
    }
    const nrm = pts.map((p, i) => {
      const q = pts[(i + n - 1) % n], r = pts[(i + 1) % n];
      const e = (u, v) => { const dx = v[0] - u[0], dy = v[1] - u[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; }; // наружу при обходе по часовой
      const n1 = e(q, p), n2 = e(p, r), sx = n1[0] + n2[0], sy = n1[1] + n2[1], l = Math.hypot(sx, sy) || 1;
      return [sx / l, sy / l];
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = pts[i], b = pts[j], na = nrm[i], nb = nrm[j];
      push(a[0], a[1], z1, na[0], na[1], 0); push(b[0], b[1], z1, nb[0], nb[1], 0); push(b[0], b[1], z0, nb[0], nb[1], 0);
      push(a[0], a[1], z1, na[0], na[1], 0); push(b[0], b[1], z0, nb[0], nb[1], 0); push(a[0], a[1], z0, na[0], na[1], 0);
    }
  }

  function buildMesh(accent) {
    const out = [], d = 0.32;
    prism(out, SHIELD, -d, d, [0.16, 0.17, 0.17]);                                   // корпус
    prism(out, scale(SHIELD, 0.74, 0, 0.04), d - 0.01, d + 0.1, accent);                // пластина цвета акцента
    prism(out, circle(0, 0.2, 0.16, 28), d + 0.09, d + 0.17, [0.06, 0.07, 0.06]);       // замочная скважина: круг
    prism(out, [[-0.07, 0.12], [0.07, 0.12], [0.11, -0.3], [-0.11, -0.3]], d + 0.09, d + 0.17, [0.06, 0.07, 0.06]); // и прорезь
    return new Float32Array(out);
  }

  // ---------- матрицы (по столбцам, как ждёт WebGL) ----------
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); };
  const trans = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };

  const VS = `attribute vec3 p; attribute vec3 n; attribute vec3 c;
uniform mat4 mvp; uniform mat4 rot; varying vec3 vn; varying vec3 vc;
void main() { vn = (rot * vec4(n, 0.0)).xyz; vc = c; gl_Position = mvp * vec4(p, 1.0); }`;
  const FS = `precision mediump float; varying vec3 vn; varying vec3 vc; uniform vec3 accent;
void main() {
  vec3 N = normalize(vn);
  vec3 L = normalize(vec3(-0.5, 0.7, 0.8));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float diff = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 36.0) * 0.55;
  float rim = pow(1.0 - max(N.z, 0.0), 2.5) * 0.35;
  vec3 col = vc * (0.34 + 0.8 * diff) + vec3(spec) + accent * rim;
  gl_FragColor = vec4(col, 1.0);
}`;

  function mount(canvas, opts) {
    opts = opts || {};
    let gl = null;
    try { gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power" }); } catch (_) { gl = null; }
    if (!gl) return null;

    const compile = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null; };
    const vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);

    const mesh = buildMesh(opts.accent || [0.84, 0.08, 0.04]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    const stride = 36;
    [["p", 0], ["n", 12], ["c", 24]].forEach(([name, off]) => {
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, stride, off);
    });
    const uMvp = gl.getUniformLocation(prog, "mvp"), uRot = gl.getUniformLocation(prog, "rot"), uAcc = gl.getUniformLocation(prog, "accent");
    gl.uniform3fv(uAcc, opts.accent || [0.84, 0.08, 0.04]);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);

    // Состояние вращения: автоповорот + то, что накрутил палец (с инерцией).
    let yaw = -0.5, pitch = 0.12, vYaw = 0, drag = null, running = true, inView = true, raf = 0, last = 0, dead = false;
    const count = mesh.length / 9;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function draw() {
      resize();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const rot = mul(rotX(pitch), rotY(yaw));
      const mvp = mul(persp(0.62, canvas.width / canvas.height, 1, 20), mul(trans(0, 0, -5.6), rot));
      gl.uniformMatrix4fv(uMvp, false, mvp);
      gl.uniformMatrix4fv(uRot, false, rot);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }

    function frame(t) {
      raf = 0;
      if (dead || !running || !inView) return;
      raf = requestAnimationFrame(frame);
      if (t - last < 33) return;                 // не больше ~30 кадров в секунду
      const dt = Math.min(0.1, (t - last) / 1000 || 0.033);
      last = t;
      if (!drag) { yaw += (0.5 + vYaw) * dt; vYaw *= Math.pow(0.12, dt); }   // автоповорот; инерция после броска гаснет
      pitch += (0.12 - pitch) * Math.min(1, dt * 2);                          // наклон мягко возвращается
      draw();
    }
    const kick = () => { if (!raf && !dead && running && inView) { last = 0; raf = requestAnimationFrame(frame); } };

    // Палец или мышь вертят щит. Вертикальная прокрутка страницы остаётся (touch-action: pan-y в CSS).
    const down = (e) => { drag = { x: e.clientX, y: e.clientY }; vYaw = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* не критично */ } };
    const move = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      yaw += dx * 0.012; vYaw = dx * 0.35;
      pitch = Math.max(-0.6, Math.min(0.6, pitch + dy * 0.008));
    };
    const up = () => { drag = null; };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);

    const onVis = () => { running = !document.hidden; if (running) kick(); };
    document.addEventListener("visibilitychange", onVis);
    let io = null;
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((es) => { inView = es.some((x) => x.isIntersecting); if (inView) kick(); });
      io.observe(canvas);
    }
    let ro = null;
    if ("ResizeObserver" in window) { ro = new ResizeObserver(() => { if (!raf) draw(); }); ro.observe(canvas); }
    const lost = (e) => { e.preventDefault(); destroy(); if (typeof opts.onFail === "function") opts.onFail(); };
    canvas.addEventListener("webglcontextlost", lost);

    function destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("webglcontextlost", lost);
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      try { const ext = gl.getExtension("WEBGL_lose_context"); if (ext) ext.loseContext(); } catch (_) { /* не критично */ }
    }

    draw();
    kick();
    return { destroy };
  }

  window.CZ3D = { mount };
})();
