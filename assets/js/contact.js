// Форма связи на portfolio.html.
// Защита: проверка длины и формата, удаление управляющих символов, запрет переводов строки
// в имени и почте (защита от подмены заголовков), скрытое поле-ловушка для ботов, минимальное
// время заполнения. Ответы выводятся только через textContent, поэтому XSS невозможен.
// Сообщение уходит через mailto: сервер не нужен и ничего не хранится.
(() => {
  const form = document.getElementById("contact-form");
  if (!form) return;
  const t = (k, v) => window.CZ.t(k, v);
  const status = document.getElementById("c-status");
  const openedAt = Date.now();
  const MIN_FILL_MS = 3000;

  const clean = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  const oneLine = (s) => clean(s).replace(/[\r\n]+/g, " ");
  const EMAIL_RE = /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:]{2,}$/;

  function show(key, level) {
    status.textContent = t(key);
    status.dataset.level = level;
    status.dataset.key = key;
  }
  function invalid(field, key) {
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    field.setAttribute("aria-invalid", "true");
    show(key, "bad");
    field.focus();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = oneLine(form.elements.name.value);
    const email = oneLine(form.elements.email.value);
    const message = clean(form.elements.message.value);

    if (form.elements.website.value) return; // поле-ловушка заполнил бот
    if (!name || name.length > 80) return invalid(form.elements.name, "cf.bad.name");
    if (email.length > 120 || !EMAIL_RE.test(email)) return invalid(form.elements.email, "cf.bad.email");
    if (message.length < 10 || message.length > 2000) return invalid(form.elements.message, "cf.bad.msg");
    if (Date.now() - openedAt < MIN_FILL_MS) return show("cf.fast", "warn");

    const to = form.dataset.to || "";
    if (!EMAIL_RE.test(to) || /@example\.(com|org|net)$/i.test(to)) return show("cf.noto", "warn");

    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    const subject = `Сообщение с сайта CyberZen от ${name}`;
    const body = `${message}\n\n— ${name} <${email}>`;
    show("cf.ok", "ok");
    window.location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });

  // Сообщение статуса переводится вместе с языком страницы.
  document.addEventListener("langchange", () => {
    if (status.dataset.key) status.textContent = t(status.dataset.key);
  });
})();
