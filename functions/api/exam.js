// POST /api/exam { action, track, ... } — старт попытки, терминал, ответы, веб-лаборатория, выдача сертификата.
import { allow, checkPost, fail, json, readJson } from "../_lib/core.js";
import { access } from "../_lib/academy.js";
import { HOURS, LEAVES, PASS, REPORT_MIN, TRIES, taskPoints, answerOk, answers, certId, cleanName, cleanReport, finalize, courseProgress, examData, examState, expiry, fill, newSeed, now, runExam, values } from "../_lib/exam.js";

const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await access(env, request);
  if (!a.visible || !a.uid) return fail("forbidden", 403);
  const b = await readJson(request, 20000);
  if (!b || typeof b.action !== "string" || typeof b.track !== "string") return fail("bad_request");
  if (!(await allow(env, `exam:user:${a.uid}`, 400, 600))) return fail("rate", 429, { "Retry-After": "600" });
  const data = await examData(env, b.track);
  if (!data) return fail("not_found", 404);
  const origin = new URL(request.url).origin;
  const state = await examState(env, a, b.track, origin);
  const t = now();

  if (b.action === "start") {
    if (state.active) return json({ ok: true });
    if (!a.paid) return fail("subscription", 403);
    if (state.cert || state.passed) return fail("done", 409);
    if (state.pending) return fail("pending", 409);
    if (state.waitUntil) return fail("wait", 403);
    if (!a.admin) {
      const p = await courseProgress(env, a.uid, b.track);
      if (!p.total || p.done < p.total) return fail("course", 403);
    }
    // условие в самом запросе: два одновременных нажатия не создадут две попытки
    await env.DB.prepare(
      "INSERT INTO exam_attempts (user_id, track, seed, started_at, ends_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM exam_attempts WHERE user_id = ?1 AND track = ?2 AND ends_at > ?4)"
    ).bind(a.uid, b.track, newSeed(), t, t + HOURS * 3600).run();
    return json({ ok: true });
  }

  if (b.action === "name") {
    if (!state.passed) return fail("not_passed", 403);
    const first = cleanName(b.first), last = cleanName(b.last);
    if (!first || !last) return fail("bad_name");
    // attempt_id уникален: по одной попытке только один сертификат, имя потом не меняется
    await env.DB.prepare("INSERT OR IGNORE INTO certificates (id, user_id, attempt_id, track, name, issued_at, expires_at, score) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")
      .bind(certId(), a.uid, state.passed.id, b.track, `${first} ${last}`, t, expiry(t), state.passed.score).run();
    const row = await env.DB.prepare("SELECT id FROM certificates WHERE attempt_id = ?1").bind(state.passed.id).first();
    return json({ ok: true, id: row.id });
  }

  const attempt = state.active;
  if (!attempt) return fail("no_attempt", 403);

  if (b.action === "cmd") {
    if (typeof b.cmd !== "string" || b.cmd.length > 300 || typeof b.cwd !== "string" || typeof b.session !== "string") return fail("bad_request");
    return json({ ...(await runExam(env, data, attempt, b.session, b.cwd, b.cmd, b.lang)), ok: true });
  }

  if (b.action === "leave") {
    // веб-цель открывается в соседней вкладке: пока она не пройдена и нет ни одного ssh-входа, уходы не считаются
    const web = data.tasks.findIndex((x) => x.web);
    if (web >= 0 && attempt.hosts === "[]" && !(await answers(env, attempt.id)).get(web)?.solved_at) return json({ ok: true, leaves: 0 });
    // счётчик и закрытие в одном запросе; сданную попытку не трогаем
    const row = await env.DB.prepare(
      "UPDATE exam_attempts SET leaves = leaves + 1, ends_at = CASE WHEN leaves + 1 >= ?3 THEN ?2 ELSE ends_at END WHERE id = ?1 AND passed_at IS NULL AND ends_at > ?2 RETURNING leaves"
    ).bind(attempt.id, t, LEAVES).first();
    return json({ ok: true, leaves: row?.leaves || 0, blocked: (row?.leaves || 0) >= LEAVES });
  }

  if (b.action === "draft" || b.action === "finish") {
    if (typeof b.report !== "string") return fail("bad_request");
    const report = cleanReport(b.report);
    if (b.action === "finish") {
      const score = [...(await answers(env, attempt.id)).values()].reduce((n, x) => n + x.value, 0);
      // проходной балл без отчёта не завершается: иначе сдавший по ошибке всё потеряет
      if (score >= PASS && report.length < REPORT_MIN) return fail("report_short");
    }
    await env.DB.prepare("UPDATE exam_attempts SET report = ?2 WHERE id = ?1 AND score IS NULL AND ends_at > ?3").bind(attempt.id, report, t).run();
    if (b.action === "finish") await finalize(env, attempt, origin);
    return json({ ok: true });
  }

  const task = Number.isInteger(b.n) ? data.tasks[b.n] : null;
  if (!task) return fail("bad_request");
  const vals = await values(attempt.seed, data);

  if (b.action === "web") {
    if (!task.web) return fail("not_found", 404);
    if (!(await allow(env, `weblab:user:${a.uid}`, 20, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
    const id = hex(), end = Math.min(t + 3600, attempt.ends_at);
    await env.DB.prepare("UPDATE lab_instances SET expires_at = ?2 WHERE user_id = ?1 AND expires_at > ?2").bind(a.uid, t).run();
    await env.DB.prepare("INSERT INTO lab_instances (id, user_id, lab, flag, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(id, a.uid, task.web, fill(task.answer, vals), t, end).run();
    return json({ ok: true, url: `https://${id}.${env.LAB_DOMAIN || "cyberzen.website"}/` });
  }

  if (b.action === "answer") {
    if (typeof b.answer !== "string" || !b.answer.trim()) return fail("bad_request");
    const before = (await answers(env, attempt.id)).get(b.n);
    if (before?.solved_at) return json({ ok: true, correct: true });
    const correct = answerOk(task, b.answer.slice(0, 200), vals);
    // счётчик и ограничение в одном запросе: параллельные ответы не обходят лимит
    const row = await env.DB.prepare(
      `INSERT INTO exam_answers (attempt_id, n, tries, solved_at, value) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(attempt_id, n) DO UPDATE SET tries = tries + excluded.tries, solved_at = COALESCE(solved_at, excluded.solved_at), value = excluded.value
       WHERE tries < ?6 RETURNING tries`
    ).bind(attempt.id, b.n, correct ? 0 : 1, correct ? t : null, correct ? taskPoints(task) : 0, TRIES).first();
    if (!row) return json({ ok: true, correct: false, left: 0 });
    if (!correct) return json({ ok: true, correct: false, left: TRIES - row.tries });
    const score = [...(await answers(env, attempt.id)).values()].reduce((n, x) => n + x.value, 0);
    return json({ ok: true, correct: true, score });
  }
  return fail("bad_request");
}
