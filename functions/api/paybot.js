// POST /api/paybot — webhook платёжного бота. Управлять сайтом через него нельзя: он только принимает
// оплату Stars и отвечает на /start, /terms и /paysupport.
import { allow, fail, json, readJson, safeEqual } from "../_lib/core.js";
import { addPayment, parsePayload, payOn, PLANS } from "../_lib/pay.js";
import { ownerAlertsOn, tgApi, tgEscape } from "../_lib/telegram.js";

const ok = () => json({ ok: true });
const enc = new TextEncoder();

const TEXT = {
  start: {
    ru: "Это бот оплаты CyberZen Академии. Тариф выбирается на сайте: {site}/obuna\n/terms — правила\n/paysupport — вопрос по оплате",
    uz: "Bu CyberZen Akademiyasi tölov boti. Tarif saytda tanlanadi: {site}/obuna\n/terms — qoidalar\n/paysupport — tölov böyiça savol",
    en: "This is the CyberZen Academy payment bot. Choose a plan on the site: {site}/obuna\n/terms — rules\n/paysupport — payment question",
  },
  terms: {
    ru: "Подписка открывает платные уроки на выбранный срок. Оплата не возвращается. Правила: {site}/terms#subscription",
    uz: "Obuna tanlangan muddatga pullik darslarni oçadi. Tölov qaytarilmaydi. Qoidalar: {site}/terms#subscription",
    en: "A subscription opens paid lessons for the chosen period. Payments are not refunded. Rules: {site}/terms#subscription",
  },
  ask: {
    ru: "Напиши одним сообщением: /paysupport и что случилось (почта аккаунта, когда платил).",
    uz: "Bitta xabarda yozing: /paysupport va nima bölgani (akkaunt poçtasi, qaçon tölaganingiz).",
    en: "Send one message: /paysupport followed by what happened (account email, when you paid).",
  },
  sent: { ru: "Передал. Ответим в Telegram или на почту.", uz: "Yetkazdim. Telegram yoki poçta orqali javob beramiz.", en: "Forwarded. We will reply in Telegram or by email." },
  paid: { ru: "Оплата получена, доступ открыт. Обнови страницу: {site}/obuna", uz: "Tölov qabul qilindi, kiriş oçildi. Sahifani yangilang: {site}/obuna", en: "Payment received, access is open. Reload the page: {site}/obuna" },
  bad: { ru: "Счёт устарел. Открой тариф на сайте ещё раз.", uz: "Hisob eskirgan. Tarifni saytdan qayta oçing.", en: "This invoice is out of date. Open the plan on the site again." },
};

export async function onRequestPost({ request, env }) {
  if (!payOn(env)) return fail("not_found", 404);
  const got = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!safeEqual(enc.encode(got), enc.encode(String(env.PAY_WEBHOOK_SECRET)))) return fail("unauthorized", 401);
  const update = await readJson(request, 100000);
  if (!update) return ok();

  const site = String(env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/$/, "");
  const bot = { ...env, TELEGRAM_BOT_TOKEN: env.PAY_BOT_TOKEN };
  const lang = (from) => (["ru", "uz"].includes(from?.language_code) ? from.language_code : "en");
  const t = (key, from) => TEXT[key][lang(from)].replace("{site}", site);
  const say = (chat, text) => tgApi(bot, "sendMessage", { chat_id: chat, text, disable_web_page_preview: true });
  const tellOwner = (text) => (ownerAlertsOn(env) ? tgApi(env, "sendMessage", { chat_id: env.OWNER_CHAT_ID, text, parse_mode: "HTML" }) : null);

  // Telegram спрашивает перед списанием: счёт настоящий, сумма та же, аккаунт существует.
  const q = update.pre_checkout_query;
  if (q) {
    const p = parsePayload(q.invoice_payload);
    const good = !!p && q.currency === "XTR" && q.total_amount === PLANS[p.plan].stars
      && !!(await env.DB.prepare("SELECT id FROM users WHERE id = ?1").bind(p.uid).first());
    await tgApi(bot, "answerPreCheckoutQuery", { pre_checkout_query_id: q.id, ok: good, ...(good ? {} : { error_message: t("bad", q.from) }) });
    return ok();
  }

  const m = update.message;
  if (!m || m.chat?.type !== "private" || !m.from) return ok();

  const pay = m.successful_payment;
  if (pay) {
    const p = parsePayload(pay.invoice_payload);
    if (!p || pay.currency !== "XTR" || !pay.telegram_payment_charge_id) return ok();
    // ошибка базы даёт 500: Telegram пришлёт уведомление ещё раз и оплата не потеряется
    const fresh = await addPayment(env, { charge: pay.telegram_payment_charge_id, uid: p.uid, plan: p.plan, stars: pay.total_amount, tgUser: m.from.id, at: Math.floor(Date.now() / 1000) });
    if (fresh) {
      await say(m.chat.id, t("paid", m.from));
      await tellOwner(`⭐ Оплата подписки: ${Number(pay.total_amount)} Stars, тариф ${p.plan}, аккаунт №${p.uid}`);
    }
    return ok();
  }

  if (!(await allow(env, `paybot:${m.from.id}`, 10, 600))) return ok();
  const [first = "", ...rest] = String(m.text || "").trim().split(/\s+/);
  const cmd = first.split("@")[0].toLowerCase();
  if (cmd === "/terms") await say(m.chat.id, t("terms", m.from));
  else if (cmd === "/paysupport" && rest.length) {
    const who = m.from.username ? `@${m.from.username}` : `id ${m.from.id}`;
    await tellOwner(`💬 Вопрос по оплате от ${tgEscape(who)}:\n${tgEscape(rest.join(" ").slice(0, 1000))}`);
    await say(m.chat.id, t("sent", m.from));
  } else if (cmd === "/paysupport") await say(m.chat.id, t("ask", m.from));
  else await say(m.chat.id, t("start", m.from));
  return ok();
}
