// Команды управления из Telegram (этап M4): /hide /show /delete /block /unblock /logout.
//
// Защита:
//  - /hide и /show обратимы и выполняются сразу;
//  - необратимое или влияющее на людей (/delete, /block, /unblock, /logout) делается в два шага: команда показывает,
//    что именно произойдёт, и кнопку «Подтвердить». Кнопка подписана HMAC, действует 2 минуты и привязана к
//    конкретному действию и цели: подделать, изменить цель или применить позже нельзя;
//  - администратора блокировать и разлогинивать нельзя (проверка и при команде, и в момент подтверждения);
//  - на подтверждённые действия лимит 10 в час; каждое действие пишется в журнал как tg.<действие>.
import { allow, audit, cleanEmail, isAdmin, now, safeEqual, withBlockedColumn } from "./core.js";
import { maskEmail, tashkentToday, tgApi, tgEscape } from "./telegram.js";

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const CONFIRM_TTL = 120; // секунд
const enc = new TextEncoder();
const e = tgEscape;

export const MANAGE = new Set(["/hide", "/show", "/delete", "/block", "/unblock", "/logout"]);

// ---------- подпись кнопок ----------
async function sign(env, act, id, exp) {
  // Отдельный ключ для подтверждений: тот же секрет, но с меткой, чтобы он не совпадал с заголовком вебхука.
  const key = await crypto.subtle.importKey("raw", enc.encode(`confirm:${env.TELEGRAM_WEBHOOK_SECRET}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${act}:${id}:${exp}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

async function askConfirm({ env, say }, act, id, text) {
  const exp = now() + CONFIRM_TTL;
  const data = `c:${act}:${id}:${exp.toString(36)}:${await sign(env, act, id, exp)}`; // до 64 байт (лимит Telegram)
  return say(`${text}\n\nКнопка действует 2 минуты.`, {
    reply_markup: { inline_keyboard: [[{ text: "Подтвердить", callback_data: data }, { text: "Отмена", callback_data: "x" }]] },
  });
}

// ---------- команды ----------
export async function runManage(ctx, cmd, arg) {
  const { env, request, say } = ctx;
  const target = String(arg || "").trim();

  // Статьи.
  if (cmd === "/hide" || cmd === "/show" || cmd === "/delete") {
    if (!SLUG.test(target)) return say(`Укажи адрес статьи: <code>${cmd} slug</code> (список: /posts).`);
    const p = await env.DB.prepare("SELECT id, title, published, post_date FROM posts WHERE slug = ?1").bind(target).first();
    if (!p) return say("Статья с таким адресом не найдена. Список: /posts.");
    const title = e(p.title);
    if (cmd === "/delete") return askConfirm(ctx, "del", p.id, `<b>Удалить статью?</b>\n${title}\n<code>${e(target)}</code>\nЭто нельзя отменить.`);
    if (cmd === "/hide") {
      if (!p.published) return say("Статья уже скрыта.");
      // updated_at строго больше created_at: так старая кнопка «Опубликовать» под черновиком уже не сработает.
      await env.DB.prepare("UPDATE posts SET published = 0, updated_at = MAX(?2, created_at + 1) WHERE id = ?1").bind(p.id, now()).run();
      await audit(env, request, "tg.hide", "telegram", target);
      return say(`<b>Скрыта</b>\n${title}\nВернуть: <code>/show ${e(target)}</code>`);
    }
    if (p.published) return say("Статья уже видна на сайте (если дата наступила).");
    await env.DB.prepare("UPDATE posts SET published = 1, updated_at = MAX(?2, created_at + 1) WHERE id = ?1").bind(p.id, now()).run();
    await audit(env, request, "tg.show", "telegram", target);
    const later = p.post_date > tashkentToday() ? `\nПоявится на сайте ${e(p.post_date)}.` : "";
    return say(`<b>Показана</b>\n${title}${later}`);
  }

  // Пользователи.
  const email = cleanEmail(target);
  if (!email) return say(`Укажи почту: <code>${cmd} имя@почта.com</code>`);
  let u;
  try {
    u = await withBlockedColumn((has) => env.DB.prepare(
      `SELECT id, email, email_verified${has ? ", blocked_at" : ""} FROM users WHERE email = ?1`
    ).bind(email).first());
    if (u && cmd !== "/logout" && u.blocked_at === undefined) throw new Error("blocked_at");
  } catch (err) {
    if (/blocked_at/.test(String(err && err.message))) return say("Блокировка ещё не включена: примени миграцию 0006 (инструкция в docs/telegram-bot.md).");
    throw err;
  }
  if (!u) return say("Такого пользователя нет.");
  if (isAdmin(env, u)) return say("Администратора через бота блокировать и разлогинивать нельзя.");
  const who = e(maskEmail(u.email));
  if (cmd === "/block") {
    if (u.blocked_at) return say("Этот пользователь уже заблокирован.");
    return askConfirm(ctx, "blk", u.id, `<b>Заблокировать ${who}?</b>\nВход закроется, открытые сессии будут сброшены.`);
  }
  if (cmd === "/unblock") {
    if (!u.blocked_at) return say("Этот пользователь не заблокирован.");
    return askConfirm(ctx, "unb", u.id, `<b>Разблокировать ${who}?</b>\nОн снова сможет входить.`);
  }
  return askConfirm(ctx, "out", u.id, `<b>Завершить все сессии ${who}?</b>\nЕго выкинет со всех устройств, пароль не меняется.`);
}

// ---------- нажатия кнопок ----------
// Возвращает true, если кнопка наша («Подтвердить» или «Отмена»).
export async function onManageButton(ctx, cq) {
  const data = String(cq.data || "");
  if (data !== "x" && !data.startsWith("c:")) return false;
  const { env, request, owner } = ctx;
  await tgApi(env, "answerCallbackQuery", { callback_query_id: cq.id });
  const edit = (text) => tgApi(env, "editMessageText", {
    chat_id: owner, message_id: cq.message.message_id, text, parse_mode: "HTML",
    disable_web_page_preview: true, reply_markup: { inline_keyboard: [] },
  });
  if (data === "x") { await edit("Отменено."); return true; }

  const m = /^c:(del|blk|unb|out):(\d{1,10}):([0-9a-z]{1,8}):([0-9a-f]{16})$/.exec(data);
  if (!m) { await edit("Кнопка недействительна."); return true; }
  const [, act, idStr, expStr, sig] = m;
  const exp = parseInt(expStr, 36);
  const good = safeEqual(enc.encode(sig), enc.encode(await sign(env, act, idStr, exp)));
  if (!good) { await edit("Кнопка недействительна."); return true; }
  if (!(exp > now())) { await edit("Время подтверждения вышло (2 минуты). Отправь команду заново."); return true; }
  if (!(await allow(env, "tg:danger", 10, 3600))) { await edit("Слишком много действий за час. Подожди."); return true; }

  const id = Number(idStr);
  if (act === "del") {
    const p = await env.DB.prepare("SELECT slug, title FROM posts WHERE id = ?1").bind(id).first();
    if (!p) { await edit("Уже выполнено: такой статьи нет."); return true; }
    await env.DB.prepare("DELETE FROM posts WHERE id = ?1").bind(id).run();
    await audit(env, request, "tg.delete", "telegram", p.slug);
    await edit(`<b>Удалено</b>\n${e(p.title)}`);
    return true;
  }

  const u = await withBlockedColumn((has) => env.DB.prepare(
    `SELECT id, email, email_verified${has ? ", blocked_at" : ""} FROM users WHERE id = ?1`).bind(id).first());
  if (!u) { await edit("Уже выполнено: такого пользователя нет."); return true; }
  if (isAdmin(env, u)) { await edit("Администратора через бота трогать нельзя."); return true; } // повторная проверка в момент действия
  const who = e(maskEmail(u.email));
  if (act === "blk") {
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET blocked_at = ?2 WHERE id = ?1 AND blocked_at IS NULL").bind(id, now()),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(id),
    ]);
    await audit(env, request, "tg.block", "telegram", u.email);
    await edit(`<b>Заблокирован</b>\n${who}\nСессии сброшены. Вернуть: /unblock с той же почтой.`);
  } else if (act === "unb") {
    await env.DB.prepare("UPDATE users SET blocked_at = NULL WHERE id = ?1").bind(id).run();
    await audit(env, request, "tg.unblock", "telegram", u.email);
    await edit(`<b>Разблокирован</b>\n${who}`);
  } else {
    const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(id).run();
    await audit(env, request, "tg.logout", "telegram", u.email);
    await edit(`<b>Сессии завершены</b>\n${who}\nУдалено сессий: ${r.meta ? r.meta.changes : 0}`);
  }
  return true;
}
