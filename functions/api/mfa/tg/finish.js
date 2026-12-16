// POST /api/mfa/tg/finish — после включения Telegram первым способом выдать резервные коды (один раз).
// Если коды уже есть (например, раньше был настроен приложением), возвращает recovery: null.
import { audit, checkPost, fail, json, mfaConfigured, requireAdmin } from "../../../_lib/core.js";
import { newRecoveryStatements } from "../../../_lib/mfaadmin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mfaConfigured(env)) return fail("mfa_unavailable", 503);
  const a = await requireAdmin(env, request); // нужен пройденный второй шаг
  if (a.res) return a.res;
  if (!a.s.user.tg) return fail("not_enabled", 409);
  const have = await env.DB.prepare("SELECT count(*) AS n FROM recovery_codes WHERE user_id = ?1").bind(a.s.user.id).first();
  if (have && have.n > 0) return json({ ok: true, recovery: null });
  const { codes, stmts } = await newRecoveryStatements(env, a.s.user.id);
  await env.DB.batch(stmts);
  await audit(env, request, "mfa.recovery.new", a.s.user.email, "first codes");
  return json({ ok: true, recovery: codes });
}
