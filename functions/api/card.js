// POST /api/card { plan, method, receipt } — заявка «я перевёл на карту» с фото квитанции. Доступ сам не открывается.
// Квитанция сразу уходит владельцу в Telegram и на сайте не сохраняется (в базе только номер файла в Telegram).
import { allow, checkPost, fail, json, readJson, unb64 } from "../_lib/core.js";
import { access, langOf } from "../_lib/academy.js";
import { allFree } from "../_lib/pay.js";
import { amountText, cardMethods, currencyOf, lastRequest, rates, requestText, sendReceipt, USD } from "../_lib/card.js";

const MAX_BYTES = 1_500_000;

// Только JPEG: браузер сам сжимает в него любое выбранное фото.
function readReceipt(value) {
  if (typeof value !== "string" || !value.startsWith("data:image/jpeg;base64,")) return null;
  try {
    const bytes = unb64(value.slice(23));
    return bytes.length > 100 && bytes.length <= MAX_BYTES && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null;
  } catch (_) { return null; }
}

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const methods = cardMethods(env);
  if (!methods.length || allFree(env)) return fail("disabled", 503);
  const a = await access(env, request);
  if (!a.uid) return fail("forbidden", 403);
  const b = await readJson(request, 2_100_000);
  const receipt = readReceipt(b?.receipt);
  if (!receipt || !Object.prototype.hasOwnProperty.call(USD, b.plan) || !methods.some((x) => x.id === b.method)) return fail("bad_request");
  if (!(await allow(env, `card:user:${a.uid}`, 3, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
  if ((await lastRequest(env, a.uid))?.status === "new") return fail("pending", 409);
  const amount = amountText(b.method, b.plan, currencyOf(request, langOf(request)), await rates());
  const res = await env.DB.prepare("INSERT INTO card_requests (user_id, plan, method, amount, last4, paid_note, status, created_at) VALUES (?1, ?2, ?3, ?4, '', '', 'new', ?5)")
    .bind(a.uid, b.plan, b.method, amount, Math.floor(Date.now() / 1000)).run();
  const id = res.meta.last_row_id;
  const user = await env.DB.prepare("SELECT email, username FROM users WHERE id = ?1").bind(a.uid).first();
  const file = await sendReceipt(env, receipt, requestText({ id, plan: b.plan, method: b.method, amount, ...user }), id);
  if (!file) {
    // владелец не получил заявку: убираем её, чтобы человек мог отправить ещё раз
    await env.DB.prepare("DELETE FROM card_requests WHERE id = ?1").bind(id).run();
    return fail("telegram", 502);
  }
  await env.DB.prepare("UPDATE card_requests SET paid_note = ?2 WHERE id = ?1").bind(id, file).run();
  return json({ ok: true });
}
