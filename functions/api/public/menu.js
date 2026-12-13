// GET /api/public/menu — страницы-разделы, отмеченные «показывать в меню». auth.js добавляет их в шапку.
import { json } from "../../_lib/core.js";

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    "SELECT slug, title, title_uz FROM pages WHERE published = 1 AND in_menu = 1 ORDER BY sort, id LIMIT 20"
  ).all();
  const items = results.map((p) => ({ href: `/p/${p.slug}`, title: p.title, title_uz: p.title_uz || null }));
  return json({ items }, 200, { "Cache-Control": "public, max-age=60" });
}
