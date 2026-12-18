// Поиск из шапки по инструментам и статьям. Отдельного API нет: список берётся с готовых страниц /cyphern и /blog.
(() => {
  const btn = document.getElementById("search-btn");
  if (!btn || !window.HTMLDialogElement) return;
  const make = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
  const tr = (x) => (window.CZtr ? window.CZtr(x) : x);
  let index = null, ui = null;

  const load = async (path) => {
    const res = await fetch(path, { credentials: "same-origin" });
    if (!res.ok) throw new Error(path);
    return new DOMParser().parseFromString(await res.text(), "text/html");
  };
  async function buildIndex() {
    const [tools, blog] = await Promise.all([load("/cyphern"), load("/blog").catch(() => null)]);
    const list = [...tools.querySelectorAll("[data-mode]")].map((b) => ({ kind: "инструмент", title: tr(b.textContent.trim()), href: `/cyphern#${b.dataset.mode}`, extra: "" }));
    for (const a of blog ? blog.querySelectorAll("#posts a.post") : []) {
      const href = a.getAttribute("href");
      if (!/^\/blog\/[a-z0-9-]+$/.test(href)) continue;
      list.push({ kind: "статья", title: a.querySelector(".post-title")?.textContent.trim() || href, href, extra: a.querySelector(".post-sum")?.textContent.trim() || "" });
    }
    return list;
  }

  function build() {
    const dialog = make("dialog", "auth-modal search-modal");
    dialog.setAttribute("aria-label", "Поиск");
    const close = make("button", "am-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Закрыть");
    const input = make("input", "search-in");
    input.type = "text";
    input.maxLength = 100;
    input.placeholder = "Статья или инструмент";
    input.setAttribute("aria-label", "Что найти");
    const note = make("p", "tool-note");
    const out = make("ul", "search-out");
    dialog.append(close, make("h2", "am-title", "Поиск"), input, note, out);
    document.body.appendChild(dialog);
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (e) => {
      const r = dialog.getBoundingClientRect(); // клик по отступам внутри окна его не закрывает
      const outside = e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
      if (outside || e.target.closest("a")) dialog.close();
    });

    const show = () => {
      if (!index) return;
      const q = input.value.trim().toLowerCase();
      const found = index.filter((x) => !q || `${x.title} ${x.extra}`.toLowerCase().includes(q)).slice(0, 12);
      out.replaceChildren(...found.map((x) => {
        const li = document.createElement("li");
        const a = make("a", "search-hit");
        a.href = x.href;
        a.append(make("span", "search-kind", x.kind), make("span", "search-title", x.title));
        li.appendChild(a);
        return li;
      }));
      note.textContent = found.length ? "" : "Ничего не нашлось.";
    };
    input.addEventListener("input", show);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") out.querySelector("a")?.click(); });
    return { dialog, input, note, show };
  }

  btn.addEventListener("click", async () => {
    if (!ui) ui = build();
    if (!ui.dialog.open) ui.dialog.showModal();
    ui.input.focus();
    if (index) return ui.show();
    ui.note.textContent = "Загружаю список…";
    try { index = await buildIndex(); ui.show(); } catch (_) { ui.note.textContent = "Не получилось загрузить список. Попробуй ещё раз."; }
  });
})();
