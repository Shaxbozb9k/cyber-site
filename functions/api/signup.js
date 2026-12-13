// POST /api/signup  { email, password, lang }
// Всегда отвечает одинаково (202), есть такая почта или нет: по ответу нельзя узнать, кто зарегистрирован.
import {
  allow, audit, checkPost, cleanEmail, clientIp, fail, json, mailConfigured, newVerifyToken,
  passwordProblem, passwordRecord, readJson, sendVerifyMail, now,
} from "../_lib/core.js";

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
  const lang = body.lang === "uz" ? "uz" : "ru";

  const ip = clientIp(request);
  const okIp = await allow(env, `signup:ip:${ip}`, 5, 3600);
  const okMail = await allow(env, `signup:email:${email}`, 3, 3600);
  if (!okIp || !okMail) {
    await audit(env, request, "signup.blocked", email);
    return fail("rate", 429, { "Retry-After": "3600" });
  }

  // Хеш считается всегда, чтобы время ответа не выдавало, занята ли почта.
  const rec = await passwordRecord(body.password);
  const existing = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ?1").bind(email).first();

  let userId = null;
  if (!existing) {
    try {
      const r = await env.DB.prepare(
        "INSERT INTO users (email, pw_hash, pw_salt, pw_iter, email_verified, created_at) VALUES (?1, ?2, ?3, ?4, 0, ?5)"
      ).bind(email, rec.hash, rec.salt, rec.iter, now()).run();
      userId = r.meta.last_row_id;
    } catch {
      // две регистрации одной почты одновременно: вторая молча пропускается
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
