// Кнопка «Запустить лабораторию»: сервер выдаёт случайный адрес, здесь он показывается ссылкой.
(() => {
  const box = document.querySelector(".ac-weblab");
  if (!box) return;
  const button = box.querySelector("button");
  const out = box.querySelector(".ac-weblab-out");
  button.addEventListener("click", async () => {
    button.disabled = true;
    out.textContent = "";
    try {
      const r = await fetch("/api/weblab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: box.dataset.lesson, lang: box.dataset.labLang }) });
      const d = await r.json();
      if (!d.ok) throw new Error();
      const a = document.createElement("a");
      a.href = d.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = d.url;
      out.append(a);
    } catch (_) {
      out.textContent = box.dataset.error;
    }
    button.disabled = false;
  });
})();
