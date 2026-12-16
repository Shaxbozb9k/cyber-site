// Общее для изменения способов второго шага (этап Г): подтверждение паролем и выпуск резервных кодов.
// Все такие действия требуют вход админа с пройденным вторым шагом, X-CSRF и текущий пароль.
import { allow, audit, checkPassword, fail, newRecoveryCode, recoveryHash } from "./core.js";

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
  return null;
}

// Запросы для замены резервных кодов: старые удаляются, вставляются 8 новых. Коды возвращаются открытым текстом один раз.
export async function newRecoveryStatements(env, userId) {
  const codes = Array.from({ length: 8 }, newRecoveryCode);
  const stmts = [env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(userId)];
  for (const c of codes) stmts.push(env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id) VALUES (?1, ?2)").bind(await recoveryHash(env, c), userId));
  return { codes, stmts };
}
