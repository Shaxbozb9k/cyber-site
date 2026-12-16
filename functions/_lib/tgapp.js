// Серверная часть мини-приложения владельца (этап M6): /api/tgapp/*.
//
// Вход: Telegram передаёт странице строку initData, подписанную токеном бота. Страница шлёт её в заголовке
// "Authorization: tma <initData>". Сервер проверяет подпись (HMAC), свежесть (1 час) и что пользователь это владелец
// (user.id == OWNER_CHAT_ID). Данные идут в заголовке, а не в cookie: чужой сайт не сможет подделать запрос от имени владельца.
//
// Защита:
//  - без верной подписи и без владельца в данных: только 401, никаких данных;
//  - неудачные попытки ограничены по IP (30 в минуту), общий лимит запросов владельца 120 в минуту;
//  - почта и IP в ответах только в виде масок; действия над людьми адресуются по id, а не по почте;
//  - опасное (удалить статью или сообщение, заблокировать, разблокировать, разлогинить) только в два шага: «prepare» выдаёт
//    подписанный токен на 2 минуты, «confirm» его проверяет; админа трогать нельзя (проверка и там, и там); лимит 10 в час общий с ботом;
//  - удаление пользователя в три шага: после «confirm» панель ничего не удаляет, а шлёт владельцу в чат кнопку (подпись бота,
//    2 минуты); удаляет только нажатие этой кнопки (tgmanage.js);
//  - советы и страницы: правка с проверкой updated_at (409 changed, если запись изменили в другом месте), удаление в два шага;
//  - пометки «прочитано» обратимы: без двух шагов, лимит 300 в час, в журнал не пишутся (кроме «прочитать все»);
//  - всё пишется в журнал как tg.app.<действие>, владельцу в Telegram приходит уведомление о действии;
//  - TELEGRAM_DISABLED=1 выключает панель так же, как бота.
import { allow, audit, clientIp, fail, isAdmin, json, now, readJson, safeEqual, withBlockedColumn } from "./core.js";
import { CONFIRM_TTL, checkUser, findUser, removeContent, removeMessage, removePost, runUserAction, savePageMeta, savePortfolio, savePostMeta, saveTip, setMessageRead, setPublished, sign, togglePost } from "./tgactions.js";
import { PLACEHOLDER_BODY, vPageMeta, vPortfolio, vPostMeta, vTip } from "./content.js";
import { siteStats } from "./tgcommands.js";
import { maskEmail, maskIp, sendOwner, tashkentToday, tgApi, tgEscape } from "./telegram.js";
import { visitorCounts } from "./visits.js";

const enc = new TextEncoder();
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const VIA = "tg.app";
const AUTH_MAX_AGE = 3600; // секунд: initData старше часа не принимаем

const hmac = async (keyBytes, data) => {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
};
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

// Проверка initData по документации Telegram Mini Apps. Возвращает данные пользователя или null.
export async function verifyInitData(env, header) {
  const m = /^tma (.+)$/s.exec(String(header || ""));
  if (!m || m[1].length > 4096) return null;
  let params;
  try { params = new URLSearchParams(m[1]); } catch { return null; }
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete("hash");
  const pairs = [...params.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const checkString = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmac(enc.encode("WebAppData"), enc.encode(String(env.TELEGRAM_BOT_TOKEN)));
  const calc = hex(await hmac(secret, enc.encode(checkString)));
  if (!safeEqual(enc.encode(calc), enc.encode(hash))) return null;
  const auth = Number(params.get("auth_date"));
  const t = now();
  if (!Number.isFinite(auth) || t - auth > AUTH_MAX_AGE || auth - t > 300) return null;
  let user;
  try { user = JSON.parse(params.get("user") || ""); } catch { return null; }
  if (!user || String(user.id) !== String(env.OWNER_CHAT_ID).trim()) return null;
  return user;
}

// ---------- вспомогательное ----------
const shiftDay = (day, delta) => new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86400000).toISOString().slice(0, 10);
const cut = (s, n) => {
  const a = Array.from(String(s ?? ""));
  return a.length <= n ? a.join("") : a.slice(0, n - 1).join("").trimEnd() + "…";
};
const postStatus = (p, today) => (!p.published ? "draft" : p.post_date > today ? "scheduled" : "published");

// ---------- чтение ----------
async function summary(env) {
  const stats = await siteStats(env);
  const today = tashkentToday();
  const v = await visitorCounts(env, shiftDay(today, -1));
  return json({ ok: true, stats, visitors: v === null ? null : { today: v[today] || 0, yesterday: v[shiftDay(today, -1)] || 0 } });
}

async function series(env, daysRaw) {
  const days = Math.min(90, Math.max(7, Math.floor(Number(daysRaw)) || 30));
  const today = tashkentToday();
  const first = shiftDay(today, -(days - 1));
  const prevFirst = shiftDay(first, -days);                  // такой же по длине период перед этим
  const dayStart = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000) - 5 * 3600; // начало дня по Ташкенту
  const from = dayStart(first), prevFrom = dayStart(prevFirst);
  // Один запрос на оба периода: текущий и предыдущий (для сравнения «к прошлым N дням»).
  const a = await env.DB.prepare(
    `SELECT date(ts + 18000, 'unixepoch') AS d,
            sum(event IN ('login.ok', 'login.ok.admin')) AS logins,
            sum(event = 'login.fail') AS fails,
            sum(event LIKE '%.blocked') AS blocked
     FROM audit_log WHERE ts >= ?1 GROUP BY d`).bind(prevFrom).all();
  const u = await env.DB.prepare(
    "SELECT date(created_at + 18000, 'unixepoch') AS d, count(*) AS n FROM users WHERE created_at >= ?1 GROUP BY d").bind(prevFrom).all();
  const m = await env.DB.prepare(
    "SELECT date(created_at + 18000, 'unixepoch') AS d, count(*) AS n FROM messages WHERE created_at >= ?1 GROUP BY d").bind(prevFrom).all();
  const A = Object.fromEntries(a.results.map((r) => [r.d, r]));
  const U = Object.fromEntries(u.results.map((r) => [r.d, r.n]));
  const M = Object.fromEntries(m.results.map((r) => [r.d, r.n]));
  const v = await visitorCounts(env, prevFirst);
  const row = (day) => ({
    day,
    logins: (A[day] && A[day].logins) || 0,
    fails: (A[day] && A[day].fails) || 0,
    blocked: (A[day] && A[day].blocked) || 0,
    newUsers: U[day] || 0,
    messages: M[day] || 0,
    visitors: v === null ? null : v[day] || 0,
  });
  const list = [], prevRows = [];
  for (let i = 0; i < days; i++) { prevRows.push(row(shiftDay(prevFirst, i))); list.push(row(shiftDay(first, i))); }
  const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const prev = {};
  for (const k of ["logins", "fails", "newUsers", "messages", "visitors"]) prev[k] = v === null && k === "visitors" ? null : sum(prevRows, k);
  return json({ ok: true, days: list, prev });
}

const EVENT_BASE = `(event LIKE '%.fail' OR event LIKE '%.blocked' OR event LIKE 'tg.%' OR event LIKE 'admin.%' OR event LIKE 'tgapp.%' OR event LIKE 'account.%'
    OR event IN ('login.blocked_user', 'login.ok', 'login.ok.admin', 'login.unverified', 'password.changed', 'mfa.enabled'))`;
const EVENT_KIND = {
  all: "1 = 1",
  logins: "event IN ('login.ok', 'login.ok.admin', 'login.fail', 'login.blocked', 'login.blocked_user', 'login.unverified')",
  problems: "(event LIKE '%.fail' OR event LIKE '%.blocked' OR event = 'login.blocked_user')",
  actions: "(event LIKE 'tg.%' OR event LIKE 'admin.%' OR event LIKE 'account.%' OR event IN ('password.changed', 'mfa.enabled'))",
};
async function events(env, url) {
  const kind = url.searchParams.get("kind") || "all";
  if (!Object.hasOwn(EVENT_KIND, kind)) return fail("bad_request", 400);
  const rawBefore = url.searchParams.get("before");
  const before = rawBefore === null ? null : Number(rawBefore);
  if (before !== null && !(Number.isInteger(before) && before > 0 && before < 1e12)) return fail("bad_request", 400);
  const PAGE = 30;
  const { results } = await env.DB.prepare(
    `SELECT id, ts, event, actor, ip, detail FROM audit_log
     WHERE ${EVENT_BASE} AND ${EVENT_KIND[kind]} ${before === null ? "" : "AND id < ?1"}
     ORDER BY id DESC LIMIT ${PAGE + 1}`).bind(...(before === null ? [] : [before])).all();
  const page = results.slice(0, PAGE);
  return json({
    ok: true,
    more: results.length > PAGE,
    events: page.map((r) => ({
      id: r.id,
      ts: r.ts,
      event: r.event,
      actor: r.actor === "telegram" ? "Telegram" : r.actor ? maskEmail(r.actor) : null,
      ip: r.ip ? maskIp(r.ip) : null,
      // В detail у действий владельца лежит адрес статьи или почта: почту маскируем, остальное в журнал не отдаём.
      detail: (r.event.startsWith("tg.") || r.event.startsWith("account.")) && r.detail ? (String(r.detail).includes("@") ? maskEmail(r.detail) : cut(r.detail, 80)) : null,
    })),
  });
}

async function posts(env) {
  const today = tashkentToday();
  const { results } = await env.DB.prepare("SELECT id, slug, title, tag, summary, post_date, published, updated_at, body = ?1 AS stub FROM posts ORDER BY post_date DESC, id DESC LIMIT 100").bind(PLACEHOLDER_BODY).all();
  return json({ ok: true, posts: results.map((p) => ({ id: p.id, slug: p.slug, title: p.title, tag: p.tag, summary: p.summary, post_date: p.post_date,
    status: postStatus(p, today), updated_at: p.updated_at, stub: p.stub === 1 })) });
}

const PAGE = 30;
const count = async (env, sql) => (await env.DB.prepare(sql).first()).n;

// Сообщения с формы контактов: все или только непрочитанные, постранично (before = id последнего показанного).
// Текст отдаётся целиком (до 4000 знаков, переносы строк сохраняются), почта автора только в маске.
async function messages(env, url) {
  const filter = url.searchParams.get("filter") === "unread" ? "unread" : "all";
  const before = Number(url.searchParams.get("before"));
  const useBefore = Number.isInteger(before) && before > 0 && before <= 2147483647;
  const unread = await count(env, "SELECT count(*) AS n FROM messages WHERE is_read = 0");
  const total = filter === "unread" ? unread : await count(env, "SELECT count(*) AS n FROM messages");
  const where = (filter === "unread" ? "is_read = 0" : "1 = 1") + (useBefore ? " AND id < ?1" : "");
  const stmt = env.DB.prepare(`SELECT id, name, email, body, created_at, is_read FROM messages WHERE ${where} ORDER BY id DESC LIMIT ${PAGE + 1}`);
  const { results } = await (useBefore ? stmt.bind(before) : stmt).all();
  return json({
    ok: true, filter, total, unread, has_more: results.length > PAGE,
    messages: results.slice(0, PAGE).map((m) => ({
      id: m.id, name: cut(m.name, 60), email: maskEmail(m.email), body: cut(String(m.body), 4000), created_at: m.created_at, read: m.is_read === 1,
    })),
  });
}

async function messageRead(ctx) {
  const body = await readJson(ctx.request, 1000);
  const id = body && body.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id < 1 || id > 2147483647 || typeof body.read !== "boolean") return fail("bad_request", 400);
  if (!(await allow(ctx.env, "tgapp:read", 300, 3600))) return fail("rate_limited", 429);
  if (!(await setMessageRead(ctx.env, id, body.read))) return fail("not_found", 404);
  return json({ ok: true, unread: await count(ctx.env, "SELECT count(*) AS n FROM messages WHERE is_read = 0") });
}

async function messageReadAll(ctx) {
  const { env, request } = ctx;
  if (!(await allow(env, "tgapp:read", 300, 3600))) return fail("rate_limited", 429);
  const r = await env.DB.prepare("UPDATE messages SET is_read = 1 WHERE is_read = 0").run();
  const n = (r.meta && r.meta.changes) || 0;
  if (n) await audit(env, request, `${VIA}.readall`, "telegram", `сообщений: ${n}`);
  return json({ ok: true, changed: n, unread: 0 });
}

// Список пользователей: последние 50 или поиск (id, никнейм или часть почты). Почта в ответе только в маске.
const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => "\\" + c);
async function users(env, url) {
  let q = String(url.searchParams.get("q") || "").replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 60);
  // D1 принимает шаблон LIKE не длиннее 50 байт (иначе ошибка): укорачиваем запрос так, чтобы шаблон «%…%» влез.
  const fits = (s) => enc.encode(`%${likeEscape(s)}%`).length <= 50;
  while (q && !fits(q)) q = Array.from(q).slice(0, -1).join("");
  const { results } = await withBlockedColumn((has) => {
    const cols = `id, email, email_verified, created_at, username${has ? ", blocked_at" : ""}`;
    if (!q) return env.DB.prepare(`SELECT ${cols} FROM users ORDER BY id DESC LIMIT 50`).all();
    if (/^\d{1,10}$/.test(q)) return env.DB.prepare(`SELECT ${cols} FROM users WHERE id = ?1`).bind(Number(q)).all();
    return env.DB.prepare(`SELECT ${cols} FROM users WHERE email LIKE ?1 ESCAPE '\\' OR username LIKE ?1 ESCAPE '\\' ORDER BY id DESC LIMIT 50`)
      .bind(`%${likeEscape(q)}%`).all();
  });
  return json({
    ok: true, q,
    total: await count(env, "SELECT count(*) AS n FROM users"),
    unread: await count(env, "SELECT count(*) AS n FROM messages WHERE is_read = 0"),
    users: results.map((u) => ({
      id: u.id, email: maskEmail(u.email), verified: u.email_verified === 1, blocked: !!u.blocked_at,
      admin: isAdmin(env, u), username: u.username || null, created_at: u.created_at,
    })),
  });
}

async function userCard(env, id) {
  const u = await withBlockedColumn((has) => env.DB.prepare(
    `SELECT id, email, email_verified, created_at, username${has ? ", blocked_at" : ""} FROM users WHERE id = ?1`).bind(id).first());
  if (!u) return fail("not_found", 404);
  const r = await env.DB.prepare(
    `SELECT
       (SELECT max(ts) FROM audit_log WHERE actor = ?1 AND event IN ('login.ok', 'login.ok.admin')) AS last_login,
       (SELECT count(*) FROM audit_log WHERE actor = ?1 AND event = 'login.fail' AND ts > ?3) AS fails,
       (SELECT count(*) FROM sessions WHERE user_id = ?2 AND expires_at > ?4) AS sessions`
  ).bind(u.email, u.id, now() - 86400, now()).first();
  return json({
    ok: true,
    user: {
      id: u.id, email: maskEmail(u.email), verified: u.email_verified === 1, blocked: !!u.blocked_at, blocked_at: u.blocked_at || null,
      admin: isAdmin(env, u), username: u.username || null, created_at: u.created_at,
      last_login: r.last_login || null, fails_24h: r.fails, sessions: r.sessions,
    },
  });
}

// ---------- изменение ----------
async function togglePostRoute(ctx, publish) {
  const body = await readJson(ctx.request, 1000);
  const slug = String((body && body.slug) || "");
  if (!SLUG.test(slug)) return fail("bad_slug", 400);
  const r = await togglePost(ctx.env, ctx.request, VIA, slug, publish);
  if (r.status === "missing") return fail("not_found", 404);
  if (r.status === "same") return json({ ok: true, changed: false });
  if (r.status === "placeholder") return fail("placeholder", 409);
  return json({ ok: true, changed: true, title: cut(r.post.title, 120) });
}

// ---------- профиль владельца (аккаунт администратора на сайте) ----------
const adminEmail = (env) => (env.ADMIN_EMAIL || "").trim().toLowerCase();
async function adminRow(env) {
  const e = adminEmail(env);
  return e ? env.DB.prepare("SELECT id, email, created_at FROM users WHERE email = ?1").bind(e).first() : null;
}
// Только чтение. Почта и IP в масках; пароль и анкета с телефона не меняются (для этого есть сайт со вторым шагом).
async function profile(env) {
  const a = await adminRow(env);
  if (!a) return fail("not_found", 404);
  const t = now();
  const { results: logins } = await env.DB.prepare(
    "SELECT ts, ip FROM audit_log WHERE actor = ?1 AND event IN ('login.ok', 'login.ok.admin') ORDER BY ts DESC LIMIT 6").bind(a.email).all();
  const sess = await count(env, `SELECT count(*) AS n FROM sessions WHERE user_id = ${a.id} AND expires_at > ${t}`);
  const fails = await env.DB.prepare("SELECT count(*) AS n FROM audit_log WHERE actor = ?1 AND event = 'login.fail' AND ts > ?2").bind(a.email, t - 86400).first();
  return json({
    ok: true, id: a.id, email: maskEmail(a.email), created_at: a.created_at, sessions: sess, fails24: fails ? fails.n : 0,
    logins: logins.map((l) => ({ ts: l.ts, ip: maskIp(l.ip) })),
  });
}

// ---------- советы и страницы ----------
async function tipsList(env) {
  const { results } = await env.DB.prepare("SELECT id, title, body, sort, published, updated_at FROM tips ORDER BY sort, id LIMIT 200").all();
  return json({ ok: true, tips: results.map((r) => ({ id: r.id, title: r.title, body: r.body, sort: r.sort, published: r.published === 1, updated_at: r.updated_at })) });
}
async function pagesList(env) {
  const { results } = await env.DB.prepare("SELECT id, slug, title, in_menu, sort, published, updated_at, length(body) AS len FROM pages ORDER BY sort, id LIMIT 200").all();
  return json({ ok: true, pages: results.map((r) => ({ id: r.id, slug: r.slug, title: r.title, in_menu: r.in_menu === 1, sort: r.sort, published: r.published === 1, updated_at: r.updated_at, size: r.len })) });
}
const idOf = (v) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 2147483647 ? v : null);
const seenOf = (v) => (typeof v === "number" && Number.isInteger(v) && v > 0 && v < 1e11 ? v : null);
const SAVE_ERR = { missing: ["not_found", 404], changed: ["changed", 409], slug_taken: ["slug_taken", 409], placeholder: ["placeholder", 409] };

async function tipSave(ctx) {
  const body = await readJson(ctx.request, 4000);
  if (!body || typeof body !== "object") return fail("bad_json", 400);
  const isNew = body.id === undefined || body.id === null;
  const id = isNew ? null : idOf(body.id);
  if (!isNew && id === null) return fail("bad_request", 400);
  const { vals, error } = vTip(body);
  if (error) return fail(error, 400);
  if (!(await allow(ctx.env, "tgapp:write", 60, 3600))) return fail("rate_limited", 429);
  const r = await saveTip(ctx.env, ctx.request, VIA, id, vals, isNew ? null : seenOf(body.updated_at));
  if (r.status !== "ok") return fail(...SAVE_ERR[r.status]);
  return json({ ok: true, id: r.id, updated_at: r.updated_at }, isNew ? 201 : 200);
}
async function portfolioGet(env) {
  const row = await env.DB.prepare("SELECT value, updated_at FROM settings WHERE key = 'portfolio'").first();
  let v = {};
  try { if (row) v = JSON.parse(row.value) || {}; } catch (_) { /* пустое портфолио */ }
  return json({ ok: true, about: typeof v.about === "string" ? v.about : "", skills: Array.isArray(v.skills) ? v.skills.filter((s) => typeof s === "string") : [],
    projects: Array.isArray(v.projects) ? v.projects.filter((p) => p && typeof p === "object").map((p) => ({ title: String(p.title || ""), label: String(p.label || ""), desc: String(p.desc || ""), url: String(p.url || "") })) : [],
    updated_at: row ? row.updated_at : null });
}
async function portfolioSave(ctx) {
  const body = await readJson(ctx.request, 30000);
  if (!body || typeof body !== "object") return fail("bad_json", 400);
  const { value, error } = vPortfolio(body);
  if (error) return fail(error, 400);
  const seen = body.updated_at === null || body.updated_at === undefined ? null : seenOf(body.updated_at);
  if (seen === null && body.updated_at !== null && body.updated_at !== undefined) return fail("changed", 409);
  if (!(await allow(ctx.env, "tgapp:write", 60, 3600))) return fail("rate_limited", 429);
  const r = await savePortfolio(ctx.env, ctx.request, VIA, value, seen);
  if (r.status !== "ok") return fail(...SAVE_ERR[r.status]);
  return json({ ok: true, updated_at: r.updated_at });
}
async function postSave(ctx) {
  const body = await readJson(ctx.request, 4000);
  if (!body || typeof body !== "object") return fail("bad_json", 400);
  const isNew = body.id === undefined || body.id === null;
  const id = isNew ? null : idOf(body.id);
  if (!isNew && id === null) return fail("bad_request", 400);
  const { vals, error } = vPostMeta(body, { withSlug: isNew });
  if (error) return fail(error, 400);
  if (!(await allow(ctx.env, "tgapp:write", 60, 3600))) return fail("rate_limited", 429);
  const r = await savePostMeta(ctx.env, ctx.request, VIA, id, vals, isNew ? null : seenOf(body.updated_at));
  if (r.status !== "ok") return fail(...SAVE_ERR[r.status]);
  return json({ ok: true, id: r.id, updated_at: r.updated_at }, isNew ? 201 : 200);
}
async function pageSave(ctx) {
  const body = await readJson(ctx.request, 4000);
  const id = body && idOf(body.id);
  if (!id) return fail("bad_request", 400);
  const { vals, error } = vPageMeta(body);
  if (error) return fail(error, 400);
  if (!(await allow(ctx.env, "tgapp:write", 60, 3600))) return fail("rate_limited", 429);
  const r = await savePageMeta(ctx.env, ctx.request, VIA, id, vals, seenOf(body.updated_at));
  if (r.status !== "ok") return fail(...SAVE_ERR[r.status]);
  return json({ ok: true, id, updated_at: r.updated_at });
}
async function publishRoute(ctx, table, publish) {
  const body = await readJson(ctx.request, 1000);
  const id = body && idOf(body.id);
  if (!id) return fail("bad_request", 400);
  if (!(await allow(ctx.env, "tgapp:write", 60, 3600))) return fail("rate_limited", 429);
  const r = await setPublished(ctx.env, ctx.request, VIA, table, id, publish);
  if (r.status === "missing") return fail("not_found", 404);
  return json({ ok: true, changed: r.status === "ok", updated_at: r.updated_at });
}

const ACTIONS = new Set(["del", "delm", "delu", "blk", "unb", "out", "delt", "delp", "outa"]);
const USER_TEXT = {
  delu: (who) => `Удалить пользователя ${who} насовсем? Аккаунт, сессии и коды восстановления исчезнут. После этого бот пришлёт в чат кнопку: пока вы её не нажмёте, ничего не удалится.`,
  blk: (who) => `Заблокировать ${who}? Вход закроется, открытые сессии будут сброшены.`,
  unb: (who) => `Разблокировать ${who}? Он снова сможет входить.`,
  out: (who) => `Завершить все сессии ${who}? Его выкинет со всех устройств, пароль не меняется.`,
};
const USER_ERR = { missing: ["not_found", 404], admin: ["admin_protected", 403], no_column: ["migration_needed", 409], already: ["no_change", 409] };

async function prepare(ctx) {
  const { env, request } = ctx;
  const body = await readJson(request, 1000);
  const act = String((body && body.action) || "");
  const id = Number(body && body.id);
  if (!ACTIONS.has(act) || !Number.isInteger(id) || id < 1 || id > 2147483647) return fail("bad_request", 400);

  let text;
  if (act === "del") {
    const p = await env.DB.prepare("SELECT title FROM posts WHERE id = ?1").bind(id).first();
    if (!p) return fail("not_found", 404);
    text = `Удалить статью «${cut(p.title, 80)}»? Это нельзя отменить.`;
  } else if (act === "outa") {
    const adm = await adminRow(env);
    if (!adm || adm.id !== id) return fail("not_found", 404);
    text = "Завершить ВСЕ входы администратора на сайте, включая браузер, где вы сейчас сидите? Придётся войти заново с паролем и вторым шагом. Пароль не меняется.";
  } else if (act === "delt" || act === "delp") {
    const table = act === "delt" ? "tips" : "pages";
    const row = await env.DB.prepare(`SELECT title FROM ${table} WHERE id = ?1`).bind(id).first();
    if (!row) return fail("not_found", 404);
    text = act === "delt" ? `Удалить совет «${cut(row.title, 80)}»? Это нельзя отменить.`
      : `Удалить страницу «${cut(row.title, 80)}» вместе с текстом? Адрес перестанет открываться. Это нельзя отменить.`;
  } else if (act === "delm") {
    const m = await env.DB.prepare("SELECT name FROM messages WHERE id = ?1").bind(id).first();
    if (!m) return fail("not_found", 404);
    text = `Удалить сообщение от «${cut(m.name, 60)}»? Это нельзя отменить.`;
  } else {
    const u = await findUser(env, "id", id);
    const chk = checkUser(env, act, u);
    if (chk !== "ok") return fail(...USER_ERR[chk]);
    text = USER_TEXT[act](maskEmail(u.email));
  }
  const exp = now() + CONFIRM_TTL;
  const token = `${act}.${id}.${exp.toString(36)}.${await sign(env, `app:${act}`, id, exp)}`;
  return json({ ok: true, token, text, expires_in: CONFIRM_TTL });
}

async function confirm(ctx) {
  const { env, request } = ctx;
  const body = await readJson(request, 1000);
  const m = /^(delm|delu|delt|delp|del|blk|unb|outa|out)\.(\d{1,10})\.([0-9a-z]{1,8})\.([0-9a-f]{16})$/.exec(String((body && body.token) || ""));
  if (!m) return fail("bad_token", 400);
  const [, act, idStr, expStr, sig] = m;
  const exp = parseInt(expStr, 36);
  if (!safeEqual(enc.encode(sig), enc.encode(await sign(env, `app:${act}`, idStr, exp)))) return fail("bad_token", 400);
  if (!(exp > now())) return fail("expired", 410);
  if (!(await allow(env, "tg:danger", 10, 3600))) return fail("rate_limited", 429);

  const id = Number(idStr);
  let text;
  if (act === "del") {
    const r = await removePost(env, request, VIA, id);
    if (r.status === "gone") return json({ ok: true, done: false, text: "Уже выполнено: такой статьи нет." });
    text = `Удалена статья «${cut(r.post.title, 80)}».`;
  } else if (act === "outa") {
    const adm = await adminRow(env);
    if (!adm || adm.id !== id) return json({ ok: true, done: false, text: "Уже выполнено: такого аккаунта нет." });
    const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(adm.id).run();
    const n = (r.meta && r.meta.changes) || 0;
    await audit(env, request, `${VIA}.outadmin`, "telegram", `сессий: ${n}`);
    text = `Завершены входы администратора на сайте (сессий: ${n}).`;
  } else if (act === "delt" || act === "delp") {
    const r = await removeContent(env, request, VIA, act === "delt" ? "tips" : "pages", id);
    const what = act === "delt" ? "совета" : "страницы";
    if (r.status === "gone") return json({ ok: true, done: false, text: `Уже выполнено: такого ${what} нет.` });
    text = act === "delt" ? `Удалён совет «${cut(r.row.title, 80)}».` : `Удалена страница «${cut(r.row.title, 80)}».`;
  } else if (act === "delm") {
    const r = await removeMessage(env, request, VIA, id);
    if (r.status === "gone") return json({ ok: true, done: false, text: "Уже выполнено: такого сообщения нет." });
    text = `Удалено сообщение от «${cut(r.message.name, 60)}».`;
  } else if (act === "delu") {
    // Третий шаг: удаляет не панель, а кнопка в чате с ботом (её разбирает tgmanage.js). Здесь только проверка и отправка кнопки.
    const u = await findUser(env, "id", id);
    const chk = checkUser(env, "delu", u);
    if (chk === "missing") return json({ ok: true, done: false, text: "Уже выполнено: такого пользователя нет." });
    if (chk === "admin") return fail("admin_protected", 403);
    const exp = now() + CONFIRM_TTL;
    const data = `c:delu:${id}:${exp.toString(36)}:${await sign(env, "delu", id, exp)}`;
    const sent = await tgApi(env, "sendMessage", {
      chat_id: String(env.OWNER_CHAT_ID).trim(), parse_mode: "HTML", disable_web_page_preview: true,
      text: `<b>Удалить пользователя насовсем?</b>\n${tgEscape(maskEmail(u.email))}\nАккаунт, сессии и коды восстановления будут удалены. Отменить нельзя.\n\nКнопка действует 2 минуты.`,
      reply_markup: { inline_keyboard: [[{ text: "Да, удалить", callback_data: data }, { text: "Отмена", callback_data: "x" }]] },
    }, 3000);
    if (!sent || sent.ok !== true) return fail("bot_unreachable", 502);
    return json({ ok: true, done: false, pending: true, text: "Бот прислал кнопку в чат. Нажмите «Да, удалить» там в течение 2 минут, иначе ничего не будет удалено." });
  } else {
    const r = await runUserAction(env, request, VIA, act, id);
    if (r.status === "gone") return json({ ok: true, done: false, text: "Уже выполнено: такого пользователя нет." });
    if (r.status === "admin") return fail("admin_protected", 403);
    const who = maskEmail(r.user.email);
    text = act === "blk" ? `Заблокирован ${who}. Сессии сброшены.`
      : act === "unb" ? `Разблокирован ${who}.`
      : `Сессии завершены у ${who} (удалено: ${r.count}).`;
  }
  // Владелец увидит действие и в чате: так видно, если панель открыл кто-то с его телефоном.
  if (ctx.waitUntil) ctx.waitUntil(sendOwner(env, `<b>Действие из панели</b>\n${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}`, 3000));
  return json({ ok: true, done: true, text });
}

// ---------- вход в обработку ----------
export async function handleApp(context) {
  const { request, env } = context;
  if (!env.TELEGRAM_WEBHOOK_SECRET || !env.TELEGRAM_BOT_TOKEN || !env.OWNER_CHAT_ID) return fail("not_found", 404);
  if (env.TELEGRAM_DISABLED === "1") return fail("disabled", 503);
  try {
    const user = await verifyInitData(env, request.headers.get("Authorization"));
    if (!user) {
      if (!(await allow(env, `tgapp:bad:${clientIp(request)}`, 30, 60))) return fail("rate_limited", 429);
      if (await allow(env, "tgapp:denied-log", 1, 600)) await audit(env, request, "tgapp.denied", null, "initData не прошла проверку");
      return fail("unauthorized", 401);
    }
    if (!(await allow(env, "tgapp:req", 120, 60))) return fail("rate_limited", 429);

    const p = context.params && context.params.path;
    const path = (Array.isArray(p) ? p : p ? [p] : []).join("/");
    const url = new URL(request.url);
    const route = `${request.method} ${path}`;
    const ctx = { env, request, waitUntil: context.waitUntil };

    if (route === "GET summary") return await summary(env);
    if (route === "GET series") return await series(env, url.searchParams.get("days"));
    if (route === "GET events") return await events(env, url);
    if (route === "GET posts") return await posts(env);
    if (route === "GET portfolio") return await portfolioGet(env);
    if (route === "POST portfolio/save") return await portfolioSave(ctx);
    if (route === "POST posts/save") return await postSave(ctx);
    if (route === "POST posts/hide") return await togglePostRoute(ctx, false);
    if (route === "POST posts/show") return await togglePostRoute(ctx, true);
    if (route === "GET messages") return await messages(env, url);
    if (route === "POST messages/read") return await messageRead(ctx);
    if (route === "POST messages/read_all") return await messageReadAll(ctx);
    if (route === "GET users") return await users(env, url);
    if (route === "GET profile") return await profile(env);
    if (route === "GET tips") return await tipsList(env);
    if (route === "POST tips/save") return await tipSave(ctx);
    if (route === "POST tips/show") return await publishRoute(ctx, "tips", true);
    if (route === "POST tips/hide") return await publishRoute(ctx, "tips", false);
    if (route === "GET pages") return await pagesList(env);
    if (route === "POST pages/save") return await pageSave(ctx);
    if (route === "POST pages/show") return await publishRoute(ctx, "pages", true);
    if (route === "POST pages/hide") return await publishRoute(ctx, "pages", false);
    const card = /^GET users\/(\d{1,10})$/.exec(route);
    if (card) return await userCard(env, Number(card[1]));
    if (route === "POST action/prepare") return await prepare(ctx);
    if (route === "POST action/confirm") return await confirm(ctx);
    return fail("not_found", 404);
  } catch (_) {
    return fail("server_error", 500);
  }
}
