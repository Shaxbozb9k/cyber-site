// GET /api/me — кто сейчас вошёл. Страницы используют это, чтобы показать «Аккаунт» вместо «Войти».
import { getSession, json } from "../_lib/core.js";
import { ownerAlertsOn } from "../_lib/telegram.js";

export async function onRequestGet({ request, env }) {
  const s = await getSession(env, request);
  if (!s) return json({ user: null });
  const user = { email: s.user.email, admin: s.user.admin, mfa: s.user.mfa };
  // Кнопка «Подтвердить в Telegram» нужна только админу на втором шаге и только если бот включён (M8).
  if (s.user.admin && s.user.mfa === "required") user.tg = ownerAlertsOn(env);
  // Какие способы второго шага включены (нужно странице настройки и вкладке «Профиль» в админке).
  if (s.user.admin) {
    user.factors = { app: s.user.totp, tg: s.user.tg };
    user.tgBot = ownerAlertsOn(env);
    // Сколько резервных кодов осталось: показывается во вкладке «Профиль» (после второго шага).
    if (s.user.mfa === "ok") {
      const n = await env.DB.prepare("SELECT count(*) AS n FROM recovery_codes WHERE user_id = ?1").bind(s.user.id).first();
      user.recoveryLeft = n ? n.n : 0;
    }
  }
  return json({ user, csrf: s.csrf });
}
