// Академия: доступ и страницы. Пока переменная ACADEMY_OPEN не равна "1", всё видит только админ с пройденным 2FA
// (и разработчик на своём компьютере). После открытия карта видна всем, а урок только вошедшему пользователю.
import { getSession } from "./core.js";
import { esc, htmlResponse, layout, sanitize } from "./render.js";
import { LESSONS, TRACKS } from "./academy-map.js";
import { paidLesson, paidUntil, payOn, PLANS, allFree } from "./pay.js";
import { amountText, cardMethods, CURRENCIES, currencyOf, lastRequest, priceText, rates } from "./card.js";

const LOCAL = ["localhost", "127.0.0.1", "academy.localhost"];

// значки курсов на карте (контур 24×24)
const ICONS = {
  base: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>',
  blue: '<path d="M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6zM9 12l2 2 4-4"/>',
  red: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  dfir: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5M8.5 11h5M11 8.5v5"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  frontend: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/>',
  backend: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  devops: '<path d="M12 12c-2-3-3.5-4-5.5-4a4 4 0 0 0 0 8c2 0 3.5-1 5.5-4s3.5-4 5.5-4a4 4 0 0 1 0 8c-2 0-3.5-1-5.5-4z"/>',
};
const icon = (id) => `<span class="ac-ico"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[id] || ICONS.base}</svg></span>`;

const UI = {
  title: { ru: "CyberZen Академия", uz: "CyberZen Akademiyasi", en: "CyberZen Academy" },
  lead: { ru: "Blue team, Red team, DFIR и Web security: уроки для самостоятельной учёбы.", uz: "Blue team, Red team, DFIR va Web security: mustaqil örganiş uçun darslar.", en: "Blue team, Red team, DFIR and Web security: self-paced lessons." },
  pick: { ru: "Нажми на курс, чтобы увидеть темы.", uz: "Mavzularni köriş uçun kursni bosing.", en: "Pick a course to see its topics." },
  dirs: { ru: "направления", uz: "yönaliş", en: "directions" },
  soon: { ru: "скоро", uz: "tez kunda", en: "soon" },
  exam: { ru: "Экзамен и сертификат", uz: "Imtihon va sertifikat", en: "Exam and certificate" },
  paidText: { ru: "Оформи подписку, чтобы открыть этот раздел.", uz: "Bu bölimni oçiş uçun obuna oling.", en: "Get a subscription to open this section." },
  subscribe: { ru: "Оформить подписку", uz: "Obuna oliş", en: "Subscribe" },
  sub: { ru: "Подписка", uz: "Obuna", en: "Subscription" },
  subLead: { ru: "Открывает Red team и Blue team. Фундамент Blue team бесплатный.", uz: "Red team va Blue team ni oçadi. Blue team fundamenti bepul.", en: "Opens Red team and Blue team. Blue team foundation is free." },
  m1: { ru: "1 месяц", uz: "1 oy", en: "1 month" },
  m3: { ru: "3 месяца", uz: "3 oy", en: "3 months" },
  m6: { ru: "6 месяцев", uz: "6 oy", en: "6 months" },
  y1: { ru: "12 месяцев", uz: "12 oy", en: "12 months" },
  pay: { ru: "Оплатить Stars", uz: "Stars bilan tölaş", en: "Pay with Stars" },
  cardTitle: { ru: "Перевод на карту", uz: "Kartaga ötkaziş", en: "Card transfer" },
  cardPlan: { ru: "Тариф", uz: "Tarif", en: "Plan" },
  cardKind: { ru: "Карта получателя", uz: "Qabul qiluvçi karta", en: "Recipient card" },
  cardSend: { ru: "Переведи через Payme, Click или банк:", uz: "Payme, Click yoki bank orqali ötkazing:", en: "Send by Payme, Click or your bank:" },
  cardRate: { ru: "Курс Центробанка:", uz: "Markaziy bank kursi:", en: "Central Bank rate:" },
  cardDone: { ru: "Я перевёл", uz: "Ötkazdim", en: "I have sent it" },
  cardReceipt: { ru: "Квитанция: фото или скриншот чека", uz: "Kvitansiya: çek surati yoki skrinşoti", en: "Receipt: a photo or screenshot" },
  cardSubmit: { ru: "Отправить квитанцию", uz: "Kvitansiyani yuboriş", en: "Send the receipt" },
  cardWait: { ru: "Заявка на проверке. Доступ откроется после проверки перевода; обнови страницу позже.", uz: "Ariza tekşirilmoqda. Ötkazma tekşirilgaç kiriş oçiladi; sahifani keyinroq yangilang.", en: "Your request is being checked. Access opens after the transfer is verified; reload later." },
  cardNo: { ru: "Прошлая заявка отклонена: перевод не найден. Проверь данные или напиши на странице контактов.", uz: "Oldingi ariza rad etildi: ötkazma topilmadi. Malumotlarni tekşiring yoki kontaktlar sahifasida yozing.", en: "The previous request was declined: the transfer was not found. Check the details or write via the contacts page." },
  cardFail: { ru: "Не получилось отправить заявку. Проверь поля и попробуй позже.", uz: "Ariza yuborilmadi. Maydonlarni tekşirib, keyinroq urining.", en: "Could not send the request. Check the fields and try later." },
  byCard: { ru: "картой", uz: "karta bilan", en: "by card" },
  or: { ru: "или", uz: "yoki", en: "or" },
  curAsk: { ru: "В какой валюте показать цены?", uz: "Narxlarni qaysi valyutada körsataylik?", en: "Show prices in which currency?" },
  payCard: { ru: "Оплатить картой", uz: "Karta bilan tölaş", en: "Pay by card" },
  payFail: { ru: "Не получилось создать счёт. Попробуй позже.", uz: "Hisob yaratib bölmadi. Keyinroq urining.", en: "Could not create the invoice. Try again later." },
  how: { ru: "Оплата открывается в Telegram. Stars покупаются внутри Telegram. Доступ привязывается к этому аккаунту сайта; после оплаты обнови страницу.", uz: "Tölov Telegram da oçiladi. Stars Telegram içida sotib olinadi. Kiriş şu sayt akkauntiga boğlanadi; tölovdan keyin sahifani yangilang.", en: "Payment opens in Telegram. Stars are bought inside Telegram. Access is tied to this site account; reload the page after paying." },
  noRefund: { ru: "Оплата не возвращается.", uz: "Tölov qaytarilmaydi.", en: "Payments are not refunded." },
  rules: { ru: "Правила", uz: "Qoidalar", en: "Rules" },
  until: { ru: "Подписка действует до", uz: "Obuna amal qiladi:", en: "Subscription is active until" },
  closed: { ru: "Академия ещё готовится.", uz: "Akademiya hali tayyorlanmoqda.", en: "The academy is being prepared." },
  need: { ru: "Уроки открываются после регистрации.", uz: "Darslar röyxatdan ötgandan keyin oçiladi.", en: "Lessons open after you sign up." },
  signup: { ru: "Регистрация", uz: "Röyxatdan ötiş", en: "Sign up" },
  login: { ru: "Войти", uz: "Kiriş", en: "Log in" },
  back: { ru: "← К карте курса", uz: "← Kurs xaritasiga", en: "← Back to the course map" },
  task: { ru: "Задание", uz: "Topşiriq", en: "Task" },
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
  webStart: { ru: "Запустить лабораторию", uz: "Laboratoriyani işga tuşiriş", en: "Start the lab" },
  webHint: { ru: "Откроется твой личный учебный сайт на случайном адресе. Он живёт 1 час, и флаг действует только это время. Ссылка работает только в том браузере, где ты открыл её первым. Найди флаг CZ{...} и впиши его в задании.", uz: "Tasodifiy manzilda şaxsiy öquv saytingiz oçiladi. U 1 soat işlaydi, flag ham faqat şu vaqt içida amal qiladi. Havola faqat uni birinçi oçgan brauzerda işlaydi. CZ{...} flagni topib, topşiriqqa yozing.", en: "Your own practice site opens at a random address. It lives for 1 hour, and its flag works only during that time. The link works only in the browser that opened it first. Find the CZ{...} flag and put it in the task." },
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
  const uid = signed ? s.user.id : null;
  // paid: платные уроки открыты по действующей подписке, владельцу и на своём компьютере
  // allFree: временно всё бесплатно, поэтому вошедший считается оплатившим
  const paid = admin || local || (allFree(env) && !!uid) || (await paidUntil(env, uid)) > Date.now() / 1000;
  return { admin, visible: env.ACADEMY_OPEN === "1" || admin || local, reader: signed || local, uid, paid, locked: (slug) => !paid && !allFree(env) && paidLesson(env, slug) };
}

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
// «@lab:…» — личный флаг веб-лаборатории, он проверяется по базе, а не по тексту урока
export const rightAnswer = (task, answer) => task.answers.some((x) => !x.startsWith("@lab:") && (x.startsWith("= ")
  ? x.slice(2).trim() === String(answer).trim().replace(/\s+/g, " ")
  : normal(x) === normal(answer)));

function extras(lang, id, { questions, cards, tasks, lab }, solved, account, admin) {
  const t = (k) => esc(UI[k][lang]);
  let out = "";
  if (lab?.web) {
    out += `\n      <section class="ac-weblab" data-lesson="${esc(id)}" data-lab-lang="${lang}" data-error="${t("fault")}"><h2>${t("lab")}</h2><p class="tool-note">${t("webHint")}</p><button type="button" class="btn primary">${t("webStart")}</button><p class="ac-weblab-out" role="status"></p></section>`;
  }
  if (lab && (!lab.web || lab.files)) {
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

export function respond(request, env, { title, body, status = 200, canonical, scripts = [], noindex = true, active = "academy" }) {
  const res = htmlResponse(layout(request, env, { title, desc: UI.lead[langOf(request)], body, canonical, noindex, scripts, active }), status, request);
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

export const head = (h1, lead) => `    <section class="page-head" data-noi18n><div class="wrap"><h1>${esc(h1)}</h1><p>${esc(lead)}</p></div></section>`;
export const section = (inner) => `\n    <section class="section" data-noi18n><div class="wrap">\n${inner}\n    </div></section>`;

export async function mapPage(env, request) {
  const lang = langOf(request);
  const a = await access(env, request);
  const title = UI.title[lang];
  const done = await published(env);
  const mine = await progress(env, a.uid);
  // ссылка на экзамен появляется только там, где сценарий уже загружен в базу
  const exams = new Set();
  if (a.visible) {
    try {
      const { results } = await env.DB.prepare("SELECT track FROM exams").all();
      for (const r of results) exams.add(r.track);
    } catch (_) { /* таблицы ещё нет */ }
  }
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
    const label = ready && a.visible ? `<a href="/academy/${esc(x.id)}">${name}</a>` : `<span>${name}</span>`;
    const title = `${label}${ready ? "" : ` <em class="tag">${esc(UI.soon[lang])}</em>`}${code}`;
    const marks = cells(x);
    return `<li class="${ready ? "ready" : "soon"}">${marks ? `<div class="ac-row"><span>${title}</span>${marks}</div>` : title}${task}</li>`;
  };
  const count = (t) => t.levels.reduce((n, l) => n + l.lessons.length, 0);
  // по-русски число после слова: не нужно склонять «93 урока», «26 уроков»
  const lessons = (n) => (lang === "ru" ? `уроков: ${n}` : `${n} ${esc(UI.count[lang])}`);
  const trackName = (t) => esc(t.name[lang] || t.name);
  const cards = TRACKS.map((t) => `<a class="h-card" href="#${t.id}">${icon(t.id)}<span class="h-card-t">${trackName(t)}</span><span class="h-card-d">${esc(t.about[lang])}</span><span class="ac-num">${lessons(count(t))}</span></a>`).join("");
  const tracks = TRACKS.map((t) => {
    const top = `      <div class="ac-track" id="${t.id}"><a class="ac-back" href="#kurslar">${esc(UI.back[lang])}</a><h2>${trackName(t)}</h2><p>${esc(t.about[lang])} · ${lessons(count(t))}</p>`;
    // закрытые уроки не показываются: вместо них одно приглашение оформить подписку
    const shut = t.levels.filter((l) => l.lessons.some((x) => a.locked(x.id)));
    const lock = shut.length ? `\n      <div class="ac-lock"><p><b>${esc(UI.paidText[lang])}</b></p><a class="btn primary" href="/obuna">${esc(UI.subscribe[lang])}</a></div>` : "";
    const levels = t.levels.map((l) => ({ ...l, lessons: l.lessons.filter((x) => !a.locked(x.id)) })).filter((l) => l.lessons.length).map((l, i) => {
      const open = l.lessons.some((x) => done.has(x.id)) ? " open" : "";
      return `      <details class="ac-level"${open}><summary>${i + 1}. ${esc(l.title[lang])} <span>${l.lessons.some(passed) ? `✓ ${l.lessons.filter(passed).length}/` : ""}${l.lessons.length}</span></summary><ol>${l.lessons.map(lesson).join("")}</ol></details>`;
    }).join("\n");
    const exam = exams.has(t.id) ? `\n      <p><a class="btn outline" href="/academy/exam/${t.id}">${esc(UI.exam[lang])}</a></p>` : "";
    return `${top}\n${levels}${lock}${exam}\n      </div>`;
  }).join("\n");
  const closed = a.visible ? "" : `\n      <p class="tool-note">${esc(UI.closed[lang])}</p>\n      <p><a class="btn outline" href="/login">${esc(UI.login[lang])}</a></p>`;
  // выбран курс (есть якорь): обзор прячется стилями, остаются только его темы
  const body = `    <div class="ac-home">\n` + head(title, UI.lead[lang])
    + section(`      <p class="ac-total">${LESSONS.length} ${esc(UI.count[lang])} · ${TRACKS.length} ${esc(UI.dirs[lang])}</p>\n      <div class="ac-dirs" id="kurslar">${cards}</div>\n      <p class="tool-note">${esc(UI.pick[lang])}</p>${closed}`)
    + `\n    </div>\n    <div class="ac-view">` + section(`      <div class="ac-grid">\n${tracks}\n      </div>`) + `\n    </div>`;
  const canonical = new URL(request.url).hostname.startsWith("academy.") ? "/" : "/academy";
  return respond(request, env, { title, body, canonical, noindex: false });
}

// Перевод на карту: номера видит только вошедший пользователь.
async function cardForm(env, uid, lang, cur) {
  const methods = cardMethods(env);
  if (!methods.length) return "";
  const t = (k) => esc(UI[k][lang]);
  const title = `      <h2 id="card">${t("cardTitle")}</h2>\n`;
  if (!uid) return `${title}      <p><a class="btn outline" href="/login">${t("login")}</a></p>\n`;
  const last = (await lastRequest(env, uid))?.status;
  if (last === "new") return `${title}      <p class="ac-total">${t("cardWait")}</p>\n`;
  const r = await rates();
  const options = Object.keys(PLANS).map((id) => `<option value="${id}" data-humo="${amountText("humo", id, cur, r)}" data-visa="${amountText("visa", id, cur, r)}">${t(id)}</option>`).join("");
  const cards = methods.map((c) => `<p class="ac-num-card" data-card="${c.id}"><b>${esc(c.number)}</b>${env.CARD_NAME ? ` ${esc(env.CARD_NAME)}` : ""}</p>`).join("");
  return `${title}${last === "no" ? `      <p class="tool-note">${t("cardNo")}</p>\n` : ""}      <form class="ac-card-pay">
        <label>${t("cardPlan")}<select name="plan">${options}</select></label>
        <label>${t("cardKind")}<select name="method">${methods.map((c) => `<option value="${c.id}">${c.id === "humo" ? "Humo" : "Visa"}</option>`).join("")}</select></label>
        <p>${t("cardSend")} <b class="ac-sum"></b></p>${cards}
        <p class="tool-note">${t("cardRate")} 1 $ = ${r.usd} UZS, 1 ₽ = ${r.rub} UZS (${esc(r.date)})</p>
        <button type="button" class="btn primary ac-paid">${t("cardDone")}</button>
        <div class="ac-receipt" hidden>
          <label>${t("cardReceipt")}<input name="receipt" type="file" accept="image/*" required></label>
          <button type="submit" class="btn primary">${t("cardSubmit")}</button>
        </div>
        <p class="ac-card-status tool-note" role="status" data-sent="${t("cardWait")}" data-error="${t("cardFail")}"></p>
      </form>\n`;
}

// Пока всё бесплатно, вместо тарифов и форм оплаты показывается одна строка.
const FREE_PAGE = { ru: "Сейчас всё бесплатно: уроки и экзамен открыты без подписки.", uz: "Hozir hammasi bepul: darslar va imtihon obunasiz oçiq.", en: "Everything is free right now: lessons and the exam are open without a subscription." };

export async function subPage(env, request) {
  if (allFree(env)) {
    const lang = langOf(request);
    const body = head(UI.sub[lang], FREE_PAGE[lang]) + section(`      <p><a class="btn primary" href="/academy">${esc(UI.back[lang])}</a></p>`);
    return respond(request, env, { title: `${UI.sub[lang]} — ${UI.title[lang]}`, body, canonical: "/obuna", active: "sub" });
  }
  const lang = langOf(request);
  const a = await access(env, request);
  const t = (k) => esc(UI[k][lang]);
  const until = await paidUntil(env, a.uid);
  const on = payOn(env);
  // если переводы на карту включены, под ценой в Stars показывается и цена картой в валюте языка
  const fx = cardMethods(env).length ? await rates() : null;
  const cur = currencyOf(request, lang);
  const switcher = fx ? `      <div class="ac-cur" role="group" aria-label="${t("curAsk")}"><span>${t("curAsk")}</span>${Object.entries(CURRENCIES).map(([id, label]) => `<button type="button" data-cur="${id}" aria-pressed="${id === cur}">${label}</button>`).join("")}</div>\n` : "";
  const plans = Object.entries(PLANS).map(([id, p]) => `<div class="ac-plan"><h2>${t(id)}</h2>${
    // карта включена: крупно цена картой, под ней Stars; без карты крупно Stars
    fx ? `<p class="ac-price"><span class="ac-by">${t("byCard")}</span>${priceText(id, cur, fx)}</p><p class="ac-fiat">${t("or")} ${p.stars} Stars</p>`
      : `<p class="ac-price">${p.stars} <span>Stars</span></p>`}${
    !on ? `<button type="button" class="btn outline" disabled>${t("soon")}</button>`
      // с картой главная кнопка ведёт к форме перевода и выбирает в ней этот тариф, Stars вторая
      : a.uid ? `${fx ? `<a class="btn primary" href="#card" data-card-plan="${id}">${t("payCard")}</a> ` : ""}<button type="button" class="btn ${fx ? "outline" : "primary"}" data-plan="${id}">${t("pay")}</button>`
        : `<a class="btn outline" href="/login">${t("login")}</a>`}</div>`).join("");
  const date = until > Date.now() / 1000 ? `      <p class="ac-total">${t("until")} ${new Date((until + 5 * 3600) * 1000).toISOString().slice(0, 10)}</p>\n` : "";
  const body = head(UI.sub[lang], UI.subLead[lang]) + section(`${date}${switcher}      <div class="ac-plans">${plans}<p class="ac-pay-note tool-note" role="status" data-error="${t("payFail")}"></p></div>
      <p class="tool-note">${t("how")}</p>
      <p class="tool-note">${t("noRefund")} <a href="/terms#subscription">${t("rules")}</a></p>
${await cardForm(env, a.uid, lang, cur)}      <p><a href="/academy">${t("back")}</a></p>`);
  return respond(request, env, { title: `${UI.sub[lang]} — ${UI.title[lang]}`, body, canonical: "/obuna", scripts: ["academy-pay.js"], active: "sub" });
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
  if (a.locked(id)) return stop(403, UI.paidText[lang], `      <p class="row"><a class="btn primary" href="/obuna">${esc(UI.subscribe[lang])}</a></p>\n`);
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
  return respond(request, env, { title: `${row.title} — ${UI.title[lang]}`, body, canonical: `/academy/${id}`, scripts: ["academy-quiz.js", "academy-tasks.js", "academy-lab.js", "academy-weblab.js"] });
}
