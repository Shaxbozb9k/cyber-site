// Вход и регистрация: кнопки в шапке, формы логина и регистрации, подтверждение почты, страница аккаунта.
// Сервер входа — Cloudflare Pages Functions (папка functions/api). Пароль уходит только на свой сайт по HTTPS.
// Весь вывод через textContent, никакого innerHTML.
(() => {
  const t = (k, v) => window.CZ.t(k, v);
  const lang = () => (document.documentElement.lang === "uz" ? "uz" : "ru");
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
  document.addEventListener("langchange", () => {
    const el = $("a-status");
    if (el && el.dataset.key) el.textContent = t(el.dataset.key, JSON.parse(el.dataset.vars || "{}"));
    showRole();
  });

  const errKey = (r) => {
    if (r.net) return "au.e.net";
    const k = "au.e." + (r.data && r.data.error);
    return window.CZ.has(k) ? k : "au.e.generic";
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
    return r;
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
  function initLogin() {
    const form = $("login-form");
    if (!form) return;
    const resend = $("resend-btn");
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
        location.href = "account.html";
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

  // ---------- регистрация ----------
  function initSignup() {
    const form = $("signup-form");
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      if (!validEmail(email)) return setStatus("au.e.bad_email", "bad");
      if (password.length < 12) return setStatus("au.e.pw_short", "bad");
      if (password.length > 128) return setStatus("au.e.pw_long", "bad");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      setStatus("au.s.wait", "warn");
      const r = await api("signup", { email, password, lang: lang() });
      if (r.status === 202) {
        form.elements.password.value = "";
        form.querySelectorAll("input, button").forEach((el) => { el.disabled = true; });
        setStatus("au.s.sent", "ok", { email });
        return;
      }
      btn.disabled = false;
      setStatus(errKey(r), "bad");
    });
  }

  // ---------- подтверждение почты ----------
  async function initVerify() {
    if (!$("v-go")) return;
    const params = new URLSearchParams(location.search);
    const token = params.get("token");
    history.replaceState(null, "", location.pathname); // токен не остаётся в адресной строке и истории
    if (!token) return setStatus("au.v.bad", "bad");
    const r = await api("verify", { token });
    if (r.data && r.data.ok) {
      setStatus("au.v.ok", "ok");
      $("v-go").hidden = false;
    } else {
      setStatus(r.net ? "au.e.net" : "au.v.bad", "bad");
    }
  }

  // ---------- аккаунт ----------
  function showRole() {
    const el = $("acc-role");
    if (el && me) el.textContent = t(me.admin ? "au.a.admin" : "au.a.user");
  }
  function initAccount() {
    if (!$("acc")) return;
    if (!me) {
      location.replace("login.html");
      return;
    }
    $("acc-email").textContent = me.email;
    showRole();
    $("acc").hidden = false;
    setStatus("", "");
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initLogout();
    initLogin();
    initSignup();
    initVerify();
    const r = await loadMe();
    if ($("acc") && r.net) setStatus("au.e.net", "bad");
    else initAccount();
  });
})();
