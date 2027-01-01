// Друзья и вызовы. Человека находят только по точному никнейму, своего текста в заявке нет.
// Отправитель заявки не узнаёт, что её отклонили, что приём закрыт или что его заблокировали: для него она просто без ответа.
import { access } from "./academy.js";
import { allow, checkPost, fail, getSession, json, now, readJson } from "./core.js";
import { readUsername } from "./profile.js";

const POINTS = 10;
const DAY = 86400;
const WEEK = 7 * DAY;
const MAX_FRIENDS = 100;
const MAX_DUELS = 5;
const CALL_TTL = 2 * DAY;
const DAYS = [3, 7];
const HISTORY = 20;
const FEW = 5; // меньше стольких нетронутых уроков с заданиями: соперник почти всё прошёл

// Кого вообще видно другим. ?2 во всех запросах с PERSON: почта админа.
const PERSON = "u.username IS NOT NULL AND u.email_verified = 1 AND u.blocked_at IS NULL AND lower(u.email) <> ?2";
const adminMail = (env) => (env.ADMIN_EMAIL || "").trim().toLowerCase();
const pair = (x, y) => (x < y ? [x, y] : [y, x]);
const q = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);

const friendCount = (id) => `(SELECT COUNT(*) FROM friends c WHERE (c.a = ${id} OR c.b = ${id}) AND c.accepted_at IS NOT NULL)`;
const scoreOf = (id) => `(SELECT COUNT(*) FROM academy_solved s WHERE s.user_id = ${id} AND s.solved_at > d.starts_at AND s.solved_at <= d.ends_at)`;
// Идущие вызовы человека и те, что он отправил сам. Полученные без ответа не считаются: иначе ими можно занять чужой предел.
const duelCount = (id, t) => `(SELECT COUNT(*) FROM duels c WHERE (c.ends_at > ${t} AND (c.from_id = ${id} OR c.to_id = ${id}))
  OR (c.starts_at IS NULL AND c.created_at > ${t} - ${CALL_TTL} AND c.from_id = ${id}))`;

async function people(env, uid, t) {
  const { results } = await q(env,
    `SELECT u.username, f.accepted_at, f.from_id,
            CASE WHEN u.rating = 1 AND f.accepted_at IS NOT NULL THEN (SELECT COUNT(*) FROM academy_solved s WHERE s.user_id = u.id) END AS total,
            CASE WHEN u.rating = 1 AND f.accepted_at IS NOT NULL THEN (SELECT COUNT(*) FROM academy_solved s WHERE s.user_id = u.id AND s.solved_at > ?3) END AS week
       FROM friends f JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END
      WHERE (f.a = ?1 OR f.b = ?1) AND ${PERSON}
        AND (f.accepted_at IS NOT NULL OR (f.from_id = ?1 AND f.state <> 2) OR (f.from_id <> ?1 AND f.state = 0))
      ORDER BY u.username`, uid, adminMail(env), t - WEEK).all();
  return results;
}

async function duels(env, uid, t) {
  const { results } = await q(env,
    `SELECT d.id, d.from_id, d.days, d.created_at, d.starts_at, d.ends_at, u.id AS other_id, u.username,
            ${scoreOf("?1")} AS mine, ${scoreOf("u.id")} AS theirs
       FROM duels d JOIN users u ON u.id = CASE WHEN d.from_id = ?1 THEN d.to_id ELSE d.from_id END
       JOIN friends f ON f.a = min(d.from_id, d.to_id) AND f.b = max(d.from_id, d.to_id) AND f.accepted_at IS NOT NULL
      WHERE (d.from_id = ?1 OR d.to_id = ?1) AND ${PERSON} AND (d.starts_at IS NOT NULL OR d.created_at > ?3)
      ORDER BY d.id DESC`, uid, adminMail(env), t - CALL_TTL).all();
  const live = results.filter((d) => !d.starts_at || d.ends_at > t);
  const done = results.filter((d) => d.starts_at && d.ends_at <= t).sort((x, y) => y.ends_at - x.ends_at).slice(0, HISTORY);
  const few = new Map();
  for (const id of live.length ? [uid, ...new Set(live.map((d) => d.other_id))] : []) few.set(id, await fewTasks(env, id));
  return [...live, ...done].map((d) => ({
    id: d.id, name: d.username, days: d.days, sent: d.from_id === uid,
    state: !d.starts_at ? "called" : d.ends_at > t ? "active" : "done",
    until: d.starts_at ? d.ends_at : d.created_at + CALL_TTL, // до какого времени идёт или ждёт ответа
    me: d.starts_at ? d.mine * POINTS : null, other: d.starts_at ? d.theirs * POINTS : null,
    few_me: few.get(uid) === true && (!d.starts_at || d.ends_at > t), few_other: few.get(d.other_id) === true && (!d.starts_at || d.ends_at > t),
  }));
}

// Почти все уроки с заданиями уже начаты. Точное число не отдаём: по нему можно вычислить скрытые очки.
async function fewTasks(env, id) {
  const r = await q(env,
    `SELECT COUNT(DISTINCT slug) AS n FROM lessons WHERE published = 1 AND instr(body, '[tasks]') > 0
        AND slug NOT IN (SELECT lesson FROM academy_solved WHERE user_id = ?1)`, id).first();
  return r.n < FEW;
}

async function reply(env, uid) {
  const t = now();
  const me = await q(env, "SELECT username, friends_open FROM users WHERE id = ?1", uid).first();
  const rows = await people(env, uid, t);
  const { results: blocked } = await q(env,
    `SELECT u.username FROM blocks x JOIN users u ON u.id = x.blocked_id WHERE x.user_id = ?1 AND ${PERSON} ORDER BY u.username`, uid, adminMail(env)).all();
  // счёт побед включает и вызовы с теми, кто уже не в друзьях
  const wins = await q(env,
    `SELECT COALESCE(SUM(m > o), 0) AS won, COALESCE(SUM(m < o), 0) AS lost, COALESCE(SUM(m = o), 0) AS even FROM (
       SELECT ${scoreOf("?1")} AS m, ${scoreOf("CASE WHEN d.from_id = ?1 THEN d.to_id ELSE d.from_id END")} AS o
         FROM duels d WHERE (d.from_id = ?1 OR d.to_id = ?1) AND d.ends_at <= ?2)`, uid, t).first();
  const points = (n) => (n === null ? null : n * POINTS);
  return json({
    ok: true, name: me.username || null, open: me.friends_open === 1,
    friends: rows.filter((r) => r.accepted_at).map((r) => ({ name: r.username, points: points(r.total), week: points(r.week) })),
    incoming: rows.filter((r) => !r.accepted_at && r.from_id !== uid).map((r) => r.username),
    outgoing: rows.filter((r) => !r.accepted_at && r.from_id === uid).map((r) => r.username),
    blocked: blocked.map((r) => r.username),
    duels: await duels(env, uid, t), won: wins.won, lost: wins.lost, even: wins.even,
  });
}

export async function friendsGet(env, request) {
  const a = await access(env, request);
  if (!a.visible) return fail("closed", 403);
  if (!a.uid) return fail("auth", 401);
  if (a.admin) return fail("admin", 403); // админ видит ответы, поэтому не соревнуется
  if (!(await allow(env, `friends:${a.uid}`, 60, 600))) return fail("rate", 429, { "Retry-After": "600" });
  return reply(env, a.uid);
}

// { action, name } для людей, { action: "open", on } для приёма заявок, { action: "call", name, days }, { action: "take" | "drop", id }
export async function friendsPost(env, request) {
  const bad = checkPost(request);
  if (bad) return bad;
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  if (request.headers.get("X-CSRF") !== s.csrf) return fail("bad_csrf", 403);
  if (s.user.admin) return fail("admin", 403);
  const a = await access(env, request);
  if (!a.visible) return fail("closed", 403);
  const body = await readJson(request, 300);
  const act = body && Object.hasOwn(ACTIONS, body.action) ? ACTIONS[body.action] : null;
  if (!act) return fail("bad_request");
  if (!(await allow(env, `friends:do:${a.uid}`, 120, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
  const me = await q(env, "SELECT username FROM users WHERE id = ?1", a.uid).first();
  if (!me.username) return fail("no_username", 409);
  let other = null;
  if (act.person) {
    const name = readUsername(body.name);
    if (!name) return fail("bad_request");
    // поиск ограничен отдельно: иначе перебором можно собрать список учеников
    if (body.action === "ask" && !(await allow(env, `friends:find:${a.uid}`, 30, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
    other = await q(env,
      `SELECT u.id, u.friends_open, EXISTS (SELECT 1 FROM blocks WHERE user_id = u.id AND blocked_id = ?3) AS blocked_me,
              EXISTS (SELECT 1 FROM blocks WHERE user_id = ?3 AND blocked_id = u.id) AS blocked
         FROM users u WHERE u.username = ?1 AND ${PERSON}`, name, adminMail(env), a.uid).first();
    if (!other) return fail("not_found", 404);
    if (other.id === a.uid) return fail("self");
  }
  const error = await act.run(env, a.uid, other, body);
  return error || reply(env, a.uid);
}

const row = (env, x, y) => q(env, "SELECT from_id, state, accepted_at FROM friends WHERE a = ?1 AND b = ?2", ...pair(x, y)).first();
const drop = (env, x, y) => q(env, "DELETE FROM friends WHERE a = ?1 AND b = ?2", ...pair(x, y)).run();
// Незаконченные вызовы пары исчезают вместе с дружбой, законченные остаются в счёте побед.
const dropDuels = (env, x, y) => q(env,
  "DELETE FROM duels WHERE ((from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)) AND (ends_at IS NULL OR ends_at > ?3)", x, y, now()).run();

// Согласие на заявку от other. Предел проверяется в том же запросе: два согласия подряд его не обойдут.
async function agree(env, uid, other, states) {
  const [x, y] = pair(uid, other.id);
  const r = await q(env,
    `UPDATE friends SET accepted_at = ?1, state = 0 WHERE a = ?2 AND b = ?3 AND from_id = ?4 AND accepted_at IS NULL AND state IN (${states})
        AND ${friendCount("?2")} < ${MAX_FRIENDS} AND ${friendCount("?3")} < ${MAX_FRIENDS}`, now(), x, y, other.id).run();
  if (r.meta.changes) return null;
  const f = await row(env, uid, other.id);
  if (f?.accepted_at) return null;
  return f && f.from_id === other.id && states.split(",").includes(String(f.state)) ? fail("friends_full", 409) : fail("not_found", 404);
}

const ACTIONS = {
  ask: { person: true, async run(env, uid, other) {
    if (other.blocked) return fail("you_blocked", 409); // сначала надо самому снять свою блокировку
    const f = await row(env, uid, other.id);
    if (f?.accepted_at) return null;
    if (f && f.from_id === other.id && f.state !== 2) return agree(env, uid, other, "0,1,3"); // он уже звал сам: оба согласны
    if (f && f.from_id === uid && f.state !== 2) return null;
    if (!(await allow(env, `friends:ask:${uid}`, 20, DAY))) return fail("rate", 429, { "Retry-After": String(DAY) });
    const [x, y] = pair(uid, other.id);
    // отклонённая заявка после отзыва и новой отправки к получателю не возвращается
    const state = other.blocked_me || (f && f.from_id === uid) ? 1 : other.friends_open ? 0 : 3;
    await q(env,
      `INSERT INTO friends (a, b, from_id, state, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (a, b) DO UPDATE SET from_id = ?3, state = ?4, created_at = ?5 WHERE state = 2 AND accepted_at IS NULL`, x, y, uid, state, now()).run();
    return null;
  } },
  accept: { person: true, run: (env, uid, other) => agree(env, uid, other, "0") },
  decline: { person: true, async run(env, uid, other) {
    await q(env, "UPDATE friends SET state = 1 WHERE a = ?1 AND b = ?2 AND from_id = ?3 AND accepted_at IS NULL AND state = 0", ...pair(uid, other.id), other.id).run();
    return null;
  } },
  // Убрать друга или отозвать свою заявку.
  remove: { person: true, async run(env, uid, other) {
    const f = await row(env, uid, other.id);
    if (f?.accepted_at) { await drop(env, uid, other.id); await dropDuels(env, uid, other.id); }
    else if (f && f.from_id === uid) {
      if (f.state === 1) await q(env, "UPDATE friends SET state = 2 WHERE a = ?1 AND b = ?2 AND accepted_at IS NULL", ...pair(uid, other.id)).run();
      else if (f.state !== 2) await drop(env, uid, other.id);
    }
    return null;
  } },
  block: { person: true, async run(env, uid, other) {
    await q(env, "INSERT INTO blocks (user_id, blocked_id, created_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING", uid, other.id, now()).run();
    const f = await row(env, uid, other.id);
    if (f && (f.accepted_at || f.from_id === uid)) await drop(env, uid, other.id);
    else if (f && f.state !== 2) await q(env, "UPDATE friends SET state = 1 WHERE a = ?1 AND b = ?2 AND accepted_at IS NULL", ...pair(uid, other.id)).run();
    await dropDuels(env, uid, other.id);
    return null;
  } },
  unblock: { person: true, async run(env, uid, other) {
    await q(env, "DELETE FROM blocks WHERE user_id = ?1 AND blocked_id = ?2", uid, other.id).run();
    return null;
  } },
  open: { async run(env, uid, _, body) {
    if (typeof body.on !== "boolean") return fail("bad_request");
    await q(env, "UPDATE users SET friends_open = ?1 WHERE id = ?2", body.on ? 1 : 0, uid).run();
    return null;
  } },
  call: { person: true, async run(env, uid, other, body) {
    if (!DAYS.includes(body.days)) return fail("bad_request");
    const t = now();
    const [x, y] = pair(uid, other.id);
    await q(env, "DELETE FROM duels WHERE starts_at IS NULL AND created_at <= ?1 AND (from_id = ?2 OR to_id = ?2)", t - CALL_TTL, uid).run();
    if (!(await allow(env, `friends:call:${uid}`, 20, DAY))) return fail("rate", 429, { "Retry-After": String(DAY) });
    const live = "((d.from_id = ?1 AND d.to_id = ?2) OR (d.from_id = ?2 AND d.to_id = ?1)) AND (d.ends_at > ?3 OR (d.starts_at IS NULL AND d.created_at > ?3 - " + CALL_TTL + "))";
    const r = await q(env,
      `INSERT INTO duels (from_id, to_id, days, created_at) SELECT ?1, ?2, ?4, ?3
        WHERE EXISTS (SELECT 1 FROM friends WHERE a = ?5 AND b = ?6 AND accepted_at IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM duels d WHERE ${live}) AND ${duelCount("?1", "?3")} < ${MAX_DUELS}`, uid, other.id, t, body.days, x, y).run();
    if (r.meta.changes) return null;
    if (!(await row(env, uid, other.id))?.accepted_at) return fail("not_friends", 409);
    return fail((await q(env, `SELECT 1 AS x FROM duels d WHERE ${live}`, uid, other.id, t).first()) ? "duel_exists" : "duels_full", 409);
  } },
  take: { async run(env, uid, _, body) {
    if (!Number.isSafeInteger(body.id)) return fail("bad_request");
    const t = now();
    const mine = "id = ?1 AND to_id = ?2 AND starts_at IS NULL AND created_at > ?3 - " + CALL_TTL;
    const r = await q(env, `UPDATE duels SET starts_at = ?3, ends_at = ?3 + days * ${DAY} WHERE ${mine} AND ${duelCount("?2", "?3")} < ${MAX_DUELS}`, body.id, uid, t).run();
    if (r.meta.changes) return null;
    return (await q(env, `SELECT 1 AS x FROM duels WHERE ${mine}`, body.id, uid, t).first()) ? fail("duels_full", 409) : fail("not_found", 404);
  } },
  // Отказаться от вызова или отозвать свой. Начатый вызов отменить нельзя.
  drop: { async run(env, uid, _, body) {
    if (!Number.isSafeInteger(body.id)) return fail("bad_request");
    const r = await q(env, "DELETE FROM duels WHERE id = ?1 AND (from_id = ?2 OR to_id = ?2) AND starts_at IS NULL", body.id, uid).run();
    return r.meta.changes ? null : fail("not_found", 404);
  } },
};
