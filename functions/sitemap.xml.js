// /sitemap.xml — карта сайта из базы: статичные страницы, статьи и страницы-разделы.
import { esc, VISIBLE_POST } from "./_lib/render.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const origin = (env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/$/, "");
  const posts = (await env.DB.prepare(`SELECT slug, post_date FROM posts WHERE ${VISIBLE_POST} ORDER BY post_date DESC`).all()).results;
  const pages = (await env.DB.prepare("SELECT slug FROM pages WHERE published = 1 ORDER BY sort, id").all()).results;
  const urls = [
    ["/", null], ["/academy", null], ["/blog", null], ["/cyphern", null], ["/android", null], ["/contact", null], ["/terms", null],
    ...posts.map((p) => [`/blog/${p.slug}`, p.post_date]),
    ...pages.map((p) => [`/p/${p.slug}`, null]),
  ];
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(([u, d]) => `  <url><loc>${esc(origin + u)}</loc>${d ? `<lastmod>${esc(d)}</lastmod>` : ""}</url>`).join("\n") +
    "\n</urlset>\n";
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
