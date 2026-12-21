// Счётчик посетителей и ежедневная сводка владельцу в Telegram (этап M5).
// Ничего здесь не должно ломать и замедлять сайт: всё идёт в фоне (waitUntil) и обёрнуто в try/catch.
// IP и браузер в базу не попадают: хранится только обрезанный хеш за день (см. migrations/0007_visits.sql).
import { getSession, now, sha256hex } from "./core.js";
import { ownerAlertsOn, sendOwner, tashkentToday, tgEscape } from "./telegram.js";

const BOT_UA = /bot|crawl|spider|slurp|preview|monitor|uptime|scan|curl|wget|python|http-?client|headless|lighthouse|java\/|go-http|libwww|fetch|facebookexternalhit/i;
const PAUSE_MS = 10 * 60 * 1000;

// Считаем только настоящие открытия страниц: успешный HTML-ответ на GET от обычного браузера.
export function isPageView(request, response) {
  if (request.method !== "GET" || response.status !== 200) return false;
  if (!(response.headers.get("Content-Type") || "").includes("text/html")) return false;
  const path = new URL(request.url).pathname;
  if (path === "/app" || path.startsWith("/app/") || path.startsWith("/api/")) return false;
  return isHumanBrowser(request);
}

// Не предзагрузка и не бот: общее правило для счётчика сайта и счётчика статей.
function isHumanBrowser(request) {
  const purpose = `${request.headers.get("Purpose") || ""} ${request.headers.get("Sec-Purpose") || ""}`;
  if (/prefetch|prerender/i.test(purpose)) return false;
  const ua = request.headers.get("User-Agent") || "";
  return ua.length >= 10 && !BOT_UA.test(ua);
}

const visitSalt = (env) => env.TELEGRAM_WEBHOOK_SECRET || env.TOTP_KEY || env.ADMIN_EMAIL || "";

let seenDay = "";
const seen = new Set();   // уже записанные сегодня посетители: не дёргаем базу повторно
let brokenUntil = 0;      // если таблицы нет (миграция не применена), на 10 минут перестаём пытаться

export async function countVisit(env, request) {
  if (!env.DB || Date.now() < brokenUntil) return;
  try {
    const day = tashkentToday();
    if (day !== seenDay) { seen.clear(); seenDay = day; }
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const ua = request.headers.get("User-Agent") || "";
    const vid = (await sha256hex(`visit:${visitSalt(env)}:${day}:${ip}:${ua}`)).slice(0, 16);
    if (seen.has(vid)) return;
    if (seen.size > 5000) seen.clear();
    seen.add(vid);
    await env.DB.prepare("INSERT OR IGNORE INTO visits (day, vid) VALUES (?1, ?2)").bind(day, vid).run();
  } catch (_) {
    brokenUntil = Date.now() + PAUSE_MS;
  }
}

// ---------- прочтения статей (этап M9) ----------
// Сколько раз прочитана статья. null = таблицы нет (миграция 0009 не применена): тогда число просто не показывается.
export async function postViews(env, slug) {
  try {
    const row = await env.DB.prepare("SELECT n FROM post_views WHERE slug = ?1").bind(slug).first();
    return row ? row.n : 0;
  } catch (_) {
    return null;
  }
}

let postBrokenUntil = 0;
const POST_PAUSE_MS = 60 * 1000;   // после сбоя счётчик статей молчит минуту (счётчик сайта: 10 минут)

// Один человек за день = одно прочтение статьи. Не считаются боты, предзагрузка и сам админ (он открывает свои статьи).
export async function countPostView(env, request, slug) {
  if (!env.DB || Date.now() < postBrokenUntil || request.method !== "GET" || !isHumanBrowser(request)) return;
  try {
    if (/(?:^|;\s*)(?:__Host-|__Secure-)?sid=/.test(request.headers.get("Cookie") || "")) {
      const s = await getSession(env, request);
      if (s && s.user.admin) return;
    }
    const day = tashkentToday();
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const ua = request.headers.get("User-Agent") || "";
    const vid = (await sha256hex(`post:${visitSalt(env)}:${day}:${slug}:${ip}:${ua}`)).slice(0, 16);
    const [ins] = await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO post_seen (day, slug, vid) VALUES (?1, ?2, ?3)").bind(day, slug, vid),
    ]);
    if (!ins.meta || ins.meta.changes !== 1) return;   // сегодня этот читатель уже засчитан
    await env.DB.prepare(
      "INSERT INTO post_views (slug, n) VALUES (?1, 1) ON CONFLICT(slug) DO UPDATE SET n = n + 1"
    ).bind(slug).run();
  } catch (e) {
    postBrokenUntil = Date.now() + POST_PAUSE_MS;
    console.error("countPostView", e && e.message);
    // Причину сбоя кладём в базу, чтобы её можно было прочитать одним запросом (best effort).
    try {
      await env.DB.prepare(
        "INSERT INTO settings (key, value, updated_at) VALUES ('post_views_error', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?2"
      ).bind(String((e && e.message) || e).slice(0, 300), now()).run();
    } catch (_) { /* не получилось: ничего страшного */ }
  }
}

const shiftDay = (day, delta) => new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86400000).toISOString().slice(0, 10);

async function visitors(env, day) {
  try {
    return (await env.DB.prepare("SELECT count(*) AS n FROM visits WHERE day = ?1").bind(day).first()).n;
  } catch (_) {
    return null; // таблицы нет
  }
}

// Посетители по дням начиная с fromDay: { "2026-12-14": 5, ... }. Если таблицы нет (миграция 0007), вернёт null.
export async function visitorCounts(env, fromDay) {
  try {
    const { results } = await env.DB.prepare("SELECT day, count(*) AS n FROM visits WHERE day >= ?1 GROUP BY day").bind(fromDay).all();
    return Object.fromEntries(results.map((r) => [r.day, r.n]));
  } catch (_) {
    return null;
  }
}

async function digestText(env, today) {
  const day = shiftDay(today, -1);
  const from = Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000) - 5 * 3600; // начало дня по Ташкенту
  const to = from + 86400;
  const r = await env.DB.prepare(
    `SELECT
       (SELECT count(*) FROM audit_log WHERE event IN ('login.ok', 'login.ok.admin') AND ts >= ?1 AND ts < ?2) AS logins,
       (SELECT count(*) FROM audit_log WHERE event = 'login.fail' AND ts >= ?1 AND ts < ?2) AS fails,
       (SELECT count(*) FROM audit_log WHERE event LIKE '%.blocked' AND ts >= ?1 AND ts < ?2) AS blocked,
       (SELECT count(*) FROM users WHERE created_at >= ?1 AND created_at < ?2) AS newUsers,
       (SELECT count(*) FROM messages WHERE created_at >= ?1 AND created_at < ?2) AS msgs,
       (SELECT count(*) FROM messages WHERE is_read = 0) AS unread`
  ).bind(from, to).first();
  const v = await visitors(env, day);
  const v2 = await visitors(env, shiftDay(day, -1));
  const [, m, d] = day.split("-");
  const vis = v === null ? "нет данных (не применена миграция 0007)" : `${v}${v2 ? ` (днём раньше: ${v2})` : ""}`;
  return [
    `<b>Сводка за вчера</b>, ${d}.${m}`,
    `Посетителей: ${tgEscape(vis)}`,
    `Входов: ${r.logins}, неудачных: ${r.fails}, блокировок по лимиту: ${r.blocked}`,
    `Новых пользователей: ${r.newUsers}`,
    `Сообщений из формы: ${r.msgs} (непрочитанных всего: ${r.unread})`,
    "Посетители считаются примерно: уникальные за день, без хранения IP.",
  ].join("\n");
}

let checkedDay = "";
let retryAt = 0;

// Первый запрос нового дня отправляет сводку за вчера. Метка digest_last_day обновляется одним запросом,
// поэтому при одновременных запросах (или нескольких серверах) сводка уходит ровно один раз.
export async function maybeSendDigest(env) {
  const today = tashkentToday();
  if (!env.DB || checkedDay === today || Date.now() < retryAt || !ownerAlertsOn(env)) return;
  checkedDay = today;
  try {
    const claim = await env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('digest_last_day', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?2 WHERE value < ?1"
    ).bind(today, now()).run();
    if (!claim.meta || claim.meta.changes !== 1) return;
    const sent = await sendOwner(env, await digestText(env, today), 5000);
    if (!sent || sent.ok !== true) {
      // Telegram не принял: возвращаем метку, чтобы повторить через 10 минут.
      await env.DB.prepare("UPDATE settings SET value = ?1 WHERE key = 'digest_last_day' AND value = ?2").bind(shiftDay(today, -1), today).run();
      checkedDay = "";
      retryAt = Date.now() + PAUSE_MS;
      return;
    }
    try { await env.DB.prepare("DELETE FROM visits WHERE day < ?1").bind(shiftDay(today, -90)).run(); } catch (_) { /* таблицы нет */ }
    try { await env.DB.prepare("DELETE FROM post_seen WHERE day < ?1").bind(shiftDay(today, -2)).run(); } catch (_) { /* таблицы нет */ }
  } catch (_) {
    checkedDay = "";
    retryAt = Date.now() + PAUSE_MS;
  }
}
