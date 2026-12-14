// Общие действия владельца: скрыть/показать/удалить статью, заблокировать/разблокировать/разлогинить пользователя.
// Их вызывают и бот (tgmanage.js), и мини-приложение (tgapp.js): правила в одном месте, а не в двух копиях.
// Параметр via задаёт префикс события в журнале: "tg" даёт tg.hide, "tg.app" даёт tg.app.hide.
import { audit, isAdmin, now, withBlockedColumn } from "./core.js";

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
  const p = await env.DB.prepare("SELECT id, title, published, post_date FROM posts WHERE slug = ?1").bind(slug).first();
  if (!p) return { status: "missing" };
  if (publish ? p.published : !p.published) return { status: "same", post: p };
  // updated_at строго больше created_at: так старая кнопка «Опубликовать» под черновиком уже не сработает.
  await env.DB.prepare("UPDATE posts SET published = ?3, updated_at = MAX(?2, created_at + 1) WHERE id = ?1").bind(p.id, now(), publish ? 1 : 0).run();
  await audit(env, request, `${via}.${publish ? "show" : "hide"}`, "telegram", slug);
  return { status: "ok", post: p };
}

// Удалить статью насовсем. Результат: gone | ok (+ post).
export async function removePost(env, request, via, id) {
  const p = await env.DB.prepare("SELECT slug, title FROM posts WHERE id = ?1").bind(id).first();
  if (!p) return { status: "gone" };
  await env.DB.prepare("DELETE FROM posts WHERE id = ?1").bind(id).run();
  await audit(env, request, `${via}.delete`, "telegram", p.slug);
  return { status: "ok", post: p };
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
