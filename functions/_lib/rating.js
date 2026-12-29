// Рейтинг Академии. Очки даёт только задание, которое проверил сервер: 10 за каждое (таблица academy_solved).
// Викторины не считаются: их проверяет само устройство. В таблице только те, кто сам включил участие,
// и другим видны только никнейм и очки. Админ не участвует: он видит ответы в базе.
import { access } from "./academy.js";
import { allow, audit, checkPost, fail, getSession, json, now, readJson } from "./core.js";

const POINTS = 10;
const TOP = 50;
const WEEK = 7 * 86400;

// Первые места и своё место, даже если оно ниже. При равных очках выше тот, кто набрал их раньше.
async function table(env, uid, since) {
  const { results } = await env.DB.prepare(
    `SELECT id, username, solved, place FROM (
       SELECT u.id, u.username, COUNT(*) AS solved,
              ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC, MAX(s.solved_at), u.username) AS place
         FROM users u JOIN academy_solved s ON s.user_id = u.id
        WHERE u.rating = 1 AND u.username IS NOT NULL AND u.email_verified = 1 AND u.blocked_at IS NULL
          AND lower(u.email) <> ?1 AND s.solved_at > ?2
        GROUP BY u.id)
      WHERE place <= ?3 OR id = ?4 ORDER BY place`
  ).bind((env.ADMIN_EMAIL || "").trim().toLowerCase(), since, TOP, uid).all();
  return results.map((r) => ({ place: r.place, name: r.username, points: r.solved * POINTS, me: r.id === uid }));
}

async function reply(env, uid, admin) {
  const me = await env.DB.prepare("SELECT username, rating FROM users WHERE id = ?1").bind(uid).first();
  const { results: mine } = await env.DB.prepare("SELECT solved_at FROM academy_solved WHERE user_id = ?1 ORDER BY solved_at").bind(uid).all();
  return json({
    ok: true,
    admin,
    name: me.username || null,
    joined: !admin && me.rating === 1,
    times: mine.map((x) => x.solved_at), // по ним телефон считает серию дней в своём часовом поясе
    all: await table(env, uid, 0),
    week: await table(env, uid, now() - WEEK),
  });
}

export async function ratingGet(env, request) {
  const a = await access(env, request);
  if (!a.visible) return fail("closed", 403);
  if (!a.uid) return fail("auth", 401);
  if (!(await allow(env, `rating:${a.uid}`, 60, 600))) return fail("rate", 429, { "Retry-After": "600" });
  return reply(env, a.uid, a.admin);
}

// { on: true|false } — войти в рейтинг или выйти из него
export async function ratingPost(env, request) {
  const bad = checkPost(request);
  if (bad) return bad;
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  if (request.headers.get("X-CSRF") !== s.csrf) return fail("bad_csrf", 403);
  if (s.user.admin) return fail("admin", 403);
  const a = await access(env, request);
  if (!a.visible) return fail("closed", 403);
  const body = await readJson(request, 200);
  if (!body || typeof body.on !== "boolean") return fail("bad_request");
  if (!(await allow(env, `rating:join:${a.uid}`, 20, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
  if (body.on) {
    const r = await env.DB.prepare("UPDATE users SET rating = 1 WHERE id = ?1 AND username IS NOT NULL").bind(a.uid).run();
    if (!r.meta.changes) return fail("no_username", 409);
  } else await env.DB.prepare("UPDATE users SET rating = 0 WHERE id = ?1").bind(a.uid).run();
  await audit(env, request, body.on ? "rating.on" : "rating.off", s.user.email);
  return reply(env, a.uid, false);
}
