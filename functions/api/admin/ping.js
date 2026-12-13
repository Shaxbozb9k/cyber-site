// GET /api/admin/ping — проверка доступа: отвечает только админу, прошедшему и пароль, и второй шаг.
// Все будущие админские запросы (статьи, разделы, портфолио) должны начинаться с такого же requireAdmin().
import { json, requireAdmin } from "../../_lib/core.js";

export async function onRequestGet({ request, env }) {
  const a = await requireAdmin(env, request);
  if (a.res) return a.res;
  return json({ ok: true, email: a.s.user.email });
}
