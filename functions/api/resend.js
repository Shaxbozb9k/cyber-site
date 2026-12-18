// POST /api/resend  { email, lang } — повторная отправка письма с подтверждением.
// Всегда отвечает 202: нельзя узнать, есть ли такая почта.
import { langOf } from "../_lib/lang.js";
import {
  allowAll, checkPost, cleanEmail, clientIp, fail, json, mailConfigured, newVerifyToken, readJson, sendVerifyMail,
} from "../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mailConfigured(env)) return fail("mail_unavailable", 503);

  const body = await readJson(request);
  const email = body && cleanEmail(body.email);
  if (!email) return fail("bad_email");
  const lang = langOf(request);

  const ip = clientIp(request);
  const allowed = await allowAll(env, [
    [`resend:ip:${ip}`, 5, 3600],
    [`resend:pair:${ip}:${email}`, 3, 3600],
    [`resend:email:${email}`, 12, 3600],
  ]);
  if (!allowed) return fail("rate", 429, { "Retry-After": "3600" });

  const row = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ?1").bind(email).first();
  if (row && row.email_verified === 0) {
    const token = await newVerifyToken(env, row.id);
    if (!(await sendVerifyMail(env, request, email, token, lang))) console.error("verify mail was not sent");
  }
  return json({ ok: true }, 202);
}
