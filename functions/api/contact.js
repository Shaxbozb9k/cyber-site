// POST /api/contact { name, email, message, website } — сообщение из формы связи сохраняется в базе.
// Защита: Origin и JSON, поле-ловушка для ботов (website), ограничение частоты по адресу и общий дневной предел,
// проверка длины и формата, удаление управляющих символов. Читает сообщения только админ.
import { allow, checkPost, cleanEmail, clientIp, fail, json, now, readJson } from "../_lib/core.js";
import { maskEmail, sendOwner, tgEscape } from "../_lib/telegram.js";

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const clean = (s) => String(s ?? "").replace(CONTROL, "").trim();
const oneLine = (s) => clean(s).replace(/[\r\n]+/g, " ");

export async function onRequestPost({ request, env, waitUntil }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const body = await readJson(request, 8000);
  if (!body) return fail("bad_json");

  // Бот заполнил скрытое поле: делаем вид, что всё принято, но ничего не сохраняем.
  if (typeof body.website === "string" && body.website !== "") return json({ ok: true }, 202);

  const name = oneLine(body.name);
  const email = cleanEmail(oneLine(body.email));
  const message = clean(body.message);
  if (!name || name.length > 80) return fail("bad_name");
  if (!email) return fail("bad_email");
  if (message.length < 10 || message.length > 2000) return fail("bad_msg");

  const okIp = await allow(env, `contact:ip:${clientIp(request)}`, 5, 3600);
  const okAll = await allow(env, "contact:all", 300, 86400); // потолок на случай распределённого спама
  if (!okIp || !okAll) return fail("rate", 429, { "Retry-After": "3600" });

  await env.DB.prepare("INSERT INTO messages (name, email, body, created_at, is_read) VALUES (?1, ?2, ?3, ?4, 0)")
    .bind(name, email, message, now()).run();

  // Уведомление владельцу в Telegram: имя, почта с маской и начало текста. Полный текст по команде /messages.
  // Отправка идёт в фоне (waitUntil), поэтому форма отвечает без задержки; сбой Telegram форму не ломает.
  const preview = Array.from(message.replace(/\s+/g, " ")).slice(0, 300).join("");
  const note = sendOwner(env, `<b>Новое сообщение с сайта</b>\nОт: ${tgEscape(name)} (${tgEscape(maskEmail(email))})\n${tgEscape(preview)}\n\nВсе непрочитанные: /messages`, 5000).catch(() => null);
  if (typeof waitUntil === "function") waitUntil(note);
  return json({ ok: true }, 202);
}
