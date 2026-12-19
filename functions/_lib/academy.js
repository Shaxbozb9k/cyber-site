// Академия: доступ и страницы. Пока переменная ACADEMY_OPEN не равна "1", всё видит только админ с пройденным 2FA
// (и разработчик на своём компьютере). После открытия карта видна всем, а урок только вошедшему пользователю.
import { getSession } from "./core.js";
import { esc, htmlResponse, layout, sanitize } from "./render.js";
import { LESSONS, SOURCES, TRACKS } from "./academy-map.js";

const LOCAL = ["localhost", "127.0.0.1", "academy.localhost"];

const UI = {
  title: { ru: "CyberZen Академия", uz: "CyberZen Akademiyasi", en: "CyberZen Academy" },
  lead: { ru: "Blue team, Red team, DFIR и Web security: бесплатные уроки для самостоятельной учёбы.", uz: "Blue team, Red team, DFIR va Web security: mustaqil örganiş uçun bepul darslar.", en: "Blue team, Red team, DFIR and Web security: free self-paced lessons." },
  pick: { ru: "Нажми на курс, чтобы увидеть темы.", uz: "Mavzularni köriş uçun kursni bosing.", en: "Pick a course to see its topics." },
  dirs: { ru: "направления", uz: "yönaliş", en: "directions" },
  soon: { ru: "скоро", uz: "tez kunda", en: "soon" },
  paid: { ru: "платно", uz: "pullik", en: "paid" },
  paidText: { ru: "Этот раздел будет по подписке. Скоро.", uz: "Bu bölim obuna orqali oçiladi. Tez kunda.", en: "This section will be available by subscription. Coming soon." },
  closed: { ru: "Академия ещё готовится.", uz: "Akademiya hali tayyorlanmoqda.", en: "The academy is being prepared." },
  need: { ru: "Уроки открываются после регистрации.", uz: "Darslar röyxatdan ötgandan keyin oçiladi.", en: "Lessons open after you sign up." },
  signup: { ru: "Регистрация", uz: "Röyxatdan ötiş", en: "Sign up" },
  login: { ru: "Войти", uz: "Kiriş", en: "Log in" },
  back: { ru: "← К карте курса", uz: "← Kurs xaritasiga", en: "← Back to the course map" },
  task: { ru: "Задание", uz: "Topşiriq", en: "Task" },
  sources: { ru: "Программы Blue team и Red team составлены по открытым материалам:", uz: "Blue team va Red team dasturlari oçiq materiallar asosida tuzilgan:", en: "The Blue team and Red team curricula are based on open materials by:" },
  missing: { ru: "Этот урок ещё не написан.", uz: "Bu dars hali yozilmagan.", en: "This lesson is not written yet." },
  count: { ru: "уроков", uz: "dars", en: "lessons" },
  tasks: { ru: "Задания", uz: "Topşiriqlar", en: "Tasks" },
  answer: { ru: "Твой ответ", uz: "Javobingiz", en: "Your answer" },
  check: { ru: "Проверить", uz: "Tekşiriş", en: "Check" },
  hint: { ru: "Подсказка", uz: "Maslahat", en: "Hint" },
  right: { ru: "✓ Верно", uz: "✓ Tög'ri", en: "✓ Correct" },
  nope: { ru: "Неверно, попробуй ещё.", uz: "Notög'ri, yana urinib köring.", en: "Wrong, try again." },
  fault: { ru: "Не получилось проверить. Попробуй позже.", uz: "Tekşirib bölmadi. Keyinroq urining.", en: "Could not check. Try again later." },
  lab: { ru: "Лаборатория", uz: "Laboratoriya", en: "Lab" },
  labHint: { ru: "Учебный терминал. Набери help. Найди флаг вида CZ{...} и впиши его в задании.", uz: "Öquv terminali. help deb yozing. CZ{...} körinişidagi flagni topib, topşiriqqa yozing.", en: "A practice terminal. Type help. Find the CZ{...} flag and put it in the task." },
  quiz: { ru: "Викторина", uz: "Viktorina", en: "Quiz" },
  quizHint: { ru: "Выбери ответ: объяснение появится сразу. Повтори через 1, 3 и 7 дней.", uz: "Javobni tanlang: izoh darrov çiqadi. 1, 3 va 7 kundan keyin takrorlang.", en: "Pick an answer to see the explanation. Repeat after 1, 3 and 7 days." },
  start: { ru: "Прочитал, начать викторину", uz: "Öqib böldim, viktorinani boşlaş", en: "I've read it, start the quiz" },
  reread: { ru: "← Вернуться к уроку", uz: "← Darsga qaytiş", en: "← Back to the lesson" },
  cards: { ru: "Карточки для памяти", uz: "Yodlaş kartoçkalari", en: "Memory cards" },
  cardsHint: { ru: "Сначала ответь про себя, потом нажми на карточку.", uz: "Avval özingiz javob bering, keyin kartoçkani bosing.", en: "Answer in your head first, then tap the card." },
  again: { ru: "Пройти заново", uz: "Qaytadan", en: "Start again" },
  wrong: { ru: "Повторить ошибки", uz: "Xatolarni takrorlaş", en: "Retry mistakes" },
  result: { ru: "Результат", uz: "Natija", en: "Score" },
  last: { ru: "Прошлый результат", uz: "Oldingi natija", en: "Last score" },
  days: { ru: "дн. назад", uz: "kun oldin", en: "days ago" },
};

export const langOf = (request) => /(?:^|;\s*)cz_lang=(en|ru|uz)\b/.exec(request.headers.get("Cookie") || "")?.[1] || "en";

export async function access(env, request) {
  const local = LOCAL.includes(new URL(request.url).hostname);
  const s = await getSession(env, request).catch(() => null);
  const admin = !!(s && s.user.admin && s.user.mfa === "ok");
  const signed = !!(s && (s.user.mfa === "ok" || s.user.mfa === "none"));
  // paid: пока подписки нет, платные уроки открыты только владельцу (и на своём компьютере)
  return { admin, visible: env.ACADEMY_OPEN === "1" || admin || local, reader: signed || local, uid: signed ? s.user.id : null, paid: admin || local };
}

// Платный раздел: весь Red team (коды r0-…r4-…).
export const isPaid = (slug) => /^r\d/.test(slug);

// Верные ответы этого аккаунта на задания урока: номер задания -> ответ.
async function solvedBy(env, uid, lesson) {
  if (!uid) return new Map();
  try {
    const { results } = await env.DB.prepare("SELECT n, answer FROM academy_solved WHERE user_id = ?1 AND lesson = ?2").bind(uid, lesson).all();
    return new Map(results.map((r) => [r.n, r.answer]));
  } catch (_) { return new Map(); /* таблицы ещё нет */ }
}

// Опубликованные уроки: код -> заголовки по языкам. Без таблицы (миграция не применена) все уроки «скоро».
async function published(env) {
  const map = new Map();
  try {
    const { results } = await env.DB.prepare("SELECT slug, lang FROM lessons WHERE published = 1").all();
    for (const r of results) map.set(r.slug, [...(map.get(r.slug) || []), r.lang]);
  } catch (_) { /* таблицы ещё нет */ }
  return map;
}

// Текст урока в базе: обычный HTML, а в конце по желанию блоки простым текстом:
//   [tasks]   ? вопрос / = верный ответ (можно несколько строк; «== ответ» — с учётом регистра) / ! подсказка
//   [lab]     JSON лаборатории для учебного терминала (см. labshell.js)
//   [quiz]    ? вопрос / + верный ответ / - неверный / = объяснение
//   [cards]   вопрос :: ответ
export function splitLesson(source) {
  const [html, ...rest] = String(source).split(/^[ \t]*\[(tasks|quiz|cards|lab)\][ \t]*\r?$/m);
  const questions = [], cards = [], tasks = [];
  let lab = null;
  for (let i = 0; i < rest.length; i += 2) {
    if (rest[i] === "lab") {
      try { lab = JSON.parse(rest[i + 1]); } catch (_) { /* испорченный JSON: урок без лаборатории */ }
      continue;
    }
    for (const line of rest[i + 1].split("\n").map((l) => l.trim()).filter(Boolean)) {
      if (rest[i] === "cards") {
        const at = line.indexOf("::");
        if (at > 0) cards.push([line.slice(0, at).trim(), line.slice(at + 2).trim()]);
        continue;
      }
      const mark = line[0], text = line.slice(1).trim(), q = questions[questions.length - 1];
      if (rest[i] === "tasks") {
        const t = tasks[tasks.length - 1];
        if (mark === "?") tasks.push({ text, answers: [], hint: "" });
        else if (t && mark === "=" && text) t.answers.push(text);
        else if (t && mark === "!") t.hint = text;
        continue;
      }
      if (mark === "?") questions.push({ text, options: [], why: "" });
      else if (q && (mark === "+" || mark === "-")) q.options.push({ text, ok: mark === "+" });
      else if (q && mark === "=") q.why = text;
    }
  }
  // вопрос без выбора или без верного ответа не показывается
  return { html, cards, lab, tasks: tasks.filter((t) => t.answers.length), questions: questions.filter((q) => q.options.length > 1 && q.options.some((o) => o.ok)) };
}

const normal = (v) => String(v).trim().toLowerCase().replace(/\s+/g, " ");
export const rightAnswer = (task, answer) => task.answers.some((x) => (x.startsWith("= ")
  ? x.slice(2).trim() === String(answer).trim().replace(/\s+/g, " ")
  : normal(x) === normal(answer)));

function extras(lang, id, { questions, cards, tasks, lab }, solved, account, admin) {
  const t = (k) => esc(UI[k][lang]);
  let out = "";
  if (lab) {
    const host = esc(lab.host || "lab"), user = esc(lab.user || "student");
    out += `\n      <section class="ac-lab" data-lesson="${esc(id)}" data-lab-lang="${lang}" data-user="${user}" data-host="${host}" data-os="${lab.os === "windows" ? "windows" : "linux"}" data-error="${t("fault")}" data-start="${t("start")}" data-reread="${t("reread")}"><h2>${t("lab")}</h2><p class="tool-note">${t("labHint")}</p><div class="term"><div class="term-bar"><span>${user}@${host}</span></div><div class="term-body"><div class="term-out" role="log" aria-live="polite"></div><form class="term-line" autocomplete="off"><span class="ps1" aria-hidden="true">$</span><input class="term-in" type="text" maxlength="300" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${t("lab")}"></form></div></div></section>`;
  }
  if (tasks.length) {
    const list = tasks.map((x, i) => {
      const done = solved.has(i);
      return `<form class="ac-task${done ? " ok" : ""}" data-n="${i}"><label for="ac-a${i}"><b>${i + 1}.</b> ${esc(x.text)}</label><div class="row"><input id="ac-a${i}" type="text" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${t("answer")}"${done ? ` value="${esc(solved.get(i))}" readonly` : ""}><button type="submit" class="btn primary small"${done ? " disabled" : ""}>${t("check")}</button>${x.hint ? ` <button type="button" class="btn small ac-hintbtn">${t("hint")}</button>` : ""}</div>${x.hint ? `<p class="ac-hint" hidden>${esc(x.hint)}</p>` : ""}<p class="ac-state" role="status">${done ? t("right") : ""}</p></form>`;
    }).join("");
    out += `\n      <section class="ac-tasks"${account ? ' data-account="1"' : ""}${account && admin ? ' data-claim="1"' : ""} data-lesson="${esc(id)}" data-task-lang="${lang}"data-start="${t("start")}" data-reread="${t("reread")}" data-right="${t("right")}" data-wrong="${t("nope")}" data-error="${t("fault")}"><h2>${t("tasks")}</h2>${list}</section>`;
  }
  if (questions.length) {
    const list = questions.map((q, i) => `<div class="ac-q"><p><b>${i + 1}.</b> ${esc(q.text)}</p><div class="ac-opts">${q.options.map((o) => `<button type="button" class="ac-opt" data-ok="${o.ok ? 1 : 0}">${esc(o.text)}</button>`).join("")}</div><p class="ac-why" hidden>${esc(q.why)}</p></div>`).join("");
    out += `\n      <section class="ac-quiz" data-lesson="${esc(id)}" data-result="${t("result")}" data-last="${t("last")}" data-days="${t("days")}" data-start="${t("start")}" data-reread="${t("reread")}"><h2>${t("quiz")}</h2><p class="tool-note">${t("quizHint")}</p>${list}<p class="ac-score" role="status"></p><p class="row"><button type="button" class="btn primary small ac-wrong" hidden>${t("wrong")}</button> <button type="button" class="btn small ac-again" hidden>${t("again")}</button></p></section>`;
  }
  if (cards.length) {
    out += `\n      <section class="ac-cards"><h2>${t("cards")}</h2><p class="tool-note">${t("cardsHint")}</p><div>${cards.map(([q, a]) => `<button type="button" class="ac-card" aria-pressed="false"><span>${esc(q)}</span><b>${esc(a)}</b></button>`).join("")}</div></section>`;
  }
  return out;
}

// Строки-пояснения в блоках кода (начинаются с #) показываются серым, чтобы команды выделялись.
const dimNotes = (html) => html.replace(/<pre>[\s\S]*?<\/pre>/g, (pre) => pre.replace(/(^|<pre>)(#[^\r\n<]*)/gm, '$1<span class="ac-note">$2</span>'));

const pick = (lang, have) => [lang, "ru", "uz", "en"].find((l) => have.includes(l));

function respond(request, env, { title, body, status = 200, canonical, scripts = [], noindex = true }) {
  const res = htmlResponse(layout(request, env, { title, desc: UI.lead[langOf(request)], body, canonical, noindex, scripts, active: "academy" }), status, request);
  res.headers.set("Cache-Control", "private, no-store"); // страница зависит от входа и языка
  return res;
}

// Прогресс аккаунта: код урока -> сколько заданий решено и сколько их всего. Считается только по начатым урокам.
async function progress(env, uid) {
  const map = new Map();
  if (!uid) return map;
  try {
    const { results: solved } = await env.DB.prepare("SELECT lesson, n FROM academy_solved WHERE user_id = ?1").bind(uid).all();
    if (!solved.length) return map;
    const { results: rows } = await env.DB.prepare("SELECT slug, body FROM lessons WHERE published = 1 AND slug IN (SELECT lesson FROM academy_solved WHERE user_id = ?1)").bind(uid).all();
    for (const r of rows) {
      if (map.has(r.slug)) continue; // число заданий у всех языков одно
      const total = splitLesson(r.body).tasks.length;
      const done = solved.filter((x) => x.lesson === r.slug && x.n < total).length;
      if (done) map.set(r.slug, { done, total });
    }
  } catch (_) { /* таблицы ещё нет: карта без отметок */ }
  return map;
}

const head = (h1, lead) => `    <section class="page-head" data-noi18n><div class="wrap"><h1>${esc(h1)}</h1><p>${esc(lead)}</p></div></section>`;
const section = (inner) => `\n    <section class="section" data-noi18n><div class="wrap">\n${inner}\n    </div></section>`;

export async function mapPage(env, request) {
  const lang = langOf(request);
  const a = await access(env, request);
  const title = UI.title[lang];
  const done = await published(env);
  const mine = await progress(env, a.uid);
  const passed = (x) => { const p = mine.get(x.id); return !!p && p.done === p.total; };
  // по ячейке на задание; у нетронутых уроков отметки нет
  const cells = (x) => {
    const p = mine.get(x.id);
    if (!p) return "";
    const percent = Math.round((p.done / p.total) * 100);
    const marks = Array.from({ length: p.total }, (_, i) => (i < p.done ? '<i class="on"></i>' : "<i></i>")).join("");
    return `<span class="ac-prog${passed(x) ? " ac-done" : ""}" role="img" aria-label="${percent}%">${marks}<b>${percent}%</b></span>`;
  };
  // Пока раздел закрыт, гость и поисковик видят все темы, но без ссылок на уроки и без заданий.
  const lesson = (x) => {
    const ready = done.has(x.id);
    const name = esc(x.title[lang]);
    const task = a.visible && x.task ? `<small><b>${esc(UI.task[lang])}:</b> ${esc(x.task[lang])}</small>` : "";
    const code = a.admin ? ` <code>${esc(x.id)}</code>` : "";
    const locked = isPaid(x.id) && !a.paid;
    const label = `${ready && a.visible && !locked ? `<a href="/academy/${esc(x.id)}">${name}</a>` : `<span>${name}</span>`}${locked && ready ? ` <em class="tag">${esc(UI.paid[lang])}</em>` : ""}`;
    const title = `${label}${ready ? "" : ` <em class="tag">${esc(UI.soon[lang])}</em>`}${code}`;
    const marks = cells(x);
    return `<li class="${ready ? "ready" : "soon"}">${marks ? `<div class="ac-row"><span>${title}</span>${marks}</div>` : title}${task}</li>`;
  };
  const count = (t) => t.levels.reduce((n, l) => n + l.lessons.length, 0);
  // по-русски число после слова: не нужно склонять «93 урока», «26 уроков»
  const lessons = (n) => (lang === "ru" ? `уроков: ${n}` : `${n} ${esc(UI.count[lang])}`);
  const cards = TRACKS.map((t) => `<a class="h-card" href="#${t.id}"><span class="h-card-t">${t.name}</span><span class="h-card-d">${esc(t.about[lang])}</span><span class="ac-num">${lessons(count(t))}</span></a>`).join("");
  const tracks = TRACKS.map((t) => {
    const levels = t.levels.map((l, i) => {
      const open = l.lessons.some((x) => done.has(x.id)) ? " open" : "";
      return `      <details class="ac-level"${open}><summary>${i + 1}. ${esc(l.title[lang])} <span>${l.lessons.some(passed) ? `✓ ${l.lessons.filter(passed).length}/` : ""}${l.lessons.length}</span></summary><ol>${l.lessons.map(lesson).join("")}</ol></details>`;
    }).join("\n");
    return `      <div class="ac-track" id="${t.id}"><h2>${t.name}</h2><p>${esc(t.about[lang])} · ${lessons(count(t))}</p>\n${levels}\n      </div>`;
  }).join("\n");
  const credits = SOURCES.map(([n, url, who]) => `<a href="${url}" rel="noopener noreferrer">${esc(n)}</a> (${esc(who)})`).join(", ");
  const closed = a.visible ? "" : `\n      <p class="tool-note">${esc(UI.closed[lang])}</p>\n      <p><a class="btn outline" href="/login">${esc(UI.login[lang])}</a></p>`;
  const body = head(title, UI.lead[lang])
    + section(`      <p class="ac-total">${LESSONS.length} ${esc(UI.count[lang])} · ${TRACKS.length} ${esc(UI.dirs[lang])}</p>\n      <div class="ac-dirs" id="kurslar">${cards}</div>\n      <p class="tool-note">${esc(UI.pick[lang])}</p>${closed}`)
    + section(`      <div class="ac-grid">\n${tracks}\n      </div>\n      <p class="tool-note">${esc(UI.sources[lang])} ${credits}.</p>`);
  return respond(request, env, { title, body, canonical: "/academy", noindex: false });
}

export async function lessonPage(env, request, id) {
  const lang = langOf(request);
  const a = await access(env, request);
  const meta = LESSONS.find((x) => x.id === id);
  const back = `      <p><a href="/academy">${esc(UI.back[lang])}</a></p>`;
  const stop = (status, message, extra = "") => respond(request, env, {
    title: UI.title[lang], status, canonical: "/academy",
    body: head(meta && a.visible ? meta.title[lang] : UI.title[lang], message) + section(extra + back),
  });
  if (!a.visible) return stop(403, UI.closed[lang]);
  if (!meta) return stop(404, UI.missing[lang]);
  if (isPaid(id) && !a.paid) return stop(403, UI.paidText[lang]);
  if (!a.reader) {
    return stop(401, UI.need[lang], `      <p class="row"><a class="btn primary" href="/signup">${esc(UI.signup[lang])}</a> <a class="btn outline" href="/login">${esc(UI.login[lang])}</a></p>\n`);
  }
  const have = (await published(env)).get(id) || [];
  const use = pick(lang, have);
  if (!use) return stop(404, UI.missing[lang]);
  const row = await env.DB.prepare("SELECT title, body FROM lessons WHERE slug = ?1 AND lang = ?2 AND published = 1").bind(id, use).first();
  if (!row) return stop(404, UI.missing[lang]);
  const lesson = splitLesson(row.body);
  const solved = await solvedBy(env, a.uid, id);
  const body = head(row.title, meta.title[lang]) + section(`${back}\n      <article class="prose" lang="${use}">${dimNotes(sanitize(lesson.html))}</article>${extras(use, id, lesson, solved, !!a.uid, a.admin)}\n${back}`);
  return respond(request, env, { title: `${row.title} — ${UI.title[lang]}`, body, canonical: `/academy/${id}`, scripts: ["academy-quiz.js", "academy-tasks.js", "academy-lab.js"] });
}
