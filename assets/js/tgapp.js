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
  const fmtDay = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  const fmtDate = (ts) => { const d = new Date((ts + 5 * 3600) * 1000); return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`; };

  // ---------- данные запуска и тема ----------
  const launch = new URLSearchParams(location.hash.replace(/^#/, ""));
  const initData = launch.get("tgWebAppData") || "";

  function applyTheme() {
    let t = {};
    try { t = JSON.parse(launch.get("tgWebAppThemeParams") || "{}") || {}; } catch (_) { /* тема по умолчанию */ }
    const hex = (v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
    const set = (name, v) => { if (hex(v)) document.documentElement.style.setProperty(name, v); };
    set("--bg", t.bg_color); set("--text", t.text_color); set("--hint", t.hint_color);
    set("--card", t.secondary_bg_color || t.section_bg_color); set("--accent", t.button_color);
    set("--accent-text", t.button_text_color); set("--danger", t.destructive_text_color);
    if (hex(t.bg_color)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.bg_color.slice(i, i + 2), 16) / 255);
      document.documentElement.dataset.theme = 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 ? "dark" : "light";
    }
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
    network: "Нет связи с сервером.",
    server_error: "Ошибка сервера. Попробуйте позже.",
  };
  const errText = (e) => (e instanceof ApiError ? ERR[e.code] || `Ошибка: ${e.code}` : "Что-то пошло не так.");

  // ---------- подсказки и подтверждение ----------
  let toastTimer = 0;
  function toast(text) {
    document.querySelectorAll(".toast").forEach((t) => t.remove());
    const t = h("div", { class: "toast", role: "status" }, text);
    document.body.append(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 3500);
  }

  // Окно подтверждения опасного действия. Возвращает true, только если нажали «Подтвердить» до конца отсчёта.
  function confirmModal(text, seconds, danger) {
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
    const bars = vals.map((v, i) => {
      const hgt = (v / max) * IH;
      const r = s("rect", { class: "bar", x: PL + i * bw + gap / 2, y: PT + IH - hgt, width: Math.max(bw - gap, 0.5), height: Math.max(hgt, v ? 1 : 0), rx: 2 });
      svg.append(r); return r;
    });
    const readout = h("div", { class: "readout", "aria-live": "polite" }, defaultText);
    attachPointer(svg, days.length, (i) => {
      bars.forEach((b, j) => b.classList.toggle("sel", j === i));
      readout.textContent = `${fmtDay(days[i].day)}: ${vals[i]} ${unit}`;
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
      readout.textContent = `${fmtDay(days[i].day)}: ` + series.map((x) => `${x.label} ${days[i][x.key] || 0}`).join(", ");
    });
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${title}. Таблица данных ниже.`);
    const legend = h("div", { class: "legend" }, series.map((x) => h("span", {}, h("i", { class: x.cls === "l1" ? "c1" : "c2" }), x.label)));
    return h("div", { class: "chart" }, h("div", { class: "chart-head" }, h("span", { class: "chart-title" }, title)), legend, readout, svg);
  }

  function dataTable(days) {
    const cols = [["day", "День"], ["visitors", "Посет."], ["logins", "Входы"], ["fails", "Неудачи"], ["blocked", "Лимит"], ["newUsers", "Новые"]];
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

  const loading = () => h("p", { class: "boot" }, "Загрузка…");
  const errBox = (e) => h("div", { class: "err", role: "alert" }, errText(e));
  const empty = (t) => h("p", { class: "empty" }, t);

  function stat(value, label, note, opts = {}) {
    const inner = [h("div", { class: "v" }, value), h("div", { class: "l" }, label), note ? h("div", { class: "n" }, note) : null];
    return opts.onclick
      ? h("button", { class: "stat" + (opts.bad ? " bad" : ""), type: "button", onclick: opts.onclick }, inner)
      : h("div", { class: "stat" + (opts.bad ? " bad" : "") }, inner);
  }

  async function viewOverview() {
    const [sum, ser] = await Promise.all([api("GET", "summary"), api("GET", "series?days=" + rangeDays)]);
    const st = sum.stats, v = sum.visitors;
    const days = ser.days;
    const tiles = h("div", { class: "grid" },
      stat(v ? v.today : "—", "Посетителей сегодня", v ? `вчера ${v.yesterday}` : "счётчик не включён (миграция 0007)"),
      stat(st.users, "Пользователей", `новых за сутки: ${st.new24}`),
      stat(st.logins, "Входов за 24 ч"),
      stat(st.fails, "Неудачных входов", st.blocked ? `блокировок по лимиту: ${st.blocked}` : "за 24 часа", { bad: st.fails > 0 }),
      stat(st.pub, "Статей на сайте", `запланировано ${st.sched}, черновиков ${st.drafts}`),
      stat(st.unread, "Непрочитанных сообщений", "открыть список", { onclick: () => switchTab("content"), bad: st.unread > 0 }));
    const range = h("div", { class: "seg", role: "group", "aria-label": "Период" },
      [7, 30, 90].map((d) => h("button", { type: "button", "aria-pressed": String(d === rangeDays), onclick: () => { rangeDays = d; load(); } }, `${d} дн.`)));
    const sumV = days.reduce((a, d) => a + (d.visitors || 0), 0);
    const hasV = days.some((d) => d.visitors != null);
    const sumL = days.reduce((a, d) => a + d.logins, 0), sumF = days.reduce((a, d) => a + d.fails, 0);
    return [
      tiles,
      h("div", { class: "top" }, h("h2", {}, "Динамика"), range),
      hasV ? barChart("Посетители в день", days, "visitors", "посет.", `За период: ${sumV}. Коснитесь графика.`)
        : h("div", { class: "card hint" }, "Посетители не считаются: примените миграцию 0007."),
      lineChart("Входы и неудачные входы", days, [{ key: "logins", cls: "l1", label: "входы" }, { key: "fails", cls: "l2", label: "неудачи" }], `За период: входов ${sumL}, неудач ${sumF}. Коснитесь графика.`),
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

  async function dangerous(act, id) {
    let prep;
    try { prep = await api("POST", "action/prepare", { action: act, id }); } catch (e) { toast(errText(e)); return; }
    if (!(await confirmModal(prep.text, prep.expires_in, act !== "unb"))) return;
    try { const r = await api("POST", "action/confirm", { token: prep.token }); toast(r.text); } catch (e) { toast(errText(e)); }
    load();
  }

  const STATUS = { published: ["опубликована", "ok"], scheduled: ["запланирована", "warn"], draft: ["черновик", "warn"] };

  async function viewContent() {
    const [ps, ms] = await Promise.all([api("GET", "posts"), api("GET", "messages")]);
    const posts = ps.posts.length ? ps.posts.map((p) => {
      const [label, cls] = STATUS[p.status] || [p.status, "warn"];
      return h("div", { class: "card" },
        h("div", { class: "title" }, p.title),
        h("div", { class: "meta" }, p.post_date, " · ", h("span", { class: "chip " + cls }, label), " ", p.slug),
        h("div", { class: "actions" },
          h("button", { class: "btn small ghost", type: "button", onclick: () => togglePost(p) }, p.status === "draft" ? "Опубликовать" : "Скрыть"),
          h("button", { class: "btn small danger", type: "button", onclick: () => dangerous("del", p.id) }, "Удалить")));
    }) : [empty("Статей пока нет.")];
    const msgs = ms.messages.length ? ms.messages.map((m) => h("div", { class: "card" },
      h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "title" }, m.name), h("div", { class: "meta" }, m.email)), h("div", { class: "meta" }, fmtTime(m.created_at))),
      h("div", { class: "body" }, m.body))) : [empty("Непрочитанных сообщений нет.")];
    return [h("h2", {}, "Статьи"), posts, h("h2", {}, `Сообщения (непрочитанных: ${ms.total})`), msgs,
      ms.total ? h("p", { class: "hint" }, "Сообщения остаются непрочитанными, пока вы не откроете их в админке сайта.") : null];
  }

  function userChips(u) {
    return [u.admin ? h("span", { class: "chip" }, "админ") : null, u.blocked ? h("span", { class: "chip bad" }, "заблокирован") : null,
      u.verified ? null : h("span", { class: "chip warn" }, "почта не подтверждена")];
  }

  async function viewPeople() {
    if (openUser != null) {
      const { user: u } = await api("GET", "users/" + openUser);
      const back = h("button", { class: "btn small ghost", type: "button", onclick: () => { openUser = null; load(); } }, "← К списку");
      const actions = u.admin
        ? [h("p", { class: "hint" }, "Администратора через панель блокировать и разлогинивать нельзя.")]
        : [u.blocked ? h("button", { class: "btn small", type: "button", onclick: () => dangerous("unb", u.id) }, "Разблокировать")
            : h("button", { class: "btn small danger", type: "button", onclick: () => dangerous("blk", u.id) }, "Заблокировать"),
          h("button", { class: "btn small ghost", type: "button", onclick: () => dangerous("out", u.id) }, "Завершить все сессии")];
      return [back, h("div", { class: "card" },
        h("div", { class: "title" }, u.email), h("div", {}, userChips(u)),
        h("div", { class: "row" }, h("span", { class: "meta" }, "Никнейм"), h("span", {}, u.username || "—")),
        h("div", { class: "row" }, h("span", { class: "meta" }, "Зарегистрирован"), h("span", {}, fmtDate(u.created_at))),
        h("div", { class: "row" }, h("span", { class: "meta" }, "Последний вход"), h("span", {}, u.last_login ? fmtTime(u.last_login) : "нет данных")),
        h("div", { class: "row" }, h("span", { class: "meta" }, "Неудачных входов за 24 ч"), h("span", {}, u.fails_24h)),
        h("div", { class: "row" }, h("span", { class: "meta" }, "Активных сессий"), h("span", {}, u.sessions)),
        u.blocked && u.blocked_at ? h("div", { class: "row" }, h("span", { class: "meta" }, "Заблокирован с"), h("span", {}, fmtTime(u.blocked_at))) : null,
        h("div", { class: "actions" }, actions))];
    }
    const { users } = await api("GET", "users");
    if (!users.length) return [empty("Пользователей пока нет.")];
    return [h("p", { class: "hint" }, "Почты скрыты маской. Нажмите на человека, чтобы открыть карточку."),
      users.map((u) => h("button", { class: "list-btn", type: "button", onclick: () => { openUser = u.id; load(); } },
        h("div", { class: "title" }, u.email), h("div", {}, userChips(u)),
        h("div", { class: "meta" }, `регистрация ${fmtDate(u.created_at)}`, u.username ? ` · ${u.username}` : "")))];
  }

  const EVENTS = {
    "login.fail": "Неудачный вход", "login.blocked": "Вход заблокирован (лимит попыток)", "signup.blocked": "Регистрация заблокирована (лимит)",
    "reset.blocked": "Сброс пароля заблокирован (лимит)", "mfa.blocked": "Код 2FA заблокирован (лимит)", "mfa.fail": "Неверный код 2FA",
    "login.ok.admin": "Вход администратора", "login.blocked_user": "Вход заблокированного пользователя", "login.unverified": "Вход с неподтверждённой почтой",
    "reset.fail": "Неудачный сброс пароля", "password.fail": "Неверный пароль при смене", "password.changed": "Пароль изменён",
    "password.blocked": "Смена пароля заблокирована (лимит)", "mfa.enabled": "2FA включена", "mfa.enable.fail": "Неудачное включение 2FA",
    "tgapp.denied": "Отказ во входе в панель",
  };
  const TG_ACT = { hide: "скрыта статья", show: "показана статья", delete: "удалена статья", block: "заблокирован", unblock: "разблокирован", logout: "завершены сессии", publish: "опубликован черновик", reject: "отклонён черновик", draft: "создан черновик" };
  function eventLabel(ev) {
    if (EVENTS[ev]) return EVENTS[ev];
    const m = /^tg\.(app\.)?(\w+)$/.exec(ev);
    if (m && TG_ACT[m[2]]) return `${m[1] ? "Панель" : "Бот"}: ${TG_ACT[m[2]]}`;
    if (ev.startsWith("admin.")) return "Админка: " + ev.slice(6);
    return ev;
  }

  async function viewEvents() {
    const { events } = await api("GET", "events");
    if (!events.length) return [empty("Событий безопасности пока нет.")];
    return [h("p", { class: "hint" }, "Последние события. Почта и IP скрыты маской."),
      events.map((e) => h("div", { class: "card" },
        h("div", { class: "row" }, h("div", { class: "title grow" }, eventLabel(e.event)), h("div", { class: "meta" }, fmtTime(e.ts))),
        h("div", { class: "meta" }, [e.actor, e.ip ? "IP " + e.ip : null, e.detail].filter(Boolean).join(" · ") || "—")))];
  }

  const VIEWS = { overview: viewOverview, content: viewContent, people: viewPeople, events: viewEvents };
  const TABS = [["overview", "▦", "Обзор"], ["content", "✎", "Контент"], ["people", "☺", "Люди"], ["events", "⚑", "События"]];

  async function load() {
    const my = ++renderId;
    viewEl.replaceChildren(loading());
    try {
      const out = await VIEWS[tab]();
      if (my !== renderId) return;
      viewEl.replaceChildren(...[out].flat(3).filter(Boolean));
    } catch (e) {
      if (my === renderId) viewEl.replaceChildren(errBox(e));
    }
  }
  function switchTab(t) { tab = t; openUser = null; renderNav(); load(); window.scrollTo(0, 0); }

  const nav = h("nav", { class: "tabs", role: "tablist", "aria-label": "Разделы" });
  function renderNav() {
    nav.replaceChildren(...TABS.map(([id, ic, label]) =>
      h("button", { type: "button", role: "tab", "aria-selected": String(id === tab), onclick: () => switchTab(id) }, h("span", { class: "ic", "aria-hidden": "true" }, ic), label)));
  }

  function start() {
    applyTheme();
    if (!initData) {
      root.replaceChildren(h("div", { class: "err", role: "alert" }, "Это панель владельца сайта. Она открывается только из Telegram: отправьте боту команду /app и нажмите кнопку «Открыть панель»."));
      return;
    }
    root.replaceChildren(
      h("div", { class: "top" }, h("h1", {}, "CyberZen"), h("button", { class: "btn ghost icon", type: "button", "aria-label": "Обновить", onclick: () => load() }, "⟳")),
      viewEl, nav);
    renderNav();
    load().then(() => { tgEvent("web_app_ready"); tgEvent("web_app_expand"); });
  }
  start();
})();
