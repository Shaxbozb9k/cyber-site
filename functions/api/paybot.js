// POST /api/paybot — webhook платёжного бота. Управлять сайтом через него нельзя: он только принимает
// оплату Stars и отвечает на /start, /terms и /paysupport.
import { allow, fail, json, readJson, safeEqual } from "../_lib/core.js";
import { addPayment, parsePayload, payOn, PLANS } from "../_lib/pay.js";
import { ownerAlertsOn, tgApi, tgEscape } from "../_lib/telegram.js";

const ok = () => json({ ok: true });
const enc = new TextEncoder();

// Кнопки обычной клавиатуры: нажатие приходит простым сообщением, webhook перенастраивать не нужно.
const LANGS = { "🇷🇺 Русский": "ru", "🇺🇿 Oʻzbekcha": "uz", "🇬🇧 English": "en" };
const CHOOSE = "Выбери язык / Tilni tanlang / Choose a language";

// Выбранный язык, а пока его нет — язык Telegram. Без таблицы бот работает как раньше.
async function userLang(env, from) {
  try {
    const row = await env.DB.prepare("SELECT lang FROM paybot_lang WHERE tg_user_id = ?1").bind(from.id).first();
    if (["ru", "uz", "en"].includes(row?.lang)) return row.lang;
  } catch (_) { /* таблицы ещё нет */ }
  return ["ru", "uz"].includes(from.language_code) ? from.language_code : "en";
}

// Подписи кнопок меню и ссылок под сообщениями.
const MENU = {
  ru: { plans: "💳 Тарифы", terms: "📜 Правила", support: "💬 Поддержка", lang: "🌐 Язык", open: "Открыть тарифы", read: "Читать правила" },
  uz: { plans: "💳 Tariflar", terms: "📜 Qoidalar", support: "💬 Yordam", lang: "🌐 Til", open: "Tariflarni oçiş", read: "Qoidalarni öqiş" },
  en: { plans: "💳 Plans", terms: "📜 Rules", support: "💬 Support", lang: "🌐 Language", open: "Open plans", read: "Read the rules" },
};
const menu = (l) => ({ keyboard: [[{ text: MENU[l].plans }, { text: MENU[l].terms }], [{ text: MENU[l].support }, { text: MENU[l].lang }]], resize_keyboard: true });
// какую кнопку нажали (на любом языке: клавиатура могла остаться от прошлого выбора)
const pressed = (text) => Object.keys(MENU.ru).find((k) => Object.values(MENU).some((m) => m[k] === text));

const TEXT = {
  start: {
    ru: "CyberZen Академия. Здесь оплачивается подписка: выбери кнопку внизу.",
    uz: "CyberZen Akademiyasi. Obuna şu yerda tölanadi: pastdagi tugmani tanlang.",
    en: "CyberZen Academy. Subscriptions are paid here: pick a button below.",
  },
  plans: {
    ru: "Подписка на Blue team и Red team\n\n1 месяц — 500 ⭐\n3 месяца — 1000 ⭐\n12 месяцев — 3500 ⭐\n\nОплата начинается на сайте: так доступ открывается на твой аккаунт.",
    uz: "Blue team va Red team obunasi\n\n1 oy — 500 ⭐\n3 oy — 1000 ⭐\n12 oy — 3500 ⭐\n\nTölov saytdan boşlanadi: şunda kiriş akkauntingizga oçiladi.",
    en: "Blue team and Red team subscription\n\n1 month — 500 ⭐\n3 months — 1000 ⭐\n12 months — 3500 ⭐\n\nPayment starts on the site, so access opens on your account.",
  },
  terms: {
    ru: "Подписка открывает платные уроки на выбранный срок. Оплата не возвращается.",
    uz: "Obuna tanlangan muddatga pullik darslarni oçadi. Tölov qaytarilmaydi.",
    en: "A subscription opens paid lessons for the chosen period. Payments are not refunded.",
  },
  ask: {
    ru: "Напиши ответом на это сообщение, что случилось: почта аккаунта и когда платил.",
    uz: "Şu xabarga javob qilib yozing: akkaunt poçtasi va qaçon tölaganingiz.",
    en: "Reply to this message: your account email and when you paid.",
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
  const t = async (key, from) => TEXT[key][await userLang(env, from)].replace("{site}", site);
  const say = (chat, text, extra = {}) => tgApi(bot, "sendMessage", { chat_id: chat, text, disable_web_page_preview: true, ...extra });
  const tellOwner = (text) => (ownerAlertsOn(env) ? tgApi(env, "sendMessage", { chat_id: env.OWNER_CHAT_ID, text, parse_mode: "HTML" }) : null);

  // Telegram спрашивает перед списанием: счёт настоящий, сумма та же, аккаунт существует.
  const q = update.pre_checkout_query;
  if (q) {
    const p = parsePayload(q.invoice_payload);
    const good = !!p && q.currency === "XTR" && q.total_amount === PLANS[p.plan].stars
      && !!(await env.DB.prepare("SELECT id FROM users WHERE id = ?1").bind(p.uid).first());
    await tgApi(bot, "answerPreCheckoutQuery", { pre_checkout_query_id: q.id, ok: good, ...(good ? {} : { error_message: await t("bad", q.from) }) });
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
      await say(m.chat.id, await t("paid", m.from));
      await tellOwner(`⭐ Оплата подписки: ${Number(pay.total_amount)} Stars, тариф ${p.plan}, аккаунт №${p.uid}`);
    }
    return ok();
  }

  if (!(await allow(env, `paybot:${m.from.id}`, 30, 600))) return ok();
  const text = String(m.text || "").trim();
  const [first = "", ...rest] = text.split(/\s+/);
  const cmd = first.split("@")[0].toLowerCase();
  const button = pressed(text);
  const chosen = LANGS[text];
  const link = (label, url) => ({ reply_markup: { inline_keyboard: [[{ text: label, url }]] } });
  const forward = async (body) => {
    const who = m.from.username ? `@${m.from.username}` : `id ${m.from.id}`;
    await tellOwner(`💬 Вопрос по оплате от ${tgEscape(who)}:\n${tgEscape(body.slice(0, 1000))}`);
    await say(m.chat.id, await t("sent", m.from));
  };

  if (chosen) {
    try {
      await env.DB.prepare("INSERT INTO paybot_lang (tg_user_id, lang) VALUES (?1, ?2) ON CONFLICT(tg_user_id) DO UPDATE SET lang = ?2").bind(m.from.id, chosen).run();
    } catch (e) { console.error("paybot_lang", e?.message); }
    await say(m.chat.id, TEXT.start[chosen], { reply_markup: menu(chosen) });
    return ok();
  }
  // ответ на просьбу описать проблему
  if (text && !button && !text.startsWith("/") && Object.values(TEXT.ask).includes(m.reply_to_message?.text)) {
    await forward(text);
    return ok();
  }
  const l = await userLang(env, m.from);
  if (cmd === "/start" || cmd === "/language" || button === "lang") {
    const choose = { reply_markup: { keyboard: [Object.keys(LANGS).map((x) => ({ text: x }))], resize_keyboard: true, one_time_keyboard: true } };
    const res = await tgApi(bot, "sendPhoto", { chat_id: m.chat.id, photo: `${site}/assets/img/paybot.jpg`, caption: CHOOSE, ...choose });
    if (!res?.ok) await say(m.chat.id, CHOOSE, choose); // картинка не загрузилась: вопрос всё равно задаётся
  } else if (button === "plans") await say(m.chat.id, TEXT.plans[l], link(MENU[l].open, `${site}/obuna`));
  else if (cmd === "/terms" || button === "terms") await say(m.chat.id, TEXT.terms[l], link(MENU[l].read, `${site}/terms#subscription`));
  else if (cmd === "/paysupport" && rest.length) await forward(rest.join(" "));
  else if (cmd === "/paysupport" || button === "support") await say(m.chat.id, TEXT.ask[l], { reply_markup: { force_reply: true } });
  else await say(m.chat.id, TEXT.start[l], { reply_markup: menu(l) });
  return ok();
}
