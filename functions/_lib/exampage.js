// Страницы /academy/exam/<направление> и /cert/<номер>.
import { access, head, langOf, respond, section } from "./academy.js";
import { esc, sanitize } from "./render.js";
import { qrcode } from "./qr.js";
import { certSvg } from "./certview.js";
import { EXAM_TRACKS, HOURS, PASS, REPORT_MAX, REPORT_MIN, TRIES, WAIT_DAYS, YEARS, answers, courseProgress, examData, examState, fill, now, values } from "./exam.js";

const L = (ru, uz, en) => ({ ru, uz, en });
const NAMES = { blue: "Blue team", red: "Red team" };
const UI = {
  title: L("Экзамен", "Imtihon", "Exam"),
  soon: L("Экзамен ещё готовится.", "Imtihon hali tayyorlanmoqda.", "The exam is being prepared."),
  login: L("Войди в аккаунт, чтобы сдавать экзамен.", "Imtihon topşiriş uçun akkauntga kiring.", "Log in to take the exam."),
  loginBtn: L("Войти", "Kiriş", "Log in"),
  paid: L("Экзамен входит в подписку.", "Imtihon obunaga kiradi.", "The exam is included in the subscription."),
  subscribe: L("Оформить подписку", "Obuna oliş", "Subscribe"),
  rules: L("Правила", "Qoidalar", "Rules"),
  r1: L(`Одна большая лаборатория с вопросами разного веса, всего 100 баллов. Проходной балл ${PASS} из 100.`, `Har xil ballik savollar bilan bitta katta laboratoriya, jami 100 ball. Ötiş bali 100 dan ${PASS}.`, `One large lab with questions of different weight, 100 points in total. The pass mark is ${PASS} of 100.`),
  r2: L(`На всё даётся ${HOURS} часов с нажатия «Начать». Таймер не останавливается.`, `«Boşlaş» bosilgandan keyin ${HOURS} soat beriladi. Taymer töxtamaydi.`, `You have ${HOURS} hours from pressing Start. The timer does not stop.`),
  r3: L(`На каждый вопрос не больше ${TRIES} неверных ответов.`, `Har bir savolga köpi bilan ${TRIES} ta notög'ri javob.`, `No more than ${TRIES} wrong answers per question.`),
  r4: L(`Две попытки подряд, потом перерыв ${WAIT_DAYS} дней. Ответы у каждой попытки свои.`, `Ketma-ket ikkita uriniş, keyin ${WAIT_DAYS} kun tanaffus. Har urinişda javoblar boşqaça.`, `Two attempts in a row, then a ${WAIT_DAYS}-day break. Every attempt has its own answers.`),
  r5: L(`Сертификат действует ${YEARS} года и подтверждает прохождение курса CyberZen.`, `Sertifikat ${YEARS} yil amal qiladi va CyberZen kursi ötilganini tasdiqlaydi.`, `The certificate is valid for ${YEARS} years and confirms completion of a CyberZen course.`),
  r6: L("Не уходи со страницы экзамена: не переключай вкладки и окна, не закрывай её и не блокируй экран. Первый уход — предупреждение, второй — попытка закрыта. В Red team это правило действует после веб-цели.", "Imtihon sahifasidan çiqmang: boşqa vkladka yoki oynaga ötmang, sahifani yopmang va ekranni qulflamang. Birinçi çiqişda ogohlantiriş, ikkinçisida uriniş yopiladi. Red teamda bu qoida veb-nişondan keyin işlaydi.", "Do not leave the exam page: no switching tabs or windows, no closing it, no locking the screen. The first time is a warning, the second ends the attempt. In Red team this applies after the web target."),
  stop: L("⚠ ВНИМАНИЕ", "⚠ DIQQAT", "⚠ WARNING"),
  banTitle: L("Во время экзамена запрещено:", "Imtihon paytida taqiqlanadi:", "During the exam you must not:"),
  ban1: L("переключаться на другие вкладки, окна и приложения", "boşqa vkladka, oyna yoki ilovalarga ötiş", "switch to other tabs, windows or apps"),
  ban2: L("закрывать страницу, уходить с неё и блокировать экран", "sahifani yopiş, undan çiqiş va ekranni qulflaş", "close or leave the page, or lock the screen"),
  ban3: L("пользоваться AI и чужой помощью", "AI va boşqalarning yordamidan foydalaniş", "use AI or anyone else's help"),
  penalty: L("Первый уход со страницы — предупреждение. Второй — попытка закрыта.", "Sahifadan birinçi çiqişda ogohlantiriş beriladi. Ikkinçisida uriniş yopiladi.", "The first time you leave the page you get a warning. The second time the attempt is closed."),
  redNote: L("В Red team уходы считаются после веб-цели.", "Red teamda çiqişlar veb-nişondan keyin hisoblanadi.", "In Red team leaving counts after the web target."),
  agree: L("Я прочитал правила и согласен", "Qoidalarni öqidim va roziman", "I have read the rules and agree"),
  cancel: L("Отмена", "Bekor qiliş", "Cancel"),
  ok: L("Понятно", "Tuşundim", "I understand"),
  warn: L("⚠ Ты уходил со страницы экзамена. В следующий раз попытка закроется.", "⚠ Siz imtihon sahifasidan çiqdingiz. Keyingi safar uriniş yopiladi.", "⚠ You left the exam page. Next time the attempt will be closed."),
  kicked: L("Попытка закрыта: ты дважды ушёл со страницы экзамена.", "Uriniş yopildi: imtihon sahifasidan ikki marta çiqdingiz.", "The attempt was closed: you left the exam page twice."),
  r7: L(`Напиши отчёт в те же часы (не меньше ${REPORT_MIN} знаков). Сертификат выдаётся после того, как отчёт примут.`, `Şu soatlar içida hisobot yozing (kamida ${REPORT_MIN} belgi). Sertifikat hisobot qabul qilingandan keyin beriladi.`, `Write a report within the same hours (at least ${REPORT_MIN} characters). The certificate is issued after the report is accepted.`),
  score: L("Баллы", "Ball", "Score"),
  report: L("Отчёт", "Hisobot", "Report"),
  reportHint: L("Что произошло или как ты прошёл: шаги по порядку, команды, что нашёл и как это исправить. Черновик сохраняется сам.", "Nima bölgani yoki qanday ötganingiz: qadamlar tartib bilan, buyruqlar, nima topdingiz va qanday tuzatiladi. Qoralama özi saqlanadi.", "What happened or how you got through: steps in order, commands, what you found and how to fix it. The draft saves itself."),
  finish: L("Завершить экзамен", "Imtihonni yakunlaş", "Finish the exam"),
  finishAsk: L("Завершить? Изменить ответы и отчёт после этого нельзя.", "Yakunlaysizmi? Keyin javob va hisobotni özgartirib bölmaydi.", "Finish now? Answers and the report cannot be changed afterwards."),
  short: L(`Проходной балл есть, но отчёт слишком короткий: нужно не меньше ${REPORT_MIN} знаков.`, `Ötiş bali bor, lekin hisobot juda qisqa: kamida ${REPORT_MIN} belgi kerak.`, `You have a passing score, but the report is too short: at least ${REPORT_MIN} characters.`),
  pending: L("Экзамен завершён, отчёт на проверке. Загляни сюда позже.", "Imtihon yakunlandi, hisobot tekşiruvda. Keyinroq qaytib köring.", "The exam is finished and the report is being reviewed. Check back later."),
  lastResult: L("Прошлая попытка", "Oldingi uriniş", "Previous attempt"),
  low: L(`не сдано: меньше ${PASS} баллов`, `topşirilmadi: ${PASS} balldan kam`, `not passed: below ${PASS} points`),
  noReport: L("не сдано: нет отчёта", "topşirilmadi: hisobot yöq", "not passed: no report"),
  rejected: L("не сдано: отчёт не принят", "topşirilmadi: hisobot qabul qilinmadi", "not passed: the report was rejected"),
  course: L("Пройдено заданий курса", "Kurs topşiriqlari bajarilgan", "Course tasks solved"),
  need: L("Экзамен открывается после всех заданий направления.", "Imtihon yönalişning barça topşiriqlaridan keyin oçiladi.", "The exam opens after all tasks of this track are solved."),
  wait: L("Следующая попытка с", "Keyingi uriniş sanasi:", "Next attempt from"),
  start: L("Начать экзамен", "Imtihonni boşlaş", "Start the exam"),
  confirm: L(`Начать? Отсчёт ${HOURS} часов пойдёт сразу и не остановится.`, `Boşlaysizmi? ${HOURS} soatlik hisob darrov boşlanadi va töxtamaydi.`, `Start now? The ${HOURS}-hour countdown begins immediately and cannot be paused.`),
  left: L("Осталось времени", "Qolgan vaqt", "Time left"),
  scenario: L("Сценарий", "Ssenariy", "Scenario"),
  lab: L("Лаборатория", "Laboratoriya", "Lab"),
  labHint: L("Набери help. Пароли и ответы в этой попытке только твои.", "help deb yozing. Bu urinişdagi parol va javoblar faqat sizniki.", "Type help. Passwords and answers in this attempt are yours only."),
  tasks: L("Вопросы", "Savollar", "Questions"),
  answer: L("Твой ответ", "Javobingiz", "Your answer"),
  list: L("Перечень через запятую", "Vergul bilan röyxat", "Comma-separated list"),
  check: L("Проверить", "Tekşiriş", "Check"),
  right: L("✓ Верно", "✓ Tög'ri", "✓ Correct"),
  wrong: L("Неверно. Осталось попыток:", "Notög'ri. Qolgan urinişlar:", "Wrong. Tries left:"),
  none: L("Попытки на этот вопрос закончились.", "Bu savol uçun urinişlar tugadi.", "No tries left for this question."),
  web: L("Открыть веб-цель", "Veb-nişonni oçiş", "Open the web target"),
  error: L("Не получилось. Обнови страницу и попробуй ещё.", "Bölmadi. Sahifani yangilab, yana urinib köring.", "Something went wrong. Reload and try again."),
  passed: L("Экзамен сдан. Впиши имя и фамилию латиницей или кириллицей: после выдачи изменить их нельзя.", "Imtihon topşirildi. Ism va familiyangizni yozing: berilgandan keyin özgartirib bölmaydi.", "You passed. Enter your first and last name: they cannot be changed after the certificate is issued."),
  first: L("Имя", "Ism", "First name"),
  lastName: L("Фамилия", "Familiya", "Last name"),
  issue: L("Получить сертификат", "Sertifikatni oliş", "Get the certificate"),
  issueConfirm: L("Выдать сертификат на это имя? Изменить потом нельзя.", "Sertifikat şu nomga berilsinmi? Keyin özgartirib bölmaydi.", "Issue the certificate to this name? It cannot be changed later."),
  badName: L("Имя и фамилия: только буквы, пробел, дефис и апостроф, от 2 до 40 знаков.", "Ism va familiya: faqat harf, boş joy, defis va apostrof, 2–40 belgi.", "Names: letters, spaces, hyphens and apostrophes only, 2 to 40 characters."),
  have: L("Твой сертификат", "Sertifikatingiz", "Your certificate"),
  back: L("← К карте курса", "← Kurs xaritasiga", "← Back to the course map"),
  cert: L("Сертификат", "Sertifikat", "Certificate"),
  certLead: L("Подтверждает, что", "Quyidagi şaxs", "This certifies that"),
  certText: L(["Успешно завершил программу CyberZen Academy", "и прошёл практический экзамен по направлению:"], ["CyberZen Academy dasturini muvaffaqiyatli yakunlab,", "quyidagi yönaliş böyiça amaliy imtihonni topşirdi:"], ["has successfully completed the CyberZen Academy programme", "and passed the practical exam in:"]),
  number: L("Номер сертификата", "Sertifikat raqami", "Certificate number"),
  issued: L("Выдан", "Berilgan sana", "Issued"),
  until: L("Действует до", "Amal qiladi", "Valid until"),
  valid: L("Действителен", "Haqiqiy", "Valid"),
  expired: L("Срок действия истёк", "Muddati tugagan", "Expired"),
  director: L("Директор CyberZen", "CyberZen direktori", "Director of CyberZen"),
  scan: L("Проверка подлинности", "Haqiqiyligini tekşiriş", "Verify"),
  print: L("Скачать PDF", "PDF yuklab oliş", "Download PDF"),
  notFound: L("Сертификата с таким номером нет.", "Bunday raqamli sertifikat yöq.", "There is no certificate with this number."),
};

// большое окно поверх страницы
const modal = (cls, title, inner, attrs = "") => `<dialog class="ex-modal ${cls}" aria-label="${title}"${attrs}><form method="dialog"><p class="ex-modal-title">${title}</p>${inner}</form></dialog>`;

const day = (sec) => new Date((sec + 5 * 3600) * 1000).toISOString().slice(0, 10);

export async function examPage(env, request, track) {
  const lang = langOf(request);
  const t = (k) => esc(UI[k][lang]);
  const a = await access(env, request);
  const known = EXAM_TRACKS.includes(track);
  const title = `${UI.title[lang]}: ${known ? NAMES[track] : "?"}`;
  const back = `      <p><a href="/academy">${t("back")}</a></p>`;
  const page = (inner, status = 200) => respond(request, env, { title, status, canonical: "/academy", body: head(title, "CyberZen") + section(`${inner}\n${back}`), scripts: ["academy-lab.js", "exam.js"] });
  if (!known) return page("", 404);
  const data = a.visible ? await examData(env, track) : null;
  if (!data) return page(`      <p>${t("soon")}</p>`);
  if (!a.uid) return page(`      <p>${t("login")}</p><p><a class="btn primary" href="/login">${t("loginBtn")}</a></p>`, 401);

  const state = await examState(env, a, track, new URL(request.url).origin);
  const rules = `      <h2>${t("rules")}</h2><ul class="ex-rules">${["r1", "r2", "r6", "r3", "r7", "r4", "r5"].map((k) => `<li>${t(k)}</li>`).join("")}</ul>`;
  const attrs = `class="ex" data-track="${track}" data-lang="${lang}" data-error="${t("error")}"`;
  const have = state.cert ? `      <p class="ac-total">${t("have")}: <a href="/cert/${esc(state.cert.id)}">${esc(state.cert.id)}</a></p>` : "";
  const nameForm = state.passed ? `      <form class="ex-name form" data-confirm="${t("issueConfirm")}" data-bad="${t("badName")}"><p><b>${t("passed")}</b></p><label>${t("first")}<input name="first" maxlength="40" required autocomplete="given-name"></label><label>${t("lastName")}<input name="last" maxlength="40" required autocomplete="family-name"></label><button type="submit" class="btn primary">${t("issue")}</button><p class="ac-state" role="status"></p></form>` : "";

  if (state.active) {
    const vals = await values(state.active.seed, data);
    const done = await answers(env, state.active.id);
    const text = (x) => fill(x?.[lang] || "", vals);
    const [user, host] = data.start.split("@");
    const list = data.tasks.map((x, i) => {
      const row = done.get(i), ok = !!row?.solved_at, out = !ok && (row?.tries || 0) >= TRIES;
      const unlock = ok && x.unlock ? `<p class="ex-unlock">${esc(text(x.unlock))}</p>` : "";
      const web = x.web && !ok ? `<p><button type="button" class="btn small ex-web">${t("web")}</button> <span class="ex-web-out"></span></p>` : "";
      return `<form class="ac-task ex-task${ok ? " ok" : ""}" data-n="${i}"><label for="ex-a${i}"><b>${i + 1}.</b> ${esc(text(x.text))}</label>${web}<div class="row"><input id="ex-a${i}" type="text" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${t(x.type ? "list" : "answer")}"${ok || out ? " disabled" : ""}><button type="submit" class="btn primary small"${ok || out ? " disabled" : ""}>${t("check")}</button></div>${unlock}<p class="ac-state" role="status">${ok ? t("right") : out ? t("none") : ""}</p></form>`;
    }).join("");
    const score = data.tasks.reduce((n, _, i) => n + (done.get(i)?.value || 0), 0);
    const report = `<form class="ex-report form"><h2>${t("report")}</h2><p class="tool-note">${t("reportHint")}</p><textarea name="report" rows="12" maxlength="${REPORT_MAX}" data-short="${t("short")}">${esc(state.active.report)}</textarea><p class="ac-total">${t("score")}: ${score} / 100</p><p><button type="submit" class="btn primary">${t("finish")}</button></p><p class="ac-state" role="status"></p></form>${modal("ex-finish", t("stop"), `<p>${t("finishAsk")}</p><p class="ex-modal-buttons"><button type="button" class="btn primary ex-done">${t("finish")}</button> <button type="submit" class="btn">${t("cancel")}</button></p>`)}`;
    return page(`      <div ${attrs} data-ends="${state.active.ends_at - now()}" data-attempt="${state.active.id}" data-right="${t("right")}" data-wrong="${t("wrong")}" data-none="${t("none")}">
      <p class="ex-timer" role="timer">${t("left")}: <b></b></p>
      <p class="ex-warn" role="alert"${state.active.leaves ? "" : " hidden"}>${t("warn")}</p>\n      ${modal("ex-left", t("stop"), `<p>${t("warn")}</p><p><button type="submit" class="btn primary">${t("ok")}</button></p>`)}
${have}${nameForm}
      <h2>${t("scenario")}</h2><article class="prose">${sanitize(fill(data.intro[lang], vals))}</article>
      <section class="ac-lab" data-exam="${track}" data-lab-lang="${lang}" data-session="${esc(data.start)}" data-user="${esc(user)}" data-host="${esc(host)}" data-os="linux" data-error="${t("error")}"><h2>${t("lab")}</h2><p class="tool-note">${t("labHint")}</p><div class="term"><div class="term-bar"><span>${esc(data.start)}</span></div><div class="term-body"><div class="term-out" role="log" aria-live="polite"></div><form class="term-line" autocomplete="off"><span class="ps1" aria-hidden="true">$</span><input class="term-in" type="text" maxlength="300" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${t("lab")}"></form></div></div></section>
      <section class="ac-tasks"><h2>${t("tasks")}</h2>${list}</section>
      ${report}
      </div>`);
  }

  if (state.cert) return page(`${have}\n${rules}`);
  if (state.passed) return page(`      <div ${attrs}>\n${nameForm}\n      </div>`);

  if (state.pending) return page(`      <p class="ac-total">${t("score")}: ${state.pending.score} / 100</p><p><b>${t("pending")}</b></p>`);

  let blocked = "", note = "";
  // итог прошлой попытки (о закрытой за уход сообщает отдельное окно)
  const last = state.last;
  if (last && !state.blocked && last.score !== null && !last.passed_at) {
    const why = last.review === "no" ? "rejected" : last.score < PASS ? "low" : "noReport";
    note = `<p class="ac-total">${t("lastResult")}: ${last.score} / 100 — ${t(why)}</p>`;
  }
  if (!a.paid) blocked = `<p><b>${t("paid")}</b></p><p><a class="btn primary" href="/obuna">${t("subscribe")}</a></p>`;
  else {
    const p = await courseProgress(env, a.uid, track);
    note += `<p class="ac-total">${t("course")}: ${p.done} / ${p.total}</p>`;
    if (state.waitUntil) blocked = `<p><b>${t("wait")} ${day(state.waitUntil)}</b></p>`;
    else if (!a.admin && (!p.total || p.done < p.total)) blocked = `<p><b>${t("need")}</b></p>`;
  }
  const rulesModal = modal("ex-ban", t("stop"), `<p><b>${t("banTitle")}</b></p><ul>${["ban1", "ban2", "ban3"].map((k) => `<li>${t(k)}</li>`).join("")}</ul><p class="ex-penalty">${t("penalty")}</p>${track === "red" ? `<p>${t("redNote")}</p>` : ""}<p>${t("confirm")}</p><label class="ex-agree"><input type="checkbox"> ${t("agree")}</label><p class="ex-modal-buttons"><button type="button" class="btn primary ex-go" disabled>${t("start")}</button> <button type="submit" class="btn">${t("cancel")}</button></p>`);
  const action = blocked || `<p><button type="button" class="btn primary ex-start">${t("start")}</button></p>${rulesModal}`;
  const kicked = state.blocked ? `<p class="ex-warn" role="alert">${t("kicked")}</p>${modal("ex-kicked", t("stop"), `<p>${t("kicked")}</p><p><button type="submit" class="btn primary">${t("ok")}</button></p>`)}` : "";
  return page(`      <div ${attrs}>\n      ${kicked}\n${rules}\n      ${note}\n      ${action}<p class="ac-state" role="status"></p>\n      </div>`);
}

// QR-код как встроенный SVG (политика безопасности не разрешает внешние картинки и стили).
export function qrSvg(text) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// Имя директора и картинка подписи лежат в settings (ключ cert_sign), не в репозитории.
async function signature(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'cert_sign'").first();
    const v = row ? JSON.parse(row.value) : {};
    return { name: String(v.name || ""), image: /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v.image || "") ? v.image : "" };
  } catch (_) { return { name: "", image: "" }; }
}

export async function certPage(env, request, id) {
  const url = new URL(request.url);
  const asked = url.searchParams.get("lang");
  const lang = ["ru", "uz", "en"].includes(asked) ? asked : langOf(request);
  const t = (k) => esc(UI[k][lang]);
  const code = String(id).toUpperCase();
  let row = null;
  if (/^[A-HJ-NP-Z]{2}\d{7}-[A-HJ-NP-Z]{2}$/.test(code)) {
    try {
      row = await env.DB.prepare("SELECT id, track, name, issued_at, expires_at, score FROM certificates WHERE id = ?1").bind(code).first();
    } catch (_) { /* таблицы ещё нет */ }
  }
  const page = (body, status) => respond(request, env, { title: `${UI.cert[lang]} ${row ? row.id : ""} — CyberZen`, status, canonical: row ? `/cert/${row.id}` : "/cert", body, scripts: ["exam.js"] });
  if (!row) return page(head(UI.cert[lang], UI.notFound[lang]) + section(""), 404);
  const origin = (env.SITE_ORIGIN || url.origin).replace(/\/$/, "");
  const link = `${origin}/cert/${row.id}`;
  const ok = row.expires_at > now();
  const date = (sec) => day(sec).split("-").reverse().join(".");
  const svg = certSvg({
    s: { ...Object.fromEntries(["cert", "certLead", "certText", "number", "issued", "until", "director", "scan"].map((k) => [k, UI[k][lang]])), status: UI[ok ? "valid" : "expired"][lang] },
    lang, name: row.name, track: NAMES[row.track], score: row.score === null ? "" : `${UI.score[lang]} ${row.score}/100`, id: row.id, issued: date(row.issued_at), until: date(row.expires_at), ok,
    sign: await signature(env), link: link.replace(/^https?:\/\//, ""), qr: qrSvg(link),
  });
  const langs = ["ru", "uz", "en"].map((l) => `<a href="?lang=${l}"${l === lang ? ' aria-current="true"' : ""}>${l.toUpperCase()}</a>`).join(" ");
  return page(section(`      <div class="cert-tools"><p>${langs}</p><button type="button" class="btn primary cert-print">${t("print")}</button></div>
${svg}`), 200);
}
