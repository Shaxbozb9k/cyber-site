// GET /api/public/menu — страницы-разделы, отмеченные «показывать в меню». auth.js добавляет их в шапку.
import { json } from "../../_lib/core.js";
import { langOf, pick } from "../../_lib/lang.js";

export async function onRequestGet({ request, env }) {
  const lang = langOf(request);
  const { results } = await env.DB.prepare(
    "SELECT * FROM pages WHERE published = 1 AND in_menu = 1 ORDER BY sort, id LIMIT 20"
  ).all();
  const items = results.map((p) => ({ href: `/p/${p.slug}`, title: pick(p, "title", lang) }));
  return json({ items }, 200, { "Cache-Control": "private, max-age=60", Vary: "Cookie" });
}
