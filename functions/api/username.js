// GET /api/username?u=nick — свободен ли никнейм. Ответ: { available: true|false, reason?: "invalid"|"taken" }.
// Никнейм публичный, но перебор ограничен по IP. Свой текущий ник вошедшему пользователю показывается как свободный.
import { allow, clientIp, fail, getSession, json } from "../_lib/core.js";
import { readUsername } from "../_lib/profile.js";

export async function onRequestGet({ request, env }) {
  const ip = clientIp(request);
  if (!(await allow(env, `username:ip:${ip}`, 120, 600))) return fail("rate", 429, { "Retry-After": "600" });
  const raw = new URL(request.url).searchParams.get("u") || "";
  const u = readUsername(raw.slice(0, 40));
  if (!u) return json({ available: false, reason: "invalid" });
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(u).first();
  if (!row) return json({ available: true });
  const s = await getSession(env, request);
  if (s && s.user.id === row.id) return json({ available: true, own: true });
  return json({ available: false, reason: "taken" });
}
