// GET  /api/account — сводка по своему аккаунту: дата регистрации, предыдущий вход, активные входы (сессии): когда, с какого устройства и примерно откуда.
// POST /api/account { action: "logout_others" } — закрыть все входы, кроме текущего.
// Каждый видит только своё: идентификатор пользователя берётся из сессии, а не из запроса. Токены и их хэши наружу не отдаются.
// Админу и для чтения, и для действий нужен пройденный второй шаг.
import { allow, audit, checkPost, fail, getSession, json, now, readJson, withDeviceColumns } from "../_lib/core.js";

export async function onRequestGet({ request, env }) {
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  if (s.user.admin && s.user.mfa !== "ok") return fail("mfa", 403);
  const t = now();
  const u = await env.DB.prepare("SELECT created_at FROM users WHERE id = ?1").bind(s.user.id).first();
  // «Предыдущий вход»: вход, который был до нынешнего (самая свежая запись журнала входа это и есть текущая сессия).
  const { results: logins } = await env.DB.prepare(
    "SELECT ts FROM audit_log WHERE actor = ?1 AND event IN ('login.ok', 'login.ok.admin') ORDER BY ts DESC LIMIT 2"
  ).bind(s.user.email).all();
  const { results: sess } = await withDeviceColumns((has) => env.DB.prepare(
    `SELECT token_hash, created_at, expires_at${has ? ", device, country, city" : ""} FROM sessions WHERE user_id = ?1 AND expires_at > ?2 ORDER BY created_at DESC LIMIT 20`
  ).bind(s.user.id, t).all());
  return json({
    ok: true,
    created_at: u ? u.created_at : null,
    previous_login: logins.length > 1 ? logins[1].ts : null,
    sessions: sess.map((x) => ({
      started: x.created_at, expires: x.expires_at, current: x.token_hash === s.tokenHash,
      device: x.device || null, country: x.country || null, city: x.city || null,
    })),
  });
}

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  if (request.headers.get("X-CSRF") !== s.csrf) return fail("bad_csrf", 403);
  if (s.user.admin && s.user.mfa !== "ok") return fail("mfa", 403);
  const body = await readJson(request, 500);
  if (!body || body.action !== "logout_others") return fail("bad_request", 400);
  if (!(await allow(env, `account:others:${s.user.id}`, 5, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
  // Просроченные записи чистим тихо, а в счёт «закрытых» идут только входы, которые ещё действовали.
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND expires_at <= ?2").bind(s.user.id, now()).run();
  const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2").bind(s.user.id, s.tokenHash).run();
  const closed = (r.meta && r.meta.changes) || 0;
  await audit(env, request, "account.logout_others", s.user.email, `закрыто входов: ${closed}`);
  return json({ ok: true, closed });
}
