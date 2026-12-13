// POST /api/resend  { email, lang } — повторная отправка письма с подтверждением.
// Всегда отвечает 202: нельзя узнать, есть ли такая почта.
import {
  allow, checkPost, cleanEmail, clientIp, fail, json, mailConfigured, newVerifyToken, readJson, sendVerifyMail,
} from "../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mailConfigured(env)) return fail("mail_unavailable", 503);

  const body = await readJson(request);
  const email = body && cleanEmail(body.email);
  if (!email) return fail("bad_email");
  const lang = body.lang === "uz" ? "uz" : "ru";

  const okIp = await allow(env, `resend:ip:${clientIp(request)}`, 5, 3600);
  const okMail = await allow(env, `resend:email:${email}`, 3, 3600);
  if (!okIp || !okMail) return fail("rate", 429, { "Retry-After": "3600" });

  const row = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ?1").bind(email).first();
  if (row && row.email_verified === 0) {
    const token = await newVerifyToken(env, row.id);
    if (!(await sendVerifyMail(env, request, email, token, lang))) console.error("verify mail was not sent");
  }
  return json({ ok: true }, 202);
}
