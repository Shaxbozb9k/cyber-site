// GET /api/subscription — тариф и уведомления вошедшего пользователя. Отдельной таблицы нет:
// события собираются из регистрации, оплат и заявок по карте.
import { fail, json } from "../_lib/core.js";
import { access } from "../_lib/academy.js";
import { paidUntil } from "../_lib/pay.js";

export async function onRequestGet({ request, env }) {
  const a = await access(env, request);
  if (!a.uid) return fail("forbidden", 403);
  const rows = async (sql) => {
    try { return (await env.DB.prepare(sql).bind(a.uid).all()).results; } catch (_) { return []; /* таблицы ещё нет */ }
  };
  const events = [];
  for (const u of await rows("SELECT created_at FROM users WHERE id = ?1")) events.push({ at: u.created_at, kind: "signup" });
  for (const p of await rows("SELECT charge_id, plan, paid_at, until FROM payments WHERE user_id = ?1")) {
    const how = p.charge_id.startsWith("card:") ? "card" : p.charge_id.startsWith("gift:") ? "gift" : "stars";
    events.push({ at: p.paid_at, kind: "paid", how, plan: p.plan, until: p.until });
  }
  // подтверждённая заявка уже видна как оплата, поэтому берутся только ждущие и отклонённые
  for (const r of await rows("SELECT status, plan, created_at, decided_at FROM card_requests WHERE user_id = ?1 AND status != 'ok'")) {
    events.push({ at: r.decided_at || r.created_at, kind: r.status === "no" ? "declined" : "pending", plan: r.plan });
  }
  events.sort((x, y) => y.at - x.at);
  const until = await paidUntil(env, a.uid);
  return json({ ok: true, admin: a.admin, until: until > Date.now() / 1000 ? until : 0, events: events.slice(0, 15) });
}
