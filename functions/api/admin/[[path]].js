// /api/admin/* — всё, что делает админ-панель. Каждый запрос начинается с requireAdmin():
// сессия, роль админа, пройденный второй шаг (2FA) и, для изменяющих запросов, токен X-CSRF.
//
//   GET    /api/admin/stats
//   GET    /api/admin/{posts|tips|pages}          список          POST  создать
//   GET    /api/admin/{posts|tips|pages}/:id      одна запись     PUT   изменить      DELETE  удалить
//   GET    /api/admin/portfolio                   PUT  сохранить
//   GET    /api/admin/messages                    PUT /:id {is_read}                   DELETE /:id
//   GET    /api/admin/users                       DELETE /:id (админа удалить нельзя)
//   GET    /api/admin/log
import { audit, checkPost, fail, isAdmin, json, now, readJson, requireAdmin } from "../../_lib/core.js";
import { safeUrl } from "../../_lib/render.js";

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

// ---------- проверка полей ----------
const str = (v, min, max) => {
  if (typeof v !== "string") return null;
  const s = v.replace(CONTROL, "").trim();
  return s.length >= min && s.length <= max ? s : null;
};
const optStr = (v, max) => (v === null || v === undefined || v === "" ? { ok: true, v: null } : str(v, 1, max) === null ? { ok: false } : { ok: true, v: str(v, 1, max) });
const flag = (v) => (v === true || v === 1 || v === "1" ? 1 : 0);
const int = (v, d = 0) => (Number.isInteger(v) && Math.abs(v) < 1e6 ? v : d);
const realDate = (s) => DATE.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s);

function vPost(b) {
  const slug = typeof b.slug === "string" ? b.slug.trim() : "";
  if (!SLUG.test(slug)) return { error: "bad_slug" };
  const title = str(b.title, 1, 200); if (!title) return { error: "bad_title" };
  if (b.tag !== "article" && b.tag !== "writeup") return { error: "bad_tag" };
  const summary = str(b.summary, 1, 400); if (!summary) return { error: "bad_summary" };
  const body = typeof b.body === "string" && b.body.trim().length >= 1 && b.body.length <= 100000 ? b.body.replace(CONTROL, "") : null;
  if (!body) return { error: "bad_body" };
  if (typeof b.post_date !== "string" || !realDate(b.post_date)) return { error: "bad_date" };
  return { vals: { slug, title, tag: b.tag, summary, body, post_date: b.post_date, published: flag(b.published) } };
}
function vTip(b) {
  const title = str(b.title, 1, 120); if (!title) return { error: "bad_title" };
  const body = str(b.body, 1, 500); if (!body) return { error: "bad_body" };
  const tu = optStr(b.title_uz, 120), bu = optStr(b.body_uz, 500);
  if (!tu.ok || !bu.ok) return { error: "bad_uz" };
  return { vals: { title, body, title_uz: tu.v, body_uz: bu.v, sort: int(b.sort), published: flag(b.published) } };
}
function vPage(b) {
  const slug = typeof b.slug === "string" ? b.slug.trim() : "";
  if (!SLUG.test(slug)) return { error: "bad_slug" };
  const title = str(b.title, 1, 120); if (!title) return { error: "bad_title" };
  const tu = optStr(b.title_uz, 120); if (!tu.ok) return { error: "bad_uz" };
  const body = typeof b.body === "string" && b.body.trim().length >= 1 && b.body.length <= 100000 ? b.body.replace(CONTROL, "") : null;
  if (!body) return { error: "bad_body" };
  return { vals: { slug, title, title_uz: tu.v, body, in_menu: flag(b.in_menu), sort: int(b.sort), published: flag(b.published) } };
}

const RES = {
  posts: { cols: ["slug", "title", "tag", "summary", "body", "post_date", "published"], v: vPost,
    list: "id, slug, title, tag, post_date, published, updated_at", order: "post_date DESC, id DESC" },
  tips: { cols: ["title", "body", "title_uz", "body_uz", "sort", "published"], v: vTip,
    list: "id, title, sort, published, updated_at", order: "sort, id" },
  pages: { cols: ["slug", "title", "title_uz", "body", "in_menu", "sort", "published"], v: vPage,
    list: "id, slug, title, in_menu, sort, published, updated_at", order: "sort, id" },
};

const isUnique = (e) => /UNIQUE|constraint/i.test(String(e && e.message));

async function crud(env, request, name, id, actor) {
  const r = RES[name];
  const m = request.method;
  if (m === "GET" && id === null) {
    const { results } = await env.DB.prepare(`SELECT ${r.list} FROM ${name} ORDER BY ${r.order} LIMIT 500`).all();
    return json({ items: results });
  }
  if (m === "GET") {
    const row = await env.DB.prepare(`SELECT * FROM ${name} WHERE id = ?1`).bind(id).first();
    return row ? json({ item: row }) : fail("not_found", 404);
  }
  if (m === "DELETE") {
    if (id === null) return fail("bad_id");
    const res = await env.DB.prepare(`DELETE FROM ${name} WHERE id = ?1`).bind(id).run();
    if (res.meta.changes !== 1) return fail("not_found", 404);
    await audit(env, request, `admin.${name}.delete`, actor, `id ${id}`);
    return json({ ok: true });
  }
  if (m === "POST" || m === "PUT") {
    if ((m === "PUT") === (id === null)) return fail("bad_id");
    const body = await readJson(request, 130000);
    if (!body) return fail("bad_json");
    const { vals, error } = r.v(body);
    if (error) return fail(error);
    try {
      if (m === "POST") {
        const cols = [...r.cols, "created_at", "updated_at"];
        const t = now();
        const res = await env.DB.prepare(`INSERT INTO ${name} (${cols.join(", ")}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(", ")})`)
          .bind(...r.cols.map((c) => vals[c]), t, t).run();
        await audit(env, request, `admin.${name}.create`, actor, `id ${res.meta.last_row_id}`);
        return json({ ok: true, id: res.meta.last_row_id }, 201);
      }
      const sets = r.cols.map((c, i) => `${c} = ?${i + 1}`).join(", ");
      const res = await env.DB.prepare(`UPDATE ${name} SET ${sets}, updated_at = ?${r.cols.length + 1} WHERE id = ?${r.cols.length + 2}`)
        .bind(...r.cols.map((c) => vals[c]), now(), id).run();
      if (res.meta.changes !== 1) return fail("not_found", 404);
      await audit(env, request, `admin.${name}.update`, actor, `id ${id}`);
      return json({ ok: true });
    } catch (e) {
      if (isUnique(e)) return fail("slug_taken", 409);
      throw e;
    }
  }
  return fail("method", 405);
}

// ---------- портфолио ----------
function vPortfolio(b) {
  const about = typeof b.about === "string" && b.about.length <= 3000 ? b.about.replace(CONTROL, "").trim() : null;
  if (about === null) return { error: "bad_about" };
  if (!Array.isArray(b.skills) || b.skills.length > 40) return { error: "bad_skills" };
  const skills = b.skills.map((s) => str(s, 1, 60));
  if (skills.includes(null)) return { error: "bad_skills" };
  if (!Array.isArray(b.projects) || b.projects.length > 20) return { error: "bad_projects" };
  const projects = [];
  for (const p of b.projects) {
    if (!p || typeof p !== "object") return { error: "bad_projects" };
    const title = str(p.title, 1, 120), desc = str(p.desc ?? "", 0, 500), label = str(p.label ?? "", 0, 30);
    const rawUrl = typeof p.url === "string" ? p.url.trim() : "";
    if (title === null || desc === null || label === null) return { error: "bad_projects" };
    if (rawUrl !== "" && !safeUrl(rawUrl)) return { error: "bad_url" };
    projects.push({ title, label, desc, url: rawUrl });
  }
  return { value: { about, skills, projects } };
}

async function portfolio(env, request, actor) {
  if (request.method === "GET") {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'portfolio'").first();
    let v = { about: "", skills: [], projects: [] };
    try { if (row) v = JSON.parse(row.value); } catch (_) { /* пустые настройки */ }
    return json({ item: v });
  }
  if (request.method !== "PUT") return fail("method", 405);
  const body = await readJson(request, 30000);
  if (!body) return fail("bad_json");
  const { value, error } = vPortfolio(body);
  if (error) return fail(error);
  await env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES ('portfolio', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?2"
  ).bind(JSON.stringify(value), now()).run();
  await audit(env, request, "admin.portfolio.update", actor);
  return json({ ok: true });
}

// ---------- сообщения, пользователи, журнал ----------
async function messages(env, request, id, actor) {
  const m = request.method;
  if (m === "GET") {
    const { results } = await env.DB.prepare("SELECT id, name, email, body, created_at, is_read FROM messages ORDER BY id DESC LIMIT 300").all();
    return json({ items: results });
  }
  if (id === null) return fail("bad_id");
  if (m === "PUT") {
    const b = await readJson(request);
    if (!b) return fail("bad_json");
    const res = await env.DB.prepare("UPDATE messages SET is_read = ?1 WHERE id = ?2").bind(flag(b.is_read), id).run();
    return res.meta.changes === 1 ? json({ ok: true }) : fail("not_found", 404);
  }
  if (m === "DELETE") {
    const res = await env.DB.prepare("DELETE FROM messages WHERE id = ?1").bind(id).run();
    if (res.meta.changes !== 1) return fail("not_found", 404);
    await audit(env, request, "admin.messages.delete", actor, `id ${id}`);
    return json({ ok: true });
  }
  return fail("method", 405);
}

async function users(env, request, id, actor, self) {
  if (request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, email, email_verified, totp_enabled, created_at FROM users ORDER BY id DESC LIMIT 500"
    ).all();
    return json({ items: results.map((u) => ({ ...u, admin: isAdmin(env, u) })) });
  }
  if (request.method !== "DELETE") return fail("method", 405);
  if (id === null) return fail("bad_id");
  const u = await env.DB.prepare("SELECT id, email, email_verified FROM users WHERE id = ?1").bind(id).first();
  if (!u) return fail("not_found", 404);
  // Админа и себя удалить нельзя: иначе одной ошибкой можно закрыть себе доступ к панели.
  if (isAdmin(env, u) || u.id === self) return fail("cannot_delete_admin", 409);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(id),
  ]);
  await audit(env, request, "admin.users.delete", actor, u.email);
  return json({ ok: true });
}

async function log(env, request) {
  if (request.method !== "GET") return fail("method", 405);
  const { results } = await env.DB.prepare("SELECT id, ts, event, actor, ip, detail FROM audit_log ORDER BY id DESC LIMIT 300").all();
  return json({ items: results });
}

async function stats(env) {
  const one = (sql) => env.DB.prepare(sql).first().then((r) => r.n);
  const day = now() - 86400;
  return json({
    unread: await one("SELECT count(*) AS n FROM messages WHERE is_read = 0"),
    users: await one("SELECT count(*) AS n FROM users"),
    failed24h: await env.DB.prepare("SELECT count(*) AS n FROM audit_log WHERE ts > ?1 AND (event LIKE '%.fail' OR event LIKE '%.blocked')").bind(day).first().then((r) => r.n),
  });
}

// ---------- вход в маршрутизатор ----------
export async function onRequest({ request, env, params }) {
  const a = await requireAdmin(env, request);
  if (a.res) return a.res;
  if (request.method !== "GET") {
    const bad = checkPost(request);
    if (bad) return bad;
  }
  const path = Array.isArray(params.path) ? params.path : [params.path];
  const name = path[0];
  let id = null;
  if (path.length > 2) return fail("not_found", 404);
  if (path.length === 2) {
    if (!/^\d{1,9}$/.test(path[1])) return fail("bad_id");
    id = Number(path[1]);
  }
  const actor = a.s.user.email;

  if (RES[name]) return crud(env, request, name, id, actor);
  if (name === "portfolio" && id === null) return portfolio(env, request, actor);
  if (name === "messages") return messages(env, request, id, actor);
  if (name === "users") return users(env, request, id, actor, a.s.user.id);
  if (name === "log" && id === null) return log(env, request);
  if (name === "stats" && id === null && request.method === "GET") return stats(env);
  return fail("not_found", 404);
}
