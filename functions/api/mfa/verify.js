// POST /api/mfa/verify { code } — второй шаг входа админа: код из приложения (6 цифр) или резервный код.
import {
  allow, audit, checkPost, checkTotp, clientIp, fail, json, mfaConfigured, openSecret, readJson,
  recoveryHash, requireAdmin, normalizeRecovery,
} from "../../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mfaConfigured(env)) return fail("mfa_unavailable", 503);
  const a = await requireAdmin(env, request, { needMfa: false });
  if (a.res) return a.res;
  if (a.s.user.mfa === "ok") return json({ ok: true });
  if (a.s.user.mfa !== "required") return fail("not_enabled", 409);

  // Шесть цифр легко перебрать, поэтому попыток мало.
  const okUser = await allow(env, `mfa:user:${a.s.user.id}`, 5, 900);
  const okIp = await allow(env, `mfa:ip:${clientIp(request)}`, 20, 900);
  if (!okUser || !okIp) {
    await audit(env, request, "mfa.blocked", a.s.user.email);
    return fail("rate", 429, { "Retry-After": "900" });
  }

  const body = await readJson(request);
  const code = body && typeof body.code === "string" ? body.code.trim() : "";
  if (!code || code.length > 32) return fail("invalid");

  let accepted = false;
  if (/^\d{6}$/.test(code)) {
    const u = await env.DB.prepare("SELECT totp_secret, totp_last_step FROM users WHERE id = ?1").bind(a.s.user.id).first();
    const step = u && u.totp_secret ? await checkTotp(await openSecret(env, u.totp_secret), code, u.totp_last_step) : null;
    if (step !== null) {
      // Условие в UPDATE делает проверку атомарной: два одновременных запроса с одним кодом не пройдут оба.
      const r = await env.DB.prepare("UPDATE users SET totp_last_step = ?1 WHERE id = ?2 AND totp_last_step < ?1")
        .bind(step, a.s.user.id).run();
      accepted = r.meta.changes === 1;
    }
  } else {
    const r = await env.DB.prepare("DELETE FROM recovery_codes WHERE code_hash = ?1 AND user_id = ?2")
      .bind(await recoveryHash(env, normalizeRecovery(code)), a.s.user.id).run();
    accepted = r.meta.changes === 1;
  }
  if (!accepted) {
    await audit(env, request, "mfa.fail", a.s.user.email);
    return fail("invalid");
  }
  await audit(env, request, "mfa.ok", a.s.user.email, /^\d{6}$/.test(code) ? "totp" : "recovery code");

  await env.DB.prepare("UPDATE sessions SET mfa_ok = 1 WHERE token_hash = ?1").bind(a.s.tokenHash).run();
  return json({ ok: true });
}
