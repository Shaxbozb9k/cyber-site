// GET /api/mfa/tg/status — страница входа опрашивает: подтвердили ли вход в Telegram.
// Отвечает только про запрос ЭТОЙ сессии: чужие запросы не видны.
import { allow, fail, json, requireAdmin } from "../../../_lib/core.js";
import { challengeStatus } from "../../../_lib/tglogin.js";

export async function onRequestGet({ request, env }) {
  const a = await requireAdmin(env, request, { needMfa: false });
  if (a.res) return a.res;
  if (a.s.user.mfa === "ok") return json({ ok: true, status: "approved" });
  if (a.s.user.mfa !== "required") return fail("not_enabled", 409);
  // Опрос раз в 2 секунды за 2 минуты — около 60 запросов; запас на перезагрузки страницы.
  if (!(await allow(env, `tgl:poll:${a.s.tokenHash}`, 300, 900))) return fail("rate", 429, { "Retry-After": "60" });
  const r = await challengeStatus(env, a.s);
  return json({ ok: true, ...r }, 200, { "Cache-Control": "no-store" });
}
