// Два шага: сначала урок, после кнопки — вопросы, викторина и карточки. Текст на это время прячется, чтобы отвечать по памяти.
(() => {
  const phase = [".ac-lab", ".ac-tasks", ".ac-quiz", ".ac-cards"].map((x) => document.querySelector(x)).filter(Boolean);
  const labels = document.querySelector(".ac-quiz") || document.querySelector(".ac-tasks") || document.querySelector(".ac-lab");
  const article = document.querySelector("article.prose");
  if (!labels || !article) return;
  const button = (cls, text) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = text;
    return b;
  };
  const start = button("btn primary ac-start", labels.dataset.start);
  const reread = button("btn small ac-reread", labels.dataset.reread);
  article.after(start);
  phase[0].before(reread);
  const show = (on) => {
    for (const n of [...phase, reread]) n.hidden = !on;
    article.hidden = start.hidden = on;
  };
  start.addEventListener("click", () => { show(true); reread.scrollIntoView(); });
  reread.addEventListener("click", () => { show(false); article.scrollIntoView(); });
  show(false);
})();

// Задания урока: ответ проверяет сервер. Решённое помнит только этот браузер.
(() => {
  const box = document.querySelector(".ac-tasks");
  if (!box) return;
  const key = `cz_tasks:${box.dataset.lesson}`;
  let solved = [];
  try { solved = JSON.parse(localStorage.getItem(key)) || []; } catch (_) { /* память браузера недоступна */ }

  const mark = (form) => {
    form.classList.add("ok");
    form.querySelector("input").readOnly = true;
    form.querySelector("[type=submit]").disabled = true;
    form.querySelector(".ac-state").textContent = box.dataset.right;
  };

  for (const form of box.querySelectorAll(".ac-task")) {
    const question = form.querySelector("label").textContent;
    const state = form.querySelector(".ac-state");
    if (solved.includes(question)) mark(form);
    form.querySelector(".ac-hintbtn")?.addEventListener("click", () => { form.querySelector(".ac-hint").hidden = false; });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const answer = form.querySelector("input").value.trim();
      if (!answer) return;
      form.classList.remove("bad");
      state.textContent = "…";
      try {
        const res = await fetch("/api/academy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: box.dataset.lesson, lang: box.dataset.taskLang, n: Number(form.dataset.n), answer }),
        });
        const data = await res.json();
        if (!data.ok) throw new Error(data.error);
        if (!data.correct) {
          form.classList.add("bad");
          state.textContent = box.dataset.wrong;
          return;
        }
        mark(form);
        solved.push(question);
        try { localStorage.setItem(key, JSON.stringify(solved)); } catch (_) { /* не сохранилось */ }
      } catch (_) {
        state.textContent = box.dataset.error;
      }
    });
  }
})();
