// GET /api/me — кто сейчас вошёл. Страницы используют это, чтобы показать «Аккаунт» вместо «Войти».
import { getSession, json } from "../_lib/core.js";
import { ownerAlertsOn } from "../_lib/telegram.js";

export async function onRequestGet({ request, env }) {
  const s = await getSession(env, request);
  if (!s) return json({ user: null });
  const user = { email: s.user.email, admin: s.user.admin, mfa: s.user.mfa };
  // Кнопка «Подтвердить в Telegram» нужна только админу на втором шаге и только если бот включён (M8).
  if (s.user.admin && s.user.mfa === "required") user.tg = ownerAlertsOn(env);
  return json({ user, csrf: s.csrf });
}
