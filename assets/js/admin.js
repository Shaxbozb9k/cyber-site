// Админ-панель (/admin). Весь интерфейс собирается через DOM: тексты из базы идут только в textContent и value,
// innerHTML не используется нигде. Этот файл лишь удобство: доступ к данным проверяет сервер на каждом запросе
// (сессия, роль админа, второй шаг 2FA, токен X-CSRF).
(() => {
  const root = document.getElementById("admin-view");
  if (!root) return;
  const tabsBox = document.getElementById("admin-tabs");
  const app = document.getElementById("admin-app");
  const status = document.getElementById("a-status");
  let csrf = null;

  // ---------- мелочи ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === "class") el.className = v;
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : String(v));
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
    return el;
  }
  const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); };
  const fmtTs = (ts) => new Date(ts * 1000).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
  const today = () => new Date().toISOString().slice(0, 10);

  function say(text, level = "ok") {
    status.hidden = false;
    status.textContent = text;
    status.dataset.level = level;
    status.removeAttribute("data-i18n");
  }

  const ERRORS = {
    bad_slug: "Адрес: только латиница в нижнем регистре, цифры и дефис (до 60 символов).",
    slug_taken: "Такой адрес уже занят.",
    bad_title: "Заголовок пустой или слишком длинный.",
    bad_body: "Текст пустой или слишком длинный.",
    bad_summary: "Краткое описание: от 1 до 400 символов.",
    bad_tag: "Выбери тип записи.",
    bad_date: "Дата в формате ГГГГ-ММ-ДД.",
    bad_url: "Ссылка должна начинаться с http:// или https://.",
    bad_about: "Текст «Обо мне» слишком длинный.",
    bad_skills: "Навыки: не больше 40, каждый до 60 символов.",
    bad_projects: "Проекты: не больше 20, у каждого нужен заголовок.",
    cannot_delete_admin: "Админа и себя удалить нельзя.",
    not_found: "Запись не найдена: возможно, её уже удалили.",
    rate: "Слишком много запросов. Подожди немного.",
    placeholder_body: "Текст статьи ещё заглушка: допиши его и потом публикуй.",
  };

  async function api(method, path, body) {
    const init = { method, credentials: "same-origin", headers: {} };
    if (method !== "GET") {
      init.headers["Content-Type"] = "application/json";
      init.headers["X-CSRF"] = csrf || "";
      init.body = JSON.stringify(body === undefined ? {} : body);
    }
    let res;
    try { res = await fetch(`/api/admin/${path}`, init); } catch { return { ok: false, error: "net" }; }
    let data = null;
    try { data = await res.json(); } catch { /* пустой ответ */ }
    if (res.status === 401) { location.href = "/login"; return { ok: false, error: "auth" }; }
    if (res.status === 403 && data && data.error === "mfa") { location.href = "/mfa"; return { ok: false, error: "mfa" }; }
    return { ok: res.ok, status: res.status, data: data || {}, error: data && data.error };
  }
  const errText = (r) => ERRORS[r.error] || (r.error === "net" ? "Нет связи с сервером." : `Не получилось (${r.error || r.status}).`);

  // ---------- общий каркас ----------
  const TABS = [
    ["posts", "Статьи"], ["tips", "Советы"], ["pages", "Страницы"], ["lessons", "Академия"], ["portfolio", "Портфолио"],
    ["messages", "Сообщения"], ["users", "Пользователи"], ["log", "Журнал"], ["profile", "Профиль"],
  ];
  let current = "posts";
  let counts = { unread: 0, users: 0, failed24h: 0 };

  function drawTabs() {
    clear(tabsBox);
    for (const [key, label] of TABS) {
      const extra = key === "messages" && counts.unread ? ` (${counts.unread})` : key === "log" && counts.failed24h ? ` (${counts.failed24h})` : "";
      tabsBox.append(h("button", {
        type: "button", class: "chip", role: "tab", "aria-pressed": String(key === current),
        on: { click: () => openTab(key) },
      }, label + extra));
    }
  }

  async function refreshStats() {
    const r = await api("GET", "stats");
    if (r.ok) counts = r.data;
    drawTabs();
  }

  // Вкладки открываются строго по очереди: иначе медленный ответ предыдущей вкладки затёр бы новую.
  let busy = false;
  let pending = null;
  async function openTab(key) {
    if (busy) { pending = key; return; }
    busy = true;
    try {
      current = key;
      drawTabs();
      clear(root);
      root.append(h("p", { class: "tool-note" }, "Загрузка…"));
      const view = { posts: () => listView("posts"), tips: () => listView("tips"), pages: () => listView("pages"), lessons: () => listView("lessons"),
        portfolio: portfolioView, messages: messagesView, users: usersView, log: logView, profile: profileView }[key];
      await view();
    } finally {
      busy = false;
    }
    if (pending) { const next = pending; pending = null; await openTab(next); }
  }

  const button = (text, fn, cls = "btn small") => h("button", { type: "button", class: cls, on: { click: fn } }, text);
  const bad = (r) => h("p", { class: "result", "data-level": "bad" }, errText(r));

  // ---------- статьи / советы / страницы ----------
  // поля перевода: [имя, подпись, предел, строк (для многострочных)]
  const translations = (list) => [["en", "English"], ["uz", "Oʻzbekcha"]].flatMap(([lang, langName]) =>
    list.map(([n, label, max, rows]) => ({ n: `${n}_${lang}`, label: `${label} — ${langName} (не обязательно)`, type: rows ? "textarea" : "text", rows, max })));

  const SPEC = {
    lessons: {
      noun: "урок", head: ["Урок", "Код", "Язык", "Статус"],
      row: (i) => [i.title, i.slug, i.lang.toUpperCase(), i.published ? "опубликован" : "черновик"],
      fields: [
        { n: "slug", label: "Код урока (виден на карте /academy, например network)", type: "text", max: 60 },
        { n: "lang", label: "Язык", type: "select", options: [["uz", "Oʻzbekcha"], ["ru", "Русский"], ["en", "English"]] },
        { n: "title", label: "Заголовок", type: "text", max: 200 },
        { n: "body", label: "Текст (HTML). В конце можно [quiz]: ? вопрос, + верно, - неверно, = почему; и [cards]: вопрос :: ответ", type: "textarea", rows: 22, max: 100000 },
      ],
      blank: () => ({ slug: "", lang: "uz", title: "", body: "", published: 0 }),
      url: (i) => `/academy/${i.slug}`,
    },
    posts: {
      noun: "статью", head: ["Заголовок", "Тип", "Дата", "Статус"],
      row: (i) => [i.title, i.tag === "writeup" ? "разбор" : "статья", i.post_date, i.published ? "опубликована" : "черновик"],
      fields: [
        { n: "title", label: "Заголовок", type: "text", max: 200 },
        { n: "slug", label: "Адрес (латиница, цифры, дефис): будет /blog/адрес", type: "text", max: 60 },
        { n: "tag", label: "Тип", type: "select", options: [["article", "Статья"], ["writeup", "Разбор"]] },
        { n: "post_date", label: "Дата", type: "date" },
        { n: "summary", label: "Краткое описание (до 400 символов)", type: "textarea", rows: 3, max: 400 },
        { n: "body", label: "Текст (HTML: p, h2, h3, ul, ol, li, strong, em, code, pre, blockquote, a, table)", type: "textarea", rows: 18, max: 100000 },
        ...translations([["title", "Заголовок", 200], ["summary", "Краткое описание", 400, 3], ["body", "Текст (HTML)", 100000, 12]]),
      ],
      blank: () => ({ title: "", slug: "", tag: "article", post_date: today(), summary: "", body: "", published: 0 }),
      url: (i) => `/blog/${i.slug}`,
    },
    tips: {
      noun: "совет", head: ["Совет", "Порядок", "Статус"],
      row: (i) => [i.title, String(i.sort), i.published ? "опубликован" : "скрыт"],
      fields: [
        { n: "title", label: "Заголовок", type: "text", max: 120 },
        { n: "body", label: "Текст", type: "textarea", rows: 4, max: 500 },
        { n: "sort", label: "Порядок (меньше: выше)", type: "number" },
        ...translations([["title", "Заголовок", 120], ["body", "Текст", 500, 3]]),
      ],
      blank: () => ({ title: "", body: "", sort: 0, published: 0 }),
    },
    pages: {
      noun: "страницу", head: ["Страница", "Адрес", "В меню", "Статус"],
      row: (i) => [i.title, `/p/${i.slug}`, i.in_menu ? "да" : "нет", i.published ? "опубликована" : "черновик"],
      fields: [
        { n: "title", label: "Заголовок", type: "text", max: 120 },
        { n: "slug", label: "Адрес (латиница, цифры, дефис): будет /p/адрес", type: "text", max: 60 },
        { n: "body", label: "Текст (HTML, те же теги, что в статьях)", type: "textarea", rows: 18, max: 100000 },
        { n: "in_menu", label: "Показывать в меню сайта", type: "checkbox" },
        { n: "sort", label: "Порядок в меню (меньше: левее)", type: "number" },
        ...translations([["title", "Заголовок", 120], ["body", "Текст (HTML)", 100000, 12]]),
      ],
      blank: () => ({ title: "", slug: "", body: "", in_menu: 0, sort: 0, published: 0 }),
      url: (i) => `/p/${i.slug}`,
    },
  };

  async function listView(name) {
    const spec = SPEC[name];
    const r = await api("GET", name);
    clear(root);
    if (!r.ok) return root.append(bad(r));
    root.append(h("p", {}, button(`+ Добавить ${spec.noun}`, () => editView(name, null), "btn primary small")));
    if (!r.data.items.length) return root.append(h("p", { class: "tool-note" }, "Пока пусто."));
    root.append(h("div", { class: "scroll" }, h("table", { class: "atable" },
      h("thead", {}, h("tr", {}, [...spec.head, ""].map((c) => h("th", {}, c)))),
      h("tbody", {}, r.data.items.map((item) => h("tr", {},
        spec.row(item).map((c) => h("td", {}, c)),
        h("td", { class: "acts" },
          button("Изменить", () => editView(name, item.id)),
          button("Удалить", async () => {
            if (!confirm(`Удалить ${spec.noun} «${item.title}»? Это нельзя отменить.`)) return;
            const d = await api("DELETE", `${name}/${item.id}`);
            if (!d.ok) return say(errText(d), "bad");
            say("Удалено.");
            await openTab(name);
          }))))))));
  }

  async function editView(name, id) {
    const spec = SPEC[name];
    let item = spec.blank();
    if (id !== null) {
      const r = await api("GET", `${name}/${id}`);
      if (!r.ok) return say(errText(r), "bad");
      item = r.data.item;
    }
    const wasPublished = !!item.published;
    clear(root);
    const inputs = {};
    const form = h("form", { class: "form wide", novalidate: true });
    for (const f of spec.fields) {
      const idAttr = `f-${f.n}`;
      let el;
      if (f.type === "textarea") el = h("textarea", { id: idAttr, name: f.n, rows: f.rows || 4, maxlength: f.max, value: item[f.n] ?? "" });
      else if (f.type === "select") el = h("select", { id: idAttr, name: f.n }, f.options.map(([v, l]) => h("option", { value: v }, l)));
      else if (f.type === "checkbox") el = h("input", { id: idAttr, name: f.n, type: "checkbox", checked: !!item[f.n] });
      else el = h("input", { id: idAttr, name: f.n, type: f.type, maxlength: f.max, value: item[f.n] ?? "" });
      if (f.type === "select") el.value = item[f.n];
      inputs[f.n] = el;
      form.append(f.type === "checkbox"
        ? h("label", { class: "check", for: idAttr }, el, " ", f.label)
        : h("div", { class: "fld" }, h("label", { for: idAttr }, f.label), el));
    }
    const published = h("input", { id: "f-published", name: "published", type: "checkbox", checked: !!item.published });
    form.append(h("label", { class: "check", for: "f-published" }, published, " Опубликовано (видно всем на сайте)"));
    const save = h("button", { class: "btn primary", type: "submit" }, "Сохранить");
    form.append(h("div", { class: "row" }, save, button("Отмена", () => openTab(name), "btn")));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = {};
      for (const f of spec.fields) {
        const el = inputs[f.n];
        body[f.n] = f.type === "checkbox" ? (el.checked ? 1 : 0) : f.type === "number" ? parseInt(el.value || "0", 10) || 0 : el.value;
      }
      body.published = published.checked ? 1 : 0;
      // Публикация требует подтверждения: так текст случайно не уйдёт на сайт.
      if (body.published && !wasPublished && !confirm("Опубликовать на сайте? После этого запись увидят все посетители.")) return;
      save.disabled = true;
      const r = id === null ? await api("POST", name, body) : await api("PUT", `${name}/${id}`, body);
      save.disabled = false;
      if (!r.ok) return say(errText(r), "bad");
      say(body.published ? "Сохранено и опубликовано." : "Сохранено как черновик.");
      await refreshStats();
      await openTab(name);
    });
    root.append(h("p", {}, button("← К списку", () => openTab(name), "btn small")), form);
    if (spec.url && item.slug && item.published) {
      root.append(h("p", { class: "tool-note" }, "На сайте: ", h("a", { href: spec.url(item) }, spec.url(item))));
    }
  }

  // ---------- портфолио ----------
  async function portfolioView(key = "portfolio") {
    const r = await api("GET", key);
    clear(root);
    if (!r.ok) return root.append(bad(r));
    const pf = r.data.item;
    const about = h("textarea", { id: "pf-about", name: "about", rows: 5, maxlength: 3000, value: pf.about || "" });
    const skills = h("textarea", { id: "pf-skills", name: "skills", rows: 4, maxlength: 3000, value: (pf.skills || []).join("\n") });
    const projBox = h("div", { class: "projects" });
    const addProject = (p = {}) => {
      const f = {
        title: h("input", { type: "text", name: "title", maxlength: 120, value: p.title || "" }),
        label: h("input", { type: "text", name: "label", maxlength: 30, value: p.label || "" }),
        desc: h("textarea", { rows: 2, name: "desc", maxlength: 500, value: p.desc || "" }),
        url: h("input", { type: "text", name: "url", maxlength: 300, value: p.url || "", placeholder: "https://…" }),
      };
      const box = h("fieldset", { class: "proj" },
        h("label", {}, "Название", f.title), h("label", {}, "Метка (например, «сайт»)", f.label),
        h("label", {}, "Описание", f.desc), h("label", {}, "Ссылка (не обязательно)", f.url),
        button("Убрать проект", () => box.remove()));
      box.fields = f;
      projBox.append(box);
    };
    (pf.projects || []).forEach(addProject);
    const form = h("form", { class: "form wide", novalidate: true },
      h("label", { for: "pf-about" }, "Обо мне"), about,
      h("label", { for: "pf-skills" }, "Навыки (по одному в строке)"), skills,
      h("h3", {}, "Проекты"), projBox,
      button("+ Добавить проект", () => addProject()),
      h("div", { class: "row" }, h("button", { class: "btn primary", type: "submit" }, "Сохранить")));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = {
        about: about.value,
        skills: skills.value.split("\n").map((s) => s.trim()).filter(Boolean),
        projects: [...projBox.children].map((b) => ({ title: b.fields.title.value, label: b.fields.label.value, desc: b.fields.desc.value, url: b.fields.url.value })),
      };
      if (!confirm("Опубликовать изменения в портфолио? Их сразу увидят все посетители.")) return;
      const res = await api("PUT", key, body);
      say(res.ok ? "Портфолио сохранено." : errText(res), res.ok ? "ok" : "bad");
    });
    root.append(h("p", { class: "row" }, [["portfolio", "Русский"], ["portfolio_en", "English"], ["portfolio_uz", "Oʻzbekcha"]]
      .map(([k, l]) => button(l, () => portfolioView(k), k === key ? "btn primary small" : "btn small"))),
      h("p", { class: "tool-note" }, "Пустой перевод не нужен: без него сайт показывает русский вариант."),
      form, h("p", { class: "tool-note" }, "Страница: ", h("a", { href: "/portfolio" }, "/portfolio")));
  }

  // ---------- сообщения ----------
  async function messagesView() {
    const r = await api("GET", "messages");
    clear(root);
    if (!r.ok) return root.append(bad(r));
    if (!r.data.items.length) return root.append(h("p", { class: "tool-note" }, "Сообщений пока нет."));
    for (const m of r.data.items) {
      root.append(h("article", { class: "msg" + (m.is_read ? "" : " unread") },
        h("header", {}, h("strong", {}, m.name), " ", h("a", { href: `mailto:${m.email}` }, m.email), " ", h("time", {}, fmtTs(m.created_at))),
        h("p", { class: "msg-body" }, m.body),
        h("div", { class: "row" },
          button(m.is_read ? "Отметить непрочитанным" : "Прочитано", async () => {
            const d = await api("PUT", `messages/${m.id}`, { is_read: !m.is_read });
            if (!d.ok) return say(errText(d), "bad");
            await refreshStats(); await openTab("messages");
          }),
          button("Удалить", async () => {
            if (!confirm("Удалить сообщение? Это нельзя отменить.")) return;
            const d = await api("DELETE", `messages/${m.id}`);
            if (!d.ok) return say(errText(d), "bad");
            await refreshStats(); await openTab("messages");
          }))));
    }
  }

  // ---------- пользователи и журнал ----------
  async function usersView() {
    const r = await api("GET", "users");
    clear(root);
    if (!r.ok) return root.append(bad(r));
    root.append(h("div", { class: "scroll" }, h("table", { class: "atable" },
      h("thead", {}, h("tr", {}, ["Почта", "Почта подтверждена", "2FA", "Создан", "Роль", ""].map((c) => h("th", {}, c)))),
      h("tbody", {}, r.data.items.map((u) => h("tr", {},
        h("td", {}, u.email), h("td", {}, u.email_verified ? "да" : "нет"), h("td", {}, u.totp_enabled ? "включена" : "нет"),
        h("td", {}, fmtTs(u.created_at)), h("td", {}, u.admin ? "админ" : "посетитель"),
        h("td", { class: "acts" }, u.admin ? null : button("Удалить", async () => {
          if (!confirm(`Удалить аккаунт ${u.email}? Его сессии закроются, вернуть аккаунт нельзя.`)) return;
          const d = await api("DELETE", `users/${u.id}`);
          if (!d.ok) return say(errText(d), "bad");
          say("Аккаунт удалён.");
          await refreshStats(); await openTab("users");
        }))))))));
  }

  async function logView() {
    const r = await api("GET", "log");
    clear(root);
    if (!r.ok) return root.append(bad(r));
    if (!r.data.items.length) return root.append(h("p", { class: "tool-note" }, "Журнал пуст."));
    root.append(h("p", { class: "tool-note" }, "Последние 300 событий. Записи старше 90 дней удаляются автоматически."));
    root.append(h("div", { class: "scroll" }, h("table", { class: "atable" },
      h("thead", {}, h("tr", {}, ["Время", "Событие", "Кто", "IP", "Подробности"].map((c) => h("th", {}, c)))),
      h("tbody", {}, r.data.items.map((e) => h("tr", { class: /\.(fail|blocked)$/.test(e.event) ? "warn" : "" },
        h("td", {}, fmtTs(e.ts)), h("td", {}, e.event), h("td", {}, e.actor || ""), h("td", {}, e.ip || ""), h("td", {}, e.detail || "")))))));
  }

  // ---------- профиль админа ----------
  // Свои данные берутся из /api/account и /api/password: идентификатор всегда из сессии, не из запроса.
  async function own(method, path, body) {
    const init = { method, credentials: "same-origin", headers: {} };
    if (method !== "GET") { init.headers["Content-Type"] = "application/json"; init.headers["X-CSRF"] = csrf || ""; init.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(`/api/${path}`, init); } catch { return { ok: false, error: "net" }; }
    let data = null;
    try { data = await res.json(); } catch { /* пусто */ }
    if (res.status === 401) { location.href = "/login"; return { ok: false, error: "auth" }; }
    if (res.status === 403 && data && data.error === "mfa") { location.href = "/mfa"; return { ok: false, error: "mfa" }; }
    return { ok: res.ok && data && data.ok !== false, status: res.status, data: data || {}, error: data && data.error };
  }
  const fmtLong = (ts) => new Date(ts * 1000).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });

  // ---------- вход и безопасность: способы второго шага (приложение и Telegram) ----------
  const MFA_ERR = {
    invalid: "Неверный пароль или код.", code_required: "Введи код 2FA.", code_invalid: "Код 2FA неверный или уже использован. Дождись следующего.",rate: "Слишком много попыток. Подожди 15 минут.",
    last_factor: "Это единственный способ подтверждения. Сначала включи другой.", not_enabled: "Этот способ сейчас не включён.",
    already_enabled: "Этот способ уже включён.", locked: "Вход админа временно закрыт: подожди 15 минут или напиши боту /unlock.",
    tg_unavailable: "Telegram сейчас недоступен.", mfa_unavailable: "На сервере нет ключа TOTP_KEY: резервные коды выпустить нельзя.", net: "Нет связи с сервером.",
  };
  function securityCard(me) {
    const f = me.factors || {};
    const msg = h("p", { class: "result", role: "status", "aria-live": "polite" });
    const say = (level, text) => { msg.dataset.level = level; msg.textContent = text; };
    const pw = h("input", { type: "password", id: "sec-pw", maxlength: "128", autocomplete: "current-password" });
    const otp = h("input", { type: "text", id: "sec-otp", maxlength: "32", autocomplete: "one-time-code", spellcheck: "false" });
    const creds = () => ({ password: pw.value, code: otp.value.trim() });
    const wipe = () => { pw.value = ""; otp.value = ""; };
    const extra = h("div", { class: "sec-extra" });
    const need = () => { if (pw.value) return true; say("bad", "Введи пароль для подтверждения."); pw.focus(); return false; };
    const fail = (r) => say("bad", MFA_ERR[r.error] || `Не получилось (${r.error || r.status}).`);
    const showCodes = (codes) => extra.replaceChildren(
      h("p", { class: "result", "data-level": "warn" }, "Сохрани эти 8 кодов в надёжном месте (менеджер паролей или бумага). Каждый подходит один раз и заменяет код 2FA. Больше они не покажутся."),
      h("pre", { class: "map", id: "sec-codes" }, codes.join("\n")), button("Готово", () => openTab("profile"), "btn primary"));

    async function addApp() {
      if (!need()) return;
      const r = await own("POST", "mfa/setup", creds());
      if (!r.ok) return fail(r);
      wipe();
      const code = h("input", { type: "text", id: "sec-code", inputmode: "numeric", maxlength: "6", autocomplete: "one-time-code" });
      extra.replaceChildren(h("p", {}, "Ключ для приложения (добавь вручную, тип «по времени»):"), h("p", {}, h("code", { id: "sec-secret" }, r.data.secret)),
        h("label", { for: "sec-code" }, "Код из приложения (6 цифр)"), code,
        button("Включить приложение", async () => {
          const e = await own("POST", "mfa/enable", { code: code.value.trim() });
          if (!e.ok) return say("bad", e.error === "invalid" ? "Неверный код или он уже использован. Подожди следующий код." : MFA_ERR[e.error] || `Не получилось (${e.error || e.status}).`);
          say("ok", "Приложение включено. Остальные входы закрыты."); showCodes(e.data.recovery);
        }, "btn primary"));
    }

    let poll = null;
    async function addTg() {
      if (!need()) return;
      const r = await own("POST", "mfa/tg/enable", creds());
      if (!r.ok) return fail(r);
      wipe();
      const num = h("output", { id: "sec-tgcode", class: "sec-num" }, String(r.data.code));
      extra.replaceChildren(h("p", {}, "Бот прислал шесть чисел. Нажми в Telegram это число (2 минуты):"), num);
      say("warn", "Жду подтверждения в Telegram…");
      clearInterval(poll);
      poll = setInterval(async () => {
        if (!extra.isConnected) return clearInterval(poll);
        const s = await own("GET", "mfa/tg/status");
        const st = s.data && s.data.status;
        if (st === "approved") {
          clearInterval(poll);
          const fin = await own("POST", "mfa/tg/finish", {});
          say("ok", "Telegram включён как способ подтверждения входа.");
          if (fin.ok && Array.isArray(fin.data.recovery)) showCodes(fin.data.recovery); else setTimeout(() => openTab("profile"), 900);
        } else if (st === "denied") { clearInterval(poll); extra.replaceChildren(); say("bad", "Подтверждение отклонено, вход админа закрыт на 15 минут (или напиши боту /unlock)."); }
        else if (st === "expired" || st === "none") { clearInterval(poll); extra.replaceChildren(); say("warn", "Время вышло. Нажми «Включить» ещё раз."); }
      }, 2000);
    }

    const turnOff = (path, okText) => async () => {
      if (!need()) return;
      const r = await own("POST", path, creds());
      wipe();
      if (!r.ok) return fail(r);
      say("ok", okText); setTimeout(() => openTab("profile"), 900);
    };
    async function newCodes() {
      if (!need()) return;
      const r = await own("POST", "mfa/recovery/new", creds());
      wipe();
      if (!r.ok) return fail(r);
      say("ok", "Новые коды выпущены, старые больше не работают."); showCodes(r.data.recovery);
    }
    const row = (id, title, on, actions, note) => h("div", { class: "sec-row", id },
      h("div", { class: "sec-main" }, h("strong", {}, on === null ? title : title + ": "), on === null ? null : h("span", { class: "sec-st", "data-on": on ? "1" : "0" }, on ? "включено" : "выключено"),
        note ? h("p", { class: "tool-note" }, note) : null),
      h("div", { class: "sec-act" }, actions));
    const dis = (b) => { b.disabled = true; return b; };
    const appBtn = f.app ? button("Выключить", turnOff("mfa/totp/disable", "Приложение выключено. Остальные входы закрыты."), "btn small") : button("Подключить", addApp, "btn small");
    if (f.app && !f.tg) dis(appBtn);
    const tgBtn = f.tg ? button("Выключить", turnOff("mfa/tg/disable", "Telegram выключен. Остальные входы закрыты."), "btn small") : button("Включить", addTg, "btn small");
    if (f.tg && !f.app) dis(tgBtn);
    if (!f.tg && !me.tgBot) dis(tgBtn);
    const left = Number.isFinite(me.recoveryLeft) ? me.recoveryLeft : null;
    return h("section", { class: "acc-card", id: "sec-card" }, h("h2", {}, "Вход и безопасность"),
      h("p", { class: "tool-note" }, "Второй шаг при входе админа: достаточно любого из включённых способов. Хотя бы один должен остаться."),
      row("sec-app", "Приложение-аутентификатор", !!f.app, appBtn, f.app && !f.tg ? "Единственный способ: чтобы выключить, сначала включи Telegram." : null),
      row("sec-tg", "Telegram", !!f.tg, tgBtn, !me.tgBot && !f.tg ? "Бот на сервере не настроен." : f.tg && !f.app ? "Единственный способ: чтобы выключить, сначала подключи приложение." : null),
      row("sec-rec", "Резервные коды", null, button("Выпустить новые", newCodes, "btn small"),
        left === null ? null : left === 0 ? "Кодов не осталось. Выпусти новые и сохрани." : `Осталось: ${left}.${left <= 2 ? " Мало: выпусти новые." : ""}`),
      h("label", { for: "sec-pw" }, "Пароль для подтверждения изменений"), pw,
      h("label", { for: "sec-otp" }, "Код 2FA из приложения или резервный код"), otp, msg, extra);
  }

  // «Tashkent, Узбекистан»: город приходит от Cloudflare по-английски
  function place(s) {
    let country = s.country;
    try { country = country && new Intl.DisplayNames(["ru"], { type: "region" }).of(country); } catch { /* останется код страны */ }
    return [...new Set([s.city, country].filter(Boolean))].join(", ");
  }

  async function profileView() {
    const [acc, prof, meR] = await Promise.all([own("GET", "account"), own("GET", "profile"), own("GET", "me")]);
    clear(root);
    if (!acc.ok) return root.append(bad(acc));
    const d = acc.data;
    const email = (prof.ok && prof.data.profile && prof.data.profile.email) || "";
    const others = d.sessions.filter((s) => !s.current).length;
    const state = h("p", { class: "result", role: "status", "aria-live": "polite" });
    const list = h("ul", { class: "acc-sess" }, d.sessions.map((s) => h("li", { class: s.current ? "cur" : "" },
      s.device ? h("b", {}, s.device) : null, place(s) ? h("span", {}, place(s)) : null, // у входов до 28.12.2026 их нет
      h("small", {}, `${s.current ? "Этот вход" : "Другой вход"}: с ${fmtLong(s.started)}, действует до ${fmtLong(s.expires)}`))));
    const outBtn = others ? button("Выйти на других устройствах", async () => {
      outBtn.disabled = true;
      const r = await own("POST", "account", { action: "logout_others" });
      if (r.ok) { state.dataset.level = "ok"; state.textContent = `Закрыто входов на других устройствах: ${r.data.closed}.`; setTimeout(() => openTab("profile"), 900); return; }
      outBtn.disabled = false; state.dataset.level = "bad"; state.textContent = ERRORS[r.error] || `Не получилось (${r.error || r.status}).`;
    }, "btn") : null;

    const pwState = h("p", { class: "result", role: "status", "aria-live": "polite" });
    const cur = h("input", { type: "password", id: "pf-cur", maxlength: "128", autocomplete: "current-password" });
    const nw = h("input", { type: "password", id: "pf-new", maxlength: "128", minlength: "12", autocomplete: "new-password" });
    const pwForm = h("form", { class: "form", novalidate: true, on: { submit: async (e) => {
      e.preventDefault();
      pwState.dataset.level = "warn";
      if (!cur.value) { pwState.dataset.level = "bad"; return (pwState.textContent = "Введи текущий пароль."); }
      if (nw.value.length < 12) { pwState.dataset.level = "bad"; return (pwState.textContent = "Новый пароль: не короче 12 знаков."); }
      pwState.textContent = "Меняю…";
      const r = await own("POST", "password", { current: cur.value, password: nw.value });
      cur.value = ""; nw.value = "";
      if (r.ok) { pwState.dataset.level = "ok"; pwState.textContent = "Пароль изменён. Остальные входы закрыты, на почту отправлено уведомление."; return; }
      pwState.dataset.level = "bad";
      pwState.textContent = r.error === "invalid" ? "Текущий пароль неверный." : r.error === "rate" ? "Слишком много попыток. Подожди 15 минут." : (ERRORS[r.error] || `Не получилось (${r.error || r.status}).`);
    } } },
      h("label", { for: "pf-cur" }, "Текущий пароль"), cur,
      h("label", { for: "pf-new" }, "Новый пароль (не короче 12 знаков)"), nw,
      h("button", { class: "btn primary", type: "submit" }, "Сменить пароль"));

    root.append(
      h("div", { class: "acc-head" },
        h("span", { class: "acc-ava", "aria-hidden": "true" }, (Array.from(email.trim())[0] || "A").toUpperCase()),
        h("div", { class: "acc-who" }, h("div", { class: "acc-name" }, email || "Администратор"),
          h("div", { class: "acc-since" }, "Роль: администратор" + (d.created_at ? `. Аккаунт создан ${new Date(d.created_at * 1000).toLocaleDateString("ru-RU", { dateStyle: "long", timeZone: "Asia/Tashkent" })}` : "")))),
      h("div", { class: "acc-tiles" },
        h("div", { class: "acc-tile" }, h("div", { class: "acc-v" }, String(d.sessions.length)), h("div", { class: "acc-l" }, "Активных входов")),
        h("div", { class: "acc-tile" }, h("div", { class: "acc-v" }, d.previous_login ? fmtLong(d.previous_login) : "—"), h("div", { class: "acc-l" }, "Предыдущий вход"))),
      h("section", { class: "acc-card" }, h("h2", {}, "Активные входы"), list,
        d.sessions.some((s) => s.country) ? h("p", { class: "tool-note" }, "Место определяется по IP-адресу примерно, с VPN оно будет другим.") : null,
        h("p", { class: "tool-note" }, others ? `Других входов: ${others}. Если какой-то из них не твой, закрой их и смени пароль.` : "Других входов нет."), outBtn, state),
      meR.ok && meR.data.user ? securityCard(meR.data.user) : null,
      h("section", { class: "acc-card" }, h("h2", {}, "Смена пароля"), pwForm, pwState),
      h("p", { class: "tool-note" }, "Личные данные (ФИО, дата рождения, город) правятся на странице ", h("a", { href: "/account" }, "аккаунта"), ". Никнейм администратора закреплён."));
  }

  // ---------- запуск ----------
  document.addEventListener("DOMContentLoaded", async () => {
    let me = null;
    try {
      const res = await fetch("/api/me", { credentials: "same-origin" });
      const d = await res.json();
      me = d.user; csrf = d.csrf;
    } catch { return say("Нет связи с сервером.", "bad"); }
    if (!me) { location.href = "/login"; return; }
    if (!me.admin) return say("Эта страница только для администратора.", "bad");
    if (me.mfa !== "ok") { location.href = "/mfa"; return; }
    status.hidden = true;
    app.hidden = false;
    await refreshStats();
    await openTab("posts");
  });
})();
