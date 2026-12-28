// Данные академии для мобильного приложения. Только чтение; вход, ответы на задания и лимиты те же, что у сайта.
import { allow, fail, json } from "./core.js";
import { access, splitLesson } from "./academy.js";
import { LESSON_IDS, TRACKS } from "./academy-map.js";
import { sanitize } from "./render.js";

const LANGS = ["ru", "uz", "en"];
const MAX_IDS = 20;
const langParam = (url) => (LANGS.includes(url.searchParams.get("lang")) ? url.searchParams.get("lang") : "uz");
// тот же порядок запасных языков, что на сайте
const pick = (lang, have) => [lang, "ru", "uz", "en"].find((l) => have.includes(l));
const name = (v, lang) => (typeof v === "string" ? v : v[lang]);

// GET /api/app/map?lang= — курсы, версии уроков и решённые задания этого аккаунта.
export async function appMap(env, request) {
  const lang = langParam(new URL(request.url));
  const a = await access(env, request);
  if (!a.visible) return fail("closed", 403);
  const { results } = await env.DB.prepare("SELECT slug, lang, updated_at FROM lessons WHERE published = 1").all();
  const have = new Map();
  for (const r of results) have.set(r.slug, { ...have.get(r.slug), [r.lang]: r.updated_at });
  // версия меняется при правке текста и при смене языка: по ней приложение решает, что скачать заново
  const version = (id) => {
    const langs = have.get(id);
    const use = langs && pick(lang, Object.keys(langs));
    return use ? `${use}-${langs[use]}` : null;
  };
  const solved = a.uid
    ? (await env.DB.prepare("SELECT lesson, n, answer FROM academy_solved WHERE user_id = ?1").bind(a.uid).all()).results
    : [];
  return json({
    ok: true,
    reader: a.reader,
    tracks: TRACKS.map((t) => ({
      id: t.id, name: name(t.name, lang), about: name(t.about, lang),
      levels: t.levels.map((l) => ({
        title: name(l.title, lang),
        lessons: l.lessons.map((x) => ({ id: x.id, title: x.title[lang], version: version(x.id), locked: !!a.locked(x.id) })),
      })),
    })),
    solved: solved.map(({ lesson, n, answer }) => ({ lesson, n, answer })),
  });
}

// GET /api/app/lessons?lang=&ids=a,b — тексты уроков. Ответы на задания не отдаются, как и на сайте.
export async function appLessons(env, request) {
  const url = new URL(request.url);
  const lang = langParam(url);
  const a = await access(env, request);
  if (!a.visible) return fail("closed", 403);
  if (!a.reader) return fail("auth", 401);
  const ids = [...new Set((url.searchParams.get("ids") || "").split(","))];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => LESSON_IDS.has(id))) return fail("bad_request");
  if (!(await allow(env, `app:lessons:${a.uid}`, 120, 600))) return fail("rate", 429, { "Retry-After": "600" });
  const open = ids.filter((id) => !a.locked(id));
  if (!open.length) return json({ ok: true, lessons: [] });
  const { results } = await env.DB.prepare(
    `SELECT slug, lang, title, body, updated_at FROM lessons WHERE published = 1 AND slug IN (${open.map((_, i) => `?${i + 1}`).join(", ")})`
  ).bind(...open).all();
  const lessons = open.flatMap((id) => {
    const rows = results.filter((r) => r.slug === id);
    const row = rows.find((r) => r.lang === pick(lang, rows.map((x) => x.lang)));
    if (!row) return [];
    const { html, cards, lab, tasks, questions } = splitLesson(row.body);
    return [{
      id, lang: row.lang, version: `${row.lang}-${row.updated_at}`, title: row.title, html: sanitize(html), lab: !!lab,
      tasks: tasks.map((t) => ({ text: t.text, hint: t.hint })),
      questions, cards,
    }];
  });
  return json({ ok: true, lessons });
}
