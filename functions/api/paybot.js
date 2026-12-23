// POST /api/paybot — webhook платёжного бота. Управлять сайтом через него нельзя: он только принимает
// оплату Stars, показывает меню под картинкой и передаёт владельцу вопросы по оплате.
import { allow, fail, json, readJson, safeEqual } from "../_lib/core.js";
import { addPayment, invoicePayload, parsePayload, payOn, PLANS, allFree } from "../_lib/pay.js";
import { ownerAlertsOn, tgApi, tgEscape } from "../_lib/telegram.js";

const ok = () => json({ ok: true });
const enc = new TextEncoder();
const UPDATES = ["message", "pre_checkout_query", "callback_query"];

const FREE_TEXT = {
  ru: "Сейчас всё на CyberZen бесплатно, платить не нужно.",
  uz: "Hozir CyberZen-da hammasi bepul, töloviz kerak emas.",
  en: "Everything on CyberZen is free right now, no payment needed.",
};
const CHOOSE ="Выбери язык / Tilni tanlang / Choose a language";
const LANG_KEYS = [[
  { text: "🇷🇺 Русский", callback_data: "lang:ru" },
  { text: "🇺🇿 Oʻzbekcha", callback_data: "lang:uz" },
  { text: "🇬🇧 English", callback_data: "lang:en" },
]];

const MENU = {
  ru: { plans: "💳 Тарифы", terms: "📜 Правила", support: "💬 Поддержка", lang: "🌐 Язык", read: "Читать правила", back: "← Назад" },
  uz: { plans: "💳 Tariflar", terms: "📜 Qoidalar", support: "💬 Yordam", lang: "🌐 Til", read: "Qoidalarni öqiş", back: "← Orqaga" },
  en: { plans: "💳 Plans", terms: "📜 Rules", support: "💬 Support", lang: "🌐 Language", read: "Read the rules", back: "← Back" },
};

const PERIOD = {
  ru: { m1: "1 месяц", m3: "3 месяца", m6: "6 месяцев", y1: "12 месяцев" },
  uz: { m1: "1 oy", m3: "3 oy", m6: "6 oy", y1: "12 oy" },
  en: { m1: "1 month", m3: "3 months", m6: "6 months", y1: "12 months" },
};

const TEXT = {
  start: {
    ru: "CyberZen Payments. Здесь оплачивается подписка.",
    uz: "CyberZen Payments. Obuna şu yerda tölanadi.",
    en: "CyberZen Payments. Subscriptions are paid here.",
  },
  plans: {
    ru: "Выбери срок подписки. Нужен аккаунт на cyberzen.uz: после выбора напиши свой никнейм.",
    uz: "Obuna muddatini tanlang. cyberzen.uz da akkaunt kerak: tanlagandan keyin nikneymingizni yozing.",
    en: "Choose a period. You need an account on cyberzen.uz: after choosing, send your nickname.",
  },
  nick: {
    ru: "Напиши ответом на это сообщение свой никнейм на cyberzen.uz. Срок: {plan}",
    uz: "Şu xabarga javob qilib cyberzen.uz dagi nikneymingizni yozing. Muddat: {plan}",
    en: "Reply to this message with your cyberzen.uz nickname. Period: {plan}",
  },
  noNick: {
    ru: "Такого никнейма на сайте нет. Проверь его в разделе «Аккаунт» и попробуй ещё раз.",
    uz: "Saytda bunday nikneym yöq. Uni «Akkaunt» bölimida tekşirib, qayta urinib köring.",
    en: "There is no such nickname on the site. Check it in your account and try again.",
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

// Просьба прислать никнейм. Тариф читается из самого текста просьбы, поэтому ничего запоминать не нужно.
const nickPrompt = (l, plan) => TEXT.nick[l].replace("{plan}", PERIOD[l][plan]);
function promptPlan(text) {
  for (const l of Object.keys(PERIOD)) for (const plan of Object.keys(PLANS)) if (nickPrompt(l, plan) === text) return plan;
  return null;
}

// Выбранный язык, а пока его нет — язык Telegram. Без таблицы бот работает как раньше.
async function userLang(env, from) {
  try {
    const row = await env.DB.prepare("SELECT lang FROM paybot_lang WHERE tg_user_id = ?1").bind(from.id).first();
    if (["ru", "uz", "en"].includes(row?.lang)) return row.lang;
  } catch (_) { /* таблицы ещё нет */ }
  return ["ru", "uz"].includes(from?.language_code) ? from.language_code : "en";
}

// Экран под картинкой: подпись и кнопки.
function screen(name, l, site) {
  const m = MENU[l];
  const back = [{ text: m.back, callback_data: "home" }];
  if (name === "plans") return [TEXT.plans[l], [...Object.entries(PLANS).map(([id, p]) => [{ text: `${PERIOD[l][id]} — ${p.stars} ⭐`, callback_data: `buy:${id}` }]), back]];
  if (name === "terms") return [TEXT.terms[l], [[{ text: m.read, url: `${site}/terms#subscription` }], back]];
  if (name === "lang") return [CHOOSE, LANG_KEYS];
  return [TEXT.start[l], [
    [{ text: m.plans, callback_data: "plans" }, { text: m.terms, callback_data: "terms" }],
    [{ text: m.support, callback_data: "support" }, { text: m.lang, callback_data: "lang" }],
  ]];
}

export async function onRequestPost({ request, env }) {
  if (!payOn(env)) return fail("not_found", 404);
  const got = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!safeEqual(enc.encode(got), enc.encode(String(env.PAY_WEBHOOK_SECRET)))) return fail("unauthorized", 401);
  const update = await readJson(request, 100000);
  if (!update) return ok();

  const here = new URL(request.url);
  const site = String(env.SITE_ORIGIN || here.origin).replace(/\/$/, "");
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
    // пока всё бесплатно, деньги не списываются даже по старому счёту
    const error = allFree(env) ? FREE_TEXT[await userLang(env, q.from)] : good ? null : await t("bad", q.from);
    await tgApi(bot, "answerPreCheckoutQuery", { pre_checkout_query_id: q.id, ok: !error, ...(error ? { error_message: error } : {}) });
    return ok();
  }

  // Нажатие кнопки под картинкой: меняется подпись того же сообщения.
  const cq = update.callback_query;
  if (cq) {
    await tgApi(bot, "answerCallbackQuery", { callback_query_id: cq.id });
    const msg = cq.message;
    if (!msg || msg.chat?.type !== "private" || !cq.from || !(await allow(env, `paybot:${cq.from.id}`, 60, 600))) return ok();
    let name = String(cq.data || "");
    const chosen = /^lang:(ru|uz|en)$/.exec(name)?.[1];
    if (chosen) {
      try {
        await env.DB.prepare("INSERT INTO paybot_lang (tg_user_id, lang) VALUES (?1, ?2) ON CONFLICT(tg_user_id) DO UPDATE SET lang = ?2").bind(cq.from.id, chosen).run();
      } catch (e) { console.error("paybot_lang", e?.message); }
      name = "home";
    }
    const l = chosen || (await userLang(env, cq.from));
    if (allFree(env) && name !== "support") {
      await say(msg.chat.id, FREE_TEXT[l]);
      return ok();
    }
    const buy = /^buy:(m1|m3|m6|y1)$/.exec(name)?.[1];
    if (buy) {
      await say(msg.chat.id, nickPrompt(l, buy), { reply_markup: { force_reply: true } });
      return ok();
    }
    if (name === "support") {
      await say(msg.chat.id, TEXT.ask[l], { reply_markup: { force_reply: true } });
      return ok();
    }
    const [text, inline_keyboard] = screen(name, l, site);
    const where = { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard } };
    if (msg.photo) await tgApi(bot, "editMessageCaption", { ...where, caption: text });
    else await tgApi(bot, "editMessageText", { ...where, text });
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
  const asked = text && !text.startsWith("/") && Object.values(TEXT.ask).includes(m.reply_to_message?.text);
  const complaint = asked ? text : cmd === "/paysupport" ? rest.join(" ") : "";
  if (complaint) {
    const who = m.from.username ? `@${m.from.username}` : `id ${m.from.id}`;
    await tellOwner(`💬 Вопрос по оплате от ${tgEscape(who)}:\n${tgEscape(complaint.slice(0, 1000))}`);
    await say(m.chat.id, await t("sent", m.from));
    return ok();
  }
  const l = await userLang(env, m.from);
  if (allFree(env)) {
    await say(m.chat.id, FREE_TEXT[l]);
    return ok();
  }
  // ответ с никнеймом: находим аккаунт и присылаем счёт в Stars прямо сюда
  const plan = text && !text.startsWith("/") ? promptPlan(m.reply_to_message?.text) : null;
  if (plan) {
    const nick = text.replace(/^@/, "").toLowerCase().slice(0, 40);
    const user = await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(nick).first();
    if (!user) {
      await say(m.chat.id, TEXT.noNick[l]);
      await say(m.chat.id, nickPrompt(l, plan), { reply_markup: { force_reply: true } });
      return ok();
    }
    await tgApi(bot, "sendInvoice", {
      chat_id: m.chat.id, title: "CyberZen Academy", description: `${PERIOD[l][plan]} · ${nick}`,
      payload: invoicePayload(user.id, plan), currency: "XTR", prices: [{ label: PERIOD[l][plan], amount: PLANS[plan].stars }],
    });
    return ok();
  }
  if (cmd === "/paysupport") await say(m.chat.id, TEXT.ask[l], { reply_markup: { force_reply: true } });
  else {
    // кнопки под картинкой приходят только если webhook подписан на них: подписываемся сами, токен вводить не нужно
    if (cmd === "/start") await tgApi(bot, "setWebhook", { url: `${here.origin}${here.pathname}`, secret_token: env.PAY_WEBHOOK_SECRET, allowed_updates: UPDATES });
    // убрать старую клавиатуру внизу чата: это можно только сообщением, которое тут же удаляется
    const tmp = await say(m.chat.id, "…", { reply_markup: { remove_keyboard: true } });
    if (tmp?.result?.message_id) await tgApi(bot, "deleteMessage", { chat_id: m.chat.id, message_id: tmp.result.message_id });
    const [caption, inline_keyboard] = screen(cmd === "/start" || cmd === "/language" ? "lang" : cmd === "/terms" ? "terms" : "home", l, site);
    const reply_markup = { inline_keyboard };
    const res = await tgApi(bot, "sendPhoto", { chat_id: m.chat.id, photo: `${site}/assets/img/paybot.png`, caption, reply_markup });
    if (!res?.ok) await say(m.chat.id, caption, { reply_markup }); // картинка не загрузилась: меню всё равно приходит
  }
  return ok();
}
