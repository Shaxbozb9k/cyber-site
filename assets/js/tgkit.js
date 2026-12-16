/* Набор компонентов мини-приложения (редизайн /app, этап 1): конструкторы DOM и набор иконок.
   Без innerHTML и inline-стилей (строгий CSP), без внешних ресурсов. Выставляет window.TGKit.
   Пока подключается только в витрине; в приложение попадёт на этапе 2. Стили: assets/css/tgkit.css. */
(function () {
  "use strict";
  const SVGNS = "http://www.w3.org/2000/svg";

  // Маленький конструктор: h("div", { class: "x", on: { click: fn } }, ...дети). Дети: строки, узлы, массивы, null.
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, String(v));
    }
    append(el, kids);
    return el;
  }
  function append(el, kids) {
    for (const c of kids) {
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) append(el, c);
      else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
  }

  // ---------- иконки: контурные, 24x24, цвет берут у текста (currentColor) ----------
  const P = (d) => ["path", { d }];
  const C = (cx, cy, r) => ["circle", { cx, cy, r }];
  const R = (x, y, w, hh, rx) => ["rect", { x, y, width: w, height: hh, rx }];
  const ICONS = {
    grid: [R(3, 3, 7, 7, 2), R(14, 3, 7, 7, 2), R(3, 14, 7, 7, 2), R(14, 14, 7, 7, 2)],
    edit: [P("M12 20h9"), P("M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z")],
    users: [C(9, 8, 3.5), P("M2.5 20a6.5 6.5 0 0 1 13 0"), C(17.5, 9, 2.5), P("M17 14.5a5 5 0 0 1 4.5 5")],
    user: [C(12, 8, 4), P("M4 21a8 8 0 0 1 16 0")],
    bell: [P("M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9"), P("M10 20a2 2 0 0 0 4 0")],
    sliders: [P("M4 7h10"), P("M18 7h2"), C(16, 7, 2), P("M4 17h2"), P("M10 17h10"), C(8, 17, 2)],
    refresh: [P("M20 11a8 8 0 1 0-2.3 5.7"), P("M20 4v7h-7")],
    chevR: [P("M9 6l6 6-6 6")],
    chevL: [P("M15 6l-6 6 6 6")],
    plus: [P("M12 5v14"), P("M5 12h14")],
    check: [P("M5 12.5l4.5 4.5L19 7")],
    x: [P("M6 6l12 12"), P("M18 6L6 18")],
    alert: [C(12, 12, 9), P("M12 7.5v5"), P("M12 16v.01")],
    mail: [R(3, 5, 18, 14, 2), P("M3 7l9 6 9-6")],
    file: [P("M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"), P("M14 3v5h5"), P("M9 13h6"), P("M9 17h6")],
    bulb: [P("M9 18h6"), P("M10 21h4"), P("M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z")],
    briefcase: [R(3, 7, 18, 13, 2), P("M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"), P("M3 13h18")],
    eye: [P("M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"), C(12, 12, 3)],
    trash: [P("M4 7h16"), P("M9 7V4h6v3"), P("M6 7l1 13h10l1-13")],
    shield: [P("M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z")],
    lock: [R(5, 11, 14, 10, 2), P("M8 11V7a4 4 0 0 1 8 0v4")],
    clock: [C(12, 12, 9), P("M12 7v5l3 2")],
    search: [C(11, 11, 6), P("M20 20l-4.5-4.5")],
    trend: [P("M3 17l6-6 4 4 8-8"), P("M15 7h6v6")],
    palette: [P("M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.4-1.2-1.6-1.2-2.8 0-.9.7-1.4 1.6-1.4H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"), C(7.5, 11, 1), C(10.5, 7, 1), C(15, 7.5, 1)],
    cube: [P("M12 3l8 4.5v9L12 21l-8-4.5v-9z"), P("M12 12l8-4.5"), P("M12 12v9"), P("M12 12L4 7.5")],
  };
  function icon(name, cls) {
    const spec = ICONS[name];
    if (!spec) throw new Error("нет иконки: " + name);
    const svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "k-svg" + (cls ? " " + cls : ""));
    for (const [tag, attrs] of spec) {
      const n = document.createElementNS(SVGNS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      svg.append(n);
    }
    return svg;
  }

  // ---------- каркас ----------
  const top = (title, sub, actions) => h("div", { class: "k-top" }, h("div", {}, h("h1", { class: "k-title" }, title), sub ? h("p", { class: "k-sub" }, sub) : null), actions || null);
  const iconBtn = (name, label, onClick) => h("button", { type: "button", class: "k-iconbtn", "aria-label": label, on: { click: onClick || (() => {}) } }, icon(name));
  const section = (header, grp, footer) => h("section", { class: "k-section" }, header ? h("h2", { class: "k-section-h" }, header) : null, grp, footer ? h("p", { class: "k-section-f" }, footer) : null);
  const group = (cells, opts) => h("div", { class: "k-group" + (opts && opts.icons ? " k-icons" : "") }, cells);
  const chev = () => icon("chevR", "k-chev");
  const ic = (name, color) => h("span", { class: "k-ic " + (color || "blue") }, icon(name));

  // Строка. o: icon, color, title, sub, value, strong, chevron, danger, link, onClick, href, extra (узел справа, например переключатель).
  function cell(o) {
    const inner = [
      o.lead || (o.icon ? ic(o.icon, o.color) : null),
      h("span", { class: "k-cell-main" }, h("span", { class: "k-cell-title" }, o.title), o.sub ? h("span", { class: "k-cell-sub" }, o.sub) : null),
      o.value !== undefined && o.value !== null ? h("span", { class: "k-cell-val" + (o.strong ? " k-strong" : "") }, String(o.value)) : null,
      o.extra || null,
      o.chevron ? chev() : null,
    ];
    const cls = "k-cell" + (o.danger ? " k-danger" : "") + (o.link ? " k-link" : "");
    if (o.href) return h("a", { class: cls, href: o.href }, inner);
    if (o.onClick) return h("button", { type: "button", class: cls, on: { click: o.onClick } }, inner);
    return h("div", { class: cls }, inner);
  }
  // Переключатель (role="switch"). onChange(новое значение).
  function toggle(on, label, onChange) {
    const b = h("button", { type: "button", class: "k-switch", role: "switch", "aria-checked": on ? "true" : "false", "aria-label": label });
    b.addEventListener("click", () => { const v = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", v ? "true" : "false"); if (onChange) onChange(v); });
    return b;
  }

  // ---------- кнопки, сегменты, метки ----------
  // kind: primary (по умолчанию), soft, plain, danger, danger-soft; opts: small, block, icon.
  function button(text, onClick, kind, opts) {
    const cls = ["k-btn", kind && kind !== "primary" ? "k-" + kind : "", opts && opts.small ? "k-sm" : "", opts && opts.block ? "k-block" : ""].filter(Boolean).join(" ");
    return h("button", { type: "button", class: cls, on: { click: onClick || (() => {}) } }, opts && opts.icon ? icon(opts.icon) : null, text);
  }
  const busy = (btn, on) => { if (on) btn.setAttribute("aria-busy", "true"); else btn.removeAttribute("aria-busy"); };
  // Сегменты: items = [{ id, label }], value = id выбранного, onChange(id).
  function seg(items, value, onChange, opts) {
    const box = h("div", { class: "k-seg" + (opts && opts.tall ? " k-tall" : ""), role: "group" });
    const btns = items.map((it) => {
      const b = h("button", { type: "button", "aria-pressed": it.id === value ? "true" : "false" }, it.label);
      b.addEventListener("click", () => { btns.forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); if (onChange) onChange(it.id); });
      return b;
    });
    box.append(...btns);
    return box;
  }
  const badge = (n, danger) => h("span", { class: "k-badge" + (danger ? " k-danger" : "") }, String(n));
  const chip = (text, tone) => h("span", { class: "k-chip" + (tone ? " k-" + tone : "") }, text);

  // ---------- поля ----------
  let uid = 0;
  // Поле: label, value, placeholder, multiline, error, type, maxlength, onInput. Возвращает { el, input, setError(text) }.
  function field(o) {
    const id = "k-f" + ++uid;
    const input = h(o.multiline ? "textarea" : "input", { class: o.multiline ? "k-textarea" : "k-input", id, placeholder: o.placeholder || null, type: o.multiline ? null : (o.type || "text"), maxlength: o.maxlength || null, autocomplete: "off" });
    input.value = o.value || "";
    const err = h("p", { class: "k-err", id: id + "-e", role: "alert", hidden: true });
    const el = h("label", { class: "k-field", for: id }, h("span", { class: "k-label" }, o.label), input, err);
    function setError(text) {
      err.hidden = !text; err.textContent = text || "";
      if (text) { el.dataset.invalid = "1"; input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", id + "-e"); }
      else { delete el.dataset.invalid; input.removeAttribute("aria-invalid"); input.removeAttribute("aria-describedby"); }
    }
    if (o.error) setError(o.error);
    if (o.onInput) input.addEventListener("input", () => o.onInput(input.value));
    return { el, input, setError };
  }

  // ---------- цифры ----------
  // Крупная цифра: label, value, delta ("+12%"), up (false = красная), spark (узел-график).
  const hero = (o) => h("div", { class: "k-hero" }, h("div", { class: "k-hero-l" }, o.label),
    h("div", { class: "k-num" }, String(o.value), o.delta ? h("span", { class: "k-delta " + (o.up === false ? "k-down" : "k-up") }, o.delta) : null), o.spark || null);
  const stat = (o) => {
    const inner = [h("div", { class: "k-stat-v" + (o.bad ? " k-bad" : "") }, String(o.value)), h("div", { class: "k-stat-l" }, o.label)];
    return o.onClick ? h("button", { type: "button", class: "k-stat", on: { click: o.onClick } }, inner) : h("div", { class: "k-stat" }, inner);
  };
  const stats = (items) => h("div", { class: "k-stats" }, items);

  // ---------- пусто и загрузка ----------
  const placeholder = (o) => h("div", { class: "k-ph" }, h("div", { class: "k-ph-ic" }, icon(o.icon || "file")), h("h2", { class: "k-ph-t" }, o.title), o.text ? h("p", { class: "k-ph-d" }, o.text) : null, o.action || null);
  const skeletonRows = (n) => h("div", { class: "k-group", "aria-busy": "true", "aria-label": "Загрузка" }, Array.from({ length: n || 3 }, () =>
    h("div", { class: "k-skel-row" }, h("span", { class: "k-skel-ava" }), h("span", { class: "k-skel-lines" }, h("span", { class: "k-skel k-w60" }), h("span", { class: "k-skel k-w40" })))));

  // ---------- уведомление и шторка ----------
  let toastEl = null, toastTimer = 0;
  function toast(text, ms) {
    if (toastEl) toastEl.remove();
    clearTimeout(toastTimer);
    toastEl = h("div", { class: "k-toast", role: "status", "aria-live": "polite" }, text);
    document.body.append(toastEl);
    toastTimer = setTimeout(() => { if (toastEl) toastEl.remove(); toastEl = null; }, ms || 2600);
  }
  // Шторка: title, text, actions = массив кнопок (узлы), onClose. Закрывается по тапу на фон, по Esc и методом close().
  function sheet(o) {
    const prev = document.activeElement;
    const ov = h("div", { class: "k-ov" });
    const box = h("div", { class: "k-sheet", role: "dialog", "aria-modal": "true", "aria-label": o.title }, h("div", { class: "k-handle" }), h("h2", { class: "k-sheet-t" }, o.title), o.text ? h("p", { class: "k-sheet-d" }, o.text) : null, h("div", { class: "k-btns" }, o.actions || []));
    ov.append(box);
    const onKey = (e) => { if (e.key === "Escape") close(); };
    function close() { document.removeEventListener("keydown", onKey); ov.remove(); if (prev && prev.focus) prev.focus(); if (o.onClose) o.onClose(); }
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    document.addEventListener("keydown", onKey);
    document.body.append(ov);
    const first = box.querySelector("button");
    if (first) first.focus();
    return { close, el: ov };
  }

  window.TGKit = { h, icon, ICONS: Object.keys(ICONS), top, iconBtn, section, group, cell, ic, toggle, button, busy, seg, badge, chip, field, hero, stat, stats, placeholder, skeletonRows, toast, sheet };
})();
