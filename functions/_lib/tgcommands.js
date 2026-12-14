// Команды бота только для чтения (этап M3): /stats, /posts, /messages, /user.
// Ничего не меняют в базе. Почта показывается только с маской, IP здесь не выводится вовсе.
import { cleanEmail, isAdmin, now, withBlockedColumn } from "./core.js";
import { VISIBLE_POST } from "./render.js";
import { adminLockedUntil } from "./tglogin.js";
import { fmtTime, maskEmail, tashkentToday, tgEscape } from "./telegram.js";

const DAY = 86400;
const e = tgEscape;
const cut = (s, n) => {
  const a = Array.from(String(s ?? ""));
  return a.length <= n ? a.join("") : a.slice(0, n - 1).join("").trimEnd() + "…";
};
const isoDay = (unixSec) => new Date((unixSec + 5 * 3600) * 1000).toISOString().slice(0, 10);

export const COMMANDS = new Set(["/stats", "/posts", "/messages", "/user"]);

export async function runCommand({ env, say }, cmd, arg) {
  const text = await ({ "/stats": stats, "/posts": posts, "/messages": messages, "/user": user }[cmd])(env, arg);
  return say(String(text).slice(0, 3900));
}

// Числа для /stats и для мини-приложения (одни и те же запросы, без копий).
export async function siteStats(env) {
  const since = now() - DAY;
  const r = await env.DB.prepare(
    `SELECT
       (SELECT count(*) FROM users) AS users,
       (SELECT count(*) FROM users WHERE email_verified = 1) AS verified,
       (SELECT count(*) FROM users WHERE created_at > ?1) AS new24,
       (SELECT count(*) FROM audit_log WHERE event IN ('login.ok', 'login.ok.admin') AND ts > ?1) AS logins,
       (SELECT count(*) FROM audit_log WHERE event = 'login.fail' AND ts > ?1) AS fails,
       (SELECT count(*) FROM audit_log WHERE event LIKE '%.blocked' AND ts > ?1) AS blocked,
       (SELECT count(*) FROM posts WHERE ${VISIBLE_POST}) AS pub,
       (SELECT count(*) FROM posts WHERE published = 1 AND post_date > date('now', '+5 hours')) AS sched,
       (SELECT count(*) FROM posts WHERE published = 0) AS drafts,
       (SELECT count(*) FROM messages WHERE is_read = 0) AS unread`
  ).bind(since).first();
  return r;
}

async function stats(env) {
  const r = await siteStats(env);
  const lock = await adminLockedUntil(env);
  return [
    "<b>Статус сайта</b>",
    ...(lock ? [`🔒 Вход админа закрыт до ${fmtTime(lock)} (Ташкент). Открыть: /unlock`] : []),
    `Пользователей: ${r.users} (подтвердили почту: ${r.verified}, новых за сутки: ${r.new24})`,
    `За 24 часа: входов ${r.logins}, неудачных ${r.fails}, блокировок по лимиту ${r.blocked}`,
    `Статьи: опубликовано ${r.pub}, запланировано ${r.sched}, черновиков ${r.drafts}`,
    `Непрочитанных сообщений: ${r.unread}`,
  ].join("\n");
}

async function posts(env) {
  const today = tashkentToday();
  const { results } = await env.DB.prepare("SELECT slug, title, post_date, published FROM posts ORDER BY post_date DESC, id DESC LIMIT 10").all();
  if (!results.length) return "Статей пока нет.";
  const lines = results.map((p) => {
    const st = !p.published ? "черновик" : p.post_date > today ? "запланирована" : "опубликована";
    return `${e(p.post_date)} · ${st}\n${e(cut(p.title, 80))}\n<code>${e(p.slug)}</code>`;
  });
  return `<b>Последние статьи</b>\n\n${lines.join("\n\n")}`;
}

async function messages(env) {
  const total = (await env.DB.prepare("SELECT count(*) AS n FROM messages WHERE is_read = 0").first()).n;
  if (!total) return "Непрочитанных сообщений нет.";
  const { results } = await env.DB.prepare("SELECT name, email, body, created_at FROM messages WHERE is_read = 0 ORDER BY created_at DESC LIMIT 5").all();
  const lines = results.map((m) => `${fmtTime(m.created_at)} · ${e(cut(m.name, 60))} (${e(maskEmail(m.email))})\n${e(cut(String(m.body).replace(/\s+/g, " "), 400))}`);
  return `<b>Непрочитанные сообщения: ${total}</b> (последние ${results.length})\nОни останутся непрочитанными, пока ты не откроешь их в админке.\n\n${lines.join("\n\n")}`;
}

async function user(env, arg) {
  const email = cleanEmail(arg);
  if (!email) return "Укажи почту: <code>/user имя@почта.com</code>";
  // blocked_at есть только после миграции 0006; до неё карточка работает без этого поля.
  const u = await withBlockedColumn((has) => env.DB.prepare(
    `SELECT id, email, email_verified, created_at, username${has ? ", blocked_at" : ""} FROM users WHERE email = ?1`
  ).bind(email).first());
  if (!u) return "Такого пользователя нет.";
  const r = await env.DB.prepare(
    `SELECT
       (SELECT max(ts) FROM audit_log WHERE actor = ?1 AND event IN ('login.ok', 'login.ok.admin')) AS last_login,
       (SELECT count(*) FROM audit_log WHERE actor = ?1 AND event = 'login.fail' AND ts > ?3) AS fails,
       (SELECT count(*) FROM sessions WHERE user_id = ?2 AND expires_at > ?4) AS sessions`
  ).bind(u.email, u.id, now() - DAY, now()).first();
  return [
    `<b>Пользователь ${e(maskEmail(u.email))}</b>`,
    `Роль: ${isAdmin(env, u) ? "администратор" : "обычный пользователь"}`,
    `Почта подтверждена: ${u.email_verified === 1 ? "да" : "нет"}`,
    `Заблокирован: ${u.blocked_at ? "да, с " + fmtTime(u.blocked_at) : "нет"}`,
    `Никнейм: ${u.username ? e(u.username) : "—"}`,
    `Зарегистрирован: ${isoDay(u.created_at)}`,
    `Последний вход: ${r.last_login ? fmtTime(r.last_login) : "нет данных"}`,
    `Неудачных входов за 24 часа: ${r.fails}`,
    `Активных сессий: ${r.sessions}`,
  ].join("\n");
}
