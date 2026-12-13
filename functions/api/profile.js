// GET  /api/profile — анкета вошедшего пользователя.
// POST /api/profile { first_name, last_name, middle_name?, birth_date, country, city } — сохранить правки.
// Почту и никнейм здесь менять нельзя: почта связана со входом и письмами, никнейм задаётся при регистрации.
import { allow, audit, checkPost, fail, getSession, json, readJson } from "../_lib/core.js";
import { readPerson } from "../_lib/profile.js";

const COLS = "first_name, last_name, middle_name, birth_date, country, city, username";

export async function onRequestGet({ request, env }) {
  const s = await getSession(env, request);
  if (!s) return fail("auth", 401);
  const p = await env.DB.prepare(`SELECT ${COLS} FROM users WHERE id = ?1`).bind(s.user.id).first();
  return json({ profile: p || {} });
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
  const r = readPerson(body);
  if (r.error) return fail(r.error);
  const p = r.person;
  await env.DB.prepare(
    "UPDATE users SET first_name = ?1, last_name = ?2, middle_name = ?3, birth_date = ?4, country = ?5, city = ?6 WHERE id = ?7"
  ).bind(p.first, p.last, p.middle, p.birth, p.country, p.city, s.user.id).run();
  await audit(env, request, "profile.updated", s.user.email);
  return json({ ok: true });
}
