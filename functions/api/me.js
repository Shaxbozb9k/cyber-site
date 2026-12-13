// GET /api/me — кто сейчас вошёл. Страницы используют это, чтобы показать «Аккаунт» вместо «Войти».
import { getSession, json } from "../_lib/core.js";

export async function onRequestGet({ request, env }) {
  const s = await getSession(env, request);
  if (!s) return json({ user: null });
  return json({ user: { email: s.user.email, admin: s.user.admin, mfa: s.user.mfa }, csrf: s.csrf });
}
