// Страница экзамена: старт, таймер, ответы, веб-цель, имя для сертификата. И кнопка печати на сертификате.
(() => {
  document.querySelector(".cert-print")?.addEventListener("click", () => window.print());

  const box = document.querySelector(".ex");
  if (!box) return;
  const { track, lang, error } = box.dataset;
  const api = async (body) => {
    const res = await fetch("/api/exam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ track, lang, ...body }) });
    return res.json();
  };

  const start = box.querySelector(".ex-start");
  start?.addEventListener("click", async () => {
    if (!confirm(start.dataset.confirm)) return;
    start.disabled = true;
    const d = await api({ action: "start" }).catch(() => null);
    if (d?.ok) return location.reload();
    box.querySelector(".ac-state").textContent = error;
    start.disabled = false;
  });

  const timer = box.querySelector(".ex-timer b");
  if (timer) {
    const end = Date.now() + Number(box.dataset.ends) * 1000;
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      timer.textContent = [s / 3600, (s % 3600) / 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, "0")).join(":");
      if (!s) return location.reload();
      setTimeout(tick, 1000);
    };
    tick();
  }

  box.querySelectorAll(".ex-task").forEach((form) => {
    const n = Number(form.dataset.n), input = form.querySelector("input"), state = form.querySelector(".ac-state"), button = form.querySelector("[type=submit]");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!input.value.trim() || button.disabled) return;
      button.disabled = true;
      const d = await api({ action: "answer", n, answer: input.value }).catch(() => null);
      // после верного ответа страница строится заново: открываются подсказки следующего шага и форма имени
      if (d?.ok && d.correct) return location.reload();
      form.classList.add("bad");
      if (!d?.ok) state.textContent = error;
      else state.textContent = d.left ? `${box.dataset.wrong} ${d.left}` : box.dataset.none;
      button.disabled = d?.ok && !d.left;
    });
    const web = form.querySelector(".ex-web"), out = form.querySelector(".ex-web-out");
    web?.addEventListener("click", async () => {
      web.disabled = true;
      const d = await api({ action: "web", n }).catch(() => null);
      out.textContent = "";
      if (d?.ok) {
        const a = document.createElement("a");
        a.href = d.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = d.url;
        out.append(a);
      } else out.textContent = error;
      web.disabled = false;
    });
  });

  const name = box.querySelector(".ex-name");
  name?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const first = name.elements.first.value, last = name.elements.last.value;
    if (!confirm(`${first} ${last}\n\n${name.dataset.confirm}`)) return;
    const d = await api({ action: "name", first, last }).catch(() => null);
    if (d?.ok) return location.assign(`/cert/${d.id}`);
    name.querySelector(".ac-state").textContent = d?.error === "bad_name" ? name.dataset.bad : error;
  });
})();
