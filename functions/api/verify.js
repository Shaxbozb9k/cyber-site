// POST /api/verify  { token } — подтверждение почты по ссылке из письма.
// Подтверждает именно POST, а не открытие ссылки: почтовые сканеры, которые только открывают ссылки, ничего не подтвердят.
import { allow, audit, checkPost, clientIp, fail, json, now, readJson, sha256hex } from "../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!(await allow(env, `verify:ip:${clientIp(request)}`, 20, 3600))) return fail("rate", 429);

  const body = await readJson(request);
  if (!body || typeof body.token !== "string" || body.token.length < 20 || body.token.length > 100) return fail("invalid");

  const hash = await sha256hex(body.token);
  const row = await env.DB.prepare(
    "SELECT user_id FROM email_tokens WHERE token_hash = ?1 AND purpose = 'verify' AND expires_at > ?2"
  ).bind(hash, now()).first();
  if (!row) return fail("invalid");

  await audit(env, request, "email.verified", null, `user ${row.user_id}`);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = ?1").bind(row.user_id),
    env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1 AND purpose = 'verify'").bind(row.user_id),
  ]);
  return json({ ok: true });
}
