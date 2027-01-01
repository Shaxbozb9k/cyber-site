// GET  /api/profile — анкета вошедшего пользователя (и его почта: её показываем, но менять нельзя).
// POST /api/profile { first_name, last_name, middle_name?, birth_date, country, city, username? } — сохранить правки.
// Почта не меняется: она связана со входом и письмами. Никнейм меняют обычные пользователи. Администратор задаёт его один раз, потом он закреплён.
// Администратору анкета доступна только после второго шага.
// У администратора личные поля необязательны: его учётка заведена раньше анкеты.
import { allow, audit, checkPost, fail, getSession, json, readJson } from "../_lib/core.js";
import { readPerson, readUsername } from "../_lib/profile.js";

const COLS = "first_name, last_name, middle_name, birth_date, country, city, username";

export async function onRequestGet({ request, env }) {
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  if (s.user.admin && s.user.mfa !== "ok") return fail("mfa", 403);
  const p = await env.DB.prepare(`SELECT ${COLS} FROM users WHERE id = ?1`).bind(s.user.id).first();
  return json({ profile: { ...(p || {}), email: s.user.email, admin: s.user.admin } });
}

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  if (request.headers.get("X-CSRF") !== s.csrf) return fail("bad_csrf", 403);
  if (s.user.admin && s.user.mfa !== "ok") return fail("mfa", 403);
  if (!(await allow(env, `profile:user:${s.user.id}`, 20, 3600))) return fail("rate", 429, { "Retry-After": "3600" });

  const body = await readJson(request);
  if (!body) return fail("bad_json");
  const r = readPerson(body, s.user.admin);
  if (r.error) return fail(r.error);
  const p = r.person;

  const cur = await env.DB.prepare("SELECT username FROM users WHERE id = ?1").bind(s.user.id).first();
  let username = cur ? cur.username : null;
  if (body.username !== undefined && String(body.username).trim().toLowerCase() !== (username || "")) {
    if (s.user.admin && username) return fail("admin_username", 403);
    const u = readUsername(body.username);
    if (!u) return fail("bad_username");
    const taken = await env.DB.prepare("SELECT id FROM users WHERE username = ?1 AND id <> ?2").bind(u, s.user.id).first();
    if (taken) return fail("username_taken", 409);
    if (!(await allow(env, `username:user:${s.user.id}`, 3, 86400))) return fail("rate", 429, { "Retry-After": "86400" });
    username = u;
  }
  try {
    await env.DB.prepare(
      "UPDATE users SET first_name = ?1, last_name = ?2, middle_name = ?3, birth_date = ?4, country = ?5, city = ?6, username = ?7 WHERE id = ?8"
    ).bind(p.first, p.last, p.middle, p.birth, p.country, p.city, username, s.user.id).run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e && e.message))) return fail("username_taken", 409);
    throw e;
  }
  if (cur && username !== cur.username) await audit(env, request, "profile.username", s.user.email, `${cur.username || ""} -> ${username}`);
  await audit(env, request, "profile.updated", s.user.email);
  return json({ ok: true });
}
