// POST /api/mfa/tg/start — второй шаг входа админа через Telegram: бот присылает кнопки с числами,
// сайт получает число, которое нужно нажать. Нужны: сессия админа после пароля, настроенный TOTP (запасной способ), CSRF.
import { audit, checkPost, fail, json, requireAdmin } from "../../../_lib/core.js";
import { startChallenge } from "../../../_lib/tglogin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await requireAdmin(env, request, { needMfa: false });
  if (a.res) return a.res;
  if (a.s.user.mfa === "ok") return json({ ok: true, done: true });
  // Без настроенного TOTP через Telegram не пускаем: запасной способ входа обязан существовать.
  if (a.s.user.mfa !== "required") return fail("not_enabled", 409);

  const r = await startChallenge(env, request, a.s);
  if (r.status === "locked") {
    await audit(env, request, "login.locked", a.s.user.email, "tg start");
    return fail("locked", 423, { "Retry-After": String(Math.max(1, r.until - Math.floor(Date.now() / 1000))) });
  }
  if (r.status === "rate") return fail("rate", 429, { "Retry-After": "900" });
  if (r.status !== "ok") return fail("tg_unavailable", 503);
  return json({ ok: true, code: r.code, left: r.left });
}
