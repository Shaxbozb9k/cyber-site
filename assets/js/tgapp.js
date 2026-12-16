// Мини-приложение владельца (/app). Работает внутри Telegram: данные запуска (подпись initData и тема) Telegram кладёт
// в адрес после «#». Эта часть адреса не уходит на сервер, поэтому внешний скрипт Telegram не нужен.
// Весь текст из базы выводится через textContent (createTextNode): HTML и скрипты из сообщений здесь не выполняются.
(() => {
  "use strict";
  const root = document.getElementById("app");

  // ---------- мелкие помощники ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const NS = "http://www.w3.org/2000/svg";
  function s(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
    return el;
  }
  const p2 = (n) => String(n).padStart(2, "0");
  const fmtTime = (ts) => { const d = new Date((ts + 5 * 3600) * 1000); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} ${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}`; };
  const WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  const weekday = (iso) => WD[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  const fmtDay = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  const fmtDate = (ts) => { const d = new Date((ts + 5 * 3600) * 1000); return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`; };
  // Круглый «аватар» с первой буквой: цвет зависит от номера, чтобы люди различались с первого взгляда.
  const initial = (t) => (Array.from(String(t || "?").trim())[0] || "?").toUpperCase();
  const ava = (label, id, big) => h("span", { class: "ava" + (big ? " big" : ""), "data-h": String((Math.abs(Number(id) || 0) * 7 + 3) % 6), "aria-hidden": "true" }, initial(label));

  // ---------- данные запуска ----------
  const launch = new URLSearchParams(location.hash.replace(/^#/, ""));
  const initData = launch.get("tgWebAppData") || "";

  // ---------- настройки внешнего вида: хранятся только на этом телефоне (localStorage), на сервер не уходят ----------
  const STORE_KEY = "cz_app_prefs";
  const OPTS = { style: ["k", "cz"], theme: ["auto", "light", "dark"], accent: ["red", "green", "blue", "orange", "purple"], fx: ["off", "css", "full"] };
  const reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const DEFAULTS = { style: "k", theme: "auto", accent: "red", fx: reduceMotion ? "off" : "full", tilt: false, shield: false };
  function loadPrefs() {
    const p = { ...DEFAULTS };
    try {
      const o = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {};
      // Версия 2: новый вид по умолчанию. Старый выбор «CyberZen»/«Telegram» из версии 1 не переносим, чтобы владелец увидел новое оформление.
      if (o.ver !== 2) delete o.style;
      for (const k of Object.keys(OPTS)) if (OPTS[k].includes(o[k])) p[k] = o[k];
      if (typeof o.tilt === "boolean") p.tilt = o.tilt;
      if (typeof o.shield === "boolean") p.shield = o.shield;
    } catch (_) { /* нет хранилища или в нём мусор: берём значения по умолчанию */ }
    return p;
  }
  const prefs = loadPrefs();
  // В новом стиле «Telegram» объёмные эффекты (наклон карточек, щит, плавающая панель) не используются.
  const fxMode = () => (prefs.style === "k" ? "off" : prefs.fx);
  // Наклон по датчику: в «CyberZen» крутит карточки (нужен объём), в «Telegram» только 3D-щит в «Настройках» (нужен включённый щит).
  const tiltAllowed = () => (prefs.style === "k" ? !!prefs.shield : prefs.fx !== "off");
  function savePrefs() { try { localStorage.setItem(STORE_KEY, JSON.stringify({ ...prefs, ver: 2 })); } catch (_) { /* не критично */ } }

  let tgTheme = {};
  try { tgTheme = JSON.parse(launch.get("tgWebAppThemeParams") || "{}") || {}; } catch (_) { /* тема по умолчанию */ }
  const isHex = (v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
  // «Авто»: тема Telegram, а если её нет, то тема системы.
  function autoTheme() {
    if (isHex(tgTheme.bg_color)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(tgTheme.bg_color.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 ? "dark" : "light";
    }
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  // Цвета темы Telegram для нового стиля. Каждый цвет текста проверяется на читаемость (не ниже 4.5:1 к фону),
  // иначе берётся запасной из tgkit.css: так странная тема не сделает панель нечитаемой.
  const hexRgb = (v) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
  const relLum = (v) => { const [r, g, b] = hexRgb(v).map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = relLum(a), y = relLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const TG_KIT_VARS = ["--tg-page", "--tg-group", "--tg-text", "--tg-hint", "--tg-accent", "--tg-accent-text", "--tg-link", "--tg-danger"];
  function applyTelegramColors(use) {
    const el = document.documentElement;
    for (const n of TG_KIT_VARS) el.style.removeProperty(n);
    if (!use) return;
    const th = tgTheme;
    const group = isHex(th.section_bg_color) ? th.section_bg_color : isHex(th.bg_color) ? th.bg_color : null;
    const page = isHex(th.secondary_bg_color) ? th.secondary_bg_color : null;
    if (!group || !page) return;                       // без обоих фонов оставляем запасные цвета: иначе можно получить плоский вид без групп
    el.style.setProperty("--tg-page", page); el.style.setProperty("--tg-group", group);
    const textOk = (c, min) => isHex(c) && contrast(c, group) >= min && contrast(c, page) >= min;
    if (textOk(th.text_color, 7)) el.style.setProperty("--tg-text", th.text_color);
    if (textOk(th.hint_color, 4.5)) el.style.setProperty("--tg-hint", th.hint_color);
    if (textOk(th.link_color, 4.5)) el.style.setProperty("--tg-link", th.link_color);
    if (textOk(th.destructive_text_color, 4.5)) el.style.setProperty("--tg-danger", th.destructive_text_color);
    if (isHex(th.button_color) && isHex(th.button_text_color) && contrast(th.button_color, th.button_text_color) >= 4.5) {
      el.style.setProperty("--tg-accent", th.button_color); el.style.setProperty("--tg-accent-text", th.button_text_color);
    }
  }
  function applyPrefs() {
    const el = document.documentElement;
    el.dataset.style = prefs.style; el.dataset.accent = prefs.accent; el.dataset.fx = fxMode();
    el.dataset.theme = prefs.theme === "auto" ? autoTheme() : prefs.theme;
    document.body.classList.toggle("k-root", prefs.style === "k");
    // Цвета из Telegram берём только в стиле «Telegram» при теме «Авто»: иначе они спорили бы с выбранной темой.
    applyTelegramColors(prefs.style === "k" && prefs.theme === "auto");
  }

  // Команды клиенту Telegram: «готово» и «развернуть на весь экран». Если не сработают, панель просто останется небольшим окном.
  function tgEvent(name, data) {
    try {
      const payload = JSON.stringify(data || {});
      if (window.TelegramWebviewProxy && typeof window.TelegramWebviewProxy.postEvent === "function") window.TelegramWebviewProxy.postEvent(name, payload);
      else if (window.external && typeof window.external.notify === "function") window.external.notify(JSON.stringify({ eventType: name, eventData: data || {} }));
      else if (window.parent && window.parent !== window) window.parent.postMessage(JSON.stringify({ eventType: name, eventData: data || {} }), "*");
    } catch (_) { /* не критично */ }
  }

  // События от клиента Telegram (скрипт telegram.org не подключаем, поэтому принимаем их сами):
  // десктоп и телефон зовут Telegram.WebView.receiveEvent, веб-версия присылает postMessage от родительского окна.
  const tgHandlers = {};
  function tgReceive(name, data) {
    const fn = tgHandlers[name];
    if (typeof fn === "function") { try { fn(data); } catch (_) { /* обработчик не должен ронять приложение */ } }
  }
  window.Telegram = window.Telegram || {};
  window.Telegram.WebView = window.Telegram.WebView || {};
  window.Telegram.WebView.receiveEvent = tgReceive;
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || window.parent === window) return;
    try { const m = JSON.parse(e.data); if (m && typeof m.eventType === "string") tgReceive(m.eventType, m.eventData); } catch (_) { /* не событие Telegram */ }
  });

  // Лёгкая вибрация на действия, если клиент Telegram это умеет: "tap" (нажатие), "ok" (готово), "err" (ошибка).
  function haptic(kind) {
    tgEvent("web_app_trigger_haptic_feedback", kind === "tap" ? { type: "impact", impact_style: "light" } : { type: "notification", notification_type: kind === "ok" ? "success" : "error" });
  }

  // ---------- запросы к серверу ----------
  class ApiError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
  async function api(method, path, body) {
    const headers = { Authorization: "tma " + initData };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let r;
    try { r = await fetch("/api/tgapp/" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" }); }
    catch (_) { throw new ApiError("network", 0); }
    let j = null;
    try { j = await r.json(); } catch (_) { /* не JSON */ }
    if (r.status === 401) throw new ApiError("unauthorized", 401);
    if (!r.ok || !j || j.ok !== true) throw new ApiError((j && j.error) || "server_error", r.status);
    return j;
  }
  const ERR = {
    unauthorized: "Подпись Telegram не принята или устарела. Закройте панель и откройте её снова из бота командой /app.",
    rate_limited: "Слишком много запросов или опасных действий (лимит: 10 действий в час). Подождите немного и повторите.",
    admin_protected: "Администратора через панель трогать нельзя.",
    no_change: "Уже в таком состоянии.",
    migration_needed: "Блокировка ещё не включена: нужна миграция 0006.",
    not_found: "Не найдено (возможно, уже удалено).",
    expired: "Время подтверждения вышло. Повторите действие.",
    bad_token: "Подтверждение недействительно. Повторите действие.",
    disabled: "Панель выключена владельцем (TELEGRAM_DISABLED).",
    bot_unreachable: "Бот не ответил: кнопка подтверждения в чат не ушла. Ничего не удалено, попробуйте позже.",
    bad_request: "Не удалось обработать запрос.",
    changed: "Запись уже изменили в другом месте. Обновите и повторите.",
    placeholder: "Текст статьи ещё не написан (стоит заглушка). Допишите его на сайте в админке, потом публикуйте.",
    network: "Нет связи с сервером.",
    server_error: "Ошибка сервера. Попробуйте позже.",
  };
  const errText = (e) => (e instanceof ApiError ? ERR[e.code] || `Ошибка: ${e.code}` : "Что-то пошло не так.");

  // ---------- подсказки и подтверждение ----------
  let toastTimer = 0;
  function toast(text, ms) {
    document.querySelectorAll(".toast").forEach((t) => t.remove());
    const t = h("div", { class: "toast", role: "status" }, text);
    document.body.append(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), ms || 3500);
  }

  // Окно подтверждения опасного действия. Возвращает true, только если нажали «Подтвердить» до конца отсчёта.
  // В новом стиле подтверждение опасного действия открывается нижней шторкой, правила те же: окно действует ограниченное время.
  function confirmSheet(text, seconds, danger) {
    return new Promise((resolve) => {
      document.querySelectorAll(".toast, .k-toast").forEach((t) => t.remove());
      let left = Math.max(1, Number(seconds) || 120), finished = false;
      const left$ = h("span", {}, String(left));
      const done = (v) => { if (finished) return; finished = true; clearInterval(timer); sh.close(); resolve(v); };
      const cancel = KIT.button("Отмена", () => done(false), "soft", { block: true });
      const ok = KIT.button("Подтвердить", () => done(true), danger ? "danger" : "primary", { block: true });
      const sh = KIT.sheet({ title: "Подтвердите действие", text, actions: [ok, cancel], onClose: () => done(false) });
      sh.el.querySelector(".k-btns").before(h("p", { class: "k-sheet-d k-sheet-timer" }, "Подтверждение действует ", left$, " с."));
      const timer = setInterval(() => { left -= 1; left$.textContent = String(Math.max(left, 0)); if (left <= 0) { toast("Время подтверждения вышло."); done(false); } }, 1000);
      cancel.focus();
    });
  }
  function confirmModal(text, seconds, danger) {
    if (useKit()) return confirmSheet(text, seconds, danger);
    return new Promise((resolve) => {
      document.querySelectorAll(".toast").forEach((t) => t.remove());
      let left = Math.max(1, Number(seconds) || 120);
      const left$ = h("span", {}, String(left));
      const done = (v) => { clearInterval(timer); overlay.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
      const cancel = h("button", { class: "btn ghost", type: "button", onclick: () => done(false) }, "Отмена");
      const ok = h("button", { class: "btn" + (danger ? " danger" : ""), type: "button", onclick: () => done(true) }, "Подтвердить");
      const modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "Подтверждение" },
        h("p", {}, text), h("p", { class: "hint" }, "Подтверждение действует ", left$, " с."), h("div", { class: "actions" }, cancel, ok));
      const overlay = h("div", { class: "overlay", onclick: (e) => { if (e.target === overlay) done(false); } }, modal);
      const onKey = (e) => { if (e.key === "Escape") done(false); };
      const timer = setInterval(() => { left -= 1; left$.textContent = String(Math.max(left, 0)); if (left <= 0) { toast("Время подтверждения вышло."); done(false); } }, 1000);
      document.addEventListener("keydown", onKey);
      document.body.append(overlay);
      cancel.focus();
    });
  }

  // ---------- объём: наклон карточек под пальцем и по датчику, 3D-щит ----------
  const TILT_SEL = ".card, .stat, .chart, .list-btn, .hero, .set";
  let tiltEl = null, tiltRaf = 0, tiltEvt = null;
  function tiltReset() {
    if (!tiltEl) return;
    tiltEl.classList.remove("tilting");
    tiltEl.style.removeProperty("--rx"); tiltEl.style.removeProperty("--ry");
    tiltEl = null;
  }
  function tiltApply() {
    tiltRaf = 0;
    const e = tiltEvt;
    if (!e || fxMode() === "off" || !e.target.closest) return;
    const el = e.target.closest(TILT_SEL);
    if (el !== tiltEl) tiltReset();
    if (!el || e.target.closest("svg, canvas")) { tiltReset(); return; }   // у графиков и сцены свои касания
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const k = Math.min(1, 150 / r.height);                                 // высокие блоки наклоняем слабее
    const ry = ((e.clientX - r.left) / r.width - 0.5) * 12 * k;
    const rx = -((e.clientY - r.top) / r.height - 0.5) * 12 * k;
    tiltEl = el;
    el.classList.add("tilting");
    el.style.setProperty("--rx", rx.toFixed(2) + "deg"); el.style.setProperty("--ry", ry.toFixed(2) + "deg");
  }
  root.addEventListener("pointermove", (e) => { if (fxMode() === "off") return; tiltEvt = e; if (!tiltRaf) tiltRaf = requestAnimationFrame(tiltApply); });
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) root.addEventListener(t, () => { tiltEvt = null; tiltReset(); });

  // Наклон по датчику телефона: все карточки чуть поворачиваются вслед за телефоном. На iOS нужно разрешение (спрашиваем по нажатию).
  const gyroSupported = "DeviceOrientationEvent" in window;
  let gyroOn = false, gyroLast = [99, 99];
  function onGyro(e) {
    if (e.beta == null || !tiltAllowed()) return;
    const clamp = (v) => Math.max(-4, Math.min(4, v));
    const gx = clamp(-(e.beta - 50) * 0.1), gy = clamp((e.gamma || 0) * 0.1);
    if (Math.abs(gx - gyroLast[0]) < 0.35 && Math.abs(gy - gyroLast[1]) < 0.35) return;
    gyroLast = [gx, gy];
    document.documentElement.style.setProperty("--gx", gx.toFixed(1) + "deg");
    document.documentElement.style.setProperty("--gy", gy.toFixed(1) + "deg");
  }
  function setGyro(on) {
    if (on && !gyroOn) { window.addEventListener("deviceorientation", onGyro); gyroOn = true; }
    if (!on && gyroOn) {
      window.removeEventListener("deviceorientation", onGyro); gyroOn = false; gyroLast = [99, 99];
      document.documentElement.style.removeProperty("--gx"); document.documentElement.style.removeProperty("--gy");
    }
  }
  async function askGyro() {
    if (!gyroSupported) return false;
    try {
      if (typeof window.DeviceOrientationEvent.requestPermission === "function") return (await window.DeviceOrientationEvent.requestPermission()) === "granted";
    } catch (_) { return false; }
    return true;
  }
  const syncGyro = () => setGyro(prefs.tilt && tiltAllowed());

  // Блок со щитом на «Обзоре». В режиме «Объём» щит на CSS, в режиме «Объём + щит» поверх него рисуется WebGL (если получится).
  let heroCtl = null;
  function destroyHero() { if (heroCtl) { heroCtl.destroy(); heroCtl = null; } }
  function heroEl() {
    if (fxMode() === "off") return null;
    const stage = h("div", { class: "hero-stage" },
      h("div", { class: "shield3d", "aria-hidden": "true" }, h("i"), h("i"), h("i"), h("i"), h("i"), h("i", { class: "pl" }), h("i", { class: "kh" })),
      fxMode() === "full" ? h("canvas", { "aria-hidden": "true" }) : null);
    return h("div", { class: "hero" },
      h("div", {}, h("div", { class: "hero-title" }, "CyberZen"), h("div", { class: "hero-sub" }, fxMode() === "full" ? "Панель владельца. Крутите щит пальцем." : "Панель владельца")),
      stage);
  }
  // Щит в «Настройках» нового стиля: WebGL, а без него (или при отключённой в системе анимации) щит на CSS.
  function shieldKit() {
    const gl = !reduceMotion;
    const stage = h("div", { class: "hero-stage" },
      h("div", { class: "shield3d", "aria-hidden": "true" }, h("i"), h("i"), h("i"), h("i"), h("i"), h("i", { class: "pl" }), h("i", { class: "kh" })),
      gl ? h("canvas", { "aria-hidden": "true" }) : null);
    return h("div", { class: "hero k-shield" },
      h("div", {}, h("div", { class: "hero-title" }, "CyberZen"), h("div", { class: "hero-sub" }, gl ? "Крутите щит пальцем." : "Анимации отключены в системе: щит стоит на месте.")),
      stage);
  }
  function mountHero() {
    destroyHero();
    const hero = viewEl.querySelector(".hero");
    const canvas = hero && hero.querySelector("canvas");
    if (!canvas || !window.CZ3D) return;
    const m = /^#([0-9a-f]{6})$/i.exec(getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
    const rgb = m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255) : [0.84, 0.08, 0.04];
    const ctl = window.CZ3D.mount(canvas, { accent: rgb, onFail: () => hero.classList.remove("gl") });
    if (ctl) { heroCtl = ctl; hero.classList.add("gl"); }
  }

  // ---------- графики (SVG без библиотек) ----------
  const W = 320, H = 150, PL = 30, PR = 6, PT = 8, PB = 20;
  const IW = W - PL - PR, IH = H - PT - PB;
  function niceMax(v) {
    if (v <= 4) return 4;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  function chartBase(days, max) {
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "xMidYMid meet" });
    for (const t of [0, max / 2, max]) {
      const y = PT + IH - (t / max) * IH;
      svg.append(s("line", { class: "grid-line", x1: PL, x2: W - PR, y1: y, y2: y }));
      const lab = s("text", { class: "axis", x: PL - 4, y: y + 3, "text-anchor": "end" }); lab.textContent = String(Math.round(t));
      svg.append(lab);
    }
    const n = days.length;
    [[0, "start"], [Math.floor((n - 1) / 2), "middle"], [n - 1, "end"]].forEach(([i, anchor]) => {
      const x = PL + ((i + 0.5) / n) * IW;
      const lab = s("text", { class: "axis", x: anchor === "start" ? PL : anchor === "end" ? W - PR : x, y: H - 5, "text-anchor": anchor });
      lab.textContent = fmtDay(days[i].day);
      svg.append(lab);
    });
    return svg;
  }

  // Подсказка по касанию: подпись над графиком показывает значения выбранного дня.
  function attachPointer(svg, n, onPick) {
    const hit = s("rect", { class: "hit", x: PL, y: PT, width: IW, height: IH });
    svg.append(hit);
    const pick = (e) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const x = ((e.clientX - rect.left) * W) / rect.width;
      onPick(Math.min(n - 1, Math.max(0, Math.floor(((x - PL) / IW) * n))));
    };
    hit.addEventListener("pointerdown", pick);
    hit.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) pick(e); });
  }

  function barChart(title, days, key, unit, defaultText) {
    const vals = days.map((d) => d[key] || 0);
    const max = niceMax(Math.max(1, ...vals));
    const svg = chartBase(days, max);
    const bw = IW / days.length, gap = days.length > 45 ? 0.5 : 2;
    const solid = fxMode() !== "off" && days.length <= 45;      // у «выдавленных» столбиков есть верхняя и боковая грани
    const bars = vals.map((v, i) => {
      const hgt = (v / max) * IH;
      const x0 = PL + i * bw + gap / 2, w = Math.max(bw - gap, 0.5), y0 = PT + IH - hgt;
      const r = s("rect", { class: "bar", x: x0, y: y0, width: w, height: Math.max(hgt, v ? 1 : 0), rx: solid ? 0 : 2 });
      svg.append(r);
      if (solid && v) {
        const d = Math.min(3, w * 0.35), pt = (...c) => c.map((n) => n.toFixed(1)).join(" ");
        svg.append(
          s("polygon", { class: "bar-top", points: `${pt(x0, y0)} ${pt(x0 + d, y0 - d)} ${pt(x0 + w + d, y0 - d)} ${pt(x0 + w, y0)}` }),
          s("polygon", { class: "bar-side", points: `${pt(x0 + w, y0)} ${pt(x0 + w + d, y0 - d)} ${pt(x0 + w + d, y0 + hgt - d)} ${pt(x0 + w, y0 + hgt)}` }));
      }
      return r;
    });
    const readout = h("div", { class: "readout", "aria-live": "polite" }, defaultText);
    attachPointer(svg, days.length, (i) => {
      bars.forEach((b, j) => b.classList.toggle("sel", j === i));
      readout.textContent = `${fmtDay(days[i].day)} (${weekday(days[i].day)}): ${vals[i]} ${unit}`;
    });
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${title}: за ${days.length} дн. всего ${vals.reduce((a, b) => a + b, 0)} ${unit}. Таблица данных ниже.`);
    return h("div", { class: "chart" }, h("div", { class: "chart-head" }, h("span", { class: "chart-title" }, title)), readout, svg);
  }

  function lineChart(title, days, series, defaultText) {
    const max = niceMax(Math.max(1, ...series.flatMap((x) => days.map((d) => d[x.key] || 0))));
    const svg = chartBase(days, max);
    const n = days.length;
    const xAt = (i) => PL + ((i + 0.5) / n) * IW;
    const yAt = (v) => PT + IH - (v / max) * IH;
    const cursor = s("line", { class: "cursor", x1: 0, x2: 0, y1: PT, y2: PT + IH, visibility: "hidden" });
    svg.append(cursor);
    series.forEach((x) => {
      svg.append(s("polyline", { class: "ln " + x.cls, points: days.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d[x.key] || 0).toFixed(1)}`).join(" ") }));
    });
    const dots = series.map((x) => { const c = s("circle", { class: "dot " + x.cls, r: 4, cx: xAt(n - 1), cy: yAt(days[n - 1][x.key] || 0) }); svg.append(c); return c; });
    const readout = h("div", { class: "readout", "aria-live": "polite" }, defaultText);
    attachPointer(svg, n, (i) => {
      cursor.setAttribute("x1", xAt(i)); cursor.setAttribute("x2", xAt(i)); cursor.setAttribute("visibility", "visible");
      dots.forEach((c, k) => { c.setAttribute("cx", xAt(i)); c.setAttribute("cy", yAt(days[i][series[k].key] || 0)); });
      readout.textContent = `${fmtDay(days[i].day)} (${weekday(days[i].day)}): ` + series.map((x) => `${x.label} ${days[i][x.key] || 0}`).join(", ");
    });
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${title}. Таблица данных ниже.`);
    const legend = h("div", { class: "legend" }, series.map((x) => h("span", {}, h("i", { class: x.cls === "l1" ? "c1" : "c2" }), x.label)));
    return h("div", { class: "chart" }, h("div", { class: "chart-head" }, h("span", { class: "chart-title" }, title)), legend, readout, svg);
  }

  function dataTable(days) {
    const cols = [["day", "День"], ["visitors", "Посет."], ["logins", "Входы"], ["fails", "Неудачи"], ["blocked", "Лимит"], ["newUsers", "Регистр."], ["messages", "Сообщ."]];
    const head = h("tr", {}, cols.map(([, t]) => h("th", { scope: "col" }, t)));
    const rows = days.slice().reverse().map((d) => h("tr", {}, cols.map(([k]) => h("td", {}, k === "day" ? fmtDay(d.day) : d[k] == null ? "—" : d[k]))));
    return h("details", {}, h("summary", {}, "Таблица данных"), h("table", {}, h("thead", {}, head), h("tbody", {}, rows)));
  }

  // ---------- экраны ----------
  let tab = "overview";
  let rangeDays = 30;
  let openUser = null;
  let renderId = 0;
  const viewEl = h("div", { id: "view" });

  const loading = () => h("div", { class: "skels", "aria-busy": "true" }, h("span", { class: "sr" }, "Загрузка…"), h("div", { class: "skel" }), h("div", { class: "skel" }), h("div", { class: "skel" }));
  const errBox = (e) => h("div", { class: "err", role: "alert" }, errText(e));
  const empty = (t, icon) => (useKit() ? KIT.placeholder({ icon: icon || "file", title: t }) : h("p", { class: "empty" }, t));
  // Шторка действий над строкой списка: items = [[подпись, вид кнопки, действие], ...]
  function actionSheet(title, items) {
    const sh = KIT.sheet({ title, actions: items.map(([label, kind, fn]) => KIT.button(label, () => { sh.close(); fn(); }, kind, { block: true })).concat([KIT.button("Отмена", () => sh.close(), "plain", { block: true })]) });
    return sh;
  }
  const clip = (t, n) => (t.length > n ? t.slice(0, n).trimEnd() + "…" : t);

  function stat(value, label, note, opts = {}) {
    const inner = [h("div", { class: "v" }, value), h("div", { class: "l" }, label), note ? h("div", { class: "n" }, note) : null];
    return opts.onclick
      ? h("button", { class: "stat" + (opts.bad ? " bad" : ""), type: "button", onclick: opts.onclick }, inner)
      : h("div", { class: "stat" + (opts.bad ? " bad" : "") }, inner);
  }

  let chartMetric = "visitors";
  async function viewOverview() {
    const [sum, ser] = await Promise.all([api("GET", "summary"), api("GET", "series?days=" + rangeDays)]);
    const st = sum.stats, v = sum.visitors;
    const days = ser.days;
    setUnread(st.unread);
    const tiles = h("div", { class: "grid" },
      stat(v ? v.today : "—", "Посетителей сегодня", v ? `вчера ${v.yesterday}` : "счётчик не включён (миграция 0007)"),
      stat(st.users, "Пользователей", `новых за сутки: ${st.new24}`),
      stat(st.logins, "Входов за 24 ч"),
      stat(st.fails, "Неудачных входов", st.blocked ? `блокировок по лимиту: ${st.blocked}` : "за 24 часа", { bad: st.fails > 0 }),
      stat(st.pub, "Статей на сайте", `запланировано ${st.sched}, черновиков ${st.drafts}`),
      stat(st.unread, "Непрочитанных сообщений", "открыть список", { onclick: () => switchTab("people", "messages"), bad: st.unread > 0 }));
    const range = h("div", { class: "seg", role: "group", "aria-label": "Период" },
      [7, 30, 90].map((d) => h("button", { type: "button", "aria-pressed": String(d === rangeDays), onclick: () => { rangeDays = d; load(); } }, `${d} дн.`)));
    const sumOf = (k) => days.reduce((a, d) => a + (d[k] || 0), 0);
    const hasV = days.some((d) => d.visitors != null);
    // «+12% к прошлым 30 дн. (было 40)»: сравнение с таким же по длине периодом перед этим
    const cmp = (k) => {
      const now = sumOf(k), was = ser.prev ? ser.prev[k] : null;
      if (was == null) return "";
      if (was === 0) return now === 0 ? ` Прошлые ${rangeDays} дн.: тоже 0.` : ` Прошлые ${rangeDays} дн.: было 0.`;
      const pct = Math.round(((now - was) / was) * 100);
      return ` ${pct > 0 ? "+" : ""}${pct}% к прошлым ${rangeDays} дн. (было ${was}).`;
    };
    const METRICS = [
      ["visitors", "Посетители", hasV],
      ["logins", "Входы", true],
      ["users", "Регистрации", true],
      ["messages", "Сообщения", true],
    ].filter((m) => m[2]);
    if (!METRICS.some((m) => m[0] === chartMetric)) chartMetric = "logins";
    const picker = h("div", { class: "seg wide", role: "group", "aria-label": "Показатель" },
      METRICS.map(([id, label]) => h("button", { type: "button", "aria-pressed": String(chartMetric === id), onclick: () => { chartMetric = id; haptic("tap"); load(); } }, label)));
    const chartFor = {
      visitors: () => barChart("Посетители в день", days, "visitors", "посет.", `За период: ${sumOf("visitors")}.${cmp("visitors")} Коснитесь графика.`),
      logins: () => lineChart("Входы и неудачные входы", days, [{ key: "logins", cls: "l1", label: "входы" }, { key: "fails", cls: "l2", label: "неудачи" }],
        `За период: входов ${sumOf("logins")}, неудач ${sumOf("fails")}.${cmp("logins")} Коснитесь графика.`),
      users: () => barChart("Новые регистрации в день", days, "newUsers", "регистр.", `За период: ${sumOf("newUsers")}.${cmp("newUsers")} Коснитесь графика.`),
      messages: () => barChart("Сообщения с сайта в день", days, "messages", "сообщ.", `За период: ${sumOf("messages")}.${cmp("messages")} Коснитесь графика.`),
    };
    if (useKit()) return overviewKit({ sum, days, hasV, METRICS, chartFor });
    return [
      heroEl(),
      tiles,
      h("div", { class: "top" }, h("h2", {}, "Динамика"), range),
      picker,
      chartFor[chartMetric](),
      dataTable(days),
      h("p", { class: "hint" }, "Посетители считаются примерно: уникальные за день, IP не хранится."),
    ];
  }

  // «Обзор» в новом стиле: цифра дня с мини-графиком, «Требует внимания» (только если есть что), показатели за сутки, динамика.
  function sparkline(vals) {
    const W = 120, H = 40, n = vals.length, max = Math.max(1, ...vals);
    const pts = vals.map((v, i) => [n > 1 ? (i / (n - 1)) * W : W / 2, H - 3 - (v / max) * (H - 8)]);
    const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    const svg = s("svg", { class: "k-spark", viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
    svg.append(s("path", { class: "area", d: `${line} L${W} ${H} L0 ${H} Z` }), s("path", { class: "line", d: line }));
    return svg;
  }
  function overviewKit({ sum, days, hasV, METRICS, chartFor }) {
    const st = sum.stats, v = sum.visitors, K = KIT;
    let hero;
    if (v) {
      let delta = null, up = true;
      if (v.yesterday > 0) { const pct = Math.round(((v.today - v.yesterday) / v.yesterday) * 100); delta = `${pct > 0 ? "+" : ""}${pct}% ко вчера`; up = pct >= 0; }
      else if (v.today > 0) delta = "вчера было 0";
      const last7 = days.slice(-7).map((d) => d.visitors || 0);
      hero = K.hero({ label: "Посетителей сегодня", value: v.today, delta, up, spark: hasV && last7.some((x) => x > 0) ? sparkline(last7) : null });
    } else hero = K.hero({ label: "Посетителей сегодня", value: "—", delta: "счётчик не включён" });
    const go = (fn) => () => { haptic("tap"); fn(); };
    const att = [];
    if (st.unread > 0) att.push(K.cell({ icon: "mail", color: "orange", title: "Непрочитанные сообщения", extra: K.badge(st.unread > 99 ? "99+" : st.unread, true), chevron: true, onClick: go(() => switchTab("people", "messages")) }));
    if (st.drafts > 0) att.push(K.cell({ icon: "file", color: "blue", title: "Черновики статей", sub: "Ждут публикации", value: st.drafts, chevron: true, onClick: go(() => { contentSub = "posts"; switchTab("content"); }) }));
    if (st.fails > 0) att.push(K.cell({ icon: "alert", color: "red", title: "Неудачные входы за 24 ч", sub: st.blocked ? `блокировок по лимиту: ${st.blocked}` : null, value: st.fails, chevron: true, onClick: go(() => switchTab("events")) }));
    const foot = [`Статей: запланировано ${st.sched}, черновиков ${st.drafts}.`, st.blocked ? `Блокировок по лимиту: ${st.blocked}.` : null].filter(Boolean).join(" ");
    const periodSeg = K.seg([7, 30, 90].map((d) => ({ id: d, label: `${d} дн.` })), rangeDays, (d) => { rangeDays = d; haptic("tap"); load(); });
    const metricSeg = K.seg(METRICS.map(([id, label]) => ({ id, label })), chartMetric, (id) => { chartMetric = id; haptic("tap"); load(); }, { tall: true });
    return [
      hero,
      att.length ? K.section("Требует внимания", K.group(att, { icons: true })) : null,
      K.section("За сутки", K.stats([
        K.stat({ value: st.logins, label: "Входов за 24 ч" }),
        K.stat({ value: st.fails, label: "Неудачных входов", bad: st.fails > 0 }),
        K.stat({ value: st.new24, label: "Новых пользователей" }),
        K.stat({ value: st.users, label: "Пользователей всего" }),
        K.stat({ value: st.pub, label: "Статей на сайте" }),
        K.stat({ value: v ? v.yesterday : "—", label: "Посетителей вчера" }),
      ]), foot),
      K.section("Динамика", K.group([K.cell({ title: "Период", extra: periodSeg })])),
      K.h("div", { class: "k-gap-s" }), metricSeg,
      chartFor[chartMetric](),
      dataTable(days),
      h("p", { class: "hint" }, "Посетители считаются примерно: уникальные за день, IP не хранится."),
    ];
  }

  async function togglePost(p) {
    const publish = p.status === "draft";
    try {
      await api("POST", publish ? "posts/show" : "posts/hide", { slug: p.slug });
      toast(publish ? "Опубликована." : "Скрыта.");
    } catch (e) { toast(errText(e)); }
    load();
  }

  // Опасное действие в два шага (подготовка, окно подтверждения, выполнение). Возвращает ответ сервера или null, если не вышло или отменили.
  async function dangerous(act, id) {
    let prep;
    try { prep = await api("POST", "action/prepare", { action: act, id }); } catch (e) { toast(errText(e)); haptic("err"); return null; }
    if (!(await confirmModal(prep.text, prep.expires_in, act !== "unb"))) return null;
    try {
      const r = await api("POST", "action/confirm", { token: prep.token });
      toast(r.text, r.pending ? 9000 : 3500); haptic(r.done ? "ok" : "tap");
      return r;
    } catch (e) { toast(errText(e)); haptic("err"); return null; }
  }
  const afterDanger = (promise) => promise.then((r) => { if (r) load(); });

  const STATUS = { published: ["опубликована", "ok"], scheduled: ["запланирована", "warn"], draft: ["черновик", "warn"] };

  // ---------- контент: статьи, советы, страницы ----------
  let contentSub = "posts";   // "posts" | "tips" | "pages"
  let editing = null;         // { kind: "post" | "tip" | "page", item: объект или null (новый) }
  const SUBS = [["posts", "Статьи"], ["tips", "Советы"], ["pages", "Страницы"], ["portfolio", "Портфолио"]];
  const contentSeg = () => useKit()
    ? h("div", { class: "k-segwrap" }, KIT.seg(SUBS.map(([id, label]) => ({ id, label })), contentSub, (id) => { contentSub = id; editing = null; load(); }, { tall: true }))
    : h("div", { class: "seg wide", role: "group", "aria-label": "Раздел контента" },
    SUBS.map(([id, label]) => h("button", { type: "button", "aria-pressed": String(contentSub === id), onclick: () => { contentSub = id; editing = null; load(); } }, label)));

  async function viewContent() {
    if (editing) return editing.kind === "portfolio" ? portfolioForm(editing.item) : editing.kind === "post" ? postForm(editing.item) : editing.kind === "tip" ? tipForm(editing.item) : pageForm(editing.item);
    const pane = contentSub === "portfolio" ? await portfolioPane() : contentSub === "tips" ? await tipsPane() : contentSub === "pages" ? await pagesPane() : await postsPane();
    return [contentSeg(), pane];
  }

  async function postsPane() {
    const ps = await api("GET", "posts");
    const open = (item) => { editing = { kind: "post", item }; load(); window.scrollTo(0, 0); };
    if (useKit()) {
      const rows = ps.posts.map((p) => {
        const [label, tone] = STATUS[p.status] || [p.status, "warn"];
        const acts = [["Править", "soft", () => open(p)]];
        if (!(p.stub && p.status === "draft")) acts.push([p.status === "draft" ? "Опубликовать" : "Скрыть", "soft", () => togglePost(p)]);
        acts.push(["Удалить", "danger-soft", () => afterDanger(dangerous("del", p.id))]);
        return KIT.cell({ title: p.title, sub: `${p.post_date} · ${p.tag === "writeup" ? "разбор" : "статья"}${p.stub ? " · нет текста" : ""} · ${p.slug}`, extra: KIT.chip(label, tone), chevron: true, onClick: () => actionSheet(p.title, acts) });
      });
      return [KIT.section(null, KIT.group([KIT.cell({ icon: "plus", color: "blue", title: "Новый черновик", chevron: true, onClick: () => open(null) })], { icons: true })),
        rows.length ? KIT.section(`Статьи: ${rows.length}`, KIT.group(rows), "Текст статей пишется и правится на сайте в админке, здесь данные, дата и показ.") : empty("Статей пока нет.")];
    }
    const cards = ps.posts.length ? ps.posts.map((p) => {
      const [label, cls] = STATUS[p.status] || [p.status, "warn"];
      return h("div", { class: "card item" },
        h("div", { class: "title" }, p.title),
        h("p", { class: "snippet" }, p.summary),
        h("div", { class: "meta" }, p.post_date, " · ", p.tag === "writeup" ? "разбор" : "статья", " · ", h("span", { class: "chip " + cls }, label), " ",
          p.stub ? h("span", { class: "chip warn" }, "нет текста") : null, " ", p.slug),
        h("div", { class: "actions" },
          h("button", { class: "btn small", type: "button", onclick: () => open(p) }, "Править"),
          p.stub && p.status === "draft" ? null : h("button", { class: "btn small ghost", type: "button", onclick: () => togglePost(p) }, p.status === "draft" ? "Опубликовать" : "Скрыть"),
          h("button", { class: "btn small danger", type: "button", onclick: () => afterDanger(dangerous("del", p.id)) }, "Удалить")));
    }) : [empty("Статей пока нет.")];
    return [h("div", { class: "bar" }, h("button", { class: "btn", type: "button", onclick: () => open(null) }, "+ Новый черновик")),
      h("p", { class: "hint info" }, `Статей: ${ps.posts.length}. Текст статей пишется и правится на сайте в админке, здесь данные, дата и показ.`), cards];
  }

  // Скрыть или показать совет/страницу (обратимо, без двух шагов).
  async function setShown(kind, item, show) {
    try {
      await api("POST", `${kind}/${show ? "show" : "hide"}`, { id: item.id });
      toast(show ? "Показано на сайте." : "Скрыто с сайта."); haptic("ok");
    } catch (e) { toast(errText(e)); haptic("err"); }
    load();
  }
  const pubChip = (on) => h("span", { class: "chip " + (on ? "ok" : "warn") }, on ? "на сайте" : "скрыт");

  async function tipsPane() {
    const { tips } = await api("GET", "tips");
    const newTip = () => { editing = { kind: "tip", item: null }; load(); window.scrollTo(0, 0); };
    if (useKit()) {
      const rows = tips.map((x) => KIT.cell({ title: x.title, sub: clip(x.body, 90), extra: KIT.chip(x.published ? "на сайте" : "скрыт", x.published ? "ok" : "warn"), chevron: true,
        onClick: () => actionSheet(x.title, [["Править", "soft", () => { editing = { kind: "tip", item: x }; load(); window.scrollTo(0, 0); }],
          [x.published ? "Скрыть" : "Показать", "soft", () => setShown("tips", x, !x.published)], ["Удалить", "danger-soft", () => afterDanger(dangerous("delt", x.id))]]) }));
      return [KIT.section(null, KIT.group([KIT.cell({ icon: "plus", color: "blue", title: "Новый совет", chevron: true, onClick: newTip })], { icons: true })),
        rows.length ? KIT.section(`Советы: ${rows.length}`, KIT.group(rows), "Они показываются на главной по порядку.") : empty("Советов пока нет.", "bulb")];
    }
    const add = h("button", { class: "btn", type: "button", onclick: newTip }, "+ Новый совет");
    const list = tips.length ? tips.map((x) => h("div", { class: "card item" },
      h("div", { class: "title" }, x.title),
      h("p", { class: "snippet" }, x.body),
      h("div", { class: "meta" }, pubChip(x.published), ` порядок ${x.sort}`),
      h("div", { class: "actions" },
        h("button", { class: "btn small", type: "button", onclick: () => { editing = { kind: "tip", item: x }; load(); window.scrollTo(0, 0); } }, "Править"),
        h("button", { class: "btn small ghost", type: "button", onclick: () => setShown("tips", x, !x.published) }, x.published ? "Скрыть" : "Показать"),
        h("button", { class: "btn small danger", type: "button", onclick: () => afterDanger(dangerous("delt", x.id)) }, "Удалить")))) : [empty("Советов пока нет.")];
    return [h("div", { class: "bar" }, add), h("p", { class: "hint info" }, `Советов: ${tips.length}. Они показываются на главной по порядку.`), list];
  }

  async function pagesPane() {
    const { pages } = await api("GET", "pages");
    if (useKit()) {
      const rows = pages.map((x) => KIT.cell({ title: x.title, sub: `/p/${x.slug} · порядок ${x.sort} · текст ${x.size} зн.`,
        extra: h("span", { class: "k-chips" }, KIT.chip(x.published ? "на сайте" : "скрыт", x.published ? "ok" : "warn"), x.in_menu ? KIT.chip("в меню") : null), chevron: true,
        onClick: () => actionSheet(x.title, [["Править", "soft", () => { editing = { kind: "page", item: x }; load(); window.scrollTo(0, 0); }],
          [x.published ? "Скрыть" : "Показать", "soft", () => setShown("pages", x, !x.published)], ["Удалить", "danger-soft", () => afterDanger(dangerous("delp", x.id))]]) }));
      return rows.length ? KIT.section(`Страницы: ${rows.length}`, KIT.group(rows), "Здесь меняются название, порядок, меню и показ. Текст страницы и новые страницы пока делаются на сайте.") : empty("Страниц пока нет.", "file");
    }
    const list = pages.length ? pages.map((x) => h("div", { class: "card item" },
      h("div", { class: "title" }, x.title),
      h("div", { class: "meta" }, `/p/${x.slug}`),
      h("div", { class: "meta" }, pubChip(x.published), x.in_menu ? h("span", { class: "chip" }, "в меню") : null, ` порядок ${x.sort} · текст ${x.size} зн.`),
      h("div", { class: "actions" },
        h("button", { class: "btn small", type: "button", onclick: () => { editing = { kind: "page", item: x }; load(); window.scrollTo(0, 0); } }, "Править"),
        h("button", { class: "btn small ghost", type: "button", onclick: () => setShown("pages", x, !x.published) }, x.published ? "Скрыть" : "Показать"),
        h("button", { class: "btn small danger", type: "button", onclick: () => afterDanger(dangerous("delp", x.id)) }, "Удалить")))) : [empty("Страниц пока нет.")];
    return [h("p", { class: "hint info" }, "Здесь меняются название, порядок, меню и показ. Текст страницы и новые страницы пока делаются на сайте: полный редактор будет следующим этапом."), list];
  }

  // Поле формы: подпись, ввод и счётчик знаков.
  function field(label, input, max) {
    const counter = max ? h("span", { class: "counter" }) : null;
    const upd = () => { if (counter) { const n = input.value.length; counter.textContent = `${n}/${max}`; counter.classList.toggle("over", n > max); } };
    input.addEventListener("input", upd); upd();
    if (useKit()) {
      input.className = input.tagName === "TEXTAREA" ? "k-textarea" : "k-input";
      return h("label", { class: "k-field" }, h("span", { class: "k-label" }, label, counter), input);
    }
    return h("label", { class: "field" }, h("span", { class: "lab" }, label, counter), input);
  }
  const switchRow = (label, get, set) => {
    if (useKit()) {
      const sw = KIT.toggle(!!get(), label, (v) => { set(v); sw.setAttribute("aria-checked", String(!!get())); haptic("tap"); });
      return KIT.cell({ title: label, extra: sw });
    }
    const state = h("span", { class: "state" });
    const paint = () => { state.textContent = get() ? "Вкл" : "Выкл"; b.setAttribute("aria-checked", String(get())); };
    const b = h("button", { class: "switch", type: "button", role: "switch", "aria-label": label, onclick: () => { set(!get()); paint(); haptic("tap"); } },
      h("span", { class: "knob", "aria-hidden": "true" }));
    paint();
    return h("div", { class: "field row-switch" }, h("span", { class: "lab" }, label), h("span", { class: "swgrp" }, state, b));
  };

  // Общая обвязка формы: сохранить (с защитой от двойного нажатия и от «затирания»), выйти с вопросом, если есть несохранённое.
  function formShell(title, fields, save, isDirty) {
    const K = useKit();
    const err = h(K ? "p" : "div", { class: K ? "k-err k-formerr" : "err", role: "alert", hidden: true });
    const showErr = (txt) => { err.textContent = txt; err.hidden = !txt; };
    const saveBtn = h("button", { class: K ? "k-btn k-block" : "btn", type: "button" }, "Сохранить");
    let leaving = false;
    const cancelBtn = h("button", { class: K ? "k-btn k-soft k-block" : "btn ghost", type: "button" }, "Отмена");
    const leave = () => { editing = null; load(); window.scrollTo(0, 0); };
    cancelBtn.addEventListener("click", () => {
      if (isDirty() && !leaving) { leaving = true; cancelBtn.textContent = "Выйти без сохранения?"; if (K) cancelBtn.classList.remove("k-soft"); cancelBtn.classList.add(K ? "k-danger-soft" : "danger"); haptic("tap"); return; }
      leave();
    });
    saveBtn.addEventListener("click", async () => {
      if (saveBtn.disabled) return;
      showErr("");
      saveBtn.disabled = true; saveBtn.textContent = "Сохраняю…";
      try { const msg = await save(); toast(msg || "Сохранено."); haptic("ok"); leave(); }
      catch (e) {
        showErr(e instanceof ApiError || e instanceof Error ? e.message : "Не удалось сохранить.");
        haptic("err"); saveBtn.disabled = false; saveBtn.textContent = "Сохранить";
      }
    });
    const back = h("button", { class: "btn small ghost", type: "button", "data-back": "1", onclick: () => cancelBtn.click() }, "← Назад");
    if (K) {
      // Поля собираются в группы со скруглением; подсказки, подзаголовки и блоки проектов остаются между группами.
      const out = [back, h("h2", { class: "k-form-t" }, title)];
      let run = [];
      const flush = () => { if (run.length) { out.push(KIT.group(run)); out.push(h("div", { class: "k-gap-s" })); run = []; } };
      for (const n of [fields].flat(3).filter(Boolean)) {
        if (n.classList && (n.classList.contains("k-field") || n.classList.contains("k-cell"))) run.push(n); else { flush(); out.push(n); }
      }
      flush();
      out.push(err, h("div", { class: "k-btns k-formbtns" }, saveBtn, cancelBtn));
      return out;
    }
    return [back,
      h("div", { class: "card form" }, h("h2", {}, title), fields, err, h("div", { class: "actions" }, cancelBtn, saveBtn))];
  }
  const saveError = (e) => { throw new Error(e instanceof ApiError ? (FIELD_ERR[e.code] || errText(e)) : "Не удалось сохранить."); };
  const FIELD_ERR = {
    bad_title: "Заголовок: от 1 до 120 знаков.", bad_body: "Текст: от 1 до 500 знаков.",
    changed: "Эту запись уже изменили в другом месте (на сайте или с другого телефона). Закройте форму, откройте запись заново и повторите правку, чтобы не затереть чужое.",
  };

  async function portfolioPane() {
    const pf = await api("GET", "portfolio");
    const edit = () => { editing = { kind: "portfolio", item: pf }; load(); window.scrollTo(0, 0); };
    if (useKit()) {
      return [KIT.section(null, KIT.group([KIT.cell({ icon: "edit", color: "blue", title: "Править портфолио", chevron: true, onClick: edit })], { icons: true }), "Так это видно на странице /portfolio."),
        KIT.section("О себе", KIT.group([h("div", { class: "k-text" }, pf.about || "Пока пусто.")])),
        KIT.section(`Навыки: ${pf.skills.length}`, KIT.group([pf.skills.length ? h("div", { class: "k-text k-chips" }, pf.skills.map((x) => KIT.chip(x))) : h("div", { class: "k-text" }, "Пока пусто.")])),
        pf.projects.length ? KIT.section(`Проекты: ${pf.projects.length}`, KIT.group(pf.projects.map((p) => KIT.cell({ title: p.title, sub: [p.desc, [p.label || "без метки", p.url].filter(Boolean).join(" · ")].filter(Boolean).join("\n") })))) : empty("Проектов пока нет.", "briefcase")];
    }
    return [h("div", { class: "bar" }, h("button", { class: "btn", type: "button", onclick: edit }, "Править портфолио")),
      h("p", { class: "hint info" }, `Так это видно на странице /portfolio: «О себе», навыки (${pf.skills.length}) и проекты (${pf.projects.length}).`),
      h("div", { class: "card item" }, h("div", { class: "title" }, "О себе"), h("p", { class: "snippet" }, pf.about || "Пока пусто.")),
      h("div", { class: "card item" }, h("div", { class: "title" }, "Навыки"),
        pf.skills.length ? h("div", { class: "chips" }, pf.skills.map((s) => h("span", { class: "chip" }, s))) : h("p", { class: "snippet" }, "Пока пусто.")),
      pf.projects.length ? pf.projects.map((p) => h("div", { class: "card item" }, h("div", { class: "title" }, p.title),
        p.desc ? h("p", { class: "snippet" }, p.desc) : null, h("div", { class: "meta" }, p.label || "без метки", p.url ? " · " + p.url : ""))) : empty("Проектов пока нет.")];
  }

  const PF_ERR = {
    bad_about: "«О себе»: не больше 3000 знаков.", bad_skills: "Навыки: не больше 40, каждый от 1 до 60 знаков.",
    bad_projects: "Проекты: не больше 20, у каждого название 1–120 знаков, описание до 500, метка до 30.",
    bad_url: "Ссылка проекта: полный адрес, начинающийся с http:// или https://.", changed: FIELD_ERR.changed,
  };
  function portfolioForm(item) {
    const st = { projects: item.projects.map((p) => ({ ...p })) };
    const about = h("textarea", { class: "input", rows: "7", maxlength: "3000", placeholder: "Коротко о себе (до 3000 знаков)" });
    const skills = h("textarea", { class: "input", rows: "6", placeholder: "Навыки, по одному в строке (до 40, каждый до 60 знаков)" });
    about.value = item.about; skills.value = item.skills.join("\n");
    const box = h("div", { class: "pf-projects" });
    const mk = (label, val, max, key, i, area) => {
      const el = h(area ? "textarea" : "input", area ? { class: "input", rows: "3", maxlength: String(max) } : { class: "input", type: "text", maxlength: String(max), autocomplete: "off", autocapitalize: "off" });
      el.value = val; el.addEventListener("input", () => { st.projects[i][key] = el.value; });
      return field(label, el, max);
    };
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= st.projects.length) return; [st.projects[i], st.projects[j]] = [st.projects[j], st.projects[i]]; haptic("tap"); draw(); };
    function draw() {
      if (useKit()) {
        const kcards = st.projects.map((p, i) => {
          const mvUp = KIT.button("Выше", () => move(i, -1), "soft", { small: true }), mvDn = KIT.button("Ниже", () => move(i, 1), "soft", { small: true });
          mvUp.disabled = i === 0; mvDn.disabled = i === st.projects.length - 1;
          return KIT.section(`Проект ${i + 1}`, KIT.group([mk("Название", p.title, 120, "title", i), mk("Метка (например: GitHub)", p.label, 30, "label", i),
            mk("Описание", p.desc, 500, "desc", i, true), mk("Ссылка (https://…)", p.url, 500, "url", i),
            h("div", { class: "k-row k-pad" }, mvUp, mvDn, KIT.button("Убрать", () => { st.projects.splice(i, 1); haptic("tap"); draw(); }, "danger-soft", { small: true }))]));
        });
        const fullK = st.projects.length >= 20;
        const addK = KIT.button(fullK ? "Максимум 20 проектов" : "Добавить проект", () => { st.projects.push({ title: "", label: "", desc: "", url: "" }); haptic("tap"); draw(); }, "soft", { block: true, icon: fullK ? null : "plus" });
        addK.disabled = fullK;
        box.replaceChildren(...kcards, addK);
        return;
      }
      const cards = st.projects.map((p, i) => h("div", { class: "card item" },
        h("div", { class: "title" }, `Проект ${i + 1}`),
        mk("Название", p.title, 120, "title", i), mk("Метка (например: GitHub)", p.label, 30, "label", i),
        mk("Описание", p.desc, 500, "desc", i, true), mk("Ссылка (https://…)", p.url, 500, "url", i),
        h("div", { class: "actions" },
          h("button", { class: "btn small ghost", type: "button", disabled: i === 0, onclick: () => move(i, -1) }, "↑ Выше"),
          h("button", { class: "btn small ghost", type: "button", disabled: i === st.projects.length - 1, onclick: () => move(i, 1) }, "↓ Ниже"),
          h("button", { class: "btn small danger", type: "button", onclick: () => { st.projects.splice(i, 1); haptic("tap"); draw(); } }, "Убрать"))));
      const full = st.projects.length >= 20;
      const add = h("button", { class: "btn ghost", type: "button", disabled: full, onclick: () => { st.projects.push({ title: "", label: "", desc: "", url: "" }); haptic("tap"); draw(); } },
        full ? "Максимум 20 проектов" : "+ Добавить проект");
      box.replaceChildren(...cards, add);
    }
    draw();
    const lines = () => skills.value.split("\n").map((s) => s.trim()).filter(Boolean);
    const snap = () => JSON.stringify([about.value, lines(), st.projects]);
    const was = snap();
    const save = async () => {
      const sk = lines();
      if (sk.length > 40 || sk.some((s) => s.length > 60)) throw new Error(PF_ERR.bad_skills);
      if (st.projects.some((p) => !p.title.trim())) throw new Error("У каждого проекта должно быть название.");
      try { await api("POST", "portfolio/save", { updated_at: item.updated_at, about: about.value, skills: sk, projects: st.projects }); }
      catch (e) { throw new Error(e instanceof ApiError ? (PF_ERR[e.code] || errText(e)) : "Не удалось сохранить."); }
      return "Портфолио сохранено.";
    };
    return formShell("Правка портфолио", [
      h("p", { class: "hint" }, "Изменения сразу видны на странице /portfolio."),
      field("О себе", about, 3000), field("Навыки (по одному в строке)", skills), h("h3", { class: "sub" }, "Проекты"), box], save, () => snap() !== was);
  }

  const POST_ERR = {
    bad_title: "Заголовок: от 1 до 200 знаков.", bad_summary: "Описание: от 1 до 400 знаков.", bad_tag: "Выберите тип: статья или разбор.",
    bad_date: "Укажите дату.", bad_slug: "Адрес: латиница в нижнем регистре, цифры и дефис, до 60 знаков, с буквы или цифры.",
    slug_taken: "Статья с таким адресом уже есть. Придумайте другой.", placeholder: "Текст статьи ещё не написан. Допишите его на сайте в админке, потом публикуйте.",
    changed: FIELD_ERR.changed,
  };
  const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;

  function postForm(item) {
    const isNew = !item;
    const st = { published: isNew ? false : item.status !== "draft", tag: isNew ? "article" : item.tag };
    const title = h("input", { class: "input", type: "text", maxlength: "200", autocomplete: "off", placeholder: "Например: Как проверить ссылку до перехода" });
    const summary = h("textarea", { class: "input", rows: "4", maxlength: "400", placeholder: "Коротко: о чём статья (до 400 знаков)" });
    const date = h("input", { class: "input", type: "date" });
    const slug = h("input", { class: "input", type: "text", maxlength: "60", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "kak-proverit-ssylku" });
    title.value = isNew ? "" : item.title; summary.value = isNew ? "" : item.summary;
    date.value = isNew ? new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10) : item.post_date;
    const snap = () => JSON.stringify([title.value, summary.value, date.value, slug.value, st.tag, st.published]);
    const was = snap();
    const save = async () => {
      if (!title.value.trim()) throw new Error(POST_ERR.bad_title);
      if (!summary.value.trim()) throw new Error(POST_ERR.bad_summary);
      if (!date.value) throw new Error(POST_ERR.bad_date);
      if (isNew && !SLUG_RE.test(slug.value.trim())) throw new Error(POST_ERR.bad_slug);
      const payload = { title: title.value, summary: summary.value, post_date: date.value, tag: st.tag, published: st.published };
      if (isNew) payload.slug = slug.value.trim(); else { payload.id = item.id; payload.updated_at = item.updated_at; }
      try { await api("POST", "posts/save", payload); }
      catch (e) { throw new Error(e instanceof ApiError ? (POST_ERR[e.code] || errText(e)) : "Не удалось сохранить."); }
      return isNew ? "Черновик создан." : "Статья сохранена.";
    };
    const tagSeg = useKit() ? KIT.seg([{ id: "article", label: "Статья" }, { id: "writeup", label: "Разбор" }], st.tag, (id) => { st.tag = id; haptic("tap"); })
      : h("div", { class: "seg wide", role: "group", "aria-label": "Тип" }, [["article", "Статья"], ["writeup", "Разбор"]].map(([id, label]) =>
      h("button", { type: "button", "aria-pressed": String(st.tag === id), onclick: (ev) => {
        st.tag = id; haptic("tap");
        [...ev.currentTarget.parentNode.children].forEach((b) => b.setAttribute("aria-pressed", String(b === ev.currentTarget)));
      } }, label)));
    const locked = !isNew && item.stub;
    return formShell(isNew ? "Новый черновик" : "Правка статьи", [
      h("p", { class: "hint" }, isNew
        ? "Создаётся черновик: на сайте его не видно. Текст статьи пишется на сайте в админке, здесь только название, описание, тип и дата."
        : `Адрес: /blog/${item.slug} (не меняется). Текст здесь не правится: его меняют на сайте в админке.`),
      isNew ? field("Адрес (латиница, цифры, дефис)", slug, 60) : null,
      field("Заголовок", title, 200), field("Описание", summary, 400),
      useKit() ? KIT.cell({ title: "Тип", extra: tagSeg }) : h("div", { class: "field" }, h("span", { class: "lab" }, "Тип"), tagSeg),
      field("Дата публикации", date),
      isNew ? null : switchRow("Показывать на сайте", () => (locked ? false : st.published), (v) => { if (!locked) st.published = v; }),
      locked ? h("p", { class: "hint info" }, "Текст ещё не написан (заглушка), публиковать нельзя. Допишите статью на сайте в админке.") : null,
    ].filter(Boolean), save, () => snap() !== was);
  }

  function tipForm(item) {
    const isNew = !item;
    const st = { published: isNew ? true : item.published };
    const title = h("input", { class: "input", type: "text", maxlength: "120", autocomplete: "off", placeholder: "Например: Включите двухфакторную защиту" });
    const body = h("textarea", { class: "input", rows: "6", maxlength: "500", placeholder: "Коротко и по делу, до 500 знаков" });
    const sort = h("input", { class: "input", type: "number", inputmode: "numeric", min: "-999999", max: "999999", step: "1" });
    title.value = isNew ? "" : item.title; body.value = isNew ? "" : item.body; sort.value = String(isNew ? 0 : item.sort);
    const was = JSON.stringify([title.value, body.value, sort.value, st.published]);
    const dirty = () => JSON.stringify([title.value, body.value, sort.value, st.published]) !== was;
    const save = async () => {
      const n = Number(sort.value);
      if (!title.value.trim()) throw new Error(FIELD_ERR.bad_title);
      if (!body.value.trim()) throw new Error(FIELD_ERR.bad_body);
      if (sort.value.trim() === "" || !Number.isInteger(n) || Math.abs(n) >= 1e6) throw new Error("Порядок: целое число.");
      try {
        await api("POST", "tips/save", { id: isNew ? undefined : item.id, updated_at: isNew ? undefined : item.updated_at, title: title.value, body: body.value, sort: n, published: st.published });
      } catch (e) { saveError(e); }
      return isNew ? "Совет добавлен." : "Совет сохранён.";
    };
    return formShell(isNew ? "Новый совет" : "Правка совета", [
      field("Заголовок", title, 120), field("Текст", body, 500), field("Порядок (меньше число, выше в списке)", sort),
      switchRow("Показывать на сайте", () => st.published, (v) => { st.published = v; })], save, dirty);
  }

  function pageForm(item) {
    const st = { published: item.published, in_menu: item.in_menu };
    const title = h("input", { class: "input", type: "text", maxlength: "120", autocomplete: "off" });
    const sort = h("input", { class: "input", type: "number", inputmode: "numeric", min: "-999999", max: "999999", step: "1" });
    title.value = item.title; sort.value = String(item.sort);
    const was = JSON.stringify([title.value, sort.value, st.published, st.in_menu]);
    const dirty = () => JSON.stringify([title.value, sort.value, st.published, st.in_menu]) !== was;
    const save = async () => {
      const n = Number(sort.value);
      if (!title.value.trim()) throw new Error(FIELD_ERR.bad_title);
      if (sort.value.trim() === "" || !Number.isInteger(n) || Math.abs(n) >= 1e6) throw new Error("Порядок: целое число.");
      try {
        await api("POST", "pages/save", { id: item.id, updated_at: item.updated_at, title: title.value, sort: n, in_menu: st.in_menu, published: st.published });
      } catch (e) { saveError(e); }
      return "Страница сохранена.";
    };
    return formShell("Правка страницы", [
      h("p", { class: "hint" }, `Адрес: /p/${item.slug}. Текст и адрес здесь не меняются.`),
      field("Название", title, 120), field("Порядок (меньше число, выше в меню)", sort),
      switchRow("Показывать на сайте", () => st.published, (v) => { st.published = v; }),
      switchRow("Ссылка в меню", () => st.in_menu, (v) => { st.in_menu = v; })], save, dirty);
  }

  function userChips(u) {
    const chip = (t, tone) => (useKit() ? KIT.chip(t, tone) : h("span", { class: "chip" + (tone ? " " + tone : "") }, t));
    return [u.admin ? chip("админ") : null, u.blocked ? chip("заблокирован", "bad") : null, u.verified ? null : chip("почта не подтверждена", "warn")];
  }

  // ---------- люди: пользователи и сообщения ----------
  let peopleSub = "users";    // "users" | "messages"
  let unreadCount = 0;
  let userQuery = "";
  let msgFilter = "all";      // "all" | "unread"

  // Число непрочитанных: бейдж на вкладке и подпись в переключателе раздела.
  function setUnread(n) {
    unreadCount = Math.max(0, Number(n) || 0);
    renderNav();
    const b = viewEl.querySelector(".seg-msg");
    if (b) b.textContent = unreadCount ? `Сообщения · ${unreadCount}` : "Сообщения";
  }
  function peopleSegKit() {
    const box = KIT.seg([{ id: "users", label: "Пользователи" }, { id: "messages", label: unreadCount ? `Сообщения · ${unreadCount}` : "Сообщения" }], peopleSub, (id) => { peopleSub = id; load(); });
    box.children[1].classList.add("seg-msg");
    return h("div", { class: "k-segwrap" }, box);
  }
  const peopleSeg = () => useKit() ? peopleSegKit() : h("div", { class: "seg wide", role: "group", "aria-label": "Раздел" },
    h("button", { type: "button", "aria-pressed": String(peopleSub === "users"), onclick: () => { peopleSub = "users"; load(); } }, "Пользователи"),
    h("button", { class: "seg-msg", type: "button", "aria-pressed": String(peopleSub === "messages"), onclick: () => { peopleSub = "messages"; load(); } },
      unreadCount ? `Сообщения · ${unreadCount}` : "Сообщения"));

  const userRowKit = (u) => {
    const el = KIT.cell({ lead: ava(u.email, u.id), title: u.email, sub: `№${u.id} · регистрация ${fmtDate(u.created_at)}${u.username ? ` · ${u.username}` : ""}`,
      extra: userChips(u).some(Boolean) ? h("span", { class: "k-chips" }, userChips(u)) : null, chevron: true, onClick: () => { openUser = u.id; load(); } });
    el.classList.add("person");
    return el;
  };
  const userRow = (u) => useKit() ? userRowKit(u) : h("button", { class: "list-btn person", type: "button", onclick: () => { openUser = u.id; load(); } },
    ava(u.email, u.id),
    h("div", { class: "grow" }, h("div", { class: "title" }, u.email), h("div", {}, userChips(u)),
      h("div", { class: "meta" }, `№${u.id} · регистрация ${fmtDate(u.created_at)}`, u.username ? ` · ${u.username}` : "")));

  async function usersPane() {
    const info = h("p", { class: "hint", "aria-live": "polite" });
    const list = h("div", { class: useKit() ? "k-group" : "list" });
    let seq = 0, timer = 0;
    async function fill() {
      const my = ++seq;
      try {
        const r = await api("GET", "users" + (userQuery ? "?q=" + encodeURIComponent(userQuery) : ""));
        if (my !== seq) return;
        setUnread(r.unread);
        info.textContent = userQuery ? `Найдено: ${r.users.length}` : `Показаны последние ${r.users.length} из ${r.total}. Почты скрыты маской.`;
        list.replaceChildren(...(r.users.length ? r.users.map(userRow)
          : [empty(userQuery ? "Никого не нашли. Ищите по номеру, никнейму или части почты." : "Пользователей пока нет.")]));
      } catch (e) { if (my === seq) list.replaceChildren(errBox(e)); }
    }
    const input = h("input", {
      class: "search", type: "search", inputmode: "search", placeholder: "Поиск: номер, никнейм, часть почты", "aria-label": "Поиск пользователей",
      maxlength: "60", autocomplete: "off", autocapitalize: "off", spellcheck: "false", value: userQuery,
      oninput: () => { userQuery = input.value.trim(); clearTimeout(timer); timer = setTimeout(fill, 350); },
    });
    await fill();
    return [h("div", { class: "searchbox" }, input), info, list];
  }

  async function userCard() {
    const { user: u } = await api("GET", "users/" + openUser);
    const mini = (v, l) => h("div", { class: "mini" }, h("div", { class: "v" }, v), h("div", { class: "l" }, l));
    const actions = u.admin
      ? [h("p", { class: "hint" }, "Администратора через панель трогать нельзя: ни блокировать, ни удалять.")]
      : [u.blocked ? h("button", { class: "btn small", type: "button", onclick: () => afterDanger(dangerous("unb", u.id)) }, "Разблокировать")
          : h("button", { class: "btn small danger", type: "button", onclick: () => afterDanger(dangerous("blk", u.id)) }, "Заблокировать"),
        h("button", { class: "btn small ghost", type: "button", onclick: () => afterDanger(dangerous("out", u.id)) }, "Завершить все сессии")];
    const backBtn = h("button", { class: "btn small ghost", type: "button", "data-back": "1", onclick: () => { openUser = null; load(); } }, "← К списку");
    if (useKit()) {
      const K = KIT, run = (act) => () => afterDanger(dangerous(act, u.id));
      return [backBtn,
        K.group([K.cell({ lead: ava(u.email, u.id, true), title: u.email, sub: `№${u.id}${u.username ? ` · ${u.username}` : ""}` }),
          userChips(u).some(Boolean) ? h("div", { class: "k-text k-chips" }, userChips(u)) : null]),
        h("div", { class: "k-gap-s" }),
        K.stats([K.stat({ value: fmtDate(u.created_at), label: "Регистрация" }), K.stat({ value: u.last_login ? fmtTime(u.last_login) : "—", label: "Последний вход" }),
          K.stat({ value: String(u.sessions), label: "Сессий" }), K.stat({ value: String(u.fails_24h), label: "Неудач за 24 ч", bad: u.fails_24h > 0 })]),
        u.blocked && u.blocked_at ? h("p", { class: "k-section-f" }, "Заблокирован с " + fmtTime(u.blocked_at)) : null,
        h("div", { class: "k-gap" }),
        u.admin ? K.section(null, K.group([]), "Администратора через панель трогать нельзя: ни блокировать, ни удалять.")
          : [K.section("Действия", K.group([
              u.blocked ? K.cell({ icon: "check", color: "green", title: "Разблокировать", chevron: true, onClick: run("unb") }) : K.cell({ icon: "lock", color: "red", title: "Заблокировать", danger: true, chevron: true, onClick: run("blk") }),
              K.cell({ icon: "clock", color: "gray", title: "Завершить все сессии", chevron: true, onClick: run("out") })], { icons: true })),
            K.section("Опасная зона", K.group([K.cell({ icon: "trash", color: "red", title: "Удалить пользователя", danger: true, onClick: run("delu") })], { icons: true }),
              "Удаление нельзя отменить. Сначала подтвердите здесь, потом нажмите кнопку в чате с ботом.")]];
    }
    return [
      backBtn,
      h("div", { class: "card profile" },
        h("div", { class: "row who" }, ava(u.email, u.id, true),
          h("div", { class: "grow" }, h("div", { class: "title" }, u.email),
            h("div", { class: "meta" }, `№${u.id}`, u.username ? ` · ${u.username}` : ""), h("div", {}, userChips(u)))),
        h("div", { class: "minis" }, mini(fmtDate(u.created_at), "Регистрация"), mini(u.last_login ? fmtTime(u.last_login) : "—", "Последний вход"),
          mini(String(u.sessions), "Сессий"), mini(String(u.fails_24h), "Неудач за 24 ч")),
        u.blocked && u.blocked_at ? h("p", { class: "meta" }, "Заблокирован с " + fmtTime(u.blocked_at)) : null,
        h("div", { class: "actions" }, actions)),
      u.admin ? null : h("div", { class: "card zone" },
        h("div", { class: "title" }, "Опасная зона"),
        h("p", { class: "hint" }, "Удаление нельзя отменить. Сначала подтвердите здесь, потом нажмите кнопку в чате с ботом."),
        h("button", { class: "btn small danger", type: "button", onclick: () => afterDanger(dangerous("delu", u.id)) }, "Удалить пользователя")),
    ];
  }

  async function messagesPane() {
    let items = [], hasMore = false, total = 0;
    const bar = h("div", { class: "bar" });
    const info = h("p", { class: "hint", "aria-live": "polite" });
    const list = h("div", { class: useKit() ? "k-msglist" : "list" });
    const more = h("div", { class: "more" });

    function paintBar() {
      if (useKit()) {
        bar.replaceChildren(KIT.seg([{ id: "all", label: "Все" }, { id: "unread", label: "Непрочитанные" }], msgFilter, (id) => { msgFilter = id; fetchPage(true); }),
          unreadCount ? KIT.button("Прочитать все", readAll, "soft", { small: true }) : null);
        return;
      }
      bar.replaceChildren(
        h("div", { class: "seg", role: "group", "aria-label": "Фильтр" },
          [["all", "Все"], ["unread", "Непрочитанные"]].map(([v, t]) =>
            h("button", { type: "button", "aria-pressed": String(msgFilter === v), onclick: () => { msgFilter = v; fetchPage(true); } }, t))),
        unreadCount ? h("button", { class: "btn small ghost", type: "button", onclick: readAll }, "Прочитать все") : null);
    }
    function paintList() {
      info.textContent = total ? (msgFilter === "unread" ? `Непрочитанных: ${total}` : `Всего сообщений: ${total}. Почты скрыты маской.`) : "";
      list.replaceChildren(...(items.length ? items.map(msgCard) : [empty(msgFilter === "unread" ? "Непрочитанных сообщений нет." : "Сообщений пока нет.")]));
      more.replaceChildren(...(hasMore ? [useKit() ? KIT.button("Показать ещё", () => fetchPage(false), "soft", { block: true }) : h("button", { class: "btn ghost", type: "button", onclick: () => fetchPage(false) }, "Показать ещё")] : []));
    }
    async function fetchPage(reset) {
      const before = reset || !items.length ? "" : "&before=" + items[items.length - 1].id;
      try {
        const r = await api("GET", `messages?filter=${msgFilter}${before}`);
        setUnread(r.unread);
        items = reset ? r.messages : items.concat(r.messages);
        hasMore = r.has_more; total = r.total;
        paintBar(); paintList();
      } catch (e) { if (reset) list.replaceChildren(errBox(e)); else toast(errText(e)); }
    }
    async function readAll() {
      try {
        const r = await api("POST", "messages/read_all", {});
        items.forEach((m) => { m.read = true; });
        setUnread(0); paintBar(); paintList();
        toast(r.changed ? `Прочитано: ${r.changed}` : "Всё уже прочитано."); haptic("ok");
      } catch (e) { toast(errText(e)); haptic("err"); }
    }

    // Карточка сообщения: длинный текст сворачивается, при раскрытии сообщение помечается прочитанным.
    function msgCard(m) {
      const long = m.body.length > 220 || m.body.split("\n").length > 4;
      let open = !long;
      const body = h("div", { class: "body msg-body" });
      const toggle = long ? h("button", { class: useKit() ? "k-link-btn" : "link", type: "button", "aria-expanded": "false", onclick: flip }) : null;
      const K = useKit();
      const readBtn = K ? KIT.button("", () => setRead(!m.read), "soft", { small: true }) : h("button", { class: "btn small ghost", type: "button", onclick: () => setRead(!m.read) });
      const card = K ? h("div", { class: "k-group k-msgcard" },
        KIT.cell({ lead: ava(m.name, m.id), title: m.name, sub: m.email, value: fmtTime(m.created_at) }), body, toggle,
        h("div", { class: "k-row k-pad" }, readBtn, KIT.button("Удалить", remove, "danger-soft", { small: true })))
        : h("div", { class: "card msg" },
        h("div", { class: "row" }, ava(m.name, m.id),
          h("div", { class: "grow" }, h("div", { class: "title" }, m.name), h("div", { class: "meta" }, m.email)),
          h("div", { class: "meta when" }, fmtTime(m.created_at))),
        body, toggle,
        h("div", { class: "actions" }, readBtn, h("button", { class: "btn small danger", type: "button", onclick: remove }, "Удалить")));
      function paint() {
        card.classList.toggle("unread", !m.read);
        body.classList.toggle("clamp", !open);
        body.textContent = m.body;
        if (toggle) { toggle.textContent = open ? "Свернуть" : "Показать полностью"; toggle.setAttribute("aria-expanded", String(open)); }
        readBtn.textContent = m.read ? "Отметить непрочитанным" : "Прочитано";
      }
      function flip() { open = !open; paint(); if (open && !m.read) setRead(true); }
      async function setRead(read) {
        try {
          const r = await api("POST", "messages/read", { id: m.id, read });
          m.read = read; setUnread(r.unread); paint(); paintBar(); haptic("tap");
        } catch (e) { toast(errText(e)); haptic("err"); }
      }
      async function remove() {
        const r = await dangerous("delm", m.id);
        if (!r) return;
        items = items.filter((x) => x.id !== m.id);
        total = Math.max(0, total - 1);
        if (!m.read) setUnread(unreadCount - 1);
        paintBar(); paintList();
      }
      paint();
      return card;
    }

    await fetchPage(true);
    return [bar, info, list, more];
  }

  async function viewPeople() {
    if (openUser != null) return userCard();
    const pane = peopleSub === "messages" ? await messagesPane() : await usersPane();   // сначала данные: они обновляют число непрочитанных
    return [peopleSeg(), pane];
  }

  const EVENTS = {
    "login.fail": "Неудачный вход", "login.blocked": "Вход заблокирован (лимит попыток)", "signup.blocked": "Регистрация заблокирована (лимит)",
    "reset.blocked": "Сброс пароля заблокирован (лимит)", "mfa.blocked": "Код 2FA заблокирован (лимит)", "mfa.fail": "Неверный код 2FA",
    "login.ok.admin": "Вход администратора", "login.blocked_user": "Вход заблокированного пользователя", "login.unverified": "Вход с неподтверждённой почтой",
    "reset.fail": "Неудачный сброс пароля", "password.fail": "Неверный пароль при смене", "password.changed": "Пароль изменён",
    "password.blocked": "Смена пароля заблокирована (лимит)", "mfa.enabled": "2FA включена", "mfa.enable.fail": "Неудачное включение 2FA",
    "tgapp.denied": "Отказ во входе в панель", "login.ok": "Вход на сайт", "account.logout_others": "Выход на других устройствах",
  };
  const ADMIN_NOUN = { posts: "статья", tips: "совет", pages: "страница", portfolio: "портфолио", messages: "сообщение", users: "пользователь" };
  const ADMIN_VERB = { create: "создано", update: "изменено", delete: "удалено" };
  const TG_ACT = { hide: "скрыта статья", show: "показана статья", delete: "удалена статья", block: "заблокирован", unblock: "разблокирован", logout: "завершены сессии", publish: "опубликован черновик", reject: "отклонён черновик", draft: "создан черновик",
    deluser: "удалён пользователь", delmsg: "удалено сообщение", readall: "все сообщения прочитаны",
    outadmin: "завершены входы админа на сайте", portfolio: "изменено портфолио",
    postnew: "создан черновик статьи", postedit: "изменены данные статьи",
    tipnew: "добавлен совет", tipedit: "изменён совет", tipshow: "показан совет", tiphide: "скрыт совет", deltip: "удалён совет",
    pageedit: "изменена страница", pageshow: "показана страница", pagehide: "скрыта страница", delpage: "удалена страница" };
  function eventLabel(ev) {
    if (EVENTS[ev]) return EVENTS[ev];
    const m = /^tg\.(app\.)?(\w+)$/.exec(ev);
    if (m && TG_ACT[m[2]]) return `${m[1] ? "Панель" : "Бот"}: ${TG_ACT[m[2]]}`;
    const am = /^admin\.(\w+)\.(\w+)$/.exec(ev);
    if (am && ADMIN_NOUN[am[1]] && ADMIN_VERB[am[2]]) return `Сайт (админка): ${ADMIN_VERB[am[2]]} — ${ADMIN_NOUN[am[1]]}`;
    if (ev.startsWith("admin.")) return "Сайт (админка): " + ev.slice(6);
    return ev;
  }

  let eventKind = "all";
  const EVENT_KINDS = [["all", "Все"], ["logins", "Входы"], ["problems", "Сбои"], ["actions", "Действия"]];
  const eventCard = (e) => useKit() ? KIT.cell({ title: eventLabel(e.event), sub: [e.actor, e.ip ? "IP " + e.ip : null, e.detail].filter(Boolean).join(" · ") || "—", value: fmtTime(e.ts) }) : h("div", { class: "card" },
    h("div", { class: "row" }, h("div", { class: "title grow" }, eventLabel(e.event)), h("div", { class: "meta" }, fmtTime(e.ts))),
    h("div", { class: "meta" }, [e.actor, e.ip ? "IP " + e.ip : null, e.detail].filter(Boolean).join(" · ") || "—"));

  async function viewEvents() {
    const first = await api("GET", "events?kind=" + eventKind);
    const kinds = useKit() ? h("div", { class: "k-segwrap" }, KIT.seg(EVENT_KINDS.map(([id, label]) => ({ id, label })), eventKind, (id) => { eventKind = id; load(); }, { tall: true }))
      : h("div", { class: "seg wide", role: "group", "aria-label": "Тип событий" },
      EVENT_KINDS.map(([id, label]) => h("button", { type: "button", "aria-pressed": String(eventKind === id), onclick: () => { eventKind = id; load(); } }, label)));
    const list = h("div", { class: useKit() ? "k-group" : "evlist" }, first.events.map(eventCard));
    let cursor = first.events.length ? first.events[first.events.length - 1].id : null;
    const moreBtn = h("button", { class: useKit() ? "k-btn k-soft k-block" : "btn ghost", type: "button" }, "Показать ещё");
    moreBtn.hidden = !first.more;
    moreBtn.addEventListener("click", async () => {
      if (moreBtn.disabled) return;
      moreBtn.disabled = true; moreBtn.textContent = "Загружаю…";
      try {
        const nx = await api("GET", `events?kind=${eventKind}&before=${cursor}`);
        nx.events.forEach((e) => list.append(eventCard(e)));
        if (nx.events.length) cursor = nx.events[nx.events.length - 1].id;
        moreBtn.hidden = !nx.more;
      } catch (e) { toast(errText(e)); }
      moreBtn.disabled = false; moreBtn.textContent = "Показать ещё";
    });
    return [kinds, h("p", { class: "hint" }, "Почта и IP скрыты маской. Журнал только для чтения."),
      first.events.length ? list : empty("Событий этого типа пока нет."), h("div", { class: "bar" }, moreBtn)];
  }

  // ---------- настройки (пока только внешний вид; уведомления, безопасность и сайт придут следующими этапами) ----------
  const ACCENT_NAMES = { red: "Красный", green: "Зелёный", blue: "Синий", orange: "Оранжевый", purple: "Фиолетовый" };
  function setPref(key, value) {
    prefs[key] = value;
    savePrefs(); applyPrefs(); syncGyro();
    if (key === "style") renderChrome();
    renderSettings();
  }
  async function toggleTilt() {
    if (!prefs.tilt && !(await askGyro())) { toast("Телефон не дал доступ к датчику наклона."); renderSettings(); return; }
    setPref("tilt", !prefs.tilt);
  }
  function settingsNodes() {
    const seg = (key, items, label, off) => h("div", { class: "seg wide", role: "group", "aria-label": label },
      items.map(([val, text]) => h("button", { type: "button", "aria-pressed": String(prefs[key] === val), disabled: !!off, onclick: () => setPref(key, val) }, text)));
    const tgStyle = prefs.style === "k";
    const tiltOff = !gyroSupported || !tiltAllowed();
    return [
      h("div", { class: "set" }, h("div", { class: "set-title" }, "Стиль"), seg("style", [["k", "Telegram"], ["cz", "CyberZen"]], "Стиль"),
        h("p", { class: "hint" }, "«CyberZen» как на сайте: бумага, чёрные рамки, жёсткие тени. «Telegram» (по умолчанию): как родное приложение, цвета из вашей темы.")),
      h("div", { class: "set" }, h("div", { class: "set-title" }, "Тема"), seg("theme", [["auto", "Авто"], ["light", "Светлая"], ["dark", "Тёмная"]], "Тема")),
      h("div", { class: "set" }, h("div", { class: "set-title" }, "Цвет акцента"),
        h("div", { class: "swatches", role: "group", "aria-label": "Цвет акцента" },
          OPTS.accent.map((c) => h("button", { class: "sw", type: "button", "data-c": c, "aria-label": ACCENT_NAMES[c], "aria-pressed": String(prefs.accent === c), disabled: tgStyle, onclick: () => setPref("accent", c) }))),
        tgStyle ? h("p", { class: "hint" }, "В стиле «Telegram» цвет акцента берётся из темы Telegram.") : null),
      h("div", { class: "set" }, h("div", { class: "set-title" }, "3D-эффекты"), seg("fx", [["off", "Выкл"], ["css", "Объём"], ["full", "Объём + щит"]], "3D-эффекты", tgStyle),
        h("p", { class: "hint" }, "«Объём»: карточки с глубиной, наклон под пальцем, плавающая панель вкладок. «Объём + щит» добавляет 3D-сцену на «Обзоре»: она заметнее нагружает телефон и батарею."),
        tgStyle ? h("p", { class: "hint" }, "В стиле «Telegram» эти эффекты выключены. Они работают в стиле «CyberZen».") : null),
      h("div", { class: "set" }, h("div", { class: "set-head" },
        h("div", {}, h("div", { class: "set-title" }, "Наклон по датчику"), h("div", { class: "hint" }, gyroSupported ? "Карточки слегка поворачиваются вслед за телефоном." : "Этот телефон не отдаёт данные датчика.")),
        h("button", { class: "switch", type: "button", role: "switch", "aria-checked": String(prefs.tilt && !tiltOff), "aria-label": "Наклон по датчику", disabled: tiltOff, onclick: toggleTilt })),
        fxMode() === "off" && gyroSupported ? h("p", { class: "hint" }, "Включите 3D-эффекты, чтобы использовать наклон.") : null),
      h("div", { class: "set" }, h("button", { class: "btn ghost", type: "button", onclick: () => { Object.assign(prefs, DEFAULTS); savePrefs(); applyPrefs(); syncGyro(); renderSettings(); toast("Настройки сброшены."); } }, "Сбросить внешний вид")),
      h("p", { class: "hint" }, "Эти настройки хранятся только на этом телефоне. Уведомления бота, безопасность и настройки сайта появятся в следующих обновлениях."),
    ];
  }
  function renderSettings() {
    if (tab !== "settings") return;
    destroyHero();
    viewEl.replaceChildren(...settingsAll().flat(3).filter(Boolean));
    mountHero();
  }
  // «Мой профиль»: аккаунт администратора на сайте. Только чтение и один опасный сброс; пароль и анкета правятся на сайте.
  let profileData = null, profileErr = null;
  async function loadProfile() {
    try { profileData = await api("GET", "profile"); profileErr = null; } catch (e) { profileData = null; profileErr = e; }
  }
  function profileNodeCz() {
    if (!profileData) return h("div", { class: "card hint" }, "Профиль недоступен: ", errText(profileErr));
    const pr = profileData;
    const mini = (v, l) => h("div", { class: "mini" }, h("div", { class: "v" }, v), h("div", { class: "l" }, l));
    return h("div", { class: "card profile" },
      h("h2", {}, "Мой профиль"),
      h("div", { class: "row who" }, ava(pr.email, pr.id, true),
        h("div", { class: "grow" }, h("div", { class: "title" }, pr.email), h("div", { class: "meta" }, h("span", { class: "chip" }, "админ"), ` аккаунт создан ${fmtDate(pr.created_at)}`))),
      h("div", { class: "minis" }, mini(String(pr.sessions), "Входов на сайте"), mini(pr.logins.length > 1 ? fmtTime(pr.logins[1].ts) : "—", "Предыдущий вход"),
        mini(String(pr.fails24), "Неудач за 24 ч"), mini(pr.logins.length ? fmtTime(pr.logins[0].ts) : "—", "Последний вход")),
      pr.logins.length ? h("div", { class: "hint" }, "Последние входы: ", pr.logins.map((l) => `${fmtTime(l.ts)} (${l.ip || "IP неизвестен"})`).join("; ")) : null,
      h("div", { class: "actions" }, h("button", { class: "btn small danger", type: "button", onclick: () => afterDanger(dangerous("outa", pr.id)) }, "Завершить все входы на сайте")),
      h("p", { class: "hint" }, "Пароль и анкета меняются на сайте (/admin, вкладка «Профиль»): с телефона их не трогаем, так безопаснее."));
  }
  function profileNodesKit() {
    const K = KIT;
    if (!profileData) return [K.section("Мой профиль", K.group([K.cell({ icon: "alert", color: "orange", title: "Профиль недоступен", sub: errText(profileErr) })], { icons: true}))];
    const pr = profileData;
    return [
      K.section("Мой профиль", K.group([K.cell({ lead: ava(pr.email, pr.id, true), title: pr.email, sub: `Админ · аккаунт создан ${fmtDate(pr.created_at)}` })])),
      K.h("div", { class: "k-gap-s" }),
      K.stats([K.stat({ value: String(pr.sessions), label: "Входов на сайте" }), K.stat({ value: pr.logins.length ? fmtTime(pr.logins[0].ts) : "—", label: "Последний вход" }),
        K.stat({ value: pr.logins.length > 1 ? fmtTime(pr.logins[1].ts) : "—", label: "Предыдущий вход" }), K.stat({ value: String(pr.fails24), label: "Неудач за 24 ч", bad: pr.fails24 > 0 })]),
      pr.logins.length ? [K.h("div", { class: "k-gap" }), K.section("Последние входы", K.group(pr.logins.map((l) => K.cell({ title: fmtTime(l.ts), sub: l.ip ? "IP " + l.ip : "IP неизвестен" }))))] : null,
      K.h("div", { class: "k-gap" }),
      K.section(null, K.group([K.cell({ icon: "lock", color: "red", title: "Завершить все входы на сайте", danger: true, onClick: () => afterDanger(dangerous("outa", pr.id)) })], { icons: true }),
        "Пароль и анкета меняются на сайте (/admin, вкладка «Профиль»): с телефона их не трогаем, так безопаснее."),
    ];
  }
  function settingsKit() {
    const K = KIT;
    const segRow = (key, items) => K.group([h("div", { class: "k-pad" }, K.seg(items.map(([id, label]) => ({ id, label })), prefs[key], (id) => setPref(key, id)))]);
    const tiltOff = !gyroSupported || !prefs.shield;
    const tiltToggle = K.toggle(!!(prefs.tilt && !tiltOff), "Наклон по датчику", () => toggleTilt());
    if (tiltOff) tiltToggle.disabled = true;
    return [
      K.section("Стиль", segRow("style", [["k", "Telegram"], ["cz", "CyberZen"]]), "«Telegram»: как родное приложение, цвета из вашей темы. «CyberZen»: как на сайте, с объёмом и 3D."),
      K.section("Тема", segRow("theme", [["auto", "Авто"], ["light", "Светлая"], ["dark", "Тёмная"]])),
      K.section("Цвета", K.group([K.cell({ icon: "palette", color: "purple", title: "Цвет акцента", value: "из темы Telegram" })], { icons: true }), "Свой цвет акцента выбирается в стиле «CyberZen»."),
      K.section("3D", K.group([
        K.cell({ icon: "cube", color: "teal", title: "3D-щит", sub: "Живая 3D-сцена ниже. Заметно нагружает телефон и батарею.", extra: K.toggle(!!prefs.shield, "3D-щит", (v) => setPref("shield", v)) }),
        K.cell({ icon: "sliders", color: "gray", title: "Наклон по датчику", sub: !gyroSupported ? "Этот телефон не отдаёт данные датчика." : prefs.shield ? "Щит поворачивается вслед за телефоном." : "Включите 3D-щит, чтобы использовать наклон.", extra: tiltToggle }),
      ], { icons: true })),
      prefs.shield ? [K.h("div", { class: "k-gap-s" }), shieldKit()] : null,
      K.h("div", { class: "k-gap" }),
      K.section(null, K.group([K.cell({ title: "Сбросить внешний вид", link: true, onClick: () => { Object.assign(prefs, DEFAULTS); savePrefs(); applyPrefs(); syncGyro(); renderChrome(); renderSettings(); toast("Настройки сброшены."); } })]),
        "Эти настройки хранятся только на этом телефоне. Уведомления бота, безопасность и настройки сайта появятся в следующих обновлениях."),
    ];
  }
  const settingsAll = () => (useKit() ? [profileNodesKit(), settingsKit()] : [profileNodeCz(), settingsNodes()]);
  async function viewSettings() { await loadProfile(); return settingsAll(); }

  const VIEWS = { overview: viewOverview, content: viewContent, people: viewPeople, events: viewEvents, settings: viewSettings };
  const TABS = [["overview", "▦", "Обзор"], ["content", "✎", "Контент"], ["people", "☺", "Люди"], ["events", "⚑", "События"], ["settings", "⚙", "Настройки"]];

  async function load() {
    const my = ++renderId;
    destroyHero();
    viewEl.replaceChildren(loading());
    try {
      const out = await VIEWS[tab]();
      if (my !== renderId) return;
      viewEl.replaceChildren(...[out].flat(3).filter(Boolean));
      if (prefs.style === "k") { viewEl.classList.remove("k-view-in"); void viewEl.offsetWidth; viewEl.classList.add("k-view-in"); }
      syncHeader();
      if (tab === "overview" || tab === "settings") mountHero();
    } catch (e) {
      if (my === renderId) viewEl.replaceChildren(errBox(e));
    }
  }
  function switchTab(t, sub) { tab = t; openUser = null; editing = null; if (t === "people" && sub) peopleSub = sub; renderChrome(); load(); window.scrollTo(0, 0); haptic("tap"); }

  const KIT = window.TGKit || null;
  const TAB_ICONS = { overview: "grid", content: "edit", people: "users", events: "bell", settings: "sliders" };
  const TAB_TITLES = { overview: "Обзор", content: "Контент", people: "Люди", events: "События", settings: "Настройки" };
  const nav = h("nav", { class: "tabs", role: "tablist", "aria-label": "Разделы" });
  const topEl = h("div", { class: "top" });
  const useKit = () => prefs.style === "k" && !!KIT;
  function renderNav() {
    nav.className = useKit() ? "k-tabbar" : "tabs";
    nav.replaceChildren(...TABS.map(([id, ic, label]) => {
      const badge = id === "people" && unreadCount
        ? h("span", { class: useKit() ? "k-badge k-danger" : "badge", role: "img", "aria-label": `непрочитанных сообщений: ${unreadCount}` }, unreadCount > 99 ? "99+" : String(unreadCount)) : null;
      const icon = useKit() ? KIT.icon(TAB_ICONS[id]) : h("span", { class: "ic", "aria-hidden": "true" }, ic);
      return h("button", { type: "button", role: "tab", "aria-selected": String(id === tab), onclick: () => switchTab(id) }, icon, label, badge);
    }));
  }
  // Шапка: в новом стиле это заголовок раздела, кнопка «назад» на вложенных экранах (она нажимает штатную кнопку «Назад» экрана,
  // поэтому вопрос «выйти без сохранения?» работает как раньше) и «обновить». В старом стиле остаётся прежняя шапка.
  function renderTop() {
    if (!useKit()) {
      topEl.className = "top";
      topEl.replaceChildren(h("h1", {}, "CyberZen"), h("button", { class: "btn ghost icon", type: "button", "aria-label": "Обновить", onclick: () => load() }, "⟳"));
      return;
    }
    topEl.className = "k-top";
    const sub = !!viewEl.querySelector("[data-back]");
    const back = sub ? h("button", { type: "button", class: "k-iconbtn", "aria-label": "Назад", onclick: () => { const b = viewEl.querySelector("[data-back]"); if (b) b.click(); } }, KIT.icon("chevL")) : null;
    topEl.replaceChildren(h("div", { class: "k-top-l" }, back, h("h1", { class: "k-title" }, TAB_TITLES[tab])),
      h("button", { type: "button", class: "k-iconbtn", "aria-label": "Обновить", onclick: () => { haptic("tap"); load(); } }, KIT.icon("refresh")));
  }
  // Нативная кнопка «Назад» Telegram: видна на вложенных экранах нового стиля и нажимает ту же кнопку «Назад» в странице.
  let nativeBack = false;
  function syncNativeBack() {
    const want = useKit() && !!viewEl.querySelector("[data-back]");
    if (want === nativeBack) return;
    nativeBack = want;
    tgEvent("web_app_setup_back_button", { is_visible: want });
  }
  tgHandlers.back_button_pressed = () => { const b = viewEl.querySelector("[data-back]"); if (b) { haptic("tap"); b.click(); } };
  const syncHeader = () => { renderTop(); syncNativeBack(); };
  function renderChrome() { renderTop(); renderNav(); }

  function start() {
    applyPrefs();
    syncGyro();
    if (!initData) {
      root.replaceChildren(h("div", { class: "err", role: "alert" }, "Это панель владельца сайта. Она открывается только из Telegram: отправьте боту команду /app и нажмите кнопку «Открыть панель»."));
      return;
    }
    root.replaceChildren(
      topEl, viewEl, nav);
    renderChrome();
    load().then(() => { tgEvent("web_app_ready"); tgEvent("web_app_expand"); });
  }
  start();
})();
