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
  // claim: перенос старой отметки «решено» из браузера в аккаунт, только для админа (ответы он и так видит в базе)
  const claim = b?.claim === true && a.admin;
  if (!b || typeof b.slug !== "string" || typeof b.lang !== "string" || !Number.isInteger(b.n) || (!claim && typeof b.answer !== "string")) return fail("bad_request");
  const row = await env.DB.prepare("SELECT body FROM lessons WHERE slug = ?1 AND lang = ?2 AND published = 1").bind(b.slug, b.lang).first();
  if (a.locked(b.slug)) return fail("forbidden", 403);
  const task = row && splitLesson(row.body).tasks[b.n];
  if (!task) return fail("not_found", 404);
  const answer = claim ? task.answers[0].replace(/^= /, "") : b.answer.trim().slice(0, 200);
  let correct = claim || rightAnswer(task, answer);
  const lab = !correct && a.uid && task.answers.find((x) => x.startsWith("@lab:"));
  if (lab) {
    correct = !!(await env.DB.prepare("SELECT 1 AS ok FROM lab_instances WHERE user_id = ?1 AND lab = ?2 AND flag = ?3 AND expires_at > ?4").bind(a.uid, lab.slice(5), answer, Math.floor(Date.now() / 1000)).first());
  }
  // в аккаунт пишется только верный ответ; сбой записи проверку не ломает
  if (correct && a.uid) {
    try {
      await env.DB.prepare("INSERT OR IGNORE INTO academy_solved (user_id, lesson, n, answer, solved_at) VALUES (?1, ?2, ?3, ?4, ?5)")
        .bind(a.uid, b.slug, b.n, answer, Math.floor(Date.now() / 1000)).run();
    } catch (e) { console.error("academy_solved", e?.message); }
  }
  return json(claim ? { ok: true, correct, answer } : { ok: true, correct });
}
