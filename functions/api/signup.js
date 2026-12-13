// POST /api/signup  { email, password, password2, first_name, last_name, middle_name?, birth_date, country, city, username, terms }
// Всегда отвечает одинаково (202), есть такая почта или нет: по ответу нельзя узнать, кто зарегистрирован.
import {
  allow, audit, checkPost, cleanEmail, clientIp, fail, json, mailConfigured, newVerifyToken,
  passwordProblem, passwordRecord, readJson, sendVerifyMail, now,
} from "../_lib/core.js";
import { readPerson } from "../_lib/profile.js";

const RESERVED = new Set(["admin", "administrator", "root", "support", "cyberzen", "cyphern", "moderator", "system", "null", "undefined"]);

// Проверяет анкету целиком: личные данные, никнейм, согласие. Возвращает { error } или { profile }.
function readProfile(body) {
  const p = readPerson(body);
  if (p.error) return p;
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  if (!/^[a-z0-9][a-z0-9_.-]{2,23}$/.test(username) || RESERVED.has(username)) return { error: "bad_username" };
  if (body.terms !== true) return { error: "no_terms" };
  return { profile: { ...p.person, username } };
}

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  // Если письма отправлять нечем, регистрировать нельзя: человек не сможет подтвердить почту.
  if (!mailConfigured(env)) return fail("mail_unavailable", 503);

  const body = await readJson(request);
  if (!body) return fail("bad_json");
  const email = cleanEmail(body.email);
  if (!email) return fail("bad_email");
  const problem = passwordProblem(body.password, email);
  if (problem) return fail(problem);
  if (body.password2 !== body.password) return fail("pw_mismatch");
  const prof = readProfile(body);
  if (prof.error) return fail(prof.error);
  const pf = prof.profile;
  const lang = "ru";

  const ip = clientIp(request);
  const okIp = await allow(env, `signup:ip:${ip}`, 5, 3600);
  const okMail = await allow(env, `signup:email:${email}`, 3, 3600);
  if (!okIp || !okMail) {
    await audit(env, request, "signup.blocked", email);
    return fail("rate", 429, { "Retry-After": "3600" });
  }

  // Хеш считается всегда, чтобы время ответа не выдавало, занята ли почта.
  const rec = await passwordRecord(body.password);
  const nameTaken = await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(pf.username).first();
  const existing = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ?1").bind(email).first();

  let userId = null;
  // Никнейм не секрет (он нужен как публичное имя), поэтому занятый ник можно назвать прямо.
  if (nameTaken && (!existing || nameTaken.id !== existing.id)) return fail("username_taken", 409);
  if (!existing) {
    try {
      const r = await env.DB.prepare(
        "INSERT INTO users (email, pw_hash, pw_salt, pw_iter, email_verified, created_at, first_name, last_name, middle_name, birth_date, country, city, username, terms_at) " +
        "VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?5)"
      ).bind(email, rec.hash, rec.salt, rec.iter, now(), pf.first, pf.last, pf.middle, pf.birth, pf.country, pf.city, pf.username).run();
      userId = r.meta.last_row_id;
    } catch (e) {
      // ник занят другим в ту же секунду: сообщаем; иначе это две регистрации одной почты, вторая молча пропускается
      if (/username/i.test(String(e && e.message))) return fail("username_taken", 409);
    }
  } else if (existing.email_verified === 0) {
    userId = existing.id; // письмо не дошло или потерялось: отправляем заново, пароль не трогаем
  }

  if (userId) {
    await audit(env, request, existing ? "signup.resend" : "signup", email);
    const token = await newVerifyToken(env, userId);
    const sent = await sendVerifyMail(env, request, email, token, lang);
    if (!sent) console.error("verify mail was not sent");
  }
  return json({ ok: true }, 202);
}
