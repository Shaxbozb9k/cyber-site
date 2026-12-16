// POST /api/mfa/totp/disable { password } — выключить приложение-аутентификатор как способ второго шага.
// Нельзя, если это единственный способ (Telegram не включён). Нужны пройденный второй шаг и пароль.
import { audit, checkPost, fail, json, readJson, requireAdmin } from "../../../_lib/core.js";
import { passwordGate } from "../../../_lib/mfaadmin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await requireAdmin(env, request);
  if (a.res) return a.res;
  if (!a.s.user.totp) return fail("not_enabled", 409);
  if (!a.s.user.tg) return fail("last_factor", 409);
  const denied = await passwordGate(env, request, a.s, await readJson(request));
  if (denied) return denied;
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_last_step = 0 WHERE id = ?1").bind(a.s.user.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2").bind(a.s.user.id, a.s.tokenHash),
  ]);
  await audit(env, request, "mfa.totp.disabled", a.s.user.email);
  return json({ ok: true });
}
