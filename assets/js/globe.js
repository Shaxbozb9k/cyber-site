// Крутящийся глобус в шапке CYPHERN. Обычный canvas 2D без библиотек; точки суши берутся из land.js.
(() => {
  const canvas = document.getElementById("cy-globe");
  if (!canvas || !window.CZLand) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const RAD = Math.PI / 180;
  const TAU = Math.PI * 2;
  // точка на единичной сфере: x вправо, y вверх, z на зрителя
  const vec = (lat, lon) => {
    const a = lat * RAD, b = lon * RAD;
    return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
  };
  const dots = [];
  for (let i = 0; i < window.CZLand.length; i += 2) dots.push(vec(window.CZLand[i] / 10, window.CZLand[i + 1] / 10));

  // Точки и дуги строятся только по данным /api/public/threats: выдуманных атак на шаре нет.
  let nodes = [], arcs = [];
  const arc = (a, b) => {
    const angle = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    if (angle < 0.01) return null; // атака внутри одной страны: хватает точки
    const points = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const p = Math.sin((1 - t) * angle) / Math.sin(angle), q = Math.sin(t * angle) / Math.sin(angle);
      const lift = 1 + 0.22 * angle / Math.PI * Math.sin(Math.PI * t) + 0.01; // дуга приподнята над поверхностью
      points.push([0, 1, 2].map((k) => (a[k] * p + b[k] * q) * lift));
    }
    return points;
  };

  const tr = (x) => (window.CZtr ? window.CZtr(x) : x);
  const feed = document.getElementById("cy-feed");
  const place = (code) => {
    const at = window.CZCountries && window.CZCountries[code];
    return at ? vec(at[0], at[1]) : null;
  };
  let names = null;
  try { names = new Intl.DisplayNames([window.CZLang || "ru"], { type: "region" }); } catch (_) { /* покажем код страны */ }
  const own = window.CZLang === "uz" ? window.CZCountriesUz : null;
  const country = (code) => (own && own[code]) || (names && names.of(code)) || code;

  function show(data) {
    const max = Math.max(...data.items.map((x) => x.value));
    nodes = []; arcs = [];
    const seen = new Set();
    for (const item of data.items) {
      const from = place(item.from), to = item.to ? place(item.to) : null;
      if (from && !seen.has(item.from)) { seen.add(item.from); nodes.push({ at: from, weight: item.value / max }); }
      const line = from && to ? arc(from, to) : null;
      if (line) arcs.push(line);
    }
    if (!feed) return;
    const row = (text, cls) => { const el = document.createElement("li"); el.textContent = text; if (cls) el.className = cls; return el; };
    const head = data.unit === "percent" ? tr("Атаки за сутки, доля") : `${tr("Свежие атаки шифровальщиков по странам")} · ${data.total}`;
    feed.replaceChildren(row(head, "cy-feed-h"), ...data.items.slice(0, 5).map((x) => row(x.to
      ? `${country(x.from)} → ${country(x.to)} · ${x.value.toFixed(1)}%`
      : `${country(x.from)} · ${x.value}`)),
      ...(data.latest || []).map((x) => row(`${tr("новое")}: ${country(x.code)} ← ${x.group}`, "cy-new")));
  }

  async function load() {
    try {
      const r = await fetch("/api/public/threats");
      if (!r.ok) throw new Error(r.status);
      show(await r.json());
    } catch (_) {
      if (feed && !nodes.length) feed.textContent = tr("Данные об атаках сейчас недоступны.");
    }
  }
  load();
  setInterval(() => { if (visible && !document.hidden) load(); }, 10 * 60 * 1000);

  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let size = 0, yaw = -40 * RAD, tilt = 22 * RAD, last = 0, clock = 0, frame = 0, visible = false, grab = null;

  // поворот вокруг вертикальной оси, затем наклон к зрителю
  const turn = (v) => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    const x = v[0] * cy + v[2] * sy, z = v[2] * cy - v[0] * sy;
    return [x, v[1] * ct - z * st, v[1] * st + z * ct];
  };

  function draw() {
    if (!size) return;
    const c = size / 2, r = size * 0.41;
    const X = (p) => c + p[0] * r, Y = (p) => c - p[1] * r;
    ctx.clearRect(0, 0, size, size);

    let g = ctx.createRadialGradient(c, c, r * 0.92, c, c, r * 1.2);
    g.addColorStop(0, "rgba(225,29,46,.45)");
    g.addColorStop(1, "rgba(225,29,46,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c, c, r * 1.2, 0, TAU); ctx.fill();

    g = ctx.createRadialGradient(c - r * 0.4, c - r * 0.5, r * 0.1, c, c, r);
    g.addColorStop(0, "#26262e");
    g.addColorStop(1, "#08080b");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c, c, r, 0, TAU); ctx.fill();

    const dot = Math.max(1, r / 95);
    ctx.fillStyle = "#d9d9e0";
    for (const v of dots) {
      const p = turn(v);
      if (p[2] <= 0) continue;
      ctx.globalAlpha = 0.18 + 0.7 * p[2];
      ctx.fillRect(X(p) - dot / 2, Y(p) - dot / 2, dot, dot);
    }
    ctx.globalAlpha = 1;

    ctx.lineWidth = Math.max(1, r / 170);
    arcs.forEach((line, n) => {
      const path = line.map(turn);
      // виден участок перед шаром или выступающий за его край
      const seen = (p) => p[2] > 0 || p[0] * p[0] + p[1] * p[1] > 1;
      const head = Math.floor(((clock * 0.28 + n * 0.37) % 1.4) * 40); // бегущий импульс: от источника к цели
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        if (!seen(a) || !seen(b)) continue;
        const pulse = head - i >= 0 && head - i < 9;
        ctx.strokeStyle = pulse ? "#ff4d5a" : "rgba(225,29,46,.35)";
        ctx.beginPath(); ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b)); ctx.stroke();
      }
    });

    nodes.forEach((node, n) => {
      const p = turn(node.at);
      if (p[2] <= 0) return;
      const wave = (clock * 0.7 + n * 0.23) % 1;
      const base = Math.max(2, (r / 110) * (1 + 1.6 * node.weight)); // чем больше атак, тем крупнее точка
      ctx.fillStyle = "#ff3b4a";
      ctx.beginPath(); ctx.arc(X(p), Y(p), base, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,59,74,${(1 - wave) * p[2]})`;
      ctx.beginPath(); ctx.arc(X(p), Y(p), base + wave * r / 14, 0, TAU); ctx.stroke();
    });
  }

  // кадры идут, только пока глобус виден
  function tick(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    clock += dt;
    if (!grab) yaw += dt * (still.matches ? 0.08 : 0.16); // при выключенных эффектах анимации вдвое медленнее
    draw();
    frame = visible ? requestAnimationFrame(tick) : 0;
  }
  function start() {
    last = 0;
    if (!frame && visible) frame = requestAnimationFrame(tick);
  }

  new ResizeObserver(() => {
    const css = canvas.clientWidth, ratio = Math.min(2, window.devicePixelRatio || 1);
    size = css;
    canvas.width = canvas.height = Math.round(css * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
  }).observe(canvas);

  // шар можно крутить мышью или пальцем; вертикальный свайп по-прежнему листает страницу
  canvas.addEventListener("pointerdown", (e) => { grab = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!grab) return;
    yaw += (e.clientX - grab[0]) * 0.006;
    tilt = Math.max(-1, Math.min(1, tilt + (e.clientY - grab[1]) * 0.006));
    grab = [e.clientX, e.clientY];
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { grab = null; });
})();
