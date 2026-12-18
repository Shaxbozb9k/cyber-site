// Академия: доступ и страницы. Пока переменная ACADEMY_OPEN не равна "1", всё видит только админ с пройденным 2FA
// (и разработчик на своём компьютере). После открытия карта видна всем, а урок только вошедшему пользователю.
import { getSession } from "./core.js";
import { esc, htmlResponse, layout, sanitize } from "./render.js";
import { LESSONS, SOURCES, TRACKS } from "./academy-map.js";

const LOCAL = ["localhost", "127.0.0.1", "academy.localhost"];

const UI = {
  title: { ru: "CyberZen Академия", uz: "CyberZen Akademiyasi", en: "CyberZen Academy" },
  lead: { ru: "Blue team и Red team: от основ до расследований.", uz: "Blue team va Red team: asoslardan tergovgaça.", en: "Blue team and Red team: from basics to investigations." },
  soon: { ru: "скоро", uz: "tez kunda", en: "soon" },
  closed: { ru: "Академия ещё готовится.", uz: "Akademiya hali tayyorlanmoqda.", en: "The academy is being prepared." },
  need: { ru: "Уроки открываются после регистрации.", uz: "Darslar röyxatdan ötgandan keyin oçiladi.", en: "Lessons open after you sign up." },
  signup: { ru: "Регистрация", uz: "Röyxatdan ötiş", en: "Sign up" },
  login: { ru: "Войти", uz: "Kiriş", en: "Log in" },
  back: { ru: "← К карте курса", uz: "← Kurs xaritasiga", en: "← Back to the course map" },
  task: { ru: "Задание", uz: "Topşiriq", en: "Task" },
  sources: { ru: "Программа составлена по открытым материалам:", uz: "Dastur oçiq materiallar asosida tuzilgan:", en: "The curriculum is based on open materials by:" },
  missing: { ru: "Этот урок ещё не написан.", uz: "Bu dars hali yozilmagan.", en: "This lesson is not written yet." },
  count: { ru: "уроков", uz: "dars", en: "lessons" },
};

export const langOf = (request) => /(?:^|;\s*)cz_lang=(en|ru|uz)\b/.exec(request.headers.get("Cookie") || "")?.[1] || "en";

async function access(env, request) {
  const local = LOCAL.includes(new URL(request.url).hostname);
  const s = await getSession(env, request).catch(() => null);
  const admin = !!(s && s.user.admin && s.user.mfa === "ok");
  const signed = !!(s && (s.user.mfa === "ok" || s.user.mfa === "none"));
  return { admin, visible: env.ACADEMY_OPEN === "1" || admin || local, reader: signed || local };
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

const pick = (lang, have) => [lang, "ru", "uz", "en"].find((l) => have.includes(l));

function respond(request, env, { title, body, status = 200, canonical }) {
  const res = htmlResponse(layout(request, env, { title, desc: UI.lead[langOf(request)], body, canonical, noindex: true }), status, request);
  res.headers.set("Cache-Control", "private, no-store"); // страница зависит от входа и языка
  return res;
}

const head = (h1, lead) => `    <section class="page-head" data-noi18n><div class="wrap"><h1>${esc(h1)}</h1><p>${esc(lead)}</p></div></section>`;
const section = (inner) => `\n    <section class="section" data-noi18n><div class="wrap">\n${inner}\n    </div></section>`;

export async function mapPage(env, request) {
  const lang = langOf(request);
  const a = await access(env, request);
  const title = UI.title[lang];
  if (!a.visible) {
    const body = head(title, UI.closed[lang]) + section(`      <p><a class="btn outline" href="/login">${esc(UI.login[lang])}</a></p>`);
    return respond(request, env, { title, body, canonical: "/academy" });
  }
  const done = await published(env);
  const lesson = (x) => {
    const ready = done.has(x.id);
    const name = esc(x.title[lang]);
    const task = x.task ? `<small><b>${esc(UI.task[lang])}:</b> ${esc(x.task[lang])}</small>` : "";
    const code = a.admin ? ` <code>${esc(x.id)}</code>` : "";
    return `<li class="${ready ? "ready" : "soon"}">${ready ? `<a href="/academy/${esc(x.id)}">${name}</a>` : `<span>${name}</span> <em class="tag">${esc(UI.soon[lang])}</em>`}${code}${task}</li>`;
  };
  const tracks = TRACKS.map((t) => {
    const total = t.levels.reduce((n, l) => n + l.lessons.length, 0);
    const levels = t.levels.map((l, i) => {
      const open = l.lessons.some((x) => done.has(x.id)) ? " open" : "";
      return `      <details class="ac-level"${open}><summary>${i + 1}. ${esc(l.title[lang])} <span>${l.lessons.length}</span></summary><ol>${l.lessons.map(lesson).join("")}</ol></details>`;
    }).join("\n");
    return `      <div class="ac-track" id="${t.id}"><h2>${t.name}</h2><p>${esc(t.about[lang])} · ${total} ${esc(UI.count[lang])}</p>\n${levels}\n      </div>`;
  }).join("\n");
  const credits = SOURCES.map(([n, url, who]) => `<a href="${url}" rel="noopener noreferrer">${esc(n)}</a> (${esc(who)})`).join(", ");
  const body = head(title, UI.lead[lang]) + section(`      <div class="ac-grid">\n${tracks}\n      </div>\n      <p class="tool-note">${esc(UI.sources[lang])} ${credits}.</p>`);
  return respond(request, env, { title, body, canonical: "/academy" });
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
  if (!a.reader) {
    return stop(401, UI.need[lang], `      <p class="row"><a class="btn primary" href="/signup">${esc(UI.signup[lang])}</a> <a class="btn outline" href="/login">${esc(UI.login[lang])}</a></p>\n`);
  }
  const have = (await published(env)).get(id) || [];
  const use = pick(lang, have);
  if (!use) return stop(404, UI.missing[lang]);
  const row = await env.DB.prepare("SELECT title, body FROM lessons WHERE slug = ?1 AND lang = ?2 AND published = 1").bind(id, use).first();
  if (!row) return stop(404, UI.missing[lang]);
  const body = head(row.title, meta.title[lang]) + section(`${back}\n      <article class="prose" lang="${use}">${sanitize(row.body)}</article>\n${back}`);
  return respond(request, env, { title: `${row.title} — ${UI.title[lang]}`, body, canonical: `/academy/${id}` });
}
