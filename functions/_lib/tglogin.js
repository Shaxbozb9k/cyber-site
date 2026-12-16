// Подтверждение входа администратора через Telegram (этап M8).
// Как работает: после пароля сайт показывает число, а бот присылает кнопки с числами; нужно нажать совпадающее.
// Верное число ставит sessions.mfa_ok = 1 (так же, как код из приложения). Неверное число или «Это не я»
// закрывает вход админа на 15 минут, сбрасывает его сессии и поднимает тревогу.
import { allow, audit, isAdmin, now, safeEqual } from "./core.js";
import { sign } from "./tgactions.js";
import { fmtTime, maskIp, ownerAlertsOn, tgApi, tgEscape } from "./telegram.js";

export const TTL = 120;          // сколько секунд живёт запрос
export const LOCK_SECONDS = 900; // на сколько закрывается вход админа после «Это не я»
const LOCK_KEY = "admin_lock_until";
const enc = new TextEncoder();
const e = tgEscape;

// ---------- блокировка входа админа ----------
// Момент (unix), до которого вход закрыт, или 0. Сбой чтения даёт 0: блокировка не должна ронять вход.
export async function adminLockedUntil(env) {
  try {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(LOCK_KEY).first();
    const t = r ? Number(r.value) : 0;
    return Number.isFinite(t) && t > now() ? t : 0;
  } catch {
    return 0;
  }
}

// Закрыть вход админа, сбросить его сессии, отклонить все ожидающие запросы.
export async function lockAdmin(env) {
  const until = now() + LOCK_SECONDS;
  const admin = (env.ADMIN_EMAIL || "").trim().toLowerCase();
  const stmts = [
    env.DB.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).bind(LOCK_KEY, String(until), now()),
    env.DB.prepare("UPDATE tg_challenges SET status = 'denied' WHERE status = 'pending'"),
    env.DB.prepare("DELETE FROM settings WHERE key = 'mfa_tg_intent'"), // отложенное «включить Telegram» отменяется
  ];
  if (admin) stmts.push(env.DB.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ?1)").bind(admin));
  await env.DB.batch(stmts);
  return until;
}

// Снять блокировку. Возвращает true, если она была.
export async function unlockAdmin(env) {
  const was = await adminLockedUntil(env);
  await env.DB.prepare("DELETE FROM settings WHERE key = ?1").bind(LOCK_KEY).run();
  return was > 0;
}

// ---------- описание того, кто входит (для сообщения в Telegram) ----------
function browserOf(ua) {
  const s = String(ua || "");
  const b = /Edg\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /Firefox\//.test(s) ? "Firefox"
    : /Chrome\/|CriOS\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : null;
  const o = /Windows NT/.test(s) ? "Windows" : /Android/.test(s) ? "Android" : /iPhone|iPad|iPod/.test(s) ? "iOS"
    : /Mac OS X/.test(s) ? "macOS" : /Linux/.test(s) ? "Linux" : null;
  if (!b && !o) return "неизвестный браузер";
  return [b || "браузер", o && `на ${o}`].filter(Boolean).join(" ");
}

function countryOf(request) {
  const code = String(request.headers.get("CF-IPCountry") || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === "XX" || code === "T1") return "страна неизвестна";
  try {
    return new Intl.DisplayNames(["ru"], { type: "region" }).of(code) || code;
  } catch {
    return code;
  }
}

// Шесть разных двузначных чисел в случайном порядке и одно из них верное.
function pickNumbers() {
  const buf = new Uint32Array(1);
  const set = new Set();
  while (set.size < 6) { crypto.getRandomValues(buf); set.add(10 + (buf[0] % 90)); }
  const nums = [...set];
  crypto.getRandomValues(buf);
  return { nums, answer: nums[buf[0] % nums.length] };
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

// ---------- запрос подтверждения ----------
// Результат: { status: "ok", code, left } | { status: "locked", until } | { status: "rate" } | { status: "unavailable" }.
export async function startChallenge(env, request, session) {
  if (!ownerAlertsOn(env)) return { status: "unavailable" };
  const until = await adminLockedUntil(env);
  if (until) return { status: "locked", until };
  if (!(await allow(env, `tgl:sess:${session.tokenHash}`, 3, 900)) || !(await allow(env, `tgl:user:${session.user.id}`, 6, 3600))) {
    return { status: "rate" };
  }

  const { nums, answer } = pickNumbers();
  const id = hex(crypto.getRandomValues(new Uint8Array(8)));
  const t = now();
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM tg_challenges WHERE expires_at <= ?1").bind(t - 3600),
      env.DB.prepare("UPDATE tg_challenges SET status = 'expired' WHERE session_hash = ?1 AND status = 'pending'").bind(session.tokenHash),
      env.DB.prepare("INSERT INTO tg_challenges (id, session_hash, user_id, answer, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
        .bind(id, session.tokenHash, session.user.id, answer, t, t + TTL),
    ]);
  } catch {
    return { status: "unavailable" }; // например, не применена миграция 0008
  }

  const btn = async (n, text) => ({ text, callback_data: `l:${id}:${n}:${await sign(env, "lg", id, n)}` });
  const rows = [];
  for (let i = 0; i < 6; i += 3) rows.push(await Promise.all(nums.slice(i, i + 3).map((n) => btn(n, String(n)))));
  rows.push([await btn(0, "🚫 Это не я")]);

  const text = [
    "🔐 <b>Вход в админку CyberZen</b>",
    "",
    `🕐 ${fmtTime(t)} (Ташкент)`,
    `🌍 ${e(countryOf(request))} · ${e(maskIp(request.headers.get("CF-Connecting-IP") || "local"))}`,
    `💻 ${e(browserOf(request.headers.get("User-Agent")))}`,
    "",
    "Нажми число, которое видишь на экране сайта:",
  ].join("\n");

  const sent = await tgApi(env, "sendMessage", {
    chat_id: String(env.OWNER_CHAT_ID).trim(), text, parse_mode: "HTML", disable_web_page_preview: true,
    reply_markup: { inline_keyboard: rows },
  });
  if (!sent || sent.ok !== true) {
    await env.DB.prepare("UPDATE tg_challenges SET status = 'expired' WHERE id = ?1").bind(id).run();
    return { status: "unavailable" };
  }
  const mid = sent.result && Number.isSafeInteger(sent.result.message_id) ? sent.result.message_id : null;
  if (mid) await env.DB.prepare("UPDATE tg_challenges SET msg_id = ?2 WHERE id = ?1").bind(id, mid).run();
  await audit(env, request, "mfa.tg.start", session.user.email);
  return { status: "ok", code: answer, left: TTL, id };
}

// Состояние последнего запроса этой сессии: { status: none|pending|approved|denied|expired, code?, left? }.
export async function challengeStatus(env, session) {
  let r;
  try {
    r = await env.DB.prepare(
      "SELECT id, answer, status, expires_at, msg_id FROM tg_challenges WHERE session_hash = ?1 ORDER BY created_at DESC, rowid DESC LIMIT 1"
    ).bind(session.tokenHash).first();
  } catch {
    return { status: "none" };
  }
  if (!r) return { status: "none" };
  if (r.status === "pending" && r.expires_at <= now()) {
    const u = await env.DB.prepare("UPDATE tg_challenges SET status = 'expired' WHERE id = ?1 AND status = 'pending'").bind(r.id).run();
    if (u.meta && u.meta.changes === 1 && r.msg_id) {
      await tgApi(env, "editMessageText", {
        chat_id: String(env.OWNER_CHAT_ID).trim(), message_id: r.msg_id, parse_mode: "HTML",
        text: "⌛ <b>Время вышло</b>\nЗапрос на вход не подтверждён.", reply_markup: { inline_keyboard: [] },
      }, 1500);
    }
    return { status: "expired" };
  }
  if (r.status === "pending") return { status: "pending", code: r.answer, left: Math.max(0, r.expires_at - now()) };
  return { status: r.status };
}

// ---------- нажатия кнопок в боте ----------
// Возвращает true, если кнопка наша (callback_data начинается с «l:»).
export async function onLoginButton(ctx, cq) {
  const data = String(cq.data || "");
  if (!data.startsWith("l:")) return false;
  const { env, request, owner } = ctx;
  await tgApi(env, "answerCallbackQuery", { callback_query_id: cq.id });
  const edit = (text) => tgApi(env, "editMessageText", {
    chat_id: owner, message_id: cq.message.message_id, text, parse_mode: "HTML",
    disable_web_page_preview: true, reply_markup: { inline_keyboard: [] },
  });

  const m = /^l:([0-9a-f]{16}):(\d{1,2}):([0-9a-f]{16})$/.exec(data);
  if (!m) { await edit("Кнопка недействительна."); return true; }
  const [, id, nStr, sig] = m;
  const n = Number(nStr);
  if (!safeEqual(enc.encode(sig), enc.encode(await sign(env, "lg", id, n)))) { await edit("Кнопка недействительна."); return true; }

  const row = await env.DB.prepare(
    `SELECT c.session_hash, c.user_id, c.answer, c.status, c.expires_at, u.email, u.email_verified
       FROM tg_challenges c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?1`
  ).bind(id).first();
  if (!row) { await edit("Такого запроса уже нет."); return true; }
  if (row.status !== "pending") { await edit("Уже обработано."); return true; }
  if (row.expires_at <= now()) {
    await env.DB.prepare("UPDATE tg_challenges SET status = 'expired' WHERE id = ?1 AND status = 'pending'").bind(id).run();
    await edit("⌛ <b>Время вышло</b> (2 минуты).\nНачни вход на сайте заново.");
    return true;
  }
  if (await adminLockedUntil(env)) { await edit("🔒 Вход админа сейчас закрыт. Открыть: /unlock"); return true; }
  if (!row.email || !isAdmin(env, row)) { await edit("Кнопка недействительна."); return true; }

  // Не то число или «Это не я»: тревога и блокировка.
  if (n === 0 || n !== row.answer) {
    const r = await env.DB.prepare("UPDATE tg_challenges SET status = 'denied' WHERE id = ?1 AND status = 'pending'").bind(id).run();
    if (!r.meta || r.meta.changes !== 1) { await edit("Уже обработано."); return true; }
    const until = await lockAdmin(env);
    await audit(env, request, "mfa.tg.deny", row.email, n === 0 ? "pressed: not me" : "wrong number");
    await edit(`🚫 <b>Вход отклонён</b>\n${n === 0 ? "Ты нажал «Это не я»." : "Выбрано не то число."}`);
    await ctx.say(`⚠️ <b>Вход админа закрыт до ${fmtTime(until)}</b> (Ташкент)\nСессии админа сброшены. Если это была твоя ошибка: /unlock`);
    return true;
  }

  // Верное число: запрос и сессия меняются одной транзакцией.
  // Если этот запрос создан кнопкой «Включить Telegram» (settings.mfa_tg_intent = id запроса), то верное число
  // заодно включает способ. Всё в одной транзакции: или запрос подтверждён, сессия открыта и способ включён, или ничего.
  const approved = "EXISTS (SELECT 1 FROM tg_challenges WHERE id = ?3 AND status = 'approved')";
  const t = now();
  const res = await env.DB.batch([
    env.DB.prepare("UPDATE tg_challenges SET status = 'approved' WHERE id = ?1 AND status = 'pending' AND expires_at > ?2 AND answer = ?3").bind(id, t, n),
    env.DB.prepare(`UPDATE sessions SET mfa_ok = 1 WHERE token_hash = ?1 AND expires_at > ?2 AND ${approved}`).bind(row.session_hash, t, id),
    env.DB.prepare(
      `INSERT INTO settings (key, value, updated_at)
       SELECT 'mfa_tg', '1', ?2 WHERE ${approved.replace("?3", "?1")}
         AND EXISTS (SELECT 1 FROM settings WHERE key = 'mfa_tg_intent' AND value = ?1)
         AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?3 AND expires_at > ?2)
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at`
    ).bind(id, t, row.session_hash),
    env.DB.prepare("DELETE FROM settings WHERE key = 'mfa_tg_intent' AND value = ?1").bind(id),
  ]);
  if (!res[0].meta || res[0].meta.changes !== 1) { await edit("Уже обработано."); return true; }
  if (!res[1].meta || res[1].meta.changes !== 1) { await edit("Сессия входа уже закрыта. Начни вход на сайте заново."); return true; }
  const enabled = res[2].meta && res[2].meta.changes === 1;
  await audit(env, request, enabled ? "mfa.tg.enabled" : "mfa.tg.ok", row.email);
  await edit(enabled ? "✅ <b>Telegram включён как второй шаг входа</b>\nМожно возвращаться на сайт." : "✅ <b>Вход подтверждён</b>\nМожно возвращаться на сайт.");
  return true;
}
