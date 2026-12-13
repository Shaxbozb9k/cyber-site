// Форма связи на portfolio.html.
// Защита: проверка длины и формата, удаление управляющих символов, запрет переводов строки
// в имени и почте (защита от подмены заголовков), скрытое поле-ловушка для ботов, минимальное
// время заполнения. Ответы выводятся только через textContent, поэтому XSS невозможен.
// Сообщение уходит на POST /api/contact и сохраняется в базе; читает его только админ в панели.
// Те же проверки повторяются на сервере: клиентским им доверять нельзя.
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

  let sending = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = oneLine(form.elements.name.value);
    const email = oneLine(form.elements.email.value);
    const message = clean(form.elements.message.value);

    if (form.elements.website.value) return; // поле-ловушка заполнил бот
    if (!name || name.length > 80) return invalid(form.elements.name, "cf.bad.name");
    if (email.length > 120 || !EMAIL_RE.test(email)) return invalid(form.elements.email, "cf.bad.email");
    if (message.length < 10 || message.length > 2000) return invalid(form.elements.message, "cf.bad.msg");
    if (Date.now() - openedAt < MIN_FILL_MS) return show("cf.fast", "warn");

    if (sending) return;
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    sending = true;
    const button = form.querySelector("button[type=submit]");
    if (button) button.disabled = true;
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name, email, message, website: form.elements.website.value }),
      });
      if (res.ok) {
        show("cf.ok", "ok");
        form.elements.message.value = "";
      } else if (res.status === 429) {
        show("cf.rate", "warn");
      } else {
        show("cf.err", "bad");
      }
    } catch {
      show("cf.err", "bad");
    } finally {
      sending = false;
      if (button) button.disabled = false;
    }
  });

  // Сообщение статуса переводится вместе с языком страницы.
  document.addEventListener("langchange", () => {
    if (status.dataset.key) status.textContent = t(status.dataset.key);
  });
})();
