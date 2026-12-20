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
  // перед стартом — окно с запретами: кнопка оживает только после галочки
  const ban = box.querySelector(".ex-ban");
  const agree = ban?.querySelector("input"), go = ban?.querySelector(".ex-go");
  start?.addEventListener("click", () => {
    agree.checked = false;
    go.disabled = true;
    ban.showModal();
  });
  agree?.addEventListener("change", () => (go.disabled = !agree.checked));
  go?.addEventListener("click", async () => {
    go.disabled = true;
    const d = await api({ action: "start" }).catch(() => null);
    if (d?.ok) return location.reload();
    ban.close();
    box.querySelector(".ac-state").textContent = error;
  });
  box.querySelector(".ex-kicked")?.showModal();

  // уход со страницы: другая вкладка, другое окно, закрытие. Считает и решает сервер.
  if (box.dataset.attempt) {
    const key = `cz-exam-away:${box.dataset.attempt}`;
    const warn = box.querySelector(".ex-warn");
    const store = (v) => { try { v ? localStorage.setItem(key, v) : localStorage.removeItem(key); } catch (_) { /* хранилище закрыто */ } };
    const report = async () => {
      const d = await api({ action: "leave" }).catch(() => null);
      if (d?.blocked || d?.error === "no_attempt") return location.reload();
      if (d?.leaves) {
        warn.hidden = false;
        const dialog = box.querySelector(".ex-left");
        if (!dialog.open) dialog.showModal();
      }
    };
    let since = 0;
    const gone = () => { if (!since) store((since = Date.now())); };
    const back = () => {
      if (!since) return;
      const ms = Date.now() - since;
      since = 0;
      store(0);
      if (ms > 2000) report();
    };
    document.addEventListener("visibilitychange", () => (document.hidden ? gone() : back()));
    addEventListener("blur", gone);
    addEventListener("focus", back);
    // страницу закрыли или ушли по ссылке и вернулись позже; быстрая перезагрузка не в счёт
    let left = 0;
    try { left = Number(localStorage.getItem(key)); } catch (_) { /* хранилище закрыто */ }
    store(0);
    const reloaded = performance.getEntriesByType("navigation")[0]?.type === "reload";
    if (left && !reloaded && Date.now() - left > 10000) report();
  }

  // отчёт: черновик сохраняется сам, завершение — через окно (системный confirm считался бы уходом со страницы)
  const report = box.querySelector(".ex-report");
  let saveDraft = null;
  if (report) {
    const area = report.elements.report, note = report.querySelector(".ac-state"), ask = box.querySelector(".ex-finish");
    let saved = area.value, wait = 0;
    saveDraft = () => {
      clearTimeout(wait);
      wait = 0;
      if (area.value === saved) return Promise.resolve();
      saved = area.value;
      return api({ action: "draft", report: saved }).catch(() => (saved = null));
    };
    area.addEventListener("input", () => (wait ||= setTimeout(saveDraft, 5000)));
    report.addEventListener("submit", (e) => {
      e.preventDefault();
      note.textContent = "";
      ask.showModal();
    });
    ask.querySelector(".ex-done").addEventListener("click", async () => {
      const d = await api({ action: "finish", report: area.value }).catch(() => null);
      if (d?.ok) return location.reload();
      ask.close();
      note.textContent = d?.error === "report_short" ? area.dataset.short : error;
    });
  }

  const timer = box.querySelector(".ex-timer b");
  if (timer) {
    const end = Date.now() + Number(box.dataset.ends) * 1000;
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      timer.textContent = [s / 3600, (s % 3600) / 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, "0")).join(":");
      // черновик отчёта сохраняется перед самым концом: после срока сервер его не примет
      if (s === 3) saveDraft?.();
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
      if (d?.ok && d.correct) {
        await saveDraft?.();
        return location.reload();
      }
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
