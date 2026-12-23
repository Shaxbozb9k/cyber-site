// Подписка на академию за Telegram Stars. Отдельный платёжный бот: PAY_BOT_TOKEN и PAY_WEBHOOK_SECRET
// задаются в панели Cloudflare. Пока их нет, оплата выключена и бесплатные сейчас уроки остаются открытыми.
export const PLANS = {
  m1: { stars: 500, days: 30 },
  m3: { stars: 1400, days: 90 },
  m6: { stars: 2700, days: 180 },
  y1: { stars: 5000, days: 365 },
};

export const payOn = (env) => !!(env.PAY_BOT_TOKEN && env.PAY_WEBHOOK_SECRET);

// Red team платный всегда. Blue team (кроме фундамента b1) — только когда оплата включена.
// r2-1 — пробный урок с веб-лабораторией: бесплатный.
export const paidLesson = (env, slug) => (slug !== "r2-1" && /^r\d/.test(slug)) || (payOn(env) && /^b[2-9]/.test(slug));

// Временно: уроки Red и Blue открыты всем вошедшим без подписки. Экзамен остаётся по подписке.
// Вернуть оплату: переменная TRACKS_PAID=1 в панели Cloudflare.
export const tracksFree = (env) => env.TRACKS_PAID !== "1";

// Номер аккаунта и тариф зашиты в счёт сервером: покупатель их изменить не может.
export const invoicePayload = (uid, plan) => `sub:${uid}:${plan}`;
export function parsePayload(text) {
  const m = /^sub:([1-9]\d{0,14}):(m1|m3|m6|y1)$/.exec(String(text || ""));
  return m ? { uid: Number(m[1]), plan: m[2] } : null;
}

// До какого времени (секунды) действует подписка; 0 — нет.
export async function paidUntil(env, uid) {
  if (!uid) return 0;
  try {
    const row = await env.DB.prepare("SELECT MAX(until) AS until FROM payments WHERE user_id = ?1").bind(uid).first();
    return Number(row?.until) || 0;
  } catch (_) { return 0; /* таблицы ещё нет */ }
}

// Записать оплату. Новый срок прибавляется к оставшемуся. Повтор того же платежа ничего не меняет.
export async function addPayment(env, { charge, uid, plan, stars, tgUser, at }) {
  const r = await env.DB.prepare(
    `INSERT OR IGNORE INTO payments (charge_id, user_id, plan, stars, tg_user_id, paid_at, until)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, MAX(COALESCE((SELECT MAX(until) FROM payments WHERE user_id = ?2), 0), ?6) + ?7)`
  ).bind(charge, uid, plan, stars, tgUser, at, PLANS[plan].days * 86400).run();
  return !!r.meta.changes;
}
