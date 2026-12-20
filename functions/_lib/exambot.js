// Отдельный бот проверки экзаменационных отчётов. Нужен только секрет EXAM_BOT_TOKEN (и общий OWNER_CHAT_ID).
import { tgApi } from "./telegram.js";

export const EXAM_PATH = "/api/exambot";
export const examBot = (env) => ({ ...env, TELEGRAM_BOT_TOKEN: env.EXAM_BOT_TOKEN });
export const examOwner = (env) => String(env.OWNER_CHAT_ID || "").trim();

// секрет вебхука выводится из токена: отдельно его задавать не нужно
export async function hookSecret(env) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`exam-webhook:${env.EXAM_BOT_TOKEN}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function register(env, origin) {
  const site = String(env.SITE_ORIGIN || origin || "").replace(/\/$/, "");
  if (!env.EXAM_BOT_TOKEN || !site) return false;
  const res = await tgApi(examBot(env), "setWebhook", { url: `${site}${EXAM_PATH}`, secret_token: await hookSecret(env), allowed_updates: ["message", "callback_query"] });
  return !!res?.ok;
}

// Отчёт без parse_mode: текст ученика не может стать разметкой или ссылкой. Кнопки — под последним куском.
export async function sendReport(env, attempt, origin) {
  if (!env.EXAM_BOT_TOKEN || !examOwner(env)) return false;
  await register(env, origin);
  const user = await env.DB.prepare("SELECT username, email FROM users WHERE id = ?1").bind(attempt.user_id).first();
  const head = `Отчёт по экзамену №${attempt.id}\n${user?.username || "?"} (${user?.email || "?"})\n${attempt.track === "red" ? "Red team" : "Blue team"}, балл ${attempt.score}/100, уходов со страницы: ${attempt.leaves}\n\n`;
  const parts = (head + attempt.report).match(/[\s\S]{1,3800}/g);
  let ok = true;
  for (const [i, text] of parts.entries()) {
    const last = i === parts.length - 1;
    const res = await tgApi(examBot(env), "sendMessage", {
      chat_id: examOwner(env), text, disable_web_page_preview: true,
      ...(last ? { reply_markup: { inline_keyboard: [[{ text: "✅ Принять", callback_data: `ex:ok:${attempt.id}` }, { text: "❌ Отклонить", callback_data: `ex:no:${attempt.id}` }]] } } : {}),
    });
    ok = ok && !!res?.ok;
  }
  return ok;
}
