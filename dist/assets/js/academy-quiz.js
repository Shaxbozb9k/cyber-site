// Урок академии: викторина с объяснениями, повтор ошибок и карточки. Результат помнит только этот браузер.
(() => {
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  for (const card of document.querySelectorAll(".ac-card")) {
    card.addEventListener("click", () => card.setAttribute("aria-pressed", String(card.getAttribute("aria-pressed") !== "true")));
  }

  const box = document.querySelector(".ac-quiz");
  if (!box) return;
  const questions = [...box.querySelectorAll(".ac-q")];
  const score = box.querySelector(".ac-score");
  const again = box.querySelector(".ac-again");
  const wrong = box.querySelector(".ac-wrong");
  const key = `cz_quiz:${box.dataset.lesson}`;
  let done = 0, right = 0, active = questions;

  function reset(list) {
    active = list;
    done = right = 0;
    for (const q of questions) {
      q.hidden = !list.includes(q);
      q.classList.remove("ok", "bad");
      q.querySelector(".ac-why").hidden = true;
      const opts = q.querySelector(".ac-opts");
      for (const b of shuffle([...opts.children])) {
        b.disabled = false;
        b.classList.remove("ok", "bad");
        opts.append(b);
      }
    }
    again.hidden = wrong.hidden = true;
    score.textContent = `0/${list.length}`;
  }

  function showLast() {
    try {
      const last = JSON.parse(localStorage.getItem(key));
      if (!last) return;
      const days = Math.floor((Date.now() - last.at) / 86400000);
      score.textContent = `${box.dataset.last}: ${last.right}/${last.total} · ${days} ${box.dataset.days}`;
    } catch (_) { /* память браузера недоступна: просто без прошлого результата */ }
  }

  box.addEventListener("click", (e) => {
    const b = e.target.closest(".ac-opt");
    if (!b || b.disabled) return;
    const q = b.closest(".ac-q");
    const good = b.dataset.ok === "1";
    for (const x of q.querySelectorAll(".ac-opt")) {
      x.disabled = true;
      if (x.dataset.ok === "1") x.classList.add("ok");
    }
    if (!good) b.classList.add("bad");
    q.classList.add(good ? "ok" : "bad");
    q.querySelector(".ac-why").hidden = false;
    done++;
    if (good) right++;
    score.textContent = `${right}/${active.length}`;
    if (done < active.length) return;
    again.hidden = false;
    wrong.hidden = right === active.length;
    score.textContent = `${box.dataset.result}: ${right}/${active.length}`;
    // в память идёт только полный проход, а не повтор ошибок
    if (active.length === questions.length) {
      try { localStorage.setItem(key, JSON.stringify({ right, total: questions.length, at: Date.now() })); } catch (_) { /* не сохранилось */ }
    }
  });
  again.addEventListener("click", () => reset(questions));
  wrong.addEventListener("click", () => reset(questions.filter((q) => q.classList.contains("bad"))));

  reset(questions);
  showLast();

  // Два шага: сначала урок, после кнопки — викторина и карточки. Текст на это время прячется, чтобы отвечать по памяти.
  const article = document.querySelector("article.prose");
  const phase = [box, document.querySelector(".ac-cards")].filter(Boolean);
  const button = (cls, text) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = text;
    return b;
  };
  const start = button("btn primary ac-start", box.dataset.start);
  const reread = button("btn small ac-reread", box.dataset.reread);
  article.after(start);
  box.before(reread);
  const show = (quiz) => {
    for (const n of [...phase, reread]) n.hidden = !quiz;
    article.hidden = start.hidden = quiz;
  };
  start.addEventListener("click", () => { show(true); reread.scrollIntoView(); });
  reread.addEventListener("click", () => { show(false); article.scrollIntoView(); });
  show(false);
})();
