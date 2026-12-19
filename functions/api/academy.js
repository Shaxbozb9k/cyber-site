// POST /api/academy { slug, lang, n, answer } — проверка ответа на задание урока. Ответ: { ok: true, correct }.
// Правильные ответы лежат только в базе и в браузер не отдаются.
import { allow, checkPost, clientIp, fail, json, readJson } from "../_lib/core.js";
import { access, rightAnswer, splitLesson } from "../_lib/academy.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await access(env, request);
  if (!a.visible || !a.reader) return fail("forbidden", 403);
  // ограничение перебора
  if (!(await allow(env, `academy:ip:${clientIp(request)}`, 60, 600))) return fail("rate", 429, { "Retry-After": "600" });
  const b = await readJson(request, 1000);
  if (!b || typeof b.slug !== "string" || typeof b.lang !== "string" || !Number.isInteger(b.n) || typeof b.answer !== "string") return fail("bad_request");
  const row = await env.DB.prepare("SELECT body FROM lessons WHERE slug = ?1 AND lang = ?2 AND published = 1").bind(b.slug, b.lang).first();
  const task = row && splitLesson(row.body).tasks[b.n];
  if (!task) return fail("not_found", 404);
  return json({ ok: true, correct: rightAnswer(task, b.answer) });
}
