// Проверка полей советов и страниц. Одни и те же правила для админки сайта и для мини-приложения:
// ошибки и пределы длины совпадают, расхождения исключены (на это есть регресс-тест).
import { safeUrl } from "./render.js";

export const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export const str = (v, min, max) => {
  if (typeof v !== "string") return null;
  const s = v.replace(CONTROL, "").trim();
  return s.length >= min && s.length <= max ? s : null;
};
export const flag = (v) => (v === true || v === 1 || v === "1" ? 1 : 0);
export const int = (v, d = 0) => (Number.isInteger(v) && Math.abs(v) < 1e6 ? v : d);

export function vTip(b) {
  const title = str(b.title, 1, 120); if (!title) return { error: "bad_title" };
  const body = str(b.body, 1, 500); if (!body) return { error: "bad_body" };
  return { vals: { title, body, sort: int(b.sort), published: flag(b.published) } };
}

// Страница без текста и адреса: только то, что меняется из мини-приложения (текст правится позже, на сайте или в редакторе).
export function vPageMeta(b) {
  const title = str(b.title, 1, 120); if (!title) return { error: "bad_title" };
  return { vals: { title, in_menu: flag(b.in_menu), sort: int(b.sort), published: flag(b.published) } };
}

// ---------- статьи ----------
// Заглушка вместо текста у черновика, созданного из мини-приложения (текст пишут на сайте).
// Статью с заглушкой опубликовать нельзя ни отсюда, ни из админки сайта, ни из бота.
export const PLACEHOLDER_BODY = "<p>Черновик: текст ещё не написан.</p>";
export const isPlaceholder = (body) => typeof body === "string" && body.trim() === PLACEHOLDER_BODY;

export const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const realDate = (s) => typeof s === "string" && DATE.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s);

// Метаданные статьи без текста. Адрес (slug) проверяется только при создании: у готовой статьи он не меняется.
export function vPostMeta(b, { withSlug }) {
  let slug;
  if (withSlug) {
    slug = typeof b.slug === "string" ? b.slug.trim() : "";
    if (!SLUG.test(slug)) return { error: "bad_slug" };
  }
  const title = str(b.title, 1, 200); if (!title) return { error: "bad_title" };
  if (b.tag !== "article" && b.tag !== "writeup") return { error: "bad_tag" };
  const summary = str(b.summary, 1, 400); if (!summary) return { error: "bad_summary" };
  if (!realDate(b.post_date)) return { error: "bad_date" };
  return { vals: { slug, title, tag: b.tag, summary, post_date: b.post_date, published: flag(b.published) } };
}

// Статья целиком (админка сайта).
export function vPost(b) {
  const meta = vPostMeta(b, { withSlug: true });
  const body = typeof b.body === "string" && b.body.trim().length >= 1 && b.body.length <= 100000 ? b.body.replace(CONTROL, "") : null;
  // Порядок ошибок как раньше: текст проверяется перед датой.
  if (meta.error && !(meta.error === "bad_date" && !body)) return meta;
  if (!body) return { error: "bad_body" };
  if (meta.error) return meta;
  if (meta.vals.published && isPlaceholder(body)) return { error: "placeholder_body" };
  return { vals: { ...meta.vals, body } };
}

// ---------- портфолио ----------
export function vPortfolio(b) {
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
