// POST /api/password { current, password, code?, lang } — смена пароля залогиненным пользователем.
// Нужен старый пароль (если кто-то оставил открытую вкладку, одной сессии мало). Для админа ещё и пройденный второй шаг
// плюс свежий код 2FA в самом запросе.
// После смены закрываются все остальные сессии, текущая остаётся.
import { langOf } from "../_lib/lang.js";
import {
  allow, audit, checkPassword, checkPost, fail, getSession, json, passwordProblem, passwordRecord, readJson,
  sendPasswordChangedMail,
} from "../_lib/core.js";
import { codeGate } from "../_lib/mfaadmin.js";

export async function onRequestPost({ request, env, waitUntil }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  if (request.headers.get("X-CSRF") !== s.csrf) return fail("bad_csrf", 403);
  if (s.user.admin && s.user.mfa !== "ok") return fail("mfa", 403);

  // Попытки угадать старый пароль ограничены.
  if (!(await allow(env, `pwchange:user:${s.user.id}`, 5, 900))) {
    await audit(env, request, "password.blocked", s.user.email);
    return fail("rate", 429, { "Retry-After": "900" });
  }

  const body = await readJson(request);
  if (!body || typeof body.current !== "string" || body.current.length > 128) return fail("invalid");
  const row = await env.DB.prepare("SELECT id, email, pw_hash, pw_salt, pw_iter FROM users WHERE id = ?1").bind(s.user.id).first();
  if (!row || !(await checkPassword(body.current, row))) {
    await audit(env, request, "password.fail", s.user.email);
    return fail("invalid", 403);
  }
  const problem = passwordProblem(body.password, row.email);
  if (problem) return fail(problem);
  if (body.password === body.current) return fail("pw_same");
  // Код спрашивается последним, чтобы не тратить его на отклонённый пароль.
  if (s.user.admin) {
    const denied = await codeGate(env, request, s.user, body);
    if (denied) return denied;
  }

  const rec = await passwordRecord(body.password);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET pw_hash = ?1, pw_salt = ?2, pw_iter = ?3 WHERE id = ?4").bind(rec.hash, rec.salt, rec.iter, row.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2").bind(row.id, s.tokenHash),
    env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1 AND purpose = 'reset'").bind(row.id),
  ]);
  await audit(env, request, "password.changed", row.email);
  const job = sendPasswordChangedMail(env, row.email, langOf(request));
  if (typeof waitUntil === "function") waitUntil(job);
  else await job;
  return json({ ok: true });
}
