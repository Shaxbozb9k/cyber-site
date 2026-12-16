// POST /api/mfa/tg/disable { password } — выключить Telegram как способ второго шага.
// Нельзя, если это единственный способ: без второго фактора админ остаться не может. Нужны пройденный второй шаг и пароль.
import { audit, checkPost, fail, json, readJson, requireAdmin } from "../../../_lib/core.js";
import { passwordGate } from "../../../_lib/mfaadmin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await requireAdmin(env, request);
  if (a.res) return a.res;
  if (!a.s.user.tg) return fail("not_enabled", 409);
  if (!a.s.user.totp) return fail("last_factor", 409);
  const denied = await passwordGate(env, request, a.s, await readJson(request));
  if (denied) return denied;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM settings WHERE key IN ('mfa_tg', 'mfa_tg_intent')"),
    // Остальные входы закрываются: способ входа изменился.
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2").bind(a.s.user.id, a.s.tokenHash),
  ]);
  await audit(env, request, "mfa.tg.disabled", a.s.user.email);
  return json({ ok: true });
}
