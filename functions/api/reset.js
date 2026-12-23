// POST /api/reset { token, password, code?, lang } — задать новый пароль по одноразовой ссылке из письма.
// Админу кроме ссылки нужен код 2FA.
// Токен «сгорает» атомарным DELETE: две одновременные попытки не пройдут обе. После смены закрываются все сессии,
// ссылка из письма доказывает владение почтой, поэтому почта
// становится подтверждённой; второй фактор (2FA) не затрагивается: админу всё равно нужен код из приложения.
import { langOf } from "../_lib/lang.js";
import {
  allow, audit, checkPost, clientIp, fail, json, now, passwordProblem, passwordRecord, readJson,
  sendPasswordChangedMail, sha256hex,
} from "../_lib/core.js";
import { codeGate } from "../_lib/mfaadmin.js";

export async function onRequestPost({ request, env, waitUntil }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!(await allow(env, `reset:ip:${clientIp(request)}`, 10, 3600))) return fail("rate", 429, { "Retry-After": "3600" });

  const body = await readJson(request);
  if (!body || typeof body.token !== "string" || body.token.length < 20 || body.token.length > 100) return fail("invalid_token");
  const hash = await sha256hex(body.token);

  const row = await env.DB.prepare(
    `SELECT t.user_id, u.email FROM email_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ?1 AND t.purpose = 'reset' AND t.expires_at > ?2`
  ).bind(hash, now()).first();
  if (!row) {
    await audit(env, request, "reset.fail", null, "bad token");
    return fail("invalid_token");
  }
  const problem = passwordProblem(body.password, row.email);
  if (problem) return fail(problem);
  // Ссылка из письма админу пароль не меняет без кода 2FA. Ссылка при отказе не сгорает.
  if (row.email === (env.ADMIN_EMAIL || "").trim().toLowerCase()) {
    const denied = await codeGate(env, request, { id: row.user_id, email: row.email }, body);
    if (denied) return denied;
  }

  const rec = await passwordRecord(body.password);
  // Только тот, кому удалось удалить токен, меняет пароль.
  const used = await env.DB.prepare("DELETE FROM email_tokens WHERE token_hash = ?1 AND purpose = 'reset'").bind(hash).run();
  if (used.meta.changes !== 1) return fail("invalid_token");

  await env.DB.batch([
    env.DB.prepare("UPDATE users SET pw_hash = ?1, pw_salt = ?2, pw_iter = ?3, email_verified = 1 WHERE id = ?4").bind(rec.hash, rec.salt, rec.iter, row.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(row.user_id),
    env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1").bind(row.user_id),
  ]);
  await audit(env, request, "reset.ok", row.email);
  const job = sendPasswordChangedMail(env, row.email, langOf(request));
  if (typeof waitUntil === "function") waitUntil(job);
  else await job;
  return json({ ok: true });
}
