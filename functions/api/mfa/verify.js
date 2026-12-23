// POST /api/mfa/verify { code } — второй шаг входа админа: код из приложения (6 цифр) или резервный код.
import { allow, audit, checkPost, clientIp, fail, json, mfaConfigured, readJson, requireAdmin } from "../../_lib/core.js";
import { useSecondFactor } from "../../_lib/mfaadmin.js";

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

  const method = await useSecondFactor(env, a.s.user.id, code);
  if (!method) {
    await audit(env, request, "mfa.fail", a.s.user.email);
    return fail("invalid");
  }
  await audit(env, request, "mfa.ok", a.s.user.email, method);

  await env.DB.prepare("UPDATE sessions SET mfa_ok = 1 WHERE token_hash = ?1").bind(a.s.tokenHash).run();
  return json({ ok: true });
}
