// POST /api/forgot { email, lang } — запрос ссылки для сброса пароля.
// Всегда отвечает 202, есть такая почта или нет, и тратит примерно одно и то же время:
// по ответу нельзя узнать, кто зарегистрирован. Письмо уходит только подтверждённым аккаунтам.
import {
  allow, audit, checkPost, cleanEmail, clientIp, fail, json, mailConfigured, newResetToken, readJson, sendResetMail,
} from "../_lib/core.js";

export async function onRequestPost({ request, env, waitUntil }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mailConfigured(env)) return fail("mail_unavailable", 503);

  const body = await readJson(request);
  const email = body && cleanEmail(body.email);
  if (!email) return fail("bad_email");
  const lang = body.lang === "uz" ? "uz" : "ru";

  const okIp = await allow(env, `forgot:ip:${clientIp(request)}`, 5, 3600);
  const okMail = await allow(env, `forgot:email:${email}`, 3, 3600);
  if (!okIp || !okMail) {
    await audit(env, request, "reset.blocked", email);
    return fail("rate", 429, { "Retry-After": "3600" });
  }

  const row = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ?1").bind(email).first();
  if (row && row.email_verified === 1) {
    // Токен и письмо готовятся уже после ответа, чтобы время ответа не выдавало существование аккаунта.
    const job = (async () => {
      await audit(env, request, "reset.request", email);
      const token = await newResetToken(env, row.id);
      if (!(await sendResetMail(env, request, email, token, lang))) console.error("reset mail was not sent");
    })();
    if (typeof waitUntil === "function") waitUntil(job);
    else await job;
  }
  return json({ ok: true }, 202);
}
