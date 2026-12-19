// Оплата переводом на карту: человек переводит и оставляет заявку, доступ открывает владелец кнопкой в своём боте.
// Номера карт задаются секретами CARD_HUMO, CARD_VISA, CARD_NAME (репозиторий публичный, в коде их нет).
import { addPayment } from "./pay.js";
import { ownerAlertsOn, tgApi, tgEscape } from "./telegram.js";

export const USD = { m1: 7, m3: 18, m6: 35, y1: 65 };
const FALLBACK = { usd: 12118.67, rub: 145.74, date: "19.12.2026" }; // если курс не загрузился

export const cardMethods = (env) => (ownerAlertsOn(env)
  ? [["humo", env.CARD_HUMO], ["visa", env.CARD_VISA]].filter(([, number]) => number).map(([id, number]) => ({ id, number: String(number) }))
  : []);

// Курсы доллара и рубля Центробанка Узбекистана (сколько сумов стоит один), кэшируются на час.
export async function rates() {
  try {
    const res = await fetch("https://cbu.uz/uz/arkhiv-kursov-valyut/json/", { signal: AbortSignal.timeout(3000), cf: { cacheTtl: 3600, cacheEverything: true } });
    const rows = await res.json();
    const one = (code) => { const row = rows.find((x) => x.Ccy === code); return { rate: Number(row.Rate) / Number(row.Nominal), date: String(row.Date).slice(0, 10) }; };
    const usd = one("USD"), rub = one("RUB");
    if (usd.rate > 1000 && usd.rate < 100000 && rub.rate > 10 && rub.rate < 2000) return { usd: usd.rate, rub: rub.rate, date: usd.date };
  } catch (_) { /* берём запасные курсы */ }
  return FALLBACK;
}

const spaced = (n) => n.toLocaleString("en-US").replace(/,/g, " ");
const money = {
  usd: (plan) => `$${USD[plan]}`,
  uzs: (plan, r) => `${spaced(Math.ceil((USD[plan] * r.usd) / 1000) * 1000)} UZS`,
  rub: (plan, r) => `${spaced(Math.ceil((USD[plan] * r.usd) / r.rub / 10) * 10)} ₽`,
};
const BY_LANG = { en: "usd", uz: "uzs", ru: "rub" };
export const CURRENCIES = { usd: "$ USD", uzs: "UZS", rub: "₽ RUB" };

// Валюта, в которой человек хочет видеть цены: выбранная на странице подписки, а без выбора — по языку сайта.
export const currencyOf = (request, lang) => /(?:^|;\s*)cz_cur=(usd|uzs|rub)\b/.exec(request.headers.get("Cookie") || "")?.[1] || BY_LANG[lang];
export const priceText = (plan, cur, r) => money[cur](plan, r);

// Сколько переводить: цена в выбранной валюте и, если карта в другой, сумма для этой карты.
export function amountText(method, plan, cur, r) {
  const card = method === "visa" ? "usd" : "uzs";
  const own = priceText(plan, cur, r);
  return card === cur ? own : `${own} = ${money[card](plan, r)}`;
}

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
