// GET /api/mfa/tg/status — страница входа опрашивает: подтвердили ли вход в Telegram.
// Отвечает только про запрос ЭТОЙ сессии: чужие запросы не видны. Работает и при обычном входе, и при включении Telegram
// (в состояниях "enroll" и "ok").
import { allow, fail, json, requireAdmin } from "../../../_lib/core.js";
import { challengeStatus } from "../../../_lib/tglogin.js";

export async function onRequestGet({ request, env }) {
  const a = await requireAdmin(env, request, { needMfa: false });
  if (a.res) return a.res;
  // Опрос раз в 2 секунды за 2 минуты — около 60 запросов; запас на перезагрузки страницы.
  if (!(await allow(env, `tgl:poll:${a.s.tokenHash}`, 300, 900))) return fail("rate", 429, { "Retry-After": "60" });
  const r = await challengeStatus(env, a.s);
  // Вход уже подтверждён, а запросов в этой сессии не было (например, вошли кодом): считаем подтверждённым, как раньше.
  if (a.s.user.mfa === "ok" && r.status === "none") return json({ ok: true, status: "approved" }, 200, { "Cache-Control": "no-store" });
  return json({ ok: true, ...r }, 200, { "Cache-Control": "no-store" });
}
