// POST /api/mfa/setup — админ начинает настройку двухфакторной защиты.
// Создаёт секрет и отдаёт его один раз (текстом и ссылкой otpauth для приложения-аутентификатора).
// Пока код не подтверждён через /api/mfa/enable, защита не включена.
import { audit, base32, checkPost, fail, json, mfaConfigured, requireAdmin, sealSecret } from "../../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mfaConfigured(env)) return fail("mfa_unavailable", 503);
  const a = await requireAdmin(env, request, { needMfa: false });
  if (a.res) return a.res;
  // Если защита уже включена, сменить секрет нельзя: иначе тот, кто знает только пароль, подменил бы второй фактор.
  if (a.s.user.mfa !== "enroll") return fail("already_enabled", 409);

  const secret = crypto.getRandomValues(new Uint8Array(20));
  await env.DB.prepare("UPDATE users SET totp_secret = ?1, totp_enabled = 0 WHERE id = ?2")
    .bind(await sealSecret(env, secret), a.s.user.id).run();

  await audit(env, request, "mfa.setup", a.s.user.email);
  const text = base32(secret);
  const label = encodeURIComponent(`CyberZen:${a.s.user.email}`);
  const uri = `otpauth://totp/${label}?secret=${text}&issuer=CyberZen&algorithm=SHA1&digits=6&period=30`;
  return json({ ok: true, secret: text, uri });
}
