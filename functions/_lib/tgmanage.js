// Команды управления из Telegram (этап M4): /hide /show /delete /block /unblock /logout.
//
// Защита:
//  - /hide и /show обратимы и выполняются сразу;
//  - необратимое или влияющее на людей (/delete, /block, /unblock, /logout) делается в два шага: команда показывает,
//    что именно произойдёт, и кнопку «Подтвердить». Кнопка подписана HMAC, действует 2 минуты и привязана к
//    конкретному действию и цели: подделать, изменить цель или применить позже нельзя;
//  - администратора блокировать и разлогинивать нельзя (проверка и при команде, и в момент подтверждения);
//  - на подтверждённые действия лимит 10 в час; каждое действие пишется в журнал как tg.<действие>.
// Сами действия (запись в базу и журнал) лежат в tgactions.js: их же использует мини-приложение.
import { allow, cleanEmail, now, safeEqual } from "./core.js";
import { CONFIRM_TTL, checkUser, findUser, removePost, removeUser, runUserAction, sign, togglePost } from "./tgactions.js";
import { maskEmail, tashkentToday, tgApi, tgEscape } from "./telegram.js";

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const enc = new TextEncoder();
const e = tgEscape;

export const MANAGE = new Set(["/hide", "/show", "/delete", "/block", "/unblock", "/logout"]);
const USER_ACT = { "/block": "blk", "/unblock": "unb", "/logout": "out" };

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
    if (cmd === "/delete") {
      const p = await env.DB.prepare("SELECT id, title FROM posts WHERE slug = ?1").bind(target).first();
      if (!p) return say("Статья с таким адресом не найдена. Список: /posts.");
      return askConfirm(ctx, "del", p.id, `<b>Удалить статью?</b>\n${e(p.title)}\n<code>${e(target)}</code>\nЭто нельзя отменить.`);
    }
    const publish = cmd === "/show";
    const r = await togglePost(env, request, "tg", target, publish);
    if (r.status === "missing") return say("Статья с таким адресом не найдена. Список: /posts.");
    if (r.status === "same") return say(publish ? "Статья уже видна на сайте (если дата наступила)." : "Статья уже скрыта.");
    if (r.status === "placeholder") return say("Текст этой статьи ещё не написан (стоит заглушка), поэтому показывать её нельзя. Допиши текст на сайте в админке.");
    const title = e(r.post.title);
    if (!publish) return say(`<b>Скрыта</b>\n${title}\nВернуть: <code>/show ${e(target)}</code>`);
    const later = r.post.post_date > tashkentToday() ? `\nПоявится на сайте ${e(r.post.post_date)}.` : "";
    return say(`<b>Показана</b>\n${title}${later}`);
  }

  // Пользователи.
  const email = cleanEmail(target);
  if (!email) return say(`Укажи почту: <code>${cmd} имя@почта.com</code>`);
  const act = USER_ACT[cmd];
  const u = await findUser(env, "email", email);
  const chk = checkUser(env, act, u);
  if (chk === "missing") return say("Такого пользователя нет.");
  if (chk === "no_column") return say("Блокировка ещё не включена: примени миграцию 0006 (инструкция в docs/telegram-bot.md).");
  if (chk === "admin") return say("Администратора через бота блокировать и разлогинивать нельзя.");
  if (chk === "already") return say(act === "blk" ? "Этот пользователь уже заблокирован." : "Этот пользователь не заблокирован.");
  const who = e(maskEmail(u.email));
  if (act === "blk") return askConfirm(ctx, "blk", u.id, `<b>Заблокировать ${who}?</b>\nВход закроется, открытые сессии будут сброшены.`);
  if (act === "unb") return askConfirm(ctx, "unb", u.id, `<b>Разблокировать ${who}?</b>\nОн снова сможет входить.`);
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

  const m = /^c:(delu|del|blk|unb|out):(\d{1,10}):([0-9a-z]{1,8}):([0-9a-f]{16})$/.exec(data);
  if (!m) { await edit("Кнопка недействительна."); return true; }
  const [, act, idStr, expStr, sig] = m;
  const exp = parseInt(expStr, 36);
  const good = safeEqual(enc.encode(sig), enc.encode(await sign(env, act, idStr, exp)));
  if (!good) { await edit("Кнопка недействительна."); return true; }
  if (!(exp > now())) { await edit("Время подтверждения вышло (2 минуты). Отправь команду заново."); return true; }
  if (!(await allow(env, "tg:danger", 10, 3600))) { await edit("Слишком много действий за час. Подожди."); return true; }

  const id = Number(idStr);
  if (act === "del") {
    const r = await removePost(env, request, "tg", id);
    await edit(r.status === "gone" ? "Уже выполнено: такой статьи нет." : `<b>Удалено</b>\n${e(r.post.title)}`);
    return true;
  }

  // Удаление пользователя: кнопку присылает мини-приложение после своего подтверждения (третий шаг), см. tgapp.js.
  if (act === "delu") {
    const d = await removeUser(env, request, "tg", id);
    if (d.status === "gone") { await edit("Уже выполнено: такого пользователя нет."); return true; }
    if (d.status === "admin") { await edit("Администратора удалять нельзя."); return true; }
    await edit(`<b>Пользователь удалён</b>\n${e(maskEmail(d.user.email))}\nАккаунт, сессии и коды восстановления удалены насовсем.`);
    return true;
  }

  const r = await runUserAction(env, request, "tg", act, id);
  if (r.status === "gone") { await edit("Уже выполнено: такого пользователя нет."); return true; }
  if (r.status === "admin") { await edit("Администратора через бота трогать нельзя."); return true; } // повторная проверка в момент действия
  const who = e(maskEmail(r.user.email));
  if (act === "blk") await edit(`<b>Заблокирован</b>\n${who}\nСессии сброшены. Вернуть: /unblock с той же почтой.`);
  else if (act === "unb") await edit(`<b>Разблокирован</b>\n${who}`);
  else await edit(`<b>Сессии завершены</b>\n${who}\nУдалено сессий: ${r.count}`);
  return true;
}
