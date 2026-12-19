// Оплата переводом на карту: человек переводит и оставляет заявку, доступ открывает владелец кнопкой в своём боте.
// Номера карт задаются секретами CARD_HUMO, CARD_VISA, CARD_NAME (репозиторий публичный, в коде их нет).
import { addPayment } from "./pay.js";
import { ownerAlertsOn, tgApi, tgEscape } from "./telegram.js";

export const USD = { m1: 7, m3: 18, m6: 35, y1: 65 };
const FALLBACK = { rate: 12118.67, date: "19.12.2026" }; // если курс не загрузился

export const cardMethods = (env) => (ownerAlertsOn(env)
  ? [["humo", env.CARD_HUMO], ["visa", env.CARD_VISA]].filter(([, number]) => number).map(([id, number]) => ({ id, number: String(number) }))
  : []);

// Курс доллара Центробанка Узбекистана, кэшируется на час.
export async function usdRate() {
  try {
    const res = await fetch("https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/", { signal: AbortSignal.timeout(3000), cf: { cacheTtl: 3600, cacheEverything: true } });
    const row = (await res.json())[0];
    const rate = Number(row.Rate);
    if (rate > 1000 && rate < 100000) return { rate, date: String(row.Date).slice(0, 10) };
  } catch (_) { /* берём запасной курс */ }
  return FALLBACK;
}

// Сумма к переводу: Humo в сумах (вверх до тысячи), Visa в долларах.
export const amountText = (method, plan, rate) => (method === "visa"
  ? `$${USD[plan]}`
  : `${(Math.ceil((USD[plan] * rate) / 1000) * 1000).toLocaleString("en-US").replace(/,/g, " ")} UZS`);

export async function lastRequest(env, uid) {
  if (!uid) return null;
  try {
    return await env.DB.prepare("SELECT id, status FROM card_requests WHERE user_id = ?1 ORDER BY id DESC LIMIT 1").bind(uid).first();
  } catch (_) { return null; /* таблицы ещё нет */ }
}

// Кнопки «Открыть доступ» / «Отклонить». Вызывается только из webhook владельца (он уже проверил, кто нажал).
export async function onCardButton({ env }, cq) {
  const m = /^card:(ok|no):([1-9]\d{0,14})$/.exec(String(cq.data || ""));
  if (!m) return false;
  const [, act, id] = m;
  const answer = (text) => tgApi(env, "answerCallbackQuery", { callback_query_id: cq.id, text });
  const row = await env.DB.prepare("SELECT user_id, plan, status FROM card_requests WHERE id = ?1").bind(Number(id)).first();
  if (!row || row.status !== "new") {
    await answer("Заявка уже обработана.");
    return true;
  }
  const at = Math.floor(Date.now() / 1000);
  // сначала доступ, потом отметка: повторное нажатие после сбоя не продлит срок дважды
  if (act === "ok") await addPayment(env, { charge: `card:${id}`, uid: row.user_id, plan: row.plan, stars: 0, tgUser: 0, at });
  await env.DB.prepare("UPDATE card_requests SET status = ?2, decided_at = ?3 WHERE id = ?1").bind(Number(id), act, at).run();
  const done = act === "ok" ? "✅ Доступ открыт" : "❌ Отклонено";
  await answer(done);
  await tgApi(env, "editMessageText", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, text: `${tgEscape(cq.message.text || "")}\n\n${done}`, parse_mode: "HTML" });
  return true;
}
