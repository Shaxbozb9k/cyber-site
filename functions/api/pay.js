// POST /api/pay { plan } — счёт в Telegram Stars для вошедшего пользователя. Ответ: { ok: true, url }.
import { allow, checkPost, fail, json, readJson } from "../_lib/core.js";
import { access } from "../_lib/academy.js";
import { invoicePayload, payOn, PLANS, allFree } from "../_lib/pay.js";
import { tgApi } from "../_lib/telegram.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  // пока всё бесплатно, счета не выставляются
  if (!payOn(env) || allFree(env)) return fail("disabled", 503);
  const a = await access(env, request);
  if (!a.uid) return fail("forbidden", 403);
  if (!(await allow(env, `pay:user:${a.uid}`, 10, 600))) return fail("rate", 429, { "Retry-After": "600" });
  const b = await readJson(request, 200);
  if (!b || !Object.prototype.hasOwnProperty.call(PLANS, b.plan)) return fail("bad_request");
  const { stars, days } = PLANS[b.plan];
  const res = await tgApi({ ...env, TELEGRAM_BOT_TOKEN: env.PAY_BOT_TOKEN }, "createInvoiceLink", {
    title: "CyberZen Academy",
    description: `Подписка / obuna / subscription: ${days} дн. / kun / days`,
    payload: invoicePayload(a.uid, b.plan),
    currency: "XTR",
    prices: [{ label: `${days} days`, amount: stars }],
  });
  return res?.ok ? json({ ok: true, url: res.result }) : fail("telegram", 502);
}
