// POST /api/verify  { token, password } — подтверждение почты по ссылке из письма и паролю, заданному при регистрации.
// Пароль нужен, чтобы владелец почты не подтвердил своим нажатием аккаунт, который кто-то завёл на его адрес со своим паролем.
// Подтверждает именно POST, а не открытие ссылки: почтовые сканеры, которые только открывают ссылки, ничего не подтвердят.
import { allow, audit, checkPassword, checkPost, clientIp, fail, json, now, readJson, sha256hex } from "../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!(await allow(env, `verify:ip:${clientIp(request)}`, 20, 3600))) return fail("rate", 429);

  const body = await readJson(request);
  if (!body || typeof body.token !== "string" || body.token.length < 20 || body.token.length > 100) return fail("invalid");

  const hash = await sha256hex(body.token);
  const row = await env.DB.prepare(
    `SELECT t.user_id, u.pw_hash, u.pw_salt, u.pw_iter FROM email_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ?1 AND t.purpose = 'verify' AND t.expires_at > ?2`
  ).bind(hash, now()).first();
  if (!row) return fail("invalid");
  // Неверный пароль не сжигает ссылку: после опечатки можно повторить (попытки ограничены по адресу выше).
  if (typeof body.password !== "string" || body.password.length > 128 || !(await checkPassword(body.password, row))) {
    return fail("bad_password", 403);
  }

  await audit(env, request, "email.verified", null, `user ${row.user_id}`);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = ?1").bind(row.user_id),
    env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1 AND purpose = 'verify'").bind(row.user_id),
  ]);
  return json({ ok: true });
}
