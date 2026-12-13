// POST /api/signup  { email, password, password2, first_name, last_name, middle_name?, birth_date, country, region?, city, username, terms }
// Всегда отвечает одинаково (202), есть такая почта или нет: по ответу нельзя узнать, кто зарегистрирован.
import {
  allow, audit, checkPost, cleanEmail, clientIp, fail, json, mailConfigured, newVerifyToken,
  passwordProblem, passwordRecord, readJson, sendVerifyMail, now,
} from "../_lib/core.js";

const NAME_RE = /^[\p{L}][\p{L}\p{M} '\-.]{0,48}[\p{L}.]$|^[\p{L}]$/u;
const PLACE_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} '\-.,()]{0,58}[\p{L}\p{N})]$/u;
const RESERVED = new Set(["admin", "administrator", "root", "support", "cyberzen", "cyphern", "moderator", "system", "null", "undefined"]);
const tidy = (v) => (typeof v === "string" ? v.normalize("NFC").trim().replace(/\s+/g, " ") : "");

// Проверяет анкету. Возвращает { error } с кодом ошибки или { profile } с очищенными полями.
function readProfile(body) {
  const first = tidy(body.first_name), last = tidy(body.last_name), middle = tidy(body.middle_name);
  if (!NAME_RE.test(first)) return { error: "bad_first" };
  if (!NAME_RE.test(last)) return { error: "bad_last" };
  if (middle && !NAME_RE.test(middle)) return { error: "bad_middle" };
  const birth = typeof body.birth_date === "string" ? body.birth_date.trim() : "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth);
  if (!m) return { error: "bad_birth" };
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return { error: "bad_birth" };
  const today = new Date();
  let age = today.getUTCFullYear() - d.getUTCFullYear();
  if (today.getUTCMonth() < d.getUTCMonth() || (today.getUTCMonth() === d.getUTCMonth() && today.getUTCDate() < d.getUTCDate())) age--;
  if (age < 0 || age > 120) return { error: "bad_birth" };
  if (age < 13) return { error: "too_young" };
  const country = tidy(body.country), city = tidy(body.city), region = tidy(body.region);
  if (!PLACE_RE.test(country)) return { error: "bad_country" };
  if (region && !PLACE_RE.test(region)) return { error: "bad_region" };
  if (!PLACE_RE.test(city)) return { error: "bad_city" };
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  if (!/^[a-z0-9][a-z0-9_.-]{2,23}$/.test(username) || RESERVED.has(username)) return { error: "bad_username" };
  if (body.terms !== true) return { error: "no_terms" };
  return { profile: { first, last, middle: middle || null, birth, country, region: region || null, city, username } };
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
        "INSERT INTO users (email, pw_hash, pw_salt, pw_iter, email_verified, created_at, first_name, last_name, middle_name, birth_date, country, region, city, username, terms_at) " +
        "VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7, ?8, ?9, ?10, ?13, ?11, ?12, ?5)"
      ).bind(email, rec.hash, rec.salt, rec.iter, now(), pf.first, pf.last, pf.middle, pf.birth, pf.country, pf.city, pf.username, pf.region).run();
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
