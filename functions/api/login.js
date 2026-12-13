// POST /api/login  { email, password }
import {
  allow, checkPassword, checkPost, cleanEmail, cleanup, clientIp, createSession, fail, isAdmin, json, readJson,
} from "../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;

  const body = await readJson(request);
  if (!body || typeof body.password !== "string" || body.password.length > 128) return fail("invalid", 401);
  const email = cleanEmail(body.email);
  if (!email) return fail("invalid", 401);

  const ip = clientIp(request);
  const okIp = await allow(env, `login:ip:${ip}`, 30, 900);
  const okMail = await allow(env, `login:email:${email}`, 10, 900);
  if (!okIp || !okMail) return fail("rate", 429, { "Retry-After": "900" });

  const row = await env.DB.prepare(
    "SELECT id, email, pw_hash, pw_salt, pw_iter, email_verified FROM users WHERE email = ?1"
  ).bind(email).first();

  // Для несуществующей почты хеш всё равно считается: время ответа одинаковое.
  const passOk = await checkPassword(body.password, row);
  if (!row || !passOk) return fail("invalid", 401);
  // Пароль верный, но почта не подтверждена. Говорим об этом только тому, кто знает пароль.
  if (row.email_verified !== 1) return fail("unverified", 403);

  await cleanup(env);
  const s = await createSession(env, request, row.id);
  return json(
    { ok: true, csrf: s.csrf, user: { email: row.email, admin: isAdmin(env, row) } },
    200,
    { "Set-Cookie": s.cookie }
  );
}
