// Вход и регистрация: кнопки в шапке, формы логина и регистрации, подтверждение почты, страница аккаунта.
// Сервер входа — Cloudflare Pages Functions (папка functions/api). Пароль уходит только на свой сайт по HTTPS.
// Весь вывод через textContent, никакого innerHTML.
(() => {
  const t = (k, v) => window.CZ.t(k, v);
  const lang = () => "ru";
  const $ = (id) => document.getElementById(id);
  let csrf = null;

  // Запрос к API. Если сервера входа нет (файл на диске, GitHub Pages), вернётся {net: true}.
  async function api(path, body) {
    const opt = { credentials: "same-origin" };
    if (body !== undefined) {
      opt.method = "POST";
      opt.headers = { "Content-Type": "application/json" };
      if (csrf) opt.headers["X-CSRF"] = csrf;
      opt.body = JSON.stringify(body);
    }
    try {
      const res = await fetch("/api/" + path, opt);
      const data = await res.json();
      return { status: res.status, data };
    } catch (_) {
      return { net: true };
    }
  }

  // Статус хранит ключ перевода, поэтому при смене языка текст переводится заново.
  function setStatus(key, level, vars) {
    const el = $("a-status");
    if (!el) return;
    el.removeAttribute("data-i18n");
    el.dataset.key = key || "";
    el.dataset.vars = JSON.stringify(vars || {});
    el.dataset.level = level || "";
    el.textContent = key ? t(key, vars) : "";
  }

  // Ищет перевод ошибки сначала с префиксом страницы (например "au.e.mfa."), затем общий "au.e.".
  const errKey = (r, prefix = "au.e.") => {
    if (r.net) return "au.e.net";
    const e = r.data && r.data.error;
    for (const k of [prefix + e, "au.e." + e]) if (window.CZ.has(k)) return k;
    return "au.e.generic";
  };

  const validEmail = (v) => v.length >= 5 && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

  // ---------- шапка ----------
  let me = null;
  async function loadMe() {
    const r = await api("me");
    me = r.data && r.data.user ? r.data.user : null;
    csrf = me ? r.data.csrf : null;
    document.querySelectorAll('[data-auth="out"]').forEach((e) => { e.hidden = !!me; });
    document.querySelectorAll('[data-auth="in"]').forEach((e) => { e.hidden = !me; });
    showAdminLink();
    return r;
  }

  // Ссылка на админ-панель видна только админу, прошедшему второй шаг. Это лишь удобство:
  // доступ к панели и её данным всё равно проверяет сервер.
  function showAdminLink() {
    const old = document.getElementById("admin-link");
    if (old) old.remove();
    if (!me || !me.admin || me.mfa !== "ok") return;
    const account = document.querySelector('.auth-li[data-auth="in"]');
    if (!account || !account.parentNode) return;
    const li = document.createElement("li");
    li.className = "auth-li";
    li.id = "admin-link";
    const a = document.createElement("a");
    a.href = "/admin";
    a.textContent = "Админ-панель";
    li.appendChild(a);
    account.parentNode.insertBefore(li, account);
  }

  // Страницы-разделы из админ-панели с галочкой «в меню». Всё собирается через DOM, без innerHTML.
  async function loadMenu() {
    let items = [];
    try {
      const res = await fetch("/api/public/menu", { credentials: "same-origin" });
      if (res.ok) items = (await res.json()).items || [];
    } catch { return; }
    const first = document.querySelector("#nav .auth-li");
    if (!first || !first.parentNode) return;
    for (const it of items) {
      if (typeof it.href !== "string" || !/^\/p\/[a-z0-9-]{1,60}$/.test(it.href)) continue;
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = it.href;
      a.textContent = String(it.title);
      if (location.pathname === it.href) a.setAttribute("aria-current", "page");
      li.appendChild(a);
      first.parentNode.insertBefore(li, first);
    }
  }

  function initLogout() {
    const btn = $("logout-btn");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      await api("logout", {});
      location.reload();
    });
  }

  // ---------- вход ----------
  // onDone задаёт окно входа: после входа человек остаётся там, где был.
  function initLogin(onDone) {
    const form = $("login-form");
    if (!form) return;
    const resend = $("resend-btn");
    initOauth(form);
    const failed = new URLSearchParams(location.search).get("oauth");
    if (failed && /^[a-z]+$/.test(failed) && window.CZ.has("au.oauth." + failed)) setStatus("au.oauth." + failed, "bad");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      resend.hidden = true;
      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      if (!validEmail(email) || !password) return setStatus("au.e.invalid", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("login", { email, password });
      btn.disabled = false;
      if (r.data && r.data.ok) {
        form.elements.password.value = "";
        // Админу после пароля нужен второй шаг (настройка или ввод кода), остальным — сразу аккаунт.
        const m = r.data.user && r.data.user.mfa;
        if (m === "enroll" || m === "required") location.href = "/mfa";
        else if (onDone) await onDone();
        else location.href = location.hostname.startsWith("academy.") ? "/" : "/account";
        return;
      }
      setStatus(errKey(r), "bad");
      if (r.data && r.data.error === "unverified") resend.hidden = false;
    });
    resend.addEventListener("click", async () => {
      const email = form.elements.email.value.trim();
      if (!validEmail(email)) return setStatus("au.e.bad_email", "bad");
      resend.disabled = true;
      const r = await api("resend", { email, lang: lang() });
      resend.disabled = false;
      if (r.status === 202) setStatus("au.s.resent", "ok");
      else setStatus(errKey(r), "bad");
    });
  }

  // ---------- окно входа и регистрации поверх любой страницы ----------
  // Формы не копируются: окно берёт их с готовых страниц /login, /signup и /forgot, поэтому старые адреса работают как раньше.
  const AUTH_PAGES = { "/login": initLogin, "/signup": initSignup, "/forgot": initForgot };
  function initAuthModal() {
    if (!window.HTMLDialogElement) return;
    const loaded = {}; // уже открывавшиеся формы: введённое не пропадает при переключении
    const make = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
    const dialog = make("dialog", "auth-modal");
    const close = make("button", "am-close");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Закрыть");
    const body = make("div", "am-body");
    dialog.append(close, body);
    close.addEventListener("click", () => dialog.close());
    let downOutside = false; // выделение текста мышью с выходом за край не должно закрывать окно
    const outside = (e) => { const r = dialog.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
    dialog.addEventListener("pointerdown", (e) => { downOutside = e.target === dialog && outside(e); });
    dialog.addEventListener("click", (e) => { if (downOutside && e.target === dialog && outside(e)) dialog.close(); });
    const done = async () => { dialog.close(); body.replaceChildren(); delete loaded["/login"]; await loadMe(); };

    let seq = 0;
    async function open(path) {
      const my = ++seq;
      let box = loaded[path];
      if (!box) {
        try {
          const res = await fetch(path, { credentials: "same-origin" });
          if (!res.ok) throw new Error(path);
          const page = new DOMParser().parseFromString(await res.text(), "text/html");
          const head = page.querySelector("main .page-head h1"), wrap = page.querySelector("main .section .wrap");
          if (!head || !wrap) throw new Error(path);
          box = document.createElement("div");
          const title = make("h2", "am-title");
          title.id = "am-title";
          title.textContent = head.textContent;
          const lead = make("p", "tool-note");
          lead.textContent = page.querySelector("main .page-head p")?.textContent || "";
          box.append(title, lead, ...[...wrap.children].map((n) => document.importNode(n, true)));
        } catch (_) {
          location.href = path; // не вышло открыть окно: обычный переход на страницу
          return;
        }
      }
      if (my !== seq) return;
      const fresh = !loaded[path];
      loaded[path] = box;
      body.replaceChildren(box);
      if (!dialog.isConnected) document.body.appendChild(dialog);
      dialog.setAttribute("aria-labelledby", "am-title");
      if (!dialog.open) dialog.showModal();
      if (fresh) AUTH_PAGES[path](path === "/login" ? done : undefined); // после вставки: обработчики ищут поля по id
      dialog.scrollTop = 0;
      box.querySelector("input")?.focus();
    }

    document.addEventListener("click", (e) => {
      const link = e.target.closest?.("a[href]");
      if (!link || link.target || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const path = link.getAttribute("href");
      if (!Object.hasOwn(AUTH_PAGES, path) || me) return;
      // на самих страницах входа, сброса и т. п. уже есть форма с теми же id: там обычный переход
      if ($("a-status") && !dialog.contains($("a-status"))) return;
      e.preventDefault();
      const menu = $("nav");
      if (menu?.classList.contains("open")) document.querySelector(".menu-btn").click();
      open(path);
    });
  }

  // ---------- страна и город: два связанных списка ----------
  const OTHER = "__other__";
  async function loadJson(url) {
    const r = await fetch(url, { credentials: "same-origin" });
    if (!r.ok) throw new Error(url);
    return r.json();
  }
  // узбекские названия браузер отдаёт старым алфавитом
  const newUz = (x) => x.replace(/([OoGg])[ʻʼ‘’']/g, (m, c) => ({ O: "Ö", o: "ö", G: "Ğ", g: "ğ" })[c])
    .replace(/S[Hh]/g, "Ş").replace(/sh/g, "ş").replace(/C[Hh]/g, "Ç").replace(/ch/g, "ç");
  async function initGeo(form) {
    const cSel = form.elements.country, ySel = form.elements.city, other = form.elements.city_other;
    const lang = window.CZLang || "ru";
    const collator = new Intl.Collator(lang);
    const opt = (value, text) => { const o = document.createElement("option"); o.value = value; o.textContent = text; return o; };
    const setCity = (placeholder, disabled) => { ySel.replaceChildren(opt("", placeholder)); ySel.disabled = disabled; other.hidden = true; other.value = ""; };
    try {
      const list = await loadJson("/assets/data/countries.json");
      const names = (() => { try { return new Intl.DisplayNames(["ru"], { type: "region" }); } catch (_) { return null; } })();
      // Показываем название на выбранном языке, а в базу пишем русское (option.dataset.ru).
      let local = null;
      try { local = lang === "ru" || !Intl.DisplayNames.supportedLocalesOf([lang]).length ? null : new Intl.DisplayNames([lang], { type: "region", fallback: "none" }); } catch (_) { local = null; }
      const nameOf = (src, code) => { try { const n = src && src.of(code); return n && n !== code ? n : null; } catch (_) { return null; } };
      const items = list.map(([code, en]) => {
        const ru = nameOf(names, code) || en;
        let name = ru;
        if (lang !== "ru") name = nameOf(local, code) || en;
        // Chrome заявляет узбекский, но часть названий отдаёт кириллицей системного языка — тогда берём английское
        if (lang !== "ru" && /[\u0400-\u04FF]/.test(name)) name = en;
        else if (lang === "uz" && nameOf(local, code)) name = newUz(name);
        return { code, name, ru };
      }).sort((a, b) => collator.compare(a.name, b.name));
      for (const it of items) { const o = opt(it.code, it.name); o.dataset.ru = it.ru; cSel.appendChild(o); }
    } catch (_) {
      cSel.replaceChildren(opt("", "Не удалось загрузить список стран"));
      return;
    }
    let seq = 0;
    const loadCities = async () => {
      const my = ++seq;
      if (!cSel.value) return setCity("Сначала выберите страну", true);
      setCity("Загружаем города…", true);
      let cities = [];
      try { cities = await loadJson(`/assets/data/cities/${encodeURIComponent(cSel.value)}.json`); } catch (_) { cities = []; }
      if (my !== seq) return;
      cities.sort(collator.compare);
      ySel.replaceChildren(opt("", "Выберите город"), ...cities.map((c) => opt(c, c)), opt(OTHER, "Другой город…"));
      ySel.disabled = false;
    };
    cSel.addEventListener("change", loadCities);
    ySel.addEventListener("change", () => {
      other.hidden = ySel.value !== OTHER;
      if (!other.hidden) other.focus();
    });
    // Подставляет сохранённые страну и город (страна по названию, город из списка или как «другой»).
    return {
      async set(country, city) {
        const o = [...cSel.options].find((x) => x.value && x.dataset.ru === country);
        if (!o) return;
        cSel.value = o.value;
        await loadCities();
        if (!city) return;
        if ([...ySel.options].some((x) => x.value === city)) ySel.value = city;
        else { ySel.value = OTHER; other.hidden = false; other.value = city; }
      },
    };
  }

  // Проверка никнейма во время ввода: под полем сразу видно, свободен ли он.
  function watchNick(input, stateEl) {
    if (!input || !stateEl) return;
    let timer = 0, seq = 0;
    const show = (key, level) => { stateEl.dataset.level = level; stateEl.textContent = key ? t(key) : ""; };
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const v = input.value.trim();
      if (!v) return show("", "");
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,23}$/.test(v)) return show("au.nick.invalid", "warn");
      show("au.nick.check", "warn");
      const my = ++seq;
      timer = setTimeout(async () => {
        const r = await api("username?u=" + encodeURIComponent(v));
        if (my !== seq || !r.data) return;
        if (r.data.available) show(r.data.own ? "au.nick.own" : "au.nick.free", "ok");
        else show(r.data.reason === "taken" ? "au.e.username_taken" : "au.nick.invalid", "bad");
      }, 400);
    });
  }

  // ---------- вход через Google и GitHub ----------
  // Кнопка видна, только если для неё на сервере заданы ключи.
  async function initOauth(form) {
    const box = form.parentNode.querySelector(".oauth");
    if (!box) return;
    const r = await api("oauth/providers");
    if (!r.data) return;
    // у GitHub один адрес возврата (основной сайт): с поддомена кнопка ведёт туда, вход общий
    box.querySelectorAll("[data-oauth]").forEach((a) => {
      a.hidden = r.data[a.dataset.oauth] !== true;
      const href = a.getAttribute("href") || "";
      if (a.dataset.oauth === "github" && location.hostname.startsWith("academy.") && href.startsWith("/")) a.href = `https://${location.host.slice("academy.".length)}${href}`;
    });
    box.hidden = !box.querySelector("[data-oauth]:not([hidden])");
  }

  // Страница /welcome: первый вход через Google или GitHub, осталось выбрать никнейм.
  async function initWelcome() {
    const form = $("welcome-form");
    if (!form) return;
    watchNick(form.elements.username, $("w-user-state"));
    const got = await api("oauth/pending");
    if (!got.data || !got.data.email) {
      form.querySelectorAll("input, button").forEach((el) => { el.disabled = true; });
      return setStatus("au.e.oauth_expired", "bad");
    }
    $("w-email").textContent = got.data.email;
    form.elements.first_name.value = got.data.first_name || "";
    form.elements.last_name.value = got.data.last_name || "";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = (n) => form.elements[n].value.trim();
      if (!v("first_name")) return setStatus("au.e.bad_first", "bad");
      if (!v("last_name")) return setStatus("au.e.bad_last", "bad");
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,23}$/.test(v("username"))) return setStatus("au.e.bad_username", "bad");
      if (!form.elements.terms.checked) return setStatus("au.e.no_terms", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("oauth/finish", { first_name: v("first_name"), last_name: v("last_name"), username: v("username"), terms: true });
      if (r.data && r.data.ok) { location.href = "/account"; return; }
      btn.disabled = false;
      setStatus(errKey(r), "bad");
    });
  }

  // ---------- регистрация ----------
  function initSignup() {
    const form = $("signup-form");
    if (!form) return;
    initOauth(form);
    watchNick(form.elements.username, $("s-user-state"));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = (n) => form.elements[n].value.trim();
      const email = v("email");
      const password = form.elements.password.value;
      if (!v("first_name")) return setStatus("au.e.bad_first", "bad");
      if (!v("last_name")) return setStatus("au.e.bad_last", "bad");
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,23}$/.test(v("username"))) return setStatus("au.e.bad_username", "bad");
      if (!validEmail(email)) return setStatus("au.e.bad_email", "bad");
      if (password.length < 12) return setStatus("au.e.pw_short", "bad");
      if (password.length > 128) return setStatus("au.e.pw_long", "bad");
      if (form.elements.password2.value !== password) return setStatus("au.e.pw_mismatch", "bad");
      if (!form.elements.terms.checked) return setStatus("au.e.no_terms", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("signup", {
        email, password, password2: form.elements.password2.value, lang: lang(),
        first_name: v("first_name"), last_name: v("last_name"), username: v("username"), terms: true,
      });
      if (r.status === 202) {
        form.elements.password.value = "";
        form.elements.password2.value = "";
        form.querySelectorAll("input, button").forEach((el) => { el.disabled = true; });
        setStatus("au.s.sent", "ok", { email });
        return;
      }
      btn.disabled = false;
      setStatus(errKey(r), "bad");
    });
  }

  // ---------- восстановление и смена пароля ----------
  function initForgot() {
    const form = $("forgot-form");
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = form.elements.email.value.trim();
      if (!validEmail(email)) return setStatus("au.e.bad_email", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("forgot", { email, lang: lang() });
      if (r.status === 202) {
        form.querySelectorAll("input, button").forEach((el) => { el.disabled = true; });
        setStatus("au.forgot.sent", "ok");
        return;
      }
      btn.disabled = false;
      setStatus(errKey(r), "bad");
    });
  }

  // Поле кода 2FA появляется только там, где сервер его требует (пароль админа).
  function askCode(r) {
    const error = r && r.data && r.data.error;
    if (error !== "code_required" && error !== "code_invalid") return;
    $("pw-code-box").hidden = false;
    $("pw-code").value = "";
    $("pw-code").focus();
  }

  function initReset() {
    const form = $("reset-form");
    if (!form) return;
    const token = new URLSearchParams(location.search).get("token");
    history.replaceState(null, "", location.pathname); // токен не остаётся в адресной строке и истории
    if (!token) {
      form.hidden = true;
      return setStatus("au.reset.bad", "bad");
    }
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const password = form.elements.password.value;
      if (password.length < 12) return setStatus("au.e.pw_short", "bad");
      if (password.length > 128) return setStatus("au.e.pw_long", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("reset", { token, password, code: form.elements.code.value.trim(), lang: lang() });
      if (r.data && r.data.ok) {
        form.elements.password.value = "";
        form.hidden = true;
        $("reset-go").hidden = false;
        return setStatus("au.reset.ok", "ok");
      }
      btn.disabled = false;
      askCode(r);
      setStatus(r.data && r.data.error === "invalid_token" ? "au.reset.bad" : errKey(r), "bad");
    });
  }

  function initChange() {
    const form = $("change-form");
    if (!form) return;
    if (me && me.admin) $("pw-code-box").hidden = false;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const current = form.elements.current.value;
      const password = form.elements.password.value;
      if (!current) return setStatus("au.e.invalid_current", "bad");
      if (password.length < 12) return setStatus("au.e.pw_short", "bad");
      if (password.length > 128) return setStatus("au.e.pw_long", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("password", { current, password, code: form.elements.code.value.trim(), lang: lang() });
      btn.disabled = false;
      if (r.data && r.data.ok) {
        form.reset();
        return setStatus("au.chg.ok", "ok");
      }
      askCode(r);
      setStatus(r.data && r.data.error === "invalid" ? "au.e.invalid_current" : errKey(r), "bad");
    });
  }

  // ---------- профиль в «Аккаунте» ----------
  // Администратор задаёт никнейм один раз: пока его нет, поле открыто.
  function lockNick(name) {
    $("p-user").readOnly = !!name;
    $("p-user-hint").textContent = name ? "Никнейм администратора закреплён." : "Никнейма пока нет. Задать его можно один раз, потом он закрепится.";
  }
  async function initProfile() {
    const form = $("profile-form");
    if (!form) return;
    // почта известна сразу из сессии: показываем её, не дожидаясь ответа сервера
    form.elements.email.value = me.email;
    const geo = await initGeo(form);
    watchNick(form.elements.username, $("p-user-state"));
    const r = await api("profile");
    const p = r.data && r.data.profile;
    if (p) {
      form.elements.email.value = p.email || me.email;
      form.elements.username.value = p.username || "";
      if (p.admin) {
        lockNick(p.username);
        $("p-title").textContent = "Профиль администратора";
        $("p-admin-note").hidden = false;
        for (const n of ["last_name", "first_name"]) form.elements[n].required = false;
      }
      form.elements.last_name.value = p.last_name || "";
      form.elements.first_name.value = p.first_name || "";
      form.elements.middle_name.value = p.middle_name || "";
      form.elements.birth_date.value = p.birth_date || "";
      if (geo && p.country) await geo.set(p.country, p.city);
    }
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = (n) => form.elements[n].value.trim();
      const cSel = form.elements.country, ySel = form.elements.city;
      const country = cSel.value ? cSel.options[cSel.selectedIndex].dataset.ru : "";
      const city = ySel.value === OTHER ? v("city_other") : ySel.value;
      const isAdmin = !!(p && p.admin);
      if (!isAdmin) {
        if (!v("last_name")) return setStatus("au.e.bad_last", "bad");
        if (!v("first_name")) return setStatus("au.e.bad_first", "bad");
        if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,23}$/.test(v("username"))) return setStatus("au.e.bad_username", "bad");
      }
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const res = await api("profile", { username: v("username"), first_name: v("first_name"), last_name: v("last_name"), middle_name: v("middle_name"), birth_date: v("birth_date"), country, city });
      btn.disabled = false;
      if (res.data && res.data.ok) {
        if (isAdmin) lockNick(v("username"));
        return setStatus("au.p.ok", "ok");
      }
      setStatus(errKey(res), "bad");
    });
  }

  // ---------- подтверждение почты ----------
  async function initVerify() {
    if (!$("v-go")) return;
    const params = new URLSearchParams(location.search);
    const token = params.get("token");
    history.replaceState(null, "", location.pathname); // токен не остаётся в адресной строке и истории
    if (!token) return setStatus("au.v.bad", "bad");
    const form = $("verify-form");
    form.hidden = false;
    $("v-forgot").hidden = false;
    setStatus("", "");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const password = form.elements.password.value;
      if (!password) return setStatus("au.v.pw", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("verify", { token, password });
      btn.disabled = false;
      if (r.data && r.data.ok) {
        form.hidden = true;
        $("v-forgot").hidden = true;
        setStatus("au.v.ok", "ok");
        $("v-go").hidden = false;
        return;
      }
      const code = r.data && r.data.error;
      if (code === "bad_password") return setStatus("au.v.pw", "bad");
      setStatus(code === "invalid" ? "au.v.bad" : errKey(r), "bad");
    });
  }

  // ---------- аккаунт ----------
  function showRole() {
    const el = $("acc-role");
    if (!el || !me) return;
    // роль показываем только администратору, обычным пользователям ничего не пишем
    el.hidden = !me.admin;
    if (me.admin) el.textContent = t("au.a.admin");
    if (me.admin && $("acc-mfa")) {
      const k = me.mfa === "ok" ? "au.a.mfa.ok" : me.mfa === "required" ? "au.a.mfa.need" : "au.a.mfa.enroll";
      $("acc-mfa").textContent = t(k);
      $("acc-mfa-link").hidden = me.mfa === "ok";
    }
  }

  // ---------- вход админа через Telegram (M8) ----------
  // Сайт показывает число, бот присылает кнопки с числами. Состояние запроса хранит сервер, страница только опрашивает.
  // opts.startPath: куда слать запрос (по умолчанию обычный вход); opts.onApproved: что делать после подтверждения;
  // form может быть null (режим включения: поля для кода рядом нет).
  function initTelegram(form, opts = {}) {
    const startPath = opts.startPath || "mfa/tg/start";
    const box = $("mfa-tg"), idle = $("tg-idle"), wait = $("tg-wait"), startBtn = $("tg-start");
    const card = box.querySelector(".tg-card"), prog = $("tg-prog"), left = $("tg-left"), toggleWrap = $("mfa-toggle-wrap");
    const LEN = 2 * Math.PI * 54, TOTAL = 120;
    let timer = null, poller = null, deadline = 0, busy = false;

    const stop = () => { clearInterval(timer); clearInterval(poller); timer = poller = null; };
    const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    const showForm = () => { if (form) form.hidden = false; toggleWrap.hidden = true; };

    function showIdle(labelKey) {
      stop();
      wait.hidden = true;
      idle.hidden = false;
      card.dataset.state = "idle";
      startBtn.disabled = false;
      startBtn.textContent = t(labelKey || "au.mfa.tg.start");
    }
    // Кольцо убывает от полного к пустому, под ним оставшееся время.
    function tick() {
      const s = Math.max(0, (deadline - Date.now()) / 1000);
      prog.setAttribute("stroke-dashoffset", String(LEN * (1 - s / TOTAL)));
      const whole = Math.ceil(s);
      left.textContent = t("au.mfa.tg.left", { t: mmss(whole) });
      left.dataset.low = whole <= 20 ? "1" : "";
    }
    function showWait(code, secs) {
      stop();
      idle.hidden = true;
      wait.hidden = false;
      card.dataset.state = "wait";
      $("tg-code").textContent = String(code);
      deadline = Date.now() + secs * 1000;
      tick();
      timer = setInterval(tick, 250);
      poller = setInterval(check, 2000);
      setStatus("", "");
    }
    // Вход отклонён или сессия закрыта (после «Это не я» сервер сбрасывает сессии админа).
    function closed() {
      stop();
      idle.hidden = true;
      wait.hidden = true;
      toggleWrap.hidden = true;
      if (form) form.hidden = true;
      card.dataset.state = "denied";
      $("tg-relogin").hidden = false;
      setStatus("au.mfa.tg.denied", "bad");
    }
    function approved() {
      stop();
      card.dataset.state = "ok";
      $("tg-code").textContent = "✓";
      prog.setAttribute("stroke-dashoffset", "0");
      left.textContent = "";
      setStatus("au.mfa.tg.ok", "ok");
      setTimeout(() => { if (opts.onApproved) opts.onApproved(); else location.href = "account.html"; }, 700);
    }
    async function check() {
      if (busy) return;
      busy = true;
      const r = await api("mfa/tg/status");
      busy = false;
      if (r.net) return;
      if (r.status === 401 || r.status === 403) return closed();
      const d = r.data || {};
      if (d.status === "approved") return approved();
      if (d.status === "denied") return closed();
      if (d.status === "expired") {
        showIdle("au.mfa.tg.again");
        return setStatus("au.mfa.tg.expired", "warn");
      }
      if (d.status === "pending" && Number.isFinite(d.left)) deadline = Date.now() + d.left * 1000;
      else if (d.status === "none") showIdle();
    }

    box.hidden = false;
    showIdle();
    startBtn.addEventListener("click", async () => {
      startBtn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api(startPath, {});
      const d = r.data || {};
      if (d.ok && d.done) { location.href = "account.html"; return; }
      if (d.ok && Number.isFinite(d.code)) return showWait(d.code, d.left || TOTAL);
      if (r.status === 401) return closed();
      startBtn.disabled = false;
      setStatus(errKey(r, "au.e.mfa."), "bad");
      if (d.error === "tg_unavailable") showForm();
    });
    if (form) $("mfa-toggle").addEventListener("click", () => { showForm(); form.elements.code.focus(); });
    else toggleWrap.hidden = true;
    window.addEventListener("pagehide", stop);
    // Страницу перезагрузили, пока запрос жив: показываем то же число и остаток времени.
    api("mfa/tg/status").then((r) => {
      const d = r.data || {};
      if (d.status === "pending" && Number.isFinite(d.code)) showWait(d.code, d.left);
    });
  }

  // ---------- второй шаг для администратора ----------
  function initMfa() {
    if (!$("mfa-enroll")) return;
    if (!me) return location.replace("login.html");
    if (!me.admin || me.mfa === "ok" || me.mfa === "none") return location.replace("account.html");

    if (me.mfa === "required") {
      const form = $("mfa-verify-form");
      // Если доступен Telegram, форма с кодом прячется за ссылкой «Ввести код из приложения вместо этого».
      form.hidden = !!me.tg;
      if (me.tg) initTelegram(form);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const code = form.elements.code.value.trim();
        if (!code) return setStatus("au.e.mfa.invalid", "bad");
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        setStatus("au.s.wait", "warn");
        const r = await api("mfa/verify", { code });
        btn.disabled = false;
        if (r.data && r.data.ok) { location.href = "account.html"; return; }
        form.elements.code.value = "";
        setStatus(errKey(r, "au.e.mfa."), "bad");
      });
      return;
    }

    // me.mfa === "enroll": настройка. Если бот включён, сначала выбор способа: приложение или Telegram.
    $("mfa-enroll").hidden = false;
    if (me.tgBot) {
      $("mfa-choice").hidden = false;
      $("mfa-app").hidden = true;
      $("mfa-pick-app").addEventListener("click", () => { $("mfa-choice").hidden = true; $("mfa-app").hidden = false; });
      $("mfa-pick-tg").addEventListener("click", () => {
        $("mfa-choice").hidden = true;
        // После подтверждения в Telegram сервер выдаёт резервные коды: показываем их так же, как после приложения.
        initTelegram(null, {
          startPath: "mfa/tg/enable",
          onApproved: async () => {
            const r = await api("mfa/tg/finish", {});
            $("mfa-tg").hidden = true;
            if (r.data && r.data.ok && Array.isArray(r.data.recovery)) {
              setStatus("", "");
              $("mfa-codes").textContent = r.data.recovery.join("\n");
              $("mfa-codes-box").hidden = false;
            } else location.href = "account.html";
          },
        });
      });
    }
    $("mfa-start").addEventListener("click", async () => {
      $("mfa-start").disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("mfa/setup", {});
      if (!(r.data && r.data.ok)) {
        $("mfa-start").disabled = false;
        return setStatus(errKey(r, "au.e.mfa."), "bad");
      }
      setStatus("", "");
      $("mfa-secret").textContent = r.data.secret;
      // Ссылка только вида otpauth://, чтобы ответ сервера не мог подставить другую схему.
      if (String(r.data.uri).startsWith("otpauth://")) $("mfa-uri").href = r.data.uri;
      else $("mfa-uri").hidden = true;
      $("mfa-start").hidden = true;
      $("mfa-setup").hidden = false;
    });
    const form = $("mfa-enable-form");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = form.elements.code.value.trim();
      if (!/^\d{6}$/.test(code)) return setStatus("au.e.mfa.invalid", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("mfa/enable", { code });
      btn.disabled = false;
      if (r.data && r.data.ok) {
        setStatus("", "");
        $("mfa-setup").hidden = true;
        $("mfa-codes").textContent = r.data.recovery.join("\n");
        $("mfa-codes-box").hidden = false;
        return;
      }
      form.elements.code.value = "";
      setStatus(errKey(r, "au.e.mfa."), "bad");
    });
  }
  // ---------- сводка аккаунта: шапка, плитки, активные входы ----------
  const DT = { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" };
  const uz = window.CZLang === "uz", loc = window.CZLang === "en" ? "en-GB" : "ru-RU";
  const fmt = (ts) => new Date(ts * 1000).toLocaleString(loc, uz ? { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: DT.timeZone } : DT);
  const fmtDay = (ts) => new Date(ts * 1000).toLocaleDateString(loc, { dateStyle: uz ? "short" : "long", timeZone: "Asia/Tashkent" });
  // «Tashkent, Узбекистан»: город приходит от Cloudflare по-английски, страна пишется на языке страницы
  function placeName(s) {
    const lang = window.CZLang || "en";
    const named = (l) => { try { return new Intl.DisplayNames([l], { type: "region" }).of(s.country); } catch { return s.country; } };
    let country = s.country && named(lang);
    // Chrome заявляет узбекский, но отдаёт кириллицу системного языка: тогда берём английское (так же в анкете)
    if (country && lang !== "ru") country = /[\u0400-\u04FF]/.test(country) ? named("en") : lang === "uz" ? newUz(country) : country;
    return [...new Set([s.city, country].filter(Boolean))].join(", ");
  }
  async function initSummary() {
    const name = $("acc-name");
    if (!name) return;
    // шапка известна сразу из сессии
    name.textContent = me.email;
    $("acc-ava").textContent = (Array.from(me.email.trim())[0] || "?").toUpperCase();
    const r = await api("account");
    const d = r.data;
    if (!d || !d.ok) return; // страница остаётся рабочей без сводки
    $("acc-since").textContent = d.created_at ? `Аккаунт создан ${fmtDay(d.created_at)}` : "";
    $("acc-t-sess").textContent = String(d.sessions.length);
    $("acc-t-prev").textContent = d.previous_login ? fmt(d.previous_login) : "—";
    $("acc-tiles").hidden = false;
    const list = $("acc-sess");
    list.replaceChildren(...d.sessions.map((s) => {
      const li = document.createElement("li");
      // имя устройства прислал браузер: только текстом и без перевода; у старых входов его нет
      const line = (tag, text) => { const e = document.createElement(tag); e.textContent = text; e.dataset.noi18n = ""; li.append(e); };
      if (s.device) line("b", s.device);
      if (placeName(s)) line("span", placeName(s));
      const when = document.createElement("small");
      when.textContent = `${s.current ? "Этот вход" : "Другой вход"}: с ${fmt(s.started)}, действует до ${fmt(s.expires)}`;
      li.append(when);
      if (s.current) li.className = "cur";
      return li;
    }));
    $("acc-sess-place").hidden = !d.sessions.some((s) => s.country);
    const others = d.sessions.filter((s) => !s.current).length;
    $("acc-sess-note").textContent = others ? `Других входов: ${others}. Если какой-то из них не ваш, закройте их и смените пароль.` : "Других входов нет.";
    const btn = $("acc-others");
    btn.hidden = !others;
    btn.onclick = async () => {
      btn.disabled = true;
      const st = $("acc-others-state");
      const res = await api("account", { action: "logout_others" });
      btn.disabled = false;
      if (res.data && res.data.ok) {
        st.dataset.level = "ok";
        st.textContent = res.data.closed ? t("au.a.others.ok", { n: res.data.closed }) : t("au.a.others.none");
        initSummary();
        return;
      }
      st.dataset.level = "bad";
      st.textContent = t(errKey(res));
    };
  }

  function initAccount() {
    if (!$("acc")) return;
    if (!me) {
      location.replace("login.html");
      return;
    }
    showRole();
    $("acc").hidden = false;
    setStatus("", "");
    // Админу до второго шага сервер не отдаёт ни анкету, ни входы: прячем эти блоки, остаётся кнопка «Пройти второй шаг».
    if (me.admin && me.mfa !== "ok") {
      $("acc-name").textContent = me.email;
      $("acc-ava").textContent = (Array.from(me.email.trim())[0] || "?").toUpperCase();
      document.querySelectorAll("#acc .acc-card").forEach((e) => { e.hidden = true; });
      return;
    }
    initSummary();
    initProfile();
    initChange();
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initLogout();
    initLogin();
    initAuthModal();
    initSignup();
    initWelcome();
    initVerify();
    initForgot();
    initReset();
    loadMenu();
    const r = await loadMe();
    if (($("acc") || $("mfa-enroll")) && r.net) setStatus("au.e.net", "bad");
    else { initAccount(); initMfa(); }
  });
})();
