// Бот проверки отчётов: GET подключает вебхук, POST принимает кнопки и /start от владельца.
import { allow, fail, json, readJson, safeEqual } from "../_lib/core.js";
import { finalize, now } from "../_lib/exam.js";
import { examBot, examOwner, hookSecret, register, sendReport } from "../_lib/exambot.js";
import { tgApi } from "../_lib/telegram.js";

const enc = new TextEncoder();
const ok = () => json({ ok: true });

// секретов не раскрывает и ставит вебхук только на свой же адрес
export async function onRequestGet({ request, env }) {
  if (!env.EXAM_BOT_TOKEN) return fail("not_found", 404);
  if (!(await allow(env, "exambot:hook", 5, 600))) return fail("rate", 429);
  return json({ ok: await register(env, new URL(request.url).origin) });
}

export async function onRequestPost({ request, env }) {
  const owner = examOwner(env);
  if (!env.EXAM_BOT_TOKEN || !owner) return fail("not_found", 404);
  const got = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!safeEqual(enc.encode(got), enc.encode(await hookSecret(env)))) return fail("unauthorized", 401);
  const update = await readJson(request, 200000);
  if (!update) return ok();
  const origin = new URL(request.url).origin;
  const say = (text) => tgApi(examBot(env), "sendMessage", { chat_id: owner, text });

  const cq = update.callback_query;
  if (cq) {
    if (String(cq.from?.id) !== owner || String(cq.message?.chat?.id) !== owner) return ok();
    const m = /^ex:(ok|no):(\d{1,9})$/.exec(cq.data || "");
    if (!m) return ok();
    // только ожидающая попытка: повторное нажатие ничего не меняет
    const row = await env.DB.prepare(
      "UPDATE exam_attempts SET review = ?2, passed_at = CASE WHEN ?2 = 'ok' THEN ?3 END WHERE id = ?1 AND review = 'wait' RETURNING id"
    ).bind(Number(m[2]), m[1], now()).first();
    await tgApi(examBot(env), "answerCallbackQuery", { callback_query_id: cq.id });
    await tgApi(examBot(env), "editMessageReplyMarkup", { chat_id: owner, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } });
    await say(!row ? "Эта попытка уже проверена." : m[1] === "ok" ? `Принято. Ученик по попытке №${row.id} может получить сертификат.` : `Отклонено: попытка №${row.id}.`);
    return ok();
  }

  const msg = update.message;
  if (String(msg?.chat?.id) !== owner || String(msg?.from?.id) !== owner) return ok();
  // /start: закрыть просроченные попытки и показать всё, что ждёт проверки
  const late = await env.DB.prepare("SELECT * FROM exam_attempts WHERE score IS NULL AND passed_at IS NULL AND ends_at <= ?1 LIMIT 20").bind(now()).all();
  for (const a of late.results) await finalize(env, a, origin);
  const fresh = new Set(late.results.map((a) => a.id));
  const waiting = await env.DB.prepare("SELECT * FROM exam_attempts WHERE review = 'wait' ORDER BY id LIMIT 10").bind().all();
  for (const a of waiting.results) if (!fresh.has(a.id)) await sendReport(env, a, origin);
  if (!waiting.results.length) await say("Отчётов на проверку нет. Новые придут сюда сами.");
  return ok();
}
