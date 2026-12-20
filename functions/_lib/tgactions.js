// Общие действия владельца: скрыть/показать/удалить статью, заблокировать/разблокировать/разлогинить пользователя.
// Их вызывают и бот (tgmanage.js), и мини-приложение (tgapp.js): правила в одном месте, а не в двух копиях.
// Параметр via задаёт префикс события в журнале: "tg" даёт tg.hide, "tg.app" даёт tg.app.hide.
import { audit, isAdmin, now, withBlockedColumn } from "./core.js";
import { PLACEHOLDER_BODY, isPlaceholder } from "./content.js";

const enc = new TextEncoder();
export const CONFIRM_TTL = 120; // секунд

// Подпись подтверждения: HMAC от (действие, цель, срок). Отдельный ключ с меткой "confirm:",
// чтобы он не совпадал с секретом заголовка вебхука.
export async function sign(env, act, id, exp) {
  const key = await crypto.subtle.importKey("raw", enc.encode(`confirm:${env.TELEGRAM_WEBHOOK_SECRET}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${act}:${id}:${exp}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

// ---------- статьи ----------
// Скрыть или показать. Результат: missing | same | ok (+ post).
export async function togglePost(env, request, via, slug, publish) {
  const p = await env.DB.prepare("SELECT id, title, published, post_date, body FROM posts WHERE slug = ?1").bind(slug).first();
  if (!p) return { status: "missing" };
  if (publish ? p.published : !p.published) return { status: "same", post: p };
  if (publish && isPlaceholder(p.body)) return { status: "placeholder", post: p }; // текст ещё не написан
  // updated_at строго больше и created_at, и прежнего updated_at: старая кнопка «Опубликовать» не сработает,
  // а форма, открытая до этого переключения, увидит расхождение и не затрёт его.
  await env.DB.prepare("UPDATE posts SET published = ?3, updated_at = MAX(?2, updated_at + 1) WHERE id = ?1").bind(p.id, now(), publish ? 1 : 0).run();
  await audit(env, request, `${via}.${publish ? "show" : "hide"}`, "telegram", slug);
  return { status: "ok", post: p };
}

// Метаданные статьи из мини-приложения (текст не трогаем). Создание: всегда черновик с заглушкой вместо текста.
// Результат: ok | missing | changed | slug_taken | placeholder.
export async function savePostMeta(env, request, via, id, vals, seen) {
  const t = now();
  if (id === null) {
    try {
      const res = await env.DB.prepare("INSERT INTO posts (slug, title, tag, summary, body, post_date, published, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?7)")
        .bind(vals.slug, vals.title, vals.tag, vals.summary, PLACEHOLDER_BODY, vals.post_date, t).run();
      await audit(env, request, `${via}.postnew`, "telegram", vals.slug);
      return { status: "ok", id: res.meta.last_row_id, updated_at: t };
    } catch (e) {
      if (/UNIQUE|constraint/i.test(String(e && e.message))) return { status: "slug_taken" };
      throw e;
    }
  }
  if (!own(seen)) return { status: "changed" };
  const cur = await env.DB.prepare("SELECT slug, body FROM posts WHERE id = ?1").bind(id).first();
  if (!cur) return { status: "missing" };
  if (vals.published && isPlaceholder(cur.body)) return { status: "placeholder" };
  const upd = Math.max(t, seen + 1);
  const res = await env.DB.prepare("UPDATE posts SET title = ?1, tag = ?2, summary = ?3, post_date = ?4, published = ?5, updated_at = ?6 WHERE id = ?7 AND updated_at = ?8")
    .bind(vals.title, vals.tag, vals.summary, vals.post_date, vals.published, upd, id, seen).run();
  if (res.meta.changes !== 1) return { status: (await env.DB.prepare("SELECT 1 AS x FROM posts WHERE id = ?1").bind(id).first()) ? "changed" : "missing" };
  await audit(env, request, `${via}.postedit`, "telegram", cur.slug);
  return { status: "ok", id, updated_at: upd };
}

// Портфолио (одна запись в settings). Защита от затирания по updated_at, как у советов; seen = null значит «записи ещё не было».
// Результат: ok | changed.
export async function savePortfolio(env, request, via, value, seen) {
  const t = now();
  const text = JSON.stringify(value);
  if (seen === null) {
    const res = await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('portfolio', ?1, ?2) ON CONFLICT(key) DO NOTHING").bind(text, t).run();
    if (res.meta.changes !== 1) return { status: "changed" };
    await audit(env, request, `${via}.portfolio`, "telegram", `проектов: ${value.projects.length}, навыков: ${value.skills.length}`);
    return { status: "ok", updated_at: t };
  }
  const upd = Math.max(t, seen + 1);
  const res = await env.DB.prepare("UPDATE settings SET value = ?1, updated_at = ?2 WHERE key = 'portfolio' AND updated_at = ?3").bind(text, upd, seen).run();
  if (res.meta.changes !== 1) return { status: "changed" };
  await audit(env, request, `${via}.portfolio`, "telegram", `проектов: ${value.projects.length}, навыков: ${value.skills.length}`);
  return { status: "ok", updated_at: upd };
}

// Удалить статью насовсем. Результат: gone | ok (+ post).
export async function removePost(env, request, via, id) {
  const p = await env.DB.prepare("SELECT slug, title FROM posts WHERE id = ?1").bind(id).first();
  if (!p) return { status: "gone" };
  await env.DB.prepare("DELETE FROM posts WHERE id = ?1").bind(id).run();
  await audit(env, request, `${via}.delete`, "telegram", p.slug);
  return { status: "ok", post: p };
}

// ---------- советы и страницы (мини-приложение) ----------
// Правка защищена от «затирания»: клиент присылает updated_at, который видел, и при расхождении правка не применяется (changed).
// Если updated_at не передан, запись не трогаем (stale). Результат: ok | missing | changed.
const own = (v) => Number.isInteger(v) && v > 0;

export async function saveTip(env, request, via, id, vals, seen) {
  const t = now();
  if (id === null) {
    const res = await env.DB.prepare("INSERT INTO tips (title, body, sort, published, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)")
      .bind(vals.title, vals.body, vals.sort, vals.published, t).run();
    await audit(env, request, `${via}.tipnew`, "telegram", `id ${res.meta.last_row_id}`);
    return { status: "ok", id: res.meta.last_row_id, updated_at: t };
  }
  if (!own(seen)) return { status: "changed" };
  const upd = Math.max(t, seen + 1); // всегда строго больше прежнего: две правки в одну секунду не склеятся
  const res = await env.DB.prepare("UPDATE tips SET title = ?1, body = ?2, sort = ?3, published = ?4, updated_at = ?5 WHERE id = ?6 AND updated_at = ?7")
    .bind(vals.title, vals.body, vals.sort, vals.published, upd, id, seen).run();
  if (res.meta.changes !== 1) return { status: (await env.DB.prepare("SELECT 1 AS x FROM tips WHERE id = ?1").bind(id).first()) ? "changed" : "missing" };
  await audit(env, request, `${via}.tipedit`, "telegram", `id ${id}`);
  return { status: "ok", id, updated_at: upd };
}

export async function savePageMeta(env, request, via, id, vals, seen) {
  if (!own(seen)) return { status: "changed" };
  const upd = Math.max(now(), seen + 1);
  const res = await env.DB.prepare("UPDATE pages SET title = ?1, in_menu = ?2, sort = ?3, published = ?4, updated_at = ?5 WHERE id = ?6 AND updated_at = ?7")
    .bind(vals.title, vals.in_menu, vals.sort, vals.published, upd, id, seen).run();
  if (res.meta.changes !== 1) return { status: (await env.DB.prepare("SELECT 1 AS x FROM pages WHERE id = ?1").bind(id).first()) ? "changed" : "missing" };
  await audit(env, request, `${via}.pageedit`, "telegram", `id ${id}`);
  return { status: "ok", id, updated_at: upd };
}

// Скрыть или показать (table: tips | pages). Результат: missing | same | ok (+ updated_at).
export async function setPublished(env, request, via, table, id, publish) {
  if (table !== "tips" && table !== "pages") throw new Error("bad table");
  const row = await env.DB.prepare(`SELECT published, updated_at FROM ${table} WHERE id = ?1`).bind(id).first();
  if (!row) return { status: "missing" };
  if (row.published === (publish ? 1 : 0)) return { status: "same", updated_at: row.updated_at };
  const upd = Math.max(now(), row.updated_at + 1);
  await env.DB.prepare(`UPDATE ${table} SET published = ?2, updated_at = ?3 WHERE id = ?1`).bind(id, publish ? 1 : 0, upd).run();
  await audit(env, request, `${via}.${table === "tips" ? "tip" : "page"}${publish ? "show" : "hide"}`, "telegram", `id ${id}`);
  return { status: "ok", updated_at: upd };
}

// Удалить совет или страницу. Результат: gone | ok (+ row).
export async function removeContent(env, request, via, table, id) {
  if (table !== "tips" && table !== "pages") throw new Error("bad table");
  const row = await env.DB.prepare(`SELECT id, title FROM ${table} WHERE id = ?1`).bind(id).first();
  if (!row) return { status: "gone" };
  await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?1`).bind(id).run();
  await audit(env, request, `${via}.${table === "tips" ? "deltip" : "delpage"}`, "telegram", `id ${id}`);
  return { status: "ok", row };
}

// ---------- пользователи ----------
// by: "id" или "email". Поле blocked_at есть только после миграции 0006 (без неё будет undefined).
export const findUser = (env, by, value) => withBlockedColumn((has) => env.DB.prepare(
  `SELECT id, email, email_verified${has ? ", blocked_at" : ""} FROM users WHERE ${by === "id" ? "id" : "email"} = ?1`).bind(value).first());

// Можно ли применить действие (blk | unb | out) к этому пользователю: missing | admin | no_column | already | ok.
export function checkUser(env, act, u) {
  if (!u) return "missing";
  if (isAdmin(env, u)) return "admin";
  if ((act === "blk" || act === "unb") && u.blocked_at === undefined) return "no_column";
  if (act === "blk" && u.blocked_at) return "already";
  if (act === "unb" && !u.blocked_at) return "already";
  return "ok";
}

// Удаление пользователя: строки таблиц, которые держат user_id. Эту функцию вызывают и сайт (админка), и бот, и панель:
// список таблиц лежит в одном месте, чтобы при появлении новой таблицы его не пришлось править в трёх.
export const removeUserRows = (env, id) => env.DB.batch([
  env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM academy_solved WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM payments WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM card_requests WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM lab_instances WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM exam_answers WHERE attempt_id IN (SELECT id FROM exam_attempts WHERE user_id = ?1)").bind(id),
  env.DB.prepare("DELETE FROM exam_attempts WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM certificates WHERE user_id = ?1").bind(id),
  env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(id),
]);

// Удалить пользователя насовсем (для бота и панели). Администратора проверяем заново в момент удаления.
// Результат: gone | admin | ok (+ user).
export async function removeUser(env, request, via, id) {
  const u = await findUser(env, "id", id);
  if (!u) return { status: "gone" };
  if (isAdmin(env, u)) return { status: "admin", user: u };
  await removeUserRows(env, id);
  await audit(env, request, `${via}.deluser`, "telegram", u.email);
  return { status: "ok", user: u };
}

// ---------- сообщения с формы контактов ----------
// Прочитано / не прочитано. Возвращает true, если сообщение нашлось.
export async function setMessageRead(env, id, read) {
  const r = await env.DB.prepare("UPDATE messages SET is_read = ?1 WHERE id = ?2").bind(read ? 1 : 0, id).run();
  return !!(r.meta && r.meta.changes === 1);
}

// Удалить сообщение. Результат: gone | ok (+ message).
export async function removeMessage(env, request, via, id) {
  const m = await env.DB.prepare("SELECT id, name FROM messages WHERE id = ?1").bind(id).first();
  if (!m) return { status: "gone" };
  await env.DB.prepare("DELETE FROM messages WHERE id = ?1").bind(id).run();
  await audit(env, request, `${via}.delmsg`, "telegram", `id ${id}`);
  return { status: "ok", message: m };
}

// Выполнить действие. Администратора проверяем заново в момент действия. Результат: gone | admin | ok (+ user, count).
export async function runUserAction(env, request, via, act, id) {
  const u = await findUser(env, "id", id);
  if (!u) return { status: "gone" };
  if (isAdmin(env, u)) return { status: "admin", user: u };
  if (act === "blk") {
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET blocked_at = ?2 WHERE id = ?1 AND blocked_at IS NULL").bind(id, now()),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(id),
    ]);
    await audit(env, request, `${via}.block`, "telegram", u.email);
    return { status: "ok", user: u };
  }
  if (act === "unb") {
    await env.DB.prepare("UPDATE users SET blocked_at = NULL WHERE id = ?1").bind(id).run();
    await audit(env, request, `${via}.unblock`, "telegram", u.email);
    return { status: "ok", user: u };
  }
  const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(id).run();
  await audit(env, request, `${via}.logout`, "telegram", u.email);
  return { status: "ok", user: u, count: r.meta ? r.meta.changes : 0 };
}
