// POST /api/mfa/enable { code } — админ подтверждает настройку кодом из приложения. Защита включается,
// сессия получает второй шаг, выдаются 8 резервных кодов (показываются один раз).
import {
  allow, audit, checkPost, checkTotp, fail, json, mfaConfigured, newRecoveryCode, openSecret, readJson,
  recoveryHash, requireAdmin,
} from "../../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mfaConfigured(env)) return fail("mfa_unavailable", 503);
  const a = await requireAdmin(env, request, { needMfa: false });
  if (a.res) return a.res;
  // Первый способ или добавление приложения к включённому Telegram (код из приложения доказывает, что оно настроено).
  if (a.s.user.mfa !== "enroll" && !(a.s.user.mfa === "ok" && !a.s.user.totp)) return fail("already_enabled", 409);

  if (!(await allow(env, `mfa:user:${a.s.user.id}`, 5, 900))) {
    await audit(env, request, "mfa.blocked", a.s.user.email);
    return fail("rate", 429, { "Retry-After": "900" });
  }
  const body = await readJson(request);
  const row = await env.DB.prepare("SELECT totp_secret FROM users WHERE id = ?1").bind(a.s.user.id).first();
  if (!row || !row.totp_secret) return fail("no_setup");

  const step = await checkTotp(await openSecret(env, row.totp_secret), body && body.code, 0);
  if (step === null) {
    await audit(env, request, "mfa.enable.fail", a.s.user.email);
    return fail("invalid");
  }

  const codes = Array.from({ length: 8 }, newRecoveryCode);
  const stmts = [
    env.DB.prepare("UPDATE users SET totp_enabled = 1, totp_last_step = ?1 WHERE id = ?2").bind(step, a.s.user.id),
    env.DB.prepare("UPDATE sessions SET mfa_ok = 1 WHERE token_hash = ?1").bind(a.s.tokenHash),
    // Все остальные сессии админа закрываются: сессия без второго шага больше не нужна.
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2").bind(a.s.user.id, a.s.tokenHash),
    env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(a.s.user.id),
  ];
  for (const c of codes) {
    stmts.push(env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id) VALUES (?1, ?2)").bind(await recoveryHash(env, c), a.s.user.id));
  }
  await env.DB.batch(stmts);
  await audit(env, request, "mfa.enabled", a.s.user.email);
  return json({ ok: true, recovery: codes });
}
