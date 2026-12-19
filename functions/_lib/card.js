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

export const requestText = (r) => `💳 Заявка на подписку №${r.id}\nАккаунт: ${tgEscape(r.username || r.email)}\nТариф: ${r.plan}, ${tgEscape(r.amount)} (${r.method})\n\nПроверь поступление в банке, потом жми: квитанцию легко подделать.`;
const buttons = (id) => ({ inline_keyboard: [[{ text: "✅ Открыть доступ", callback_data: `card:ok:${id}` }, { text: "❌ Отклонить", callback_data: `card:no:${id}` }]] });

// Фото квитанции владельцу с кнопками. Возвращает номер файла в Telegram или null, если не отправилось.
export async function sendReceipt(env, bytes, caption, id) {
  const form = new FormData();
  form.set("chat_id", String(env.OWNER_CHAT_ID));
  form.set("caption", caption);
  form.set("parse_mode", "HTML");
  form.set("reply_markup", JSON.stringify(buttons(id)));
  form.set("photo", new Blob([bytes], { type: "image/jpeg" }), "receipt.jpg");
  try {
    const base = String(env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/$/, "");
    const res = await (await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, { method: "POST", body: form, signal: AbortSignal.timeout(15000) })).json();
    return res?.ok ? res.result?.photo?.at(-1)?.file_id || null : null;
  } catch (_) { return null; }
}

// /pending: заявки по картам, которые ждут решения, с квитанцией и теми же кнопками.
export async function pending(env) {
  const { results } = await env.DB.prepare(
    "SELECT r.id, r.plan, r.method, r.amount, r.paid_note, u.email, u.username FROM card_requests r JOIN users u ON u.id = r.user_id WHERE r.status = 'new' ORDER BY r.id LIMIT 10"
  ).all();
  if (!results.length) return tgApi(env, "sendMessage", { chat_id: env.OWNER_CHAT_ID, text: "Нерешённых заявок нет." });
  for (const r of results) {
    await tgApi(env, "sendPhoto", { chat_id: env.OWNER_CHAT_ID, photo: r.paid_note, caption: requestText(r), parse_mode: "HTML", reply_markup: buttons(r.id) });
  }
}

// /subs: у кого сейчас действует подписка, до какого числа (по Ташкенту) и чем оплачена.
export async function subs(env, now = Math.floor(Date.now() / 1000)) {
  const { results } = await env.DB.prepare(
    `SELECT u.username, u.email, p.until, p.charge_id FROM payments p JOIN users u ON u.id = p.user_id
     WHERE p.until > ?1 AND p.until = (SELECT MAX(until) FROM payments WHERE user_id = p.user_id) ORDER BY p.until LIMIT 50`
  ).bind(now).all();
  if (!results.length) return "Активных подписок нет.";
  const how = (id) => (id.startsWith("card:") ? "карта" : id.startsWith("gift:") ? "выдана вручную" : "Stars");
  const lines = results.map((r) => `${tgEscape(r.username || r.email)} — до ${new Date((r.until + 5 * 3600) * 1000).toISOString().slice(0, 10)} (${how(r.charge_id)})`);
  return `Активные подписки: ${results.length}\n\n${lines.join("\n")}`;
}

// Команда владельца /grant <никнейм> <1|3|6|12>: выдать подписку вручную.
export async function grant(env, args, charge) {
  const [nick = "", months = ""] = args;
  const plan = { 1: "m1", 3: "m3", 6: "m6", 12: "y1" }[months];
  if (!nick || !plan) return "Пиши так: /grant никнейм 1 (или 3, 6, 12 месяцев)";
  const user = await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(nick.replace(/^@/, "").toLowerCase()).first();
  if (!user) return "Такого никнейма нет.";
  const fresh = await addPayment(env, { charge: `gift:${charge}`, uid: user.id, plan, stars: 0, tgUser: 0, at: Math.floor(Date.now() / 1000) });
  return fresh ? `✅ Подписка на ${months} мес. выдана: ${tgEscape(nick)}` : "Уже выдано.";
}

// Кнопки «Открыть доступ» / «Отклонить». Вызывается только из webhook владельца (он уже проверил, кто нажал).
export async function onCardButton({ env }, cq) {
  const m = /^card:(ok|no):([1-9]\d{0,14})$/.exec(String(cq.data || ""));
  if (!m) return false;
  const [, act, id] = m;
  const answer = (text) => tgApi(env, "answerCallbackQuery", { callback_query_id: cq.id, text });
  const row = await env.DB.prepare("SELECT user_id, plan, status FROM card_requests WHERE id = ?1").bind(Number(id)).first();
  // отклонённую по ошибке заявку можно открыть той же кнопкой
  if (!row || !(row.status === "new" || (row.status === "no" && act === "ok"))) {
    await answer("Заявка уже обработана.");
    return true;
  }
  const at = Math.floor(Date.now() / 1000);
  // сначала доступ, потом отметка: повторное нажатие после сбоя не продлит срок дважды
  if (act === "ok") await addPayment(env, { charge: `card:${id}`, uid: row.user_id, plan: row.plan, stars: 0, tgUser: 0, at });
  await env.DB.prepare("UPDATE card_requests SET status = ?2, decided_at = ?3 WHERE id = ?1").bind(Number(id), act, at).run();
  const done = act === "ok" ? "✅ Доступ открыт" : "❌ Отклонено";
  await answer(done);
  const undo = act === "no" ? { reply_markup: { inline_keyboard: [[{ text: "↩️ Всё-таки открыть", callback_data: `card:ok:${id}` }]] } } : {};
  // у сообщения с квитанцией меняется подпись, а не текст
  const [method, field, was] = cq.message.photo ? ["editMessageCaption", "caption", cq.message.caption] : ["editMessageText", "text", cq.message.text];
  await tgApi(env, method, { chat_id: cq.message.chat.id, message_id: cq.message.message_id, [field]: `${tgEscape(was || "")}\n\n${done}`, parse_mode: "HTML", ...undo });
  return true;
}
