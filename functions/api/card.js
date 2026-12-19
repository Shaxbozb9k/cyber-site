// POST /api/card { plan, method, last4, when } — заявка «я перевёл на карту». Доступ сам не открывается.
import { allow, checkPost, fail, json, readJson } from "../_lib/core.js";
import { access, langOf } from "../_lib/academy.js";
import { amountText, cardMethods, currencyOf, lastRequest, rates, USD } from "../_lib/card.js";
import { tgApi, tgEscape } from "../_lib/telegram.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const methods = cardMethods(env);
  if (!methods.length) return fail("disabled", 503);
  const a = await access(env, request);
  if (!a.uid) return fail("forbidden", 403);
  const b = await readJson(request, 500);
  const when = typeof b?.when === "string" ? b.when.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 60) : "";
  if (!b || !Object.prototype.hasOwnProperty.call(USD, b.plan) || !methods.some((x) => x.id === b.method) || !/^\d{4}$/.test(b.last4) || !when) return fail("bad_request");
  if (!(await allow(env, `card:user:${a.uid}`, 3, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
  if ((await lastRequest(env, a.uid))?.status === "new") return fail("pending", 409);
  const amount = amountText(b.method, b.plan, currencyOf(request, langOf(request)), await rates());
  const res = await env.DB.prepare("INSERT INTO card_requests (user_id, plan, method, amount, last4, paid_note, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'new', ?7)")
    .bind(a.uid, b.plan, b.method, amount, b.last4, when, Math.floor(Date.now() / 1000)).run();
  const id = res.meta.last_row_id;
  const user = await env.DB.prepare("SELECT email FROM users WHERE id = ?1").bind(a.uid).first();
  const sent = await tgApi(env, "sendMessage", {
    chat_id: env.OWNER_CHAT_ID, parse_mode: "HTML",
    text: `💳 Заявка на подписку №${id}\nАккаунт: ${tgEscape(user?.email || a.uid)}\nТариф: ${b.plan}, ${amount} (${b.method})\nКарта отправителя: *${b.last4}\nКогда: ${tgEscape(when)}\n\nПроверь поступление в банке, потом жми.`,
    reply_markup: { inline_keyboard: [[{ text: "✅ Открыть доступ", callback_data: `card:ok:${id}` }, { text: "❌ Отклонить", callback_data: `card:no:${id}` }]] },
  });
  if (!sent?.ok) {
    // владелец не получил заявку: убираем её, чтобы человек мог отправить ещё раз
    await env.DB.prepare("DELETE FROM card_requests WHERE id = ?1").bind(id).run();
    return fail("telegram", 502);
  }
  return json({ ok: true });
}
