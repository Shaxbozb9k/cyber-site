// POST /api/telegram — webhook Telegram-бота владельца сайта (этап M2: пересылка поста -> черновик -> кнопки).
//
// Защита:
//  1) без секретного заголовка Telegram (X-Telegram-Bot-Api-Secret-Token) запрос получает 401;
//  2) слушаем только владельца: личный чат, где и chat.id, и from.id равны OWNER_CHAT_ID. Остальным — тишина;
//  3) все ответы Telegram — 200, чтобы он не повторял запросы; настоящую работу делает только владелец;
//  4) TELEGRAM_DISABLED=1 мгновенно выключает бота, не трогая остальной сайт;
//  5) каждое действие пишется в журнал безопасности как tg.<действие>.
// Секреты (TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, OWNER_CHAT_ID) задаются в панели Cloudflare.
import { allow, audit, fail, json, now, readJson, safeEqual } from "../_lib/core.js";
import { buildDraft, forwardSource, tashkentToday, tgApi, tgEscape } from "../_lib/telegram.js";
import { COMMANDS, runCommand } from "../_lib/tgcommands.js";
import { MANAGE, onManageButton, runManage } from "../_lib/tgmanage.js";
import { onLoginButton, unlockAdmin } from "../_lib/tglogin.js";
import { grant, onCardButton, pending, subs } from "../_lib/card.js";

const enc = new TextEncoder();
const ok = () => json({ ok: true });

const HELP = [
  "<b>Бот CyberZen</b>",
  "Перешли мне пост из любого канала: я сделаю черновик статьи (короткая выжимка и ссылка на источник).",
  "На сайте он появится только после кнопки «Опубликовать».",
  "",
  "<b>Команды (только чтение)</b>",
  "/stats: сводка по сайту за сутки",
  "/posts: последние статьи и их статус",
  "/messages: непрочитанные сообщения из формы связи",
  "/user &lt;почта&gt;: карточка пользователя",
  "",
  "/app: открыть панель (мониторинг, статьи, люди) кнопкой",
  "",
  "<b>Управление</b>",
  "/hide &lt;адрес&gt; и /show &lt;адрес&gt;: скрыть или показать статью (сразу)",
  "/delete &lt;адрес&gt;: удалить статью (с подтверждением)",
  "/block &lt;почта&gt; и /unblock &lt;почта&gt;: заблокировать или разблокировать (с подтверждением)",
  "/logout &lt;почта&gt;: завершить все сессии пользователя (с подтверждением)",
  "/pending: заявки по картам, ждущие решения",
  "/subs: у кого сейчас активна подписка",
  "/grant &lt;никнейм&gt; 1|3|6|12: выдать подписку на столько месяцев",
  "Админа блокировать нельзя. Кнопка подтверждения живёт 2 минуты.",
  "/unlock: открыть вход админа на сайт после «Это не я» (блокировка и так снимается сама через 15 минут)",
  "",
  "Я сам напишу, если случится что-то подозрительное или придёт сообщение с сайта.",
].join("\n");

export async function onRequestPost({ request, env }) {
  // Не настроен: делаем вид, что адреса нет.
  if (!env.TELEGRAM_WEBHOOK_SECRET || !env.TELEGRAM_BOT_TOKEN || !env.OWNER_CHAT_ID) return fail("not_found", 404);
  if (env.TELEGRAM_DISABLED === "1") return ok();

  const got = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!safeEqual(enc.encode(got), enc.encode(String(env.TELEGRAM_WEBHOOK_SECRET)))) return fail("unauthorized", 401);

  const update = await readJson(request, 200000);
  if (!update) return ok();

  const owner = String(env.OWNER_CHAT_ID).trim();
  const origin = String(env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/$/, "");
  const ctx = {
    request, env, owner, origin,
    say: (text, extra = {}) =>
      tgApi(env, "sendMessage", { chat_id: owner, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra }),
  };

  // Нажатие кнопки.
  const cq = update.callback_query;
  if (cq) {
    const fromOwner = String(cq.from && cq.from.id) === owner && cq.message && cq.message.chat && String(cq.message.chat.id) === owner;
    if (!fromOwner || !(await allow(env, "tg:cmd", 60, 60))) return ok();
    try {
      if (!(await onCardButton(ctx, cq)) && !(await onLoginButton(ctx, cq)) && !(await onManageButton(ctx, cq))) await onDecision(ctx, cq);
    } catch {
      // Сбой базы (например, не применена миграция) не должен давать Telegram код 500: он начнёт повторять запрос.
      await ctx.say("Не получилось выполнить действие. Проверь, применены ли миграции, и попробуй ещё раз.");
    }
    return ok();
  }

  // Сообщение: только личный чат владельца.
  const m = update.message;
  if (!m || !m.chat || m.chat.type !== "private" || String(m.chat.id) !== owner || String(m.from && m.from.id) !== owner) return ok();
  if (!(await allow(env, "tg:cmd", 60, 60))) return ok();

  const src = forwardSource(m);
  if (src) {
    await onForward(ctx, m, src);
    return ok();
  }
  const text = typeof m.text === "string" ? m.text.trim() : "";
  if (text.startsWith("/")) {
    const [first, ...rest] = text.split(/\s+/);
    const cmd = first.split("@")[0].toLowerCase();
    try {
      if (cmd === "/start" || cmd === "/help") await ctx.say(HELP);
      else if (cmd === "/app") {
        // Кнопка web_app открывает страницу /app внутри Telegram. Работает только в личном чате (у нас так и есть).
        await ctx.say("Панель владельца: сводка, графики, статьи, люди и события.", {
          reply_markup: { inline_keyboard: [[{ text: "Открыть панель", web_app: { url: `${ctx.origin}/app` } }]] },
        });
      }
      else if (cmd === "/unlock") {
        // Снять блокировку входа админа, которую включила кнопка «Это не я» или неверное число.
        const was = await unlockAdmin(env);
        if (was) await audit(env, request, "tg.unlock", "telegram");
        await ctx.say(was ? "🔓 Вход админа открыт." : "Вход админа и так не закрыт.");
      }
      else if (cmd === "/grant") await ctx.say(await grant(env, rest, m.message_id));
      else if (cmd === "/pending") await pending(env, ctx.say);
      else if (cmd === "/subs") await ctx.say(await subs(env));
      else if (COMMANDS.has(cmd)) await runCommand(ctx, cmd, rest.join(" "));
      else if (MANAGE.has(cmd)) await runManage(ctx, cmd, rest.join(" "));
      else await ctx.say("Неизвестная команда. Отправь /help.");
    } catch {
      // Сбой базы не должен давать Telegram код 500: он начнёт повторять запрос.
      await ctx.say("Не получилось выполнить команду. Попробуй ещё раз позже.");
    }
    return ok();
  }
  await ctx.say("Перешли мне пост из канала, и я сделаю черновик. Подсказка: /help.");
  return ok();
}

// Пересланный пост канала -> черновик (published = 0) и кнопки.
async function onForward({ request, env, say }, m, src) {
  const draft = buildDraft(src, m.text ?? m.caption);
  if (!draft) return say("В этом посте нет текста, черновик не создан.");

  const t = now();
  const res = await env.DB.prepare(
    `INSERT OR IGNORE INTO posts (slug, title, tag, summary, body, post_date, published, created_at, updated_at)
     VALUES (?1, ?2, 'article', ?3, ?4, ?5, 0, ?6, ?6)`
  ).bind(draft.slug, draft.title, draft.summary, draft.body, tashkentToday(), t).run();

  let id = res.meta && res.meta.changes ? res.meta.last_row_id : null;
  let note = "<b>Черновик создан</b>";
  if (!id) {
    // Уже пересылали раньше: не плодим дубликаты.
    const row = await env.DB.prepare("SELECT id, published FROM posts WHERE slug = ?1").bind(draft.slug).first();
    if (!row) return say("Не удалось сохранить черновик. Попробуй ещё раз.");
    if (row.published) return say("Этот пост уже опубликован на сайте.");
    id = row.id;
    note = "<b>Черновик уже был создан раньше</b>";
  } else {
    await audit(env, request, "tg.draft", "telegram", draft.slug);
  }

  const preview = Array.from(draft.excerpt).slice(0, 200).join("");
  return say(`${note}\n${tgEscape(draft.title)}\n\n${tgEscape(preview)}\n\nИсточник: ${tgEscape(src.title)}`, {
    reply_markup: {
      inline_keyboard: [[
        { text: "Опубликовать", callback_data: `pub:${id}` },
        { text: "Отклонить", callback_data: `rej:${id}` },
      ]],
    },
  });
}

// Кнопки «Опубликовать» / «Отклонить». Трогают только черновики, созданные ботом (slug tg-*, published = 0):
// старая или повторная кнопка не может ни удалить опубликованное, ни тронуть чужие статьи.
async function onDecision({ request, env, owner, origin }, cq) {
  await tgApi(env, "answerCallbackQuery", { callback_query_id: cq.id });
  const mt = /^(pub|rej):(\d{1,10})$/.exec(String(cq.data || ""));
  if (!mt) return;
  const id = Number(mt[2]);
  const edit = (text) =>
    tgApi(env, "editMessageText", {
      chat_id: owner, message_id: cq.message.message_id, text, parse_mode: "HTML",
      disable_web_page_preview: true, reply_markup: { inline_keyboard: [] },
    });

  const row = await env.DB.prepare("SELECT slug, title FROM posts WHERE id = ?1 AND slug LIKE 'tg-%' AND published = 0").bind(id).first();
  if (!row) return edit("Уже обработано: черновика нет или он опубликован.");

  if (mt[1] === "pub") {
    const t = now();
    const r = await env.DB.prepare(
      // created_at = updated_at: черновик не менялся после создания. Скрытая через /hide или правленная в админке статья
      // старой кнопкой под черновиком уже не публикуется.
      "UPDATE posts SET published = 1, post_date = ?2, updated_at = ?3 WHERE id = ?1 AND slug LIKE 'tg-%' AND published = 0 AND created_at = updated_at"
    ).bind(id, tashkentToday(), t).run();
    if (!r.meta || !r.meta.changes) return edit("Уже обработано.");
    await audit(env, request, "tg.publish", "telegram", row.slug);
    return edit(`<b>Опубликовано</b>\n${tgEscape(row.title)}\n${tgEscape(`${origin}/blog/${row.slug}`)}`);
  }

  await env.DB.prepare("DELETE FROM posts WHERE id = ?1 AND slug LIKE 'tg-%' AND published = 0").bind(id).run();
  await audit(env, request, "tg.reject", "telegram", row.slug);
  return edit(`<b>Отклонено</b>\n${tgEscape(row.title)}`);
}
