// Помощники Telegram-бота: вызов API, разбор пересылки, сборка черновика статьи.
// Секреты (TELEGRAM_BOT_TOKEN и др.) задаются в панели Cloudflare, в коде их нет и в журнал они не попадают.
import { esc } from "./render.js";

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const TG_USER = /^[A-Za-z0-9_]{4,32}$/;

// Экранирование для parse_mode "HTML" в сообщениях бота.
export const tgEscape = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Вызов Bot API. Любой сбой (сеть, таймаут, не-JSON) даёт null: бот не должен ронять сайт.
export async function tgApi(env, method, payload, timeoutMs = 5000) {
  if (!env.TELEGRAM_BOT_TOKEN) return null;
  try {
    // TELEGRAM_API_BASE нужен только для локальных проверок с поддельным Telegram; в бою не задаётся.
    const base = String(env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/$/, "");
    const res = await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return await res.json();
  } catch {
    return null;
  }
}

// «Сегодня» по Ташкенту (UTC+5, без перехода на летнее время): так же, как в VISIBLE_POST.
export const tashkentToday = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);

// Откуда переслан пост. Новый формат (forward_origin) и старый (forward_from_chat) поддерживаются оба.
// Пересылка от пользователя или скрытого автора нам не подходит: нужен именно канал.
export function forwardSource(msg) {
  const o = msg && msg.forward_origin;
  let chat = null, messageId = null;
  if (o && o.type === "channel" && o.chat) { chat = o.chat; messageId = o.message_id; }
  else if (msg && msg.forward_from_chat && msg.forward_from_message_id) { chat = msg.forward_from_chat; messageId = msg.forward_from_message_id; }
  if (!chat || !Number.isSafeInteger(chat.id) || !Number.isSafeInteger(messageId) || messageId <= 0) return null;
  return {
    chatId: chat.id,
    messageId,
    title: String(chat.title || "канал").replace(CONTROL, "").trim().slice(0, 100) || "канал",
    username: typeof chat.username === "string" && TG_USER.test(chat.username) ? chat.username : null,
  };
}

// Обрезка по символам (не режет суррогатные пары), с многоточием.
const cut = (s, n) => {
  const a = Array.from(s);
  return a.length <= n ? s : a.slice(0, n - 1).join("").trimEnd() + "…";
};

// Черновик статьи из пересылки: короткая выжимка и ссылка на источник. Чужой пост целиком не копируем.
// Возвращает поля для таблицы posts или null, если текста нет.
export function buildDraft(src, rawText) {
  const text = String(rawText || "").replace(/\r\n?/g, "\n").replace(CONTROL, "").trim();
  if (!text) return null;
  const firstLine = text.split("\n").map((l) => l.trim()).find(Boolean) || "";
  const title = cut(firstLine.replace(/\s+/g, " "), 120) || `Пост из канала ${src.title}`;
  const excerpt = cut(text, 300);
  const summary = cut(excerpt.replace(/\s+/g, " "), 200);
  const paragraphs = excerpt.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n");
  const source = src.username
    ? `<p>Источник: <a href="https://t.me/${src.username}/${src.messageId}">${esc(src.title)}</a></p>`
    : `<p>Источник: ${esc(src.title)}</p>`;
  const slug = `tg-${Math.abs(src.chatId)}-${src.messageId}`;
  if (!SLUG.test(slug)) return null;
  return { slug, title, summary, body: `${paragraphs}\n${source}`, excerpt };
}

// ---------- маски: персональные данные уходят в Telegram только в урезанном виде ----------
// Почта: первая буква + *** + домен (d***@gmail.com). Пустое значение даёт «—».
export function maskEmail(v) {
  const s = String(v || "").trim();
  const at = s.lastIndexOf("@");
  if (at < 1) return s ? "***" : "—";
  return `${Array.from(s.slice(0, at))[0]}***${s.slice(at)}`;
}

// IP: у IPv4 скрыт последний октет (203.0.113.x), у IPv6 оставлены первые три группы.
export function maskIp(v) {
  const s = String(v || "").trim();
  if (!s) return "—";
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return s.replace(/\.\d{1,3}$/, ".x");
  if (s.includes(":")) return s.split(":").slice(0, 3).join(":") + "::x";
  return s; // например «local» при локальной проверке
}

// Время по Ташкенту (UTC+5): «14:05 14.12».
export function fmtTime(unixSec) {
  const d = new Date((Number(unixSec) + 5 * 3600) * 1000);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}`;
}

// Уведомления включены, если бот настроен и не выключен аварийным переключателем.
export const ownerAlertsOn = (env) => !!(env.TELEGRAM_BOT_TOKEN && env.OWNER_CHAT_ID) && env.TELEGRAM_DISABLED !== "1";

// Сообщение владельцу. Короткий таймаут: уведомление не должно задерживать сайт.
export const sendOwner = (env, text, timeoutMs = 1500) =>
  ownerAlertsOn(env)
    ? tgApi(env, "sendMessage", { chat_id: String(env.OWNER_CHAT_ID).trim(), text: text.slice(0, 3900), parse_mode: "HTML", disable_web_page_preview: true }, timeoutMs)
    : Promise.resolve(null);
