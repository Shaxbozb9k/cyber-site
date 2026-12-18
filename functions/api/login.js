// POST /api/login  { email, password }
import {
  allowAll, audit, checkPassword, checkPost, cleanEmail, cleanup, clientIp, createSession, fail, isAdmin, json, mfaState, readJson, tgFactorOn,
  withBlockedColumn,
} from "../_lib/core.js";
import { adminLockedUntil } from "../_lib/tglogin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;

  const body = await readJson(request);
  if (!body || typeof body.password !== "string" || body.password.length > 128) return fail("invalid", 401);
  const email = cleanEmail(body.email);
  if (!email) return fail("invalid", 401);

  const ip = clientIp(request);
  const allowed = await allowAll(env, [
    [`login:ip:${ip}`, 30, 900],
    [`login:pair:${ip}:${email}`, 10, 900],
    [`login:email:${email}`, 100, 900], // потолок против перебора с многих адресов
  ]);
  if (!allowed) {
    await audit(env, request, "login.blocked", email);
    return fail("rate", 429, { "Retry-After": "900" });
  }

  // blocked_at появляется с миграцией 0006; до неё колонки нет, и блокировок тоже.
  const row = await withBlockedColumn((has) => env.DB.prepare(
    `SELECT id, email, pw_hash, pw_salt, pw_iter, email_verified, totp_enabled${has ? ", blocked_at" : ""} FROM users WHERE email = ?1`
  ).bind(email).first());

  // Для несуществующей почты хеш всё равно считается: время ответа одинаковое.
  const passOk = await checkPassword(body.password, row);
  if (!row || !passOk) {
    await audit(env, request, "login.fail", email, row ? "wrong password" : "unknown email");
    return fail("invalid", 401);
  }
  // Пароль верный, но владелец заблокировал аккаунт: сессия не выдаётся. Об этом знает только тот, кто угадал пароль.
  if (row.blocked_at) {
    await audit(env, request, "login.blocked_user", email);
    return fail("blocked", 403);
  }
  // Вход админа закрыт после «Это не я» в Telegram (M8). Отвечаем как при лимите попыток, и только тому, кто знает пароль.
  if (isAdmin(env, row) && (await adminLockedUntil(env))) {
    await audit(env, request, "login.locked", email);
    return fail("rate", 429, { "Retry-After": "900" });
  }
  // Пароль верный, но почта не подтверждена. Говорим об этом только тому, кто знает пароль.
  if (row.email_verified !== 1) {
    await audit(env, request, "login.unverified", email);
    return fail("unverified", 403);
  }

  await cleanup(env);
  const admin = isAdmin(env, row);
  const s = await createSession(env, request, row.id, admin);
  await audit(env, request, admin ? "login.ok.admin" : "login.ok", email);
  // Для админа вход по паролю — только первый шаг: до ввода кода из приложения админские запросы закрыты.
  return json(
    { ok: true, csrf: s.csrf, user: { email: row.email, admin, mfa: mfaState(admin, { ...row, mfa_ok: 0, mfa_tg: admin && (await tgFactorOn(env)) ? "1" : null }) } },
    200,
    { "Set-Cookie": s.cookie }
  );
}
