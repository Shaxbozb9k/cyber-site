// POST /api/forgot { email, lang } — запрос ссылки для сброса пароля.
// Всегда отвечает 202, есть такая почта или нет, и тратит примерно одно и то же время:
// по ответу нельзя узнать, кто зарегистрирован.
import { langOf } from "../_lib/lang.js";
import {
  allowAll, audit, checkPost, cleanEmail, clientIp, fail, json, mailConfigured, newResetToken, readJson, sendResetMail,
} from "../_lib/core.js";

export async function onRequestPost({ request, env, waitUntil }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mailConfigured(env)) return fail("mail_unavailable", 503);

  const body = await readJson(request);
  const email = body && cleanEmail(body.email);
  if (!email) return fail("bad_email");
  const lang = langOf(request);

  const ip = clientIp(request);
  const allowed = await allowAll(env, [
    [`forgot:ip:${ip}`, 5, 3600],
    [`forgot:pair:${ip}:${email}`, 3, 3600],
    [`forgot:email:${email}`, 12, 3600],
  ]);
  if (!allowed) {
    await audit(env, request, "reset.blocked", email);
    return fail("rate", 429, { "Retry-After": "3600" });
  }

  // Ссылка уходит и неподтверждённому аккаунту: так владелец почты забирает аккаунт, заведённый кем-то с чужим паролем.
  const row = await env.DB.prepare("SELECT id FROM users WHERE email = ?1").bind(email).first();
  if (row) {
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
