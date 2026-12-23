// Общее для изменения способов второго шага (этап Г): подтверждение паролем и выпуск резервных кодов.
// Все такие действия требуют вход админа с пройденным вторым шагом, X-CSRF и текущий пароль.
import {
  allow, audit, checkPassword, checkTotp, clientIp, fail, mfaConfigured, newRecoveryCode, normalizeRecovery, openSecret,
  recoveryHash, tgFactorOn,
} from "./core.js";

// Принимает код из приложения (6 цифр) или резервный код и «сжигает» его. Возвращает способ или null.
export async function useSecondFactor(env, userId, code) {
  if (/^\d{6}$/.test(code)) {
    const u = await env.DB.prepare("SELECT totp_secret, totp_last_step FROM users WHERE id = ?1").bind(userId).first();
    const step = u && u.totp_secret ? await checkTotp(await openSecret(env, u.totp_secret), code, u.totp_last_step) : null;
    if (step === null) return null;
    // Условие в UPDATE делает проверку атомарной: два одновременных запроса с одним кодом не пройдут оба.
    const r = await env.DB.prepare("UPDATE users SET totp_last_step = ?1 WHERE id = ?2 AND totp_last_step < ?1").bind(step, userId).run();
    return r.meta.changes === 1 ? "totp" : null;
  }
  const r = await env.DB.prepare("DELETE FROM recovery_codes WHERE code_hash = ?1 AND user_id = ?2")
    .bind(await recoveryHash(env, normalizeRecovery(code)), userId).run();
  return r.meta.changes === 1 ? "recovery code" : null;
}

// Свежий код 2FA перед сменой пароля админа и способов второго шага: одной открытой сессии или ссылки из письма мало.
// Если ни один второй фактор ещё не включён, код не спрашивается. Возвращает null или готовый ответ-отказ.
export async function codeGate(env, request, user, body) {
  const u = await env.DB.prepare("SELECT totp_enabled FROM users WHERE id = ?1").bind(user.id).first();
  if (!(u && u.totp_enabled === 1) && !(await tgFactorOn(env))) return null;
  if (!mfaConfigured(env)) return fail("mfa_unavailable", 503);
  const code = body && typeof body.code === "string" ? body.code.trim() : "";
  if (!code || code.length > 32) return fail("code_required", 403);
  const okUser = await allow(env, `mfa:user:${user.id}`, 5, 900);
  const okIp = await allow(env, `mfa:ip:${clientIp(request)}`, 20, 900);
  if (!okUser || !okIp) {
    await audit(env, request, "mfa.blocked", user.email, "sensitive change");
    return fail("rate", 429, { "Retry-After": "900" });
  }
  if (await useSecondFactor(env, user.id, code)) return null;
  await audit(env, request, "mfa.fail", user.email, "sensitive change");
  return fail("code_invalid", 403);
}

// Проверка пароля для чувствительных действий: не больше 5 попыток за 15 минут, неверный пароль пишется в журнал.
// Возвращает null, если пароль верный, иначе готовый ответ-отказ.
export async function passwordGate(env, request, s, body) {
  if (!(await allow(env, `mfa:pw:${s.user.id}`, 5, 900))) {
    await audit(env, request, "mfa.blocked", s.user.email, "password check");
    return fail("rate", 429, { "Retry-After": "900" });
  }
  if (!body || typeof body.password !== "string" || !body.password || body.password.length > 128) return fail("invalid", 403);
  const row = await env.DB.prepare("SELECT id, email, pw_hash, pw_salt, pw_iter FROM users WHERE id = ?1").bind(s.user.id).first();
  if (!row || !(await checkPassword(body.password, row))) {
    await audit(env, request, "password.fail", s.user.email, "2fa change");
    return fail("invalid", 403);
  }
  // Пароля и открытой сессии мало: иначе ими можно выпустить новые резервные коды и обойти 2FA.
  return codeGate(env, request, s.user, body);
}

// Запросы для замены резервных кодов: старые удаляются, вставляются 8 новых. Коды возвращаются открытым текстом один раз.
export async function newRecoveryStatements(env, userId) {
  const codes = Array.from({ length: 8 }, newRecoveryCode);
  const stmts = [env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(userId)];
  for (const c of codes) stmts.push(env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id) VALUES (?1, ?2)").bind(await recoveryHash(env, c), userId));
  return { codes, stmts };
}
